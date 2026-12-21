// utils/ensureIndexes: indexes are created at startup, and an index whose
// options changed (tz became optional: unique only when present) is rebuilt.
const assert = require("node:assert/strict");
const test = require("node:test");
const { ensureIndexes } = require("../utils/ensureIndexes");

function fakeCollection(existing = {}) {
  const calls = [];
  return {
    calls,
    async createIndex(key, options) {
      const name = options.name || Object.entries(key).map(([k, v]) => `${k}_${v}`).join("_");
      calls.push(["create", name, options]);
      if (existing[name] && JSON.stringify(existing[name]) !== JSON.stringify(options)) {
        throw Object.assign(new Error("An existing index has the same name as the requested index"), { code: 85, codeName: "IndexOptionsConflict" });
      }
      existing[name] = options;
      return name;
    },
    async indexes() { return []; },
    async dropIndex(name) { calls.push(["drop", name]); delete existing[name]; },
  };
}

test("new indexes are created", async () => {
  const c = fakeCollection();
  await ensureIndexes(c, [{ key: { phone: 1 }, options: { unique: true } }, { key: { at: 1 } }]);
  assert.deepEqual(c.calls.map(([op, name]) => [op, name]), [["create", "phone_1"], ["create", "at_1"]]);
});

test("an index whose options changed is dropped and created again", async () => {
  const c = fakeCollection({ tz_1: { unique: true } });
  const partial = { unique: true, partialFilterExpression: { tz: { $type: "string", $gt: "" } } };
  await ensureIndexes(c, [{ key: { tz: 1 }, options: partial }]);
  assert.deepEqual(c.calls.map(([op, name]) => [op, name]), [["create", "tz_1"], ["drop", "tz_1"], ["create", "tz_1"]]);
});

test("other errors are not swallowed", async () => {
  const c = { async createIndex() { throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 }); }, async dropIndex() {} };
  await assert.rejects(ensureIndexes(c, [{ key: { phone: 1 }, options: { unique: true } }]), /E11000/);
});

test("if the new index cannot be created, the old one is put back", async () => {
  const existing = { tz_1: { unique: true } };
  const c = fakeCollection(existing);
  c.indexes = async () => [{ v: 2, key: { tz: 1 }, name: "tz_1", unique: true }];
  const create = c.createIndex;
  let attempt = 0;
  c.createIndex = async (key, options) => {
    attempt += 1;
    if (attempt === 2) throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
    return create(key, options);
  };
  const partial = { unique: true, partialFilterExpression: { tz: { $type: "string", $gt: "" } } };
  await assert.rejects(ensureIndexes(c, [{ key: { tz: 1 }, options: partial }]), /E11000/);
  assert.deepEqual(existing.tz_1, { name: "tz_1", unique: true });
});

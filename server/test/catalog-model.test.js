// Catalog.model against a stubbed api.js: what it writes and filters on.
const assert = require("node:assert/strict");
const test = require("node:test");
const api = require("../Entities/api");
const { createCatalogModel } = require("../Entities/Catalog/Catalog.model");

const ID = "6b294ccef66be97edee6efd6";
function stub(t, name, impl) {
  const calls = [];
  t.mock.method(api, name, async (args) => { calls.push(args); return impl ? impl(args) : { result: null }; });
  return calls;
}

test("create writes the description key (case and spaces folded) and the times", async (t) => {
  const calls = stub(t, "create", ({ data }) => ({ result: { _id: ID, ...data } }));
  const now = new Date("2026-12-21T10:00:00Z");
  await createCatalogModel("food_items").create({ description: "Salad  Bar", unitPrice: 100 }, now);
  assert.equal(calls[0].collection, "food_items");
  assert.equal(calls[0].data.descriptionKey, "salad bar");
  assert.equal(calls[0].data.createdAt, now);
});

test("replace writes only when the stored version is the one that was read, and refreshes the key", async (t) => {
  const calls = stub(t, "updateExisting", () => ({ result: { _id: ID } }));
  const read = new Date("2026-12-01T00:00:00Z");
  await createCatalogModel("tables").replace(ID, { _id: ID, updatedAt: read }, { description: "Round  Table", unitPrice: 5 });
  assert.deepEqual(calls[0].filter, { _id: ID, updatedAt: read });
  assert.equal(calls[0].newData.descriptionKey, "round table");
  const none = await createCatalogModel("tables").replace(ID, { _id: ID }, { description: "x", unitPrice: 1 });
  assert.equal(calls[1].filter.updatedAt, null, "a record read without updatedAt is written only while it still has none");
  assert.ok(none);
});

test("restore puts the copy back under its own ObjectId with a fresh key; bad ids match nothing", async (t) => {
  const calls = stub(t, "create", () => ({ result: {} }));
  await createCatalogModel("food_items").restore({ _id: ID, description: "פסטה  ", unitPrice: 1 });
  assert.equal(String(calls[0].data._id), ID);
  assert.equal(typeof calls[0].data._id, "object");
  assert.equal(calls[0].data.descriptionKey, "פסטה");
  const reads = stub(t, "read", () => ({ result: [] }));
  assert.equal(await createCatalogModel("food_items").findById("nope"), null);
  assert.equal(reads.length, 0);
});

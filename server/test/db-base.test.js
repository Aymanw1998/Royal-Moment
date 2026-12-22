// The base every entity model is built on (Entities/db.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { useTestDb } = require("./helpers/testDb");
const { modelFor, plain, hallFilter, isId } = require("../Entities/db");

const db = useTestDb(test);
const Thing = modelFor("ProbeThing", new mongoose.Schema({ name: { type: String, required: true }, hallId: String }), "probe_things");

test("a model stores in the test database; plain() gives string ids; unknown fields are not stored", async (t) => {
  if (!db.available(t)) return;
  const made = plain(await Thing.create({ name: "x", extra: "no" }));
  assert.equal(typeof made._id, "string");
  const stored = await db.raw("probe_things").findOne({});
  assert.equal(stored.name, "x");
  assert.equal("extra" in stored, false);
  assert.deepEqual(plain(await Thing.findById(made._id).lean()), { _id: made._id, name: "x" });
  await assert.rejects(Thing.create({}), /name/);
});

test("the same model name twice gives the same model (a module loaded again)", () => {
  assert.equal(modelFor("ProbeThing", new mongoose.Schema({}), "probe_things"), Thing);
});

test("hallFilter needs a valid hall; isId checks a 24-hex id", () => {
  assert.deepEqual(hallFilter("a".repeat(24)), { hallId: "a".repeat(24) });
  for (const bad of ["", "x", null, undefined, "z".repeat(24)]) assert.throws(() => hallFilter(bad), /hall/);
  assert.equal(isId("a".repeat(24)), true);
  assert.equal(isId("a".repeat(23)), false);
  assert.equal(isId({ $ne: null }), false);
});

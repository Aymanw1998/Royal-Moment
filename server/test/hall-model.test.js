// The halls model (Entities/Halls/hall.model.js) on a real MongoDB.
const test = require("node:test");
const assert = require("node:assert/strict");
const { useTestDb } = require("./helpers/testDb");
const { HallModelDef, Hall } = require("../Entities/Halls/hall.model");

const db = useTestDb(test);

test("a new hall: the defaults, string ids, and only the fields of a hall are stored", async (t) => {
  if (!db.available(t)) return;
  const now = new Date("2026-12-22T10:00:00Z");
  const made = await HallModelDef.create({ name: "אולם א", secret: "x" }, now);
  assert.equal(typeof made._id, "string");
  assert.deepEqual({ ...made, _id: "id" }, { _id: "id", name: "אולם א", active: true, logoExt: "", logoVersion: 0, parentId: null, createdAt: now, updatedAt: now });
  const stored = await db.raw("halls").findOne({});
  assert.equal("secret" in stored, false);
  await assert.rejects(HallModelDef.create({}), /name/);
  await assert.rejects(HallModelDef.create({ name: "x", logoExt: "gif" }), /logoExt/);
});

test("find, list, update (only an existing hall, updatedAt moves on) and remove", async (t) => {
  if (!db.available(t)) return;
  await db.clear();
  const a = await HallModelDef.create({ name: "א" });
  await HallModelDef.create({ name: "ב" });
  assert.equal((await HallModelDef.list()).length, 2);
  assert.equal((await HallModelDef.findById(a._id)).name, "א");
  for (const bad of ["nope", "z".repeat(24), { $ne: null }, undefined]) assert.equal(await HallModelDef.findById(bad), null);
  const saved = await HallModelDef.update(a._id, { address: "רמלה", phone: "048123456", businessNumber: "123", logoExt: "png", logoVersion: 2, legacyLogo: false, other: 1 });
  assert.equal(saved.address, "רמלה");
  assert.equal(saved.logoVersion, 2);
  assert.equal("other" in saved, false);
  assert.ok(saved.updatedAt >= a.updatedAt);
  assert.equal(await HallModelDef.update("c".repeat(24), { name: "x" }), null, "never creates a hall");
  assert.equal(await HallModelDef.remove(a._id), true);
  assert.equal(await HallModelDef.remove(a._id), false);
  assert.equal(await HallModelDef.remove("nope"), false);
  assert.equal(Hall.collection.collectionName, "halls");
});

test("a hall stored before the schema (with a field no longer used) is still read whole", async (t) => {
  if (!db.available(t)) return;
  const { insertedId } = await db.raw("halls").insertOne({ name: "ישן", legacyLogo: true, oldField: 1 });
  const hall = await HallModelDef.findById(String(insertedId));
  assert.equal(hall.legacyLogo, true);
  assert.equal(hall.oldField, 1);
});

// The recycle bin model (Entities/Trash/trash.model.js) on a real MongoDB.
const test = require("node:test");
const assert = require("node:assert/strict");
const { useTestDb } = require("./helpers/testDb");
const { TrashModelDef } = require("../Entities/Trash/trash.model");

const db = useTestDb(test);
const A = "a".repeat(24), B = "b".repeat(24);

test("an entry belongs to its hall: the record whole (any shape), who deleted it and when", async (t) => {
  if (!db.available(t)) return;
  const deletedAt = new Date("2026-12-01T10:00:00Z");
  const data = { _id: "c".repeat(24), customer: { fullName: "דנה" }, foodItems: [{ description: "בשר" }], anything: { deep: [1, 2] } };
  const made = await TrashModelDef.forHall(A).create({ kind: "booking", refId: data._id, label: "111 · דנה", data, extras: {}, deletedAt, deletedBy: { tz: "1", name: "רונית" }, junk: 1 });
  assert.equal(typeof made._id, "string");
  assert.equal(made.hallId, A);
  assert.deepEqual(made.data, data);
  assert.equal("junk" in made, false);
  assert.equal((await TrashModelDef.forHall(A).findById(made._id)).label, "111 · דנה");
  assert.equal(await TrashModelDef.forHall(B).findById(made._id), null);
  assert.equal(await TrashModelDef.forHall(A).findById("nope"), null);
  assert.deepEqual((await TrashModelDef.forHall(A).find({ kind: { $in: ["booking"] } })).map((e) => e._id), [made._id]);
  assert.deepEqual(await TrashModelDef.forHall(B).find({}), []);
  await assert.rejects(TrashModelDef.forHall(A).create({ refId: "x" }), /kind/);
});

test("expired entries of every hall (the daily job); remove only in its own hall", async (t) => {
  if (!db.available(t)) return;
  await db.clear();
  const old = await TrashModelDef.forHall(A).create({ kind: "table", refId: "1", deletedAt: new Date("2026-01-01") });
  await TrashModelDef.forHall(B).create({ kind: "table", refId: "2", deletedAt: new Date("2026-01-02") });
  await TrashModelDef.forHall(B).create({ kind: "table", refId: "3", deletedAt: new Date("2026-12-20") });
  assert.deepEqual((await TrashModelDef.find({ deletedAt: { $lt: new Date("2026-06-01") } })).map((e) => e.refId).sort(), ["1", "2"]);
  assert.equal(await TrashModelDef.forHall(B).remove(old._id), false);
  assert.equal(await TrashModelDef.forHall(A).remove(old._id), true);
  assert.equal(await TrashModelDef.remove(old._id), false);
});

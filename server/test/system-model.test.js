// The server's own records (Entities/System/system.model.js) on a real
// MongoDB: the error log, the date leases and the reminders already sent.
const test = require("node:test");
const assert = require("node:assert/strict");
const { useTestDb } = require("./helpers/testDb");
const { ErrorLogModel, DateSlotModel, ReminderLogModel, ensureSystemIndexes } = require("../Entities/System/system.model");

const db = useTestDb(test);
test.before(async () => { await ensureSystemIndexes().catch(() => {}); });

test("error log: the rows from a moment on; only its own fields are stored", async (t) => {
  if (!db.available(t)) return;
  await ErrorLogModel.create({ at: new Date(1000), status: 500, action: "GET /x", message: "old", code: "", source: "s" });
  await ErrorLogModel.create({ at: new Date(3000), status: 503, action: "GET /y", message: "new", code: "C", source: "s", user: "u1" });
  const rows = await ErrorLogModel.since(new Date(2000));
  assert.deepEqual(rows.map((r) => [r.message, r.status, "user" in r]), [["new", 503, false]]);
});

test("date leases: one holder per date; an expired lease is taken over; only the holder's own are released", async (t) => {
  if (!db.available(t)) return;
  const later = new Date(Date.now() + 30000);
  await DateSlotModel.acquireOne({ filter: { date: "2030-01-01", expiresAt: { $lte: new Date() } }, newData: { date: "2030-01-01", holder: "h1", expiresAt: later } });
  await assert.rejects(
    DateSlotModel.acquireOne({ filter: { date: "2030-01-01", expiresAt: { $lte: new Date() } }, newData: { date: "2030-01-01", holder: "h2", expiresAt: later } }),
    (e) => e.code === 11000);
  await db.raw("date_slots").updateOne({ date: "2030-01-01" }, { $set: { expiresAt: new Date(0) } });
  await DateSlotModel.acquireOne({ filter: { date: "2030-01-01", expiresAt: { $lte: new Date() } }, newData: { date: "2030-01-01", holder: "h2", expiresAt: later } });
  await DateSlotModel.delete({ filter: { holder: "h1", date: { $in: ["2030-01-01"] } } });
  assert.equal((await db.raw("date_slots").findOne({ date: "2030-01-01" })).holder, "h2");
  await DateSlotModel.delete({ filter: { holder: "h2", date: { $in: ["2030-01-01"] } } });
  assert.equal(await db.raw("date_slots").countDocuments({}), 0);
});

test("reminders: a key is claimed once only", async (t) => {
  if (!db.available(t)) return;
  assert.equal(await ReminderLogModel.claim("k1", new Date()), true);
  assert.equal(await ReminderLogModel.claim("k1", new Date()), false);
  assert.equal(await ReminderLogModel.claim("k2", new Date()), true);
});

test("the move to halls stamps only the records without a hall", async (t) => {
  if (!db.available(t)) return;
  const { stampHall } = require("../services/migrateHalls");
  const own = require("mongoose").connection.name; // this file's own throwaway database
  await db.raw("payments").insertMany([{ amount: 1 }, { amount: 2, hallId: "b".repeat(24) }]);
  assert.equal(await stampHall("payments", "a".repeat(24), own), 1);
  assert.deepEqual((await db.raw("payments").find({}).sort({ amount: 1 }).toArray()).map((p) => p.hallId), ["a".repeat(24), "b".repeat(24)]);
  assert.equal(await stampHall("payments", "a".repeat(24), own), 0);
});

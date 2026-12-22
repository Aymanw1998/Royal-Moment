// Live updates, item locks and phone notifications stay inside a hall. The
// locks, the bookings and the subscriptions on a real test database; the push
// route on the real server (helpers/app).
const test = require("node:test");
const assert = require("node:assert/strict");
const { useApp } = require("./helpers/app");
const { createLiveHub } = require("../services/liveHub");
const { createLocks } = require("../services/locks");
const { Lock, LockModelDef } = require("../Entities/Lock/lock.model");
const { Booking, BookingModelDef } = require("../Entities/Bookings/booking.model");
const { PushSubscription } = require("../Entities/Push/push.model");
const { completeFinished } = require("../services/bookings");
const { Types } = require("mongoose");

const app = useApp(test);

const A = "a".repeat(24), B = "b".repeat(24);
const ID = "c".repeat(24);

test("a change in one hall reaches only that hall's open screens", () => {
  const hub = createLiveHub();
  const got = { a: [], b: [] };
  hub.subscribe("staff", "u1", (type, payload) => got.a.push([type, payload]), A);
  hub.subscribe("staff", "u2", (type, payload) => got.b.push([type, payload]), B);
  hub.broadcastStaff("change", { entity: "booking", id: "1" }, A);
  assert.deepEqual(got, { a: [["change", { entity: "booking", id: "1" }]], b: [] });
});

test("locks: the same item key is free in each hall; a holder is never seen from another hall; lock events stay in the hall", async (t) => {
  if (!app.available(t)) return;
  await Lock.deleteMany({});
  const events = [];
  const hub = { broadcastStaff: (type, payload, hallId) => events.push([type, payload, hallId]) };
  const locks = createLocks({ model: LockModelDef, hub, now: () => Date.parse("2026-12-01T10:00:00Z") });
  const dana = { clientId: "tab-a", userId: "1", name: "דנה" };
  const yosi = { clientId: "tab-b", userId: "2", name: "יוסי" };
  const key = "booking:" + ID;
  assert.equal((await locks.forHall(A).acquire(key, dana)).ok, true);
  assert.equal(await locks.forHall(B).holderOf(key, "tab-b"), null);
  assert.equal((await locks.forHall(B).acquire(key, yosi)).ok, true, "another hall's lock does not block");
  assert.deepEqual(await locks.forHall(A).holderOf(key, "someone"), { name: "דנה" });
  assert.deepEqual(events, [["lock", { key }, A], ["lock", { key }, B]], "the screens get the item key, inside the hall");
});

test("the 15-minute job: a lock and a change are those of the event's own hall", async (t) => {
  if (!app.available(t)) return;
  await Booking.deleteMany({});
  const asked = [], told = [];
  await Booking.collection.insertOne({ _id: new Types.ObjectId(ID), hallId: A, status: "approved", bookingNumber: 1, event: { date: "2026-11-01", startTime: "19:00", endTime: "23:00" }, updatedAt: new Date(1) });
  await completeFinished({ model: BookingModelDef, now: () => new Date("2026-12-01T10:00:00Z"), holderOf: async (key) => { asked.push(key); return null; }, notify: (...args) => told.push(args) });
  assert.deepEqual(asked, [`${A}:booking:${ID}`]);
  assert.deepEqual(told, [["booking", ID, A]]);
  assert.equal((await Booking.findById(ID).lean()).status, "completed");
});

test("push: root's subscribe is ignored; a hall user's subscription carries their hall", async (t) => {
  if (!app.available(t)) return;
  await PushSubscription.deleteMany({});
  const hall = await app.hall();
  const dana = await app.user({ hallId: hall._id, role: "employee" });
  const root = await app.user();
  const subscription = { endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" } };
  const send = (as, extra = {}) => app.call("POST", "/api/push/subscribe", { as, body: { subscription }, ...extra });
  assert.equal((await send(root, { hall })).status, 200);
  assert.equal(await PushSubscription.countDocuments({}), 0);
  assert.equal((await send(dana)).status, 200);
  const [row] = await PushSubscription.find({}).lean();
  assert.equal(row.hallId, hall._id);
});

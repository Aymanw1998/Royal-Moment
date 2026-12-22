// Live updates, item locks and phone notifications stay inside a hall.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createLiveHub } = require("../services/liveHub");
const { createLocks } = require("../services/locks");
const { lockModel } = require("./helpers/lockModel");
const { completeFinished } = require("../services/bookings");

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

test("locks: the same item key is free in each hall; a holder is never seen from another hall; lock events stay in the hall", async () => {
  const events = [];
  const hub = { broadcastStaff: (type, payload, hallId) => events.push([type, payload, hallId]) };
  const locks = createLocks({ model: lockModel(), hub, now: () => Date.parse("2026-12-01T10:00:00Z") });
  const dana = { clientId: "tab-a", userId: "1", name: "דנה" };
  const yosi = { clientId: "tab-b", userId: "2", name: "יוסי" };
  const key = "booking:" + ID;
  assert.equal((await locks.forHall(A).acquire(key, dana)).ok, true);
  assert.equal(await locks.forHall(B).holderOf(key, "tab-b"), null);
  assert.equal((await locks.forHall(B).acquire(key, yosi)).ok, true, "another hall's lock does not block");
  assert.deepEqual(await locks.forHall(A).holderOf(key, "someone"), { name: "דנה" });
  assert.deepEqual(events, [["lock", { key }, A], ["lock", { key }, B]], "the screens get the item key, inside the hall");
});

test("the 15-minute job: a lock and a change are those of the event's own hall", async () => {
  const asked = [], told = [];
  const doc = { _id: ID, hallId: A, status: "approved", bookingNumber: 1, event: { date: "2026-11-01", startTime: "19:00", endTime: "23:00" }, updatedAt: new Date(1) };
  const model = { list: async () => [doc], replace: async (id, cur, patch) => ({ ...cur, ...patch }) };
  await completeFinished({ model, now: () => new Date("2026-12-01T10:00:00Z"), holderOf: async (key) => { asked.push(key); return null; }, notify: (...args) => told.push(args) });
  assert.deepEqual(asked, [`${A}:booking:${ID}`]);
  assert.deepEqual(told, [["booking", ID, A]]);
});

test("push: root's subscribe is ignored; a hall user's subscription carries their hall", async () => {
  const express = require("express");
  const http = require("node:http");
  const { createPushRouter } = require("../Entities/Push/Push.route");
  const saved = [];
  const store = { upsert: async (doc) => saved.push(doc), trimOwner: async () => {}, remove: async () => {} };
  const app = express();
  app.use(express.json());
  app.use("/api/push", createPushRouter({
    requireAuth: (req, res, next) => next(),
    loadActor: (req, res, next) => { const root = req.get("x-root") === "1"; req.actor = { id: root ? "r" : "u1", root }; req.hallId = root ? "" : A; next(); },
    store, push: { publicKey: async () => null },
  }));
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}/api/push/subscribe`;
  const subscription = { endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" } };
  const send = (headers) => fetch(base, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ subscription }) });
  try {
    assert.equal((await send({ "x-root": "1" })).status, 200);
    assert.equal(saved.length, 0);
    assert.equal((await send({})).status, 200);
    assert.equal(saved[0].hallId, A);
  } finally { server.close(); }
});

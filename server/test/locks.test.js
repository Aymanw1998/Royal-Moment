// Item locks: the lock service (services/locks) on the real Lock model, and
// /api/locks on the real server, both on a real test database (helpers/app).
const assert = require("node:assert/strict");
const test = require("node:test");
const { useApp } = require("./helpers/app");
const { createLocks } = require("../services/locks");
const { Lock, LockModelDef } = require("../Entities/Lock/lock.model");

const app = useApp(test);
const ID = "c".repeat(24);

// A fresh Locks collection, a service with its own clock, and the lock events it broadcast.
async function setup() {
  await Lock.deleteMany({});
  const clock = { now: Date.parse("2026-10-25T10:00:00Z") };
  const events = [];
  const hub = { broadcastStaff: (type, payload) => events.push({ type, payload }) };
  const locks = createLocks({ model: LockModelDef, hub, now: () => clock.now });
  return { clock, events, model: LockModelDef, locks };
}

const A = { clientId: "tab-a", userId: "1", tz: "t-a", name: "Aa Aa" };
const B = { clientId: "tab-b", userId: "2", tz: "t-b", name: "Bb Bb" };

/* ---------------- service ---------------- */
test("B cannot take a lock A holds, and never overwrites it", async (t) => {
  if (!app.available(t)) return;
  const { locks, model } = await setup();
  assert.equal((await locks.acquire("booking:1", A)).ok, true);
  const second = await locks.acquire("booking:1", B);
  assert.deepEqual(second, { ok: false, holder: { name: "Aa Aa" } });
  assert.equal((await model.findByKey("booking:1")).clientId, "tab-a");
});

test("A re-acquiring refreshes its own lock", async (t) => {
  if (!app.available(t)) return;
  const { locks, clock, model } = await setup();
  await locks.acquire("booking:1", A);
  clock.now += 60 * 1000;
  assert.equal((await locks.acquire("booking:1", A)).ok, true);
  assert.equal(new Date((await model.findByKey("booking:1")).expiresAt).getTime(), clock.now + 120 * 1000);
});

test("two concurrent acquires give exactly one winner", async (t) => {
  if (!app.available(t)) return;
  const { locks } = await setup();
  const results = await Promise.all([locks.acquire("item:9", A), locks.acquire("item:9", B)]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  const loser = results.find((r) => !r.ok);
  assert.ok(loser.holder.name);
});

test("heartbeats keep the lock alive; without them it expires after 120 s", async (t) => {
  if (!app.available(t)) return;
  const { locks, clock } = await setup();
  await locks.acquire("booking:1", A);
  for (let i = 0; i < 6; i += 1) {
    clock.now += 20 * 1000;
    assert.equal(await locks.heartbeat("booking:1", "tab-a"), true);
  }
  assert.equal((await locks.acquire("booking:1", B)).ok, false);
  assert.deepEqual(await locks.holderOf("booking:1", "tab-b"), { name: "Aa Aa" });
  clock.now += 121 * 1000;
  assert.equal(await locks.holderOf("booking:1", "tab-b"), null);
  assert.equal((await locks.acquire("booking:1", B)).ok, true);
  assert.equal(await locks.heartbeat("booking:1", "tab-a"), false);
});

test("holderOf is null when free or held by this tab", async (t) => {
  if (!app.available(t)) return;
  const { locks } = await setup();
  assert.equal(await locks.holderOf("booking:1", "tab-a"), null);
  await locks.acquire("booking:1", A);
  assert.equal(await locks.holderOf("booking:1", "tab-a"), null);
});

test("heartbeat after force-release is false", async (t) => {
  if (!app.available(t)) return;
  const { locks } = await setup();
  await locks.acquire("booking:1", A);
  assert.equal(await locks.forceRelease("booking:1"), true);
  assert.equal(await locks.heartbeat("booking:1", "tab-a"), false);
});

test("release by a non-owner is a no-op; by the owner frees the item", async (t) => {
  if (!app.available(t)) return;
  const { locks, events } = await setup();
  await locks.acquire("booking:1", A);
  events.length = 0;
  await locks.release("booking:1", "tab-b");
  assert.equal(await locks.heartbeat("booking:1", "tab-a"), true);
  assert.deepEqual(events, []);
  await locks.release("booking:1", "tab-a");
  assert.equal(await locks.heartbeat("booking:1", "tab-a"), false);
  assert.deepEqual(events, [{ type: "lock", payload: { key: "booking:1" } }]);
});

test("lock events are broadcast on acquire, release and force-release", async (t) => {
  if (!app.available(t)) return;
  const { locks, events } = await setup();
  await locks.acquire("item:5", A);
  await locks.release("item:5", "tab-a");
  await locks.acquire("item:5", B);
  await locks.forceRelease("item:5");
  assert.deepEqual(events, Array(4).fill({ type: "lock", payload: { key: "item:5" } }));
});

test("a failed acquire does not broadcast", async (t) => {
  if (!app.available(t)) return;
  const { locks, events } = await setup();
  await locks.acquire("booking:1", A);
  events.length = 0;
  await locks.acquire("booking:1", B);
  assert.deepEqual(events, []);
});

/* ---------------- routes ---------------- */

// Dana and Yossi of one hall. call() as one of them, from a tab (client).
async function startApp() {
  await Lock.deleteMany({});
  const hall = await app.hall();
  const dana = await app.user({ hallId: hall._id, role: "manager", firstName: "דנה", lastName: "כהן" });
  const yosi = await app.user({ hallId: hall._id, role: "employee", firstName: "יוסי", lastName: "לוי" });
  const people = { dana, yosi };
  const call = async (method, path, { as, client, body } = {}) => {
    const res = await app.call(method, "/api/locks" + path, { as: people[as], body, headers: client ? { "x-client-id": client } : {} });
    return { status: res.status, body: res.body ?? res.text };
  };
  // The service the routes use, in this hall.
  const locks = require("../middleware/lockGuard").locks().forHall(hall._id);
  return { hall, dana, yosi, call, locks };
}

test("routes: acquire, locked by another tab (even the same user), release", async (t) => {
  if (!app.available(t)) return;
  const { call } = await startApp();
  const key = { key: `booking:${ID}` };
  const first = await call("POST", "/acquire", { as: "dana", client: "tab-1", body: key });
  assert.equal(first.status, 200);
  assert.equal(first.body.ok, true);
  const same = await call("POST", "/acquire", { as: "dana", client: "tab-2", body: key });
  assert.equal(same.status, 423);
  assert.deepEqual(same.body, { ok: false, code: "LOCKED", holder: { name: "דנה כהן" }, message: "הפריט פתוח כרגע אצל דנה כהן" });
  const view = await call("GET", `/${encodeURIComponent(key.key)}`, { as: "yosi", client: "tab-3" });
  assert.deepEqual(view.body, { ok: true, holder: { name: "דנה כהן" } });
  const own = await call("GET", `/${key.key}`, { as: "dana", client: "tab-1" });
  assert.deepEqual(own.body, { ok: true, holder: null });
  assert.equal((await call("POST", "/release", { as: "dana", client: "tab-1", body: key })).status, 200);
  assert.equal((await call("POST", "/acquire", { as: "yosi", client: "tab-3", body: key })).status, 200);
});

test("routes: release accepts the client id and token from the body (sendBeacon)", async (t) => {
  if (!app.available(t)) return;
  const { dana, call } = await startApp();
  const key = { key: `booking:${ID}` };
  assert.equal((await call("POST", "/acquire", { as: "dana", client: "tab-1", body: key })).status, 200);
  const res = await app.call("POST", "/api/locks/release", { body: { ...key, clientId: "tab-1", token: dana.token } });
  assert.equal(res.status, 200);
  assert.equal((await call("POST", "/acquire", { as: "yosi", client: "tab-2", body: key })).status, 200);
});

test("routes: a beacon release with a bad token is 401 and a non-owner client id leaves the lock held", async (t) => {
  if (!app.available(t)) return;
  const { yosi, call } = await startApp();
  const key = { key: `booking:${ID}` };
  assert.equal((await call("POST", "/acquire", { as: "dana", client: "tab-1", body: key })).status, 200);
  const beacon = (payload) => app.call("POST", "/api/locks/release", { body: { ...key, ...payload } });
  assert.equal((await beacon({ clientId: "tab-1", token: "not-a-token" })).status, 401);
  assert.equal((await call("POST", "/acquire", { as: "yosi", client: "tab-2", body: key })).status, 423, "still held");
  assert.equal((await beacon({ clientId: "tab-2", token: yosi.token })).status, 200);
  assert.equal((await call("POST", "/acquire", { as: "yosi", client: "tab-2", body: key })).status, 423, "a non-owner release changes nothing");
});

test("routes: heartbeat is 200 while held and 410 LOST after a force-release; no force-release route", async (t) => {
  if (!app.available(t)) return;
  const { call, locks } = await startApp();
  const key = { key: `item:${ID}` };
  await call("POST", "/acquire", { as: "dana", client: "tab-1", body: key });
  assert.equal((await call("POST", "/heartbeat", { as: "dana", client: "tab-1", body: key })).status, 200);
  assert.equal((await call("POST", "/force-release", { as: "yosi", client: "tab-9", body: key })).status, 404);
  await locks.forceRelease(key.key);
  const lost = await call("POST", "/heartbeat", { as: "dana", client: "tab-1", body: key });
  assert.equal(lost.status, 410);
  assert.deepEqual(lost.body, { ok: false, code: "LOST" });
});

test("routes: bad keys and a missing client id are 400; no auth is 401", async (t) => {
  if (!app.available(t)) return;
  const { call } = await startApp();
  for (const key of ["", "booking:1", "booking:", `booking:${ID}:2`, `Booking:${ID}`, `booking:${"g".repeat(24)}`, `:${ID}`, "booking:a b", undefined, 7]) {
    const res = await call("POST", "/acquire", { as: "dana", client: "tab-1", body: { key } });
    assert.equal(res.status, 400, String(key));
  }
  assert.equal((await call("GET", "/nope", { as: "dana", client: "tab-1" })).status, 400);
  assert.equal((await call("POST", "/acquire", { as: "dana", body: { key: `booking:${ID}` } })).status, 400);
  assert.equal((await call("POST", "/acquire", { client: "tab-1", body: { key: `booking:${ID}` } })).status, 401);
  for (const key of [`booking:${ID}`, `food-item:${ID}`, `user:${ID.toUpperCase()}`]) {
    assert.equal((await call("POST", "/acquire", { as: "dana", client: "tab-1", body: { key } })).status, 200, key);
  }
});

test("routes: the 423 answer carries the Hebrew holder message with the name only", async (t) => {
  if (!app.available(t)) return;
  const { call, locks } = await startApp();
  await locks.acquire(`booking:${ID}`, A);
  const res = await call("POST", "/acquire", { as: "dana", client: "tab-1", body: { key: `booking:${ID}` } });
  assert.equal(res.status, 423);
  assert.equal(res.body.message, "הפריט פתוח כרגע אצל Aa Aa");
});

test("routes: acquire says whether it created the lock or refreshed this tab's own", async (t) => {
  if (!app.available(t)) return;
  const { call } = await startApp();
  const key = { key: `booking:${ID}` };
  const first = await call("POST", "/acquire", { as: "dana", client: "tab-1", body: key });
  assert.equal(first.body.created, true);
  const again = await call("POST", "/acquire", { as: "dana", client: "tab-1", body: key });
  assert.equal(again.body.created, false);
});

test("the Locks collection has a TTL index on expiresAt", () => {
  const { LOCK_INDEXES } = require("../Entities/Lock/lock.model");
  const ttl = LOCK_INDEXES.find((index) => index.key.expiresAt === 1);
  assert.ok(ttl, "TTL index declared");
  assert.equal(ttl.options.expireAfterSeconds, 0);
});

test("an ObjectId in the key is matched in any letter case (MongoDB reads both as one record)", async (t) => {
  if (!app.available(t)) return;
  const { locks, events } = await setup();
  const id = "abcdef123456abcdef123456";
  assert.equal((await locks.acquire(`booking:${id}`, A)).ok, true);
  assert.deepEqual(await locks.holderOf(`booking:${id.toUpperCase()}`, "tab-b"), { name: "Aa Aa" });
  assert.equal((await locks.acquire(`booking:${id.toUpperCase()}`, B)).ok, false);
  assert.equal(await locks.heartbeat(`booking:${id.toUpperCase()}`, "tab-a"), true);
  await locks.release(`booking:${id.toUpperCase()}`, "tab-a");
  assert.equal(await locks.holderOf(`booking:${id}`, "tab-b"), null);
  assert.ok(events.every((e) => e.payload.key === e.payload.key.replace(/[A-F]/g, (c) => c.toLowerCase())));
});

test("normalizeKey lowercases ObjectId segments only", () => {
  const { normalizeKey } = require("../services/locks");
  assert.equal(normalizeKey("booking:ABCDEF123456ABCDEF123456"), "booking:abcdef123456abcdef123456");
  assert.equal(normalizeKey("item:123456789"), "item:123456789");
});

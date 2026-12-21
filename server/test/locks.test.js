const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const express = require("express");

const { createLocks } = require("../services/locks");
const { createLockRouter } = require("../Entities/Lock/Lock.route");
const { lockModel } = require("./helpers/lockModel");

const DANA = { id: "a".repeat(24), tz: "t-dana", name: "דנה כהן" };
const YOSI = { id: "b".repeat(24), tz: "t-yosi", name: "יוסי לוי" };
const USERS = { [DANA.tz]: DANA, [YOSI.tz]: YOSI };
const ID = "c".repeat(24);

function setup() {
  const clock = { now: Date.parse("2026-10-25T10:00:00Z") };
  const events = [];
  const model = lockModel();
  const hub = { broadcastStaff: (type, payload) => events.push({ type, payload }) };
  const locks = createLocks({ model, hub, now: () => clock.now });
  return { clock, events, model, locks };
}

const A = { clientId: "tab-a", userId: "1", tz: "t-a", name: "Aa Aa" };
const B = { clientId: "tab-b", userId: "2", tz: "t-b", name: "Bb Bb" };

/* ---------------- service ---------------- */
test("B cannot take a lock A holds, and never overwrites it", async () => {
  const { locks, model } = setup();
  assert.equal((await locks.acquire("booking:1", A)).ok, true);
  const second = await locks.acquire("booking:1", B);
  assert.deepEqual(second, { ok: false, holder: { name: "Aa Aa", tz: "t-a" } });
  assert.equal(model.rows.get("booking:1").clientId, "tab-a");
});

test("A re-acquiring refreshes its own lock", async () => {
  const { locks, clock, model } = setup();
  await locks.acquire("booking:1", A);
  clock.now += 60 * 1000;
  assert.equal((await locks.acquire("booking:1", A)).ok, true);
  assert.equal(model.rows.get("booking:1").expiresAt.getTime(), clock.now + 120 * 1000);
});

test("two concurrent acquires give exactly one winner", async () => {
  const { locks } = setup();
  const results = await Promise.all([locks.acquire("item:9", A), locks.acquire("item:9", B)]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  const loser = results.find((r) => !r.ok);
  assert.ok(loser.holder.name);
});

test("heartbeats keep the lock alive; without them it expires after 120 s", async () => {
  const { locks, clock } = setup();
  await locks.acquire("booking:1", A);
  for (let i = 0; i < 6; i += 1) {
    clock.now += 20 * 1000;
    assert.equal(await locks.heartbeat("booking:1", "tab-a"), true);
  }
  assert.equal((await locks.acquire("booking:1", B)).ok, false);
  assert.deepEqual(await locks.holderOf("booking:1", "tab-b"), { name: "Aa Aa", tz: "t-a" });
  clock.now += 121 * 1000;
  assert.equal(await locks.holderOf("booking:1", "tab-b"), null);
  assert.equal((await locks.acquire("booking:1", B)).ok, true);
  assert.equal(await locks.heartbeat("booking:1", "tab-a"), false);
});

test("holderOf is null when free or held by this tab", async () => {
  const { locks } = setup();
  assert.equal(await locks.holderOf("booking:1", "tab-a"), null);
  await locks.acquire("booking:1", A);
  assert.equal(await locks.holderOf("booking:1", "tab-a"), null);
});

test("heartbeat after force-release is false", async () => {
  const { locks } = setup();
  await locks.acquire("booking:1", A);
  assert.equal(await locks.forceRelease("booking:1"), true);
  assert.equal(await locks.heartbeat("booking:1", "tab-a"), false);
});

test("release by a non-owner is a no-op; by the owner frees the item", async () => {
  const { locks, events } = setup();
  await locks.acquire("booking:1", A);
  events.length = 0;
  await locks.release("booking:1", "tab-b");
  assert.equal(await locks.heartbeat("booking:1", "tab-a"), true);
  assert.deepEqual(events, []);
  await locks.release("booking:1", "tab-a");
  assert.equal(await locks.heartbeat("booking:1", "tab-a"), false);
  assert.deepEqual(events, [{ type: "lock", payload: { key: "booking:1" } }]);
});

test("lock events are broadcast on acquire, release and force-release", async () => {
  const { locks, events } = setup();
  await locks.acquire("item:5", A);
  await locks.release("item:5", "tab-a");
  await locks.acquire("item:5", B);
  await locks.forceRelease("item:5");
  assert.deepEqual(events, Array(4).fill({ type: "lock", payload: { key: "item:5" } }));
});

test("a failed acquire does not broadcast", async () => {
  const { locks, events } = setup();
  await locks.acquire("booking:1", A);
  events.length = 0;
  await locks.acquire("booking:1", B);
  assert.deepEqual(events, []);
});

/* ---------------- routes ---------------- */


/* ---------------- routes ---------------- */

async function startApp() {
  const ctx = setup();
  const requireAuth = (req, res, next) => {
    const bearer = (req.headers.authorization || "").replace(/^Bearer /, "");
    const tz = req.headers["x-tz"] || bearer;
    if (!tz) return res.status(401).json({ code: "NO_TOKEN" });
    if (!USERS[tz]) return res.status(401).json({ code: "TOKEN_INVALID" });
    req.user = { tz };
    return next();
  };
  const loadActor = (req, res, next) => { req.actor = USERS[req.user.tz]; next(); };
  const app = express();
  app.use(express.json());
  app.use("/api/locks", createLockRouter({ requireAuth, loadActor, locks: ctx.locks }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, { tz, client, body } = {}) => {
    const headers = { "content-type": "application/json" };
    if (tz) headers["x-tz"] = tz;
    if (client) headers["x-client-id"] = client;
    const res = await fetch(`${base}/api/locks${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let parsed = text;
    try { parsed = JSON.parse(text); } catch { /* an unknown route answers HTML */ }
    return { status: res.status, body: parsed };
  };
  return { ...ctx, server, call, base };
}

test("routes: acquire, locked by another tab (even the same user), release", async () => {
  const { server, call } = await startApp();
  try {
    const key = { key: `booking:${ID}` };
    const first = await call("POST", "/acquire", { tz: DANA.tz, client: "tab-1", body: key });
    assert.equal(first.status, 200);
    assert.equal(first.body.ok, true);
    const same = await call("POST", "/acquire", { tz: DANA.tz, client: "tab-2", body: key });
    assert.equal(same.status, 423);
    assert.deepEqual(same.body, { ok: false, code: "LOCKED", holder: { name: "דנה כהן", tz: DANA.tz }, message: `הפריט פתוח כרגע אצל דנה כהן (${DANA.tz})` });
    const view = await call("GET", `/${encodeURIComponent(key.key)}`, { tz: YOSI.tz, client: "tab-3" });
    assert.deepEqual(view.body, { ok: true, holder: { name: "דנה כהן", tz: DANA.tz } });
    const own = await call("GET", `/${key.key}`, { tz: DANA.tz, client: "tab-1" });
    assert.deepEqual(own.body, { ok: true, holder: null });
    assert.equal((await call("POST", "/release", { tz: DANA.tz, client: "tab-1", body: key })).status, 200);
    assert.equal((await call("POST", "/acquire", { tz: YOSI.tz, client: "tab-3", body: key })).status, 200);
  } finally { server.close(); }
});

test("routes: release accepts the client id and token from the body (sendBeacon)", async () => {
  const { server, call, base } = await startApp();
  try {
    const key = { key: `booking:${ID}` };
    assert.equal((await call("POST", "/acquire", { tz: DANA.tz, client: "tab-1", body: key })).status, 200);
    const res = await fetch(`${base}/api/locks/release`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...key, clientId: "tab-1", token: DANA.tz }),
    });
    assert.equal(res.status, 200);
    assert.equal((await call("POST", "/acquire", { tz: YOSI.tz, client: "tab-2", body: key })).status, 200);
  } finally { server.close(); }
});

test("routes: a beacon release with a bad token is 401 and a non-owner client id leaves the lock held", async () => {
  const { server, call, base } = await startApp();
  try {
    const key = { key: `booking:${ID}` };
    assert.equal((await call("POST", "/acquire", { tz: DANA.tz, client: "tab-1", body: key })).status, 200);
    const beacon = (payload) => fetch(`${base}/api/locks/release`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...key, ...payload }),
    });
    assert.equal((await beacon({ clientId: "tab-1", token: "not-a-token" })).status, 401);
    assert.equal((await call("POST", "/acquire", { tz: YOSI.tz, client: "tab-2", body: key })).status, 423, "still held");
    assert.equal((await beacon({ clientId: "tab-2", token: YOSI.tz })).status, 200);
    assert.equal((await call("POST", "/acquire", { tz: YOSI.tz, client: "tab-2", body: key })).status, 423, "a non-owner release changes nothing");
  } finally { server.close(); }
});

test("routes: heartbeat is 200 while held and 410 LOST after a force-release; no force-release route", async () => {
  const { server, call, locks } = await startApp();
  try {
    const key = { key: `item:${ID}` };
    await call("POST", "/acquire", { tz: DANA.tz, client: "tab-1", body: key });
    assert.equal((await call("POST", "/heartbeat", { tz: DANA.tz, client: "tab-1", body: key })).status, 200);
    assert.equal((await call("POST", "/force-release", { tz: YOSI.tz, client: "tab-9", body: key })).status, 404);
    await locks.forceRelease(key.key);
    const lost = await call("POST", "/heartbeat", { tz: DANA.tz, client: "tab-1", body: key });
    assert.equal(lost.status, 410);
    assert.deepEqual(lost.body, { ok: false, code: "LOST" });
  } finally { server.close(); }
});

test("routes: bad keys and a missing client id are 400; no auth is 401", async () => {
  const { server, call } = await startApp();
  try {
    for (const key of ["", "booking:1", "booking:", `booking:${ID}:2`, `Booking:${ID}`, `booking:${"g".repeat(24)}`, `:${ID}`, "booking:a b", undefined, 7]) {
      const res = await call("POST", "/acquire", { tz: DANA.tz, client: "tab-1", body: { key } });
      assert.equal(res.status, 400, String(key));
    }
    assert.equal((await call("GET", "/nope", { tz: DANA.tz, client: "tab-1" })).status, 400);
    assert.equal((await call("POST", "/acquire", { tz: DANA.tz, body: { key: `booking:${ID}` } })).status, 400);
    assert.equal((await call("POST", "/acquire", { client: "tab-1", body: { key: `booking:${ID}` } })).status, 401);
    for (const key of [`booking:${ID}`, `food-item:${ID}`, `user:${ID.toUpperCase()}`]) {
      assert.equal((await call("POST", "/acquire", { tz: DANA.tz, client: "tab-1", body: { key } })).status, 200, key);
    }
  } finally { server.close(); }
});

test("routes: the 423 answer carries the Hebrew holder message, without () for an empty tz", async () => {
  const { server, call, locks } = await startApp();
  try {
    await locks.acquire(`booking:${ID}`, A);
    const res = await call("POST", "/acquire", { tz: DANA.tz, client: "tab-1", body: { key: `booking:${ID}` } });
    assert.equal(res.status, 423);
    assert.equal(res.body.message, "הפריט פתוח כרגע אצל Aa Aa (t-a)");
    await locks.acquire(`item:${ID}`, { ...A, tz: "" });
    const bare = await call("POST", "/acquire", { tz: DANA.tz, client: "tab-1", body: { key: `item:${ID}` } });
    assert.equal(bare.body.message, "הפריט פתוח כרגע אצל Aa Aa");
  } finally { server.close(); }
});

test("routes: acquire says whether it created the lock or refreshed this tab's own", async () => {
  const { server, call } = await startApp();
  try {
    const key = { key: `booking:${ID}` };
    const first = await call("POST", "/acquire", { tz: DANA.tz, client: "tab-1", body: key });
    assert.equal(first.body.created, true);
    const again = await call("POST", "/acquire", { tz: DANA.tz, client: "tab-1", body: key });
    assert.equal(again.body.created, false);
  } finally { server.close(); }
});

test("the Locks collection has a TTL index on expiresAt", () => {
  const { LOCK_INDEXES } = require("../Entities/Lock/Lock.model");
  const ttl = LOCK_INDEXES.find((index) => index.key.expiresAt === 1);
  assert.ok(ttl, "TTL index declared");
  assert.equal(ttl.options.expireAfterSeconds, 0);
});

test("an ObjectId in the key is matched in any letter case (MongoDB reads both as one record)", async () => {
  const { locks, events } = setup();
  const id = "abcdef123456abcdef123456";
  assert.equal((await locks.acquire(`booking:${id}`, A)).ok, true);
  assert.deepEqual(await locks.holderOf(`booking:${id.toUpperCase()}`, "tab-b"), { name: "Aa Aa", tz: "t-a" });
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

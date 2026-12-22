// The item locks model (Entities/Lock/lock.model.js) on a real MongoDB, with
// the locks service on it: one holder per key, even when two tabs try at once.
const test = require("node:test");
const assert = require("node:assert/strict");
const { useTestDb } = require("./helpers/testDb");
const { LockModelDef, ensureLockIndexes, Lock } = require("../Entities/Lock/lock.model");
const { createLocks } = require("../services/locks");

const db = useTestDb(test);
const A = { clientId: "tab-a", userId: "1", name: "דנה" };
const B = { clientId: "tab-b", userId: "2", name: "יוסי" };
const KEY = "booking:" + "c".repeat(24);

test.before(async () => { await ensureLockIndexes().catch(() => {}); });

test("the model: find by key, a conditional acquire (E11000 when another holds it), refresh and remove", async (t) => {
  if (!db.available(t)) return;
  const now = new Date();
  const later = new Date(now.getTime() + 60000);
  const row = { key: "k", clientId: "tab-a", userId: "1", name: "דנה", acquiredAt: now, heartbeatAt: now, expiresAt: later };
  const made = await LockModelDef.acquire({ key: "k", $or: [{ expiresAt: { $lt: now } }, { clientId: "tab-a" }] }, { ...row, junk: 1 });
  assert.equal(made.clientId, "tab-a");
  assert.equal("junk" in made, false);
  await assert.rejects(LockModelDef.acquire({ key: "k", $or: [{ expiresAt: { $lt: now } }, { clientId: "tab-b" }] }, { ...row, clientId: "tab-b" }), (e) => e.code === 11000);
  assert.equal((await LockModelDef.findByKey("k")).name, "דנה");
  assert.equal(await LockModelDef.findByKey("none"), null);
  assert.equal(await LockModelDef.refresh({ key: "k", clientId: "tab-b" }, { expiresAt: later }), null);
  assert.ok(await LockModelDef.refresh({ key: "k", clientId: "tab-a" }, { expiresAt: later }));
  assert.equal(await LockModelDef.remove({ key: "k", clientId: "tab-b" }), 0);
  assert.equal(await LockModelDef.remove({ key: "k" }), 1);
  await assert.rejects(Lock.create({ key: "x" }), /clientId/);
});

test("the service on the real model: two tabs at once, one wins; the other sees the holder", async (t) => {
  if (!db.available(t)) return;
  const locks = createLocks({ model: LockModelDef, hub: { broadcastStaff() {} } });
  const results = await Promise.all([locks.acquire(KEY, A), locks.acquire(KEY, B)]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  const loser = results.find((r) => !r.ok);
  assert.ok(["דנה", "יוסי"].includes(loser.holder.name));
  const winner = results.find((r) => r.ok).lock.clientId;
  assert.equal(await locks.heartbeat(KEY, winner), true);
  await locks.release(KEY, winner);
  assert.equal(await locks.holderOf(KEY, "someone"), null);
});

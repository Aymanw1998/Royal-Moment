// The phone notifications' models (Entities/Push/push.model.js) on a real
// MongoDB: the subscriptions (one per device endpoint) and the one switch row.
const test = require("node:test");
const assert = require("node:assert/strict");
const { useTestDb } = require("./helpers/testDb");
const { PushSubscriptionModelDef, PushSettingsModelDef, ensurePushSubscriptionIndexes } = require("../Entities/Push/push.model");

const db = useTestDb(test);
const sub = (n, over = {}) => ({ userId: "u1", hallId: "a".repeat(24), endpoint: `https://fcm.googleapis.com/${n}`, keys: { p256dh: "p" + n, auth: "a" + n }, createdAt: new Date(1000 * n), ...over });

test.before(async () => { await ensurePushSubscriptionIndexes().catch(() => {}); });

test("subscriptions: one row per endpoint (the latest owner wins), by users, own delete, the newest kept", async (t) => {
  if (!db.available(t)) return;
  await PushSubscriptionModelDef.upsert({ ...sub(1), junk: 1 });
  await PushSubscriptionModelDef.upsert(sub(1, { userId: "u2" }));
  assert.equal(await db.raw("PushSubscriptions").countDocuments({}), 1);
  assert.deepEqual((await PushSubscriptionModelDef.listUsers(["u2"])).map((r) => [r.userId, r.keys.auth, "junk" in r]), [["u2", "a1", false]]);
  assert.deepEqual(await PushSubscriptionModelDef.listUsers([]), []);
  assert.equal(await PushSubscriptionModelDef.remove(sub(1).endpoint, "u1"), 0, "another user's row stays");
  assert.equal(await PushSubscriptionModelDef.remove(sub(1).endpoint, "u2"), 1);
  for (const n of [1, 2, 3, 4]) await PushSubscriptionModelDef.upsert(sub(n));
  assert.equal(await PushSubscriptionModelDef.trimOwner("u1", 2), 2);
  assert.deepEqual((await PushSubscriptionModelDef.listUsers(["u1"])).map((r) => r.keys.p256dh).sort(), ["p3", "p4"]);
  await assert.rejects(PushSubscriptionModelDef.upsert({ userId: "u1", keys: {} }), /required/);
});

test("the switch: none at first, then the one row (its keys stay on the server)", async (t) => {
  if (!db.available(t)) return;
  assert.equal(await PushSettingsModelDef.read(), null);
  await PushSettingsModelDef.write({ enabled: true, publicKey: "pub", privateKey: "priv", subject: "https://x", updatedAt: new Date(), updatedBy: "r" });
  await PushSettingsModelDef.write({ enabled: false, updatedAt: new Date(), updatedBy: "r" });
  const row = await PushSettingsModelDef.read();
  assert.equal(row.enabled, false);
  assert.equal(row.publicKey, "pub", "the keys made before are kept");
  assert.equal(row.name, "push");
  assert.equal(await db.raw("PushSettings").countDocuments({}), 1);
});

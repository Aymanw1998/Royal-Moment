// Phone notifications: the sending service (utils/push) on the real models,
// and /api/push on the real server, on a real test database (helpers/app).
// Only the push services themselves (webpush) are stand-ins.
const assert = require("node:assert/strict");
const test = require("node:test");
const { useApp } = require("./helpers/app");
const pushModule = require("../utils/push");
const { createPush } = pushModule;
const { PushSubscription, PushSubscriptionModelDef: subscriptions, PushSettingsModelDef: settings, PUSH_SUBSCRIPTION_INDEXES } = require("../Entities/Push/push.model");

const app = useApp(test);
const ENV = { VAPID_PUBLIC_KEY: "pub-key", VAPID_PRIVATE_KEY: "priv-key", VAPID_SUBJECT: "mailto:ops@example.com" };
const sub = (n, extra) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { p256dh: `p${n}`, auth: `a${n}` }, ...extra });
const U1 = "1".repeat(24), U2 = "2".repeat(24);

// Empty collections, then these subscriptions stored.
async function given(rows = []) {
  await PushSubscription.deleteMany({});
  await require("../Entities/Push/push.model").PushSettings.deleteMany({});
  let n = 0;
  for (const row of rows) await subscriptions.upsert({ createdAt: new Date(++n), ...row });
}
const endpoints = async () => (await PushSubscription.find({}).sort({ createdAt: 1 }).lean()).map((d) => d.endpoint);

function stubWebpush(failures = {}) {
  const calls = [];
  return {
    calls,
    async sendNotification(subscription, payload, options) {
      calls.push({ endpoint: subscription.endpoint, payload, options });
      if (failures[subscription.endpoint]) throw Object.assign(new Error("gone"), { statusCode: failures[subscription.endpoint] });
      return { statusCode: 201 };
    },
  };
}

const keyMaker = () => {
  let n = 0;
  return Object.assign(stubWebpush(), { generateVAPIDKeys: () => { n += 1; return { publicKey: `made-pub-${n}`, privateKey: `made-priv-${n}` }; } });
};


test("sendToUsers sends only to that user, to every one of their devices", async (t) => {
  if (!app.available(t)) return;
  await given([{ userId: U1, ...sub(1) }, { userId: U1, ...sub(2) }, { userId: U2, ...sub(3) }]);
  const webpush = stubWebpush();
  const push = createPush({ webpush, subscriptions, env: ENV });
  const payload = { title: "t", body: "b", url: "/x" };
  const result = await push.sendToUsers([U1], payload);
  assert.deepEqual(result, { sent: 2, removed: 0 });
  assert.deepEqual(webpush.calls.map((c) => c.endpoint).sort(), ["https://fcm.googleapis.com/fcm/send/1", "https://fcm.googleapis.com/fcm/send/2"]);
  assert.equal(webpush.calls[0].payload, JSON.stringify(payload));
});

test("a 410 or 404 removes that subscription, the others still get the push", async (t) => {
  if (!app.available(t)) return;
  for (const code of [410, 404]) {
    await given([{ userId: U1, ...sub(1) }, { userId: U1, ...sub(2) }]);
    const webpush = stubWebpush({ "https://fcm.googleapis.com/fcm/send/1": code });
    const push = createPush({ webpush, subscriptions, env: ENV });
    assert.deepEqual(await push.sendToUsers([U1], { title: "t", body: "b", url: "/" }), { sent: 1, removed: 1 });
    assert.deepEqual(await endpoints(), ["https://fcm.googleapis.com/fcm/send/2"]);
    assert.equal(webpush.calls.length, 2);
  }
});

test("other failures keep the subscription and are not counted as sent", async (t) => {
  if (!app.available(t)) return;
  await given([{ userId: U1, ...sub(1) }]);
  const push = createPush({ webpush: stubWebpush({ "https://fcm.googleapis.com/fcm/send/1": 500 }), subscriptions, env: ENV });
  assert.deepEqual(await push.sendToUsers([U1], { title: "t", body: "b", url: "/" }), { sent: 0, removed: 0 });
  assert.equal((await endpoints()).length, 1);
});

test("with no VAPID keys every send is a no-op and webpush is never called", async (t) => {
  if (!app.available(t)) return;
  await given([{ userId: U1, ...sub(1) }]);
  const webpush = stubWebpush();
  const push = createPush({ webpush, subscriptions, env: {} });
  assert.equal(await push.publicKey(), null);
  assert.deepEqual(await push.sendToUsers([U1], { title: "t", body: "b", url: "/" }), { sent: 0, removed: 0 });
  assert.equal(webpush.calls.length, 0);
});

test("the model is unique by endpoint", () => {
  assert.deepEqual(PUSH_SUBSCRIPTION_INDEXES, [{ key: { endpoint: 1 }, options: { unique: true } }]);
  assert.equal(PushSubscription.collection.collectionName, "PushSubscriptions");
});

test("a failed send is logged once with status and host only", async (t) => {
  if (!app.available(t)) return;
  await given([{ userId: U1, ...sub(1) }, { userId: U1, ...sub(2) }]);
  const webpush = stubWebpush({ "https://fcm.googleapis.com/fcm/send/1": 500, "https://fcm.googleapis.com/fcm/send/2": 429 });
  const lines = [];
  const original = console.log;
  console.log = (...args) => lines.push(args.join(" "));
  try {
    await createPush({ webpush, subscriptions, env: ENV }).sendToUsers([U1], { title: "t", body: "b", url: "/" });
  } finally { console.log = original; }
  assert.equal(lines.length, 1);
  assert.match(lines[0], /500@fcm.googleapis.com/);
  assert.match(lines[0], /429@fcm.googleapis.com/);
  assert.ok(!lines[0].includes("/fcm/send/") && !lines[0].includes("p1"));
});

// ---- the admin switch: one row, keys made on the first switch-on when the
// environment has none.

test("no keys and no row: off; switching on makes keys once, off keeps them, on again reuses them", async (t) => {
  if (!app.available(t)) return;
  await given([{ userId: U1, ...sub(1) }]);
  const webpush = keyMaker();
  const push = createPush({ webpush, subscriptions, settings, env: {} });
  assert.deepEqual(await push.status(), { enabled: false, keysFrom: "none" });
  assert.equal(await push.publicKey(), null);

  assert.deepEqual(await push.setEnabled(true, { subject: "https://example.org", by: "900" }), { enabled: true, keysFrom: "server" });
  assert.equal(await push.publicKey(), "made-pub-1");
  assert.equal((await settings.read()).updatedBy, "900");
  await push.sendToUsers([U1], { title: "t", body: "b", url: "/" });
  assert.deepEqual(webpush.calls[0].options.vapidDetails, { subject: "https://example.org", publicKey: "made-pub-1", privateKey: "made-priv-1" });

  assert.deepEqual(await push.setEnabled(false), { enabled: false, keysFrom: "server" });
  assert.equal(await push.publicKey(), null);
  assert.deepEqual(await push.sendToUsers([U1], { title: "t", body: "b", url: "/" }), { sent: 0, removed: 0 });
  assert.equal(webpush.calls.length, 1);

  await push.setEnabled(true, { subject: "https://other.org" });
  assert.equal(await push.publicKey(), "made-pub-1");
  assert.equal((await settings.read()).subject, "https://example.org");
});

test("keys in the environment: on with no row, the switch turns them off and on, nothing is stored", async (t) => {
  if (!app.available(t)) return;
  await given();
  const push = createPush({ webpush: keyMaker(), subscriptions, settings, env: ENV });
  assert.deepEqual(await push.status(), { enabled: true, keysFrom: "env" });
  assert.equal(await push.publicKey(), "pub-key");
  await push.setEnabled(false);
  assert.equal(await push.publicKey(), null);
  assert.equal((await settings.read()).privateKey, undefined);
  await push.setEnabled(true);
  assert.equal(await push.publicKey(), "pub-key");
  assert.equal((await settings.read()).privateKey, undefined);
});

test("another process's switch is read again after 30 seconds; a failed read means off", async (t) => {
  if (!app.available(t)) return;
  await given();
  await settings.write({ enabled: true, publicKey: "p", privateKey: "k", subject: "https://x.org" });
  let clock = 0;
  const push = createPush({ webpush: keyMaker(), subscriptions, settings, env: {}, now: () => clock });
  assert.equal(await push.publicKey(), "p");
  await settings.write({ enabled: false }); // another server process switched it off
  clock = 29 * 1000;
  assert.equal(await push.publicKey(), "p");
  clock = 31 * 1000;
  assert.equal(await push.publicKey(), null);

  const broken = createPush({ webpush: keyMaker(), subscriptions, settings: { read: async () => { throw new Error("db down"); }, write: settings.write }, env: ENV });
  assert.equal(await broken.publicKey(), null);
});

test("two first switch-ons at once make one key pair", async (t) => {
  if (!app.available(t)) return;
  await given();
  const slow = { read: async () => { await new Promise((r) => setTimeout(r, 5)); return settings.read(); }, write: (data) => settings.write(data) };
  const push = createPush({ webpush: keyMaker(), subscriptions, settings: slow, env: {} });
  await Promise.all([push.setEnabled(true, { subject: "https://a.org" }), push.setEnabled(true, { subject: "https://a.org" })]);
  assert.equal((await settings.read()).publicKey, "made-pub-1");
  assert.equal(await push.publicKey(), "made-pub-1");
});

test("a read that started before a switch-off does not bring the old state back", async (t) => {
  if (!app.available(t)) return;
  await given();
  await settings.write({ enabled: true, publicKey: "p", privateKey: "k", subject: "https://x.org" });
  let release;
  const stalled = {
    async read() {
      const row = await settings.read();
      if (release === undefined) await new Promise((r) => { release = r; });
      return row;
    },
    write: (data) => settings.write(data),
  };
  const push = createPush({ webpush: keyMaker(), subscriptions, settings: stalled, env: {} });
  const early = push.publicKey(); // stalls holding enabled: true
  await new Promise((r) => setTimeout(r, 20));
  await push.setEnabled(false);
  release();
  assert.equal(await early, "p");
  assert.equal(await push.publicKey(), null);
});

// ---- /api/push on the real server; the sending service is one made here.

async function startApp(env = ENV) {
  await given();
  const hall = await app.hall();
  const dana = await app.user({ hallId: hall._id, role: "employee" });
  const yosi = await app.user({ hallId: hall._id, role: "employee" });
  const root = await app.user();
  const push = app.swap(pushModule, "push", createPush({ webpush: keyMaker(), subscriptions, settings, env }));
  const call = (method, path, { as, body } = {}) => app.call(method, "/api/push" + path, { as, body });
  return { hall, dana, yosi, root, push, call };
}

test("GET /api/push/key is public and returns the env public key", async (t) => {
  if (!app.available(t)) return;
  const { call } = await startApp();
  const res = await call("GET", "/key");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true, key: "pub-key" });
});

test("subscribe: 401 without a token; twice with the same endpoint keeps one row; delete removes it", async (t) => {
  if (!app.available(t)) return;
  const { hall, dana, yosi, call } = await startApp();
  assert.equal((await call("POST", "/subscribe", { body: { subscription: sub(1) } })).status, 401);
  assert.equal((await call("POST", "/subscribe", { as: dana, body: { subscription: sub(1) } })).status, 200);
  assert.equal((await call("POST", "/subscribe", { as: dana, body: { subscription: sub(1) } })).status, 200);
  const rows = await PushSubscription.find({}).lean();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].userId, dana._id);
  assert.equal(rows[0].hallId, hall._id, "it carries the user's hall");
  assert.equal(rows[0].tz, undefined, "the subscription is the user's, not their ID number's");
  assert.equal((await call("POST", "/subscribe", { as: dana, body: { subscription: { endpoint: "x" } } })).status, 400);
  assert.equal((await call("DELETE", "/subscribe", { body: { subscription: sub(1) } })).status, 401);
  await call("DELETE", "/subscribe", { as: yosi, body: { subscription: sub(1) } });
  assert.equal((await endpoints()).length, 1, "another user's delete changes nothing");
  assert.equal((await call("DELETE", "/subscribe", { as: dana, body: { subscription: sub(1) } })).status, 200);
  assert.equal((await endpoints()).length, 0);
});

test("root's subscribe is accepted and ignored (root gets no phone notifications)", async (t) => {
  if (!app.available(t)) return;
  const { root, call } = await startApp();
  assert.equal((await call("POST", "/subscribe", { as: root, body: { subscription: sub(1) } })).status, 200);
  assert.deepEqual(await endpoints(), []);
});

test("only real push-service endpoints are accepted; everything else is 400", async (t) => {
  if (!app.available(t)) return;
  const { dana, call } = await startApp();
  const keys = { p256dh: "p", auth: "a" };
  for (const endpoint of [
    "https://127.0.0.1/x", "https://localhost/x", "https://evil.example.com/x",
    "https://fcm.googleapis.com.evil.com/x", "https://evilfcm.googleapis.com/x", "https://push.services.mozilla.com/x",
    "https://fcm.googleapis.com@evil.com/x", "http://fcm.googleapis.com/x", "https://x.notify.windows.com.evil.com/x",
    "https://fcm.googleapis.com:8443/x", "not a url",
  ]) {
    assert.equal((await call("POST", "/subscribe", { as: dana, body: { subscription: { endpoint, keys } } })).status, 400, endpoint);
  }
  assert.deepEqual(await endpoints(), []);
  for (const endpoint of [
    "https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://db5p.notify.windows.com/w/?token=abc", "https://web.push.apple.com/abc", "https://x.push.apple.com/abc",
  ]) {
    assert.equal((await call("POST", "/subscribe", { as: dana, body: { subscription: { endpoint, keys } } })).status, 200, endpoint);
  }
});

test("length limits answer 400", async (t) => {
  if (!app.available(t)) return;
  const { dana, call } = await startApp();
  const ok = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "p", auth: "a" } };
  const longEndpoint = `https://fcm.googleapis.com/${"a".repeat(1000)}`;
  assert.equal((await call("POST", "/subscribe", { as: dana, body: { subscription: { ...ok, endpoint: longEndpoint } } })).status, 400);
  assert.equal((await call("POST", "/subscribe", { as: dana, body: { subscription: { ...ok, keys: { p256dh: "p".repeat(201), auth: "a" } } } })).status, 400);
  assert.equal((await call("POST", "/subscribe", { as: dana, body: { subscription: { ...ok, keys: { p256dh: "p", auth: "a".repeat(201) } } } })).status, 400);
  assert.equal((await call("POST", "/subscribe", { as: dana, body: { subscription: ok } })).status, 200);
});

test("an owner keeps at most 10 subscriptions: the 11th removes the oldest", async (t) => {
  if (!app.available(t)) return;
  const { dana, call } = await startApp();
  for (let n = 1; n <= 11; n += 1) {
    assert.equal((await call("POST", "/subscribe", { as: dana, body: { subscription: sub(n) } })).status, 200);
    await new Promise((r) => setTimeout(r, 3));
  }
  const ends = await endpoints();
  assert.equal(ends.length, 10);
  assert.ok(!ends.includes(sub(1).endpoint));
  assert.ok(ends.includes(sub(11).endpoint));
});

test("GET/PUT /api/push/settings: signed in only, only root switches, a boolean only, never the keys", async (t) => {
  if (!app.available(t)) return;
  const { dana, root, call } = await startApp({});
  assert.equal((await call("PUT", "/settings", { as: dana, body: { enabled: true } })).status, 404, "a hall's user cannot switch the whole system");
  assert.equal((await call("GET", "/settings")).status, 401);
  assert.equal((await call("PUT", "/settings", { body: { enabled: true } })).status, 401);
  assert.equal(await settings.read(), null);
  assert.equal((await call("PUT", "/settings", { as: root, body: { enabled: "yes" } })).status, 400);

  const on = await call("PUT", "/settings", { as: root, body: { enabled: true } });
  assert.equal(on.status, 200);
  assert.deepEqual(on.body, { ok: true, enabled: true, keysFrom: "server" });
  assert.ok(!JSON.stringify(on.body).includes("made-"));
  assert.equal((await settings.read()).subject, app.base.replace("http://", "https://"));
  assert.deepEqual((await call("GET", "/settings", { as: root })).body, { ok: true, enabled: true, keysFrom: "server" });
  const key = await call("GET", "/key");
  assert.equal(key.headers.get("cache-control"), "no-store");
  assert.deepEqual(key.body, { ok: true, key: "made-pub-1" });
});

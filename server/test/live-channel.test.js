// The signed-in live channel: tickets, the SSE stream, the bus and the
// overlap cursor, and the fatal shutdown that ends the open streams. The real
// server on a real test database (helpers/app).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const { useApp } = require("./helpers/app");
const { LiveEvent, LiveTicket, LiveEventModelDef, LIVE_TICKET_INDEXES, LIVE_EVENT_INDEXES } = require("../Entities/Live/live.model");
const { createLiveBus } = require("../services/liveBus");
const { ensureIndexes } = require("../utils/ensureIndexes");
const { createOverlapCursor } = require("../services/overlapCursor");
const live = require("../Entities/Live/live.controller");
const { UserModelDef } = require("../Entities/Users/user.model");
const { HallModelDef } = require("../Entities/Halls/hall.model");

const app = useApp(test);

// Users A and B (and C) of one hall; the stream polls every 15 ms, pings every
// 30 ms and reads from the beginning; clock.now is the server's time (ms).
async function startApp({ timing = {}, clock = null } = {}) {
  await LiveEvent.deleteMany({});
  await LiveTicket.deleteMany({});
  const hall = await app.hall();
  const a = await app.user({ hallId: hall._id, role: "manager", firstName: "Aa", lastName: "Aa" });
  const b = await app.user({ hallId: hall._id, role: "manager", firstName: "Bb", lastName: "Bb" });
  const c = await app.user({ hallId: hall._id, role: "manager", firstName: "Cc", lastName: "Cc" });
  for (const [key, value] of Object.entries({ pollMs: 15, pingMs: 30, startAt: 0, ...timing })) app.swap(live.timing, key, value);
  if (clock) app.swap(require("../utils/clock"), "now", () => new Date(clock.now));
  const bus = createLiveBus({ model: LiveEventModelDef, now: () => new Date(clock ? clock.now : Date.now()) });
  return { hall, a, b, c, bus };
}

const getTicket = async (as) => app.call("POST", "/api/live/ticket", { as });

// Reads the stream for `ms`, then disconnects. Non-200 answers come back as JSON.
// onOpen runs once the stream is open.
async function readStream(ticket, ms = 250, base = app.base, onOpen = null) {
  const controller = new AbortController();
  const res = await fetch(`${base}/api/live/stream?ticket=${encodeURIComponent(ticket)}`, { signal: controller.signal });
  if (res.status !== 200) return { status: res.status, body: await res.json() };
  const timer = setTimeout(() => controller.abort(), ms);
  onOpen?.();
  const decoder = new TextDecoder();
  let text = "";
  let ended = false; // the server closed the stream before we disconnected
  try {
    for await (const chunk of res.body) text += decoder.decode(chunk, { stream: true });
    ended = true;
  } catch { /* aborted */ } finally { clearTimeout(timer); }
  return { status: 200, text, ended, type: res.headers.get("content-type") };
}

const parseEvents = (text) => text.split("\n\n").map((block) => {
  const lines = block.split("\n");
  const event = lines.find((l) => l.startsWith("event: "));
  const data = lines.find((l) => l.startsWith("data: "));
  return event && { event: event.slice(7), data: JSON.parse(data.slice(6)) };
}).filter(Boolean);




/* ---------------- tickets and the stream ---------------- */

test("a signed-in user gets a ticket; only its hash is stored", async (t) => {
  if (!app.available(t)) return;
  const { a, hall } = await startApp();
  const { status, body } = await getTicket(a);
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.ok(typeof body.ticket === "string" && body.ticket.length >= 32);
  const docs = await LiveTicket.find({}).lean();
  assert.equal(docs.length, 1);
  assert.equal("tz" in docs[0], false, "events go by user id, not ID number");
  assert.equal(docs[0].userId, a._id);
  assert.equal(docs[0].hallId, hall._id);
  assert.equal(docs[0].cv, 0);
  assert.ok(!JSON.stringify(docs).includes(body.ticket), "raw ticket stored");
  assert.equal((await app.call("POST", "/api/live/ticket")).status, 401);
});

test("a ticket works once; the second use is 401", async (t) => {
  if (!app.available(t)) return;
  const { a, bus } = await startApp();
  await bus.publish(a._id, "change", { action: "file_renamed" });
  const { body } = await getTicket(a);
  const first = await readStream(body.ticket);
  assert.equal(first.status, 200);
  assert.match(first.type, /text\/event-stream/);
  assert.deepEqual(parseEvents(first.text), [{ event: "change", data: { action: "file_renamed" } }]);
  const second = await readStream(body.ticket);
  assert.equal(second.status, 401);
  assert.equal(second.body.code, "TICKET_INVALID");
});

test("an expired ticket (61 s) is 401", async (t) => {
  if (!app.available(t)) return;
  const clock = { now: Date.UTC(2026, 9, 20, 10, 0, 0) };
  const { a } = await startApp({ clock });
  const { body } = await getTicket(a);
  clock.now += 61 * 1000;
  const res = await readStream(body.ticket);
  assert.equal(res.status, 401);
  assert.equal(res.body.code, "TICKET_INVALID");
});

test("a missing or unknown ticket is 401", async (t) => {
  if (!app.available(t)) return;
  await startApp();
  assert.equal((await readStream("")).status, 401);
  assert.equal((await readStream("not-a-ticket")).status, 401);
});

test("user A's ticket never yields user B's events", async (t) => {
  if (!app.available(t)) return;
  const { a, b, bus } = await startApp();
  await bus.publish(b._id, "change", { action: "secret-b" });
  await bus.publish(a._id, "change", { action: "mine-a" });
  const { body } = await getTicket(a);
  const res = await readStream(body.ticket, 350);
  assert.equal(res.status, 200);
  assert.ok(!res.text.includes("secret-b"));
  assert.deepEqual(parseEvents(res.text).map((e) => e.data.action), ["mine-a"]);
});

test("events published while connected arrive, and a ping comment keeps the stream alive", async (t) => {
  if (!app.available(t)) return;
  const { a, bus } = await startApp();
  const { body } = await getTicket(a);
  setTimeout(() => bus.publish(a._id, "change", { action: "later" }), 40);
  const res = await readStream(body.ticket, 350);
  assert.deepEqual(parseEvents(res.text).map((e) => e.data.action), ["later"]);
  assert.match(res.text, /^: ping$/m);
});

test("a disabled or deleted user's ticket is refused, and a password change ends it", async (t) => {
  if (!app.available(t)) return;
  const { a, b, c } = await startApp();
  const aTicket = (await getTicket(a)).body.ticket;
  const bTicket = (await getTicket(b)).body.ticket;
  const cTicket = (await getTicket(c)).body.ticket;
  await UserModelDef.update(a._id, { active: false });
  await require("../Entities/Users/user.model").User.deleteOne({ _id: b._id });
  await UserModelDef.update(c._id, { credentialVersion: 1 });
  const disabled = await readStream(aTicket);
  assert.equal(disabled.status, 401);
  assert.equal(disabled.body.code, "USER_NOT_FOUND");
  const gone = await readStream(bTicket);
  assert.equal(gone.status, 401);
  assert.equal(gone.body.code, "USER_NOT_FOUND");
  const changed = await readStream(cTicket);
  assert.equal(changed.status, 401);
  assert.equal(changed.body.code, "SESSION_ENDED");
  // A disabled user cannot get a ticket either.
  assert.equal((await getTicket(a)).status, 401);
});

test("events that commit late, with an earlier time, are each delivered exactly once", async (t) => {
  if (!app.available(t)) return;
  const clock = { now: Date.UTC(2026, 9, 20, 10, 0, 0) };
  const { a, bus } = await startApp({ clock });
  await bus.publish(a._id, "change", { action: "second" });
  const { body } = await getTicket(a);
  // Another process commits a row with an earlier "at" after this stream has
  // already polled past it.
  setTimeout(() => {
    LiveEventModelDef.create({ recipientId: a._id, type: "change", payload: { action: "first" }, at: new Date(clock.now - 5000) });
    clock.now += 5000;
  }, 60);
  const res = await readStream(body.ticket, 300);
  assert.deepEqual(parseEvents(res.text).map((e) => e.data.action), ["second", "first"]);
});

test("the stream re-checks the user and ends once they are disabled", async (t) => {
  if (!app.available(t)) return;
  const { a } = await startApp({ timing: { recheckEveryPolls: 2 } });
  const { body } = await getTicket(a);
  const res = await readStream(body.ticket, 1000, app.base, () => UserModelDef.update(a._id, { active: false }));
  assert.equal(res.ended, true, "stream still open after the user was disabled");
});

test("the stream re-checks the user and ends once their hall is deactivated", async (t) => {
  if (!app.available(t)) return;
  const { a, hall } = await startApp({ timing: { recheckEveryPolls: 2 } });
  const { body } = await getTicket(a);
  assert.equal((await readStream(body.ticket, 1000, app.base, () => HallModelDef.update(hall._id, { active: false }))).ended, true, "stream still open after the hall was deactivated");
});

test("the stream re-checks the user and ends once they are deleted", async (t) => {
  if (!app.available(t)) return;
  const { a } = await startApp({ timing: { recheckEveryPolls: 2 } });
  const { body } = await getTicket(a);
  const remove = () => require("../Entities/Users/user.model").User.deleteOne({ _id: a._id }).exec();
  assert.equal((await readStream(body.ticket, 1000, app.base, remove)).ended, true);
});

test("an active user's stream stays open across re-checks", async (t) => {
  if (!app.available(t)) return;
  const { a } = await startApp({ timing: { recheckEveryPolls: 2 } });
  const open = await readStream((await getTicket(a)).body.ticket, 200);
  assert.equal(open.ended, false);
});

test("every stream is capped", async (t) => {
  if (!app.available(t)) return;
  const { a } = await startApp({ timing: { maxStreamMs: 80 } });
  const res = await readStream((await getTicket(a)).body.ticket, 1000);
  assert.equal(res.ended, true, "stream not capped");
});

/* ---------------- the overlap cursor ---------------- */

test("the overlap cursor re-reads a window and returns each row once", async () => {
  let clock = 100000;
  const rows = [];
  const asked = [];
  const cursor = createOverlapCursor({
    startAt: 100000, overlapMs: 30000, maxSeen: 3, now: () => clock,
    fetchSince: async (from) => { asked.push(from.getTime()); return rows.filter((r) => r.at >= from.getTime()); },
  });
  rows.push({ _id: "b", at: 99000 });
  assert.deepEqual((await cursor.next()).map((r) => r._id), ["b"]);
  assert.deepEqual(asked, [70000]);
  clock = 110000;
  rows.push({ _id: "a", at: 98000 }); // late commit, smaller id, earlier time
  assert.deepEqual((await cursor.next()).map((r) => r._id), ["a"]);
  assert.deepEqual(asked, [70000, 70000]); // from the previous poll's start - overlap
  clock = 120000;
  assert.deepEqual(await cursor.next(), []);
  assert.equal(asked[2], 80000);
  // The seen set is bounded.
  rows.push({ _id: "c", at: 119000 }, { _id: "d", at: 119000 });
  await cursor.next();
  assert.ok(cursor.seenSize() <= 3);
});

/* ---------------- the old open channel ---------------- */

test("/api/events and /api/test-event are gone and server errors are not broadcast", () => {
  const server = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  assert.doesNotMatch(server, /app\.(get|use|all)\(\s*['"`]\/api\/events/, "/api/events still mounted");
  assert.doesNotMatch(server, /app\.(get|use|all)\(\s*['"`]\/api\/test-event/, "/api/test-event still mounted");
  assert.ok(!server.includes("utils/sse"), "server.js still uses the open SSE hub");
  assert.match(server, /app\.use\(['"]\/api\/live['"]/);
  assert.ok(!fs.existsSync(path.join(__dirname, "..", "utils", "sse.js")), "utils/sse.js still exists");

  const { errorPublisher } = require("../utils/errorPublisher");
  const source = fs.readFileSync(path.join(__dirname, "..", "utils", "errorPublisher.js"), "utf8");
  assert.ok(!/broadcast|liveBus/.test(source), "errorPublisher still broadcasts");
  const err = Object.assign(new Error("boom"), { status: 500 });
  const original = console.error;
  let passed;
  let logged = "";
  console.error = (...args) => { logged += args.join(" "); };
  try {
    errorPublisher(err, { method: "GET", path: "/api/x", originalUrl: "/api/x?token=secret" }, {}, (e) => { passed = e; });
  } finally { console.error = original; }
  assert.equal(passed, err);
  assert.ok(logged.includes("GET /api/x"), "path not logged");
  assert.ok(!logged.includes("secret"), "query string logged");
});

/* ---------------- the bus and the indexes ---------------- */

test("liveBus writes one LiveEvent per distinct recipient", async (t) => {
  if (!app.available(t)) return;
  await LiveEvent.deleteMany({});
  const at = new Date(Date.UTC(2026, 9, 20));
  const bus = createLiveBus({ model: LiveEventModelDef, now: () => at });
  await bus.publish("t1", "change", { action: "x" });
  await bus.publishToMany(["t2", "t3", "t2", "", null], "change", { action: "y" });
  const rows = async () => (await LiveEvent.find({}).sort({ _id: 1 }).lean()).map(({ _id, ...d }) => d);
  assert.deepEqual(await rows(), [
    { recipientId: "t1", type: "change", payload: { action: "x" }, at },
    { recipientId: "t2", type: "change", payload: { action: "y" }, at },
    { recipientId: "t3", type: "change", payload: { action: "y" }, at },
  ]);
  await bus.publish("", "change", {});
  assert.equal((await rows()).length, 3);
});

test("ensureIndexes passes index options (TTL) through, and the live collections expire", async () => {
  const made = [];
  await ensureIndexes({ createIndex: async (key, options) => made.push([key, options]) }, [
    { key: { a: 1 } },
    { key: { at: 1 }, options: { expireAfterSeconds: 5 } },
  ]);
  assert.deepEqual(made, [[{ a: 1 }, {}], [{ at: 1 }, { expireAfterSeconds: 5 }]]);
  const ttl = (list) => list.find((i) => i.options?.expireAfterSeconds)?.options.expireAfterSeconds;
  assert.equal(ttl(LIVE_TICKET_INDEXES), 60);
  assert.equal(ttl(LIVE_EVENT_INDEXES), 600);
  assert.ok(LIVE_EVENT_INDEXES.some((i) => i.key.recipientId === 1 && i.key.at === 1));
});

/* ---------------- shutdown, payloads, reads (final-review fixes) ---------------- */

// Loaded lazily so the rest of the file runs while the helper is missing.
const createFatalShutdown = (opts) => require("../utils/fatalShutdown").createFatalShutdown(opts);

test("endAllStreams ends every open live stream", async (t) => {
  if (!app.available(t)) return;
  const { a } = await startApp();
  const { body } = await getTicket(a);
  // Called again until the stream (opening meanwhile, on a busy machine) is ended.
  const ending = setInterval(() => require("../Entities/Live/live.route").endAllStreams(), 30);
  const res = await readStream(body.ticket, 2000).finally(() => clearInterval(ending));
  assert.equal(res.ended, true, "stream still open");
});

test("the fatal shutdown exits even while a live stream is open", async (t) => {
  if (!app.available(t)) return;
  const { a } = await startApp();
  // A server of its own, so the shutdown can close it.
  const server = http.createServer(require("../server").createApp());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const router = require("../Entities/Live/live.route");
  const exits = [];
  const timers = [];
  const shutdown = createFatalShutdown({
    server,
    endStreams: () => router.endAllStreams(),
    exit: (code) => exits.push(code),
    setTimer: (fn, ms) => { const t = { fn, ms, unref() { this.unrefed = true; } }; timers.push(t); return t; },
  });
  try {
  const { body } = await getTicket(a);
  const reading = readStream(body.ticket, 3000, base);
  await new Promise((resolve) => setTimeout(resolve, 60));
  shutdown();
  shutdown(); // a second fatal error does not start a second shutdown
  await reading;
  for (let i = 0; i < 50 && !exits.length; i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(exits, [1], "server.close never finished");
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 5000);
  assert.equal(timers[0].unrefed, true, "the hard-exit timer must not keep the process alive");
  } finally { server.closeAllConnections(); server.close(); }
});

test("the fatal shutdown's hard timer exits when the server never finishes closing", () => {
  const exits = [];
  let hard;
  const shutdown = createFatalShutdown({
    server: { close() {}, closeAllConnections() {} },
    exit: (code) => exits.push(code),
    setTimer: (fn, ms) => { hard = { fn, ms }; return { unref() {} }; },
  });
  shutdown();
  assert.deepEqual(exits, []);
  hard.fn();
  assert.deepEqual(exits, [1]);
});

test("server.js uses the fatal shutdown for unhandled rejections", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  assert.match(source, /createFatalShutdown/);
  assert.doesNotMatch(source, /httpServer\.close\(\(\) => process\.exit\(1\)\)/);
});

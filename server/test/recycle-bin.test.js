// The recycle bin: a deleted record is kept 30 days, can be restored or
// deleted for good, then the daily job deletes it for good. Each kind of
// record registers its own restore and purge steps. The service runs on the
// real Trash model, the screen (/api/trash) on the real server, both on a real
// test database (helpers/app).
const assert = require("node:assert/strict");
const test = require("node:test");
const { useApp } = require("./helpers/app");
const { createRecycleBin, KEEP_DAYS, TRASH_KINDS } = require("../services/recycleBin");
const { Trash, TrashModelDef } = require("../Entities/Trash/trash.model");

const app = useApp(test);
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-11-16T10:00:00Z");
const HALL = "a".repeat(24);
const actor = { id: "u1", tz: "111111118", name: "דנה כהן" };

// Two kinds whose steps are recorded: a restore is refused when the record
// says blocked, a purge fails when it says filesFail.
function fakeHooks(prefix = "") {
  const calls = [];
  const hook = (kind) => ({
    async restore(entry) { calls.push(["restore", kind, entry.refId]); return entry.data?.blocked ? { ok: false, status: 409, message: "תפוס" } : { ok: true }; },
    async purge(entry) { calls.push(["purge", kind, entry.refId]); return { failed: entry.data?.filesFail ? 1 : 0 }; },
  });
  return { calls, hooks: { [`${prefix}booking`]: hook(`${prefix}booking`), [`${prefix}item`]: hook(`${prefix}item`) } };
}
const rows = async () => Trash.find({}).lean();
const fresh = async () => { await Trash.deleteMany({}); };

test("recycleBin with no kinds lists nothing and purges nothing", async (t) => {
  if (!app.available(t)) return;
  await fresh();
  const bin = createRecycleBin({ model: TrashModelDef.forHall(HALL), hooks: {}, now: () => NOW });
  assert.deepEqual(await bin.list(), []);
  assert.equal(await bin.purgeExpired(), 0);
});

test("put keeps the record with who deleted it; drop takes it back out; unknown kinds are refused", async (t) => {
  if (!app.available(t)) return;
  await fresh();
  const { hooks } = fakeHooks();
  const bin = createRecycleBin({ model: TrashModelDef.forHall(HALL), hooks, now: () => NOW });
  const id = await bin.put("booking", { refId: "b1", label: "הזמנה 123456", data: { _id: "b1" }, actor });
  assert.match(String(id), /^[0-9a-f]{24}$/);
  const [row] = await rows();
  assert.equal(row.kind, "booking");
  assert.equal(row.hallId, HALL);
  assert.equal(row.deletedBy.name, "דנה כהן");
  assert.equal(bin.expiresAt(row).getTime(), NOW.getTime() + KEEP_DAYS * DAY);
  await bin.drop(id);
  assert.equal((await rows()).length, 0);
  await assert.rejects(bin.put("mystery", { refId: "x" }), /unknown/);
});

test("a kind registered later is accepted", async (t) => {
  if (!app.available(t)) return;
  await fresh();
  const { registerTrashKind } = require("../services/recycleBin");
  registerTrashKind("later", { async restore() { return { ok: true }; }, async purge() { return { failed: 0 }; } });
  try {
    const bin = createRecycleBin({ model: TrashModelDef.forHall(HALL), now: () => NOW });
    await bin.put("later", { refId: "l1", data: {} });
    assert.equal((await bin.list()).length, 1);
  } finally {
    delete TRASH_KINDS.later;
  }
});

test("the daily job deletes for good only what is older than 30 days, and keeps a row whose files fail", async (t) => {
  if (!app.available(t)) return;
  await fresh();
  const { calls, hooks } = fakeHooks();
  let now = new Date(NOW.getTime() - 40 * DAY);
  const inHall = createRecycleBin({ model: TrashModelDef.forHall(HALL), hooks, now: () => now });
  await inHall.put("booking", { refId: "old", data: {} });
  await inHall.put("item", { refId: "old-files", data: { filesFail: true } });
  now = new Date(NOW.getTime() - 5 * DAY);
  await inHall.put("booking", { refId: "recent", data: {} });
  now = NOW;
  // The job runs over every hall.
  const everyHall = createRecycleBin({ model: TrashModelDef, hooks, now: () => now });
  assert.equal(await everyHall.purgeExpired(), 1);
  assert.deepEqual((await rows()).map((row) => row.refId).sort(), ["old-files", "recent"]);
  assert.deepEqual(calls.map((c) => c.slice(0, 2)).sort(), [["purge", "booking"], ["purge", "item"]]);
});

test("something the root user deleted names nobody", async (t) => {
  if (!app.available(t)) return;
  await fresh();
  const { hooks } = fakeHooks();
  const bin = createRecycleBin({ model: TrashModelDef.forHall(HALL), hooks, now: () => NOW });
  await bin.put("booking", { refId: "b1", label: "x", data: { _id: "b1" }, actor: { ...actor, hidden: true } });
  assert.deepEqual((await rows())[0].deletedBy, { tz: "", name: "" });
});

// ---- the screen, /api/trash, with two test kinds registered for the test.

async function startApp() {
  await fresh();
  const hall = await app.hall();
  const dana = await app.user({ hallId: hall._id, role: "employee" });
  const { calls, hooks } = fakeHooks("test-");
  for (const [kind, hook] of Object.entries(hooks)) app.swap(TRASH_KINDS, kind, hook);
  const bin = require("../services/recycleBin").recycleBin.forHall(hall._id);
  const call = (method, path) => app.call(method, "/api/trash" + path, { as: dana });
  return { hall, dana, calls, bin, call };
}

test("the list shows every kind, newest first, without the record itself", async (t) => {
  if (!app.available(t)) return;
  const { bin, call } = await startApp();
  assert.deepEqual((await call("GET", "")).body.items, []);
  await bin.put("test-booking", { refId: "b1", label: "ראשון", data: {}, actor });
  await new Promise((r) => setTimeout(r, 5));
  await bin.put("test-item", { refId: "i1", label: "שני", data: {}, actor });
  const res = await call("GET", "");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.items.map((i) => i.label), ["שני", "ראשון"]);
  assert.ok(res.body.items[0].expiresAt);
  assert.equal(res.body.items[0].canPurge, true);
  assert.equal(res.body.items[0].deletedBy, "דנה כהן");
  assert.ok(!("data" in res.body.items[0]), "the record itself is not sent");
});

test("restore and purge act on the row; a missing row is 404", async (t) => {
  if (!app.available(t)) return;
  const { bin, calls, call } = await startApp();
  const a = await bin.put("test-booking", { refId: "b1", data: {}, actor });
  const b = await bin.put("test-item", { refId: "i1", data: {}, actor });
  const restored = await call("POST", `/${a}/restore`);
  assert.equal(restored.status, 200);
  assert.deepEqual(restored.body, { ok: true, kind: "test-booking", refId: "b1" });
  const purged = await call("DELETE", `/${b}`);
  assert.equal(purged.status, 200);
  assert.equal((await rows()).length, 0);
  assert.deepEqual(calls.map((c) => c[0]), ["restore", "purge"]);
  assert.equal((await call("DELETE", "/nope")).status, 404);
  assert.equal((await call("DELETE", `/${"f".repeat(24)}`)).status, 404);
});

test("a refused restore keeps the row and says why; failed files keep it too", async (t) => {
  if (!app.available(t)) return;
  const { bin, call } = await startApp();
  const blocked = await bin.put("test-booking", { refId: "b1", data: { blocked: true }, actor });
  const files = await bin.put("test-item", { refId: "i1", data: { filesFail: true }, actor });
  const res = await call("POST", `/${blocked}/restore`);
  assert.equal(res.status, 409);
  assert.equal(res.body.message, "תפוס");
  const purge = await call("DELETE", `/${files}`);
  assert.equal(purge.status, 502);
  assert.equal((await rows()).length, 2);
});

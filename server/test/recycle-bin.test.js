// The recycle bin (its model: the same contract as trash.model): a deleted record is kept 30 days, can be restored or
// deleted for good, then the daily job deletes it for good. Each kind of
// record registers its own restore and purge steps.
const assert = require("node:assert/strict");
const test = require("node:test");

const { createRecycleBin, KEEP_DAYS } = require("../services/recycleBin");
const { createTrashController } = require("../Entities/Trash/trash.controller");

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-11-16T10:00:00Z");

function memoryModel() {
  let rows = [];
  let next = 1;
  const matches = (row, filter) => Object.entries(filter).every(([key, want]) => {
    if (want && typeof want === "object" && "$in" in want) return want.$in.includes(row[key]);
    if (want && typeof want === "object" && "$lt" in want) return new Date(row[key]) < want.$lt;
    return String(row[key]) === String(want);
  });
  return {
    async create(data) { const row = { _id: `t${next++}`, ...data }; rows.push(row); return row; },
    async find(filter) { return rows.filter((row) => matches(row, filter)); },
    async findById(id) { return rows.find((row) => row._id === String(id)) || null; },
    async remove(id) { const before = rows.length; rows = rows.filter((row) => row._id !== String(id)); return before > rows.length; },
    all: () => rows,
  };
}

function fakeHooks() {
  const calls = [];
  const hook = (kind) => ({
    async restore(entry) { calls.push(["restore", kind, entry.refId]); return entry.data?.blocked ? { ok: false, status: 409, message: "תפוס" } : { ok: true }; },
    async purge(entry) { calls.push(["purge", kind, entry.refId]); return { failed: entry.data?.filesFail ? 1 : 0 }; },
  });
  return { calls, hooks: { booking: hook("booking"), item: hook("item") } };
}

const makeRes = () => ({ statusCode: 200, status(c) { this.statusCode = c; return this; }, json(v) { this.body = v; return this; } });
const signedIn = { actor: { id: "u1", tz: "111111118", name: "דנה כהן" } };

test("recycleBin with no kinds lists nothing and purges nothing", async () => {
  const bin = createRecycleBin({ model: memoryModel(), hooks: {}, now: () => NOW });
  assert.deepEqual(await bin.list(), []);
  assert.equal(await bin.purgeExpired(), 0);
  const res = makeRes();
  await createTrashController({ bin }).list(signedIn, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.items, []);
});

test("put keeps the record with who deleted it; drop takes it back out; unknown kinds are refused", async () => {
  const model = memoryModel();
  const { hooks } = fakeHooks();
  const bin = createRecycleBin({ model, hooks, now: () => NOW });
  const id = await bin.put("booking", { refId: "b1", label: "הזמנה 123456", data: { _id: "b1" }, actor: signedIn.actor });
  assert.equal(id, "t1");
  const [row] = model.all();
  assert.equal(row.kind, "booking");
  assert.equal(row.deletedBy.name, "דנה כהן");
  assert.equal(bin.expiresAt(row).getTime(), NOW.getTime() + KEEP_DAYS * DAY);
  await bin.drop(id);
  assert.equal(model.all().length, 0);
  await assert.rejects(bin.put("mystery", { refId: "x" }), /unknown/);
});

test("a kind registered later is accepted", async () => {
  const { registerTrashKind, TRASH_KINDS } = require("../services/recycleBin");
  registerTrashKind("later", { async restore() { return { ok: true }; }, async purge() { return { failed: 0 }; } });
  try {
    const bin = createRecycleBin({ model: memoryModel(), now: () => NOW });
    await bin.put("later", { refId: "l1", data: {} });
    assert.equal((await bin.list()).length, 1);
  } finally {
    delete TRASH_KINDS.later;
  }
});

test("the daily job deletes for good only what is older than 30 days, and keeps a row whose files fail", async () => {
  const model = memoryModel();
  const { calls, hooks } = fakeHooks();
  let now = new Date(NOW.getTime() - 40 * DAY);
  const bin = createRecycleBin({ model, hooks, now: () => now });
  await bin.put("booking", { refId: "old", data: {} });
  await bin.put("item", { refId: "old-files", data: { filesFail: true } });
  now = new Date(NOW.getTime() - 5 * DAY);
  await bin.put("booking", { refId: "recent", data: {} });
  now = NOW;
  assert.equal(await bin.purgeExpired(), 1);
  assert.deepEqual(model.all().map((row) => row.refId).sort(), ["old-files", "recent"]);
  assert.deepEqual(calls.map((c) => c.slice(0, 2)).sort(), [["purge", "booking"], ["purge", "item"]]);
});

test("the list shows every kind, newest first, without the record itself", async () => {
  const model = memoryModel();
  const { hooks } = fakeHooks();
  let now = NOW;
  const bin = createRecycleBin({ model, hooks, now: () => now });
  await bin.put("booking", { refId: "b1", label: "ראשון", data: {} });
  now = new Date(NOW.getTime() + 1000);
  await bin.put("item", { refId: "i1", label: "שני", data: {} });
  const res = makeRes();
  await createTrashController({ bin }).list(signedIn, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.items.map((i) => i.label), ["שני", "ראשון"]);
  assert.ok(res.body.items[0].expiresAt);
  assert.equal(res.body.items[0].canPurge, true);
  assert.ok(!("data" in res.body.items[0]), "the record itself is not sent");
});

test("restore and purge act on the row; a missing row is 404", async () => {
  const model = memoryModel();
  const { calls, hooks } = fakeHooks();
  const bin = createRecycleBin({ model, hooks, now: () => NOW });
  const controller = createTrashController({ bin });
  const a = await bin.put("booking", { refId: "b1", data: {} });
  const b = await bin.put("item", { refId: "i1", data: {} });

  const restored = makeRes();
  await controller.restore({ ...signedIn, params: { id: a } }, restored);
  assert.equal(restored.statusCode, 200);
  assert.deepEqual(restored.body, { ok: true, kind: "booking", refId: "b1" });

  const purged = makeRes();
  await controller.purge({ ...signedIn, params: { id: b } }, purged);
  assert.equal(purged.statusCode, 200);
  assert.equal(model.all().length, 0);
  assert.deepEqual(calls.map((c) => c[0]), ["restore", "purge"]);

  const missing = makeRes();
  await controller.purge({ ...signedIn, params: { id: "nope" } }, missing);
  assert.equal(missing.statusCode, 404);
});

test("a refused restore keeps the row and says why; failed files keep it too", async () => {
  const model = memoryModel();
  const { hooks } = fakeHooks();
  const bin = createRecycleBin({ model, hooks, now: () => NOW });
  const controller = createTrashController({ bin });
  const blocked = await bin.put("booking", { refId: "b1", data: { blocked: true } });
  const files = await bin.put("item", { refId: "i1", data: { filesFail: true } });

  const res = makeRes();
  await controller.restore({ ...signedIn, params: { id: blocked } }, res);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.message, "תפוס");

  const purge = makeRes();
  await controller.purge({ ...signedIn, params: { id: files } }, purge);
  assert.equal(purge.statusCode, 502);
  assert.equal(model.all().length, 2);
});

test("something the root user deleted names nobody", async () => {
  const model = memoryModel();
  const { hooks } = fakeHooks();
  const bin = createRecycleBin({ model, hooks, now: () => NOW });
  await bin.put("booking", { refId: "b1", label: "x", data: { _id: "b1" }, actor: { ...signedIn.actor, hidden: true } });
  assert.deepEqual(model.all()[0].deletedBy, { tz: "", name: "" });
});

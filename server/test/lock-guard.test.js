const assert = require("node:assert/strict");
const test = require("node:test");

const { createLockGuard, checkVersion } = require("../middleware/lockGuard");
const { holdItemLocks } = require("../middleware/lockGuard");

test("program locks are acquired in order; a conflict releases only newly acquired locks", async () => {
  const acquired = [], released = [];
  const locks = {
    async acquire(key, owner) {
      acquired.push([key, owner]);
      if (key === "lesson:c") return { ok: false, holder: { name: "Other" } };
      return { ok: true, created: key !== "lesson:a" };
    },
    async release(key, clientId) { released.push([key, clientId]); },
  };
  const req = { get: () => "tab", actor: { id: "staff", name: "Staff" } };
  await assert.rejects(() => holdItemLocks(locks, ["lesson:c", "lesson:b", "lesson:a", "lesson:b"], req), (error) => error.status === 423 && error.holder.name === "Other");
  assert.deepEqual(acquired.map(([key]) => key), ["lesson:a", "lesson:b", "lesson:c"]);
  assert.deepEqual(released, [["lesson:b", "tab"]]);
});

test("program locks remain held for the write and are released on completion", async () => {
  const released = [];
  const release = await holdItemLocks({ acquire: async () => ({ ok: true, created: true }), release: async (key) => released.push(key) }, ["lesson:b", "lesson:a"], { get: () => "tab", actor: { id: "staff" } });
  assert.deepEqual(released, []);
  await release();
  assert.deepEqual(released, ["lesson:b", "lesson:a"]);
});

/* ================= the guard itself ================= */
const HOLDER = { name: "Holder Name", tz: "900000001" };

// A fake lock service: `held` maps key -> { clientId, ...holder }.
function fakeLocks(held = {}) {
  const asked = [];
  return {
    asked,
    async holderOf(key, clientId) {
      asked.push([key, clientId]);
      const row = held[key];
      return !row || row.clientId === clientId ? null : { name: row.name, tz: row.tz };
    },
  };
}

const makeReq = (clientId, extra = {}) => ({
  get: (name) => (name.toLowerCase() === "x-client-id" ? clientId : undefined),
  params: {}, body: {}, ...extra,
});
const makeRes = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

async function run(middleware, req) {
  const res = makeRes();
  let passed = false;
  await middleware(req, res, () => { passed = true; });
  return { res, passed };
}

const guardFor = (held) => {
  const locks = fakeLocks(held);
  return { locks, ...createLockGuard({ locks: () => locks }) };
};

test("the tab that holds the lock passes", async () => {
  const { requireFreeOrMine } = guardFor({ "student:1": { clientId: "tab-a", ...HOLDER } });
  const { passed, res } = await run(requireFreeOrMine(() => "student:1"), makeReq("tab-a"));
  assert.equal(passed, true);
  assert.equal(res.statusCode, 200);
});

test("another tab gets 423 with the holder's name and ID number", async () => {
  const { requireFreeOrMine } = guardFor({ "student:1": { clientId: "tab-a", ...HOLDER } });
  const { passed, res } = await run(requireFreeOrMine(() => "student:1"), makeReq("tab-b"));
  assert.equal(passed, false);
  assert.equal(res.statusCode, 423);
  assert.deepEqual(res.body, { ok: false, code: "LOCKED", holder: HOLDER, message: "הפריט פתוח כרגע אצל Holder Name (900000001)" });
});

test("the 423 message leaves out () when the holder has no ID number", async () => {
  const { requireFreeOrMine } = guardFor({ "student:1": { clientId: "tab-a", name: "Holder Name", tz: "" } });
  const { res } = await run(requireFreeOrMine(() => "student:1"), makeReq("tab-b"));
  assert.equal(res.body.message, "הפריט פתוח כרגע אצל Holder Name");
});

test("a request without a client id is blocked by someone else's lock", async () => {
  const { requireFreeOrMine } = guardFor({ "student:1": { clientId: "tab-a", ...HOLDER } });
  const { res } = await run(requireFreeOrMine(() => "student:1"), makeReq(undefined));
  assert.equal(res.statusCode, 423);
});

test("an unlocked item passes, and the key may be resolved asynchronously", async () => {
  const { requireFreeOrMine, locks } = guardFor({});
  const { passed } = await run(requireFreeOrMine(async (req) => `vehicle:${req.params.id}`), makeReq("tab-b", { params: { id: "v1" } }));
  assert.equal(passed, true);
  assert.deepEqual(locks.asked, [["vehicle:v1", "tab-b"]]);
});

test("an unresolved key (no such item) passes through to the controller", async () => {
  const { requireFreeOrMine, locks } = guardFor({});
  const { passed } = await run(requireFreeOrMine(async () => null), makeReq("tab-b"));
  assert.equal(passed, true);
  assert.equal(locks.asked.length, 0);
});

test("a failing lock lookup answers 500, never lets the write through", async () => {
  const { requireFreeOrMine } = createLockGuard({ locks: () => ({ async holderOf() { throw new Error("down"); } }) });
  const { passed, res } = await run(requireFreeOrMine(() => "student:1"), makeReq("tab-b"));
  assert.equal(passed, false);
  assert.equal(res.statusCode, 500);
});

test("assertFree throws a 423 error carrying the holder, and is silent when free", async () => {
  const { assertFree } = guardFor({ "report:9": { clientId: "tab-a", ...HOLDER } });
  await assert.rejects(() => assertFree("report:9"), (error) => {
    assert.equal(error.status, 423);
    assert.deepEqual(error.holder, HOLDER);
    return true;
  });
  await assertFree("report:10");
});

test("a stale baseVersion gives the STALE body with the current item", () => {
  const current = { _id: "1", updatedAt: new Date("2026-10-25T10:00:05.000Z") };
  const stale = checkVersion(current, { body: { baseVersion: "2026-10-25T10:00:00.000Z" } });
  assert.deepEqual(stale, { ok: false, code: "STALE", current, message: "הפריט נערך על ידי משתמש אחר בזמן שלא היית כאן." });
  const named = checkVersion({ ...current, updatedByName: "Sara" }, { body: { baseVersion: "2026-10-25T10:00:00.000Z" } });
  assert.equal(named.message, "הפריט נערך על ידי Sara בזמן שלא היית כאן.");
});

test("the same version passes, as an ISO string or a Date", () => {
  const stored = new Date("2026-10-25T10:00:05.000Z");
  assert.equal(checkVersion({ updatedAt: stored }, { body: { baseVersion: stored.toISOString() } }), null);
  assert.equal(checkVersion({ updatedAt: stored.toISOString() }, { body: { baseVersion: stored } }), null);
});

test("a missing baseVersion (old client) or a missing stored updatedAt passes", () => {
  assert.equal(checkVersion({ updatedAt: new Date() }, { body: {} }), null);
  assert.equal(checkVersion({ updatedAt: new Date() }, {}), null);
  assert.equal(checkVersion({}, { body: { baseVersion: "2026-10-25T10:00:00.000Z" } }), null);
});

test("the STALE body can be shaped by a view (so secrets never leave)", () => {
  const current = { updatedAt: "2026-10-25T10:00:05.000Z", password: "hash" };
  const stale = checkVersion(current, { body: { baseVersion: "2026-10-25T10:00:00.000Z" } }, ({ password, ...rest }) => rest);
  assert.deepEqual(stale.current, { updatedAt: "2026-10-25T10:00:05.000Z" });
});

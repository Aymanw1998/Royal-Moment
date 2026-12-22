// The version check on saves (checkVersion): a save based on an older
// updatedAt than the stored one gets the 409 STALE body.
const assert = require("node:assert/strict");
const test = require("node:test");

const { checkVersion } = require("../middleware/lockGuard");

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

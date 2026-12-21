// One account may be signed in on several devices: each keeps its own refresh
// token, and only the hashes are stored (refreshHashes), newest last.
const assert = require("node:assert/strict");
const test = require("node:test");
const {
  MAX_SESSIONS, sessionMatches, startSession, rotateSession, endSession, endAllSessions,
} = require("../utils/refreshSessions");

// In-memory stand-in for UserModelDef's atomic session writes.
function fakeModel(user) {
  return {
    user,
    async addRefreshHash(userId, hash, max) {
      assert.equal(userId, user._id);
      user.refreshHashes = [...(user.refreshHashes || []), hash].slice(-max);
    },
    async dropRefreshHash(userId, hash) {
      assert.equal(userId, user._id);
      user.refreshHashes = (user.refreshHashes || []).filter((h) => h !== hash);
    },
  };
}

test("two devices signed in keep working side by side", async () => {
  const m = fakeModel({ _id: "u1" });
  await startSession(m, "u1", "phone");
  await startSession(m, "u1", "laptop");
  assert.equal(sessionMatches(m.user, "phone"), true);
  assert.equal(sessionMatches(m.user, "laptop"), true);
});

test("a refresh replaces only that device's token", async () => {
  const m = fakeModel({ _id: "u1" });
  await startSession(m, "u1", "phone");
  await startSession(m, "u1", "laptop");
  await rotateSession(m, "u1", "phone", "phone-2");
  assert.deepEqual(m.user.refreshHashes, ["laptop", "phone-2"]);
  assert.equal(sessionMatches(m.user, "phone"), false, "the old token no longer works");
});

test("signing out ends only that device", async () => {
  const m = fakeModel({ _id: "u1" });
  await startSession(m, "u1", "phone");
  await startSession(m, "u1", "laptop");
  await endSession(m, "u1", "phone");
  assert.deepEqual(m.user.refreshHashes, ["laptop"]);
});

test("only the most recent sessions are kept", async () => {
  const m = fakeModel({ _id: "u1" });
  for (let i = 0; i <= MAX_SESSIONS; i += 1) await startSession(m, "u1", `d${i}`);
  assert.equal(m.user.refreshHashes.length, MAX_SESSIONS);
  assert.equal(sessionMatches(m.user, "d0"), false);
  assert.equal(sessionMatches(m.user, `d${MAX_SESSIONS}`), true);
});

test("ending all sessions clears the list", () => {
  assert.deepEqual(endAllSessions(), { refreshHashes: [] });
});

test("an empty hash or a missing user never matches", () => {
  assert.equal(sessionMatches({ refreshHashes: [""] }, ""), false);
  assert.equal(sessionMatches(null, "x"), false);
  assert.equal(sessionMatches({}, "x"), false);
});

test("two refresh tokens signed in the same second for the same user differ", () => {
  process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test-refresh-secret";
  const { signRefreshToken } = require("../utils/jwt");
  assert.notEqual(signRefreshToken({ id: "u1", cv: 0 }), signRefreshToken({ id: "u1", cv: 0 }));
});

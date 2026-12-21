// Failed sign-ins: 5 in a row lock the account for 10 minutes. With one
// manager there is nobody to unlock an account, so the lock ends by itself,
// and a password reset ends it too.
const assert = require("node:assert/strict");
const test = require("node:test");
const { LOCK_THRESHOLD, LOCK_MINUTES, LOCKED_MESSAGE, isLocked, afterFailureCount, afterSuccess } = require("../utils/loginLockout");

const NOW = new Date("2026-12-21T10:00:00Z");
const minutes = (n) => new Date(NOW.getTime() + n * 60 * 1000);

test("the threshold is 5 failures and the lock lasts 10 minutes", () => {
  assert.equal(LOCK_THRESHOLD, 5);
  assert.equal(LOCK_MINUTES, 10);
  assert.match(LOCKED_MESSAGE, /10 דקות/);
});

test("the fifth failure locks; earlier ones do not", () => {
  assert.deepEqual(afterFailureCount(4, { now: NOW }), { failedLoginCount: 4, lockedAt: null });
  assert.deepEqual(afterFailureCount(5, { now: NOW }), { failedLoginCount: 5, lockedAt: NOW });
});

test("a failure while locked keeps the original lock time", () => {
  const earlier = minutes(-3);
  assert.deepEqual(afterFailureCount(6, { lockedAt: earlier, now: NOW }), { failedLoginCount: 6, lockedAt: earlier });
});

test("a lock holds for 10 minutes, then ends by itself", () => {
  const user = { lockedAt: NOW };
  assert.equal(isLocked(user, minutes(9)), true);
  assert.equal(isLocked(user, minutes(10)), false);
  assert.equal(isLocked({ lockedAt: null }, NOW), false);
  assert.equal(isLocked(null, NOW), false);
});

test("a success clears the count and the lock", () => {
  assert.deepEqual(afterSuccess(), { failedLoginCount: 0, lockedAt: null });
});

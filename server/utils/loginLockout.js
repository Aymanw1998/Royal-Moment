// Failed sign-in lockout rules. Pure functions: the caller persists the result.
// 5 failures in a row lock the account for LOCK_MINUTES; with one manager there
// is nobody to unlock it, so the lock ends by itself (a password reset ends it too).
const LOCK_THRESHOLD = 5;
const LOCK_MINUTES = 10;
const LOCKED_MESSAGE = `החשבון ננעל בעקבות ניסיונות התחברות כושלים. אפשר לנסות שוב בעוד ${LOCK_MINUTES} דקות, או לאפס את הסיסמה.`;

function isLocked(user, now = new Date()) {
  if (!user?.lockedAt) return false;
  return now.getTime() - new Date(user.lockedAt).getTime() < LOCK_MINUTES * 60 * 1000;
}

// The outcome of a failure count that was already incremented atomically in the database.
function afterFailureCount(count, { lockedAt = null, now = new Date() } = {}) {
  const failedLoginCount = Number(count) || 0;
  return { failedLoginCount, lockedAt: lockedAt || (failedLoginCount >= LOCK_THRESHOLD ? now : null) };
}

function afterSuccess() {
  return { failedLoginCount: 0, lockedAt: null };
}

module.exports = { LOCK_THRESHOLD, LOCK_MINUTES, LOCKED_MESSAGE, isLocked, afterFailureCount, afterSuccess };

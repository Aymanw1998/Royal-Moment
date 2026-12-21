// Sign-in sessions of one account. Each device keeps its own refresh token;
// the account stores only their hashes (refreshHashes), newest last, so
// signing in on a phone does not end the session on a computer. The model's
// writes are atomic (UserModelDef.addRefreshHash and dropRefreshHash), so two
// devices refreshing at once never drop each other.

// Devices kept per account; signing in on one more ends the oldest.
const MAX_SESSIONS = 10;

function sessionMatches(user, hash) {
  return Boolean(user && hash && Array.isArray(user.refreshHashes) && user.refreshHashes.includes(hash));
}

async function startSession(model, userId, hash) {
  await model.addRefreshHash(userId, hash, MAX_SESSIONS);
}

// The new token is added before the old one goes, so a failure in between
// leaves the device signed in rather than out.
async function rotateSession(model, userId, oldHash, newHash) {
  await model.addRefreshHash(userId, newHash, MAX_SESSIONS);
  await model.dropRefreshHash(userId, oldHash);
}

async function endSession(model, userId, hash) {
  await model.dropRefreshHash(userId, hash);
}

// The patch that ends every device's session (password reset or change).
const endAllSessions = () => ({ refreshHashes: [] });

module.exports = { MAX_SESSIONS, sessionMatches, startSession, rotateSession, endSession, endAllSessions };

// Signing in, staying signed in, signing out and the password.
//   login           { tz, password } -> { accessToken, accessExpMs, user } + refresh cookie
//   refresh         refresh cookie   -> the same, with a new refresh cookie (rotation)
//   logout          ends this device's session
//   me              the signed-in user
//   forgotPassword  { email }        -> a 6-digit code by email (the same answer for any address)
//   resetPassword   { email, code, password }
//   changePassword  { currentPassword, newPassword } (signed in)
// Tokens carry { id, cv }: cv is the user's credentialVersion, so a password
// change or reset ends every older token (middleware/loadActor, refresh below).
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const { UserModelDef } = require("../Users/user.model");
const {
  signAccessToken, signRefreshToken, setRefreshCookie, clearRefreshCookie, sha256, computeAccessExpMsFromNow,
} = require("../../utils/jwt");
const { LOCKED_MESSAGE, isLocked, afterFailureCount, afterSuccess } = require("../../utils/loginLockout");
const { sessionMatches, startSession, rotateSession, endSession, endAllSessions } = require("../../utils/refreshSessions");
const { generateOtp6 } = require("../../utils/otp");
const { validTz } = require("../../utils/tz");
const { normalizePreferences } = require("../../utils/preferences");
const { logWithSource } = require("../../middleware/logger");
const { recordLogin } = require("../Logins/login.controller");

const BCRYPT_COST = 10;
const MIN_PASSWORD = 8;
const RESET_MINUTES = 15;
const RESET_MAX_ATTEMPTS = 5;
// Compared when there is no such user, so a wrong ID number takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync("no-such-user", BCRYPT_COST);

const BAD_CREDENTIALS = { ok: false, code: "BAD_CREDENTIALS", message: "פרטי ההתחברות שגויים" };
const LOCKED = { ok: false, code: "LOCKED", message: LOCKED_MESSAGE };
const REFRESH_INVALID = { ok: false, code: "REFRESH_INVALID", message: "ההתחברות הסתיימה. יש להתחבר מחדש" };
const BAD_CODE = { ok: false, code: "BAD_CODE", message: "הקוד שגוי או שפג תוקפו" };
const WEAK_PASSWORD = { ok: false, code: "WEAK_PASSWORD", message: `הסיסמה צריכה להכיל לפחות ${MIN_PASSWORD} תווים` };
const WRONG_PASSWORD = { ok: false, code: "WRONG_PASSWORD", message: "הסיסמה הנוכחית שגויה" };
const RESET_SENT = { ok: true, message: "אם הכתובת רשומה במערכת, נשלח אליה קוד לאיפוס הסיסמה" };
const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };

const text = (value) => (typeof value === "string" ? value : "");
const normalizeEmail = (value) => text(value).trim().toLowerCase();
const strongEnough = (password) => text(password).length >= MIN_PASSWORD;
const resetHash = (userId, code) => sha256(`${userId}:${code}`);

// What the client may know about a user. notify: push on unless turned off,
// email only when turned on (it also needs an address).
const publicUser = (user) => ({
  id: String(user._id ?? user.id),
  phone: String(user.phone || ""),
  tz: String(user.tz || ""),
  firstName: String(user.firstName || ""),
  lastName: String(user.lastName || ""),
  email: String(user.email || ""),
  // The rest of the profile, shown (read only) on the user's own account page.
  birth_date: user.birth_date ? new Date(user.birth_date).toISOString().slice(0, 10) : null,
  gender: String(user.gender || ""),
  city: String(user.city || ""),
  street: String(user.street || ""),
  notify: { push: user.notify?.push !== false, email: user.notify?.email === true },
  preferences: normalizePreferences(user.preferences),
});

// The users and halls, the mailer and the clock, read when a request comes.
const users = UserModelDef;
const halls = require("../Halls/hall.model").HallModelDef;
const mailer = require("../../utils/sendEmail");
const now = () => require("../../utils/clock").now();

const guard = (name, fn) => async (req, res) => {
  try {
    return await fn(req, res);
  } catch (err) {
    logWithSource(`Auth.${name}`, err);
    return res.status(500).json(SERVER_ERROR);
  }
};

// A new session for this device: a refresh cookie and an access token.
async function issueSession(res, user) {
  const id = String(user._id);
  const cv = Number(user.credentialVersion || 0);
  const refreshToken = signRefreshToken({ id, cv });
  await startSession(users, id, sha256(refreshToken));
  setRefreshCookie(res, refreshToken);
  return { ok: true, accessToken: signAccessToken({ id, cv }), accessExpMs: computeAccessExpMsFromNow(), user: publicUser(user) };
}

const login = guard("login", async (req, res) => {
  const tz = validTz(text(req.body?.tz ?? req.body?.identifier));
  const password = text(req.body?.password);
  const user = tz && password ? await users.findOne({ tz }) : null;
  if (!user || user.active !== true) {
    await bcrypt.compare(password || "x", DUMMY_HASH);
    if (user) await recordLogin(req, user, "inactive", now());
    return res.status(401).json(BAD_CREDENTIALS);
  }
  if (isLocked(user, now())) {
    await recordLogin(req, user, "locked", now());
    return res.status(423).json(LOCKED);
  }
  // A user of a closed hall (or of none) is told so, after the password is checked below.
  const hallClosed = async () => {
    if (user.systemAdmin === true) return false;
    const hall = user.hallId ? await halls.findById(user.hallId) : null;
    return !hall || hall.active !== true;
  };
  if (!(await bcrypt.compare(password, String(user.password || "")))) {
    // An active lock was answered above; a lock that has ended starts a new count.
    if (user.lockedAt) await users.update(user._id, afterSuccess());
    const counted = await users.incrementFailures(user._id);
    const { lockedAt } = afterFailureCount(counted?.failedLoginCount, { now: now() });
    await recordLogin(req, user, "wrong_password", now());
    if (!lockedAt) return res.status(401).json(BAD_CREDENTIALS);
    await users.update(user._id, { lockedAt });
    return res.status(423).json(LOCKED);
  }
  if (await hallClosed()) {
    await recordLogin(req, user, "hall_inactive", now());
    return res.status(401).json({ ok: false, code: "HALL_INACTIVE", message: "האולם אינו פעיל" });
  }
  const fresh = await users.update(user._id, afterSuccess());
  await recordLogin(req, user, "ok", now());
  return res.status(200).json(await issueSession(res, fresh || user));
});

const refresh = guard("refresh", async (req, res) => {
  const token = text(req.cookies?.refresh);
  let payload = null;
  try {
    payload = token ? jwt.verify(token, process.env.JWT_REFRESH_SECRET, { algorithms: ["HS256"] }) : null;
  } catch {
    payload = null;
  }
  const user = payload?.id ? await users.findById(payload.id) : null;
  const oldHash = sha256(token);
  if (!user || user.active !== true || Number(payload.cv) !== Number(user.credentialVersion || 0) || !sessionMatches(user, oldHash)) {
    clearRefreshCookie(res);
    return res.status(401).json(REFRESH_INVALID);
  }
  const id = String(user._id);
  const cv = Number(user.credentialVersion || 0);
  const next = signRefreshToken({ id, cv });
  await rotateSession(users, id, oldHash, sha256(next));
  setRefreshCookie(res, next);
  return res.status(200).json({ ok: true, accessToken: signAccessToken({ id, cv }), accessExpMs: computeAccessExpMsFromNow(), user: publicUser(user) });
});

// Public: a device whose access token expired (offline, or a user deactivated
// meanwhile) can still end its session. The refresh cookie names the session;
// a cookie that does not verify ends nothing. The cookie is always cleared.
const logout = guard("logout", async (req, res) => {
  const token = text(req.cookies?.refresh);
  let payload = null;
  try {
    payload = token ? jwt.verify(token, process.env.JWT_REFRESH_SECRET, { algorithms: ["HS256"] }) : null;
  } catch {
    payload = null;
  }
  if (payload?.id) await endSession(users, String(payload.id), sha256(token));
  clearRefreshCookie(res);
  return res.status(200).json({ ok: true });
});

// The whole profile (the actor carries only what the other routes need).
// Also who the user is to the screens: root (the whole system) or a hall's
// manager or employee, and the hall the request works in (null for root
// before it enters one).
const me = guard("me", async (req, res) => {
  const user = (await users.findById(req.actor.id)) || req.actor;
  const hall = req.hall ? { id: String(req.hall._id), name: String(req.hall.name || ""), hasLogo: Boolean(req.hall.logoExt), logoVersion: Number(req.hall.logoVersion || 0) } : null;
  res.status(200).json({ ok: true, user: { ...publicUser({ ...user, _id: req.actor.id }), root: req.actor.root === true, role: req.actor.role || "" }, hall });
});

const forgotPassword = guard("forgotPassword", async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const user = email ? await users.findOne({ email }) : null;
  if (user && user.active === true) {
    const code = generateOtp6();
    const expiresAt = new Date(now().getTime() + RESET_MINUTES * 60 * 1000);
    await users.update(user._id, { passwordReset: { codeHash: resetHash(user._id, code), expiresAt, attempts: 0 } });
    try {
      await mailer.sendResetPasswordEmail(email, code, RESET_MINUTES);
    } catch (err) {
      // The answer stays the same, so it never tells whether the address is registered.
      logWithSource("Auth.forgotPassword.mail", err);
    }
  }
  return res.status(200).json(RESET_SENT);
});

const resetPassword = guard("resetPassword", async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const code = text(req.body?.code).trim();
  const password = text(req.body?.password);
  const user = email ? await users.findOne({ email }) : null;
  const reset = user?.passwordReset;
  const usable = user && user.active === true && reset?.codeHash
    && new Date(reset.expiresAt).getTime() > now().getTime()
    && Number(reset.attempts || 0) < RESET_MAX_ATTEMPTS;
  if (!usable) return res.status(400).json(BAD_CODE);
  if (resetHash(user._id, code) !== reset.codeHash) {
    const attempts = Number(reset.attempts || 0) + 1;
    await users.update(user._id, { passwordReset: attempts >= RESET_MAX_ATTEMPTS ? null : { ...reset, attempts } });
    return res.status(400).json(BAD_CODE);
  }
  if (!strongEnough(password)) return res.status(400).json(WEAK_PASSWORD);
  await users.update(user._id, {
    password: await bcrypt.hash(password, BCRYPT_COST),
    passwordReset: null,
    passwordChangedAt: now(),
    credentialVersion: Number(user.credentialVersion || 0) + 1,
    ...afterSuccess(),
    ...endAllSessions(),
  });
  return res.status(200).json({ ok: true, message: "הסיסמה עודכנה. אפשר להתחבר עם הסיסמה החדשה" });
});

const changePassword = guard("changePassword", async (req, res) => {
  const currentPassword = text(req.body?.currentPassword);
  const newPassword = text(req.body?.newPassword);
  const user = await users.findById(req.actor.id);
  if (!user || !(await bcrypt.compare(currentPassword, String(user.password || "")))) {
    return res.status(400).json(WRONG_PASSWORD);
  }
  if (!strongEnough(newPassword)) return res.status(400).json(WEAK_PASSWORD);
  const updated = await users.update(user._id, {
    password: await bcrypt.hash(newPassword, BCRYPT_COST),
    passwordChangedAt: now(),
    credentialVersion: Number(user.credentialVersion || 0) + 1,
    ...endAllSessions(),
  });
  // Every other device is signed out; this one gets a new session.
  return res.status(200).json(await issueSession(res, updated));
});


module.exports = { login, refresh, logout, me, forgotPassword, resetPassword, changePassword, publicUser, MIN_PASSWORD, BCRYPT_COST };

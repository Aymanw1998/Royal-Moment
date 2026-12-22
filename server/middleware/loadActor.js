// After requireAuth: loads the signed-in user and sets req.actor. Every user
// is a manager, so this is the whole access check: the user must exist and be
// active, and the token must carry the user's current credentials version
// (a password change or reset ends the older sessions).
const { requireAuth } = require("./authMiddleware");
const { logWithSource } = require("./logger");

const USER_NOT_FOUND = { code: "USER_NOT_FOUND", message: "המשתמש לא נמצא" };
const SESSION_ENDED = { code: "SESSION_ENDED", message: "ההתחברות הסתיימה. יש להתחבר מחדש" };
const SERVER_ERROR = { code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };

const toActor = (user) => {
  const firstName = String(user.firstName || "");
  const lastName = String(user.lastName || "");
  return {
    id: String(user._id),
    phone: String(user.phone || ""),
    tz: String(user.tz || ""),
    firstName,
    lastName,
    name: `${firstName} ${lastName}`.trim(),
    email: String(user.email || ""),
    credentialVersion: Number(user.credentialVersion || 0),
    notify: user.notify || {},
    preferences: user.preferences || {},
    // The root user, created at setup: never shown to others (utils/actor).
    ...(user.systemAdmin === true ? { hidden: true } : {}),
  };
};

function createLoadActor({ users }) {
  return async function loadActor(req, res, next) {
    try {
      const user = req.user?.id ? await users.findById(req.user.id) : null;
      if (!user || user.active !== true) return res.status(401).json(USER_NOT_FOUND);
      if (Number(req.user.cv ?? -1) !== Number(user.credentialVersion || 0)) return res.status(401).json(SESSION_ENDED);
      req.actor = toActor(user);
      return next();
    } catch (err) {
      logWithSource("loadActor", err);
      return res.status(500).json(SERVER_ERROR);
    }
  };
}

// Read lazily, so a test can load this file without the database.
const loadActor = (req, res, next) =>
  createLoadActor({ users: require("../Entities/User/User.model").UserModelDef })(req, res, next);

const protect = [requireAuth, loadActor];

module.exports = { createLoadActor, loadActor, protect, toActor, USER_NOT_FOUND, SESSION_ENDED };

// After requireAuth: loads the signed-in user and sets req.actor, and the hall
// the request works in (req.hallId, req.hall):
//   - a hall user (manager or employee) works in their own hall; it must be
//     active (else 401 HALL_INACTIVE), and a hall header from them is ignored;
//   - root (systemAdmin) belongs to no hall: it works in the hall it names in
//     the X-Hall-Id header (404 HALL_NOT_FOUND if there is none such), or in
//     none (req.hallId "": hall routes then answer 409 NO_HALL, requireHall).
// The user must exist and be active, and the token must carry the user's
// current credentials version (a password change or reset ends older sessions).
const { requireAuth } = require("./authMiddleware");
const { logWithSource } = require("./logger");

const USER_NOT_FOUND = { code: "USER_NOT_FOUND", message: "המשתמש לא נמצא" };
const SESSION_ENDED = { code: "SESSION_ENDED", message: "ההתחברות הסתיימה. יש להתחבר מחדש" };
const SERVER_ERROR = { code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };
const HALL_INACTIVE = { code: "HALL_INACTIVE", message: "האולם אינו פעיל" };
const HALL_NOT_FOUND = { ok: false, code: "HALL_NOT_FOUND", message: "האולם לא נמצא" };
const NO_HALL = { ok: false, code: "NO_HALL", message: "יש לבחור אולם" };
const FORBIDDEN = { ok: false, code: "FORBIDDEN", message: "אין הרשאה" };
const NOT_FOUND = { ok: false, code: "NOT_FOUND", message: "הכתובת לא נמצאה" };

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
    root: user.systemAdmin === true,
    role: user.systemAdmin === true ? "" : String(user.role || ""),
    hallId: user.systemAdmin === true ? "" : String(user.hallId || ""),
    // The root user, created at setup: never shown to others (utils/actor).
    ...(user.systemAdmin === true ? { hidden: true } : {}),
  };
};

function createLoadActor({ users, halls }) {
  return async function loadActor(req, res, next) {
    try {
      const user = req.user?.id ? await users.findById(req.user.id) : null;
      if (!user || user.active !== true) return res.status(401).json(USER_NOT_FOUND);
      if (Number(req.user.cv ?? -1) !== Number(user.credentialVersion || 0)) return res.status(401).json(SESSION_ENDED);
      const actor = toActor(user);
      let hall = null;
      if (actor.root) {
        const chosen = String(req.headers?.["x-hall-id"] || "").trim();
        if (chosen) {
          hall = await halls.findById(chosen);
          if (!hall) return res.status(404).json(HALL_NOT_FOUND);
        }
      } else {
        hall = actor.hallId ? await halls.findById(actor.hallId) : null;
        if (!hall) return res.status(401).json(USER_NOT_FOUND);
        if (hall.active !== true) return res.status(401).json(HALL_INACTIVE);
      }
      req.actor = actor;
      req.hall = hall;
      req.hallId = hall ? String(hall._id) : "";
      return next();
    } catch (err) {
      logWithSource("loadActor", err);
      return res.status(500).json(SERVER_ERROR);
    }
  };
}

// Hall routes need a hall in effect (root must have chosen one).
const requireHall = (req, res, next) => (req.hallId ? next() : res.status(409).json(NO_HALL));
// The hall's users are the manager's (root may act as one).
const requireManager = (req, res, next) => (req.actor?.root || req.actor?.role === "manager" ? next() : res.status(403).json(FORBIDDEN));
// Root's own routes: to anyone else they do not exist.
const requireRoot = (req, res, next) => (req.actor?.root ? next() : res.status(404).json(NOT_FOUND));

// Read lazily, so a test can load this file without the database.
const loadActor = (req, res, next) => createLoadActor({
  users: require("../Entities/Users/user.model").UserModelDef,
  halls: require("../Entities/Halls/hall.model").HallModelDef,
})(req, res, next);

const protect = [requireAuth, loadActor];
const protectHall = [requireAuth, loadActor, requireHall];

module.exports = { createLoadActor, loadActor, protect, protectHall, requireHall, requireManager, requireRoot, toActor, USER_NOT_FOUND, SESSION_ENDED, HALL_INACTIVE };

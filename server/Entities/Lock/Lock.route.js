const express = require("express");
const { requireAuth } = require("../../middleware/authMiddleware");
const { loadActor } = require("../../middleware/loadActor");
const { logWithSource } = require("../../middleware/logger");
const { liveHub } = require("../../services/liveHub");
const { createLocks } = require("../../services/locks");
const { lockOwner } = require("../../utils/actor");
const { lockedMessage } = require("../../middleware/lockGuard");

// Item locks, owned by a browser tab (header X-Client-Id).
//   POST /acquire        { key } -> 200 { ok, lock, created } | 423 { ok:false, code:"LOCKED", holder }
//   POST /heartbeat      { key } -> 200 { ok:true }  | 410 { ok:false, code:"LOST" }
//   POST /release        { key } -> 200 { ok:true }   (no-op for a non-owner;
//                          a beacon may send { clientId, token } in the body)
//   GET  /:key                   -> 200 { ok, holder|null }
// Every signed-in user may lock any item (every user is a manager). The holder
// is always the tab, so the same user in another tab is blocked like anyone else.
// key: "<kind>:<ObjectId>", e.g. "booking:65a1…".
const KEY_PATTERN = /^[a-z][a-z-]*:[0-9a-fA-F]{24}$/;
const SERVER_ERROR = "אירעה שגיאה בלתי צפויה. נסו שוב";
const BAD_KEY = { ok: false, code: "BAD_KEY", message: "מפתח הנעילה אינו תקין" };
const NO_CLIENT = { ok: false, code: "NO_CLIENT", message: "מזהה הדפדפן חסר" };

// Locks are those of the hall in effect (locks.forHall), so a screen never
// sees who holds an item of another hall.
function createLockRouter({ requireAuth, loadActor, locks, requireHall = (req, res, next) => next() }) {
  const router = express.Router();
  const hallLocks = (req) => (req.hallId && locks.forHall ? locks.forHall(req.hallId) : locks);

  // Validates the key and the client id; sets req.lockKey / req.clientId.
  const readInput = (keyOf) => (req, res, next) => {
    const key = keyOf(req);
    if (typeof key !== "string" || !KEY_PATTERN.test(key)) return res.status(400).json(BAD_KEY);
    const clientId = req.get("X-Client-Id") || (typeof req.body?.clientId === "string" ? req.body.clientId : "");
    if (!clientId || clientId.length > 100) return res.status(400).json(NO_CLIENT);
    req.lockKey = key;
    req.clientId = clientId;
    return next();
  };
  const fromBody = readInput((req) => req.body?.key);
  const fromParam = readInput((req) => req.params.key);
  // navigator.sendBeacon (tab closing) cannot set headers: /release also takes
  // the access token and the client id from the body when the headers are absent.
  const beaconHeaders = (req, res, next) => {
    if (!req.headers.authorization && typeof req.body?.token === "string" && req.body.token) {
      req.headers.authorization = `Bearer ${req.body.token}`;
    }
    return next();
  };
  const guard = (name, fn) => async (req, res, next) => {
    try {
      return await fn(req, res, next);
    } catch (error) {
      logWithSource(`Lock.${name}`, error);
      return res.status(500).json({ ok: false, message: SERVER_ERROR });
    }
  };

  const acquire = guard("acquire", async (req, res) => {
    const result = await hallLocks(req).acquire(req.lockKey, {
      clientId: req.clientId,
      userId: req.actor.id,
      ...lockOwner(req.actor),
    });
    if (result.ok) return res.status(200).json({ ok: true, lock: result.lock, created: result.created !== false });
    return res.status(423).json({ ok: false, code: "LOCKED", holder: result.holder, message: lockedMessage(result.holder) });
  });

  const heartbeat = guard("heartbeat", async (req, res) => {
    if (await hallLocks(req).heartbeat(req.lockKey, req.clientId)) return res.status(200).json({ ok: true });
    return res.status(410).json({ ok: false, code: "LOST" });
  });

  const release = guard("release", async (req, res) => {
    await hallLocks(req).release(req.lockKey, req.clientId);
    return res.status(200).json({ ok: true });
  });

  const holder = guard("holder", async (req, res) => (
    res.status(200).json({ ok: true, holder: await hallLocks(req).holderOf(req.lockKey, req.clientId) })
  ));

  router.post("/acquire", requireAuth, loadActor, requireHall, fromBody, acquire);
  router.post("/heartbeat", requireAuth, loadActor, requireHall, fromBody, heartbeat);
  router.post("/release", beaconHeaders, requireAuth, loadActor, requireHall, fromBody, release);
  router.get("/:key", requireAuth, loadActor, requireHall, fromParam, holder);

  return router;
}

const locks = createLocks({ model: require("./Lock.model").LockModelDef, hub: liveHub });
const router = createLockRouter({ requireAuth, loadActor, locks, requireHall: require("../../middleware/loadActor").requireHall });

module.exports = router;
module.exports.locks = locks;
module.exports.createLockRouter = createLockRouter;
module.exports.KEY_PATTERN = KEY_PATTERN;

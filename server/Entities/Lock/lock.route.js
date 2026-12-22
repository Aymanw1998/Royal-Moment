// /api/locks: item locks, owned by a browser tab (header X-Client-Id).
//   POST /acquire        { key } -> 200 { ok, lock, created } | 423 { ok:false, code:"LOCKED", holder }
//   POST /heartbeat      { key } -> 200 { ok:true }  | 410 { ok:false, code:"LOST" }
//   POST /release        { key } -> 200 { ok:true }   (no-op for a non-owner;
//                          a beacon may send { clientId, token } in the body)
//   GET  /:key                   -> 200 { ok, holder|null }
const express = require("express");
const { requireAuth } = require("../../middleware/authMiddleware");
const { loadActor } = require("../../middleware/loadActor");
const { liveHub } = require("../../services/liveHub");
const { createLocks } = require("../../services/locks");
const { createLockController, KEY_PATTERN } = require("./lock.controller");

function createLockRouter({ requireAuth, loadActor, locks, requireHall = (req, res, next) => next() }) {
  const c = createLockController({ locks });
  const router = express.Router();
  router.post("/acquire", requireAuth, loadActor, requireHall, c.keyFromBody, c.acquire);
  router.post("/heartbeat", requireAuth, loadActor, requireHall, c.keyFromBody, c.heartbeat);
  router.post("/release", c.beaconHeaders, requireAuth, loadActor, requireHall, c.keyFromBody, c.release);
  router.get("/:key", requireAuth, loadActor, requireHall, c.keyFromParam, c.holder);
  return router;
}

const locks = createLocks({ model: require("./lock.model").LockModelDef, hub: liveHub });
const router = createLockRouter({ requireAuth, loadActor, locks, requireHall: require("../../middleware/loadActor").requireHall });

module.exports = router;
module.exports.locks = locks;
module.exports.createLockRouter = createLockRouter;
module.exports.KEY_PATTERN = KEY_PATTERN;

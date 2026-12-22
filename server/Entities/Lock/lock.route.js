// /api/locks: item locks, owned by a browser tab (header X-Client-Id), in the hall in effect.
//   POST /acquire        { key } -> 200 { ok, lock, created } | 423 { ok:false, code:"LOCKED", holder }
//   POST /heartbeat      { key } -> 200 { ok:true }  | 410 { ok:false, code:"LOST" }
//   POST /release        { key } -> 200 { ok:true }   (no-op for a non-owner;
//                          a beacon may send { clientId, token } in the body)
//   GET  /:key                   -> 200 { ok, holder|null }
const express = require("express");
const { protectHall } = require("../../middleware/loadActor");
const locks = require("./lock.controller");

const router = express.Router();
router.post("/acquire", ...protectHall, locks.keyFromBody, locks.acquire);
router.post("/heartbeat", ...protectHall, locks.keyFromBody, locks.heartbeat);
router.post("/release", locks.beaconHeaders, ...protectHall, locks.keyFromBody, locks.release);
router.get("/:key", ...protectHall, locks.keyFromParam, locks.holder);

module.exports = router;

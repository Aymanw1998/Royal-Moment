// /api/live: the signed-in live channel.
//   POST /ticket          requireAuth + loadActor -> { ok, ticket } (single use, 60 s)
//   GET  /stream?ticket=  SSE of the ticket owner's LiveEvents, plus the instant
//                         `change` / `lock` events of this process (liveHub)
// router.endAllStreams() ends every open stream (used by the fatal shutdown).
const express = require("express");
const { protect, loadActor } = require("../../middleware/loadActor");
const live = require("./live.controller");

const router = express.Router();
router.post("/ticket", ...protect, live.ticket);
router.get("/stream", live.redeemTicket, loadActor, live.stream);
router.endAllStreams = live.endAllStreams;

module.exports = router;

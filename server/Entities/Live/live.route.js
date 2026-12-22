// /api/live: the signed-in live channel.
//   POST /ticket          requireAuth + loadActor -> { ok, ticket } (single use, 60 s)
//   GET  /stream?ticket=  SSE of the ticket owner's LiveEvents, plus the instant
//                         `change` / `lock` events of this process (liveHub)
// router.endAllStreams() ends every open stream (used by the fatal shutdown).
const express = require("express");
const { requireAuth } = require("../../middleware/authMiddleware");
const { loadActor } = require("../../middleware/loadActor");
const { createLiveController } = require("./live.controller");

// options: the models (tickets, events) and the stream's timings (tests).
function createLiveRouter({ requireAuth, loadActor, ...options }) {
  const c = createLiveController({ loadActor, ...options });
  const router = express.Router();
  router.post("/ticket", requireAuth, loadActor, c.ticket);
  router.get("/stream", c.redeemTicket, loadActor, c.stream);
  router.endAllStreams = c.endAllStreams;
  return router;
}

const { LiveTicketModelDef, LiveEventModelDef } = require("./live.model");
const router = createLiveRouter({ requireAuth, loadActor, tickets: LiveTicketModelDef, events: LiveEventModelDef });

module.exports = router;
module.exports.createLiveRouter = createLiveRouter;

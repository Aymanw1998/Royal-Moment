// /api/push: web push subscriptions and the phone-notifications switch.
//   GET    /key         public: the VAPID public key -> { ok, key }; key is
//                        null while phone notifications are off
//   POST   /subscribe   signed in: { subscription } -> upsert by endpoint
//   DELETE /subscribe   signed in: remove the caller's own subscription
//   GET    /settings    signed in: { ok, enabled, keysFrom } (never the keys)
//   PUT    /settings    signed in: { enabled: boolean } (root only; 404 to anyone else)
const express = require("express");
const { protect } = require("../../middleware/loadActor");
const push = require("./push.controller");

const router = express.Router();
router.get("/key", push.key);
router.post("/subscribe", ...protect, push.subscribe);
router.delete("/subscribe", ...protect, push.unsubscribe);
router.get("/settings", ...protect, push.settings);
router.put("/settings", ...protect, push.setEnabled);

module.exports = router;

// /api/push: web push subscriptions and the phone-notifications switch.
//   GET    /key         public: the VAPID public key -> { ok, key }; key is
//                        null while phone notifications are off
//   POST   /subscribe   signed in: { subscription } -> upsert by endpoint
//   DELETE /subscribe   signed in: remove the caller's own subscription
//   GET    /settings    signed in: { ok, enabled, keysFrom } (never the keys)
//   PUT    /settings    signed in: { enabled: boolean } (root only; 404 to anyone else)
const express = require("express");
const { requireAuth } = require("../../middleware/authMiddleware");
const { loadActor } = require("../../middleware/loadActor");
const { createPushController } = require("./push.controller");

function createPushRouter({ requireAuth, loadActor, store, push }) {
  const c = createPushController({ store, push });
  const router = express.Router();
  router.get("/key", c.key);
  router.post("/subscribe", requireAuth, loadActor, c.subscribe);
  router.delete("/subscribe", requireAuth, loadActor, c.unsubscribe);
  router.get("/settings", requireAuth, loadActor, c.settings);
  router.put("/settings", requireAuth, loadActor, c.setEnabled);
  return router;
}

const store = require("./push.model").PushSubscriptionModelDef;
const router = createPushRouter({ requireAuth, loadActor, store, push: require("../../utils/push").push });

module.exports = router;
module.exports.createPushRouter = createPushRouter;
module.exports.store = store;

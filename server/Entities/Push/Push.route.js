const express = require("express");
const { requireAuth } = require("../../middleware/authMiddleware");
const { loadActor } = require("../../middleware/loadActor");
const { logWithSource } = require("../../middleware/logger");

// Web push subscriptions and the phone-notifications switch.
//   GET    /key         public: the VAPID public key -> { ok, key }; key is
//                        null while phone notifications are off
//   POST   /subscribe   signed in: { subscription } -> upsert by endpoint
//   DELETE /subscribe   signed in: remove the caller's own subscription
//   GET    /settings    signed in: { ok, enabled, keysFrom } (never the keys)
//   PUT    /settings    signed in: { enabled: boolean }
// The switch is the whole system's (the keys are the server's): only root
// may change it; to anyone else PUT /settings does not exist (404). Root
// gets no phone notifications, so its subscribe is accepted and ignored.
// A subscription carries the hall of its user.
const SERVER_ERROR = "אירעה שגיאה בלתי צפויה. נסו שוב";
const BAD_SUBSCRIPTION = { ok: false, code: "BAD_SUBSCRIPTION", message: "המינוי להתראות אינו תקין" };
const NO_OWNER = { ok: false, code: "NO_OWNER" };

const MAX_ENDPOINT = 1000;
const MAX_KEY = 200;
const MAX_PER_OWNER = 10;
// Only the browsers' own push services: the server POSTs to this address, so
// anything else (localhost, internal hosts, look-alike domains) is refused.
const PUSH_HOSTS = new Set(["fcm.googleapis.com", "web.push.apple.com"]);
const PUSH_SUFFIXES = [".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"];

const allowedEndpoint = (endpoint) => {
  let url;
  try { url = new URL(endpoint); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.has(host) || PUSH_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
};

const clean = (subscription) => {
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  if (![endpoint, p256dh, auth].every((v) => typeof v === "string" && v)) return null;
  if (endpoint.length > MAX_ENDPOINT || p256dh.length > MAX_KEY || auth.length > MAX_KEY) return null;
  if (!allowedEndpoint(endpoint)) return null;
  return { endpoint, keys: { p256dh, auth } };
};

// VAPID needs a contact (mailto: or https:). The site's own address is used:
// it is known on every server and is never a person's private address.
const contactFor = (req) => {
  const host = String(req.get("host") || "").toLowerCase();
  return /^[a-z0-9.-]+(:\d+)?$/.test(host) ? `https://${host}` : "https://royal-moment.local";
};

function createPushRouter({ requireAuth, loadActor, store, push }) {
  const router = express.Router();
  const ownerOf = (req) => (req.actor?.id ? String(req.actor.id) : null);
  const guard = (name, fn) => async (req, res) => {
    try {
      return await fn(req, res);
    } catch (error) {
      logWithSource(`Push.${name}`, error);
      return res.status(500).json({ ok: false, message: SERVER_ERROR });
    }
  };

  router.get("/key", guard("key", async (req, res) => {
    res.set("Cache-Control", "no-store");
    return res.status(200).json({ ok: true, key: await push.publicKey() });
  }));

  router.post("/subscribe", requireAuth, loadActor, guard("subscribe", async (req, res) => {
    const sub = clean(req.body?.subscription);
    if (!sub) return res.status(400).json(BAD_SUBSCRIPTION);
    const userId = ownerOf(req);
    if (!userId) return res.status(401).json(NO_OWNER);
    if (req.actor?.root) return res.status(200).json({ ok: true });
    await store.upsert({ userId, hallId: String(req.hallId || ""), ...sub, createdAt: new Date() });
    await store.trimOwner(userId, MAX_PER_OWNER);
    return res.status(200).json({ ok: true });
  }));

  router.delete("/subscribe", requireAuth, loadActor, guard("unsubscribe", async (req, res) => {
    const endpoint = req.body?.subscription?.endpoint;
    if (typeof endpoint !== "string" || !endpoint) return res.status(400).json(BAD_SUBSCRIPTION);
    const userId = ownerOf(req);
    if (!userId) return res.status(401).json(NO_OWNER);
    await store.remove(endpoint, userId);
    return res.status(200).json({ ok: true });
  }));

  router.get("/settings", requireAuth, loadActor, guard("settings", async (req, res) => (
    res.status(200).json({ ok: true, ...(await push.status()) })
  )));

  router.put("/settings", requireAuth, loadActor, guard("settings", async (req, res) => {
    if (!req.actor?.root) return res.status(404).json({ ok: false, code: "NOT_FOUND", message: "הכתובת לא נמצאה" });
    const enabled = req.body?.enabled;
    if (typeof enabled !== "boolean") return res.status(400).json({ ok: false, code: "BAD_SETTING" });
    const state = await push.setEnabled(enabled, { subject: contactFor(req), by: req.actor?.id });
    logWithSource("Push.settings", `phone notifications ${enabled ? "on" : "off"} by ${req.actor?.id}`);
    return res.status(200).json({ ok: true, ...state });
  }));

  return router;
}

const store = require("./PushSubscription.model").PushSubscriptionModelDef;

const router = createPushRouter({ requireAuth, loadActor, store, push: require("../../utils/push").push });

module.exports = router;
module.exports.createPushRouter = createPushRouter;
module.exports.store = store;

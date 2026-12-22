// /api/bookings: signed in, inside the hall in effect; each hall gets its own
// router over its own models (perHall).
//   GET    /                    the list: ?tab=upcoming|history, from, to, status, paymentStatus, q, sort, page, pageSize
//   GET    /alerts              the bell: the next 3 events, past events not paid in full
//   GET    /:id                 one booking (by its id or its number) with its payments
//   POST   /                    { requestId, draft, ...booking } -> 201 { ok, booking }
//   PUT    /:id                 { baseVersion, ...booking } -> { ok, booking }
//   PUT    /:id/status          { baseVersion, status } -> { ok, booking }
//   POST   /:id/cancel          { baseVersion, reason, retainedAmount } -> { ok, booking }
//   GET    /:id/document        the document to sign, a PDF
//   POST   /:id/signature       { baseVersion, method, image?, signerName?, accepted?, date } -> { ok, booking }
//   DELETE /:id                 -> { ok } (into the recycle bin)
//   and the payments (payments.route.js)
const express = require("express");
const { holderOf } = require("../../middleware/lockGuard");
const { completeFinished } = require("../../services/bookings");
const { createBookingController, hallLogoFor } = require("./booking.controller");
const { mountPayments } = require("../Payments/payments.route");
const { BookingModelDef } = require("./booking.model");
const { PaymentModelDef } = require("../Payments/payment.model");
const { ensureSlotIndexes, createSlots } = require("../../services/dateSlots");
const { notifyChange } = require("../../services/liveHub");

// One hall's router (deps: that hall's models).
function createBookingsRouter(deps) {
  const c = createBookingController(deps);
  const router = express.Router();
  if (deps.protect.length) router.use(...deps.protect);
  mountPayments(router, deps.payments, c.operations);
  router.get("/", c.list);
  router.get("/alerts", c.alerts);
  router.get("/:id", c.get);
  router.post("/", c.create);
  router.put("/:id", c.update);
  router.put("/:id/status", c.setStatus);
  router.post("/:id/cancel", c.cancel);
  router.get("/:id/document", c.document);
  router.post("/:id/signature", c.sign);
  router.delete("/:id", c.remove);
  router.trashHooks = c.trashHooks;
  return router;
}

function mountBookings(deps = {}) {
  const { recycleBin, registerTrashKind } = require("../../services/recycleBin");
  const { SettingsModelDef } = require("../Settings/settings.model");
  const { normalizeSettings } = require("../../services/businessSettings");
  const { perHall, trashHooksPerHall, slotsOf } = require("../perHall");
  const {
    protect = require("../../middleware/loadActor").protectHall, bookings = BookingModelDef, payments = PaymentModelDef,
    settings = SettingsModelDef, slots = createSlots(), holderOf: holder = holderOf, notify = notifyChange,
    bin = recycleBin, register = registerTrashKind, halls = require("../Halls/hall.model").HallModelDef,
    logos = require("../../services/hallLogo").hallLogo,
    alerts = require("../../services/hallAlerts").hallAlerts(), ...rest
  } = deps;
  const hallLogoOf = hallLogoFor({ halls, logos });
  const routers = perHall((hallId) => createBookingsRouter({
    ...rest,
    model: bookings.forHall(hallId), payments: payments.forHall(hallId), slots: slotsOf(slots, hallId),
    holderOf: (key, clientId) => holder(`${hallId}:${key}`, clientId),
    protect: [], notify: (entity, id) => notify(entity, id, hallId), bin: bin.forHall(hallId),
    settings: { get: async () => normalizeSettings(await settings.forHall(hallId).get()).value },
    logo: () => hallLogoOf(hallId), hall: () => halls.findById(hallId),
    alert: {
      bookingCreated: (b, actorId) => alerts.bookingCreated(hallId, b, actorId),
      paymentAdded: (b, p, actorId) => alerts.paymentAdded(hallId, b, p, actorId),
    },
  }));
  register("booking", trashHooksPerHall(routers));
  const router = express.Router();
  router.use(...protect, routers);
  return router;
}

async function prepareBookings() {
  await Promise.all([ensureSlotIndexes(), BookingModelDef.ensureIndexes(), PaymentModelDef.ensureIndexes()]);
  const complete = () => completeFinished({ model: BookingModelDef, holderOf, notify: notifyChange })
    .catch((err) => require("../../middleware/logger").logWithSource("Bookings.complete", err));
  complete(); // at start too: old pending events become approved at once
  require("node-cron").schedule("*/15 * * * *", complete, { noOverlap: true });
}

module.exports = { createBookingsRouter, mountBookings, prepareBookings, hallLogoFor };

// /api/dashboard, signed in, inside the hall in effect (the hall's own figures).
//   GET ?month=YYYY-MM -> { ok, dashboard }   (month: the calendar's month; default: this month in Israel)
const express = require("express");
const { protectHall } = require("../../middleware/loadActor");
const { createDashboardController } = require("./dashboard.controller");

function createDashboardRouter({ bookings, payments, protect: signedIn, now }) {
  const c = createDashboardController({ bookings, payments, now });
  const router = express.Router();
  if (signedIn.length) router.use(...signedIn);
  router.get("/", c.get);
  return router;
}

function mountDashboard(deps = {}) {
  const { perHall } = require("../perHall");
  const {
    protect: signedIn = protectHall, bookings = require("../Bookings/booking.model").BookingModelDef,
    payments = require("../Payments/payment.model").PaymentModelDef, now,
  } = deps;
  const routers = perHall((hallId) => createDashboardRouter({ bookings: bookings.forHall(hallId), payments: payments.forHall(hallId), protect: [], ...(now ? { now } : {}) }));
  const router = express.Router();
  router.use(...signedIn, routers);
  return router;
}

module.exports = { createDashboardRouter, mountDashboard };

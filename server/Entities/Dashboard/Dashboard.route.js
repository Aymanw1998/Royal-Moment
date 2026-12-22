const express = require("express");
const { protectHall } = require("../../middleware/loadActor");
const { logWithSource } = require("../../middleware/logger");
const { buildDashboard, isMonth } = require("../../services/dashboard");

// /api/dashboard, signed in.
//   GET ?month=YYYY-MM -> { ok, dashboard }   (month: the calendar's month; default: this month in Israel)
const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };
const INVALID_MONTH = { ok: false, code: "INVALID_MONTH", message: "חודש לא תקין" };

function createDashboardRouter({ bookings, payments, protect: signedIn, now = () => new Date() }) {
  const router = express.Router();
  if (signedIn.length) router.use(...signedIn);
  router.get("/", async (req, res) => {
    const { month } = req.query;
    if (month !== undefined && !isMonth(month)) return res.status(400).json(INVALID_MONTH);
    try {
      const [b, p] = await Promise.all([bookings.listActive(), payments.listActive()]);
      return res.status(200).json({ ok: true, dashboard: buildDashboard({ bookings: b, payments: p, month, now: now() }) });
    } catch (err) {
      logWithSource("Dashboard.get", err);
      return res.status(500).json(SERVER_ERROR);
    }
  });
  return router;
}

// Inside the hall in effect: the hall's own figures.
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

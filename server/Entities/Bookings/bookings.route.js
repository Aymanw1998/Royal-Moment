// /api/bookings: signed in, inside the hall in effect.
//   GET    /                    the list: ?tab=upcoming|history, from, to, status, paymentStatus, q, sort, page, pageSize
//   GET    /alerts              the bell: the next 3 events, past events not paid in full
//   GET    /:id                 one booking (by its id or its number) with its payments
//   POST   /                    { requestId, draft, ...booking } -> 201 { ok, booking }
//   PUT    /:id                 { baseVersion, ...booking } -> { ok, booking }
//   PUT    /:id/status          { baseVersion, status } -> { ok, booking }
//   POST   /:id/cancel          { baseVersion, reason, retainedAmount } -> { ok, booking }
//   GET    /:id/document        the document to sign, a PDF
//   POST   /:id/document/email  { to } -> { ok } (the same PDF, by e-mail)
//   GET    /:id/production      the sheet for the kitchen and staff, a PDF without prices
//   GET    /:id/history         -> { ok, history } (who changed what and when, the latest first)
//   POST   /:id/signature       { baseVersion, method, image?, signerName?, accepted?, date } -> { ok, booking }
//   DELETE /:id                 -> { ok } (into the recycle bin)
// A booking's payments:
//   GET    /:id/payments        -> { ok, payments }
//   POST   /:id/payments        { paymentDate, dueDate?, amount, method, type, reference?, notes? } -> 201 { ok, booking, payment }
//   PUT    /:id/payments/:pid   (the same) -> { ok, booking, payment }
//   DELETE /:id/payments/:pid   -> { ok, booking }
const express = require("express");
const { protectHall } = require("../../middleware/loadActor");
const { refuseMoney } = require("../../middleware/moneySite");
const { rateLimit } = require("../../middleware/rateLimit");
const bookings = require("./booking.controller");
const payments = require("../Payments/payment.controller");

const router = express.Router();
router.use(...protectHall);
router.use("/:id/payments", refuseMoney);
router.get("/:id/payments", payments.list);
router.post("/:id/payments", payments.add);
router.put("/:id/payments/:pid", payments.update);
router.delete("/:id/payments/:pid", payments.remove);
router.get("/", bookings.list);
router.get("/alerts", bookings.alerts);
router.get("/:id", bookings.get);
router.post("/", bookings.create);
router.put("/:id", bookings.update);
router.put("/:id/status", bookings.setStatus);
router.post("/:id/cancel", bookings.cancel);
router.get("/:id/document", refuseMoney, bookings.document);
router.post("/:id/document/email", refuseMoney, rateLimit({ scope: "document-email", windowMs: 15 * 60 * 1000, max: 30, keyFn: (req) => req.actor.id }), bookings.emailDocument);
router.get("/:id/production", bookings.production);
router.get("/:id/history", bookings.history);
router.post("/:id/signature", bookings.sign);
router.delete("/:id", bookings.remove);

module.exports = router;

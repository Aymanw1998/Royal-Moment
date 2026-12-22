// A booking's payments, on the bookings router (/api/bookings):
//   GET    /:id/payments        -> { ok, payments }
//   POST   /:id/payments        { paymentDate, dueDate?, amount, method, type, reference?, notes? } -> 201 { ok, booking, payment }
//   PUT    /:id/payments/:pid   (the same) -> { ok, booking, payment }
//   DELETE /:id/payments/:pid   -> { ok, booking }
const { createPaymentController } = require("./payment.controller");

function mountPayments(router, payments, operations) {
  const c = createPaymentController(payments, operations);
  router.get("/:id/payments", c.list);
  router.post("/:id/payments", c.add);
  router.put("/:id/payments/:pid", c.update);
  router.delete("/:id/payments/:pid", c.remove);
}

module.exports = { mountPayments };

// The payments of a booking: the input check, and list, add, change, delete.
const { isDate } = require("../../services/bookings");
const { route, refuse, invalid } = require("../../middleware/refusal");
const { paymentChanges } = require("../../services/bookingHistory");
const { PAYMENT_METHODS, OLD_PAYMENT_METHODS } = require("../../services/businessSettings");

function paymentInput(body, booking, old) {
  const { paymentDate, dueDate, amount, method, type, reference = "", notes = "" } = body;
  if (!isDate(paymentDate)) invalid("paymentDate", "יש להזין תאריך תשלום תקין");
  if (dueDate && !isDate(dueDate)) invalid("dueDate", "תאריך הפירעון אינו תקין");
  if (!Number.isSafeInteger(amount) || amount <= 0) invalid("amount", "הסכום צריך להיות חיובי");
  const kept = old && old.method === method && OLD_PAYMENT_METHODS.includes(method);
  if (!PAYMENT_METHODS.includes(method) && !kept) invalid("method", "יש לבחור אמצעי תשלום");
  if (!["deposit", "partial", "final", "refund"].includes(type)) invalid("type", "יש לבחור סוג תשלום");
  if (booking.status === "cancelled" && type !== "refund") refuse(409, "REFUND_ONLY", "באירוע שבוטל אפשר לרשום רק החזר");
  if (typeof reference !== "string" || reference.length > 200) invalid("reference", "אסמכתא לא תקינה");
  if (typeof notes !== "string" || notes.length > 4000) invalid("notes", "הערות לא תקינות");
  return { paymentDate, dueDate: dueDate || null, amount, method, type, reference, notes };
}
const paymentView = ({ _id, ...rest }) => ({ ...rest, id: String(_id) });
const paymentList = (rows) => rows.map(paymentView).sort((a, b) => a.paymentNumber - b.paymentNumber);

// payments: one hall's payments; the booking controller's operations (its
// safe writes, so a payment and its booking's totals change together).
function createPaymentController(payments, { write, load, save, tell, now, alert = { paymentAdded: () => {} } }) {
  const list = route(async (req, res) => {
    const booking = await load(req.params.id);
    res.json({ ok: true, payments: paymentList(await payments.listFor(booking._id)) });
  });

  // The booking lease spans both writes. Undo the payment if the booking version changed.
  const change = write(async (req, res, current, rows) => {
    const bookingId = String(current._id);
    const adding = req.method === "POST";
    const deleting = req.method === "DELETE";
    const old = rows.find((row) => String(row._id) === req.params.pid);
    if (!adding && !old) refuse(404, "NOT_FOUND", "התשלום לא נמצא");
    const input = deleting ? null : paymentInput({ ...old, ...req.body }, current, old);
    const number = Math.max(current.lastPaymentNumber || 0, ...rows.map((p) => p.paymentNumber || 0));
    let payment, undo;
    if (adding) {
      payment = await payments.create({ ...input, bookingId, paymentNumber: number + 1, createdBy: req.actor.id, createdAt: now(), updatedAt: now() });
      undo = () => payments.remove(payment._id);
    } else if (deleting) {
      await payments.remove(old._id);
      undo = () => payments.create(old);
    } else {
      payment = await payments.update(old._id, { ...input, updatedAt: now(), updatedBy: req.actor.id });
      undo = () => payments.update(old._id, old);
    }
    const next = rows.filter((row) => row !== old);
    if (payment) next.push(payment);
    let booking;
    try {
      booking = await save(req, current, { lastPaymentNumber: adding ? number + 1 : number }, next,
        adding ? "payment_added" : deleting ? "payment_deleted" : "payment_updated", paymentChanges(old, payment));
    } catch (error) {
      await undo();
      throw error;
    }
    tell(bookingId, "payment");
    if (adding) alert.paymentAdded(current, payment, req.actor.id);
    res.status(adding ? 201 : 200).json({ ok: true, booking, payment: payment && paymentView(payment) });
  });
  // Add (POST), change (PUT) or delete (DELETE) one payment.
  return { list, add: change, update: change, remove: change };
}
// ---- the handlers ------------------------------------------------------------
// Each request works in its own hall: that hall's payments, through the same
// safe writes as its bookings (booking.controller inHall). Made once per hall.
const MAX_HALLS = 500;
const ofHall = new Map();
function inHall(hallId) {
  const key = String(hallId);
  let controller = ofHall.get(key);
  if (!controller) {
    const { PaymentModelDef } = require("./payment.model");
    controller = createPaymentController(PaymentModelDef.forHall(key), require("../Bookings/booking.controller").inHall(key).operations);
    ofHall.set(key, controller);
    if (ofHall.size > MAX_HALLS) ofHall.delete(ofHall.keys().next().value);
  }
  return controller;
}
const inRequestHall = (name) => (req, res, next) => inHall(req.hallId)[name](req, res, next);

module.exports = {
  list: inRequestHall("list"), add: inRequestHall("add"), update: inRequestHall("update"), remove: inRequestHall("remove"),
  paymentInput, paymentList, paymentView,
};

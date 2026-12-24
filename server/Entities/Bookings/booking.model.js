// The bookings (events). forHall(hallId) gives one hall's bookings; the model
// itself reads and writes every hall (the completion timer and the move to
// halls only). A booking removed by hand goes to the recycle bin; one with
// deletedAt (from before the recycle bin) is not listed.
const { mongoose, modelFor, plain, plainAll, hallFilter, isId } = require("../db");
const { sameVersion } = require("../../middleware/lockGuard");
const { ensureIndexes } = require("../../utils/ensureIndexes");
const { TAKES_TIME, STATUSES } = require("../../services/bookings");

const { Schema } = mongoose;
const line = new Schema({
  description: String,
  quantity: Number,
  unitPrice: Number,
  lineTotal: Number,
  catalogId: String,
}, { _id: false });

const bookingSchema = new Schema({
  hallId: { type: String, required: true },
  bookingNumber: { type: Number, required: true },
  requestId: { type: String },
  status: { type: String, required: true, enum: [...STATUSES, "pending"] },
  customer: {
    fullName: String, phone: String, phone2: String, address: String, email: String,
    notes: String, // from before: kept, no longer written or shown
  },
  event: {
    typeId: String, typeName: String, date: String, startTime: String, endTime: String,
    guests: Number, specialNotes: String, // from before: kept, no longer written
  },
  pricing: {
    hallPrice: Number, discountType: String, discountValue: Number, vatIncluded: Boolean, vatRate: Number,
  },
  foodItems: { type: [line], default: undefined },
  tables: { type: [line], default: undefined },
  extras: { type: [line], default: undefined },
  terms: {
    notes: String, dealTerms: String, paymentTerms: String, cancellationTerms: String,
    internalNotes: String, customerNotes: String, // from before
  },
  summary: {
    hallTotal: Number, foodTotal: Number, tablesTotal: Number, extrasTotal: Number, subtotal: Number,
    discount: Number, afterDiscount: Number, beforeVat: Number, vat: Number, total: Number,
    deposits: Number, otherPayments: Number, refunds: Number, paidNet: Number, balance: Number,
  },
  paymentStatus: { type: String },
  lastPaymentNumber: { type: Number },
  cancellation: { type: new Schema({ retainedAmount: Number }, { _id: false }), default: undefined },
  cancelReason: { type: String },
  cancelledAt: { type: Date },
  completedAt: { type: Date },
  signature: {
    type: new Schema({ method: String, image: String, signerName: String, date: String, signedAt: String, signedBy: String }, { _id: false }),
    default: undefined,
  },
  deletedAt: { type: Date },
  createdAt: { type: Date },
  createdBy: { type: String },
  updatedAt: { type: Date },
  updatedBy: { type: String },
  updatedByName: { type: String },
});

const Booking = modelFor("Booking", bookingSchema, "bookings");

const INDEXES = [
  { key: { bookingNumber: 1 }, options: { unique: true } },
  { key: { hallId: 1, requestId: 1 }, options: { unique: true, partialFilterExpression: { requestId: { $type: "string" } } } },
  { key: { hallId: 1, "event.date": 1, status: 1 } },
];

// hallId: one hall's bookings; null: every hall's.
function createBookingModel(hallId = null) {
  const hall = hallId === null ? {} : hallFilter(hallId);
  const live = (filter) => ({ ...filter, ...hall, deletedAt: { $exists: false } });
  const read = async (filter) => plainAll(await Booking.find(live(filter)).lean());
  const own = (id) => (isId(String(id)) ? { _id: String(id), ...hall } : null);
  const list = () => read({});
  return {
    list, listActive: list, listAll: list,
    forHall: (id) => createBookingModel(id),
    async findById(id) { return isId(id) ? (await read({ _id: id }))[0] || null : null; },
    async findByNumber(number) { return (await read({ bookingNumber: Number(number) }))[0] || null; },
    async findByRequestId(requestId) { return typeof requestId === "string" ? (await read({ requestId }))[0] || null : null; },
    async takingTime(dates, exceptId) {
      return read({ "event.date": { $in: dates }, status: { $in: TAKES_TIME }, ...(exceptId && { _id: { $ne: String(exceptId) } }) });
    },
    async create(data) { return plain(await Booking.create({ ...data, ...hall })); },
    // Compare-and-set on the updatedAt that was read; null when it changed or is gone.
    async replace(id, current, patch) {
      const filter = own(id);
      if (!filter) return null;
      const { _id, hallId: _hall, ...set } = patch; // eslint-disable-line no-unused-vars
      return plain(await Booking.findOneAndUpdate(sameVersion(filter, current), { $set: set }, { new: true, runValidators: true }).lean());
    },
    async remove(id, current) {
      const filter = own(id);
      return filter ? (await Booking.deleteOne(sameVersion(filter, current))).deletedCount === 1 : false;
    },
    // Puts a recycle-bin copy back under its own id.
    async restore(doc) { return this.create(doc); },
    ensureIndexes: () => ensureIndexes(Booking.collection, INDEXES),
  };
}

const BookingModelDef = createBookingModel();

module.exports = { Booking, BookingModelDef, createBookingModel };

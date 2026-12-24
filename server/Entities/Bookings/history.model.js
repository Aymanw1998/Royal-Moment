// What was done to each booking: who, when and what changed. Written after
// the change itself (booking.controller), never edited, and deleted for good
// together with its booking. changes: [{ label, from, to, money }] as text
// ready to show; money: hidden at the address without money.
const { mongoose, modelFor, plainAll, hallFilter } = require("../db");
const { ensureIndexes } = require("../../utils/ensureIndexes");

const change = new mongoose.Schema({ label: String, from: String, to: String, money: Boolean }, { _id: false });
const historySchema = new mongoose.Schema({
  hallId: { type: String, required: true },
  bookingId: { type: String, required: true },
  at: { type: Date, required: true },
  action: { type: String, required: true },
  by: { type: String },
  byId: { type: String },
  changes: { type: [change], default: undefined },
});
const BookingHistory = modelFor("BookingHistory", historySchema, "booking_history");

function createHistoryModel(hallId) {
  const hall = hallFilter(hallId);
  return {
    async add(entry) { await BookingHistory.create({ ...entry, ...hall }); },
    async listFor(bookingId) {
      return plainAll(await BookingHistory.find({ bookingId: String(bookingId), ...hall }).sort({ at: -1, _id: -1 }).lean());
    },
    async removeFor(bookingId) { await BookingHistory.deleteMany({ bookingId: String(bookingId), ...hall }); },
  };
}

const HistoryModelDef = {
  forHall: createHistoryModel,
  ensureIndexes: () => ensureIndexes(BookingHistory.collection, [{ key: { hallId: 1, bookingId: 1, at: -1 } }]),
};

module.exports = { BookingHistory, HistoryModelDef };

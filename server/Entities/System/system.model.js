// The server's own records, shown in no screen as they are:
//   ErrorLog     every answer of 500 or more (utils/errorLog.js), kept 90 days;
//                no user, no query string, no body.
//   date_slots   short leases on a date (services/dateSlots.js): two saves on
//                the same date wait for each other. A lease ends by itself.
//   reminder_log the reminders already sent (services/hallAlerts.js), each
//                key once only, kept 60 days.
const { mongoose, modelFor, plainAll } = require("../db");
const { ensureIndexes } = require("../../utils/ensureIndexes");

const DAY_SECONDS = 24 * 60 * 60;
const ERROR_KEEP_DAYS = 90;
const REMINDER_KEEP_DAYS = 60;

const ErrorLog = modelFor("ErrorLog", new mongoose.Schema({
  at: { type: Date, required: true },
  status: { type: Number },
  action: { type: String },
  message: { type: String },
  code: { type: String },
  source: { type: String },
}), "ErrorLog");

const DateSlot = modelFor("DateSlot", new mongoose.Schema({
  date: { type: String, required: true },
  holder: { type: String, required: true },
  expiresAt: { type: Date, required: true },
}), "date_slots");

const ReminderLog = modelFor("ReminderLog", new mongoose.Schema({
  key: { type: String, required: true },
  createdAt: { type: Date, required: true },
}), "reminder_log");

const ErrorLogModel = {
  async create(data) { await ErrorLog.create(data); return true; },
  async since(from) { return plainAll(await ErrorLog.find({ at: { $gte: from } }).lean()); },
};

const DateSlotModel = {
  // Takes the date when its lease is free or expired (the filter); a live
  // lease of someone else makes the upsert a duplicate (11000).
  async acquireOne({ filter, newData }) {
    await DateSlot.findOneAndUpdate(filter, { $set: newData }, { upsert: true, runValidators: true });
  },
  async delete({ filter }) { return (await DateSlot.deleteMany(filter)).deletedCount; },
};

const ReminderLogModel = {
  // true the first time a key is claimed (the unique index makes it once only).
  async claim(key, at = new Date()) {
    try {
      await ReminderLog.create({ key: String(key), createdAt: at });
      return true;
    } catch (err) {
      if (err?.code === 11000) return false;
      throw err;
    }
  },
};

const ERROR_LOG_TTL = { key: { at: 1 }, options: { expireAfterSeconds: ERROR_KEEP_DAYS * DAY_SECONDS } };
const ensureErrorLogIndexes = (collection) => ensureIndexes(collection || ErrorLog.collection, [ERROR_LOG_TTL]);
const ensureSlotIndexes = (collection) => ensureIndexes(collection || DateSlot.collection, [
  { key: { date: 1 }, options: { unique: true } },
  { key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
]);
const ensureReminderIndexes = (collection) => ensureIndexes(collection || ReminderLog.collection, [
  { key: { key: 1 }, options: { unique: true } },
  { key: { createdAt: 1 }, options: { expireAfterSeconds: REMINDER_KEEP_DAYS * DAY_SECONDS } },
]);
const ensureSystemIndexes = async () => {
  await ensureErrorLogIndexes();
  await ensureSlotIndexes();
  await ensureReminderIndexes();
};

module.exports = {
  ErrorLog, DateSlot, ReminderLog, ErrorLogModel, DateSlotModel, ReminderLogModel,
  ERROR_KEEP_DAYS, REMINDER_KEEP_DAYS, ERROR_LOG_TTL,
  ensureErrorLogIndexes, ensureSlotIndexes, ensureReminderIndexes, ensureSystemIndexes,
};

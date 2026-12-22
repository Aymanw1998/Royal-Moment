// The live channel's two collections.
//
// LiveEvents: one row per recipient per live event: recipientId, type
// ("change", "lock", ...), payload, at. Every server process's stream reads
// its user's new rows from here, so publishing works across processes. Rows
// expire after 10 minutes; a client that was away longer reloads its data anyway.
//
// LiveTickets: short-lived tickets that open the live stream (EventSource
// cannot send the Authorization header): ticketHash (sha256 of the ticket;
// the ticket itself is never stored), userId, hallId (the hall the screen
// works in), cv (the credentials version of the access token it was issued
// for), createdAt, usedAt (set on first use). Kept in MongoDB so any server
// process can redeem a ticket issued by another.
const { mongoose, modelFor, plain, plainAll } = require("../db");
const { ensureIndexes } = require("../../utils/ensureIndexes");

const LIVE_EVENT_TTL_SECONDS = 10 * 60;
const LIVE_TICKET_TTL_SECONDS = 60;

const LiveEvent = modelFor("LiveEvent", new mongoose.Schema({
  recipientId: { type: String, required: true },
  type: { type: String, required: true },
  payload: { type: mongoose.Schema.Types.Mixed },
  at: { type: Date, required: true },
}), "LiveEvents");

const LiveTicket = modelFor("LiveTicket", new mongoose.Schema({
  ticketHash: { type: String, required: true },
  userId: { type: String, required: true },
  hallId: { type: String },
  cv: { type: Number, default: null },
  createdAt: { type: Date, required: true },
  usedAt: { type: Date },
}), "LiveTickets");

const LiveEventModelDef = {
  async create(data) { return plain(await LiveEvent.create(data)); },
  // The recipient's rows with at >= `from`, oldest first (see overlapCursor).
  // No count: this runs on every poll of every open stream.
  async since(recipientId, from, limit = 500) {
    return plainAll(await LiveEvent.find({ recipientId, at: { $gte: from } }).sort({ at: 1, _id: 1 }).limit(limit).lean());
  },
};

const LiveTicketModelDef = {
  async create(data) { return plain(await LiveTicket.create(data)); },
  // Marks the ticket used and returns it, or null when it is unknown or was
  // already used. The filter is the guard, so two redemptions cannot both win.
  async consume(ticketHash, usedAt = new Date()) {
    return plain(await LiveTicket.findOneAndUpdate({ ticketHash: String(ticketHash), usedAt: { $exists: false } }, { $set: { usedAt } }, { new: true }).lean());
  },
};

const LIVE_EVENT_INDEXES = [
  { key: { recipientId: 1, at: 1 } },
  { key: { at: 1 }, options: { expireAfterSeconds: LIVE_EVENT_TTL_SECONDS } },
];
// MongoDB removes expired tickets about once a minute; the stream also checks
// createdAt itself, so a late sweep never extends a ticket's life.
const LIVE_TICKET_INDEXES = [
  { key: { ticketHash: 1 }, options: { unique: true } },
  { key: { createdAt: 1 }, options: { expireAfterSeconds: LIVE_TICKET_TTL_SECONDS } },
];
const ensureLiveEventIndexes = (collection) => ensureIndexes(collection || LiveEvent.collection, LIVE_EVENT_INDEXES);
const ensureLiveTicketIndexes = (collection) => ensureIndexes(collection || LiveTicket.collection, LIVE_TICKET_INDEXES);

module.exports = {
  LiveEvent, LiveTicket, LiveEventModelDef, LiveTicketModelDef,
  LIVE_EVENT_TTL_SECONDS, LIVE_TICKET_TTL_SECONDS, LIVE_EVENT_INDEXES, LIVE_TICKET_INDEXES,
  ensureLiveEventIndexes, ensureLiveTicketIndexes,
};

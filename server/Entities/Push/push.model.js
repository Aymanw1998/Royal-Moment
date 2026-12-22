// Phone notifications' two collections.
//
// PushSubscriptions: one row per browser/device endpoint, owned by a user
// (userId) and carrying the user's hall (hallId).
//
// PushSettings: the system-wide switch, one row ({ name: "push" }). When the
// server file (.env) has no VAPID keys, the keys made on the first switch-on
// are kept here too. The private key never leaves the server: no route
// returns this row.
const { mongoose, modelFor, plain, plainAll } = require("../db");
const { ensureIndexes } = require("../../utils/ensureIndexes");

const PushSubscription = modelFor("PushSubscription", new mongoose.Schema({
  userId: { type: String, required: true },
  hallId: { type: String },
  endpoint: { type: String, required: true },
  keys: { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
  createdAt: { type: Date, required: true },
}), "PushSubscriptions");

const PushSettings = modelFor("PushSettings", new mongoose.Schema({
  name: { type: String, required: true, enum: ["push"] },
  enabled: { type: Boolean, required: true },
  publicKey: { type: String },
  privateKey: { type: String },
  subject: { type: String },
  updatedAt: { type: Date },
  updatedBy: { type: String }, // id of the user who switched it
}), "PushSettings");

const PushSubscriptionModelDef = {
  async listUsers(userIds) {
    if (!userIds?.length) return [];
    return plainAll(await PushSubscription.find({ userId: { $in: userIds.map(String) } }).lean());
  },
  // One row per endpoint: the latest sign-in on a device owns it.
  async upsert(doc) {
    const { endpoint, ...rest } = doc;
    return plain(await PushSubscription.findOneAndUpdate({ endpoint: String(endpoint ?? "") }, { $set: { ...rest, endpoint } }, { new: true, upsert: true, runValidators: true }).lean());
  },
  // `userId`, when given, limits the delete to the caller's own row.
  async remove(endpoint, userId = null) {
    const filter = { endpoint: String(endpoint) };
    if (userId) filter.userId = String(userId);
    return (await PushSubscription.deleteMany(filter)).deletedCount;
  },
  // Keeps the user's newest `max` subscriptions; the oldest are deleted.
  async trimOwner(userId, max) {
    const list = await PushSubscription.find({ userId: String(userId) }).sort({ createdAt: 1 }).lean();
    if (list.length <= max) return 0;
    const oldest = list.slice(0, list.length - max);
    await PushSubscription.deleteMany({ _id: { $in: oldest.map((row) => row._id) } });
    return oldest.length;
  },
};

const PushSettingsModelDef = {
  async read() { return plain(await PushSettings.findOne({ name: "push" }).lean()); },
  // The single row, made on the first write.
  async write(data) {
    return plain(await PushSettings.findOneAndUpdate({ name: "push" }, { $set: { ...data, name: "push" } }, { new: true, upsert: true, runValidators: true }).lean());
  },
};

const PUSH_SUBSCRIPTION_INDEXES = [{ key: { endpoint: 1 }, options: { unique: true } }];
const ensurePushSubscriptionIndexes = (collection) => ensureIndexes(collection || PushSubscription.collection, PUSH_SUBSCRIPTION_INDEXES);

module.exports = { PushSubscription, PushSettings, PushSubscriptionModelDef, PushSettingsModelDef, PUSH_SUBSCRIPTION_INDEXES, ensurePushSubscriptionIndexes };

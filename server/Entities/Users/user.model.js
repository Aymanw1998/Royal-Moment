// Users of the system: each works in one hall (hallId) as its manager or an
// employee; root (systemAdmin) belongs to no hall.
//   credentialVersion: bumped by a password change or reset; tokens carry it
//   as cv, and older ones are refused.
//   refreshHashes: one per signed-in device (utils/refreshSessions).
//   Names are stored as firstname/lastname and read as firstName/lastName.
const { mongoose, modelFor, plain, isId } = require("../db");
const { ensureIndexes } = require("../../utils/ensureIndexes");

const passwordResetSchema = new mongoose.Schema({
  codeHash: String,
  expiresAt: Date,
  attempts: Number,
}, { _id: false });

const userSchema = new mongoose.Schema({
  tz: { type: String },
  password: { type: String },
  firstname: { type: String },
  lastname: { type: String },
  birth_date: { type: Date, default: undefined },
  gender: { type: String },
  phone: { type: String },
  email: { type: String },
  city: { type: String },
  street: { type: String },
  hallId: { type: String },
  role: { type: String, enum: ["manager", "employee"] },
  systemAdmin: { type: Boolean },
  active: { type: Boolean },
  notify: { push: Boolean, emailOff: Boolean }, // read by utils/notifyChoice
  preferences: { type: mongoose.Schema.Types.Mixed },
  credentialVersion: { type: Number, default: 0 },
  passwordChangedAt: { type: Date },
  failedLoginCount: { type: Number, default: 0 },
  lockedAt: { type: Date, default: null },
  passwordReset: { type: passwordResetSchema, default: undefined },
  refreshHashes: { type: [String], default: [] },
  createdAt: { type: Date },
  updatedAt: { type: Date },
});

const User = modelFor("User", userSchema, "users");

function stored({ firstName, lastName, ...data }) {
  if (firstName !== undefined) data.firstname = firstName;
  if (lastName !== undefined) data.lastname = lastName;
  return data;
}
function profile(doc) {
  if (!doc) return null;
  const { firstname, lastname, ...data } = plain(doc);
  return { ...data, firstName: firstname ?? data.firstName ?? "", lastName: lastname ?? data.lastName ?? "" };
}
const byId = (id) => (isId(id) ? { _id: id } : null);
const NEW = { new: true, runValidators: true };

const UserModelDef = {
  async findOne(filter) { return profile(await User.findOne(filter).lean()); },
  async findById(id) { return isId(id) ? profile(await User.findById(id).lean()) : null; },
  async create(data) {
    const now = new Date();
    return profile(await User.create({ ...stored(data), createdAt: now, updatedAt: now }));
  },
  // Sets `patch` on an existing user; null when there is no such user.
  async update(id, patch) {
    const filter = byId(id);
    if (!filter) return null;
    return profile(await User.findOneAndUpdate(filter, { $set: { ...stored(patch), updatedAt: new Date() } }, NEW).lean());
  },
  async list() { return (await User.find({}).lean()).map(profile); },
  // filter: e.g. { hallId } for one hall's active users.
  async countActive(filter = {}) { return User.countDocuments({ ...filter, active: true }); },
  // One atomic +1, so two failed sign-ins at once both count. Returns the user after it.
  async incrementFailures(id) {
    const filter = byId(id);
    return filter ? profile(await User.findOneAndUpdate(filter, { $inc: { failedLoginCount: 1 } }, { new: true }).lean()) : null;
  },
  // Keeps the last `max` sessions.
  async addRefreshHash(id, hash, max) {
    const filter = byId(id);
    if (filter) await User.updateOne(filter, { $push: { refreshHashes: { $each: [hash], $slice: -max } } });
  },
  async dropRefreshHash(id, hash) {
    const filter = byId(id);
    if (filter) await User.updateOne(filter, { $pull: { refreshHashes: hash } });
  },
};

// Keep legacy users without an ID editable. Contact details are optional.
const USER_INDEXES = [
  { key: { phone: 1 }, options: { unique: true, partialFilterExpression: { phone: { $type: "string", $gt: "" } } } },
  { key: { tz: 1 }, options: { unique: true, partialFilterExpression: { tz: { $type: "string", $gt: "" } } } },
  { key: { email: 1 }, options: { unique: true, partialFilterExpression: { email: { $type: "string", $gt: "" } } } },
];
const ensureUserIndexes = (collection) => ensureIndexes(collection || User.collection, USER_INDEXES);

module.exports = { User, UserModelDef, USER_INDEXES, ensureUserIndexes };

// Users of the system. Every user is a manager. Fields:
//   tz (required, unique), password (bcrypt), firstname, lastname, birth_date,
//   gender, phone, email, city, street, systemAdmin (bootstrap only),
//   notify ({ push, email }), preferences (appearance, utils/preferences),
//   active, credentialVersion (bumped by a password change or reset: tokens
//   carry it as cv, and older ones are refused), passwordChangedAt,
//   failedLoginCount, lockedAt, passwordReset ({ codeHash, expiresAt, attempts }),
//   refreshHashes (one per signed-in device, utils/refreshSessions),
//   createdAt, updatedAt.
const mongoose = require("mongoose");
const api = require("../api");
const { ensureIndexes, collectionOf } = require("../../utils/ensureIndexes");

const UserModelDef = { dbName: process.env.DB_NAME || "royal_moment", collection: "users" };
const where = (def) => ({ dbName: def.dbName, collection: def.collection });
// A malformed id matches nothing (instead of a cast error).
const idFilter = (id) => (mongoose.isValidObjectId(id) ? { _id: String(id) } : null);

// Store student-style names while keeping the existing API and legacy rows readable.
function stored({ firstName, lastName, ...data }) {
  if (firstName !== undefined) data.firstname = firstName;
  if (lastName !== undefined) data.lastname = lastName;
  return data;
}
function profile(doc) {
  if (!doc) return null;
  const { firstname, lastname, ...data } = doc;
  return { ...data, firstName: firstname ?? data.firstName ?? "", lastName: lastname ?? data.lastName ?? "" };
}

UserModelDef.findOne = async function (filter) {
  const res = await api.read({ ...where(this), filter });
  return profile(res?.result?.[0]);
};
UserModelDef.findById = async function (id) {
  const filter = idFilter(id);
  return filter ? this.findOne(filter) : null;
};
UserModelDef.create = async function (data) {
  const now = new Date();
  const res = await api.create({ ...where(this), data: { credentialVersion: 0, failedLoginCount: 0, lockedAt: null, refreshHashes: [], ...stored(data), createdAt: now, updatedAt: now } });
  return profile(res?.result);
};
// Sets `patch` on an existing user; null when there is no such user.
UserModelDef.update = async function (id, patch) {
  const filter = idFilter(id);
  if (!filter) return null;
  const res = await api.updateExisting({ ...where(this), filter, newData: { ...stored(patch), updatedAt: new Date() } });
  return profile(res?.result);
};
UserModelDef.list = async function () {
  const res = await api.read({ ...where(this), filter: {} });
  return (res?.result || []).map(profile);
};
// filter: e.g. { hallId } for one hall's active users.
UserModelDef.countActive = async function (filter = {}) {
  const res = await api.read({ ...where(this), filter: { ...filter, active: true } });
  return (res?.result || []).length;
};
// One atomic +1, so two failed sign-ins at once both count. Returns the user after it.
UserModelDef.incrementFailures = async function (id) {
  const filter = idFilter(id);
  if (!filter) return null;
  const res = await api.increment({ ...where(this), filter, field: "failedLoginCount" });
  return profile(res?.result);
};
UserModelDef.addRefreshHash = async function (id, hash, max) {
  const filter = idFilter(id);
  if (filter) await api.pushCapped({ ...where(this), filter, field: "refreshHashes", item: hash, max });
};
UserModelDef.dropRefreshHash = async function (id, hash) {
  const filter = idFilter(id);
  if (filter) await api.pull({ ...where(this), filter, field: "refreshHashes", item: hash });
};

// Keep legacy users without an ID editable. Contact details are optional.
const USER_INDEXES = [
  { key: { phone: 1 }, options: { unique: true, partialFilterExpression: { phone: { $type: "string", $gt: "" } } } },
  { key: { tz: 1 }, options: { unique: true, partialFilterExpression: { tz: { $type: "string", $gt: "" } } } },
  { key: { email: 1 }, options: { unique: true, partialFilterExpression: { email: { $type: "string", $gt: "" } } } },
];
const ensureUserIndexes = (collection) => ensureIndexes(collection || collectionOf(UserModelDef), USER_INDEXES);

module.exports = { UserModelDef, USER_INDEXES, ensureUserIndexes };

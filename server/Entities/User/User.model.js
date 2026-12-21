// Users of the system. Every user is a manager. Fields:
//   phone (05XXXXXXXX, required, unique; signs in), tz (ID number, optional,
//   unique when present; signs in too), firstName, lastName, email (optional,
//   unique when present; password reset and email notifications), password (bcrypt),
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

UserModelDef.findOne = async function (filter) {
  const res = await api.read({ ...where(this), filter });
  return res?.result?.[0] || null;
};
UserModelDef.findById = async function (id) {
  const filter = idFilter(id);
  return filter ? this.findOne(filter) : null;
};
UserModelDef.create = async function (data) {
  const now = new Date();
  const res = await api.create({ ...where(this), data: { credentialVersion: 0, failedLoginCount: 0, lockedAt: null, refreshHashes: [], ...data, createdAt: now, updatedAt: now } });
  return res?.result || null;
};
// Sets `patch` on an existing user; null when there is no such user.
UserModelDef.update = async function (id, patch) {
  const filter = idFilter(id);
  if (!filter) return null;
  const res = await api.updateExisting({ ...where(this), filter, newData: { ...patch, updatedAt: new Date() } });
  return res?.result || null;
};
UserModelDef.list = async function () {
  const res = await api.read({ ...where(this), filter: {} });
  return res?.result || [];
};
UserModelDef.countActive = async function () {
  const res = await api.read({ ...where(this), filter: { active: true } });
  return (res?.result || []).length;
};
// Removes fields (an ID number taken off a user), so the partial unique index skips them.
UserModelDef.unset = async function (id, fields) {
  const filter = idFilter(id);
  if (!filter) return null;
  await api.unsetMany({ ...where(this), filter, fields });
  return this.findById(id);
};
// One atomic +1, so two failed sign-ins at once both count. Returns the user after it.
UserModelDef.incrementFailures = async function (id) {
  const filter = idFilter(id);
  if (!filter) return null;
  const res = await api.increment({ ...where(this), filter, field: "failedLoginCount" });
  return res?.result || null;
};
UserModelDef.addRefreshHash = async function (id, hash, max) {
  const filter = idFilter(id);
  if (filter) await api.pushCapped({ ...where(this), filter, field: "refreshHashes", item: hash, max });
};
UserModelDef.dropRefreshHash = async function (id, hash) {
  const filter = idFilter(id);
  if (filter) await api.pull({ ...where(this), filter, field: "refreshHashes", item: hash });
};

// tz and email are optional: unique only among the users that have one.
const USER_INDEXES = [
  { key: { phone: 1 }, options: { unique: true } },
  { key: { tz: 1 }, options: { unique: true, partialFilterExpression: { tz: { $type: "string", $gt: "" } } } },
  { key: { email: 1 }, options: { unique: true, partialFilterExpression: { email: { $type: "string", $gt: "" } } } },
];
const ensureUserIndexes = (collection) => ensureIndexes(collection || collectionOf(UserModelDef), USER_INDEXES);

module.exports = { UserModelDef, USER_INDEXES, ensureUserIndexes };

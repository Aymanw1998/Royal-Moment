// The move to halls, run at every startup before the server listens (it does
// nothing once done). The data from before halls has no hallId: it becomes the
// first hall's, "ROYAL MOMENT", made here when there is no hall yet (it keeps
// the bundled logo until it gets its own: legacyLogo). A user from before
// halls (not root) joins it as an employee; the hall's manager is root's to
// add. The unique indexes that were for the whole system become per hall:
// the old ones are dropped (the models create the new ones).
const HALL_COLLECTIONS = ["bookings", "payments", "food_items", "tables", "settings", "recycle_bin"];
const OLD_INDEXES = [["food_items", "descriptionKey_1"], ["tables", "descriptionKey_1"], ["bookings", "requestId_1"]];
const FIRST_HALL = "ROYAL MOMENT";

// stamp(collection, hallId) -> how many records without a hall got it.
async function migrateHalls({ halls, users, stamp = stampHall, dropIndex, log = () => {} }) {
  const existing = await halls.list();
  let created = false;
  let first = [...existing].sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")) || String(a._id).localeCompare(String(b._id)))[0];
  if (!first) {
    first = await halls.create({ name: FIRST_HALL, active: true, legacyLogo: true });
    created = true;
  }
  const hallId = String(first._id);
  const stamped = {};
  for (const collection of HALL_COLLECTIONS) {
    stamped[collection] = await stamp(collection, hallId);
  }
  let moved = 0;
  for (const user of await users.list()) {
    if (user.systemAdmin === true || user.hallId) continue;
    await users.update(user._id, { hallId, role: user.role === "manager" ? "manager" : "employee" });
    moved += 1;
  }
  for (const [collection, name] of OLD_INDEXES) await dropIndex(collection, name);
  log({ created, hallId, stamped, users: moved });
  return { created, hallId, stamped, users: moved };
}

// The real stamp: every record of the collection that has no hall yet.
async function stampHall(collection, hallId, dbName = process.env.DB_NAME || "royal_moment") {
  const { collectionOf } = require("../utils/ensureIndexes");
  const res = await collectionOf({ dbName, collection }).updateMany({ hallId: { $exists: false } }, { $set: { hallId } });
  return res?.modifiedCount || 0;
}

// The real index drop: a missing index (or collection) is not an error.
async function dropOldIndex(collection, name, dbName = process.env.DB_NAME || "royal_moment") {
  const { collectionOf } = require("../utils/ensureIndexes");
  try {
    await collectionOf({ dbName, collection }).dropIndex(name);
  } catch (err) {
    if (![26, 27].includes(err?.code) && !/index not found|ns not found/i.test(String(err?.message))) throw err;
  }
}

module.exports = { migrateHalls, stampHall, dropOldIndex, HALL_COLLECTIONS, OLD_INDEXES, FIRST_HALL };

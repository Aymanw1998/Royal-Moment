// Phones stored the old way ("0512345678") become "+972512345678". Run at every
// startup before the server listens; it does nothing once done. A number that
// is not a valid Israeli one is left as it is.
const { collectionOf } = require("../utils/ensureIndexes");
const { israeliPhone } = require("../utils/phone");

const PHONES = [["users", "phone"], ["halls", "phone"], ["bookings", "customer.phone"], ["bookings", "customer.phone2"]];

async function migratePhones(dbName = process.env.DB_NAME || "royal_moment") {
  let changed = 0, left = 0;
  for (const [name, field] of PHONES) {
    const collection = collectionOf({ dbName, collection: name });
    for (const row of await collection.find({ [field]: /^[^+]/ }, { projection: { [field]: 1 } }).toArray()) {
      const old = field.split(".").reduce((value, key) => value[key], row);
      const phone = israeliPhone(old);
      if (!phone) { left += 1; continue; }
      // Only while it still holds the old number.
      changed += (await collection.updateOne({ _id: row._id, [field]: old }, { $set: { [field]: phone } })).modifiedCount;
    }
  }
  return { changed, left };
}

module.exports = { migratePhones };

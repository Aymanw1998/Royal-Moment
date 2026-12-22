// The move to halls: at startup, the data from before halls becomes the first
// hall's, "ROYAL MOMENT"; running it again changes nothing. On a real test
// database (helpers/app): the halls, the users and the stamped collections.
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { useApp } = require("./helpers/app");
const { migrateHalls, stampHall, HALL_COLLECTIONS, OLD_INDEXES } = require("../services/migrateHalls");
const { User, UserModelDef } = require("../Entities/Users/user.model");
const { Hall, HallModelDef } = require("../Entities/Halls/hall.model");

const app = useApp(test);
const raw = (collection) => mongoose.connection.collection(collection);
const stamp = (collection, hallId) => stampHall(collection, hallId, mongoose.connection.name);
async function fresh() {
  await Promise.all([User.deleteMany({}), Hall.deleteMany({}), ...HALL_COLLECTIONS.map((c) => raw(c).deleteMany({}))]);
}

test("the first hall gets every record from before halls, once", async (t) => {
  if (!app.available(t)) return;
  await fresh();
  await raw("bookings").insertMany([{ bookingNumber: 1 }, { bookingNumber: 2 }]);
  await raw("settings").insertOne({ key: "business", hallPrice: 5000 });
  await raw("food_items").insertOne({ description: "בשר" });
  const ROOT = "c".repeat(24), OLD = "d".repeat(24);
  await app.putUsers([{ _id: ROOT, systemAdmin: true }, { _id: OLD, firstName: "ותיק", active: true }]); // a user from before halls
  const dropped = [];
  const dropIndex = async (collection, name) => { dropped.push(`${collection}.${name}`); };

  const first = await migrateHalls({ halls: HallModelDef, users: UserModelDef, stamp, dropIndex });
  assert.equal(first.created, true);
  const halls = await Hall.find({}).lean();
  assert.deepEqual(halls.map((h) => [h.name, h.active, h.legacyLogo]), [["ROYAL MOMENT", true, true]]);
  const hallId = first.hallId;
  for (const name of HALL_COLLECTIONS) {
    for (const doc of await raw(name).find({}).toArray()) assert.equal(doc.hallId, hallId, `${name} stamped`);
  }
  assert.equal(await raw("bookings").countDocuments({ hallId }), 2);
  assert.equal((await raw("settings").findOne({ key: "business" })).hallPrice, 5000);
  const old = await User.findById(OLD).lean();
  assert.deepEqual([old.firstname, old.active, old.hallId, old.role], ["ותיק", true, hallId, "employee"]);
  assert.equal("hallId" in (await User.findById(ROOT).lean()), false, "root belongs to no hall");
  assert.deepEqual(dropped.sort(), OLD_INDEXES.map(([c, n]) => `${c}.${n}`).sort());

  const again = await migrateHalls({ halls: HallModelDef, users: UserModelDef, stamp, dropIndex });
  assert.deepEqual([again.created, again.hallId, await Hall.countDocuments({})], [false, hallId, 1]);
});

test("a database with halls already only stamps what has no hall yet, in the first hall", async (t) => {
  if (!app.available(t)) return;
  await fresh();
  await app.putHalls([{ _id: "a".repeat(24), name: "ראשון", createdAt: "2026-01-01" }, { _id: "b".repeat(24), name: "שני", createdAt: "2026-02-01" }]);
  await raw("payments").insertMany([{ bookingId: "x1", paymentNumber: 1, amount: 1 }, { bookingId: "x2", paymentNumber: 1, amount: 2, hallId: "b".repeat(24) }]);
  const result = await migrateHalls({ halls: HallModelDef, users: UserModelDef, stamp, dropIndex: async () => {} });
  assert.deepEqual([result.created, result.hallId], [false, "a".repeat(24)]);
  assert.deepEqual((await raw("payments").find({}).sort({ amount: 1 }).toArray()).map((p) => p.hallId), ["a".repeat(24), "b".repeat(24)]);
});

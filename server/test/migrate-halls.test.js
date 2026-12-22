// The move to halls: at startup, the data from before halls becomes the first
// hall's, "ROYAL MOMENT"; running it again changes nothing.
const test = require("node:test");
const assert = require("node:assert/strict");
const { migrateHalls, HALL_COLLECTIONS, OLD_INDEXES } = require("../services/migrateHalls");
const { memoryHalls } = require("./helpers/memoryHalls");
const { memoryUsers } = require("./helpers/memoryUsers");

// Records by collection, and the stamp the move uses (stampHall in memory).
function records() {
  const collections = new Map();
  return {
    collections,
    async create({ collection, data }) { collections.set(collection, [...(collections.get(collection) || []), { ...data }]); },
    async stamp(collection, hallId) {
      const rows = (collections.get(collection) || []).filter((doc) => !("hallId" in doc));
      for (const doc of rows) doc.hallId = hallId;
      return rows.length;
    },
  };
}

test("the first hall gets every record from before halls, once", async () => {
  const db = records();
  await db.create({ collection: "bookings", data: { bookingNumber: 1 } });
  await db.create({ collection: "bookings", data: { bookingNumber: 2 } });
  await db.create({ collection: "settings", data: { key: "business", hallPrice: 5000 } });
  await db.create({ collection: "food_items", data: { description: "בשר" } });
  const halls = memoryHalls();
  const users = memoryUsers([{ _id: "r", systemAdmin: true }]);
  users.docs.push({ _id: "old", firstName: "ותיק", active: true }); // a user from before halls
  const dropped = [];
  const dropIndex = async (collection, name) => { dropped.push(`${collection}.${name}`); };

  const first = await migrateHalls({ halls, users, stamp: db.stamp, dropIndex });
  assert.equal(first.created, true);
  assert.deepEqual(halls.docs.map((h) => [h.name, h.active, h.legacyLogo]), [["ROYAL MOMENT", true, true]]);
  const hallId = first.hallId;
  for (const name of HALL_COLLECTIONS) {
    for (const doc of db.collections.get(name) || []) assert.equal(doc.hallId, hallId, `${name} stamped`);
  }
  assert.equal(db.collections.get("bookings").filter((d) => d.hallId === hallId).length, 2);
  assert.equal(db.collections.get("settings").find((d) => d.key === "business").hallPrice, 5000);
  assert.deepEqual(users.docs.find((u) => u._id === "old"), { _id: "old", firstName: "ותיק", active: true, hallId, role: "employee" });
  assert.equal("hallId" in users.docs.find((u) => u._id === "r"), false, "root belongs to no hall");
  assert.deepEqual(dropped.sort(), OLD_INDEXES.map(([c, n]) => `${c}.${n}`).sort());

  const again = await migrateHalls({ halls, users, stamp: db.stamp, dropIndex });
  assert.deepEqual([again.created, again.hallId, halls.docs.length], [false, hallId, 1]);
});

test("a database with halls already only stamps what has no hall yet, in the first hall", async () => {
  const db = records();
  const halls = memoryHalls([{ _id: "a".repeat(24), name: "ראשון", createdAt: "2026-01-01" }, { _id: "b".repeat(24), name: "שני", createdAt: "2026-02-01" }]);
  await db.create({ collection: "payments", data: { amount: 1 } });
  await db.create({ collection: "payments", data: { amount: 2, hallId: "b".repeat(24) } });
  const result = await migrateHalls({ halls, users: memoryUsers(), stamp: db.stamp, dropIndex: async () => {} });
  assert.deepEqual([result.created, result.hallId], [false, "a".repeat(24)]);
  assert.deepEqual(db.collections.get("payments").map((p) => p.hallId), ["a".repeat(24), "b".repeat(24)]);
});

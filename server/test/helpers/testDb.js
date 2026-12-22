// Model tests run against a real MongoDB: TEST_MONGO_URI, or the local one
// (mongodb://127.0.0.1:27017). Each test file gets its own throwaway database
// (royalmoment_test_<random>), dropped when the file ends. Without a reachable
// MongoDB the file's tests are skipped, and the reason is printed.
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const URI = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27017";

// useTestDb(test) → call in a test file before its tests. Returns
// { available(t) }: inside a test, `if (!db.available(t)) return;` skips it
// when there is no database.
function useTestDb(test) {
  let ready = false;
  let reason = "";
  test.before(async () => {
    const name = "royalmoment_test_" + crypto.randomBytes(5).toString("hex");
    try {
      await mongoose.connect(URI, { dbName: name, serverSelectionTimeoutMS: 3000 });
      await Promise.all(Object.values(mongoose.models).map((m) => m.init().catch(() => {})));
      ready = true;
    } catch (err) {
      reason = `no MongoDB at ${URI} (${err.message})`;
      console.log("# model tests skipped: " + reason);
    }
  });
  test.after(async () => {
    if (!ready) return;
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  return {
    available(t) { if (!ready) t.skip(reason); return ready; },
    ready: () => ready,
    // Empties every collection, for a test that needs a clean start.
    async clear() { await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({}))); },
    raw: (collection) => mongoose.connection.db.collection(collection),
  };
}

module.exports = { useTestDb };

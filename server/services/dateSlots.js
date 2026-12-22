const { randomUUID } = require("node:crypto");
const { DateSlotModel, ensureSlotIndexes } = require("../Entities/System/system.model");

// An expired lease can be taken over immediately, even before Mongo's TTL sweep.
// Booking keys also serialize payment updates, cancellations and deletion.
function createSlots(db = DateSlotModel, timeout = 3000) {
  return {
    async hold(keys) {
      const holder = randomUUID();
      const dates = [...new Set(keys)].sort();
      const until = Date.now() + timeout;
      const release = () => db.delete({ filter: { holder, date: { $in: dates } } });
      try {
        for (const date of dates) {
          for (;;) {
            try {
              await db.acquireOne({ filter: { date, expiresAt: { $lte: new Date() } },
                newData: { date, holder, expiresAt: new Date(Date.now() + 30000) } });
              break;
            } catch (err) {
              if (err.code !== 11000) throw err;
              if (Date.now() >= until) throw Object.assign(new Error("התאריך בעדכון, נסו שוב"), { code: "BUSY" });
              await new Promise((resolve) => setTimeout(resolve, 35));
            }
          }
        }
        return release;
      } catch (err) {
        await release();
        throw err;
      }
    },
  };
}

module.exports = { createSlots, ensureSlotIndexes };

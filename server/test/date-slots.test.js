const assert = require("node:assert/strict");
const test = require("node:test");
const { createSlots } = require("../services/dateSlots");

test("date leases clean up partial acquisition and never release a successor's lease", async () => {
  const held = new Map();
  const db = {
    async acquireOne({ filter, newData }) {
      const other = held.get(filter.date);
      if (other && other.expiresAt > filter.expiresAt.$lte) throw Object.assign(new Error(), { code: 11000 });
      held.set(filter.date, newData);
    },
    async delete({ filter }) {
      for (const date of filter.date.$in) if (held.get(date)?.holder === filter.holder) held.delete(date);
    },
  };
  const slots = createSlots(db, 0);
  const release = await slots.hold(["2030-01-02"]);
  await assert.rejects(slots.hold(["2030-01-02", "2030-01-01"]), { code: "BUSY" });
  assert.deepEqual([...held.keys()], ["2030-01-02"]);
  held.get("2030-01-02").expiresAt = new Date(0);
  const next = await slots.hold(["2030-01-02"]);
  await release();
  assert.equal(held.size, 1);
  await next();
  assert.equal(held.size, 0);
});

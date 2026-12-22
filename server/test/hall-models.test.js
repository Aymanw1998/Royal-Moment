// Each model, through forHall(hallId), reads and writes one hall only. The
// models are run over an in-memory stand-in for Entities/api.js that applies
// filters the way MongoDB does for the operators the models use.
const test = require("node:test");
const assert = require("node:assert/strict");
const { scopedApi } = require("../Entities/hallScope");
const { memoryApi } = require("./helpers/memoryApi");
const { createTrashModel } = require("../Entities/Trash/Trash.model");

const A = "a".repeat(24), B = "b".repeat(24);

test("scopedApi refuses to run without a hall", () => {
  assert.throws(() => scopedApi(memoryApi(), ""), /hall/);
});

test("the recycle bin: an entry belongs to its hall", async () => {
  const db = memoryApi();
  const trash = createTrashModel(db);
  await trash.forHall(A).create({ kind: "booking", refId: "1" });
  assert.equal((await trash.forHall(B).get({})).result.length, 0);
  const [entry] = (await trash.forHall(A).get({})).result;
  assert.equal(entry.hallId, A);
  assert.equal((await trash.forHall(B).delete({ _id: entry._id })).result.deletedCount, 0);
  assert.equal((await trash.get({})).result.length, 1, "the daily purge reads every hall");
});

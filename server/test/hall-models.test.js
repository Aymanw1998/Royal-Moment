// Each model, through forHall(hallId), reads and writes one hall only. The
// models are run over an in-memory stand-in for Entities/api.js that applies
// filters the way MongoDB does for the operators the models use.
const test = require("node:test");
const assert = require("node:assert/strict");
const { scopedApi } = require("../Entities/hallScope");
const { memoryApi } = require("./helpers/memoryApi");

const A = "a".repeat(24), B = "b".repeat(24);

test("scopedApi refuses to run without a hall", () => {
  assert.throws(() => scopedApi(memoryApi(), ""), /hall/);
});


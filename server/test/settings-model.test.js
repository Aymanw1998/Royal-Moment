// The settings model (Entities/Settings/settings.model.js) on a real MongoDB:
// one document per hall.
const test = require("node:test");
const assert = require("node:assert/strict");
const { useTestDb } = require("./helpers/testDb");
const { SettingsModelDef } = require("../Entities/Settings/settings.model");

const db = useTestDb(test);
const A = "a".repeat(24), B = "b".repeat(24);
const VALUE = { vat: { rate: 18, included: true }, hallPrice: 5000, paymentMethods: ["cash"], eventTypes: [{ id: "wedding", name: "חתונה" }], reminders: { daysBefore: [7, 1] } };

test("each hall has its own settings: none until the first save, then the saved one; a second save changes the same document", async (t) => {
  if (!db.available(t)) return;
  const a = SettingsModelDef.forHall(A), b = SettingsModelDef.forHall(B);
  assert.equal(await a.get(), null);
  const saved = await a.save({ ...VALUE, updatedAt: new Date(), updatedBy: "u1", injected: "x" });
  assert.equal(saved.hallPrice, 5000);
  assert.equal(saved.key, "business");
  assert.equal(saved.hallId, A);
  assert.equal("injected" in saved, false);
  assert.equal(await b.get(), null, "another hall sees nothing");
  await b.save({ ...VALUE, hallPrice: 200 });
  await a.save({ ...VALUE, hallPrice: 100 });
  assert.equal((await a.get()).hallPrice, 100);
  assert.equal((await b.get()).hallPrice, 200);
  assert.equal(await db.raw("settings").countDocuments({}), 2);
  assert.deepEqual((await a.get()).eventTypes, [{ id: "wedding", name: "חתונה" }]);
});

test("the settings are always a hall's", () => {
  assert.throws(() => SettingsModelDef.forHall(""), /hall/);
  assert.throws(() => SettingsModelDef.get(), /hall/);
});

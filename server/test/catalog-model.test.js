// The catalog models (Entities/Catalog/catalog.model.js) on a real MongoDB:
// the food menu (food_items) and the table types (tables), per hall.
const test = require("node:test");
const assert = require("node:assert/strict");
const { useTestDb } = require("./helpers/testDb");
const { FoodItemModel, TableModel, descriptionKey } = require("../Entities/Catalog/catalog.model");

const db = useTestDb(test);
const A = "a".repeat(24), B = "b".repeat(24);

test.before(async () => {
  await FoodItemModel.ensureIndexes().catch(() => {});
  await TableModel.ensureIndexes().catch(() => {});
});

test("create stores the description key (case and spaces folded), the times and the hall; unknown fields dropped", async (t) => {
  if (!db.available(t)) return;
  const now = new Date("2026-12-21T10:00:00Z");
  const made = await FoodItemModel.forHall(A).create({ description: "Salad  Bar", unitPrice: 100, updatedBy: "u1", updatedByName: "דנה", junk: 1 }, now);
  assert.equal(typeof made._id, "string");
  assert.equal(made.descriptionKey, "salad bar");
  assert.equal(made.hallId, A);
  assert.equal(made.createdAt.getTime(), now.getTime());
  assert.equal("junk" in made, false);
  assert.equal(descriptionKey("  Round   TABLE "), "round table");
  await assert.rejects(FoodItemModel.forHall(A).create({ unitPrice: 1 }), /description/);
  await assert.rejects(FoodItemModel.forHall(A).create({ description: "x", unitPrice: -1 }), /unitPrice/);
});

test("the same description once per hall; each hall lists, finds and removes only its own", async (t) => {
  if (!db.available(t)) return;
  await db.clear();
  const a = TableModel.forHall(A), b = TableModel.forHall(B);
  const inA = await a.create({ description: "עגול", unitPrice: 1 });
  await b.create({ description: "עגול", unitPrice: 2 });
  await assert.rejects(a.create({ description: " עגול ", unitPrice: 3 }), (e) => e.code === 11000);
  assert.deepEqual((await b.list()).map((i) => i.unitPrice), [2]);
  assert.equal(await b.findById(inA._id), null);
  assert.equal(await a.findById("nope"), null);
  assert.equal(await b.remove(inA._id), false);
  assert.equal(await a.remove(inA._id), true);
  assert.throws(() => TableModel.forHall(""), /hall/);
});

test("replace writes only on the version that was read, and refreshes the key", async (t) => {
  if (!db.available(t)) return;
  const a = FoodItemModel.forHall(A);
  const item = await a.create({ description: "פסטה", unitPrice: 1 });
  const saved = await a.replace(item._id, item, { description: "Pasta  Big", unitPrice: 5, updatedAt: new Date(item.updatedAt.getTime() + 1) });
  assert.equal(saved.descriptionKey, "pasta big");
  assert.equal(await a.replace(item._id, item, { description: "again", unitPrice: 6 }), null, "the version read is gone");
  assert.equal(await FoodItemModel.forHall(B).replace(item._id, saved, { description: "x", unitPrice: 1 }), null);
});

test("restore puts a recycle-bin copy back under its own id, with a fresh key, in its hall", async (t) => {
  if (!db.available(t)) return;
  const a = FoodItemModel.forHall(A);
  const item = await a.create({ description: "מרק", unitPrice: 1 });
  await a.remove(item._id);
  await a.restore({ ...item, description: "מרק  חם" });
  const back = await a.findById(item._id);
  assert.equal(back.descriptionKey, "מרק חם");
  assert.equal(back.hallId, A);
  assert.equal(String((await db.raw("food_items").findOne({ descriptionKey: "מרק חם" }))._id), item._id);
});

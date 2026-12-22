// Each model, through forHall(hallId), reads and writes one hall only. The
// models are run over an in-memory stand-in for Entities/api.js that applies
// filters the way MongoDB does for the operators the models use.
const test = require("node:test");
const assert = require("node:assert/strict");
const { scopedApi } = require("../Entities/hallScope");
const { memoryApi } = require("./helpers/memoryApi");
const { createBookingModel } = require("../Entities/Bookings/Booking.model");
const { createCatalogModel } = require("../Entities/Catalog/Catalog.model");
const { createPaymentModel } = require("../Entities/Payments/Payment.model");
const { createSettingsModel } = require("../Entities/Settings/Settings.model");
const { createTrashModel } = require("../Entities/Trash/Trash.model");

const A = "a".repeat(24), B = "b".repeat(24);

test("scopedApi refuses to run without a hall", () => {
  assert.throws(() => scopedApi(memoryApi(), ""), /hall/);
});

test("bookings: each hall sees only its own; ids, numbers, request ids and the overlap check stay inside the hall", async () => {
  const db = memoryApi();
  const model = createBookingModel(db);
  const a = model.forHall(A), b = model.forHall(B);
  const event = { date: "2027-01-10", startTime: "19:00", endTime: "23:00" };
  const inA = await a.create({ bookingNumber: 111111, requestId: "r-1", status: "approved", event });
  assert.equal(inA.hallId, A);
  assert.equal((await a.list()).length, 1);
  assert.equal((await b.list()).length, 0);
  assert.equal(await b.findById(String(inA._id)), null);
  assert.equal(await b.findByNumber(111111), null);
  assert.equal(await b.findByRequestId("r-1"), null);
  assert.deepEqual(await b.takingTime(["2027-01-10"]), []);
  assert.equal((await a.takingTime(["2027-01-10"])).length, 1);
  assert.equal(await b.remove(String(inA._id), inA), false);
  assert.equal((await model.listAll()).length, 1, "the timers read every hall");
});

test("catalog: the same description may exist once in each hall", async () => {
  const db = memoryApi({ unique: { food_items: [["hallId", "descriptionKey"]] } });
  const model = createCatalogModel("food_items", db);
  await model.forHall(A).create({ description: "בשר", unitPrice: 1 });
  await model.forHall(B).create({ description: "בשר", unitPrice: 2 });
  await assert.rejects(model.forHall(A).create({ description: " בשר ", unitPrice: 3 }), (e) => e.code === 11000);
  assert.deepEqual((await model.forHall(B).list()).map((i) => i.unitPrice), [2]);
});

test("payments and settings are per hall", async () => {
  const db = memoryApi();
  const payments = createPaymentModel(db);
  await payments.forHall(A).create({ bookingId: "x", amount: 5 });
  assert.equal((await payments.forHall(B).listFor("x")).length, 0);
  assert.equal((await payments.forHall(A).listFor("x")).length, 1);
  const settings = createSettingsModel(db);
  await settings.forHall(A).save({ hallPrice: 100 });
  await settings.forHall(B).save({ hallPrice: 200 });
  assert.equal((await settings.forHall(A).get()).hallPrice, 100);
  assert.equal((await settings.forHall(B).get()).hallPrice, 200);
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

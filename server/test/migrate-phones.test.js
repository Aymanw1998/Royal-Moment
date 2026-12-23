// The stored phones become +972...: once, at startup, on a real test database.
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { useApp } = require("./helpers/app");
const { migratePhones } = require("../services/migratePhones");

const app = useApp(test);
const raw = (name) => mongoose.connection.collection(name);

test("users, bookings and halls: local numbers become +972, once; the rest stays as it was", async (t) => {
  if (!app.available(t)) return;
  await Promise.all(["users", "bookings", "halls"].map((c) => raw(c).deleteMany({})));
  await raw("users").insertMany([{ n: 1, phone: "0512345678" }, { n: 2, phone: "" }, { n: 3 }, { n: 4, phone: "+972521111111" }]);
  await raw("bookings").insertMany([
    { n: 1, bookingNumber: 1, customer: { fullName: "דנה", phone: "0512345678", phone2: "048123456" }, updatedAt: "x" },
    { n: 2, bookingNumber: 2, customer: { fullName: "רון", phone: "0612345678", phone2: "" } }, { n: 3, bookingNumber: 3 }]);
  await raw("halls").insertOne({ n: 1, phone: "041234567" });
  const at = (name) => raw(name).find({}, { projection: { _id: 0 } }).sort({ n: 1 }).toArray();

  assert.deepEqual(await migratePhones(mongoose.connection.name), { changed: 4, left: 1 });
  assert.deepEqual((await at("users")).map((u) => u.phone), ["+972512345678", "", undefined, "+972521111111"]);
  const bookings = await at("bookings");
  assert.deepEqual(bookings[0], { n: 1, bookingNumber: 1, customer: { fullName: "דנה", phone: "+972512345678", phone2: "+97248123456" }, updatedAt: "x" });
  assert.equal(bookings[1].customer.phone, "0612345678", "a number that is not valid is not touched");
  assert.equal((await at("halls"))[0].phone, "+97241234567");
  assert.deepEqual(await migratePhones(mongoose.connection.name), { changed: 0, left: 1 });
});

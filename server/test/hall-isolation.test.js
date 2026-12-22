// Two halls, one server: a hall user sees and touches only their own hall,
// even with the other hall's ids; root works in the hall it names, and in
// none without one (409). The real server on a real MongoDB (helpers/app),
// each test file in its own throwaway database.
const test = require("node:test");
const assert = require("node:assert/strict");
const { useApp } = require("./helpers/app");

const app = useApp(test);
const NOW = new Date("2026-12-01T10:00:00Z");

// Halls A and B, a manager of each (Or and Ben) and root (in hall A, or in
// none); the phone notifications are kept in alerted.
async function startApp() {
  await app.clear();
  const hallA = await app.hall({ name: "אולם א" });
  const hallB = await app.hall({ name: "אולם ב" });
  const people = {
    a: { as: await app.user({ hallId: hallA._id, role: "manager", firstName: "אור", lastName: "א" }) },
    b: { as: await app.user({ hallId: hallB._id, role: "manager", firstName: "בן", lastName: "ב" }) },
  };
  const root = await app.user();
  people.rootA = { as: root, hall: hallA._id };
  people.root = { as: root };
  app.swap(require("../utils/clock"), "now", () => NOW);
  const alerted = [];
  const alerts = {
    bookingCreated: async (hallId, b, actorId) => { alerted.push(["event", hallId, b.customer.fullName, actorId]); },
    paymentAdded: async (hallId, b, p, actorId) => { alerted.push(["payment", hallId, b.customer.fullName, p.amount, actorId]); },
  };
  app.swap(require("../services/hallAlerts"), "hallAlerts", () => alerts);
  const call = async (who, method, path, body) => {
    const res = await app.call(method, "/api" + path, { ...people[who], body, headers: { "x-client-id": "t" } });
    return { status: res.status, body: res.body };
  };
  const server = { close() {} };
  return { server, call, alerted, A: hallA._id, B: hallB._id, ids: { a: people.a.as._id, b: people.b.as._id } };
}

const booking = (name) => ({ requestId: "req-" + name, customer: { fullName: name, phone: "050-1234567" },
  event: { typeId: "wedding", date: "2027-01-10", startTime: "19:00", endTime: "23:00", guests: 100 },
  foodItems: [], tables: [], extras: [], pricing: { discountType: "none", discountValue: 0 } });
const payment = { paymentDate: "2026-12-01", amount: 1000, method: "cash", type: "deposit" };

test("a hall user sees only their hall, and the other hall's ids answer 404", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp();
  t.after(() => server.close());
  // The same date and time in both halls: each hall checks overlaps in itself only.
  const a = (await call("a", "POST", "/bookings", booking("אלון"))).body.booking;
  const b = (await call("b", "POST", "/bookings", booking("ברק"))).body.booking;
  assert.ok(a && b, "both halls book the same evening");
  assert.equal((await call("a", "POST", `/bookings/${a.id}/payments`, payment)).status, 201);
  const food = (await call("a", "POST", "/food-items", { description: "בשר", unitPrice: 5000 })).body.item;
  assert.equal((await call("b", "POST", "/food-items", { description: "בשר", unitPrice: 6000 })).status, 201, "the same dish in another hall");
  await call("a", "PUT", "/settings", { hallPrice: 123400 });

  const names = (await call("b", "GET", "/bookings?tab=upcoming")).body.items.map((x) => x.customer.fullName);
  assert.deepEqual(names, ["ברק"]);
  assert.equal((await call("b", "GET", "/bookings?tab=upcoming")).body.counts.upcoming, 1);
  assert.deepEqual((await call("b", "GET", "/bookings/alerts")).body.upcoming.map((x) => x.customerName), ["ברק"]);
  assert.deepEqual((await call("b", "GET", "/food-items")).body.items.map((i) => i.unitPrice), [6000]);
  assert.equal((await call("b", "GET", "/settings")).body.settings.hallPrice, 0);
  assert.equal((await call("a", "GET", "/settings")).body.settings.hallPrice, 123400);
  const dashB = (await call("b", "GET", "/dashboard?month=2027-01")).body.dashboard;
  assert.equal(JSON.stringify(dashB).includes("אלון"), false);

  for (const [method, path, body] of [
    ["GET", `/bookings/${a.id}`], ["GET", `/bookings/${a.bookingNumber}`], ["PUT", `/bookings/${a.id}`, { ...booking("x"), baseVersion: a.updatedAt }],
    ["PUT", `/bookings/${a.id}/status`, { status: "draft" }], ["POST", `/bookings/${a.id}/cancel`, {}], ["GET", `/bookings/${a.id}/payments`],
    ["POST", `/bookings/${a.id}/payments`, payment], ["DELETE", `/bookings/${a.id}`], ["GET", `/bookings/${a.id}/document`],
    ["GET", `/food-items/${food.id}`], ["PUT", `/food-items/${food.id}`, { description: "דג", unitPrice: 1, baseVersion: food.updatedAt }], ["DELETE", `/food-items/${food.id}`],
  ]) {
    assert.equal((await call("b", method, path, body)).status, 404, `${method} ${path} from the other hall`);
  }
  assert.equal((await call("a", "GET", `/bookings/${a.id}`)).body.booking.customer.fullName, "אלון", "untouched");
});

test("the same request id in two halls makes two bookings", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp();
  t.after(() => server.close());
  const a = await call("a", "POST", "/bookings", { ...booking("אלון"), requestId: "same" });
  const b = await call("b", "POST", "/bookings", { ...booking("ברק"), requestId: "same" });
  assert.equal(b.status, 201);
  assert.notEqual(b.body.booking.id, a.body.booking.id);
  assert.equal(b.body.booking.customer.fullName, "ברק");
});

test("the recycle bin: each hall sees its own, and an entry goes back to its own hall", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp();
  t.after(() => server.close());
  const food = (await call("a", "POST", "/food-items", { description: "אורז", unitPrice: 100 })).body.item;
  assert.equal((await call("a", "DELETE", `/food-items/${food.id}`)).status, 200);
  assert.deepEqual((await call("b", "GET", "/trash")).body.items, []);
  const [entry] = (await call("a", "GET", "/trash")).body.items;
  assert.equal((await call("b", "POST", `/trash/${entry.id}/restore`)).status, 404);
  assert.equal((await call("b", "DELETE", `/trash/${entry.id}`)).status, 404);
  assert.equal((await call("rootA", "POST", `/trash/${entry.id}/restore`)).status, 200);
  assert.deepEqual((await call("a", "GET", "/food-items")).body.items.map((i) => i.description), ["אורז"]);
  assert.deepEqual((await call("b", "GET", "/food-items")).body.items, []);
});

test("root works in the hall it named, and in none without one", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp();
  t.after(() => server.close());
  await call("a", "POST", "/bookings", booking("אלון"));
  assert.deepEqual((await call("rootA", "GET", "/bookings?tab=upcoming")).body.items.map((x) => x.customer.fullName), ["אלון"]);
  for (const path of ["/bookings", "/bookings/alerts", "/food-items", "/settings", "/dashboard", "/trash"]) {
    const r = await call("root", "GET", path);
    assert.deepEqual([r.status, r.body.code], [409, "NO_HALL"], path);
  }
});

test("phone notifications: a new approved event, a draft approved, a new payment - each in its own hall, with who saved it", async (t) => {
  if (!app.available(t)) return;
  const { server, call, alerted, A, B, ids } = await startApp();
  t.after(() => server.close());
  const a = (await call("a", "POST", "/bookings", booking("אלון"))).body.booking;
  const draft = (await call("b", "POST", "/bookings", { ...booking("ברק"), draft: true })).body.booking;
  assert.deepEqual(alerted, [["event", A, "אלון", ids.a]], "a draft is not an event yet");
  assert.equal((await call("b", "PUT", `/bookings/${draft.id}/status`, { status: "approved" })).status, 200);
  await call("a", "POST", `/bookings/${a.id}/payments`, payment);
  assert.deepEqual(alerted.slice(1), [["event", B, "ברק", ids.b], ["payment", A, "אלון", 1000, ids.a]]);
  await call("a", "PUT", `/bookings/${a.id}`, { notes: "x" });
  assert.equal(alerted.length, 3, "an edit sends nothing");
});

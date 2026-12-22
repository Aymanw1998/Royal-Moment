// Route tests run the real server (server.js createApp) on a real MongoDB
// (helpers/testDb: a throwaway database per test file), with real users and
// real access tokens. Nothing in the routes is replaced; what lies outside the
// server (the clock, phone notifications, e-mail, the PDF worker) is swapped
// for the length of one test with `swap`.
//
//   const app = useApp(test);
//   test("...", async (t) => {
//     if (!app.available(t)) return;
//     const hall = await app.hall();
//     const dana = await app.user({ hallId: hall._id, role: "manager" });
//     const res = await app.call("GET", "/api/me/preferences", { as: dana });
//   });
process.env.JWT_ACCESS_SECRET ||= "test-access-secret";
process.env.JWT_REFRESH_SECRET ||= "test-refresh-secret";

const http = require("node:http");
const { useTestDb } = require("./testDb");
// An id as the database keeps it; a new one when the row brings none.
const oid = (id) => (id == null ? new (require("mongoose").Types.ObjectId)() : new (require("mongoose").Types.ObjectId)(String(id)));

// Every index the server creates at startup, so unique fields behave as in production.
async function ensureAllIndexes() {
  await require("../../Entities/Users/user.model").ensureUserIndexes();
  await require("../../Entities/Bookings/booking.model").BookingModelDef.ensureIndexes();
  await require("../../Entities/Payments/payment.model").PaymentModelDef.ensureIndexes();
  const { FoodItemModel, TableModel } = require("../../Entities/Catalog/catalog.model");
  await FoodItemModel.ensureIndexes();
  await TableModel.ensureIndexes();
  await require("../../Entities/Lock/lock.model").ensureLockIndexes();
  const live = require("../../Entities/Live/live.model");
  await live.ensureLiveEventIndexes();
  await live.ensureLiveTicketIndexes();
  await require("../../Entities/Push/push.model").ensurePushSubscriptionIndexes();
  await require("../../Entities/System/system.model").ensureSystemIndexes();
}

let serial = 0;
// A valid Israeli ID number (check digit computed), different on every call.
function nextTz() {
  serial += 1;
  const body = String(10000000 + serial * 7919 % 89999999).slice(0, 8);
  let sum = 0;
  for (let i = 0; i < 8; i += 1) {
    let d = Number(body[i]) * (i % 2 ? 2 : 1);
    if (d > 9) d -= 9;
    sum += d;
  }
  return body + String((10 - (sum % 10)) % 10);
}
const nextPhone = () => `05${String(20000000 + serial * 104729 % 79999999).slice(0, 8)}`;

function useApp(test, { createApp } = {}) {
  const db = useTestDb(test);
  let server = null;
  let base = "";
  const undo = [];

  let indexed = false;
  // The server needs no database to start; the indexes wait for it (testDb
  // connects in its own before hook).
  test.before(async () => {
    const app = (createApp || require("../../server").createApp)();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  test.beforeEach(async () => {
    if (indexed || !db.ready()) return;
    indexed = true;
    await ensureAllIndexes();
  });
  test.afterEach(async () => {
    // A booking's leases are released just after its answer: wait for that
    // before the next test (and before the database closes after the last).
    if (db.ready()) {
      const slots = require("mongoose").connection.collection("date_slots");
      for (let i = 0; i < 100 && await slots.countDocuments({}); i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
    }
    while (undo.length) undo.pop()();
  });
  test.after(async () => {
    if (!server) return;
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  });

  const { signAccessToken } = require("../../utils/jwt");
  const tokenOf = (user) => signAccessToken({ id: String(user._id), cv: Number(user.credentialVersion || 0) });

  return {
    ...db,
    get base() { return base; },

    // A hall (active unless said otherwise).
    async hall(data = {}) {
      const { HallModelDef } = require("../../Entities/Halls/hall.model");
      serial += 1;
      return HallModelDef.create({ name: `אולם ${serial}`, active: true, ...data });
    },

    // A user, stored as the users route stores one, with a token: { ...user, token }.
    // Without hallId it is root (systemAdmin) unless systemAdmin: false is given.
    async user(data = {}) {
      const { UserModelDef } = require("../../Entities/Users/user.model");
      const root = data.systemAdmin ?? !data.hallId;
      const user = await UserModelDef.create({
        tz: nextTz(), phone: nextPhone(), firstName: "בודק", lastName: String(serial), email: "",
        password: "$2b$04$abcdefghijklmnopqrstuuJ8Vb0n7f1hY2a0c6b7m9Zx3Yq1u2W4e", active: true,
        credentialVersion: 0, ...(root ? { systemAdmin: true } : { role: "employee" }), ...data,
      });
      return { ...user, token: tokenOf(user) };
    },
    tokenOf,

    // Rows stored as they are, with the ids they carry (24 hex characters):
    // putUsers takes firstName / lastName as the routes see them.
    async putUsers(rows) {
      const { User } = require("../../Entities/Users/user.model");
      for (const { firstName, lastName, _id, ...row } of rows) {
        await User.collection.insertOne({ ...row, _id: oid(_id), firstname: firstName ?? "", lastname: lastName ?? "" });
      }
    },
    async putHalls(rows) {
      const { Hall } = require("../../Entities/Halls/hall.model");
      for (const { _id, ...row } of rows) await Hall.collection.insertOne({ active: true, createdAt: new Date(), ...row, _id: oid(_id) });
    },
    // A stored user with a token for them (the token carries their current credentials version).
    async as(id) {
      const { UserModelDef } = require("../../Entities/Users/user.model");
      const user = await UserModelDef.findById(String(id));
      return user ? { ...user, token: tokenOf(user) } : { _id: String(id), token: signAccessToken({ id: String(id), cv: 0 }) };
    },

    // fetch on the test server -> { status, body, headers, text }.
    // as: a user from user() (or a token string); hall: root's X-Hall-Id.
    async call(method, path, { as, body, hall, headers = {}, raw } = {}) {
      const sent = { ...headers };
      const token = typeof as === "string" ? as : as?.token;
      if (token) sent.authorization = `Bearer ${token}`;
      if (hall) sent["x-hall-id"] = String(hall._id || hall);
      if (body !== undefined && !raw) sent["content-type"] = "application/json";
      const res = await fetch(base + path, { method, headers: sent, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
      const type = res.headers.get("content-type") || "";
      if (type.includes("json")) return { status: res.status, headers: res.headers, body: await res.json() };
      const buffer = Buffer.from(await res.arrayBuffer());
      return { status: res.status, headers: res.headers, body: null, buffer, text: buffer.toString("utf8") };
    },

    // Replaces object[key] until the test ends (the clock, push, mail ...).
    swap(object, key, value) {
      const had = Object.prototype.hasOwnProperty.call(object, key);
      const old = object[key];
      object[key] = value;
      undo.push(() => { if (had) object[key] = old; else delete object[key]; });
      return value;
    },
  };
}

module.exports = { useApp, ensureAllIndexes };

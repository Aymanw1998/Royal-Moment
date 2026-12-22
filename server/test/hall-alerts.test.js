// Phone notifications of each hall: a reminder before an event (with what is
// still owed), a new event and a new payment, to the hall's own users only.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHallAlerts } = require("../services/hallAlerts");
const { useApp } = require("./helpers/app");
const { User, UserModelDef } = require("../Entities/Users/user.model");
const { Hall, HallModelDef } = require("../Entities/Halls/hall.model");
const { Booking, BookingModelDef } = require("../Entities/Bookings/booking.model");
const { Payment, PaymentModelDef } = require("../Entities/Payments/payment.model");
const { Settings, SettingsModelDef } = require("../Entities/Settings/settings.model");
const { ReminderLogModel } = require("../Entities/System/system.model");
const { normalizeSettings } = require("../services/businessSettings");
const mongoose = require("mongoose");

const app = useApp(test);

const A = "a".repeat(24), B = "b".repeat(24);
// The people and bookings by short name, and their ids in the database.
const ID = { root: "1".repeat(24), ma: "2".repeat(24), ea: "3".repeat(24), xa: "4".repeat(24), mb: "5".repeat(24),
  k1: "6".repeat(24), k2: "7".repeat(24), d: "8".repeat(24), c: "9".repeat(24) };
const NAME = Object.fromEntries(Object.entries(ID).map(([k, v]) => [v, k]));
const USERS = [
  { _id: ID.root, systemAdmin: true, active: true },
  { _id: ID.ma, hallId: A, role: "manager", active: true },
  { _id: ID.ea, hallId: A, role: "employee", active: true },
  { _id: ID.xa, hallId: A, role: "employee", active: false },
  { _id: ID.mb, hallId: B, role: "manager", active: true },
];
const booking = (extra = {}) => ({ _id: "k1", bookingNumber: 482910, status: "approved", customer: { fullName: "כהן" },
  event: { date: "2027-01-15", typeName: "חתונה", startTime: "19:00", endTime: "23:00" },
  pricing: { hallPrice: 1000000, vatRate: 0, vatIncluded: true }, ...extra });

// The halls, their users, bookings, payments and reminder days stored; the
// pushes sent are kept in sent (by short name). 09:00 in Israel, 7 days before the event.
async function setup({ rows = { [A]: [booking()], [B]: [booking({ _id: "k2", bookingNumber: 111111 })] }, pays = {}, reminderDays = { [A]: [7, 1], [B]: [7] }, inactive = [] } = {}) {
  await Promise.all([User, Hall, Booking, Payment, Settings].map((M) => M.deleteMany({})));
  await mongoose.connection.collection("reminder_log").deleteMany({});
  await app.putHalls([{ _id: A, name: "א", active: !inactive.includes(A) }, { _id: B, name: "ב", active: !inactive.includes(B) }]);
  await app.putUsers(USERS);
  for (const [hallId, list] of Object.entries(rows)) {
    for (const { _id, ...row } of list) await Booking.collection.insertOne({ ...row, _id: new mongoose.Types.ObjectId(ID[_id]), hallId, updatedAt: new Date(1) });
  }
  for (const [hallId, list] of Object.entries(pays)) {
    let n = 0;
    for (const pay of list) await Payment.collection.insertOne({ paymentNumber: ++n, paymentDate: "2027-01-01", method: "cash", ...pay, bookingId: ID[pay.bookingId], hallId });
  }
  for (const [hallId, daysBefore] of Object.entries(reminderDays)) await SettingsModelDef.forHall(hallId).save({ reminders: { daysBefore } });
  const sent = [];
  const push = { sendToUsers: async (ids, payload) => { sent.push({ ids: ids.map((id) => NAME[id] || id).sort(), ...payload }); return { sent: ids.length, removed: 0 }; } };
  const alerts = createHallAlerts({
    push, users: UserModelDef, halls: HallModelDef, bookings: BookingModelDef, payments: PaymentModelDef,
    settings: async (hallId) => normalizeSettings(await SettingsModelDef.forHall(hallId).get()).value,
    reminders: ReminderLogModel,
    now: () => new Date("2027-01-08T07:00:00Z"),
  });
  return { alerts, sent };
}

test("reminder: the hall's users get «בעוד 7 ימים» with what is still owed; once only", async (t) => {
  if (!app.available(t)) return;
  const { alerts, sent } = await setup({ pays: { [A]: [{ bookingId: "k1", type: "deposit", amount: 500000 }] } });
  await alerts.runReminders();
  const forA = sent.find((s) => s.ids.includes("ma"));
  assert.deepEqual(forA, { ids: ["ea", "ma"], title: "בעוד 7 ימים", body: "חתונה · כהן · 15.01.2027 · יתרה לתשלום 5,000 ₪", url: "/bookings/482910" });
  assert.deepEqual(sent.find((s) => s.ids.includes("mb")).ids, ["mb"], "the other hall's event to its own users");
  assert.equal(sent.length, 2);
  await alerts.runReminders();
  assert.equal(sent.length, 2, "a second run the same day sends nothing again");
});

test("reminder: «מחר» the day before; paid in full says nothing about money; drafts, cancelled and inactive halls get none", async (t) => {
  if (!app.available(t)) return;
  const rows = { [A]: [booking({ event: { ...booking().event, date: "2027-01-09" } }), booking({ _id: "d", bookingNumber: 482911, status: "draft", event: { ...booking().event, date: "2027-01-09" } }),
    booking({ _id: "c", bookingNumber: 482912, status: "cancelled", event: { ...booking().event, date: "2027-01-09" } })], [B]: [booking({ _id: "k2", bookingNumber: 111111, event: { ...booking().event, date: "2027-01-15" } })] };
  const { alerts, sent } = await setup({ rows, pays: { [A]: [{ bookingId: "k1", type: "final", amount: 1000000 }] }, inactive: [B] });
  await alerts.runReminders();
  assert.deepEqual(sent, [{ ids: ["ea", "ma"], title: "מחר", body: "חתונה · כהן · 09.01.2027", url: "/bookings/482910" }]);
});

test("a new event and a new payment: to the hall's other users, not to whoever saved it; a refund sends nothing", async (t) => {
  if (!app.available(t)) return;
  const { alerts, sent } = await setup();
  await alerts.bookingCreated(A, booking(), ID.ma);
  await alerts.paymentAdded(A, booking(), { type: "deposit", amount: 200000 }, ID.ea);
  await alerts.paymentAdded(A, booking(), { type: "refund", amount: 100 }, ID.ea);
  assert.deepEqual(sent, [
    { ids: ["ea"], title: "אירוע חדש", body: "חתונה · כהן · 15.01.2027", url: "/bookings/482910" },
    { ids: ["ma"], title: "נרשם תשלום", body: "2,000 ₪ · כהן", url: "/bookings/482910" },
  ]);
});

test("a failed send never breaks the save that caused it", async (t) => {
  if (!app.available(t)) return;
  await setup();
  const alerts = createHallAlerts({ push: { sendToUsers: async () => { throw new Error("down"); } }, users: UserModelDef, log: () => {} });
  await alerts.bookingCreated(A, booking(), ID.ma); // resolves
});

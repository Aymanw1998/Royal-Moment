// Phone notifications of each hall: a reminder before an event (with what is
// still owed), a new event and a new payment, to the hall's own users only.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHallAlerts } = require("../services/hallAlerts");

const A = "a".repeat(24), B = "b".repeat(24);
const USERS = [
  { _id: "root", systemAdmin: true, active: true },
  { _id: "ma", hallId: A, role: "manager", active: true },
  { _id: "ea", hallId: A, role: "employee", active: true },
  { _id: "xa", hallId: A, role: "employee", active: false },
  { _id: "mb", hallId: B, role: "manager", active: true },
];
const booking = (extra = {}) => ({ _id: "k1", bookingNumber: 482910, status: "approved", customer: { fullName: "כהן" },
  event: { date: "2027-01-15", typeName: "חתונה", startTime: "19:00", endTime: "23:00" },
  pricing: { hallPrice: 1000000, vatRate: 0, vatIncluded: true }, ...extra });

function setup({ rows = { [A]: [booking()], [B]: [booking({ _id: "k2", bookingNumber: 111111 })] }, pays = {}, reminderDays = { [A]: [7, 1], [B]: [7] }, hallsList } = {}) {
  const sent = [];
  const push = { sendToUsers: async (ids, payload) => { sent.push({ ids: [...ids].sort(), ...payload }); return { sent: ids.length, removed: 0 }; } };
  const alerts = createHallAlerts({
    push,
    users: { list: async () => USERS },
    halls: { list: async () => hallsList || [{ _id: A, active: true }, { _id: B, active: true }] },
    bookings: { forHall: (h) => ({ list: async () => rows[h] || [] }) },
    payments: { forHall: (h) => ({ listActive: async () => pays[h] || [] }) },
    settings: (h) => ({ reminders: { daysBefore: reminderDays[h] || [] } }),
    reminders: (() => { const sent = new Set(); return { claim: async (key) => !sent.has(key) && Boolean(sent.add(key)) }; })(),
    now: () => new Date("2027-01-08T07:00:00Z"), // 09:00 in Israel, 7 days before the event
  });
  return { alerts, sent };
}

test("reminder: the hall's users get «בעוד 7 ימים» with what is still owed; once only", async () => {
  const { alerts, sent } = setup({ pays: { [A]: [{ bookingId: "k1", type: "deposit", amount: 500000 }] } });
  await alerts.runReminders();
  const forA = sent.find((s) => s.ids.includes("ma"));
  assert.deepEqual(forA, { ids: ["ea", "ma"], title: "בעוד 7 ימים", body: "חתונה · כהן · 15.01.2027 · יתרה לתשלום 5,000 ₪", url: "/bookings/482910" });
  assert.deepEqual(sent.find((s) => s.ids.includes("mb")).ids, ["mb"], "the other hall's event to its own users");
  assert.equal(sent.length, 2);
  await alerts.runReminders();
  assert.equal(sent.length, 2, "a second run the same day sends nothing again");
});

test("reminder: «מחר» the day before; paid in full says nothing about money; drafts, cancelled and inactive halls get none", async () => {
  const rows = { [A]: [booking({ event: { ...booking().event, date: "2027-01-09" } }), booking({ _id: "d", status: "draft", event: { ...booking().event, date: "2027-01-09" } }),
    booking({ _id: "c", status: "cancelled", event: { ...booking().event, date: "2027-01-09" } })], [B]: [booking({ _id: "k2", event: { ...booking().event, date: "2027-01-15" } })] };
  const { alerts, sent } = setup({ rows, pays: { [A]: [{ bookingId: "k1", type: "final", amount: 1000000 }] }, hallsList: [{ _id: A, active: true }, { _id: B, active: false }] });
  await alerts.runReminders();
  assert.deepEqual(sent, [{ ids: ["ea", "ma"], title: "מחר", body: "חתונה · כהן · 09.01.2027", url: "/bookings/482910" }]);
});

test("a new event and a new payment: to the hall's other users, not to whoever saved it; a refund sends nothing", async () => {
  const { alerts, sent } = setup();
  await alerts.bookingCreated(A, booking(), "ma");
  await alerts.paymentAdded(A, booking(), { type: "deposit", amount: 200000 }, "ea");
  await alerts.paymentAdded(A, booking(), { type: "refund", amount: 100 }, "ea");
  assert.deepEqual(sent, [
    { ids: ["ea"], title: "אירוע חדש", body: "חתונה · כהן · 15.01.2027", url: "/bookings/482910" },
    { ids: ["ma"], title: "נרשם תשלום", body: "2,000 ₪ · כהן", url: "/bookings/482910" },
  ]);
});

test("a failed send never breaks the save that caused it", async () => {
  const alerts = createHallAlerts({ push: { sendToUsers: async () => { throw new Error("down"); } }, users: { list: async () => USERS }, log: () => {} });
  await alerts.bookingCreated(A, booking(), "ma"); // resolves
});

// Phone notifications of each hall (design: docs/superpowers/specs/2026-12-22-hall-alerts-design.md):
//   - a reminder before an approved event, on the hall's reminder days, at 09:00
//     Israel time, with what is still owed; each one once (reminder_log);
//   - a new event (saved approved, or a draft approved);
//   - a new payment (not a refund).
// They go to the hall's active users (never another hall's, never root); the
// new event and payment not to whoever saved them. Nothing here ever throws
// into the save that caused it. Nothing is sent while root's switch is off
// (utils/push).
const { computeBooking } = require("../../shared/bookingMath");
const { israelNow, addDays } = require("../utils/israelTime");

const LOG = { dbName: process.env.DB_NAME || "royal_moment", collection: "reminder_log" };
const KEEP_DAYS = 60;
const SEND_AT = "09:00";

const money = (agorot) => {
  const n = Math.round(Number(agorot) || 0);
  return (n / 100).toLocaleString("he-IL", { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 }) + " ₪";
};
const day = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(iso || "") ? iso.slice(0, 10).split("-").reverse().join(".") : "");
const what = (b) => [b.event?.typeName, b.customer?.fullName, day(b.event?.date)].filter(Boolean).join(" · ");
const urlOf = (b) => `/bookings/${b.bookingNumber ?? b._id}`;
const when = (days) => (days === 1 ? "מחר" : `בעוד ${days} ימים`);

function createHallAlerts({ push, users, halls, bookings, payments, settings, db, now = () => new Date(),
  log = (...args) => require("../middleware/logger").logWithSource("HallAlerts", ...args) }) {
  async function send(hallId, exceptId, payload) {
    try {
      const ids = (await users.list())
        .filter((u) => u.systemAdmin !== true && u.active === true && String(u.hallId || "") === String(hallId) && String(u._id) !== String(exceptId || ""))
        .map((u) => String(u._id));
      if (ids.length) await push.sendToUsers(ids, payload);
    } catch (err) {
      log(err?.message || err);
    }
  }

  // true the first time a key is claimed (a unique index makes it once only).
  async function claim(key) {
    try {
      await db.create({ ...LOG, data: { key, createdAt: now() } });
      return true;
    } catch (err) {
      if (err?.code === 11000) return false;
      throw err;
    }
  }

  async function runReminders() {
    const today = israelNow(now()).date;
    for (const hall of await halls.list()) {
      if (hall.active !== true) continue;
      const hallId = String(hall._id);
      try {
        const days = (await settings(hallId))?.reminders?.daysBefore || [];
        const [rows, pays] = await Promise.all([bookings.forHall(hallId).list(), payments.forHall(hallId).listActive()]);
        for (const n of days) {
          const target = addDays(today, n);
          for (const b of rows) {
            if (b.status !== "approved" || b.deletedAt || b.event?.date !== target) continue;
            if (!(await claim(`${hallId}:${b._id}:${target}:${n}`))) continue;
            const own = pays.filter((p) => String(p.bookingId) === String(b._id));
            const balance = computeBooking({ ...b, payments: own }).summary.balance;
            await send(hallId, null, { title: when(n), body: what(b) + (balance > 0 ? ` · יתרה לתשלום ${money(balance)}` : ""), url: urlOf(b) });
          }
        }
      } catch (err) {
        log(err?.message || err);
      }
    }
  }

  return {
    runReminders,
    bookingCreated: (hallId, b, actorId) => send(hallId, actorId, { title: "אירוע חדש", body: what(b), url: urlOf(b) }),
    paymentAdded: async (hallId, b, payment, actorId) => {
      if (!payment || payment.type === "refund") return;
      await send(hallId, actorId, { title: "נרשם תשלום", body: `${money(payment.amount)} · ${b.customer?.fullName || ""}`.trim(), url: urlOf(b) });
    },
  };
}

// The default instance, the reminder log's index, and the daily job (09:00
// Israel time; a start after 09:00 sends what has not gone out that day).
let instance;
function hallAlerts() {
  if (!instance) {
    const { normalizeSettings } = require("./businessSettings");
    const { SettingsModelDef } = require("../Entities/Settings/settings.model");
    instance = createHallAlerts({
      push: require("../utils/push").push,
      users: require("../Entities/Users/user.model").UserModelDef,
      halls: require("../Entities/Halls/hall.model").HallModelDef,
      bookings: require("../Entities/Bookings/booking.model").BookingModelDef,
      payments: require("../Entities/Payments/payment.model").PaymentModelDef,
      settings: async (hallId) => normalizeSettings(await SettingsModelDef.forHall(hallId).get()).value,
      db: require("../Entities/api"),
    });
  }
  return instance;
}

async function startReminderJob() {
  const { ensureIndexes, collectionOf } = require("../utils/ensureIndexes");
  await ensureIndexes(collectionOf(LOG), [
    { key: { key: 1 }, options: { unique: true } },
    { key: { createdAt: 1 }, options: { expireAfterSeconds: KEEP_DAYS * 24 * 60 * 60 } },
  ]);
  const run = () => hallAlerts().runReminders().catch((err) => require("../middleware/logger").logWithSource("HallAlerts", err));
  if (israelNow().time >= SEND_AT) run();
  require("node-cron").schedule("0 9 * * *", run, { timezone: "Asia/Jerusalem", noOverlap: true });
}

module.exports = { createHallAlerts, hallAlerts, startReminderJob };

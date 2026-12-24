// Phone notifications of each hall (design: docs/superpowers/specs/2026-12-22-hall-alerts-design.md):
//   - a reminder before an approved event, on the hall's reminder days, at 09:00
//     Israel time, with what is still owed; each one once (reminder_log). Also
//     by e-mail to the hall's managers, unless turned off in their settings;
//   - a new event (saved approved, or a draft approved);
//   - a new payment (not a refund).
// They go to the hall's active users (never another hall's, never root); the
// new event and payment not to whoever saved them. Nothing here ever throws
// into the save that caused it. No phone gets anything while root's switch is
// off (utils/push), or once its user turned the phone notifications off.
const { computeBooking } = require("../../shared/bookingMath");
const { israelNow, addDays } = require("../utils/israelTime");
const { esc } = require("./bookingDocument");
const { notifyChoice } = require("../utils/notifyChoice");
const { showPhone } = require("../utils/phone");

const SEND_AT = "09:00";

const money = (agorot) => {
  const n = Math.round(Number(agorot) || 0);
  return (n / 100).toLocaleString("he-IL", { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 }) + " ₪";
};
const day = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(iso || "") ? iso.slice(0, 10).split("-").reverse().join(".") : "");
const what = (b) => [b.event?.typeName, b.customer?.fullName, day(b.event?.date)].filter(Boolean).join(" · ");
const urlOf = (b) => `/bookings/${b.bookingNumber ?? b._id}`;
const when = (days) => (days === 1 ? "מחר" : `בעוד ${days} ימים`);

// The reminder as an e-mail to a manager.
function reminderEmail(hall, b, n, balance) {
  const e = b.event || {}, c = b.customer || {};
  const rows = [["אולם", hall.name], ["אירוע", b.bookingNumber], ["סוג אירוע", e.typeName], ["תאריך", day(e.date)],
    ["שעות", e.startTime && e.endTime ? `מ־${e.startTime} עד ${e.endTime}` : ""], ["לקוח", c.fullName], ["טלפון", showPhone(c.phone)],
    ["יתרה לתשלום", balance > 0 ? money(balance) : ""]].filter(([, value]) => value);
  const title = `תזכורת: אירוע ${when(n)}`;
  return {
    subject: `${title} · ${what(b)}`.replace(/[\r\n]+/g, " "),
    text: [title, ...rows.map(([label, value]) => `${label}: ${value}`)].join("\n"),
    html: `<div dir="rtl" lang="he" style="font-family:Arial,sans-serif;line-height:1.6;color:#302820"><h2>${title}</h2>${rows.map(([label, value]) => `<p style="margin:4px 0"><b>${label}:</b> ${esc(String(value))}</p>`).join("")}</div>`,
  };
}

function createHallAlerts({ push, mail = null, users, halls, bookings, payments, settings, reminders, now = () => new Date(),
  log = (...args) => require("../middleware/logger").logWithSource("HallAlerts", ...args) }) {
  const usersOf = async (hallId) => (await users.list())
    .filter((u) => u.systemAdmin !== true && u.active === true && String(u.hallId || "") === String(hallId));

  async function send(hallId, exceptId, payload) {
    try {
      const ids = (await usersOf(hallId))
        .filter((u) => notifyChoice(u).push && String(u._id) !== String(exceptId || ""))
        .map((u) => String(u._id));
      if (ids.length) await push.sendToUsers(ids, payload);
    } catch (err) {
      log(err?.message || err);
    }
  }

  // Each manager on their own (no one sees another's address); one that fails
  // does not stop the others. Without SMTP settings nothing is sent.
  async function email(hallId, message) {
    try {
      if (!mail?.configured()) return;
      const to = (await usersOf(hallId)).filter((u) => u.role === "manager" && notifyChoice(u).email && u.email).map((u) => u.email);
      for (const address of new Set(to)) {
        await mail.send(address, message).catch((err) => log("reminder e-mail failed:", err?.code || err?.name || "error"));
      }
    } catch (err) {
      log(err?.message || err);
    }
  }

  // true the first time a key is claimed (a unique index makes it once only).
  const claim = (key) => reminders.claim(key, now());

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
            await email(hallId, reminderEmail(hall, b, n, balance));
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
      mail: { configured: () => require("../utils/sendEmail").smtpConfigured(), send: (...args) => require("../utils/sendEmail").sendEmail(...args) },
      users: require("../Entities/Users/user.model").UserModelDef,
      halls: require("../Entities/Halls/hall.model").HallModelDef,
      bookings: require("../Entities/Bookings/booking.model").BookingModelDef,
      payments: require("../Entities/Payments/payment.model").PaymentModelDef,
      settings: async (hallId) => normalizeSettings(await SettingsModelDef.forHall(hallId).get()).value,
      reminders: require("../Entities/System/system.model").ReminderLogModel,
    });
  }
  return instance;
}

async function startReminderJob() {
  await require("../Entities/System/system.model").ensureReminderIndexes();
  const run = () => hallAlerts().runReminders().catch((err) => require("../middleware/logger").logWithSource("HallAlerts", err));
  if (israelNow().time >= SEND_AT) run();
  require("node-cron").schedule("0 9 * * *", run, { timezone: "Asia/Jerusalem", noOverlap: true });
}

module.exports = { createHallAlerts, hallAlerts, startReminderJob };

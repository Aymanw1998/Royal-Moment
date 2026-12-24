// The sign-in history: recordLogin (called by the sign-in itself, never
// failing it) and the list, for root only.
const { route, invalid } = require("../../middleware/refusal");
const { logWithSource } = require("../../middleware/logger");
const { isDate } = require("../../services/bookings");
const { israelNow } = require("../../utils/israelTime");
const { deviceOf } = require("../../utils/device");
const { isId } = require("../db");
const { LoginModelDef } = require("./login.model");

const PAGE_SIZE = 50;

async function recordLogin(req, user, result, at) {
  try {
    const hall = user.hallId && user.systemAdmin !== true ? await require("../Halls/hall.model").HallModelDef.findById(user.hallId) : null;
    await LoginModelDef.add({
      at, day: israelNow(at).date, userId: String(user._id), result,
      name: `${user.firstName || ""} ${user.lastName || ""}`.trim(),
      role: user.systemAdmin === true ? "root" : String(user.role || ""),
      hallId: hall ? String(hall._id) : "", hallName: hall?.name || "",
      ip: String(req.ip || "").replace(/^::ffff:/, "").slice(0, 64),
      device: deviceOf(req.get("user-agent")),
      site: String(req.get("host") || "").slice(0, 200),
    });
  } catch (err) {
    logWithSource("Logins.record", err);
  }
}

const list = route(async (req, res) => {
  const { from, to, result, hallId, q } = req.query;
  for (const [key, date] of [["from", from], ["to", to]]) if (date && !isDate(date)) invalid(key, "תאריך לא תקין");
  if (from && to && from > to) invalid("to", "טווח התאריכים אינו תקין");
  if (result && !["ok", "failed"].includes(result)) invalid("result", "בחירה לא תקינה");
  if (hallId && !isId(hallId)) invalid("hallId", "האולם לא נמצא");
  const page = Number(req.query.page || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) invalid("page", "מספר עמוד לא תקין");
  const term = (typeof q === "string" ? q : "").trim().slice(0, 100);
  const filter = {
    ...((from || to) && { day: { ...(from && { $gte: from }), ...(to && { $lte: to }) } }),
    ...(result && { result: result === "ok" ? "ok" : { $ne: "ok" } }),
    ...(hallId && { hallId }),
    ...(term && { name: { $regex: term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }),
  };
  const { rows, total } = await LoginModelDef.page(filter, { page, pageSize: PAGE_SIZE });
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, page, pageSize: PAGE_SIZE, total,
    items: rows.map(({ _id, at, name, role, hallName, result: ended, ip, device, site }) => ({ id: _id, at, name, role, hallName, result: ended, ip, device, site })) });
});

module.exports = { recordLogin, list };

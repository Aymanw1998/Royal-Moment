// The halls' business logic, for both routers in halls.route.js:
//   root's screen (/api/halls): list, create, setActive, addManager, setManager
//   the hall in effect (/api/hall): get, save, saveLogo, removeLogo, readLogo
const { logWithSource } = require("../../middleware/logger");
const { createAdminUser } = require("../../scripts/createAdminUser");
const { LOGO_TYPES } = require("../../services/hallLogo");

const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };
const NOT_FOUND = { ok: false, code: "NOT_FOUND", message: "האולם לא נמצא" };
const HAS_MANAGER = { ok: false, code: "HAS_MANAGER", message: "לאולם כבר יש מנהל" };
const BAD_USER = { ok: false, code: "NOT_FOUND", field: "userId", message: "המשתמש לא נמצא באולם" };
const BAD_NAME = { ok: false, code: "INVALID", part: "hall", field: "name", message: "יש להזין שם אולם (עד 80 תווים)" };
const INVALID_IMAGE = { ok: false, code: "INVALID_IMAGE", field: "logo", message: "יש להעלות תמונה מסוג PNG או JPG" };
const TOO_LARGE = { ok: false, code: "TOO_LARGE", field: "logo", message: "הקובץ גדול מ-1MB" };
const NO_LOGO = { ok: false, code: "NOT_FOUND", message: "לאולם אין לוגו" };

// ---- input -----------------------------------------------------------------

// A hall's phone may be a landline too: 9 or 10 digits from 0 ("04-1234567", "050-1234567", "+972 4 123 4567").
function hallPhone(value) {
  const text = value.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
  if (/[^\d\s().+-]/.test(text)) return "";
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("00972")) digits = digits.slice(2);
  if (digits.startsWith("972")) digits = `0${digits.slice(3).replace(/^0/, "")}`;
  return /^0\d{8,9}$/.test(digits) ? digits : "";
}

const bad = (field, message) => ({ ok: false, status: 400, code: "INVALID", field, message });
const text = (v) => (typeof v === "string" ? v.trim() : "");

function hallName(value) {
  const name = text(value);
  return name && name.length <= 80 ? name : null;
}

// A hall's details as the forms send them -> { ok, value } | { ok:false, status, code, field, message }.
// partial: only the fields sent (the details form sends them all).
function validateHall(body = {}, { partial = false } = {}) {
  const value = {};
  if (!partial || body.name !== undefined) {
    const name = hallName(body.name);
    if (!name) return bad("name", "יש להזין שם אולם (עד 80 תווים)");
    value.name = name;
  }
  if (body.address !== undefined) {
    const address = text(body.address);
    if (address.length > 200) return bad("address", "הכתובת ארוכה מדי (עד 200 תווים)");
    value.address = address;
  }
  if (body.phone !== undefined) {
    const raw = text(body.phone);
    const phone = raw ? hallPhone(raw) : "";
    if (raw && !phone) return bad("phone", "מספר הטלפון אינו תקין");
    value.phone = phone || "";
  }
  if (body.businessNumber !== undefined) {
    const number = text(body.businessNumber);
    if (!/^\d{0,9}$/.test(number)) return bad("businessNumber", "מספר העוסק צריך להכיל עד 9 ספרות");
    value.businessNumber = number;
  }
  return { ok: true, value };
}

// The hall as its own screens see it (never the file itself).
const hallView = (hall) => ({
  id: String(hall._id),
  name: String(hall.name || ""),
  address: String(hall.address || ""),
  phone: String(hall.phone || ""),
  businessNumber: String(hall.businessNumber || ""),
  hasLogo: Boolean(hall.logoExt),
  logoVersion: Number(hall.logoVersion || 0),
  active: hall.active === true,
});

// ---- the controller --------------------------------------------------------

// The models, the logo files and the live channel, read when a request comes.
const halls = require("./hall.model").HallModelDef;
const users = require("../Users/user.model").UserModelDef;
const bookings = require("../Bookings/booking.model").BookingModelDef;
const logos = require("../../services/hallLogo").hallLogo;
const notify = (...args) => require("../../services/liveHub").notifyChange(...args);

const guard = (name, fn) => async (req, res) => {
  try { return await fn(req, res); } catch (err) {
    logWithSource(`Halls.${name}`, err);
    return res.status(500).json(SERVER_ERROR);
  }
};
const tell = (id) => { try { notify("hall", String(id), String(id)); } catch { /* best effort */ } };
const managerOf = (rows, hallId) => rows.find((u) => u.systemAdmin !== true && u.role === "manager" && String(u.hallId) === String(hallId)) || null;
const person = (u) => (u ? { id: String(u._id), name: `${u.firstName || ""} ${u.lastName || ""}`.trim(), tz: String(u.tz || ""), phone: String(u.phone || ""), active: u.active === true } : null);
const makeManager = async (hallId, input) => {
  const made = await createAdminUser({ users, input: { ...input, confirm: input?.password }, extra: { hallId: String(hallId), role: "manager" } });
  if (made.ok) return made;
  return { ...made, status: made.status || 400 };
};
const refusal = (res, made) => res.status(made.status).json({ ok: false, code: made.code, part: "manager", field: made.field, message: made.message });
const answer = async (req, res) => res.status(200).json({ ok: true, hall: hallView(await halls.findById(req.hallId)) });
const bumpLogo = async (hallId, logoExt) => {
  const hall = await halls.findById(hallId);
  await halls.update(hallId, { logoExt, logoVersion: Number(hall?.logoVersion || 0) + 1, legacyLogo: false });
};

const handlers = {
  // ---- root's screen ----
  list: guard("list", async (req, res) => {
    const [rows, people] = await Promise.all([halls.list(), users.list()]);
    const list = await Promise.all(rows.map(async (hall) => ({
      ...hallView(hall),
      manager: person(managerOf(people, hall._id)),
      bookings: (await bookings.forHall(String(hall._id)).list()).length,
    })));
    return res.status(200).json({ ok: true, halls: list.sort((a, b) => a.name.localeCompare(b.name, "he")) });
  }),

  // The hall and its manager are made together: if the manager cannot be
  // made, the hall is removed again.
  create: guard("create", async (req, res) => {
    const name = hallName(req.body?.hall?.name);
    if (!name) return res.status(400).json(BAD_NAME);
    const hall = await halls.create({ name });
    const made = await makeManager(hall._id, req.body?.manager || {});
    if (!made.ok) { await halls.remove(hall._id); return refusal(res, made); }
    tell(hall._id);
    return res.status(201).json({ ok: true, hall: { ...hallView(hall), manager: person(made.user), bookings: 0 } });
  }),

  setActive: guard("active", async (req, res) => {
    const hall = await halls.findById(req.params.id);
    if (!hall) return res.status(404).json(NOT_FOUND);
    if (typeof req.body?.active !== "boolean") return res.status(400).json({ ok: false, code: "INVALID", field: "active", message: "בחירה לא תקינה" });
    const saved = await halls.update(hall._id, { active: req.body.active });
    tell(hall._id);
    return res.status(200).json({ ok: true, hall: hallView(saved) });
  }),

  addManager: guard("addManager", async (req, res) => {
    const hall = await halls.findById(req.params.id);
    if (!hall) return res.status(404).json(NOT_FOUND);
    if (managerOf(await users.list(), hall._id)) return res.status(409).json(HAS_MANAGER);
    const made = await makeManager(hall._id, req.body || {});
    if (!made.ok) return refusal(res, made);
    tell(hall._id);
    return res.status(201).json({ ok: true, manager: person(made.user) });
  }),

  // A user of the hall becomes its manager; the manager before becomes an employee.
  setManager: guard("setManager", async (req, res) => {
    const hall = await halls.findById(req.params.id);
    if (!hall) return res.status(404).json(NOT_FOUND);
    const people = await users.list();
    const next = people.find((u) => String(u._id) === String(req.body?.userId) && u.systemAdmin !== true && String(u.hallId) === String(hall._id) && u.active === true);
    if (!next) return res.status(400).json(BAD_USER);
    const before = managerOf(people, hall._id);
    if (before && String(before._id) !== String(next._id)) await users.update(before._id, { role: "employee" });
    await users.update(next._id, { role: "manager" });
    tell(hall._id);
    return res.status(200).json({ ok: true, manager: person({ ...next, role: "manager" }) });
  }),

  // ---- the hall in effect ----
  get: guard("get", answer),

  save: guard("save", async (req, res) => {
    const checked = validateHall(req.body || {});
    if (!checked.ok) return res.status(checked.status).json({ ok: false, code: checked.code, field: checked.field, message: checked.message });
    await halls.update(req.hallId, checked.value);
    tell(req.hallId);
    return answer(req, res);
  }),

  // The body is the image itself, read by the route.
  saveLogo: guard("logo", async (req, res) => {
    const type = String(req.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!Object.values(LOGO_TYPES).includes(type) || !Buffer.isBuffer(req.body)) return res.status(400).json(INVALID_IMAGE);
    let ext;
    try { ext = await logos.save(req.hallId, req.body); } catch (err) {
      if (err.code === "TOO_LARGE") return res.status(413).json(TOO_LARGE);
      if (err.code === "INVALID_IMAGE") return res.status(400).json(INVALID_IMAGE);
      throw err;
    }
    await bumpLogo(req.hallId, ext);
    tell(req.hallId);
    return answer(req, res);
  }),
  // A body that could not be read (too large, or not a file).
  logoUnreadable: (req, res, tooLarge) => res.status(tooLarge ? 413 : 400).json(tooLarge ? TOO_LARGE : INVALID_IMAGE),

  removeLogo: guard("removeLogo", async (req, res) => {
    await logos.remove(req.hallId);
    await bumpLogo(req.hallId, "");
    tell(req.hallId);
    return answer(req, res);
  }),

  readLogo: guard("readLogo", async (req, res) => {
    const hall = await halls.findById(req.hallId);
    const buffer = hall?.logoExt ? await logos.read(req.hallId, hall.logoExt) : null;
    if (!buffer) return res.status(404).json(NO_LOGO);
    res.set({ "Content-Type": LOGO_TYPES[hall.logoExt], "Cache-Control": "private, max-age=31536000", Vary: "X-Hall-Id, Authorization", "X-Content-Type-Options": "nosniff" });
    return res.send(buffer);
  }),
};

module.exports = { ...handlers, validateHall, hallName, hallView };

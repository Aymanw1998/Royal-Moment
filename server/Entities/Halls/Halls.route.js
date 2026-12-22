// /api/halls: root's own screen. To anyone else it does not exist (404).
//   GET   /                 -> { ok, halls: [{ id, name, active, manager: { id, name, tz, phone } | null, bookings }] }
//   POST  /                 { hall: { name }, manager: { firstName, lastName, phone, tz, password } }
//                           -> 201 { ok, hall } | 400/409 { code, part: "hall" | "manager", field, message }
//                           The hall and its manager are made together: if the manager
//                           cannot be made, the hall is removed again.
//   PATCH /:id              { active } -> { ok, hall }
//   POST  /:id/manager      { firstName, lastName, phone, tz, password } -> 201 | 409 HAS_MANAGER
//   PUT   /:id/manager      { userId } -> { ok } (a user of the hall becomes its manager;
//                           the manager before becomes an employee)
const express = require("express");
const { logWithSource } = require("../../middleware/logger");
const { createAdminUser } = require("../../scripts/createAdminUser");
const { hallName, hallView } = require("./hallInput");

const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };
const NOT_FOUND = { ok: false, code: "NOT_FOUND", message: "האולם לא נמצא" };
const HAS_MANAGER = { ok: false, code: "HAS_MANAGER", message: "לאולם כבר יש מנהל" };
const BAD_USER = { ok: false, code: "NOT_FOUND", field: "userId", message: "המשתמש לא נמצא באולם" };
const BAD_NAME = { ok: false, code: "INVALID", part: "hall", field: "name", message: "יש להזין שם אולם (עד 80 תווים)" };

function createHallsRouter({ halls, users, bookings, protect, requireRoot, notify = () => {} }) {
  const router = express.Router();
  router.use(...protect, requireRoot);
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

  router.get("/", guard("list", async (req, res) => {
    const [rows, people] = await Promise.all([halls.list(), users.list()]);
    const list = await Promise.all(rows.map(async (hall) => ({
      ...hallView(hall),
      manager: person(managerOf(people, hall._id)),
      bookings: (await bookings.forHall(String(hall._id)).list()).length,
    })));
    return res.status(200).json({ ok: true, halls: list.sort((a, b) => a.name.localeCompare(b.name, "he")) });
  }));

  router.post("/", guard("create", async (req, res) => {
    const name = hallName(req.body?.hall?.name);
    if (!name) return res.status(400).json(BAD_NAME);
    const hall = await halls.create({ name });
    const made = await makeManager(hall._id, req.body?.manager || {});
    if (!made.ok) { await halls.remove(hall._id); return refusal(res, made); }
    tell(hall._id);
    return res.status(201).json({ ok: true, hall: { ...hallView(hall), manager: person(made.user), bookings: 0 } });
  }));

  router.patch("/:id", guard("active", async (req, res) => {
    const hall = await halls.findById(req.params.id);
    if (!hall) return res.status(404).json(NOT_FOUND);
    if (typeof req.body?.active !== "boolean") return res.status(400).json({ ok: false, code: "INVALID", field: "active", message: "בחירה לא תקינה" });
    const saved = await halls.update(hall._id, { active: req.body.active });
    tell(hall._id);
    return res.status(200).json({ ok: true, hall: hallView(saved) });
  }));

  router.post("/:id/manager", guard("addManager", async (req, res) => {
    const hall = await halls.findById(req.params.id);
    if (!hall) return res.status(404).json(NOT_FOUND);
    if (managerOf(await users.list(), hall._id)) return res.status(409).json(HAS_MANAGER);
    const made = await makeManager(hall._id, req.body || {});
    if (!made.ok) return refusal(res, made);
    tell(hall._id);
    return res.status(201).json({ ok: true, manager: person(made.user) });
  }));

  router.put("/:id/manager", guard("setManager", async (req, res) => {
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
  }));

  return router;
}

function mountHalls(deps = {}) {
  const loadActor = require("../../middleware/loadActor");
  const {
    halls = require("./Hall.model").HallModelDef, users = require("../User/User.model").UserModelDef,
    bookings = require("../Bookings/Booking.model").BookingModelDef, protect = loadActor.protect,
    requireRoot = loadActor.requireRoot, notify = require("../../services/liveHub").notifyChange,
  } = deps;
  return createHallsRouter({ halls, users, bookings, protect, requireRoot, notify });
}

module.exports = { createHallsRouter, mountHalls };

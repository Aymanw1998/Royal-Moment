// /api/hall: the hall in effect, for any of its users (an employee too) and root inside it.
//   GET    /         -> { ok, hall }
//   PUT    /         { name, address, phone, businessNumber } -> { ok, hall } | 400 INVALID (field)
//   PUT    /logo     the image itself (Content-Type image/png | image/jpeg, at most 1 MB)
//                    -> { ok, hall } | 400 INVALID_IMAGE | 413 TOO_LARGE; it replaces the old logo
//   DELETE /logo     -> { ok, hall }
//   GET    /logo     the file (404 when there is none)
const express = require("express");
const { logWithSource } = require("../../middleware/logger");
const { validateHall, hallView } = require("./hallInput");
const { MAX_LOGO_BYTES, LOGO_TYPES } = require("../../services/hallLogo");

const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };
const INVALID_IMAGE = { ok: false, code: "INVALID_IMAGE", field: "logo", message: "יש להעלות תמונה מסוג PNG או JPG" };
const TOO_LARGE = { ok: false, code: "TOO_LARGE", field: "logo", message: "הקובץ גדול מ-1MB" };
const NO_LOGO = { ok: false, code: "NOT_FOUND", message: "לאולם אין לוגו" };

function createHallRouter({ halls, logos, protect, notify = () => {} }) {
  const router = express.Router();
  router.use(...protect);
  const guard = (name, fn) => async (req, res) => {
    try { return await fn(req, res); } catch (err) {
      logWithSource(`Hall.${name}`, err);
      return res.status(500).json(SERVER_ERROR);
    }
  };
  const tell = (req) => { try { notify("hall", req.hallId, req.hallId); } catch { /* best effort */ } };
  const answer = async (req, res) => res.status(200).json({ ok: true, hall: hallView(await halls.findById(req.hallId)) });

  router.get("/", guard("get", answer));

  router.put("/", guard("save", async (req, res) => {
    const checked = validateHall(req.body || {});
    if (!checked.ok) return res.status(checked.status).json({ ok: false, code: checked.code, field: checked.field, message: checked.message });
    await halls.update(req.hallId, checked.value);
    tell(req);
    return answer(req, res);
  }));

  // The body is read here, as the file itself, up to one byte over the limit.
  const rawImage = express.raw({ type: () => true, limit: MAX_LOGO_BYTES + 1 });
  router.put("/logo", (req, res, next) => rawImage(req, res, (err) => (err ? res.status(err.type === "entity.too.large" ? 413 : 400).json(err.type === "entity.too.large" ? TOO_LARGE : INVALID_IMAGE) : next())),
    guard("logo", async (req, res) => {
      const type = String(req.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!Object.values(LOGO_TYPES).includes(type) || !Buffer.isBuffer(req.body)) return res.status(400).json(INVALID_IMAGE);
      let ext;
      try { ext = await logos.save(req.hallId, req.body); } catch (err) {
        if (err.code === "TOO_LARGE") return res.status(413).json(TOO_LARGE);
        if (err.code === "INVALID_IMAGE") return res.status(400).json(INVALID_IMAGE);
        throw err;
      }
      const hall = await halls.findById(req.hallId);
      await halls.update(req.hallId, { logoExt: ext, logoVersion: Number(hall?.logoVersion || 0) + 1, legacyLogo: false });
      tell(req);
      return answer(req, res);
    }));

  router.delete("/logo", guard("removeLogo", async (req, res) => {
    await logos.remove(req.hallId);
    const hall = await halls.findById(req.hallId);
    await halls.update(req.hallId, { logoExt: "", logoVersion: Number(hall?.logoVersion || 0) + 1, legacyLogo: false });
    tell(req);
    return answer(req, res);
  }));

  router.get("/logo", guard("readLogo", async (req, res) => {
    const hall = await halls.findById(req.hallId);
    const buffer = hall?.logoExt ? await logos.read(req.hallId, hall.logoExt) : null;
    if (!buffer) return res.status(404).json(NO_LOGO);
    res.set({ "Content-Type": LOGO_TYPES[hall.logoExt], "Cache-Control": "private, max-age=31536000", Vary: "X-Hall-Id, Authorization", "X-Content-Type-Options": "nosniff" });
    return res.send(buffer);
  }));

  return router;
}

function mountHall(deps = {}) {
  const {
    halls = require("./Hall.model").HallModelDef, logos = require("../../services/hallLogo").hallLogo,
    protect = require("../../middleware/loadActor").protectHall, notify = require("../../services/liveHub").notifyChange,
  } = deps;
  return createHallRouter({ halls, logos, protect, notify });
}

module.exports = { createHallRouter, mountHall };

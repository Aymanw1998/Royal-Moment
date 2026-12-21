const { checkVersion, editorStamp, lockedAnswer, nextStamp, staleAnswer } = require("../../middleware/lockGuard");
const { logWithSource } = require("../../middleware/logger");
const { toClient, withTotals } = require("../../services/bookings");

class Refusal extends Error {
  constructor(status, body) { super(body.message); this.status = status; this.body = body; }
}
function refuse(status, code, message, details) {
  throw new Refusal(status, { ok: false, code, message, ...details });
}
const invalid = (field, message) => refuse(400, "INVALID", message, { field });
const route = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (error) {
    if (error instanceof Refusal) return res.status(error.status).json(error.body);
    if (error.code === "BUSY") return res.status(409).json({ ok: false, code: "BUSY", message: error.message });
    logWithSource("Bookings", error);
    res.status(500).json({ ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה, נסו שוב" });
  }
};

function bookingWrites({ model, payments, slots, holderOf, notify = () => {}, now = () => new Date() }) {
  const view = (doc) => toClient(doc, now());
  function tell(id, kind = "booking") {
    try { notify(kind, String(id)); } catch { /* best effort */ }
  }
  async function load(id) {
    const doc = await model.findById(id);
    if (!doc || doc.deletedAt) refuse(404, "NOT_FOUND", "ההזמנה לא נמצאה");
    return doc;
  }
  async function underLock(keys, fn) {
    if (!keys.length) return fn();
    const release = await slots.hold(keys);
    try { return await fn(); } finally { await release(); }
  }
  const write = (fn) => route((req, res) => {
    const id = req.params.id.toLowerCase();
    if (!/^[a-f0-9]{24}$/.test(id)) refuse(404, "NOT_FOUND", "ההזמנה לא נמצאה");
    return underLock(["booking:" + id], async () => {
      const current = await load(id);
      const holder = await holderOf("booking:" + id, req.get("X-Client-Id") || null);
      if (holder) throw new Refusal(423, lockedAnswer(holder));
      const stale = checkVersion(current, req, view);
      if (stale) throw new Refusal(409, stale);
      return fn(req, res, current, await payments.listFor(id));
    });
  });
  async function save(req, current, patch, rows) {
    const doc = withTotals({ ...current, ...patch, ...editorStamp(req), updatedAt: nextStamp(current, now().getTime()) }, rows);
    const saved = await model.replace(current._id, current, doc);
    if (!saved) throw new Refusal(409, staleAnswer(await model.findById(current._id), view));
    tell(current._id);
    return view(saved);
  }
  return { write, load, view, save, tell, underLock, now };
}
module.exports = { bookingWrites, route, invalid, refuse, Refusal };

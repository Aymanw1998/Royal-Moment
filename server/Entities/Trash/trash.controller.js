// The recycle bin's screen: list, restore and delete for good, in the hall in
// effect. Every user of the hall acts on every kind.
const { logWithSource } = require("../../middleware/logger");

const NOT_FOUND = { ok: false, code: "NOT_FOUND", message: "הפריט לא נמצא בסל המחזור" };
const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };

// The hall in effect's recycle bin.
const binOf = (req) => require("../../services/recycleBin").recycleBin.forHall(req.hallId);

const toClient = (bin) => (entry) => ({
  id: String(entry._id),
  kind: entry.kind,
  label: entry.label,
  deletedAt: entry.deletedAt,
  deletedBy: entry.deletedBy?.name || entry.deletedBy?.tz || "",
  expiresAt: bin.expiresAt(entry),
  canPurge: true,
});

const list = async (req, res) => {
  try {
    const bin = binOf(req);
    const rows = await bin.list();
    return res.status(200).json({ ok: true, items: rows.map(toClient(bin)) });
  } catch (err) {
    logWithSource("Trash.list", err);
    return res.status(500).json(SERVER_ERROR);
  }
};

const restore = async (req, res) => {
  try {
    const bin = binOf(req);
    const entry = await bin.get(req.params.id);
    if (!entry) return res.status(404).json(NOT_FOUND);
    const result = await bin.restore(entry, req);
    if (!result.ok) return res.status(result.status || 500).json({ ok: false, code: result.code || "RESTORE_FAILED", message: result.message || "השחזור נכשל" });
    return res.status(200).json({ ok: true, kind: entry.kind, refId: entry.refId });
  } catch (err) {
    logWithSource("Trash.restore", err);
    return res.status(500).json(SERVER_ERROR);
  }
};

const purge = async (req, res) => {
  try {
    const bin = binOf(req);
    const entry = await bin.get(req.params.id);
    if (!entry) return res.status(404).json(NOT_FOUND);
    const result = await bin.purge(entry);
    if (!result.ok) return res.status(502).json({ ok: false, code: "PARTS_LEFT", message: `לא ניתן היה למחוק ${result.failed} חלקים. דבר לא נמחק, נסו שוב` });
    return res.status(200).json({ ok: true });
  } catch (err) {
    logWithSource("Trash.purge", err);
    return res.status(500).json(SERVER_ERROR);
  }
};

module.exports = { list, restore, purge };

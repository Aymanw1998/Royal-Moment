// The recycle bin. A delete puts the record here and removes it from its own
// collection; for 30 days it can be restored or deleted for good. After 30
// days the daily job deletes it for good.
//
// Each kind of record registers the two steps that depend on it
// (registerTrashKind), from the module that owns that kind:
//   restore(entry, req) -> { ok: true } | { ok: false, status, message }
//   purge(entry)        -> { failed }  (parts that could not be removed; 0 = done)
const { TrashModelDef, KEEP_DAYS } = require("../Entities/Trash/trash.model");
const { logWithSource } = require("../middleware/logger");

const DAY_MS = 24 * 60 * 60 * 1000;

// kind -> { restore, purge }. Empty until a kind registers.
const TRASH_KINDS = {};
function registerTrashKind(kind, hooks) {
  TRASH_KINDS[kind] = hooks;
}

function createRecycleBin({ model = TrashModelDef, hooks = TRASH_KINDS, now = () => new Date(), log = logWithSource } = {}) {
  const hooksOf = (kind) => hooks[kind];
  const kindsNow = () => Object.keys(hooks);

  // The record as it was, before its own delete runs. Returns the bin row's id.
  async function put(kind, { refId, label, data, extras = {}, actor }) {
    if (!Object.hasOwn(hooks, kind)) throw new Error(`unknown recycle bin kind: ${kind}`);
    const created = await model.create({
      kind,
      refId: String(refId),
      label: String(label || ""),
      data,
      extras,
      deletedAt: now(),
      deletedBy: actor?.hidden ? { tz: "", name: "" } : { tz: String(actor?.tz || ""), name: actor?.name || "" }, // the root user: nobody named
    });
    return String(created?._id || "");
  }

  // Undo of put() when the record's own delete did not happen.
  async function drop(id) {
    if (id) await model.remove(id).catch((err) => log("recycleBin.drop", err));
  }

  async function get(id) {
    try {
      return await model.findById(String(id));
    } catch {
      return null; // a malformed id is "not found"
    }
  }

  async function list(kinds = kindsNow()) {
    if (!kinds.length) return [];
    const found = await model.find({ kind: { $in: kinds } });
    return found
      .filter((entry) => kinds.includes(entry.kind))
      .sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt));
  }

  async function restore(entry, req) {
    const result = await hooksOf(entry.kind).restore(entry, req);
    if (result?.ok) await model.remove(entry._id);
    return result || { ok: false, status: 500 };
  }

  async function purge(entry) {
    const { failed = 0 } = (await hooksOf(entry.kind).purge(entry)) || {};
    if (failed > 0) return { ok: false, failed };
    await model.remove(entry._id);
    return { ok: true };
  }

  // The daily job: every row older than KEEP_DAYS is deleted for good. A row
  // whose files cannot be removed now stays and is tried again tomorrow.
  async function purgeExpired() {
    const cutoff = new Date(now().getTime() - KEEP_DAYS * DAY_MS);
    const found = await model.find({ deletedAt: { $lt: cutoff } });
    let purged = 0;
    for (const entry of found) {
      if (!(new Date(entry.deletedAt) < cutoff)) continue;
      try {
        if ((await purge(entry)).ok) purged += 1;
      } catch (err) {
        log("recycleBin.purgeExpired", err);
      }
    }
    return purged;
  }

  const expiresAt = (entry) => new Date(new Date(entry.deletedAt).getTime() + KEEP_DAYS * DAY_MS);

  // One hall's bin: its entries only, and new entries carry the hall (trash.model forHall).
  const forHall = (hallId) => createRecycleBin({ model: model.forHall(hallId), hooks, now, log });

  return { put, drop, get, list, restore, purge, purgeExpired, expiresAt, forHall };
}

const recycleBin = createRecycleBin();

// Once a day (and once shortly after start).
function startRecycleBinJob({ bin = recycleBin, setIntervalFn = setInterval, setTimeoutFn = setTimeout } = {}) {
  // One run at a time.
  const once = require("../utils/singleRun").singleRun(() => bin.purgeExpired());
  const run = () => once()
    .then((n) => n && console.log(`Recycle bin: ${n} deleted for good`))
    .catch((err) => logWithSource("recycleBin.job", err));
  const first = setTimeoutFn(run, 60 * 1000);
  const timer = setIntervalFn(run, DAY_MS);
  first?.unref?.();
  timer?.unref?.();
  return timer;
}

module.exports = { createRecycleBin, recycleBin, startRecycleBinJob, registerTrashKind, TRASH_KINDS, KEEP_DAYS };

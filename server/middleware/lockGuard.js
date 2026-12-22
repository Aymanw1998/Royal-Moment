// Server-side enforcement of item locks and versions on write routes.
//   holderOf(key, clientId): who holds the item's lock (the key carries the
//     hall: "<hallId>:<kind>:<id>"), unless it is free or this tab's own.
//   checkVersion(current, req): null, or the 409 STALE body when the save is
//     based on an older `updatedAt` than the stored one.
const { actorRef, lockOwner, shownName, SYSTEM_ACTOR, SYSTEM_ACTOR_NAME } = require("../utils/actor");
const LOCKED_MESSAGE = "הפריט פתוח כרגע אצל משתמש אחר";

// "<the holder's full name>".
function lockedMessage(holder) {
  const name = String(holder?.name || "").trim();
  if (!name) return LOCKED_MESSAGE;
  return `הפריט פתוח כרגע אצל ${name}`;
}

// Who changed the item while this tab was away.
function staleMessage(current) {
  const name = String(current?.updatedByName || "").trim() || "משתמש אחר";
  return `הפריט נערך על ידי ${name} בזמן שלא היית כאן.`;
}

// Who made a form save: stored next to updatedAt so a STALE answer can say
// who changed the item while the other person was away.
function editorStamp(req) {
  const actor = req?.actor;
  if (!actor) return {};
  const stamp = {};
  const id = actorRef(actor, String(actor.id ?? ""));
  const name = id === SYSTEM_ACTOR ? SYSTEM_ACTOR_NAME : shownName(actor);
  if (id) stamp.updatedBy = id;
  if (name) stamp.updatedByName = name;
  return stamp;
}

// `view` shapes the stored document for the client (e.g. drops secrets).
function staleAnswer(current, view = (doc) => doc) {
  const shown = current ? view(current) : null;
  return { ok: false, code: "STALE", current: shown, message: staleMessage(shown || current) };
}

function checkVersion(current, req, view = (doc) => doc) {
  const base = req?.body?.baseVersion;
  if (base === undefined || base === null || base === "") return null; // old clients
  if (!current?.updatedAt) return null;
  const seen = new Date(base).getTime();
  const stored = new Date(current.updatedAt).getTime();
  if (seen === stored) return null;
  return staleAnswer(current, view);
}

// Compare-and-set for the write that follows a read: the filter also requires
// the updatedAt that was read, so a save that waited (or lost its lock) never
// overwrites what was written after the read. A record read without updatedAt
// is written only while it still has none ({ updatedAt: null } in MongoDB
// matches a missing or null field), since every guarded write stamps it.
function sameVersion(filter, current) {
  const stamp = current?.updatedAt;
  return { ...filter, updatedAt: stamp === undefined ? null : stamp };
}

// A new updatedAt that is always later than `current`'s, even within the same
// millisecond, so a compare-and-set on the old value can never match again.
// `nowMs` is the caller's clock.
function nextStamp(current, nowMs = Date.now()) {
  const before = current?.updatedAt ? new Date(current.updatedAt).getTime() : 0;
  return new Date(Math.max(nowMs, (Number.isFinite(before) ? before : 0) + 1));
}

// The 409 body when a guarded write matched nothing: the record changed (or
// was removed) after it was read. `reread` returns the model's { result: [...] }.
async function raceLost(reread, view = (doc) => doc) {
  const fresh = (await reread().catch(() => null))?.result?.[0] || null;
  return staleAnswer(fresh, view);
}

let defaultLocks = null;
const lazyLocks = () => {
  if (!defaultLocks) {
    const { createLocks } = require("../services/locks");
    defaultLocks = createLocks({
      model: require("../Entities/Lock/lock.model").LockModelDef,
      hub: require("../services/liveHub").liveHub,
    });
  }
  return defaultLocks;
};

// locks(): the system's one lock service (services/locks).
// Who holds `key`, unless it is free or held by this tab (clientId): for a
// controller that also writes items other than its route's own.
// lockedAnswer is the 423 body.
const holderOf = (key, clientId) => lazyLocks().holderOf(key, clientId ?? null);
const lockedAnswer = (holder) => ({ ok: false, code: "LOCKED", holder, message: lockedMessage(holder) });

module.exports = { locks: lazyLocks, lockOwner, holderOf, lockedAnswer, checkVersion, sameVersion, nextStamp, raceLost, staleAnswer, editorStamp, LOCKED_MESSAGE, lockedMessage, staleMessage };

// Item locks owned by a browser tab (clientId). One row per key in the Locks
// collection; the unique index on `key` makes acquire atomic: the conditional
// upsert matches only a free/expired row or the caller's own, so any other
// holder makes MongoDB raise a duplicate-key error (E11000).
const LOCK_TTL_MS = 120 * 1000;

const isDuplicateKey = (error) => error?.code === 11000;
// A stored key "<hallId>:<kind>:<id>" -> the hall and the key the screens know.
const HALL_KEY = /^([0-9a-f]{24}):(.+)$/;
const splitKey = (key) => { const m = HALL_KEY.exec(key); return m ? { hallId: m[1], key: m[2] } : { hallId: "", key }; };

// MongoDB reads an ObjectId in any letter case as the same record, so the
// 24-hex segments of a key are lowercased: report:ABC… and report:abc… are one lock.
const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const normalizeKey = (key) => String(key).split(":").map((part) => (OBJECT_ID.test(part) ? part.toLowerCase() : part)).join(":");

function createLocks({ model, hub, now = () => Date.now() }) {
  const at = (ms) => new Date(ms);
  const announce = (stored) => { const { hallId, key } = splitKey(stored); hub.broadcastStaff("lock", { key }, hallId); };
  const first = (res) => (res?.result || [])[0] || null;

  async function currentHolder(key) {
    key = normalizeKey(key);
    const row = first(await model.get({ key }));
    return row ? { name: row.name } : null;
  }

  async function acquire(key, owner) {
    key = normalizeKey(key);
    // Whether this tab already held the key (a refresh), so a one-shot caller
    // knows not to release a lock it did not create.
    const prior = first(await model.get({ key }));
    const created = !(prior && prior.clientId === owner.clientId && new Date(prior.expiresAt).getTime() >= now());
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const t = now();
      try {
        const res = await model.acquire(
          { key, $or: [{ expiresAt: { $lt: at(t) } }, { clientId: owner.clientId }] },
          {
            key,
            clientId: owner.clientId,
            userId: String(owner.userId ?? ""),
            name: String(owner.name ?? ""),
            acquiredAt: at(t),
            heartbeatAt: at(t),
            expiresAt: at(t + LOCK_TTL_MS),
          },
        );
        announce(key);
        return { ok: true, lock: res.result, created };
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
        const holder = await currentHolder(key);
        if (holder) return { ok: false, holder };
        // The holder vanished between the conflict and the read: try again.
      }
    }
    return { ok: false, holder: { name: "" } };
  }

  async function heartbeat(key, clientId) {
    key = normalizeKey(key);
    const t = now();
    const res = await model.updateExisting(
      { key, clientId },
      { heartbeatAt: at(t), expiresAt: at(t + LOCK_TTL_MS) },
    );
    return Boolean(res?.result);
  }

  async function release(key, clientId) {
    key = normalizeKey(key);
    const res = await model.delete({ key, clientId });
    if (res?.result?.deletedCount > 0) announce(key);
  }

  async function forceRelease(key) {
    key = normalizeKey(key);
    const res = await model.delete({ key });
    const removed = res?.result?.deletedCount > 0;
    if (removed) announce(key);
    return removed;
  }

  async function holderOf(key, clientId) {
    key = normalizeKey(key);
    const row = first(await model.get({ key }));
    if (!row || new Date(row.expiresAt).getTime() < now() || row.clientId === clientId) return null;
    return { name: row.name };
  }

  // One hall's locks: the stored key is "<hallId>:<kind>:<id>", so the same
  // item key is a different lock in each hall; the screens still get "<kind>:<id>".
  const forHall = (hallId) => {
    const hall = String(hallId);
    const own = (key) => `${hall}:${key}`;
    return {
      acquire: (key, owner) => acquire(own(key), owner),
      heartbeat: (key, clientId) => heartbeat(own(key), clientId),
      release: (key, clientId) => release(own(key), clientId),
      forceRelease: (key) => forceRelease(own(key)),
      holderOf: (key, clientId) => holderOf(own(key), clientId),
    };
  };

  return { acquire, heartbeat, release, forceRelease, holderOf, forHall };
}

module.exports = { createLocks, normalizeKey, LOCK_TTL_MS };

// In-memory stand-ins with the same contracts as booking.model, payment.model
// and dateSlots: unique bookingNumber/requestId, compare-and-set on updatedAt.
let seq = 0;
const oid = () => (++seq).toString(16).padStart(24, "0");
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const dup = (field) => Object.assign(new Error(`E11000 duplicate key ${field}`), { code: 11000, keyPattern: { [field]: 1 } });
const stampOf = (d) => (d ? new Date(d).getTime() : null);

function memoryBookings(rows = []) {
  const docs = rows.map((r) => ({ _id: oid(), createdAt: new Date(1), updatedAt: new Date(1), ...clone(r) }));
  const find = (id) => docs.find((d) => d._id === String(id));
  return {
    docs,
    async list() { return clone(docs); },
    async findById(id) { return clone(find(id)) || null; },
    async findByNumber(number) { return clone(docs.find((d) => d.bookingNumber === Number(number))) || null; },
    async findByRequestId(requestId) { return clone(docs.find((d) => d.requestId === requestId)) || null; },
    async create(data) {
      if (docs.some((d) => d.bookingNumber === data.bookingNumber)) throw dup("bookingNumber");
      if (data.requestId && docs.some((d) => d.requestId === data.requestId)) throw dup("requestId");
      const doc = { _id: oid(), ...clone(data) };
      docs.push(doc);
      return clone(doc);
    },
    async replace(id, current, patch) {
      const d = find(id);
      if (!d || stampOf(d.updatedAt) !== stampOf(current.updatedAt)) return null;
      Object.assign(d, clone(patch));
      return clone(d);
    },
    async remove(id) { const i = docs.findIndex((d) => d._id === String(id)); if (i >= 0) docs.splice(i, 1); return i >= 0; },
    async restore(doc) { if (find(doc._id)) throw dup("_id"); docs.push(clone(doc)); return true; },
    async takingTime(dates, exceptId) {
      return clone(docs.filter((d) => ["draft", "pending", "approved"].includes(d.status) && dates.includes(d.event?.date) && d._id !== String(exceptId)));
    },
  };
}

function memoryPayments(rows = []) {
  const docs = rows.map((r) => ({ _id: oid(), ...clone(r) }));
  return {
    docs,
    async listFor(bookingId) { return clone(docs.filter((p) => p.bookingId === String(bookingId))); },
    async list() { return clone(docs); },
    async listActive() { return clone(docs); },
    async create(data) { const doc = { _id: oid(), ...clone(data) }; docs.push(doc); return clone(doc); },
    async findById(id) { return clone(docs.find((p) => p._id === String(id))) || null; },
    async update(id, patch) { const d = docs.find((p) => p._id === String(id)); if (!d) return null; Object.assign(d, clone(patch)); return clone(d); },
    async remove(id) { const i = docs.findIndex((p) => p._id === String(id)); if (i >= 0) docs.splice(i, 1); return i >= 0; },
    async nextNumber(bookingId) { return Math.max(0, ...docs.filter((p) => p.bookingId === String(bookingId)).map((p) => p.paymentNumber || 0)) + 1; },
  };
}

// One holder per date at a time; a second hold waits until it is free.
function memorySlots() {
  const held = new Map();
  return {
    held,
    async hold(dates) {
      const keys = [...new Set(dates)].sort();
      for (;;) {
        if (keys.every((k) => !held.has(k))) break;
        await Promise.race(keys.filter((k) => held.has(k)).map((k) => held.get(k)));
      }
      let release;
      const done = new Promise((r) => { release = r; });
      keys.forEach((k) => held.set(k, done));
      return async () => { keys.forEach((k) => held.delete(k)); release(); };
    },
  };
}

module.exports = { memoryBookings, memoryPayments, memorySlots, oid };

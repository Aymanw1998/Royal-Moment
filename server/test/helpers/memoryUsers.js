// Test helper: an in-memory stand-in for Entities/Users/user.model's UserModelDef,
// with the same methods and the same atomic semantics (one write per call).
// Rows given here (not root) work in the test hall (testHall.js) as managers.
const { TEST_HALL } = require("./testHall");
function memoryUsers(rows = []) {
  const docs = rows.map((r, i) => ({ _id: r._id || `u${i + 1}`, ...(r.systemAdmin ? {} : { hallId: TEST_HALL, role: "manager" }), ...r }));
  let next = docs.length + 1;
  const copy = (d) => (d ? JSON.parse(JSON.stringify(d)) : null);
  const matches = (doc, filter) => Object.entries(filter).every(([k, v]) => String(doc[k] ?? "") === String(v ?? ""));
  const byId = (id) => docs.find((d) => String(d._id) === String(id)) || null;
  return {
    docs,
    async findOne(filter) { return copy(docs.find((d) => matches(d, filter)) || null); },
    async findById(id) { return copy(byId(id)); },
    async create(data) {
      // Like the unique indexes: tz, phone and email when present.
      for (const key of ["phone", "tz", "email"]) {
        if (data[key] && docs.some((d) => d[key] === data[key])) throw Object.assign(new Error("E11000 duplicate key"), { code: 11000, keyPattern: { [key]: 1 } });
      }
      const doc = { _id: String(next++).padStart(24, "0"), ...copy(data) };
      docs.push(doc);
      return copy(doc);
    },
    async update(id, patch) {
      const doc = byId(id);
      if (!doc) return null;
      Object.assign(doc, copy(patch));
      return copy(doc);
    },
    async list() { return docs.map(copy); },
    async countActive(filter = {}) { return docs.filter((d) => d.active === true && matches(d, filter)).length; },
    async unset(id, fields) {
      const doc = byId(id);
      if (!doc) return null;
      for (const field of fields) delete doc[field];
      return copy(doc);
    },
    async incrementFailures(id) {
      const doc = byId(id);
      if (!doc) return null;
      doc.failedLoginCount = (doc.failedLoginCount || 0) + 1;
      return copy(doc);
    },
    async addRefreshHash(id, hash, max) {
      const doc = byId(id);
      if (doc) doc.refreshHashes = [...(doc.refreshHashes || []), hash].slice(-max);
    },
    async dropRefreshHash(id, hash) {
      const doc = byId(id);
      if (doc) doc.refreshHashes = (doc.refreshHashes || []).filter((h) => h !== hash);
    },
  };
}

module.exports = { memoryUsers };

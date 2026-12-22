// Test helper: an in-memory stand-in for Entities/Halls/hall.model's HallModelDef.
function memoryHalls(rows = []) {
  const docs = rows.map((r, i) => ({ _id: r._id || String(i + 1).padStart(24, "a"), active: true, ...r }));
  let next = docs.length + 1;
  const copy = (d) => (d ? JSON.parse(JSON.stringify(d)) : null);
  const byId = (id) => docs.find((d) => String(d._id) === String(id)) || null;
  return {
    docs,
    async list() { return docs.map(copy); },
    async findById(id) { return copy(byId(id)); },
    async create(data) {
      const doc = { _id: String(next++).padStart(24, "b"), active: true, logoExt: "", logoVersion: 0, parentId: null, ...copy(data) };
      docs.push(doc);
      return copy(doc);
    },
    async update(id, patch) { const d = byId(id); if (!d) return null; Object.assign(d, copy(patch)); return copy(d); },
    async remove(id) { const i = docs.findIndex((d) => String(d._id) === String(id)); if (i < 0) return false; docs.splice(i, 1); return true; },
  };
}
module.exports = { memoryHalls };

// Test helper: an in-memory stand-in for Entities/api.js (the methods the
// hall-scoped models use), with the filter operators they use: equality,
// $in, $ne, $exists, $lt. `unique` lists, per collection, the field sets
// that must be unique (like a unique index): a duplicate throws code 11000.
let seq = 0;
const oid = () => (++seq).toString(16).padStart(24, "c");
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const get = (doc, path) => path.split(".").reduce((v, k) => (v == null ? v : v[k]), doc);
const test = (value, cond) => {
  if (cond && typeof cond === "object" && !Array.isArray(cond) && Object.keys(cond).some((k) => k.startsWith("$"))) {
    return Object.entries(cond).every(([op, arg]) => {
      if (op === "$in") return arg.map(String).includes(String(value));
      if (op === "$ne") return String(value) !== String(arg);
      if (op === "$exists") return (value !== undefined) === Boolean(arg);
      if (op === "$lt") return value < arg;
      throw new Error("memoryApi: unsupported operator " + op);
    });
  }
  return String(value) === String(cond);
};
const matches = (doc, filter = {}) => Object.entries(filter).every(([k, v]) => test(get(doc, k), v));

function memoryApi({ unique = {} } = {}) {
  const collections = new Map();
  const docsOf = (name) => { if (!collections.has(name)) collections.set(name, []); return collections.get(name); };
  const checkUnique = (name, doc, except) => {
    for (const fields of unique[name] || []) {
      if (docsOf(name).some((d) => d !== except && fields.every((f) => String(get(d, f)) === String(get(doc, f))))) {
        throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
      }
    }
  };
  return {
    collections,
    async create({ collection, data }) {
      const doc = { _id: oid(), ...clone(data) };
      checkUnique(collection, doc);
      docsOf(collection).push(doc);
      return { success: true, result: clone(doc) };
    },
    async read({ collection, filter }) {
      const result = clone(docsOf(collection).filter((d) => matches(d, filter)));
      return { success: true, result, count: result.length };
    },
    async update({ collection, filter, newData }) {
      let doc = docsOf(collection).find((d) => matches(d, filter));
      if (!doc) { doc = { _id: oid(), ...clone(filter) }; docsOf(collection).push(doc); }
      Object.assign(doc, clone(newData));
      return { success: true, result: clone(doc) };
    },
    async updateExisting({ collection, filter, newData }) {
      const doc = docsOf(collection).find((d) => matches(d, filter));
      if (!doc) return { success: true, result: null };
      const next = { ...doc, ...clone(newData) };
      checkUnique(collection, next, doc);
      Object.assign(doc, clone(newData));
      return { success: true, result: clone(doc) };
    },
    async updateMany({ collection, filter, newData }) {
      const hit = docsOf(collection).filter((d) => matches(d, filter));
      for (const d of hit) Object.assign(d, clone(newData));
      return { success: true, result: { modifiedCount: hit.length } };
    },
    async delete({ collection, filter }) {
      const docs = docsOf(collection);
      const i = docs.findIndex((d) => matches(d, filter));
      if (i >= 0) docs.splice(i, 1);
      return { success: true, result: { deletedCount: i >= 0 ? 1 : 0 } };
    },
  };
}

module.exports = { memoryApi };

// One hall's view of the data layer (Entities/api.js): every filter gets the
// hall's id, and every record created gets it, so a model built on it reads
// and writes that hall only. Without a hall it refuses, so a forgotten
// hall can never become "every hall".
const FILTERED = ["read", "readPage", "readSorted", "updateMany", "unsetMany", "update", "increment", "updateExisting", "push", "pushCapped", "pull", "acquireOne", "delete"];

function scopedApi(db, hallId) {
  const hall = String(hallId || "");
  if (!/^[0-9a-f]{24}$/i.test(hall)) throw new Error("scopedApi: a hall is required");
  const scoped = { hallId: hall };
  for (const name of FILTERED) {
    if (typeof db[name] === "function") scoped[name] = (args) => db[name]({ ...args, filter: { ...(args.filter || {}), hallId: hall } });
  }
  // update() may create the record (an upsert): the hall is in its filter, so it is stamped too.
  scoped.create = (args) => db.create({ ...args, data: { ...args.data, hallId: hall } });
  return scoped;
}

module.exports = { scopedApi };

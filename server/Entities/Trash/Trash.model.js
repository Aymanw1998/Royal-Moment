const api = require("../api");

// The recycle bin: a deleted record is kept here 30 days, then deleted for
// good (services/recycleBin.js). The record leaves its own collection at once,
// so every list, search and count stays as it was; restoring puts it back
// with the same _id.
//
// Shape: kind (registered in services/recycleBin.js), refId (the record's _id),
//   label, data (the record as it was), extras (what went with it, per kind),
//   deletedAt (Date), deletedBy ({ tz, name }).
const KEEP_DAYS = 30;

const { scopedApi } = require("../hallScope");

const store = { dbName: process.env.DB_NAME || "royal_moment", collection: "recycle_bin" };

// Each entry carries its hall (hallId); forHall(hallId) for one hall, the
// model itself (every hall) for the daily purge.
function createTrashModel(db = api) {
  return {
    ...store,
    forHall: (hallId) => createTrashModel(scopedApi(db, hallId)),
    create: (data) => db.create({ ...store, data }),
    get: (filter = {}) => db.read({ ...store, filter }),
    delete: (filter) => db.delete({ ...store, filter }),
  };
}

const TrashModelDef = createTrashModel();

module.exports = { TrashModelDef, createTrashModel, KEEP_DAYS };

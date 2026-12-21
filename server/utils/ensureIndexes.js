// api.js never creates indexes, so each model lists its own and server.js
// creates them at startup. An index is { key, options? }; options go straight
// to MongoDB (e.g. { unique: true } or a TTL: { expireAfterSeconds: 60 }).
// An index that exists with other options (e.g. tz: unique, now unique only
// when present) is dropped and created again with the new ones.
const OPTIONS_CHANGED = new Set([85, 86]); // IndexOptionsConflict, IndexKeySpecsConflict
const indexName = (key, options) => options.name || Object.entries(key).map(([k, v]) => `${k}_${v}`).join("_");

async function ensureIndexes(collection, indexes) {
  for (const { key, options = {} } of indexes) {
    try {
      await collection.createIndex(key, options);
    } catch (err) {
      if (!OPTIONS_CHANGED.has(err?.code)) throw err;
      await collection.dropIndex(indexName(key, options));
      await collection.createIndex(key, options);
    }
  }
}

// The raw MongoDB collection behind an api.js model definition.
function collectionOf(modelDef) {
  return require("mongoose").connection
    .useDb(modelDef.dbName, { useCache: true })
    .collection(modelDef.collection);
}

module.exports = { ensureIndexes, collectionOf };

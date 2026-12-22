// The schemas never create indexes (autoIndex is off), so each model lists its own and server.js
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
      const name = indexName(key, options);
      const old = (await collection.indexes()).find((index) => index.name === name);
      await collection.dropIndex(name);
      try {
        await collection.createIndex(key, options);
      } catch (createErr) {
        // Never leave the collection without the index: put the old one back.
        if (old) {
          const { v, key: oldKey, ns, ...oldOptions } = old; // eslint-disable-line no-unused-vars
          await collection.createIndex(oldKey, oldOptions);
        }
        throw createErr;
      }
    }
  }
}

// The raw MongoDB collection of { dbName, collection } (for a collection with no model).
function collectionOf(modelDef) {
  return require("mongoose").connection
    .useDb(modelDef.dbName, { useCache: true })
    .collection(modelDef.collection);
}

module.exports = { ensureIndexes, collectionOf };

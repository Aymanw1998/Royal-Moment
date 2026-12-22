// The base of every entity model: a Mongoose model on the system's database
// (DB_NAME, set when server.js connects), and the helpers the models share.
//
// Every schema is strict (a field it does not declare is not stored) and has
// no __v, so the stored documents keep the shape they had. Indexes are made
// by server.js at startup (utils/ensureIndexes), not by Mongoose.
const mongoose = require("mongoose");

const HEX_ID = /^[0-9a-f]{24}$/i;
const isId = (value) => typeof value === "string" && HEX_ID.test(value);

// modelFor(name, schema, collection): the model, made once (a module loaded
// again gets the same one).
function modelFor(name, schema, collection) {
  if (mongoose.models[name]) return mongoose.models[name];
  schema.set("versionKey", false);
  schema.set("autoIndex", false);
  schema.set("minimize", false);
  return mongoose.model(name, schema, collection);
}

// A document as the routes use it: a plain object with _id as a string.
function plain(doc) {
  if (!doc) return doc ?? null;
  const obj = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  if (obj._id != null) obj._id = String(obj._id);
  return obj;
}
const plainAll = (docs) => docs.map(plain);

// The filter of one hall's records. Without a valid hall it throws, so a
// forgotten hall can never become "every hall".
function hallFilter(hallId) {
  if (!isId(hallId)) throw new Error("a hall is required");
  return { hallId: String(hallId) };
}

module.exports = { mongoose, modelFor, plain, plainAll, hallFilter, isId };

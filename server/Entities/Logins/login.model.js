// Every sign-in with an ID number and password, of every user of the system:
// who, when, from where and how it ended. Kept one year, then removed by
// itself. What was typed is never kept, and an ID number that belongs to no
// user leaves no record.
const { mongoose, modelFor, plainAll } = require("../db");
const { ensureIndexes } = require("../../utils/ensureIndexes");

const KEEP_DAYS = 365;
const RESULTS = ["ok", "wrong_password", "locked", "hall_inactive", "inactive"];
const loginSchema = new mongoose.Schema({
  at: { type: Date, required: true },
  day: { type: String, required: true }, // in Israel
  userId: { type: String, required: true },
  name: { type: String },
  role: { type: String }, // root | manager | employee
  hallId: { type: String },
  hallName: { type: String },
  result: { type: String, required: true, enum: RESULTS },
  ip: { type: String },
  device: { type: String },
  site: { type: String },
});
const Login = modelFor("Login", loginSchema, "login_history");

const LoginModelDef = {
  async add(entry) { await Login.create(entry); },
  async page(filter, { page, pageSize }) {
    const [rows, total] = await Promise.all([
      Login.find(filter).sort({ at: -1, _id: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
      Login.countDocuments(filter),
    ]);
    return { rows: plainAll(rows), total };
  },
};
const ensureLoginIndexes = () => ensureIndexes(Login.collection, [
  { key: { at: 1 }, options: { expireAfterSeconds: KEEP_DAYS * 24 * 60 * 60 } },
  { key: { hallId: 1, at: -1 } },
]);

module.exports = { Login, LoginModelDef, ensureLoginIndexes, RESULTS };

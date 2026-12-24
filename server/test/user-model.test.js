// The users model (Entities/Users/user.model.js) on a real MongoDB.
const test = require("node:test");
const assert = require("node:assert/strict");
const { useTestDb } = require("./helpers/testDb");
const { UserModelDef, User, ensureUserIndexes } = require("../Entities/Users/user.model");

const db = useTestDb(test);
const H = "a".repeat(24);

test("a new user: the defaults, the names stored as firstname/lastname and read back as firstName/lastName; unknown fields dropped", async (t) => {
  if (!db.available(t)) return;
  const made = await UserModelDef.create({ tz: "000000018", firstName: "דנה", lastName: "כהן", phone: "0501234567", email: "", password: "hash", active: true,
    passwordChangedAt: new Date(), notify: { push: true, emailOff: false }, hallId: H, role: "employee", hacker: true });
  assert.equal(typeof made._id, "string");
  assert.equal(made.firstName, "דנה");
  assert.equal(made.lastName, "כהן");
  assert.equal(made.credentialVersion, 0);
  assert.equal(made.failedLoginCount, 0);
  assert.equal(made.lockedAt, null);
  assert.deepEqual(made.refreshHashes, []);
  const stored = await db.raw("users").findOne({ _id: User.castObject({ _id: made._id })._id });
  assert.equal(stored.firstname, "דנה");
  assert.equal("firstName" in stored, false);
  assert.equal("hacker" in stored, false);
  await assert.rejects(UserModelDef.create({ firstName: "x", role: "boss" }), /role/);
});

test("find, update (only an existing user), list, count, failures and sessions", async (t) => {
  if (!db.available(t)) return;
  await db.clear();
  await ensureUserIndexes(User.collection);
  const u = await UserModelDef.create({ tz: "000000026", firstName: "א", phone: "0521111111", hallId: H, role: "manager", active: true });
  await UserModelDef.create({ tz: "000000034", firstName: "ב", hallId: H, role: "employee", active: false });
  assert.equal((await UserModelDef.findOne({ tz: "000000026" })).firstName, "א");
  assert.equal(await UserModelDef.findById("nope"), null);
  assert.equal(await UserModelDef.findById({ $ne: null }), null);
  const saved = await UserModelDef.update(u._id, { lastName: "ג", preferences: { mode: "dark" }, passwordReset: { codeHash: "h", expiresAt: new Date(), attempts: 0 }, birth_date: null });
  assert.equal(saved.lastName, "ג");
  assert.deepEqual(saved.preferences, { mode: "dark" });
  assert.equal(saved.passwordReset.attempts, 0);
  assert.equal(await UserModelDef.update("c".repeat(24), { firstName: "x" }), null);
  assert.equal((await UserModelDef.list()).length, 2);
  assert.equal(await UserModelDef.countActive({ hallId: H }), 1);
  assert.equal((await UserModelDef.incrementFailures(u._id)).failedLoginCount, 1);
  assert.equal((await UserModelDef.incrementFailures(u._id)).failedLoginCount, 2);
  for (const h of ["h1", "h2", "h3"]) await UserModelDef.addRefreshHash(u._id, h, 2);
  assert.deepEqual((await UserModelDef.findById(u._id)).refreshHashes, ["h2", "h3"]);
  await UserModelDef.dropRefreshHash(u._id, "h2");
  assert.deepEqual((await UserModelDef.findById(u._id)).refreshHashes, ["h3"]);
  await assert.rejects(UserModelDef.create({ tz: "000000026", firstName: "שוב" }), (e) => e.code === 11000);
  await UserModelDef.create({ tz: "", firstName: "בלי ת.ז." });
  await UserModelDef.create({ tz: "", firstName: "גם בלי" });
});

test("a user stored before the schema with lastName only in the new style is read whole", async (t) => {
  if (!db.available(t)) return;
  const { insertedId } = await db.raw("users").insertOne({ firstName: "ישן", lastName: "סגנון", extraOld: 1 });
  const user = await UserModelDef.findById(String(insertedId));
  assert.equal(user.firstName, "ישן");
  assert.equal(user.lastName, "סגנון");
  assert.equal(user.extraOld, 1);
});

// /api/users: the users of the hall in effect, managed by its manager (here
// every row is a manager of the test's hall) or by root inside the hall.
// The real server on a real test database (helpers/app).
const assert = require("node:assert/strict");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const { useApp } = require("./helpers/app");
const { User, UserModelDef } = require("../Entities/Users/user.model");

const app = useApp(test);
const hub = require("../services/liveHub");

const ID = (n) => String(n).repeat(24);
const hash = bcrypt.hashSync("Old-Password-1", 4);
const row = (n, extra = {}) => ({ _id: ID(n), phone: `+9725${String(n).repeat(8)}`, firstName: `שם${n}`, lastName: "כהן", email: "", password: hash, active: true, credentialVersion: 0, refreshHashes: ["h"], ...extra });
const NEW_USER = { tz: "000000018", firstName: "יוסי", lastName: "לוי", phone: "052-765-4321", password: "Strong-Pass-1" };

// The rows are stored as users of a new hall (root rows: of none); each test
// starts from an empty users collection.
async function startApp(rows = [row(1), row(2)]) {
  await User.deleteMany({});
  const hall = await app.hall();
  for (const { firstName, lastName, ...r } of rows) {
    await User.collection.insertOne({
      ...(r.systemAdmin ? {} : { hallId: hall._id, role: "manager" }), ...r,
      _id: new (require("mongoose").Types.ObjectId)(r._id), firstname: firstName, lastname: lastName,
    });
  }
  const changes = [];
  app.swap(hub, "notifyChange", (entity, id) => changes.push([entity, id]));
  const call = async (method, path = "", { body, as = 1 } = {}) => {
    const caller = as ? await UserModelDef.findById(ID(as)) : null;
    return app.call(method, "/api/users" + path, { as: caller ? app.tokenOf(caller) : undefined, hall, body: method === "GET" ? undefined : body });
  };
  const server = { close() {} };
  return { server, call, changes };
}
const doc = (n) => UserModelDef.findById(ID(n));
const setUser = (n, patch) => UserModelDef.update(ID(n), patch);
const hallUsers = async () => (await UserModelDef.list()).filter((u) => !u.systemAdmin);

test("not signed in → 401 on every route", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp();
  try {
    for (const [method, path] of [["GET", ""], ["POST", ""], ["GET", `/${ID(2)}`], ["PUT", `/${ID(2)}`], ["PUT", `/${ID(2)}/password`]]) {
      assert.equal((await call(method, path, { as: 0, body: {} })).status, 401, `${method} ${path}`);
    }
  } finally { server.close(); }
});

test("list: every user, by name, without passwords or sessions", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp([row(2, { firstName: "תמר" }), row(1, { firstName: "אבי" })]);
  try {
    const res = await call("GET");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.users.map((u) => u.firstName), ["אבי", "תמר"]);
    for (const u of res.body.users) {
      assert.deepEqual(Object.keys(u).sort(), ["active", "birth_date", "city", "createdAt", "email", "firstName", "gender", "id", "lastName", "phone", "role", "street", "tz"]);
    }
  } finally { server.close(); }
});

test("get one: 200, and a malformed or unknown id → 404", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp();
  try {
    assert.equal((await call("GET", `/${ID(2)}`)).body.user.firstName, "שם2");
    assert.equal((await call("GET", "/nope")).status, 404);
    assert.equal((await call("GET", `/${ID(9)}`)).status, 404);
  } finally { server.close(); }
});

test("create: an active user with a bcrypt password; the phone is normalized", async (t) => {
  if (!app.available(t)) return;
  const { server, call, changes } = await startApp();
  try {
    const res = await call("POST", "", { body: NEW_USER });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.phone, "+972527654321");
    assert.equal(res.body.user.active, true);
    assert.equal("password" in res.body.user, false);
    const saved = await UserModelDef.findOne({ phone: "+972527654321" });
    assert.equal(await bcrypt.compare(NEW_USER.password, saved.password), true);
    assert.equal(saved.tz, NEW_USER.tz);
    assert.deepEqual(changes, [["user", res.body.user.id]]);
  } finally { server.close(); }
});

test("create: missing or bad fields → 400 with the field and a Hebrew message", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp();
  try {
    const cases = [
      [{ tz: "" }, "tz"], [{ tz: undefined }, "tz"], [{ birth_date: "1999-02-29" }, "birth_date"], [{ phone: "123" }, "phone"],
      [{ tz: "123456789" }, "tz"], [{ tz: "000000000" }, "tz"], [{ email: "x@" }, "email"], [{ password: "short" }, "password"], [{ firstName: "א".repeat(61) }, "firstName"],
      [{ firstName: " " }, "firstName"], [{ firstName: undefined }, "firstName"], [{ lastName: "" }, "lastName"], [{ lastName: undefined }, "lastName"],
    ];
    for (const [patch, field] of cases) {
      const res = await call("POST", "", { body: { ...NEW_USER, ...patch } });
      assert.equal(res.status, 400, JSON.stringify(patch));
      assert.equal(res.body.field, field);
      assert.match(res.body.message, /[א-ת]/);
    }
    assert.equal((await hallUsers()).length, 2);
  } finally { server.close(); }
});

test("create or edit to another user's phone, ID number or email → 409, in any form", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp([row(1), row(2, { tz: "123456782", email: "b@example.com" })]);
  try {
    const phone2 = "05" + "2".repeat(8);
    const dashed = `${phone2.slice(0, 3)}-${phone2.slice(3)}`;
    assert.deepEqual((await call("POST", "", { body: { ...NEW_USER, phone: dashed } })).body.code, "PHONE_TAKEN");
    assert.equal((await call("POST", "", { body: { ...NEW_USER, tz: "12345678-2" } })).body.code, "TZ_TAKEN");
    assert.equal((await call("POST", "", { body: { ...NEW_USER, email: "B@example.com" } })).body.code, "EMAIL_TAKEN");
    const edit = await call("PUT", `/${ID(1)}`, { body: { phone: `+972${phone2.slice(1)}` } });
    assert.equal(edit.status, 409);
    assert.equal(edit.body.message, "מספר הטלפון כבר רשום אצל משתמש אחר");
    assert.equal((await call("PUT", `/${ID(2)}`, { body: { phone: dashed } })).status, 200, "a user's own phone is not a conflict");
  } finally { server.close(); }
});

test("edit: name, phone, ID number and email change; cannot remove the ID number", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp([row(1), row(2, { tz: "123456782" })]);
  try {
    const res = await call("PUT", `/${ID(2)}`, { body: { firstName: " רונית ", phone: "054-111-2222", tz: "000000018", email: "R@Example.com" } });
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.user.firstName, res.body.user.phone, res.body.user.tz, res.body.user.email], ["רונית", "+972541112222", "000000018", "r@example.com"]);
    const saved = (await doc(2));
    assert.equal(saved.tz, "000000018");
    assert.equal((await call("PUT", "/" + ID(2), { body: { tz: "" } })).status, 400);
    assert.equal((await call("PUT", `/${ID(9)}`, { body: { firstName: "x" } })).status, 404);
    assert.equal((await call("PUT", `/${ID(2)}`, { body: { phone: "bad" } })).status, 400);
  } finally { server.close(); }
});

test("deactivate: not yourself, and never the last active user", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp([row(1), row(2), row(3, { active: false })]);
  try {
    const self = await call("PUT", `/${ID(1)}`, { body: { active: false } });
    assert.equal(self.status, 409);
    assert.equal(self.body.code, "SELF_DEACTIVATE");
    assert.equal(self.body.message, "אי אפשר להשבית את המשתמש שלך");

    const other = await call("PUT", `/${ID(2)}`, { body: { active: false } });
    assert.equal(other.status, 200);
    const saved = (await doc(2));
    assert.equal(saved.active, false);
    assert.equal(saved.credentialVersion, 1, "the user's tokens end");
    assert.deepEqual(saved.refreshHashes, [], "and every device is signed out");

    // A deactivated user cannot act, so user 1 is now the only active one.
    await setUser(3, { active: true });
    await setUser(1, { active: false });
    const last = await call("PUT", `/${ID(3)}`, { body: { active: false }, as: 3 });
    assert.equal(last.body.code, "SELF_DEACTIVATE");
    assert.equal((await call("PUT", `/${ID(1)}`, { body: { active: true }, as: 3 })).status, 200, "reactivating is allowed");
  } finally { server.close(); }
});

test("a caller deactivated meanwhile is refused before anything changes", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp([row(1), row(2)]);
  try {
    await setUser(1, { active: false });
    assert.equal((await call("PUT", `/${ID(2)}`, { body: { active: false } })).status, 401);
    assert.equal((await doc(2)).active, true);
  } finally { server.close(); }
});

test("LAST_ACTIVE when deactivating would leave no active user", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp([row(1), row(2)]);
  try {
    // Simulate the count seeing only the target as active (the caller was counted out by a race).
    app.swap(UserModelDef, "countActive", async () => 1);
    const res = await call("PUT", `/${ID(2)}`, { body: { active: false } });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, "LAST_ACTIVE");
    assert.equal(res.body.message, "חייב להישאר לפחות משתמש פעיל אחד");
  } finally { server.close(); }
});

test("set password: a new bcrypt hash, sessions end, the lock is cleared", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp([row(1), row(2, { failedLoginCount: 5, lockedAt: new Date().toISOString() })]);
  try {
    assert.equal((await call("PUT", `/${ID(2)}/password`, { body: { password: "short" } })).status, 400);
    const res = await call("PUT", `/${ID(2)}/password`, { body: { password: "Brand-New-Pass-2" } });
    assert.equal(res.status, 200);
    const saved = (await doc(2));
    assert.equal(await bcrypt.compare("Brand-New-Pass-2", saved.password), true);
    assert.equal(saved.credentialVersion, 1);
    assert.deepEqual(saved.refreshHashes, []);
    assert.equal(saved.failedLoginCount, 0);
    assert.equal(saved.lockedAt, null);
    assert.equal((await call("PUT", `/${ID(9)}/password`, { body: { password: "Brand-New-Pass-2" } })).status, 404);
  } finally { server.close(); }
});

test("two managers deactivating each other at once: one stays active", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp([row(1), row(2)]);
  // Both requests read the count before either one writes.
  const count = UserModelDef.countActive.bind(UserModelDef);
  let waiting = [];
  app.swap(UserModelDef, "countActive", async (...args) => {
    const n = await count(...args);
    if (waiting) {
      await new Promise((resolve) => { waiting.push(resolve); if (waiting.length === 2) { waiting.forEach((r) => r()); waiting = null; } });
    }
    return n;
  });
  try {
    const [a, b] = await Promise.all([
      call("PUT", `/${ID(2)}`, { as: 1, body: { active: false } }),
      call("PUT", `/${ID(1)}`, { as: 2, body: { active: false } }),
    ]);
    // Whatever the order, nobody is left without an active user, and a refusal says why.
    assert.ok((await hallUsers()).filter((d) => d.active === true).length >= 1);
    for (const res of [a, b]) {
      if (res.status !== 200) assert.deepEqual([res.status, res.body.code], [409, "LAST_ACTIVE"]);
    }
    // A refused deactivation changes nothing: the user keeps their sessions.
    for (const doc of (await hallUsers()).filter((d) => d.active === true)) assert.deepEqual([doc.credentialVersion, doc.refreshHashes], [0, ["h"]]);
  } finally { server.close(); }
});

test("ID, full name and password are mandatory (a name cannot be emptied later), the other fields round trip", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp();
  t.after(() => server.close());
  const created = await call("POST", "", { body: { tz: "123456782", firstName: "דנה", lastName: "לוי", password: "Strong-Pass-1" } });
  assert.equal(created.status, 201);
  const path = "/" + created.body.user.id;
  const profile = { birth_date: "2000-02-29", gender: "ذكر", street: "הרצל 1", city: "רמלה" };
  assert.equal((await call("PUT", path, { body: profile })).status, 200);
  const emptied = await call("PUT", path, { body: { lastName: "" } });
  assert.deepEqual([emptied.status, emptied.body.field, emptied.body.message], [400, "lastName", "יש להזין שם משפחה"]);
  const { body: { user } } = await call("GET", path);
  for (const [key, value] of Object.entries(profile)) assert.equal(user[key], value);
});

test("the root user (systemAdmin) is not listed and cannot be opened, edited or given a password; it can manage the others", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp([row(1, { systemAdmin: true, firstName: "שורש" }), row(2), row(3)]);
  try {
    const list = await call("GET", "", { as: 2 });
    assert.deepEqual(list.body.users.map((u) => u.id).sort(), [ID(2), ID(3)]);
    assert.equal((await call("GET", `/${ID(1)}`, { as: 2 })).status, 404);
    assert.equal((await call("PUT", `/${ID(1)}`, { as: 2, body: { active: false } })).status, 404);
    assert.equal((await call("PUT", `/${ID(1)}/password`, { as: 2, body: { password: "Strong-Pass-9" } })).status, 404);
    assert.equal((await call("GET", "", { as: 1 })).body.users.length, 2, "not even to itself");
    const made = await call("POST", "", { as: 1, body: NEW_USER });
    assert.equal(made.status, 201, "the root user adds a responsible manager");
    assert.equal((await call("POST", "", { as: 2, body: { ...NEW_USER, tz: "000000026", phone: "052-765-4322" } })).status, 201, "and so does a manager");
  } finally { server.close(); }
});

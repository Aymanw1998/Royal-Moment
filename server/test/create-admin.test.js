// scripts/createAdminUser.js: the first user, from the command line.
const assert = require("node:assert/strict");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const { createAdminUser } = require("../scripts/createAdminUser");
const { useApp } = require("./helpers/app");
const { User, UserModelDef } = require("../Entities/Users/user.model");

const app = useApp(test);
// The stored users, as the routes see them (oldest first); a new empty table each test.
const stored = async () => (await User.find({}).sort({ _id: 1 }).lean()).map((u) => ({ ...u, firstName: u.firstname }));
async function memoryless(rows = []) {
  await User.deleteMany({});
  await app.putUsers(rows);
  return UserModelDef;
}

const good = { firstName: " דנה ", lastName: "כהן", phone: "050-123-4567", tz: "123456782", email: "", password: "Correct-Horse-1", confirm: "Correct-Horse-1" };

test("an active user with a bcrypt password and ID number", async (t) => {
  if (!app.available(t)) return;
  const users = await memoryless();
  const result = await createAdminUser({ users, input: good });
  assert.equal(result.ok, true);
  const [row] = await stored();
  assert.equal(row.phone, "+972501234567");
  assert.equal(row.firstName, "דנה");
  assert.equal(row.tz, "123456782");
  assert.equal(row.email, "");
  assert.equal(row.active, true);
  assert.equal(row.credentialVersion, 0);
  assert.deepEqual(row.notify, { push: true, emailOff: false });
  assert.notEqual(row.password, good.password);
  assert.equal(await bcrypt.compare(good.password, row.password), true);
});

test("ID number and email are normalized", async (t) => {
  if (!app.available(t)) return;
  const users = await memoryless();
  assert.equal((await createAdminUser({ users, input: { ...good, tz: "00000018", email: " Dana@Example.com " } })).ok, true);
  const [row] = await stored();
  assert.equal(row.tz, "000000018");
  assert.equal(row.email, "dana@example.com");
});

test("refuses bad input with a Hebrew message and creates nothing", async (t) => {
  if (!app.available(t)) return;
  const users = await memoryless();
  const cases = [
    [{ tz: "" }, /תעודת זהות/],
    [{ phone: "0401234567" }, /טלפון/],
    [{ tz: "123456789" }, /תעודת זהות/],
    [{ email: "not-an-email" }, /אימייל/],
    [{ password: "short", confirm: "short" }, /8 תווים/],
    [{ confirm: "Different-1" }, /אינן תואמות/],
  ];
  for (const [patch, message] of cases) {
    const result = await createAdminUser({ users, input: { ...good, ...patch } });
    assert.equal(result.ok, false, JSON.stringify(patch));
    assert.match(result.message, message);
  }
  assert.equal((await stored()).length, 0);
});

test("a phone, ID number or email that already exists is refused", async (t) => {
  if (!app.available(t)) return;
  const users = await memoryless([{ phone: "+972501234567", tz: "123456782", email: "d@example.com", active: true }]);
  for (const [patch, code] of [[{}, "PHONE_TAKEN"], [{ phone: "0521111111", tz: "12345678-2" }, "TZ_TAKEN"], [{ phone: "0521111111", tz: "000000018", email: "D@example.com" }, "EMAIL_TAKEN"]]) {
    const result = await createAdminUser({ users, input: { ...good, ...patch } });
    assert.equal(result.ok, false);
    assert.equal(result.code, code);
    assert.match(result.message, /כבר רשו/);
  }
  assert.equal((await stored()).length, 1);
});

test("the CLI connects through config/db, like the server (DNS_SERVERS, DB_NAME)", () => {
  const source = require("fs").readFileSync(require("path").join(__dirname, "..", "scripts", "createAdminUser.js"), "utf8");
  assert.match(source, /require\("\.\.\/config\/db"\)/);
  assert.doesNotMatch(source, /mongoose\.connect\(/);
});

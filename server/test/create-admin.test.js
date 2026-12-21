// scripts/createAdminUser.js: the first user, from the command line.
const assert = require("node:assert/strict");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const { createAdminUser } = require("../scripts/createAdminUser");
const { memoryUsers } = require("./helpers/memoryUsers");

const good = { firstName: " דנה ", lastName: "כהן", phone: "050-123-4567", tz: "", email: "", password: "Correct-Horse-1", confirm: "Correct-Horse-1" };

test("name, phone and password are enough: an active user with a bcrypt password and no ID number", async () => {
  const users = memoryUsers();
  const result = await createAdminUser({ users, input: good });
  assert.equal(result.ok, true);
  const [row] = users.docs;
  assert.equal(row.phone, "0501234567");
  assert.equal(row.firstName, "דנה");
  assert.equal("tz" in row, false, "no ID number field when none was given");
  assert.equal(row.email, "");
  assert.equal(row.active, true);
  assert.equal(row.credentialVersion, 0);
  assert.deepEqual(row.notify, { push: true, email: false });
  assert.notEqual(row.password, good.password);
  assert.equal(await bcrypt.compare(good.password, row.password), true);
});

test("an ID number and an email may be given; they are normalized", async () => {
  const users = memoryUsers();
  assert.equal((await createAdminUser({ users, input: { ...good, tz: "00000018", email: " Dana@Example.com " } })).ok, true);
  assert.equal(users.docs[0].tz, "000000018");
  assert.equal(users.docs[0].email, "dana@example.com");
});

test("refuses bad input with a Hebrew message and creates nothing", async () => {
  const users = memoryUsers();
  const cases = [
    [{ firstName: "" }, /שם פרטי/],
    [{ lastName: "" }, /שם משפחה/],
    [{ phone: "" }, /טלפון/],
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
  assert.equal(users.docs.length, 0);
});

test("a phone, ID number or email that already exists is refused", async () => {
  const users = memoryUsers([{ phone: "0501234567", tz: "123456782", email: "d@example.com", active: true }]);
  for (const [patch, code] of [[{}, "PHONE_TAKEN"], [{ phone: "0521111111", tz: "12345678-2" }, "TZ_TAKEN"], [{ phone: "0521111111", email: "D@example.com" }, "EMAIL_TAKEN"]]) {
    const result = await createAdminUser({ users, input: { ...good, ...patch } });
    assert.equal(result.ok, false);
    assert.equal(result.code, code);
    assert.match(result.message, /כבר רשו/);
  }
  assert.equal(users.docs.length, 1);
});

test("the CLI connects through config/db, like the server (DNS_SERVERS, DB_NAME)", () => {
  const source = require("fs").readFileSync(require("path").join(__dirname, "..", "scripts", "createAdminUser.js"), "utf8");
  assert.match(source, /require\("\.\.\/config\/db"\)/);
  assert.doesNotMatch(source, /mongoose\.connect\(/);
});

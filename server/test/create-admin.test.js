// scripts/createAdminUser.js: the first user, from the command line.
const assert = require("node:assert/strict");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const { createAdminUser } = require("../scripts/createAdminUser");
const { memoryUsers } = require("./helpers/memoryUsers");

const good = { firstName: " דנה ", lastName: "כהן", tz: "12345678-2", email: " Dana@Example.com ", password: "Correct-Horse-1", confirm: "Correct-Horse-1" };

test("creates an active user with a bcrypt password, a 9-digit ID number and a lower-case email", async () => {
  const users = memoryUsers();
  const result = await createAdminUser({ users, input: good });
  assert.equal(result.ok, true);
  const [row] = users.docs;
  assert.equal(row.tz, "123456782");
  assert.equal(row.firstName, "דנה");
  assert.equal(row.email, "dana@example.com");
  assert.equal(row.active, true);
  assert.equal(row.credentialVersion, 0);
  assert.notEqual(row.password, good.password);
  assert.equal(await bcrypt.compare(good.password, row.password), true);
});

test("an ID number without its leading zeros is stored padded to 9 digits", async () => {
  const users = memoryUsers();
  assert.equal((await createAdminUser({ users, input: { ...good, tz: "18" } })).ok, false, "too short");
  assert.equal((await createAdminUser({ users, input: { ...good, tz: "00000018" } })).ok, true);
  assert.equal(users.docs[0].tz, "000000018");
});

test("refuses bad input with a Hebrew message and creates nothing", async () => {
  const users = memoryUsers();
  const cases = [
    [{ firstName: "" }, /שם פרטי/],
    [{ lastName: "" }, /שם משפחה/],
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

test("email is optional", async () => {
  const users = memoryUsers();
  assert.equal((await createAdminUser({ users, input: { ...good, email: "" } })).ok, true);
  assert.equal(users.docs[0].email, "");
});

test("an ID number that already exists is refused", async () => {
  const users = memoryUsers([{ tz: "123456782", active: true }]);
  const result = await createAdminUser({ users, input: good });
  assert.equal(result.ok, false);
  assert.equal(result.code, "EXISTS");
  assert.match(result.message, /כבר קיים/);
  assert.equal(users.docs.length, 1);
});

test("the CLI connects through config/db, like the server (DNS_SERVERS, DB_NAME)", () => {
  const source = require("fs").readFileSync(require("path").join(__dirname, "..", "scripts", "createAdminUser.js"), "utf8");
  assert.match(source, /require\("\.\.\/config\/db"\)/);
  assert.doesNotMatch(source, /mongoose\.connect\(/);
});

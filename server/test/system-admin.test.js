const assert = require("node:assert/strict");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const { memoryUsers } = require("./helpers/memoryUsers");
const { bootstrapSystemAdmin } = require("../services/systemAdmin");

const env = {
  SYSTEM_ADMIN_TZ: "000000000", SYSTEM_ADMIN_PASSWORD: "Test-Pass-1",
  SYSTEM_ADMIN_GENDER: "ذكر", SYSTEM_ADMIN_CITY: "Ramla", SYSTEM_ADMIN_PHONE: "+9720501234567",
};

test("concurrent starts create one system admin and leave legacy users alone", async () => {
  const users = memoryUsers([{ phone: "0509999999" }]);
  const results = await Promise.all([bootstrapSystemAdmin(users, env), bootstrapSystemAdmin(users, env)]);
  assert.equal(results.filter(Boolean).length, 1);
  const admin = users.docs[1];
  assert.equal(admin.tz, env.SYSTEM_ADMIN_TZ);
  assert.equal(admin.city, "Ramla");
  assert.equal(admin.gender, "ذكر");
  assert.equal(admin.phone, "0501234567");
  assert.ok(await bcrypt.compare(env.SYSTEM_ADMIN_PASSWORD, admin.password));
  Object.assign(admin, { active: false, password: "changed", tz: "123456782" });
  assert.equal(await bootstrapSystemAdmin(users, env), false);
  assert.equal(admin.password, "changed");
  assert.equal(admin.active, false);
  assert.equal(users.docs.length, 2);
});

test("unconfigured startup, invalid configuration and existing accounts", async () => {
  const users = memoryUsers();
  assert.equal(await bootstrapSystemAdmin(users, {}), false);
  await assert.rejects(bootstrapSystemAdmin(users, { ...env, SYSTEM_ADMIN_PASSWORD: "123" }), /WEAK_PASSWORD/);
  assert.equal(users.docs.length, 0);
  const existing = memoryUsers([{ tz: env.SYSTEM_ADMIN_TZ, active: false }]);
  assert.equal(await bootstrapSystemAdmin(existing, env), false);
  assert.equal(existing.docs[0].active, false);
});

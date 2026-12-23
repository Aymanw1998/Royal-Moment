const assert = require("node:assert/strict");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const { useApp } = require("./helpers/app");
const { User, UserModelDef } = require("../Entities/Users/user.model");
const { bootstrapSystemAdmin } = require("../services/systemAdmin");

const env = {
  SYSTEM_ADMIN_TZ: "000000000", SYSTEM_ADMIN_PASSWORD: "Test-Pass-1",
  SYSTEM_ADMIN_GENDER: "ذكر", SYSTEM_ADMIN_CITY: "Ramla", SYSTEM_ADMIN_PHONE: "+9720501234567",
};
const app = useApp(test);
const stored = async () => User.find({}).sort({ _id: 1 }).lean();
async function memoryless(rows = []) {
  await User.deleteMany({});
  await app.putUsers(rows);
  return UserModelDef;
}

test("concurrent starts create one system admin and leave legacy users alone", async (t) => {
  if (!app.available(t)) return;
  const users = await memoryless([{ phone: "0509999999" }]);
  const results = await Promise.all([bootstrapSystemAdmin(users, env), bootstrapSystemAdmin(users, env)]);
  assert.equal(results.filter(Boolean).length, 1);
  let admin = (await stored())[1];
  assert.equal(admin.tz, env.SYSTEM_ADMIN_TZ);
  assert.equal(admin.city, "Ramla");
  assert.equal(admin.gender, "ذكر");
  assert.equal(admin.phone, "+972501234567");
  assert.ok(await bcrypt.compare(env.SYSTEM_ADMIN_PASSWORD, admin.password));
  await User.updateOne({ _id: admin._id }, { $set: { active: false, password: "changed", tz: "123456782" } });
  assert.equal(await bootstrapSystemAdmin(users, env), false);
  admin = (await stored())[1];
  assert.equal(admin.password, "changed");
  assert.equal(admin.active, false);
  assert.equal((await stored()).length, 2);
});

test("unconfigured startup, invalid configuration and existing accounts", async (t) => {
  if (!app.available(t)) return;
  const users = await memoryless();
  assert.equal(await bootstrapSystemAdmin(users, {}), false);
  await assert.rejects(bootstrapSystemAdmin(users, { ...env, SYSTEM_ADMIN_PASSWORD: "123" }), /WEAK_PASSWORD/);
  assert.equal((await stored()).length, 0);
  const existing = await memoryless([{ tz: env.SYSTEM_ADMIN_TZ, active: false }]);
  assert.equal(await bootstrapSystemAdmin(existing, env), false);
  assert.equal((await stored())[0].active, false);
});

const { createAdminUser } = require("../scripts/createAdminUser");
const { validTz } = require("../utils/tz");

// Only seed once. An edited ID, password or deactivation survives a restart.
async function bootstrapSystemAdmin(users, env = process.env) {
  if (!env.SYSTEM_ADMIN_TZ && !env.SYSTEM_ADMIN_PASSWORD) return false;
  if (await users.findOne({ systemAdmin: true })) return false;
  const tz = validTz(env.SYSTEM_ADMIN_TZ);
  if (!tz) throw new Error("Invalid SYSTEM_ADMIN_TZ");
  if (await users.findOne({ tz })) return false;
  const password = env.SYSTEM_ADMIN_PASSWORD;
  const input = {
    tz, password, confirm: password,
    firstName: env.SYSTEM_ADMIN_FIRSTNAME || "System",
    lastName: env.SYSTEM_ADMIN_LASTNAME || "Admin",
    email: env.SYSTEM_ADMIN_EMAIL, phone: env.SYSTEM_ADMIN_PHONE,
    gender: env.SYSTEM_ADMIN_GENDER, birth_date: env.SYSTEM_ADMIN_BIRTH_DATE,
    city: env.SYSTEM_ADMIN_CITY, street: env.SYSTEM_ADMIN_STREET,
  };
  const result = await createAdminUser({ users, input, systemAdmin: true });
  if (result.ok) return true;
  // Another process may have finished startup while this one hashed the password.
  if (await users.findOne({ tz })) return false;
  throw new Error(`SYSTEM_ADMIN configuration error (${result.code}): ${result.message}`);
}

module.exports = { bootstrapSystemAdmin };

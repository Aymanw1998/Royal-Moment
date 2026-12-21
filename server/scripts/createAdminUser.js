// Creates a user from the command line: the first manager, or another one.
//   npm run admin:create
// Asks for first name, last name, ID number, email (optional) and the password
// twice. The password is never echoed, logged or passed as an argument.
const bcrypt = require("bcryptjs");
const { validTz } = require("../utils/tz");

const BCRYPT_COST = 10;
const MIN_PASSWORD = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const fail = (message, code = "INVALID") => ({ ok: false, code, message });

async function createAdminUser({ users, input }) {
  const firstName = String(input.firstName || "").trim();
  const lastName = String(input.lastName || "").trim();
  const tz = validTz(input.tz);
  const email = String(input.email || "").trim().toLowerCase();
  const password = String(input.password || "");
  if (!firstName) return fail("חסר שם פרטי");
  if (!lastName) return fail("חסר שם משפחה");
  if (!tz) return fail("מספר תעודת זהות לא תקין");
  if (email && !EMAIL.test(email)) return fail("כתובת אימייל לא תקינה");
  if (password.length < MIN_PASSWORD) return fail(`הסיסמה צריכה להכיל לפחות ${MIN_PASSWORD} תווים`);
  if (password !== String(input.confirm || "")) return fail("הסיסמאות אינן תואמות");
  if (await users.findOne({ tz })) return fail("משתמש עם תעודת הזהות הזאת כבר קיים", "EXISTS");
  try {
    const user = await users.create({
      tz, firstName, lastName, email,
      password: await bcrypt.hash(password, BCRYPT_COST),
      active: true, credentialVersion: 0, passwordChangedAt: new Date(),
    });
    return { ok: true, user };
  } catch (err) {
    if (err?.code === 11000) return fail("משתמש עם תעודת הזהות הזאת כבר קיים", "EXISTS");
    throw err;
  }
}

// A question whose answer is not shown on the screen (for the password).
function askHidden(rl, question) {
  return new Promise((resolve) => {
    const output = rl.output;
    const write = output.write.bind(output);
    output.write = (chunk) => (String(chunk).startsWith(question) ? write(chunk) : true);
    rl.question(question, (answer) => {
      output.write = write;
      write("\n");
      resolve(answer);
    });
  });
}

async function main() {
  require("dotenv").config({ path: require("path").join(__dirname, "..", "config", ".env") });
  const readline = require("readline");
  const mongoose = require("mongoose");
  const { UserModelDef, ensureUserIndexes } = require("../Entities/User/User.model");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const ask = (q) => new Promise((resolve) => rl.question(q, resolve));
  let exitCode = 0;
  try {
    const input = {
      firstName: await ask("שם פרטי: "),
      lastName: await ask("שם משפחה: "),
      tz: await ask("תעודת זהות: "),
      email: await ask("אימייל (לא חובה, לאיפוס סיסמה): "),
      password: await askHidden(rl, "סיסמה: "),
      confirm: await askHidden(rl, "סיסמה שוב: "),
    };
    await require("../config/db")(); // DNS_SERVERS and DB_NAME, as the server uses them
    await ensureUserIndexes();
    const result = await createAdminUser({ users: UserModelDef, input });
    if (result.ok) {
      console.log(`המשתמש נוצר: ${result.user.firstName} ${result.user.lastName}`);
    } else {
      console.error(result.message);
      exitCode = 1;
    }
  } catch (err) {
    console.error("יצירת המשתמש נכשלה:", err.message);
    exitCode = 1;
  } finally {
    rl.close();
    await mongoose.disconnect().catch(() => {});
  }
  process.exit(exitCode);
}

if (require.main === module) main();

module.exports = { createAdminUser };

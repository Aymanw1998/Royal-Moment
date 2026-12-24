// Creates a user from the command line: the first manager, or another one.
//   npm run admin:create
// Asks for first name, last name, phone (optional), ID number, email (optional)
// and the password twice. The password is never echoed, logged or passed as an argument.
const bcrypt = require("bcryptjs");
const { validateUser, validatePassword, findConflict, conflictFromDuplicate } = require("../Entities/Users/user.controller");

const BCRYPT_COST = 10;
const fail = ({ message, code = "INVALID", field, status }) => ({ ok: false, code, message, ...(field ? { field } : {}), ...(status ? { status } : {}) });

// extra: fields set on the new user beyond the form (hallId and role for a hall's manager).
async function createAdminUser({ users, input, systemAdmin = false, extra = {} }) {
  const checked = validateUser(input, { root: systemAdmin });
  if (!checked.ok) return fail(checked);
  const weak = validatePassword(input.password);
  if (weak) return fail(weak);
  if (String(input.password) !== String(input.confirm || "")) return fail({ message: "הסיסמאות אינן תואמות" });
  const conflict = await findConflict(users, checked.value);
  if (conflict) return fail(conflict);
  try {
    const user = await users.create({
      email: "", ...checked.value, ...(systemAdmin ? { systemAdmin: true } : extra),
      password: await bcrypt.hash(String(input.password), BCRYPT_COST),
      active: true, credentialVersion: 0, passwordChangedAt: new Date(),
      notify: { push: true, emailOff: false },
    });
    return { ok: true, user };
  } catch (err) {
    const duplicate = conflictFromDuplicate(err);
    if (duplicate) return fail(duplicate);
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
  const { UserModelDef, ensureUserIndexes } = require("../Entities/Users/user.model");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const ask = (q) => new Promise((resolve) => rl.question(q, resolve));
  let exitCode = 0;
  try {
    const input = {
      firstName: await ask("שם פרטי: "),
      lastName: await ask("שם משפחה: "),
      phone: await ask("טלפון נייד (לא חובה): "),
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

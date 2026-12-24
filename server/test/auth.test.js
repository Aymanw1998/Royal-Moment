// Signing in, staying signed in, signing out and resetting the password.
// The real server on a real test database (helpers/app); only the e-mail
// itself is not sent.
const assert = require("node:assert/strict");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const { useApp } = require("./helpers/app");
const { User, UserModelDef } = require("../Entities/Users/user.model");
const { clearRateLimits } = require("../middleware/rateLimit");

const app = useApp(test);

const DANA_ID = "d".repeat(24);
const TZ = "123456782";
const PHONE = "0501234567";
const DEFAULT_PREFERENCES = { preset: "cream-gold", primary: "", accent: "", mode: "light", textSize: "normal" };
const PUBLIC_DANA = { id: DANA_ID, phone: PHONE, tz: TZ, firstName: "דנה", lastName: "כהן", email: "dana@example.com", birth_date: "1990-05-01", gender: "נקבה", city: "חיפה", street: "הרצל 1", notify: { push: true, email: true }, preferences: DEFAULT_PREFERENCES };
const PASSWORD = "Correct-Horse-1";
const BAD_CREDENTIALS = "פרטי ההתחברות שגויים";
const hash = bcrypt.hashSync(PASSWORD, 4);
const dana = () => ({ _id: DANA_ID, phone: PHONE, tz: TZ, firstName: "דנה", lastName: "כהן", email: "dana@example.com", birth_date: new Date("1990-05-01T00:00:00Z"), gender: "נקבה", city: "חיפה", street: "הרצל 1", password: hash, active: true, credentialVersion: 0 });

// The rows as the only users, managers of a new hall; the reset e-mails are
// kept in mailer.sent; now: the server's clock for this test.
async function startApp(rows = [dana()], { now } = {}) {
  await User.deleteMany({});
  clearRateLimits();
  const hall = await app.hall();
  await app.putUsers(rows.map((r) => ({ ...(r.systemAdmin ? {} : { hallId: hall._id, role: "manager" }), ...r })));
  const mailer = { sent: [] };
  app.swap(require("../utils/sendEmail"), "sendResetPasswordEmail", async (to, code) => { mailer.sent.push({ to, code }); });
  if (now) app.swap(require("../utils/clock"), "now", now);
  const call = async (path, { body, token, cookie } = {}) => {
    const res = await app.call("POST", "/api/auth" + path, { as: token, body: body || {}, headers: cookie ? { cookie } : {} });
    const setCookie = res.headers.get("set-cookie") || "";
    const refresh = /refresh=([^;]*)/.exec(setCookie)?.[1];
    return { status: res.status, body: res.body, cookie: refresh ? `refresh=${refresh}` : null, setCookie };
  };
  const login = (identifier = TZ, password = PASSWORD) => call("/login", { body: { identifier, password } });
  const id = (x) => (x === "u1" ? DANA_ID : x);
  const users = {
    first: () => UserModelDef.findById(DANA_ID),
    findById: (x) => UserModelDef.findById(id(x)),
    update: (x, patch) => UserModelDef.update(id(x), patch),
  };
  const server = { close() {} };
  return { server, hall, users, mailer, call, login };
}

test("login: empty users collection → 401 BAD_CREDENTIALS", async (t) => {
  if (!app.available(t)) return;
  const { server, login } = await startApp([]);
  try {
    const res = await login();
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, { ok: false, code: "BAD_CREDENTIALS", message: BAD_CREDENTIALS });
  } finally { server.close(); }
});

test("login: right tz + password → 200 with accessToken and refresh cookie", async (t) => {
  if (!app.available(t)) return;
  const { server, login, users } = await startApp();
  try {
    const res = await login();
    assert.equal(res.status, 200);
    assert.equal(typeof res.body.accessToken, "string");
    assert.ok(res.body.accessExpMs > Date.now());
    assert.deepEqual(res.body.user, PUBLIC_DANA);
    assert.ok(res.cookie, "refresh cookie set");
    assert.match(res.setCookie, /HttpOnly/i);
    assert.equal((await users.first()).refreshHashes.length, 1);
    assert.ok(!(await users.first()).refreshHashes[0].includes(res.cookie.slice(8)), "only the hash is stored");
  } finally { server.close(); }
});

test("login: wrong password → 401 with the same message as unknown user", async (t) => {
  if (!app.available(t)) return;
  const { server, login } = await startApp();
  try {
    const wrong = await login(TZ, "nope");
    const unknown = await login("000000018", PASSWORD);
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.deepEqual(wrong.body, unknown.body);
    assert.equal(wrong.body.message, BAD_CREDENTIALS);
  } finally { server.close(); }
});

test("login: inactive user → 401 BAD_CREDENTIALS", async (t) => {
  if (!app.available(t)) return;
  const { server, login } = await startApp([{ ...dana(), active: false }]);
  try {
    const res = await login();
    assert.equal(res.status, 401);
    assert.equal(res.body.code, "BAD_CREDENTIALS");
  } finally { server.close(); }
});

test("login: missing or malformed fields → 401 BAD_CREDENTIALS, never 500", async (t) => {
  if (!app.available(t)) return;
  const { server, call } = await startApp();
  try {
    for (const body of [{}, { identifier: TZ }, { password: PASSWORD }, { identifier: { $ne: "" }, password: PASSWORD }, { identifier: TZ, password: ["x"] }, { identifier: "", password: PASSWORD }]) {
      const res = await call("/login", { body });
      assert.equal(res.status, 401, JSON.stringify(body));
    }
  } finally { server.close(); }
});

test("login: 5 failures lock the account → 423 LOCKED, right password still refused", async (t) => {
  if (!app.available(t)) return;
  const { server, login, users } = await startApp();
  try {
    for (let i = 1; i <= 4; i += 1) assert.equal((await login(TZ, "nope")).status, 401, `failure ${i}`);
    const fifth = await login(TZ, "nope");
    assert.equal(fifth.status, 423);
    assert.equal(fifth.body.code, "LOCKED");
    assert.equal((await login()).status, 423, "the right password is refused while locked");
    assert.ok((await users.first()).lockedAt);
  } finally { server.close(); }
});

test("login: the lock ends after 10 minutes; a success resets the count", async (t) => {
  if (!app.available(t)) return;
  let clock = Date.parse("2026-12-21T10:00:00Z");
  const { server, login, users } = await startApp([dana()], { now: () => new Date(clock) });
  try {
    for (let i = 0; i < 5; i += 1) await login(TZ, "nope");
    assert.equal((await login()).status, 423);
    clock += 10 * 60 * 1000;
    assert.equal((await login()).status, 200);
    assert.equal((await users.first()).failedLoginCount, 0);
    assert.equal((await users.first()).lockedAt, null);
  } finally { server.close(); }
});

test("refresh: valid cookie → new accessToken; reused old cookie → 401", async (t) => {
  if (!app.available(t)) return;
  const { server, login, call } = await startApp();
  try {
    const first = await login();
    const refreshed = await call("/refresh", { cookie: first.cookie });
    assert.equal(refreshed.status, 200);
    assert.equal(typeof refreshed.body.accessToken, "string");
    assert.ok(refreshed.cookie && refreshed.cookie !== first.cookie, "a new refresh cookie");
    const reused = await call("/refresh", { cookie: first.cookie });
    assert.equal(reused.status, 401);
    assert.equal((await call("/refresh", {})).status, 401, "no cookie");
    assert.equal((await call("/refresh", { cookie: "refresh=garbage" })).status, 401, "a bad cookie");
    assert.equal((await call("/refresh", { cookie: refreshed.cookie })).status, 200, "the new cookie works");
  } finally { server.close(); }
});

test("logout: ends this device's session; its refresh cookie no longer works", async (t) => {
  if (!app.available(t)) return;
  const { server, login, call } = await startApp();
  try {
    const phone = await login();
    const laptop = await login();
    const out = await call("/logout", { token: phone.body.accessToken, cookie: phone.cookie });
    assert.equal(out.status, 200);
    assert.match(out.setCookie, /refresh=;/);
    assert.equal((await call("/refresh", { cookie: phone.cookie })).status, 401);
    assert.equal((await call("/refresh", { cookie: laptop.cookie })).status, 200, "the other device stays signed in");
    const nothing = await call("/logout", {});
    assert.equal(nothing.status, 200, "signing out with nothing to end still succeeds");
    assert.match(nothing.setCookie, /refresh=;/);
  } finally { server.close(); }
});

test("logout by the refresh cookie alone (an access token that expired offline) ends the session", async (t) => {
  if (!app.available(t)) return;
  const { server, login, call, users } = await startApp();
  try {
    const phone = await login();
    const out = await call("/logout", { cookie: phone.cookie });
    assert.equal(out.status, 200);
    assert.match(out.setCookie, /refresh=;/);
    assert.equal((await users.findById("u1")).refreshHashes.length, 0);
    assert.equal((await call("/refresh", { cookie: phone.cookie })).status, 401);
  } finally { server.close(); }
});

test("logout of a user deactivated meanwhile still drops the session", async (t) => {
  if (!app.available(t)) return;
  const { server, login, call, users } = await startApp();
  try {
    const phone = await login();
    await users.update("u1", { active: false });
    const out = await call("/logout", { token: phone.body.accessToken, cookie: phone.cookie });
    assert.equal(out.status, 200);
    assert.equal((await users.findById("u1")).refreshHashes.length, 0);
  } finally { server.close(); }
});

test("a forged refresh cookie signs nothing out", async (t) => {
  if (!app.available(t)) return;
  const { server, login, call, users } = await startApp();
  try {
    await login();
    const out = await call("/logout", { cookie: "refresh=not-a-jwt" });
    assert.equal(out.status, 200);
    assert.equal((await users.findById("u1")).refreshHashes.length, 1);
  } finally { server.close(); }
});

test("me: returns the actor without password or reset fields", async (t) => {
  if (!app.available(t)) return;
  const { server, hall, login, call } = await startApp();
  try {
    const { body } = await login();
    const me = await call("/me", { token: body.accessToken });
    assert.equal(me.status, 200);
    // Also who the user is to the screens, and the hall they work in.
    assert.deepEqual(me.body, { ok: true, user: { ...PUBLIC_DANA, root: false, role: "manager" },
      hall: { id: hall._id, name: hall.name, hasLogo: false, logoVersion: 0 } });
    assert.equal((await call("/me", {})).status, 401);
  } finally { server.close(); }
});

test("forgot+reset: code sent by mailer resets password and bumps credentialVersion", async (t) => {
  if (!app.available(t)) return;
  const { server, login, call, mailer, users } = await startApp();
  try {
    const before = await login();
    assert.equal((await call("/forgot-password", { body: { email: "DANA@example.com " } })).status, 200);
    assert.equal(mailer.sent.length, 1);
    const { to, code } = mailer.sent[0];
    assert.equal(to, "dana@example.com");
    assert.match(code, /^\d{6}$/);
    assert.ok(!JSON.stringify((await users.first())).includes(code), "only the code's hash is stored");
    const weak = await call("/reset-password", { body: { email: to, code, password: "short" } });
    assert.equal(weak.status, 400);
    assert.equal(weak.body.code, "WEAK_PASSWORD");
    const reset = await call("/reset-password", { body: { email: to, code, password: "New-Password-2" } });
    assert.equal(reset.status, 200);
    assert.equal((await users.first()).credentialVersion, 1);
    assert.equal((await call("/me", { token: before.body.accessToken })).status, 401, "old access token ends");
    assert.equal((await call("/refresh", { cookie: before.cookie })).status, 401, "old refresh cookie ends");
    assert.equal((await login(TZ, PASSWORD)).status, 401);
    assert.equal((await login(TZ, "New-Password-2")).status, 200);
    assert.equal((await call("/reset-password", { body: { email: to, code, password: "Another-3-pass" } })).status, 400, "a code works once");
  } finally { server.close(); }
});

test("forgot: unknown email answers 200 the same as a known one", async (t) => {
  if (!app.available(t)) return;
  const { server, call, mailer } = await startApp();
  try {
    const known = await call("/forgot-password", { body: { email: "dana@example.com" } });
    const unknown = await call("/forgot-password", { body: { email: "nobody@example.com" } });
    assert.equal(known.status, 200);
    assert.deepEqual(unknown.body, known.body);
    assert.equal(mailer.sent.length, 1);
  } finally { server.close(); }
});

test("reset: 5 wrong codes invalidate the code", async (t) => {
  if (!app.available(t)) return;
  const { server, call, mailer } = await startApp();
  try {
    await call("/forgot-password", { body: { email: "dana@example.com" } });
    const { code } = mailer.sent[0];
    const wrong = code === "111111" ? "222222" : "111111";
    for (let i = 0; i < 5; i += 1) {
      const res = await call("/reset-password", { body: { email: "dana@example.com", code: wrong, password: "New-Password-2" } });
      assert.equal(res.status, 400);
      assert.equal(res.body.code, "BAD_CODE");
    }
    const right = await call("/reset-password", { body: { email: "dana@example.com", code, password: "New-Password-2" } });
    assert.equal(right.status, 400, "the right code no longer works");
  } finally { server.close(); }
});

test("reset: an expired code is refused", async (t) => {
  if (!app.available(t)) return;
  let clock = Date.parse("2026-12-21T10:00:00Z");
  const { server, call, mailer } = await startApp([dana()], { now: () => new Date(clock) });
  try {
    await call("/forgot-password", { body: { email: "dana@example.com" } });
    clock += 16 * 60 * 1000;
    const res = await call("/reset-password", { body: { email: "dana@example.com", code: mailer.sent[0].code, password: "New-Password-2" } });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, "BAD_CODE");
  } finally { server.close(); }
});

test("changePassword: wrong current password → 400; right → 200 and old tokens end", async (t) => {
  if (!app.available(t)) return;
  const { server, login, call } = await startApp();
  try {
    const other = await login();
    const mine = await login();
    const wrong = await call("/change-password", { token: mine.body.accessToken, body: { currentPassword: "nope", newPassword: "New-Password-2" } });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.code, "WRONG_PASSWORD");
    const weak = await call("/change-password", { token: mine.body.accessToken, body: { currentPassword: PASSWORD, newPassword: "short" } });
    assert.equal(weak.status, 400);
    assert.equal(weak.body.code, "WEAK_PASSWORD");
    const changed = await call("/change-password", { token: mine.body.accessToken, body: { currentPassword: PASSWORD, newPassword: "New-Password-2" } });
    assert.equal(changed.status, 200);
    assert.equal(typeof changed.body.accessToken, "string", "this device stays signed in");
    assert.equal((await call("/me", { token: changed.body.accessToken })).status, 200);
    assert.equal((await call("/me", { token: mine.body.accessToken })).status, 401, "the old access token ends");
    assert.equal((await call("/refresh", { cookie: other.cookie })).status, 401, "the other device is signed out");
    assert.equal((await call("/refresh", { cookie: changed.cookie })).status, 200);
  } finally { server.close(); }
});

test("login: an ID number typed without its leading zeros or with a dash still signs in", async (t) => {
  if (!app.available(t)) return;
  const { server, login } = await startApp([{ ...dana(), tz: "000000018" }]);
  try {
    assert.equal((await login("18", PASSWORD)).status, 401, "fewer than 5 digits is not an ID number");
    assert.equal((await login("00018", PASSWORD)).status, 200);
    assert.equal((await login("0000000-18", PASSWORD)).status, 200);
  } finally { server.close(); }
});

test("no phone format can be used to sign in", async (t) => {
  if (!app.available(t)) return;
  const { server, login } = await startApp();
  try {
    for (const phone of [PHONE, "050-123-4567", "+972 50 123 4567", "972501234567", " 050 1234567 "]) {
      const res = await login(phone, PASSWORD);
      assert.equal(res.status, 401, phone);
    }
  } finally { server.close(); }
});

test("login: unknown phone, unknown ID number and a wrong password give the same answer", async (t) => {
  if (!app.available(t)) return;
  const { server, login } = await startApp();
  try {
    const answers = [await login("0529999999", PASSWORD), await login("000000018", PASSWORD), await login(PHONE, "nope"), await login("not-an-id", PASSWORD)];
    for (const res of answers) {
      assert.equal(res.status, 401);
      assert.deepEqual(res.body, { ok: false, code: "BAD_CREDENTIALS", message: BAD_CREDENTIALS });
    }
  } finally { server.close(); }
});

test("login: a user without an ID number cannot sign in by phone", async (t) => {
  if (!app.available(t)) return;
  const noTz = { ...dana() };
  delete noTz.tz;
  const { server, login, call } = await startApp([noTz]);
  try {
    assert.equal((await login(PHONE, PASSWORD)).status, 401);
    assert.equal((await call("/login", { body: { identifier: "", password: PASSWORD } })).status, 401);
    assert.equal((await call("/login", { body: { tz: TZ, password: PASSWORD } })).status, 401);
  } finally { server.close(); }
});

test("publicUser: stored preferences are normalized, notify is on unless turned off", async (t) => {
  if (!app.available(t)) return;
  const { server, login } = await startApp([{ ...dana(), preferences: { preset: "black-gold", mode: "dark", primary: "nope" }, notify: { push: false, emailOff: true } }]);
  try {
    const { user } = (await login()).body;
    assert.deepEqual(user.preferences, { preset: "black-gold", primary: "", accent: "", mode: "dark", textSize: "normal" });
    assert.deepEqual(user.notify, { push: false, email: false });
  } finally { server.close(); }
});

test("login: a user of a deactivated hall is told so (after the password); a wrong password still says nothing more", async (t) => {
  if (!app.available(t)) return;
  const { server, login } = await startApp([{ ...dana(), hallId: "e".repeat(24) }]);
  try {
    const closed = await login();
    assert.deepEqual([closed.status, closed.body.code, closed.body.message], [401, "HALL_INACTIVE", "האולם אינו פעיל"]);
    assert.equal((await login(TZ, "Wrong-Password-9")).body.code, "BAD_CREDENTIALS");
  } finally { server.close(); }
});

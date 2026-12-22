// Signing in, staying signed in, signing out and resetting the password.
const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const express = require("express");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");

process.env.JWT_ACCESS_SECRET = "test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret";

const { createAuthController } = require("../Entities/User/Auth.controller");
const { createAuthRouter } = require("../Entities/User/Auth.route");
const { requireAuth } = require("../middleware/authMiddleware");
const { createLoadActor } = require("../middleware/loadActor");
const { testHalls, TEST_HALL } = require("./helpers/testHall");
const { memoryUsers } = require("./helpers/memoryUsers");

const TZ = "123456782";
const PHONE = "0501234567";
const DEFAULT_PREFERENCES = { preset: "cream-gold", primary: "", accent: "", mode: "light", textSize: "normal" };
const PUBLIC_DANA = { id: "u1", phone: PHONE, tz: TZ, firstName: "דנה", lastName: "כהן", email: "dana@example.com", birth_date: "1990-05-01", gender: "נקבה", city: "חיפה", street: "הרצל 1", notify: { push: true, email: false }, preferences: DEFAULT_PREFERENCES };
const PASSWORD = "Correct-Horse-1";
const BAD_CREDENTIALS = "פרטי ההתחברות שגויים";
const hash = bcrypt.hashSync(PASSWORD, 4);
const dana = () => ({ _id: "u1", phone: PHONE, tz: TZ, firstName: "דנה", lastName: "כהן", email: "dana@example.com", birth_date: new Date("1990-05-01T00:00:00Z"), gender: "נקבה", city: "חיפה", street: "הרצל 1", password: hash, active: true, credentialVersion: 0 });

function fakeMailer() {
  const sent = [];
  return { sent, async sendResetPasswordEmail(to, code) { sent.push({ to, code }); } };
}

async function startApp(rows = [dana()], { now } = {}) {
  const users = memoryUsers(rows);
  const mailer = fakeMailer();
  const controller = createAuthController({ users, halls: testHalls(), mailer, ...(now ? { now } : {}) });
  const loadActor = createLoadActor({ users, halls: testHalls() });
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/auth", createAuthRouter({ controller, requireAuth, loadActor, rateLimits: false }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/auth`;
  const call = async (path, { body, token, cookie } = {}) => {
    const headers = { "content-type": "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    if (cookie) headers.cookie = cookie;
    const res = await fetch(base + path, { method: "POST", headers, body: JSON.stringify(body || {}) });
    const setCookie = res.headers.get("set-cookie") || "";
    const refresh = /refresh=([^;]*)/.exec(setCookie)?.[1];
    return { status: res.status, body: await res.json(), cookie: refresh ? `refresh=${refresh}` : null, setCookie };
  };
  const login = (identifier = TZ, password = PASSWORD) => call("/login", { body: { identifier, password } });
  return { server, users, mailer, call, login };
}

test("login: empty users collection → 401 BAD_CREDENTIALS", async () => {
  const { server, login } = await startApp([]);
  try {
    const res = await login();
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, { ok: false, code: "BAD_CREDENTIALS", message: BAD_CREDENTIALS });
  } finally { server.close(); }
});

test("login: right tz + password → 200 with accessToken and refresh cookie", async () => {
  const { server, login, users } = await startApp();
  try {
    const res = await login();
    assert.equal(res.status, 200);
    assert.equal(typeof res.body.accessToken, "string");
    assert.ok(res.body.accessExpMs > Date.now());
    assert.deepEqual(res.body.user, PUBLIC_DANA);
    assert.ok(res.cookie, "refresh cookie set");
    assert.match(res.setCookie, /HttpOnly/i);
    assert.equal(users.docs[0].refreshHashes.length, 1);
    assert.ok(!users.docs[0].refreshHashes[0].includes(res.cookie.slice(8)), "only the hash is stored");
  } finally { server.close(); }
});

test("login: wrong password → 401 with the same message as unknown user", async () => {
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

test("login: inactive user → 401 BAD_CREDENTIALS", async () => {
  const { server, login } = await startApp([{ ...dana(), active: false }]);
  try {
    const res = await login();
    assert.equal(res.status, 401);
    assert.equal(res.body.code, "BAD_CREDENTIALS");
  } finally { server.close(); }
});

test("login: missing or malformed fields → 401 BAD_CREDENTIALS, never 500", async () => {
  const { server, call } = await startApp();
  try {
    for (const body of [{}, { identifier: TZ }, { password: PASSWORD }, { identifier: { $ne: "" }, password: PASSWORD }, { identifier: TZ, password: ["x"] }, { identifier: "", password: PASSWORD }]) {
      const res = await call("/login", { body });
      assert.equal(res.status, 401, JSON.stringify(body));
    }
  } finally { server.close(); }
});

test("login: 5 failures lock the account → 423 LOCKED, right password still refused", async () => {
  const { server, login, users } = await startApp();
  try {
    for (let i = 1; i <= 4; i += 1) assert.equal((await login(TZ, "nope")).status, 401, `failure ${i}`);
    const fifth = await login(TZ, "nope");
    assert.equal(fifth.status, 423);
    assert.equal(fifth.body.code, "LOCKED");
    assert.equal((await login()).status, 423, "the right password is refused while locked");
    assert.ok(users.docs[0].lockedAt);
  } finally { server.close(); }
});

test("login: the lock ends after 10 minutes; a success resets the count", async () => {
  let clock = Date.parse("2026-12-21T10:00:00Z");
  const { server, login, users } = await startApp([dana()], { now: () => new Date(clock) });
  try {
    for (let i = 0; i < 5; i += 1) await login(TZ, "nope");
    assert.equal((await login()).status, 423);
    clock += 10 * 60 * 1000;
    assert.equal((await login()).status, 200);
    assert.equal(users.docs[0].failedLoginCount, 0);
    assert.equal(users.docs[0].lockedAt, null);
  } finally { server.close(); }
});

test("refresh: valid cookie → new accessToken; reused old cookie → 401", async () => {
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

test("logout: ends this device's session; its refresh cookie no longer works", async () => {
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

test("logout by the refresh cookie alone (an access token that expired offline) ends the session", async () => {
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

test("logout of a user deactivated meanwhile still drops the session", async () => {
  const { server, login, call, users } = await startApp();
  try {
    const phone = await login();
    await users.update("u1", { active: false });
    const out = await call("/logout", { token: phone.body.accessToken, cookie: phone.cookie });
    assert.equal(out.status, 200);
    assert.equal((await users.findById("u1")).refreshHashes.length, 0);
  } finally { server.close(); }
});

test("a forged refresh cookie signs nothing out", async () => {
  const { server, login, call, users } = await startApp();
  try {
    await login();
    const out = await call("/logout", { cookie: "refresh=not-a-jwt" });
    assert.equal(out.status, 200);
    assert.equal((await users.findById("u1")).refreshHashes.length, 1);
  } finally { server.close(); }
});

test("me: returns the actor without password or reset fields", async () => {
  const { server, login, call } = await startApp();
  try {
    const { body } = await login();
    const me = await call("/me", { token: body.accessToken });
    assert.equal(me.status, 200);
    // Also who the user is to the screens, and the hall they work in.
    assert.deepEqual(me.body, { ok: true, user: { ...PUBLIC_DANA, root: false, role: "manager" },
      hall: { id: TEST_HALL, name: "אולם בדיקה", hasLogo: false, logoVersion: 0 } });
    assert.equal((await call("/me", {})).status, 401);
  } finally { server.close(); }
});

test("forgot+reset: code sent by mailer resets password and bumps credentialVersion", async () => {
  const { server, login, call, mailer, users } = await startApp();
  try {
    const before = await login();
    assert.equal((await call("/forgot-password", { body: { email: "DANA@example.com " } })).status, 200);
    assert.equal(mailer.sent.length, 1);
    const { to, code } = mailer.sent[0];
    assert.equal(to, "dana@example.com");
    assert.match(code, /^\d{6}$/);
    assert.ok(!JSON.stringify(users.docs[0]).includes(code), "only the code's hash is stored");
    const weak = await call("/reset-password", { body: { email: to, code, password: "short" } });
    assert.equal(weak.status, 400);
    assert.equal(weak.body.code, "WEAK_PASSWORD");
    const reset = await call("/reset-password", { body: { email: to, code, password: "New-Password-2" } });
    assert.equal(reset.status, 200);
    assert.equal(users.docs[0].credentialVersion, 1);
    assert.equal((await call("/me", { token: before.body.accessToken })).status, 401, "old access token ends");
    assert.equal((await call("/refresh", { cookie: before.cookie })).status, 401, "old refresh cookie ends");
    assert.equal((await login(TZ, PASSWORD)).status, 401);
    assert.equal((await login(TZ, "New-Password-2")).status, 200);
    assert.equal((await call("/reset-password", { body: { email: to, code, password: "Another-3-pass" } })).status, 400, "a code works once");
  } finally { server.close(); }
});

test("forgot: unknown email answers 200 the same as a known one", async () => {
  const { server, call, mailer } = await startApp();
  try {
    const known = await call("/forgot-password", { body: { email: "dana@example.com" } });
    const unknown = await call("/forgot-password", { body: { email: "nobody@example.com" } });
    assert.equal(known.status, 200);
    assert.deepEqual(unknown.body, known.body);
    assert.equal(mailer.sent.length, 1);
  } finally { server.close(); }
});

test("reset: 5 wrong codes invalidate the code", async () => {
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

test("reset: an expired code is refused", async () => {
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

test("changePassword: wrong current password → 400; right → 200 and old tokens end", async () => {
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

test("login: an ID number typed without its leading zeros or with a dash still signs in", async () => {
  const { server, login } = await startApp([{ ...dana(), tz: "000000018" }]);
  try {
    assert.equal((await login("18", PASSWORD)).status, 401, "fewer than 5 digits is not an ID number");
    assert.equal((await login("00018", PASSWORD)).status, 200);
    assert.equal((await login("0000000-18", PASSWORD)).status, 200);
  } finally { server.close(); }
});

test("no phone format can be used to sign in", async () => {
  const { server, login } = await startApp();
  try {
    for (const phone of [PHONE, "050-123-4567", "+972 50 123 4567", "972501234567", " 050 1234567 "]) {
      const res = await login(phone, PASSWORD);
      assert.equal(res.status, 401, phone);
    }
  } finally { server.close(); }
});

test("login: unknown phone, unknown ID number and a wrong password give the same answer", async () => {
  const { server, login } = await startApp();
  try {
    const answers = [await login("0529999999", PASSWORD), await login("000000018", PASSWORD), await login(PHONE, "nope"), await login("not-an-id", PASSWORD)];
    for (const res of answers) {
      assert.equal(res.status, 401);
      assert.deepEqual(res.body, { ok: false, code: "BAD_CREDENTIALS", message: BAD_CREDENTIALS });
    }
  } finally { server.close(); }
});

test("login: a user without an ID number cannot sign in by phone", async () => {
  const noTz = { ...dana() };
  delete noTz.tz;
  const { server, login, call } = await startApp([noTz]);
  try {
    assert.equal((await login(PHONE, PASSWORD)).status, 401);
    assert.equal((await call("/login", { body: { identifier: "", password: PASSWORD } })).status, 401);
    assert.equal((await call("/login", { body: { tz: TZ, password: PASSWORD } })).status, 401);
  } finally { server.close(); }
});

test("publicUser: stored preferences are normalized, notify defaults to push only", async () => {
  const { server, login } = await startApp([{ ...dana(), preferences: { preset: "black-gold", mode: "dark", primary: "nope" }, notify: { email: true } }]);
  try {
    const { user } = (await login()).body;
    assert.deepEqual(user.preferences, { preset: "black-gold", primary: "", accent: "", mode: "dark", textSize: "normal" });
    assert.deepEqual(user.notify, { push: true, email: true });
  } finally { server.close(); }
});

test("login: a user of a deactivated hall is told so (after the password); a wrong password still says nothing more", async () => {
  const { server, login } = await startApp([{ ...dana(), hallId: "e".repeat(24) }]);
  try {
    const closed = await login();
    assert.deepEqual([closed.status, closed.body.code, closed.body.message], [401, "HALL_INACTIVE", "האולם אינו פעיל"]);
    assert.equal((await login(TZ, "Wrong-Password-9")).body.code, "BAD_CREDENTIALS");
  } finally { server.close(); }
});

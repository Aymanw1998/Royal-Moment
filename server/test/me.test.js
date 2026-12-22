// /api/me: the signed-in user's own appearance and notification choices.
const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const express = require("express");

process.env.JWT_ACCESS_SECRET = "test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret";

const { createMeRouter } = require("../Entities/Me/me.route");
const { requireAuth } = require("../middleware/authMiddleware");
const { createLoadActor } = require("../middleware/loadActor");
const { testHalls } = require("./helpers/testHall");
const { signAccessToken } = require("../utils/jwt");
const { memoryUsers } = require("./helpers/memoryUsers");

const ID = "a".repeat(24);

async function startApp(extra = {}) {
  const users = memoryUsers([{ _id: ID, phone: "0501234567", firstName: "דנה", lastName: "כהן", email: "", active: true, credentialVersion: 0, ...extra }]);
  const app = express();
  app.use(express.json());
  app.use("/api/me", createMeRouter({ users, protect: [requireAuth, createLoadActor({ users, halls: testHalls() })] }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/me`;
  const call = async (method, path, body, { token = signAccessToken({ id: ID, cv: 0 }) } = {}) => {
    const headers = { "content-type": "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  return { server, users, call };
}

test("preferences: defaults, saved normalized, read back", async () => {
  const { server, users, call } = await startApp();
  try {
    assert.deepEqual((await call("GET", "/preferences")).body.preferences, { preset: "cream-gold", primary: "", accent: "", mode: "light", textSize: "normal" });
    const res = await call("PUT", "/preferences", { preset: "custom", primary: "#5A3A22", accent: "nope", mode: "dark", textSize: "large" });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.preferences, { preset: "custom", primary: "#5a3a22", accent: "", mode: "dark", textSize: "large" });
    assert.deepEqual(users.docs[0].preferences, res.body.preferences);
    assert.deepEqual((await call("GET", "/preferences")).body.preferences, res.body.preferences);
  } finally { server.close(); }
});

test("notify: push and email switches; email needs an address", async () => {
  const { server, users, call } = await startApp();
  try {
    const refused = await call("PUT", "/notify", { push: false, email: true });
    assert.equal(refused.status, 400);
    assert.equal(refused.body.code, "EMAIL_REQUIRED");
    assert.equal(refused.body.message, "כדי לקבל התראות באימייל יש להוסיף כתובת אימייל");
    const ok = await call("PUT", "/notify", { push: false, email: false });
    assert.deepEqual(ok.body.notify, { push: false, email: false });
    assert.deepEqual(users.docs[0].notify, { push: false, email: false });
    assert.equal((await call("PUT", "/notify", { push: "yes" })).status, 400);
  } finally { server.close(); }
  const withMail = await startApp({ email: "d@example.com" });
  try {
    assert.deepEqual((await withMail.call("PUT", "/notify", { push: true, email: true })).body.notify, { push: true, email: true });
  } finally { withMail.server.close(); }
});

test("signed out → 401", async () => {
  const { server, call } = await startApp();
  try {
    assert.equal((await call("GET", "/preferences", null, { token: "" })).status, 401);
    assert.equal((await call("PUT", "/notify", {}, { token: "" })).status, 401);
  } finally { server.close(); }
});

test("profile: the user edits their own details; the ID is never changed; bad or taken values are refused", async () => {
  const { server, users, call } = await startApp({ tz: "123456782" });
  users.docs.push({ _id: "b".repeat(24), phone: "0529999999", tz: "000000018", firstName: "אחר", email: "other@example.com", active: true });
  try {
    const res = await call("PUT", "/profile", { tz: "000000026", firstName: " דנה  ", lastName: "לוי", phone: "050-765-4321", email: "Dana@Example.com",
      birth_date: "1990-05-01", gender: "נקבה", city: "חיפה", street: "הרצל 1", active: false });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.user, { tz: "123456782", firstName: "דנה", lastName: "לוי", phone: "0507654321", email: "dana@example.com",
      birth_date: "1990-05-01", gender: "נקבה", city: "חיפה", street: "הרצל 1" });
    const stored = users.docs[0];
    assert.equal(stored.tz, "123456782", "the ID stays");
    assert.equal(stored.active, true, "only the listed details change");
    for (const [body, field] of [[{ firstName: "" }, "firstName"], [{ phone: "123" }, "phone"], [{ email: "x" }, "email"],
      [{ birth_date: "2999-01-01" }, "birth_date"], [{ phone: "0529999999" }, "phone"], [{ email: "other@example.com" }, "email"]]) {
      const bad = await call("PUT", "/profile", body);
      assert.ok([400, 409].includes(bad.status), JSON.stringify(body));
      assert.equal(bad.body.field, field, JSON.stringify(body));
      assert.match(bad.body.message, /[א-ת]/);
    }
  } finally { server.close(); }
});

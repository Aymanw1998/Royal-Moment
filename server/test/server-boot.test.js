// The app as server.js builds it, without a database: the routes that need
// none answer, and what was removed is gone.
const assert = require("node:assert/strict");
const test = require("node:test");

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test-access-secret";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test-refresh-secret";
process.env.NODE_ENV = "test";

const { createApp } = require("../server");

let server;
let base;
test.before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

test("GET /api/health → 200 { ok: true }", async () => {
  const res = await fetch(base + "/api/health");
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
});

test("unknown /api route → 404", async () => {
  assert.equal((await fetch(base + "/api/no-such-thing")).status, 404);
});

test("only the routes built so far are mounted", () => {
  const mounted = createApp()._router.stack
    .filter((layer) => layer.name === "router")
    .map((layer) => layer.regexp.source.replace(/\\\//g, "/").replace(/^\^/, "").replace(/\/\?\(\?=\/\|\$\)$/, ""));
  assert.deepEqual(mounted.sort(), ["/api/auth", "/api/bookings", "/api/dashboard", "/api/food-items", "/api/hall", "/api/halls", "/api/live", "/api/locks", "/api/logins", "/api/me", "/api/push", "/api/reports", "/api/settings", "/api/tables", "/api/trash", "/api/users"]);
});

test("removed routes are gone", async () => {
  for (const p of ["/api/storage", "/api/ai/chat", "/api/user", "/api/alerts", "/api/report", "/api/notices"]) {
    assert.equal((await fetch(base + p)).status, 404, p);
  }
});

test("protected route without token → 401 NO_TOKEN", async () => {
  for (const [method, p] of [["GET", "/api/bookings"], ["POST", "/api/auth/me"], ["GET", "/api/trash"], ["POST", "/api/live/ticket"], ["POST", "/api/push/subscribe"], ["GET", "/api/users"], ["POST", "/api/users"], ["GET", "/api/settings"], ["PUT", "/api/me/preferences"], ["GET", "/api/dashboard"]]) {
    const res = await fetch(base + p, { method });
    assert.equal(res.status, 401, `${method} ${p}`);
    assert.equal((await res.json()).code, "NO_TOKEN", `${method} ${p}`);
  }
});

test("a cross-origin caller that is not listed is refused", async () => {
  const res = await fetch(base + "/api/health", { headers: { origin: "https://evil.example" } });
  assert.equal(res.status, 403);
});

test("security headers are set and the server does not name itself", async () => {
  const res = await fetch(base + "/api/health");
  assert.equal(res.headers.get("x-powered-by"), null);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
});

test("request bodies to /api/auth are not rewritten by the HTML cleaner (a password with < stays as typed)", () => {
  const { cleanBody } = require("../server");
  const run = (path) => {
    const req = { path, originalUrl: path, url: path, body: { password: "Ab<cd>ef&1", note: "<b>x</b>" }, query: {}, params: {} };
    cleanBody(req, {}, () => {});
    return req.body;
  };
  assert.deepEqual(run("/api/auth/login"), { password: "Ab<cd>ef&1", note: "<b>x</b>" });
  const other = run("/api/push/settings");
  assert.equal(other.password, "Ab<cd>ef&1", "passwords are never rewritten");
  assert.notEqual(other.note, "<b>x</b>", "other text on other routes is still cleaned");
});

test("bad JSON gets the API's Hebrew error shape", async () => {
  const res = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: "{bad" });
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { ok: false, code: "BAD_JSON", message: "הבקשה אינה תקינה" });
});

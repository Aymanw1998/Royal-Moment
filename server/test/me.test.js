// /api/me: the signed-in user's own appearance, notification choices and details.
// The real server on a real test database (helpers/app).
const assert = require("node:assert/strict");
const test = require("node:test");
const { useApp } = require("./helpers/app");

const app = useApp(test);
const stored = async (id) => require("../Entities/Users/user.model").UserModelDef.findById(id);

async function signedIn(extra = {}) {
  const hall = await app.hall();
  return app.user({ hallId: hall._id, role: "manager", firstName: "דנה", lastName: "כהן", ...extra });
}

test("preferences: defaults, saved normalized, read back", async (t) => {
  if (!app.available(t)) return;
  const dana = await signedIn();
  assert.deepEqual((await app.call("GET", "/api/me/preferences", { as: dana })).body.preferences, { preset: "cream-gold", primary: "", accent: "", mode: "light", textSize: "normal" });
  const res = await app.call("PUT", "/api/me/preferences", { as: dana, body: { preset: "custom", primary: "#5A3A22", accent: "nope", mode: "dark", textSize: "large" } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.preferences, { preset: "custom", primary: "#5a3a22", accent: "", mode: "dark", textSize: "large" });
  assert.deepEqual((await stored(dana._id)).preferences, res.body.preferences);
  assert.deepEqual((await app.call("GET", "/api/me/preferences", { as: dana })).body.preferences, res.body.preferences);
});

test("notify: push and email switches; email needs an address", async (t) => {
  if (!app.available(t)) return;
  const dana = await signedIn();
  const refused = await app.call("PUT", "/api/me/notify", { as: dana, body: { push: false, email: true } });
  assert.equal(refused.status, 400);
  assert.equal(refused.body.code, "EMAIL_REQUIRED");
  assert.equal(refused.body.message, "כדי לקבל תזכורות באימייל יש להוסיף כתובת אימייל");
  const ok = await app.call("PUT", "/api/me/notify", { as: dana, body: { push: false, email: false } });
  assert.deepEqual(ok.body.notify, { push: false, email: false });
  assert.deepEqual((await stored(dana._id)).notify, { push: false, emailOff: true });
  assert.equal((await app.call("PUT", "/api/me/notify", { as: dana, body: { push: "yes" } })).status, 400);

  const fresh = await signedIn();
  assert.deepEqual((await app.call("PUT", "/api/me/notify", { as: fresh, body: { push: false } })).body.notify, { push: false, email: true }, "e-mail is on by default; no address does not block the phone choice");

  const withMail = await signedIn({ email: "d@example.com" });
  assert.deepEqual((await app.call("PUT", "/api/me/notify", { as: withMail, body: { push: true, email: true } })).body.notify, { push: true, email: true });
});

test("signed out → 401", async (t) => {
  if (!app.available(t)) return;
  assert.equal((await app.call("GET", "/api/me/preferences")).status, 401);
  assert.equal((await app.call("PUT", "/api/me/notify", { body: {} })).status, 401);
});

test("profile: the user edits their own details; the ID is never changed; bad or taken values are refused", async (t) => {
  if (!app.available(t)) return;
  const dana = await signedIn({ tz: "123456782" });
  await signedIn({ phone: "+972529999999", tz: "000000018", firstName: "אחר", email: "other@example.com" });
  const res = await app.call("PUT", "/api/me/profile", { as: dana, body: { tz: "000000026", firstName: " דנה  ", lastName: "לוי", phone: "050-765-4321", email: "Dana@Example.com",
    birth_date: "1990-05-01", gender: "נקבה", city: "חיפה", street: "הרצל 1", active: false } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.user, { tz: "123456782", firstName: "דנה", lastName: "לוי", phone: "+972507654321", email: "dana@example.com",
    birth_date: "1990-05-01", gender: "נקבה", city: "חיפה", street: "הרצל 1" });
  const now = await stored(dana._id);
  assert.equal(now.tz, "123456782", "the ID stays");
  assert.equal(now.active, true, "only the listed details change");
  for (const [body, field] of [[{ firstName: "" }, "firstName"], [{ phone: "123" }, "phone"], [{ email: "x" }, "email"],
    [{ birth_date: "2999-01-01" }, "birth_date"], [{ phone: "0529999999" }, "phone"], [{ email: "other@example.com" }, "email"]]) {
    const bad = await app.call("PUT", "/api/me/profile", { as: dana, body });
    assert.ok([400, 409].includes(bad.status), JSON.stringify(body));
    assert.equal(bad.body.field, field, JSON.stringify(body));
    assert.match(bad.body.message, /[א-ת]/);
  }
});

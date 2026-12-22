// route(fn): a refusal or an error becomes the answer, but never a second
// answer: an error after the answer was sent (a lease released after a save,
// the database gone for a moment) is only logged, so it cannot become an
// unhandled rejection that shuts the server down.
const assert = require("node:assert/strict");
const test = require("node:test");
const { route, refuse } = require("../middleware/refusal");

// A response as Express gives it: a second answer throws, like the real one.
function response() {
  return {
    headersSent: false, sent: [],
    status(code) { this.code = code; return this; },
    json(body) {
      if (this.headersSent) throw Object.assign(new Error("Cannot set headers after they are sent"), { code: "ERR_HTTP_HEADERS_SENT" });
      this.headersSent = true; this.sent.push([this.code ?? 200, body]); return this;
    },
  };
}

test("an error after the answer was sent is not answered again", async () => {
  const res = response();
  const handler = route(async (req, out) => {
    out.json({ ok: true });
    throw new Error("lease release failed: the database is closed");
  });
  const logged = console.error;
  console.error = () => {};
  try {
    await handler({}, res); // must not reject
  } finally { console.error = logged; }
  assert.deepEqual(res.sent, [[200, { ok: true }]]);
});

test("a refusal or an error before the answer is still answered", async () => {
  const refused = response();
  await route(async () => refuse(409, "STALE", "השתנה"))({}, refused);
  assert.deepEqual(refused.sent, [[409, { ok: false, code: "STALE", message: "השתנה" }]]);
  const failed = response();
  const logged = console.error;
  console.error = () => {};
  try { await route(async () => { throw new Error("x"); })({}, failed); } finally { console.error = logged; }
  assert.equal(failed.sent[0][0], 500);
});

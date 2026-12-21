// The last error handler: the API's shape { ok:false, code, message }, Hebrew text, the right status.
const assert = require("node:assert/strict");
const test = require("node:test");
const errorHandler = require("../middleware/err");

const run = (err) => {
  const out = {};
  const res = { status(code) { out.status = code; return this; }, json(body) { out.body = body; return this; } };
  const log = console.log; console.log = () => {};
  try { errorHandler(err, {}, res, () => {}); } finally { console.log = log; }
  return out;
};

test("a bad id is 404 in Hebrew", () => {
  assert.deepEqual(run(Object.assign(new Error("x"), { name: "CastError", value: "zz" })), { status: 404, body: { ok: false, code: "NOT_FOUND", message: "הפריט לא נמצא" } });
});

test("a duplicate key is 409 in Hebrew", () => {
  assert.deepEqual(run(Object.assign(new Error("E11000"), { code: 11000, keyPattern: { tz: 1 } })), { status: 409, body: { ok: false, code: "DUPLICATE", message: "כבר קיים פריט עם הערך הזה" } });
});

test("an error's own status and code are kept, its English text is not shown", () => {
  const out = run(Object.assign(new Error("Payload Too Large"), { status: 413, type: "entity.too.large" }));
  assert.equal(out.status, 413);
  assert.equal(out.body.ok, false);
  assert.equal(out.body.message, "הבקשה אינה תקינה");
});

test("anything else is 500 with a Hebrew message and no inner details", () => {
  const out = run(Object.assign(new Error("ENOENT: /srv/secret/path"), { syscall: "open" }));
  assert.deepEqual(out, { status: 500, body: { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בשרת. נסו שוב" } });
});

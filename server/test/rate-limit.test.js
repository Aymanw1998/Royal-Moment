const assert = require("node:assert/strict");
const test = require("node:test");
const { rateLimit } = require("../middleware/rateLimit");

function run(mw, ip = "1.1.1.1") {
  const res = { statusCode: 200, headers: {}, body: null,
    set(k, v) { this.headers[k] = v; return this; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  let passed = false;
  mw({ ip }, res, () => { passed = true; });
  return { passed, res };
}

test("over the limit answers 429 in Hebrew with Retry-After; other addresses are not affected", () => {
  const mw = rateLimit({ windowMs: 60 * 1000, max: 2, scope: "t-" + Math.random() });
  assert.equal(run(mw).passed, true);
  assert.equal(run(mw).passed, true);
  const third = run(mw);
  assert.equal(third.passed, false);
  assert.equal(third.res.statusCode, 429);
  assert.equal(third.res.body.code, "RATE_LIMITED");
  assert.equal(third.res.body.message, "יותר מדי בקשות. נסו שוב בעוד דקה.");
  assert.equal(third.res.headers["Retry-After"], "60");
  assert.equal(run(mw, "2.2.2.2").passed, true);
});

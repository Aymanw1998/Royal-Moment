const assert = require("node:assert/strict");
const test = require("node:test");

const { mayReceive } = require("../services/liveAudience");

const ACTOR = { id: "a".repeat(24), tz: "100000009", name: "דנה כהן" };

test("liveAudience: every active user receives", () => {
  assert.equal(mayReceive(ACTOR, "change", { entity: "booking", id: "x" }), true);
  assert.equal(mayReceive(ACTOR, "lock", { key: "booking:" + "b".repeat(24) }), true);
  assert.equal(mayReceive(ACTOR, "change", { entity: "anything-new", id: "y" }), true, "a kind added later needs no rule");
});

test("liveAudience: no actor, or an unknown event type, reaches nobody", () => {
  assert.equal(mayReceive(null, "change", { entity: "booking", id: "x" }), false);
  assert.equal(mayReceive(ACTOR, "storage", { entity: "booking", id: "x" }), false);
});

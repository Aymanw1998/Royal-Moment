const assert = require("node:assert/strict");
const test = require("node:test");
const { normalizePreferences, DEFAULT_PREFERENCES } = require("../utils/preferences");

test("defaults: cream and gold, light, normal text", () => {
  assert.deepEqual(DEFAULT_PREFERENCES, { preset: "cream-gold", primary: "", accent: "", mode: "light", textSize: "normal" });
  assert.deepEqual(normalizePreferences(undefined), DEFAULT_PREFERENCES);
  assert.deepEqual(normalizePreferences("x"), DEFAULT_PREFERENCES);
});

test("each bad value falls back to its own default; good ones are kept", () => {
  assert.deepEqual(
    normalizePreferences({ preset: "pink", primary: "red", accent: "#C9A45C", mode: "night", textSize: "huge", extra: 1 }),
    { preset: "cream-gold", primary: "", accent: "#c9a45c", mode: "light", textSize: "normal" },
  );
  assert.deepEqual(
    normalizePreferences({ preset: "custom", primary: "#5a3a22", accent: "#c9a45c", mode: "dark", textSize: "xlarge" }),
    { preset: "custom", primary: "#5a3a22", accent: "#c9a45c", mode: "dark", textSize: "xlarge" },
  );
  assert.equal(normalizePreferences({ mode: "auto" }).mode, "auto");
  assert.equal(normalizePreferences({ primary: { $gt: "" } }).primary, "");
});

test("custom without a primary colour falls back to the default preset", () => {
  assert.equal(normalizePreferences({ preset: "custom", primary: "" }).preset, "cream-gold");
});

test("the former emerald preset (no green any more) falls back to cream and gold", () => {
  assert.equal(normalizePreferences({ preset: "emerald-gold" }).preset, "cream-gold");
  assert.equal(normalizePreferences({ preset: "black-gold" }).preset, "black-gold");
});

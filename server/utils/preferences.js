// A user's appearance preferences, kept on the user (the source of truth; the
// browser only caches them). Mirrored by apps/system/src/appearance/appearance.js:
// the same rules on both sides. An unknown or malformed value falls back to its default.
const PRESETS = ["cream-gold", "emerald-gold", "black-gold", "custom"];
const MODES = ["light", "dark", "auto"];
const TEXT_SIZES = ["normal", "large", "xlarge"];
const DEFAULT_PREFERENCES = Object.freeze({ preset: "cream-gold", primary: "", accent: "", mode: "light", textSize: "normal" });

const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
const hex = (value) => (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : "");

function normalizePreferences(input) {
  const src = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const out = {
    preset: pick(src.preset, PRESETS, DEFAULT_PREFERENCES.preset),
    primary: hex(src.primary),
    accent: hex(src.accent),
    mode: pick(src.mode, MODES, DEFAULT_PREFERENCES.mode),
    textSize: pick(src.textSize, TEXT_SIZES, DEFAULT_PREFERENCES.textSize),
  };
  if (out.preset === "custom" && !out.primary) out.preset = DEFAULT_PREFERENCES.preset;
  return out;
}

module.exports = { normalizePreferences, DEFAULT_PREFERENCES, PRESETS, MODES, TEXT_SIZES };

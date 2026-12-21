// How the app looks for the signed-in user: a preset (or custom colours), light
// / dark / automatic, and the text size. The user's record on the server is the
// source of truth (/api/me/preferences); this browser keeps a copy
// ("rm.appearance") so the page is drawn right before the server answers.
// The rules match server/utils/preferences.js.
import { contrastRatio, isHex, mix, readableOn, shades } from "./color";

export const APPEARANCE_KEY = "rm.appearance";
export const MODES = ["light", "dark", "auto"];
export const TEXT_SIZES = [
  { id: "normal", scale: 1 },
  { id: "large", scale: 1.125 },
  { id: "xlarge", scale: 1.25 },
];
export const DEFAULT_PREFERENCES = Object.freeze({ preset: "cream-gold", primary: "", accent: "", mode: "light", textSize: "normal" });

const GOLD = "#c9a45c";
export const PRESETS = {
  "cream-gold": {
    name: "קרם וזהב",
    primary: "#5a3a22",
    accent: GOLD,
    light: { bg: "#f8f1e4", surface: "#fffaf1", raised: "#ffffff", text: "#3b2a1e", text2: "#6b5544", muted: "#8f7a68", border: "#ecdcc0", borderStrong: "#d9c08e" },
    dark: { primary: "#8a5a36", bg: "#17110c", surface: "#211912", raised: "#2a2017", text: "#f3e9d8", text2: "#cdbba3", muted: "#9c8a76", border: "#3a2d21", borderStrong: "#5a4630" },
  },
  "emerald-gold": {
    name: "אמרלד וזהב",
    primary: "#0f5b45",
    accent: GOLD,
    light: { bg: "#f2f4ee", surface: "#fbfcf7", raised: "#ffffff", text: "#17302a", text2: "#4c6159", muted: "#7d8f88", border: "#dbe3d6", borderStrong: "#b9c9b5" },
    dark: { primary: "#1d7a5e", bg: "#0c1613", surface: "#12201b", raised: "#182a24", text: "#e6efe9", text2: "#b2c4bb", muted: "#7f948b", border: "#223630", borderStrong: "#345047" },
  },
  "black-gold": {
    name: "שחור וזהב",
    primary: "#1f1b16",
    accent: GOLD,
    light: { bg: "#f5f2ec", surface: "#fffdf8", raised: "#ffffff", text: "#1f1b16", text2: "#57504a", muted: "#8a827a", border: "#e4ddd0", borderStrong: "#c9bda6" },
    dark: { primary: "#b8914a", bg: "#0d0c0b", surface: "#171513", raised: "#201d1a", text: "#f2ece2", text2: "#c4baac", muted: "#8f867b", border: "#2c2824", borderStrong: "#474039" },
  },
};
const PRESET_IDS = [...Object.keys(PRESETS), "custom"];

const STATUS = {
  light: {
    success: ["#dcfce7", "#16a34a", "#166534"], warning: ["#fef3c7", "#d97706", "#92400e"],
    danger: ["#fee2e2", "#dc2626", "#991b1b"], info: ["#dbeafe", "#2563eb", "#1e40af"],
  },
  dark: {
    success: ["#11301f", "#2fb766", "#8ee0ae"], warning: ["#3a2a0d", "#eea23a", "#f6d08a"],
    danger: ["#3d1818", "#e65050", "#fca5a5"], info: ["#142b4d", "#5c9cf5", "#a9c8fb"],
  },
};
const FONT_TOKENS = { "--fs-xs": 12, "--fs-sm": 14, "--fs-base": 16, "--fs-lg": 18, "--fs-xl": 20, "--fs-2xl": 24, "--fs-3xl": 32 };

const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
const hex = (value) => (isHex(value) ? value.toLowerCase() : "");

export function normalizePreferences(input) {
  const src = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const out = {
    preset: pick(src.preset, PRESET_IDS, DEFAULT_PREFERENCES.preset),
    primary: hex(src.primary),
    accent: hex(src.accent),
    mode: pick(src.mode, MODES, DEFAULT_PREFERENCES.mode),
    textSize: pick(src.textSize, TEXT_SIZES.map((s) => s.id), DEFAULT_PREFERENCES.textSize),
  };
  if (out.preset === "custom" && !out.primary) out.preset = DEFAULT_PREFERENCES.preset;
  return out;
}

const deviceIsDark = () =>
  typeof window.matchMedia === "function" && Boolean(window.matchMedia("(prefers-color-scheme: dark)")?.matches);
export const resolveMode = (mode) => (mode === "auto" ? (deviceIsDark() ? "dark" : "light") : mode === "dark" ? "dark" : "light");

// The primary and accent colours of a choice (custom colours fall back to cream and gold's).
function colorsOf(prefs) {
  const base = PRESETS[prefs.preset] || PRESETS["cream-gold"];
  if (prefs.preset === "custom") return { primary: prefs.primary, accent: prefs.accent || GOLD, neutrals: PRESETS["cream-gold"] };
  return { primary: base.primary, accent: base.accent, neutrals: base };
}

// In the dark theme the light steps turn into dark tints and the dark steps
// into light text colours (700/900 are used as text on tinted backgrounds).
function darkShades(color, bg) {
  return {
    50: mix(bg, color, 0.14), 100: mix(bg, color, 0.24), 200: mix(bg, color, 0.36), 300: mix(bg, color, 0.55), 400: mix(bg, color, 0.78),
    500: color, 600: mix(color, "#ffffff", 0.1), 700: mix(color, "#ffffff", 0.55), 800: mix(color, "#ffffff", 0.7), 900: mix(color, "#ffffff", 0.82),
  };
}

// The CSS variables of a choice: { mode, vars }.
export function buildTheme(preferences) {
  const prefs = normalizePreferences(preferences);
  const mode = resolveMode(prefs.mode);
  const { primary: lightPrimary, accent, neutrals } = colorsOf(prefs);
  const n = neutrals[mode];
  const primary = mode === "dark" && prefs.preset !== "custom" ? neutrals.dark.primary : lightPrimary;
  const p = mode === "dark" ? darkShades(primary, n.bg) : shades(primary);
  const a = mode === "dark" ? darkShades(accent, n.bg) : shades(accent);
  const vars = {};
  for (const [step, value] of Object.entries(p)) vars[`--color-primary-${step}`] = value;
  for (const [step, value] of Object.entries(a)) vars[`--color-accent-${step}`] = value;
  for (const [name, [tint, base, strong]] of Object.entries(STATUS[mode])) {
    vars[`--color-${name}-100`] = tint;
    vars[`--color-${name}-500`] = base;
    vars[`--color-${name}-700`] = strong;
  }
  Object.assign(vars, {
    "--color-background": n.bg,
    "--color-surface": n.surface,
    "--color-surface-raised": n.raised,
    "--color-border": n.border,
    "--color-border-strong": n.borderStrong,
    "--color-text-primary": n.text,
    "--color-text-secondary": n.text2,
    "--color-text-muted": n.muted,
    "--color-text-on-primary": readableOn(primary),
    "--color-text-on-accent": readableOn(accent),
    "--color-link": p[700],
    "--color-overlay": mode === "dark" ? "rgba(0, 0, 0, 0.6)" : "rgba(40, 28, 18, 0.45)",
    "--background-header": n.surface,
    "--background-navbar": n.surface,
    "--gradient-gold": `linear-gradient(135deg, ${mix(accent, "#ffffff", 0.35)} 0%, ${accent} 55%, ${mix(accent, "#000000", 0.18)} 100%)`,
    "--shadow-sm": mode === "dark" ? "0 1px 2px rgba(0, 0, 0, 0.4)" : "0 1px 2px rgba(59, 42, 30, 0.06)",
    "--shadow-md": mode === "dark" ? "0 4px 14px rgba(0, 0, 0, 0.45)" : "0 6px 18px rgba(59, 42, 30, 0.08)",
    "--shadow-lg": mode === "dark" ? "0 14px 36px rgba(0, 0, 0, 0.55)" : "0 16px 40px rgba(59, 42, 30, 0.14)",
  });
  return { mode, vars, prefs };
}

export function readCachedAppearance() {
  try {
    return normalizePreferences(JSON.parse(window.localStorage.getItem(APPEARANCE_KEY) || "null"));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function cacheAppearance(preferences) {
  try { window.localStorage.setItem(APPEARANCE_KEY, JSON.stringify(normalizePreferences(preferences))); } catch { /* blocked storage */ }
}

// Sign-out clears this browser's storage but keeps the look, so the sign-in page does not flash.
export function clearStorageKeepingAppearance() {
  try {
    const saved = window.localStorage.getItem(APPEARANCE_KEY);
    window.localStorage.clear();
    if (saved) window.localStorage.setItem(APPEARANCE_KEY, saved);
  } catch { /* blocked storage */ }
}

let media = null;
let current = null;
const onDeviceChange = () => { if (current?.mode === "auto") applyAppearance(current); };

export function applyAppearance(preferences) {
  const { mode, vars, prefs } = buildTheme(preferences);
  current = prefs;
  const root = document.documentElement;
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  root.dataset.theme = mode;
  const size = TEXT_SIZES.find((s) => s.id === prefs.textSize) || TEXT_SIZES[0];
  for (const [name, px] of Object.entries(FONT_TOKENS)) {
    if (size.scale === 1) root.style.removeProperty(name);
    else root.style.setProperty(name, `${Math.round(px * size.scale * 10) / 10}px`);
  }
  if (size.scale === 1) root.style.removeProperty("font-size");
  else root.style.setProperty("font-size", `${size.scale * 100}%`);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", vars["--color-background"]);
  cacheAppearance(prefs);
  if (!media && typeof window.matchMedia === "function") {
    media = window.matchMedia("(prefers-color-scheme: dark)");
    media?.addEventListener?.("change", onDeviceChange);
  }
  return prefs;
}

// Once at start, before the first render: the copy kept in this browser.
export const startAppearance = () => applyAppearance(readCachedAppearance());

export const currentAppearance = () => current || readCachedAppearance();

export const MESSAGES = {
  tooLight: "הצבע הראשי בהיר מדי: טקסט עליו יהיה קשה לקריאה. אפשר לשמור, אבל מומלץ לבחור צבע כהה יותר",
  lowContrast: "טקסט על הצבע הראשי יהיה קשה לקריאה. אפשר לשמור, אבל מומלץ לבחור צבע אחר",
};

// A warning for custom colours that are hard to read, or "".
export function contrastWarning(preferences) {
  const prefs = normalizePreferences(preferences);
  if (prefs.preset !== "custom") return "";
  const bg = PRESETS["cream-gold"].light.bg;
  if (contrastRatio(prefs.primary, bg) < 3) return MESSAGES.tooLight;
  if (contrastRatio(prefs.primary, readableOn(prefs.primary)) < 4.5) return MESSAGES.lowContrast;
  return "";
}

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

// The Royal Moment palette: cream background, white cards, dark warm text,
// soft gold for main buttons and dark gold for highlights. No green.
const GOLD = "#d5b36d";
const DARK_GOLD = "#96702f";
const DARK_TEXT = "#302820";
const CREAM_LIGHT = { bg: "#faf6ef", surface: "#ffffff", raised: "#ffffff", text: DARK_TEXT, text2: "#756b60", muted: "#756b60", border: "#e6d9c5", borderStrong: "#d8c6a6", hover: "#f3e8d5" };
export const PRESETS = {
  "cream-gold": {
    name: "קרם וזהב",
    primary: GOLD,
    accent: DARK_GOLD,
    light: CREAM_LIGHT,
    dark: { primary: "#c9a45c", bg: "#17120d", surface: "#211a13", raised: "#2a2118", text: "#f3ece0", text2: "#cbbfae", muted: "#a99b88", border: "#3a2f24", borderStrong: "#5a4a36", hover: "#2f2519" },
  },
  "black-gold": {
    name: "שחור וזהב",
    primary: "#1f1b16",
    accent: DARK_GOLD,
    light: { ...CREAM_LIGHT, text: "#1f1b16", text2: "#5f574f", muted: "#5f574f" },
    dark: { primary: "#c9a45c", bg: "#0d0c0b", surface: "#171513", raised: "#201d1a", text: "#f2ece2", text2: "#c4baac", muted: "#a0968a", border: "#2c2824", borderStrong: "#474039", hover: "#25211c" },
  },
};
const PRESET_IDS = [...Object.keys(PRESETS), "custom"];

// Status colours: soft and readable; "done / saved" is dark gold, not green.
const STATUS = {
  light: {
    success: ["#f3e8d5", "#96702f", "#6e5220"], warning: ["#fbefd9", "#b7791f", "#7a4e12"],
    danger: ["#fbe9e7", "#c0453a", "#9b2c22"], info: ["#eef2f7", "#5a6f8a", "#3c4f68"],
  },
  dark: {
    success: ["#2e2414", "#c9a45c", "#e8d3a6"], warning: ["#3a2a0d", "#e0a04a", "#f3d09a"],
    danger: ["#3d1a17", "#e0695e", "#f3b0a8"], info: ["#1d2733", "#8ea3bd", "#c5d2e2"],
  },
};
const FONT_TOKENS = {
  "--fs-xs": 12, "--fs-sm": 14, "--fs-base": 16, "--fs-lg": 18, "--fs-xl": 20, "--fs-2xl": 24, "--fs-3xl": 32,
  "--fs-h1": 28, "--fs-h2": 22, "--fs-h3": 18, "--fs-table": 15, "--fs-button": 15, "--fs-price": 18,
  "--fs-nav": 16, "--fs-input": 16,
};
// Text on a coloured background: white, or the dark warm text (never pure black).
const textOn = (color) => (readableOn(color) === "#ffffff" ? "#ffffff" : DARK_TEXT);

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
  if (prefs.preset === "custom") return { primary: prefs.primary, accent: prefs.accent || DARK_GOLD, neutrals: PRESETS["cream-gold"] };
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
    "--color-text-on-primary": textOn(primary),
    "--color-text-on-accent": textOn(accent),
    "--color-link": mode === "dark" ? mix(GOLD, "#ffffff", 0.2) : mix(DARK_GOLD, "#000000", 0.15),
    "--color-gold": mode === "dark" ? "#c9a45c" : GOLD,
    "--color-gold-dark": mode === "dark" ? GOLD : DARK_GOLD,
    "--color-hover": n.hover,
    "--color-overlay": mode === "dark" ? "rgba(0, 0, 0, 0.6)" : "rgba(40, 28, 18, 0.45)",
    "--background-header": n.surface,
    "--background-navbar": n.surface,
    "--gradient-gold": `linear-gradient(135deg, ${mix(GOLD, "#ffffff", 0.25)} 0%, ${GOLD} 100%)`,
    "--shadow-sm": mode === "dark" ? "0 1px 2px rgba(0, 0, 0, 0.4)" : "0 1px 2px rgba(48, 40, 32, 0.05)",
    "--shadow-md": mode === "dark" ? "0 2px 10px rgba(0, 0, 0, 0.4)" : "0 2px 10px rgba(48, 40, 32, 0.06)",
    "--shadow-lg": mode === "dark" ? "0 12px 32px rgba(0, 0, 0, 0.5)" : "0 12px 32px rgba(48, 40, 32, 0.12)",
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

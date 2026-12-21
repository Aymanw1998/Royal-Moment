import {
  DEFAULT_PREFERENCES, PRESETS, normalizePreferences, buildTheme, applyAppearance,
  readCachedAppearance, cacheAppearance, contrastWarning, APPEARANCE_KEY, clearStorageKeepingAppearance,
} from "./appearance";

const root = () => document.documentElement;
const cssVar = (name) => root().style.getPropertyValue(name);

beforeEach(() => {
  window.localStorage.clear();
  root().removeAttribute("style");
  delete root().dataset.theme;
  window.matchMedia = jest.fn().mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
});

test("two presets, cream and gold first; no green", () => {
  expect(Object.keys(PRESETS)).toEqual(["cream-gold", "black-gold"]);
  expect(PRESETS["cream-gold"].name).toBe("קרם וזהב");
  expect(PRESETS["black-gold"].name).toBe("שחור וזהב");
});

test("normalizePreferences: the same rules as the server; anything broken → its default", () => {
  expect(DEFAULT_PREFERENCES).toEqual({ preset: "cream-gold", primary: "", accent: "", mode: "light", textSize: "normal" });
  expect(normalizePreferences(null)).toEqual(DEFAULT_PREFERENCES);
  expect(normalizePreferences({ preset: "pink", primary: "red", accent: "#C9A45C", mode: "night", textSize: "huge" }))
    .toEqual({ preset: "cream-gold", primary: "", accent: "#c9a45c", mode: "light", textSize: "normal" });
  expect(normalizePreferences({ preset: "custom", primary: "" }).preset).toBe("cream-gold");
  expect(normalizePreferences({ preset: "custom", primary: "#123456", mode: "auto", textSize: "xlarge" }))
    .toEqual({ preset: "custom", primary: "#123456", accent: "", mode: "auto", textSize: "xlarge" });
});

test("buildTheme: cream and gold, light, is the Royal Moment palette", () => {
  const { mode, vars } = buildTheme(DEFAULT_PREFERENCES);
  expect(mode).toBe("light");
  expect(vars["--color-background"]).toBe("#faf6ef");
  expect(vars["--color-surface"]).toBe("#ffffff");
  expect(vars["--color-text-primary"]).toBe("#302820");
  expect(vars["--color-text-secondary"]).toBe("#756b60");
  expect(vars["--color-gold"]).toBe("#d5b36d");
  expect(vars["--color-gold-dark"]).toBe("#96702f");
  expect(vars["--color-border"]).toBe("#e6d9c5");
  expect(vars["--color-hover"]).toBe("#f3e8d5");
  // Main buttons: soft gold with dark text.
  expect(vars["--color-primary-500"]).toBe("#d5b36d");
  expect(vars["--color-text-on-primary"]).toBe("#302820");
});

test("no green anywhere: success is shown in dark gold", () => {
  for (const mode of ["light", "dark"]) {
    const { vars } = buildTheme({ ...DEFAULT_PREFERENCES, mode });
    for (const step of [100, 500, 700]) {
      const [r, g, b] = vars[`--color-success-${step}`].match(/[0-9a-f]{2}/g).map((h) => parseInt(h, 16));
      expect(g > r && g > b).toBe(false);
    }
  }
  expect(buildTheme(DEFAULT_PREFERENCES).vars["--color-success-500"]).toBe("#96702f");
});

test("buildTheme: custom colours replace the preset's; dark mode darkens the surfaces", () => {
  const custom = buildTheme({ ...DEFAULT_PREFERENCES, preset: "custom", primary: "#123456", accent: "#aa7700" });
  expect(custom.vars["--color-primary-500"]).toBe("#123456");
  expect(custom.vars["--color-accent-500"]).toBe("#aa7700");
  const dark = buildTheme({ ...DEFAULT_PREFERENCES, mode: "dark" });
  expect(dark.mode).toBe("dark");
  expect(dark.vars["--color-background"]).not.toBe("#faf6ef");
});

test("auto follows the device", () => {
  window.matchMedia = jest.fn().mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  expect(buildTheme({ ...DEFAULT_PREFERENCES, mode: "auto" }).mode).toBe("dark");
});

test("applyAppearance: CSS variables, data-theme and the text size on <html>, and the cache", () => {
  applyAppearance({ ...DEFAULT_PREFERENCES, mode: "dark", textSize: "large" });
  expect(root().dataset.theme).toBe("dark");
  expect(cssVar("--color-primary-500")).toBe("#c9a45c"); // gold buttons on the dark background
  expect(root().style.fontSize).toBe("112.5%");
  expect(cssVar("--fs-base")).toBe("18px");
  expect(JSON.parse(window.localStorage.getItem(APPEARANCE_KEY)).mode).toBe("dark");
  applyAppearance(DEFAULT_PREFERENCES);
  expect(root().style.fontSize).toBe("");
  expect(cssVar("--fs-base")).toBe("");
});

test("the cache: a broken or missing value reads as the defaults", () => {
  expect(readCachedAppearance()).toEqual(DEFAULT_PREFERENCES);
  window.localStorage.setItem(APPEARANCE_KEY, "{not json");
  expect(readCachedAppearance()).toEqual(DEFAULT_PREFERENCES);
  window.localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ preset: "black-gold", mode: 7 }));
  expect(readCachedAppearance()).toEqual({ ...DEFAULT_PREFERENCES, preset: "black-gold" });
  // The former emerald preset (no green any more) reads as cream and gold.
  window.localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ preset: "emerald-gold" }));
  expect(readCachedAppearance().preset).toBe("cream-gold");
});

test("clearing storage on sign-out keeps the appearance", () => {
  cacheAppearance({ preset: "black-gold" });
  window.localStorage.setItem("accessToken", "x");
  clearStorageKeepingAppearance();
  expect(window.localStorage.getItem("accessToken")).toBeNull();
  expect(readCachedAppearance().preset).toBe("black-gold");
});

test("contrast warning for a primary colour white text cannot be read on", () => {
  expect(contrastWarning(DEFAULT_PREFERENCES)).toBe("");
  expect(contrastWarning({ ...DEFAULT_PREFERENCES, preset: "custom", primary: "#f5e9c9" }))
    .toBe("הצבע הראשי בהיר מדי: טקסט עליו יהיה קשה לקריאה. אפשר לשמור, אבל מומלץ לבחור צבע כהה יותר");
});

test("the menu and input text sizes grow with the text-size setting", () => {
  const { applyAppearance: applyPreferences } = require("./appearance");
  applyPreferences({ preset: "cream-gold", mode: "light", textSize: "large" });
  const css = document.documentElement.style;
  expect(parseFloat(css.getPropertyValue("--fs-nav"))).toBeGreaterThan(16);
  expect(parseFloat(css.getPropertyValue("--fs-input"))).toBeGreaterThan(16);
});

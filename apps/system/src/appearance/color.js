// Small colour helpers for the themes: hex <-> rgb, mixing, the shade scale
// and the WCAG contrast ratio.
export const isHex = (value) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

export function hexToRgb(hex) {
  if (typeof hex !== "string") return null;
  let h = hex.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

export const rgbToHex = (rgb) =>
  `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;

// From a (t = 0) to b (t = 1).
export function mix(a, b, t) {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex(x.map((v, i) => v + (y[i] - v) * t));
}

// 50 (lightest) … 900 (darkest); 500 is the colour itself.
export function shades(hex) {
  return {
    50: mix("#ffffff", hex, 0.07),
    100: mix("#ffffff", hex, 0.14),
    200: mix("#ffffff", hex, 0.28),
    300: mix("#ffffff", hex, 0.45),
    400: mix("#ffffff", hex, 0.72),
    500: rgbToHex(hexToRgb(hex)),
    600: mix(hex, "#000000", 0.12),
    700: mix(hex, "#000000", 0.25),
    800: mix(hex, "#000000", 0.38),
    900: mix(hex, "#000000", 0.5),
  };
}

const channel = (v) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex) => {
  const [r, g, b] = hexToRgb(hex).map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export const DARK_TEXT = "#1b130c";
// White or a near-black, whichever reads better on the colour.
export const readableOn = (hex) => (contrastRatio("#ffffff", hex) >= contrastRatio(DARK_TEXT, hex) ? "#ffffff" : DARK_TEXT);

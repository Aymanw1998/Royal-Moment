import { hexToRgb, rgbToHex, mix, shades, contrastRatio, readableOn, isHex } from "./color";

test("hex parsing and writing", () => {
  expect(hexToRgb("#5a3a22")).toEqual([90, 58, 34]);
  expect(hexToRgb("#FFF")).toEqual([255, 255, 255]);
  expect(hexToRgb("red")).toBeNull();
  expect(rgbToHex([90, 58, 34])).toBe("#5a3a22");
  expect(rgbToHex([300, -4, 12.6])).toBe("#ff000d");
  expect(isHex("#c9a45c")).toBe(true);
  expect(isHex("#c9a45")).toBe(false);
  expect(isHex({})).toBe(false);
});

test("mix goes from the first colour to the second", () => {
  expect(mix("#000000", "#ffffff", 0)).toBe("#000000");
  expect(mix("#000000", "#ffffff", 1)).toBe("#ffffff");
  expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
});

test("shades: ten steps, 500 is the colour itself, light to dark", () => {
  const s = shades("#5a3a22");
  expect(Object.keys(s)).toEqual(["50", "100", "200", "300", "400", "500", "600", "700", "800", "900"]);
  expect(s[500]).toBe("#5a3a22");
  const lum = (hex) => hexToRgb(hex).reduce((a, b) => a + b, 0);
  const order = Object.values(s).map(lum);
  expect(order).toEqual([...order].sort((a, b) => b - a));
});

test("contrast ratio and the readable text colour", () => {
  expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
  expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
  expect(readableOn("#5a3a22")).toBe("#ffffff");
  expect(readableOn("#fffaf1")).not.toBe("#ffffff");
  expect(readableOn("#c9a45c")).not.toBe("#ffffff");
});

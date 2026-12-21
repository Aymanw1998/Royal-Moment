import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, typeInto, settle, byText } from "../../testing/render";
import { savePreferences } from "../../WebServer/services/me";
import { APPEARANCE_KEY } from "../../appearance/appearance";
import AppearanceSettings from "./AppearanceSettings";

jest.mock("../../WebServer/services/me", () => ({ savePreferences: jest.fn() }));

let view;
const root = () => document.documentElement;
const open = async () => {
  view = await render(<I18nProvider><AppearanceSettings /></I18nProvider>);
  return (sel) => view.container.querySelector(sel);
};
const group = (q, label) => q(`[role=radiogroup][aria-label='${label}']`);
const option = (q, label, text) => [...group(q, label).querySelectorAll("[role=radio]")].find((o) => o.textContent.includes(text));

beforeEach(() => {
  window.localStorage.clear();
  root().removeAttribute("style");
  window.matchMedia = jest.fn().mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  savePreferences.mockReset().mockImplementation(async (p) => p);
});
afterEach(async () => { await view.unmount(); });

test("three choices: colours, display and text size; the current one is checked", async () => {
  window.localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ preset: "black-gold", textSize: "large" }));
  const q = await open();
  expect([...group(q, "ערכת צבעים").querySelectorAll("[role=radio]")].map((o) => o.textContent))
    .toEqual(["קרם וזהב", "אמרלד וזהב", "שחור וזהב", "צבעים משלי"]);
  expect([...group(q, "תצוגה").querySelectorAll("[role=radio]")].map((o) => o.textContent)).toEqual(["בהיר", "כהה", "לפי המכשיר"]);
  expect([...group(q, "גודל טקסט").querySelectorAll("[role=radio]")].map((o) => o.textContent)).toEqual(["רגיל", "גדול", "גדול מאוד"]);
  expect(option(q, "ערכת צבעים", "שחור וזהב").getAttribute("aria-checked")).toBe("true");
  expect(option(q, "גודל טקסט", "גדול").getAttribute("aria-checked")).toBe("true");
});

test("a preset is applied at once and saved for the user", async () => {
  const q = await open();
  await click(option(q, "ערכת צבעים", "אמרלד"));
  await settle();
  expect(root().style.getPropertyValue("--color-primary-500")).toBe("#0f5b45");
  expect(savePreferences).toHaveBeenCalledWith(expect.objectContaining({ preset: "emerald-gold" }));
  expect(byText(view.container, "נשמר")).not.toBeNull();
});

test("dark display and a larger text size are applied and saved", async () => {
  const q = await open();
  await click(option(q, "תצוגה", "כהה"));
  await click(option(q, "גודל טקסט", "גדול מאוד"));
  await settle();
  expect(root().dataset.theme).toBe("dark");
  expect(root().style.fontSize).toBe("125%");
  expect(savePreferences).toHaveBeenLastCalledWith(expect.objectContaining({ mode: "dark", textSize: "xlarge" }));
});

test("custom colours: preview while choosing, a contrast warning, saved with the button", async () => {
  const q = await open();
  await click(option(q, "ערכת צבעים", "צבעים משלי"));
  const primary = q("input[name=primary]");
  expect(primary.type).toBe("color");
  expect(q("label[for=appearance-primary]").textContent).toBe("צבע ראשי");
  await typeInto(primary, "#f5e9c9");
  expect(root().style.getPropertyValue("--color-primary-500")).toBe("#f5e9c9");
  expect(q("[data-testid=contrast-warning]").textContent).toMatch(/בהיר מדי/);
  savePreferences.mockClear();
  await click(byText(view.container, "שמירת הצבעים"));
  await settle();
  expect(savePreferences).toHaveBeenCalledWith(expect.objectContaining({ preset: "custom", primary: "#f5e9c9" }));
});

test("a failed save says so and keeps the choice on this device", async () => {
  savePreferences.mockRejectedValue(new Error("offline"));
  const q = await open();
  await click(option(q, "ערכת צבעים", "שחור"));
  await settle();
  expect(q("[role=alert]").textContent).toBe("לא הצלחנו לשמור את המראה. הוא נשמר רק במכשיר הזה");
  expect(JSON.parse(window.localStorage.getItem(APPEARANCE_KEY)).preset).toBe("black-gold");
});

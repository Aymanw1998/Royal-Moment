import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, typeInto, settle, byText } from "../../testing/render";
import { getSettings, saveSettings } from "../../WebServer/services/settings";
import BusinessSettings from "./BusinessSettings";

jest.mock("../../WebServer/services/settings", () => ({ getSettings: jest.fn(), saveSettings: jest.fn() }));

const SETTINGS = {
  business: { name: "אולם רויאל", address: "", phone: "", email: "", taxId: "" },
  vat: { rate: 18, included: true },
  hallPrice: 1500000,
  paymentMethods: ["cash", "credit", "transfer", "check"],
  eventTypes: [{ id: "wedding", name: "חתונה" }, { id: "other", name: "אחר" }],
  documentTexts: { dealTerms: "", paymentTerms: "", cancellationTerms: "", fixedNotes: "" },
  reminders: { daysBefore: [7, 1] },
};
const fieldError = (field, message) => Object.assign(new Error(message), { field, code: "INVALID" });

let view;
const open = async (section, onDirty = () => {}) => {
  view = await render(<I18nProvider><BusinessSettings section={section} onDirty={onDirty} /></I18nProvider>);
  await settle();
  return (sel) => view.container.querySelector(sel);
};
const save = async () => { await click(byText(view.container, "שמירה")); await settle(); };

beforeEach(() => {
  jest.resetAllMocks();
  getSettings.mockResolvedValue(JSON.parse(JSON.stringify(SETTINGS)));
  saveSettings.mockImplementation(async (patch) => ({ ...SETTINGS, ...patch }));
});
afterEach(async () => { await view.unmount(); });

test("business details: loaded, edited and saved; the page reports unsaved edits", async () => {
  const onDirty = jest.fn();
  const q = await open("business", onDirty);
  expect(q("input[name=name]").value).toBe("אולם רויאל");
  await typeInto(q("input[name=address]"), "הרצל 1, חיפה");
  expect(onDirty).toHaveBeenLastCalledWith(true);
  await save();
  expect(saveSettings).toHaveBeenCalledWith({ business: { name: "אולם רויאל", address: "הרצל 1, חיפה", phone: "", email: "", taxId: "" } });
  expect(view.container.textContent).toContain("נשמר");
  expect(onDirty).toHaveBeenLastCalledWith(false);
});

test("money: VAT and payment methods; a refused rate is shown next to it", async () => {
  const q = await open("money");
  expect(q("input[name=rate]").value).toBe("18");
  expect(q("input[name=included]").checked).toBe(true);
  await typeInto(q("input[name=rate]"), "120");
  saveSettings.mockRejectedValueOnce(fieldError("vat.rate", "שיעור המע\"מ צריך להיות מספר בין 0 ל-100"));
  await save();
  expect(q("input[name=rate]").getAttribute("aria-invalid")).toBe("true");
  expect(q("#settings-vat-rate-error").textContent).toBe("שיעור המע\"מ צריך להיות מספר בין 0 ל-100");

  await typeInto(q("input[name=rate]"), "17");
  await click(q("input[name=pay-cash]"));
  await click(q("input[name=pay-other]"));
  await save();
  expect(saveSettings).toHaveBeenLastCalledWith({ vat: { rate: 17, included: true }, hallPrice: 1500000, paymentMethods: ["credit", "transfer", "check", "other"] });
});

test("money: the hall's base price, typed in shekels and saved in agorot", async () => {
  const q = await open("money");
  expect(q("input[name=hallPrice]").value).toBe("15000");
  await typeInto(q("input[name=hallPrice]"), "12,500.50");
  saveSettings.mockResolvedValueOnce({ ...SETTINGS, hallPrice: 1250050 });
  await save();
  expect(saveSettings).toHaveBeenLastCalledWith(expect.objectContaining({ hallPrice: 1250050 }));
  await typeInto(q("input[name=hallPrice]"), "abc");
  await save();
  expect(q("input[name=hallPrice]").getAttribute("aria-invalid")).toBe("true");
});

test("event types: rename, add and remove; existing ids are kept", async () => {
  const q = await open("eventTypes");
  const inputs = () => [...view.container.querySelectorAll("input[name^=type-]")];
  expect(inputs().map((i) => i.value)).toEqual(["חתונה", "אחר"]);
  await click(byText(view.container, "הסרת אחר"));
  await typeInto(q("input[name=newType]"), "בר מצווה");
  await click(byText(view.container, "הוספה"));
  await typeInto(inputs()[0], "חתונה גדולה");
  await save();
  expect(saveSettings).toHaveBeenCalledWith({ eventTypes: [{ id: "wedding", name: "חתונה גדולה" }, { name: "בר מצווה" }] });
});

test("document texts: four texts, saved together", async () => {
  const q = await open("documentTexts");
  expect([...view.container.querySelectorAll("textarea")].map((el) => el.name)).toEqual(["dealTerms", "paymentTerms", "cancellationTerms", "fixedNotes"]);
  const area = q("textarea[name=dealTerms]");
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
  const { act } = require("react");
  await act(async () => { setter.call(area, "מקדמה של 30%"); area.dispatchEvent(new Event("input", { bubbles: true })); });
  await save();
  expect(saveSettings).toHaveBeenCalledWith({ documentTexts: { ...SETTINGS.documentTexts, dealTerms: "מקדמה של 30%" } });
});

test("reminders: add and remove days before the event", async () => {
  const q = await open("reminders");
  expect(view.container.textContent).toContain("7 ימים לפני");
  expect(view.container.textContent).toContain("יום לפני");
  await click(byText(view.container, "הסרת יום לפני"));
  await typeInto(q("input[name=newDay]"), "14");
  await click(byText(view.container, "הוספה"));
  await save();
  expect(saveSettings).toHaveBeenCalledWith({ reminders: { daysBefore: [14, 7] } });
});

test("a failed load says so", async () => {
  getSettings.mockRejectedValue(new Error("אין חיבור לשרת. נסו שוב"));
  await open("business");
  expect(view.container.querySelector("[role=alert]").textContent).toBe("אין חיבור לשרת. נסו שוב");
});

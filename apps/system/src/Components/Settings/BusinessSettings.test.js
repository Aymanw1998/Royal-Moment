import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, typeInto, settle, byText } from "../../testing/render";
import { getSettings, saveSettings } from "../../WebServer/services/settings";
import BusinessSettings from "./BusinessSettings";

jest.mock("../../WebServer/services/settings", () => ({ getSettings: jest.fn(), saveSettings: jest.fn() }));

const SETTINGS = {
  vat: { rate: 18, included: true },
  hallPrice: 1500000,
  paymentMethods: ["credit", "cash", "transfer", "bit"],
  eventTypes: [{ id: "wedding", name: "חתונה" }, { id: "other", name: "אחר" }],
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

test("prices: the hall's price, then the VAT rate, one under the other; no payment methods; unsaved edits reported", async () => {
  const onDirty = jest.fn();
  const q = await open("money", onDirty);
  expect([...view.container.querySelectorAll("label")].map((l) => l.textContent)).toEqual(["מחיר אולם (₪) *", "שיעור מע\"מ (%) *", "המחירים כוללים מע\"מ"]);
  expect(q("input[name^=pay-]")).toBeNull();
  expect(q("input[name=rate]").value).toBe("18");
  await typeInto(q("input[name=rate]"), "19");
  expect(onDirty).toHaveBeenLastCalledWith(true);
  saveSettings.mockRejectedValueOnce(fieldError("vat.rate", "השיעור לא תקין"));
  await save();
  expect(q("#settings-vat-rate-error").textContent).toBe("השיעור לא תקין");
  await typeInto(q("input[name=rate]"), "17");
  await save();
  expect(saveSettings).toHaveBeenLastCalledWith({ hallPrice: 1500000, vat: { rate: 17, included: true } });
  expect(view.container.textContent).toContain("נשמר");
  expect(onDirty).toHaveBeenLastCalledWith(false);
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

test("a failed load says so", async () => {
  getSettings.mockRejectedValue(new Error("אין חיבור לשרת. נסו שוב"));
  await open("money");
  expect(view.container.querySelector("[role=alert]").textContent).toBe("אין חיבור לשרת. נסו שוב");
});

test("reminders: a list of fixed choices, any of them", async () => {
  const q = await open("reminders");
  const boxes = [...view.container.querySelectorAll("input[type=checkbox]")];
  expect(boxes.map((b) => b.closest("label").textContent)).toEqual(["חודש לפני", "שבועיים לפני", "שבוע לפני", "3 ימים לפני", "יום לפני"]);
  expect(boxes.map((b) => b.checked)).toEqual([false, false, true, false, true]);
  await click(q("input[name=day-1]"));
  await click(q("input[name=day-30]"));
  await click(q("input[name=day-3]"));
  await save();
  expect(saveSettings).toHaveBeenCalledWith({ reminders: { daysBefore: [30, 7, 3] } });
});

test("event types: a free search shows only the matching types", async () => {
  const q = await open("eventTypes");
  const names = () => [...view.container.querySelectorAll('input[name^="type-"]')].map((i) => i.value);
  expect(names()).toEqual(["חתונה", "אחר"]);
  await typeInto(q('input[type="search"]'), "חתו");
  expect(names()).toEqual(["חתונה"]);
});

test("prices: every wrong value is shown at once, before sending", async () => {
  const q = await open("money");
  await typeInto(q("input[name=hallPrice]"), "");
  await typeInto(q("input[name=rate]"), "120");
  await save();
  expect(q("#settings-hallPrice-error").textContent).toBe("יש להזין מחיר אולם");
  expect(q("#settings-vat-rate-error").textContent).toBe("שיעור המע״מ צריך להיות בין 0 ל-100");
  expect(saveSettings).not.toHaveBeenCalled();
});

test("event types: an empty or repeated name is refused at its own row, and a repeated new one is not added", async () => {
  const q = await open("eventTypes");
  await typeInto(q("input[name=newType]"), "חתונה");
  await click(byText(view.container, "הוספה"));
  expect(q("#settings-newType-error").textContent).toBe("סוג האירוע הזה כבר ברשימה");
  expect(view.container.querySelectorAll('input[name^="type-"]')).toHaveLength(2);
  await typeInto(q("input[name=newType]"), "");
  await typeInto(q("input[name=type-0]"), " ");
  await save();
  expect(q("#settings-type-0-error").textContent).toBe("יש להזין שם לסוג האירוע");
  await typeInto(q("input[name=type-0]"), "אחר");
  expect(q("#settings-type-0-error").textContent).toBe("סוג האירוע הזה כבר ברשימה");
  expect(saveSettings).not.toHaveBeenCalled();
});

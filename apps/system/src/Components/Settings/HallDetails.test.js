import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, typeInto, settle, byText } from "../../testing/render";
import { getHall, saveHall, uploadLogo, removeLogo, logoUrl } from "../../WebServer/services/halls";
import { ask } from "../Provides/confirmBus";
import HallDetails from "./HallDetails";

jest.mock("../../WebServer/services/halls", () => ({
  getHall: jest.fn(), saveHall: jest.fn(), uploadLogo: jest.fn(), removeLogo: jest.fn(), logoUrl: jest.fn(), MAX_LOGO_BYTES: 1024 * 1024,
}));
jest.mock("../Provides/confirmBus", () => ({ ask: jest.fn() }));

const HALL = { id: "h1", name: "אולם אור", address: "הרצל 1, חיפה", phone: "+97241234567", businessNumber: "123456789", hasLogo: true, logoVersion: 2 };
let view;
const open = async (onDirty = () => {}) => {
  view = await render(<I18nProvider><HallDetails onDirty={onDirty} /></I18nProvider>);
  await settle();
  return (sel) => view.container.querySelector(sel);
};
const choose = async (input, file) => {
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await click(input); // no-op; then the change
  const { act } = require("react");
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await settle();
};

beforeEach(() => {
  jest.resetAllMocks();
  getHall.mockResolvedValue(HALL);
  logoUrl.mockImplementation(async (h) => `blob:logo-${h.logoVersion}`);
});
afterEach(async () => { await view.unmount(); });

test("the details load and save; unsaved edits are reported", async () => {
  const dirty = jest.fn();
  saveHall.mockImplementation(async (d) => ({ ...HALL, ...d }));
  const q = await open(dirty);
  expect(q("#hall-name").value).toBe("אולם אור");
  expect(q("#hall-businessNumber").value).toBe("123456789");
  await typeInto(q("#hall-address"), "יפו 5, ירושלים");
  expect(dirty).toHaveBeenLastCalledWith(true);
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(saveHall).toHaveBeenCalledWith({ name: "אולם אור", address: "יפו 5, ירושלים", phone: "04-123-4567", businessNumber: "123456789" });
  expect(dirty).toHaveBeenLastCalledWith(false);
});

test("a server refusal shows next to its field", async () => {
  saveHall.mockRejectedValue(Object.assign(new Error("מספר העוסק צריך להכיל עד 9 ספרות"), { field: "businessNumber" }));
  const q = await open();
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(q("#hall-businessNumber-error").textContent).toBe("מספר העוסק צריך להכיל עד 9 ספרות");
});

test("the logo: a preview; a file over 1 MB is refused here; a new one replaces it without asking", async () => {
  uploadLogo.mockResolvedValue({ ...HALL, logoVersion: 3 });
  const q = await open();
  expect(q("img[data-testid=hall-logo]").getAttribute("src")).toBe("blob:logo-2");
  const input = q("input[type=file]");
  expect(input.getAttribute("accept")).toBe("image/png,image/jpeg");
  await choose(input, new File([new Uint8Array(2 * 1024 * 1024)], "big.png", { type: "image/png" }));
  expect(view.container.textContent).toContain("הקובץ גדול מ-1MB");
  expect(uploadLogo).not.toHaveBeenCalled();
  await choose(input, new File([new Uint8Array(10)], "logo.png", { type: "image/png" }));
  expect(ask).not.toHaveBeenCalled();
  expect(uploadLogo).toHaveBeenCalled();
  expect(q("img[data-testid=hall-logo]").getAttribute("src")).toBe("blob:logo-3");
});

test("removing the logo asks first", async () => {
  ask.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  removeLogo.mockResolvedValue({ ...HALL, hasLogo: false, logoVersion: 3 });
  const q = await open();
  await click(byText(view.container, "הסרת לוגו"));
  await settle();
  expect(removeLogo).not.toHaveBeenCalled();
  await click(byText(view.container, "הסרת לוגו"));
  await settle();
  expect(removeLogo).toHaveBeenCalled();
  expect(q("img[data-testid=hall-logo]")).toBeNull();
  // Without its own logo the hall shows the system's, and says so.
  expect(q("img[data-testid=system-logo]")).not.toBeNull();
  expect(view.container.textContent).toContain("מוצג לוגו המערכת");
  expect(view.container.textContent).toContain("העלאת לוגו");
});

test("the logo sits in its own framed box, with its buttons beside it", async () => {
  const q = await open();
  const box = q("[data-testid=logo-box]");
  expect(box.querySelector("img[data-testid=hall-logo]")).not.toBeNull();
  expect(box.textContent).toContain("החלפת לוגו");
  expect(box.textContent).toContain("הסרת לוגו");
});

test("the hall's phone: any Israeli number (a landline too); a wrong one is caught at its field before saving", async () => {
  const q = await open();
  await typeInto(q("#hall-phone"), "12345");
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(q("#hall-phone-error").textContent).toBe("מספר הטלפון אינו תקין, למשל 050-123-4567 או 04-123-4567");
  expect(saveHall).not.toHaveBeenCalled();
  saveHall.mockImplementation(async (d) => ({ ...HALL, ...d }));
  await typeInto(q("#hall-phone"), "04-8123456");
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(saveHall).toHaveBeenCalled();
});

test("the hall's name is required; it and a wrong business number are shown together", async () => {
  const q = await open();
  await typeInto(q("#hall-name"), "");
  await typeInto(q("#hall-businessNumber"), "12-3");
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(q("#hall-name-error").textContent).toBe("יש להזין שם אולם");
  expect(q("#hall-businessNumber-error").textContent).toBe("מספר העוסק צריך להכיל ספרות בלבד, עד 9");
  expect(saveHall).not.toHaveBeenCalled();
});

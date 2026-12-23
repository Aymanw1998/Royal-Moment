import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, typeInto, settle, byText } from "../../testing/render";
import { listUsers, createUser, updateUser, setUserPassword } from "../../WebServer/services/users";
import { ask } from "../Provides/confirmBus";
import UsersSettings from "./UsersSettings";

jest.mock("../../WebServer/services/users", () => ({ listUsers: jest.fn(), createUser: jest.fn(), updateUser: jest.fn(), setUserPassword: jest.fn() }));
jest.mock("../Provides/confirmBus", () => ({ ask: jest.fn() }));

const ME = { id: "me", firstName: "דנה", lastName: "כהן", phone: "0501234567", tz: "", email: "", active: true };
const OTHER = { id: "u2", firstName: "יוסי", lastName: "לוי", phone: "+972527654321", tz: "123456782", email: "y@example.com", active: true };
const fieldError = (field, message, code = "INVALID") => Object.assign(new Error(message), { field, code });

let view;
const open = async () => {
  view = await render(<I18nProvider><UsersSettings /></I18nProvider>);
  await settle();
  return (sel) => view.container.querySelector(sel);
};
const rowOf = (name) => [...view.container.querySelectorAll("tbody tr")].find((tr) => tr.textContent.includes(name));
const buttonIn = (el, text) => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === text);

beforeEach(() => {
  jest.resetAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem("user_id", "me");
  listUsers.mockResolvedValue([ME, OTHER]);
});
afterEach(async () => { await view.unmount(); });

test("the list: name, phone, ID number, email and status", async () => {
  await open();
  const row = rowOf("יוסי לוי");
  expect(row.textContent).toContain("052-765-4321");
  expect(row.textContent).toContain("123456782");
  expect(row.textContent).toContain("y@example.com");
  expect(row.textContent).toContain("פעיל");
});

test("no deactivate button on one's own row", async () => {
  await open();
  expect(buttonIn(rowOf("דנה כהן"), "השבתה")).toBeUndefined();
  expect(buttonIn(rowOf("יוסי לוי"), "השבתה")).toBeDefined();
});

test("a new user: the server's refusal is shown next to its field; then it is created", async () => {
  const q = await open();
  await click(byText(view.container, "משתמש חדש"));
  await typeInto(q("input[name=tz]"), "000000018");
  await typeInto(q("input[name=city]"), "רמלה");
  await typeInto(q("input[name=firstName]"), "רונית");
  await typeInto(q("input[name=lastName]"), "שמש");
  await typeInto(q("input[name=phone]"), "052-765-4321");
  await typeInto(q("input[name=password]"), "Strong-Pass-1");
  createUser.mockRejectedValueOnce(fieldError("phone", "מספר הטלפון כבר רשום אצל משתמש אחר", "PHONE_TAKEN"));
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(q("input[name=phone]").getAttribute("aria-invalid")).toBe("true");
  expect(q("#user-phone-error").textContent).toBe("מספר הטלפון כבר רשום אצל משתמש אחר");

  createUser.mockResolvedValueOnce({ ...OTHER, id: "u3", firstName: "רונית", lastName: "שמש", phone: "0541112222" });
  listUsers.mockResolvedValue([ME, OTHER, { ...OTHER, id: "u3", firstName: "רונית", lastName: "שמש", phone: "0541112222" }]);
  await typeInto(q("input[name=phone]"), "054-111-2222");
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(createUser).toHaveBeenLastCalledWith({ firstName: "רונית", lastName: "שמש", phone: "054-111-2222", tz: "000000018", city: "רמלה", street: "", gender: "", birth_date: "", email: "", password: "Strong-Pass-1" });
  expect(rowOf("רונית שמש")).toBeDefined();
  expect(q("[role=dialog]")).toBeNull();
});

test("the form opens in a window; saving it empty shows every required field at once", async () => {
  const q = await open();
  await click(byText(view.container, "משתמש חדש"));
  expect(q("[role=dialog] h2").textContent).toBe("משתמש חדש");
  await click(byText(view.container, "שמירה"));
  await settle();
  const wrong = [...view.container.querySelectorAll("[id$=-error]")].map((e) => e.textContent);
  expect(wrong).toEqual(["יש להזין מספר תעודת זהות", "יש להזין שם פרטי", "יש להזין שם משפחה", "יש להזין סיסמה"]);
  expect(document.activeElement).toBe(q("input[name=tz]"));
  expect(createUser).not.toHaveBeenCalled();
});

test("a short new password is refused at its field before sending", async () => {
  const q = await open();
  await click(buttonIn(rowOf("יוסי לוי"), "סיסמה חדשה"));
  await typeInto(q("input[name=newPassword]"), "1234");
  await click(byText(view.container, "שמירת הסיסמה"));
  expect(q("#user-new-password-error").textContent).toBe("הסיסמה צריכה להכיל לפחות 8 תווים (הוזנו 4)");
  expect(setUserPassword).not.toHaveBeenCalled();
});

test("edit: the phone can change; no password field in the edit form", async () => {
  const q = await open();
  await click(buttonIn(rowOf("יוסי לוי"), "עריכה"));
  expect(q("input[name=tz]").getAttribute("aria-required")).toBe("true");
  expect(q("input[name=phone]").getAttribute("aria-required")).toBeNull();
  expect(q("input[name=firstName]").value).toBe("יוסי");
  expect(q("input[name=password]")).toBeNull();
  updateUser.mockResolvedValue({ ...OTHER, phone: "0509998888" });
  await typeInto(q("input[name=phone]"), "0509998888");
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(updateUser).toHaveBeenCalledWith("u2", { city: "", street: "", gender: "", birth_date: "", firstName: "יוסי", lastName: "לוי", phone: "0509998888", tz: "123456782", email: "y@example.com" });
});

test("deactivate asks first; a refusal from the server is shown", async () => {
  await open();
  ask.mockResolvedValueOnce(false);
  await click(buttonIn(rowOf("יוסי לוי"), "השבתה"));
  await settle();
  expect(updateUser).not.toHaveBeenCalled();

  ask.mockResolvedValueOnce(true);
  updateUser.mockRejectedValueOnce(fieldError("", "חייב להישאר לפחות משתמש פעיל אחד", "LAST_ACTIVE"));
  await click(buttonIn(rowOf("יוסי לוי"), "השבתה"));
  await settle();
  expect(updateUser).toHaveBeenCalledWith("u2", { active: false });
  expect(view.container.querySelector("[role=alert]").textContent).toBe("חייב להישאר לפחות משתמש פעיל אחד");
});

test("an inactive user can be activated again", async () => {
  listUsers.mockResolvedValue([ME, { ...OTHER, active: false }]);
  await open();
  await click([...view.container.querySelectorAll('[role="tab"]')][1]); // the inactive ones
  expect(rowOf("יוסי לוי").textContent).toContain("מושבת");
  updateUser.mockResolvedValue({ ...OTHER, active: true });
  await click(buttonIn(rowOf("יוסי לוי"), "הפעלה"));
  await settle();
  expect(updateUser).toHaveBeenCalledWith("u2", { active: true });
});

test("set a new password for a user", async () => {
  const q = await open();
  await click(buttonIn(rowOf("יוסי לוי"), "סיסמה חדשה"));
  await typeInto(q("input[name=newPassword]"), "Brand-New-Pass-2");
  setUserPassword.mockResolvedValue({ ok: true });
  await click(byText(view.container, "שמירת הסיסמה"));
  await settle();
  expect(setUserPassword).toHaveBeenCalledWith("u2", "Brand-New-Pass-2");
  expect(view.container.textContent).toContain("הסיסמה עודכנה. ההתחברויות של המשתמש הסתיימו");
});

test("an open form with typing reports unsaved edits; closing it clears them", async () => {
  const onDirty = jest.fn();
  view = await render(<I18nProvider><UsersSettings onDirty={onDirty} /></I18nProvider>);
  await settle();
  await click(byText(view.container, "משתמש חדש"));
  expect(onDirty).not.toHaveBeenLastCalledWith(true);
  await typeInto(view.container.querySelector("input[name=firstName]"), "רון");
  expect(onDirty).toHaveBeenLastCalledWith(true);
  ask.mockResolvedValueOnce(true); // closing with edits asks first
  await click(byText(view.container, "ביטול"));
  await settle();
  expect(onDirty).toHaveBeenLastCalledWith(false);
});

test("users: active and inactive as tabs, free search, and an order beside it", async () => {
  const OFF = { id: "u3", firstName: "אבי", lastName: "מזרחי", phone: "0531112222", tz: "", email: "", active: false };
  listUsers.mockResolvedValue([ME, OTHER, OFF]);
  const q = await open();
  const tabs = () => [...view.container.querySelectorAll('[role="tab"]')];
  expect(tabs().map((t) => t.textContent)).toEqual(["פעילים2", "מושבתים1"]);
  expect(rowOf("אבי מזרחי")).toBeUndefined();
  await click(tabs()[1]);
  expect(rowOf("אבי מזרחי")).toBeTruthy();
  expect(rowOf("יוסי לוי")).toBeUndefined();
  await click(tabs()[0]);
  await typeInto(q('input[type="search"]'), "0527");
  expect(rowOf("יוסי לוי")).toBeTruthy();
  expect(rowOf("דנה כהן")).toBeUndefined();
  await typeInto(q('input[type="search"]'), "");
  const sort = q('select[name="sort"]');
  const { act } = require("react");
  await act(async () => { sort.value = "-name"; sort.dispatchEvent(new Event("change", { bubbles: true })); });
  expect([...view.container.querySelectorAll("tbody tr")].map((tr) => tr.querySelector("td span").textContent)).toEqual(["יוסי לוי", "דנה כהן"]);
});

test("a wrong ID number or phone is caught at its field before anything is sent; the password fields have an eye", async () => {
  const q = await open();
  await click(byText(view.container, "משתמש חדש"));
  expect(q("button[aria-controls=user-password]")).not.toBeNull();
  await typeInto(q("input[name=tz]"), "123456789");
  await typeInto(q("input[name=firstName]"), "רונית");
  await typeInto(q("input[name=lastName]"), "שמש");
  await typeInto(q("input[name=password]"), "Strong-Pass-1");
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(q("#user-tz-error").textContent).toBe("מספר תעודת הזהות אינו תקין");
  await typeInto(q("input[name=tz]"), "000000018");
  await typeInto(q("input[name=phone]"), "04-1234567");
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(q("#user-phone-error").textContent).toBe("יש להזין מספר נייד ישראלי, למשל 050-123-4567");
  expect(createUser).not.toHaveBeenCalled();
  ask.mockResolvedValueOnce(true);
  await click(byText(view.container, "ביטול"));
  await settle();
  await click(buttonIn(rowOf("יוסי לוי"), "סיסמה חדשה"));
  expect(q("button[aria-controls=user-new-password]")).not.toBeNull();
});

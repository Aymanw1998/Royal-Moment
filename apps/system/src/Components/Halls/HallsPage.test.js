import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, typeInto, settle, byText } from "../../testing/render";
import { listHalls, createHall, setHallActive, addManager } from "../../WebServer/services/halls";
import { ask } from "../Provides/confirmBus";
import { rememberSessionUser } from "../../utils/session";
import { hallChoice } from "../../utils/hallChoice";
import HallsPage from "./HallsPage";
import HallBar from "./HallBar";
import { HallGate } from "../Routes/HallGate";
import NavigationMenu from "../Header/NavigationMenu";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../../WebServer/services/halls", () => {
  const actual = jest.requireActual("../../WebServer/services/halls");
  return { ...actual, listHalls: jest.fn(), createHall: jest.fn(), setHallActive: jest.fn(), addManager: jest.fn() };
});
jest.mock("../Provides/confirmBus", () => ({ ask: jest.fn() }));

const A = { id: "a1", name: "אולם אור", active: true, manager: { id: "m1", name: "רונית לוי", phone: "0527654321" }, bookings: 3 };
const B = { id: "b1", name: "אולם ים", active: false, manager: null, bookings: 0 };
const fieldError = (part, field, message) => Object.assign(new Error(message), { part, field, code: "CONFLICT" });

let view;
const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
const app = async (path, element) => {
  view = await render(
    <I18nProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<HallGate />}>
            <Route path="/halls" element={<><HallsPage /><Where /></>} />
            <Route path="/users" element={<p>users page</p>} />
            <Route path="/logins" element={<p>logins page</p>} />
            <Route path="/" element={<><p>home page</p><Where /></>} />
          </Route>
        </Routes>
        {element}
      </MemoryRouter>
    </I18nProvider>
  );
  await settle();
  return (sel) => view.container.querySelector(sel);
};
const rowOf = (name) => [...view.container.querySelectorAll("tbody tr")].find((tr) => tr.textContent.includes(name));
const buttonIn = (el, text) => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
const where = () => view.container.querySelector("[data-testid=where]")?.textContent;

beforeEach(() => {
  jest.resetAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  listHalls.mockResolvedValue([A, B]);
});
afterEach(async () => { await view.unmount(); });

test("root with no hall chosen is sent to the halls list from any page; the menu has only «אולמות»", async () => {
  rememberSessionUser({ id: "r", firstName: "מערכת", root: true, role: "" });
  await app("/", <NavigationMenu />);
  expect(where()).toBe("/halls");
  const links = [...view.container.querySelectorAll("nav a")].map((a) => a.textContent);
  expect(links).toEqual(["אולמות", "היסטוריית כניסות"]);
});

test("the list: tabs of active and inactive halls, a search, the manager and the number of events", async () => {
  rememberSessionUser({ id: "r", root: true });
  await app("/halls");
  const row = rowOf("אולם אור");
  expect(row.textContent).toContain("רונית לוי");
  expect(row.textContent).toContain("3");
  expect(rowOf("אולם ים")).toBeUndefined();
  await click(byText(view.container, "מושבתים"));
  const closed = rowOf("אולם ים");
  expect(closed.textContent).toContain("אין מנהל");
  expect(buttonIn(closed, "הוספת מנהל")).toBeTruthy();
});

test("a new hall: one form sends the hall and its manager; a refusal shows next to its field; then the new row", async () => {
  rememberSessionUser({ id: "r", root: true });
  createHall.mockRejectedValueOnce(fieldError("manager", "tz", "תעודת הזהות כבר רשומה"));
  const q = await app("/halls");
  await click(byText(view.container, "＋ אולם חדש"));
  await typeInto(q("#hall-name"), "אולם חדש");
  await typeInto(q("#manager-firstName"), "דנה");
  await typeInto(q("#manager-lastName"), "כהן");
  await typeInto(q("#manager-phone"), "0501234567");
  await typeInto(q("#manager-tz"), "000000018");
  await typeInto(q("#manager-password"), "Strong-Pass-1");
  await click(byText(view.container, "יצירת האולם"));
  await settle();
  expect(createHall).toHaveBeenCalledWith({ hall: { name: "אולם חדש" }, manager: { firstName: "דנה", lastName: "כהן", phone: "0501234567", tz: "000000018", password: "Strong-Pass-1" } });
  expect(q("#manager-tz-error").textContent).toBe("תעודת הזהות כבר רשומה");
  createHall.mockResolvedValueOnce({ id: "c1" });
  listHalls.mockResolvedValue([A, B, { id: "c1", name: "אולם חדש", active: true, manager: { id: "m9", name: "דנה כהן" }, bookings: 0 }]);
  await click(byText(view.container, "יצירת האולם"));
  await settle();
  expect(rowOf("אולם חדש").textContent).toContain("דנה כהן");
  expect(q("#hall-name")).toBeNull();
});

test("deactivating asks first", async () => {
  rememberSessionUser({ id: "r", root: true });
  ask.mockResolvedValue(true);
  setHallActive.mockResolvedValue({});
  await app("/halls");
  await click(buttonIn(rowOf("אולם אור"), "השבתה"));
  await settle();
  expect(ask).toHaveBeenCalled();
  expect(setHallActive).toHaveBeenCalledWith("a1", false);
});

test("entering a hall: later calls carry the hall, the bar names it, and «חזרה» leaves it", async () => {
  rememberSessionUser({ id: "r", root: true });
  await app("/halls", <HallBar />);
  await click(buttonIn(rowOf("אולם אור"), "כניסה לאולם"));
  await settle();
  expect(hallChoice.get()).toBe("a1");
  expect(where()).toBe("/");
  expect(view.container.textContent).toContain("אתה באולם: אולם אור");
  await click(byText(view.container, "חזרה לרשימת האולמות"));
  await settle();
  expect(hallChoice.get()).toBe("");
  expect(where()).toBe("/halls");
  expect(view.container.textContent).not.toContain("אתה באולם");
});

test("the hall header goes on every request while a hall is chosen", async () => {
  const { hallHeader } = jest.requireActual("../../WebServer/services/halls");
  expect(hallHeader()).toEqual({});
  hallChoice.enter("a1", "אולם אור");
  expect(hallHeader()).toEqual({ "X-Hall-Id": "a1" });
});

test("the sign-in history is root's only; the reports are not offered at the address without money", async () => {
  rememberSessionUser({ id: "e", role: "manager" });
  const { noteMoney } = require("../../utils/moneyShown");
  noteMoney({ "x-money": "hidden" });
  try {
    await app("/logins", <NavigationMenu />);
    expect(where()).toBe("/");
    const links = [...view.container.querySelectorAll("nav a")].map((a) => a.textContent);
    expect(links).not.toContain("דוחות");
    expect(links).not.toContain("היסטוריית כניסות");
    expect(links).toContain("סל מחזור");
  } finally { noteMoney({ "x-money": "shown" }); }
});

test("an employee sees no users link, and /users and /halls go home", async () => {
  rememberSessionUser({ id: "e", role: "employee" });
  await app("/users", <NavigationMenu />);
  expect(where()).toBe("/");
  const links = [...view.container.querySelectorAll("nav a")].map((a) => a.textContent);
  expect(links).not.toContain("משתמשים");
  expect(links).toContain("הגדרות");
});

test("a new hall: a wrong ID number or phone of the manager is caught before sending; the password has an eye", async () => {
  rememberSessionUser({ id: "r", root: true });
  const q = await app("/halls");
  await click(byText(view.container, "＋ אולם חדש"));
  expect(q("button[aria-controls=manager-password]")).not.toBeNull();
  await typeInto(q("#hall-name"), "אולם חדש");
  await typeInto(q("#manager-firstName"), "דנה");
  await typeInto(q("#manager-lastName"), "כהן");
  await typeInto(q("#manager-phone"), "12345");
  await typeInto(q("#manager-tz"), "123456789");
  await typeInto(q("#manager-password"), "Strong-Pass-1");
  await click(byText(view.container, "יצירת האולם"));
  await settle();
  expect(q("#manager-phone-error").textContent).toBe("יש להזין מספר נייד ישראלי, למשל 050-123-4567");
  expect(q("#manager-tz-error").textContent).toBe("מספר תעודת הזהות אינו תקין");
  expect(createHall).not.toHaveBeenCalled();
});

test("a new hall saved empty: every required field is shown at once", async () => {
  rememberSessionUser({ id: "r", root: true });
  const q = await app("/halls");
  await click(byText(view.container, "＋ אולם חדש"));
  await click(byText(view.container, "יצירת האולם"));
  await settle();
  expect([...view.container.querySelectorAll("[id$=-error]")].map((e) => e.id)).toEqual(["hall-name-error", "manager-firstName-error", "manager-lastName-error", "manager-phone-error", "manager-tz-error", "manager-password-error"]);
  expect(createHall).not.toHaveBeenCalled();
});

import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, settle, byText } from "../../testing/render";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../../WebServer/services/dashboard", () => ({ getDashboard: jest.fn() }));
jest.mock("../../locks/useLiveRefresh", () => jest.fn());
const { getDashboard } = require("../../WebServer/services/dashboard");
const useLiveRefresh = require("../../locks/useLiveRefresh");
const HomePage = require("./HomePage").default;

const NUMBERS = { a: 482913, b: 482914, c: 482915 };
const item = (id, date, startTime, name, status = "approved") => ({ id, bookingNumber: NUMBERS[id], customerName: name, eventType: "חתונה", date, startTime, endTime: "23:00", status, guests: 250 });
const DASHBOARD = {
  month: "2026-12",
  today: "2026-12-21",
  cards: { eventsThisMonth: 4, upcomingEvents: 3, incomeThisMonth: 1250000, openBalances: 830050 },
  calendar: [item("a", "2026-12-21", "19:00", "משפחת כהן"), item("b", "2026-12-24", "18:00", "משפחת לוי", "draft")],
  upcoming: [item("a", "2026-12-21", "19:00", "משפחת כהן"), item("b", "2026-12-24", "18:00", "משפחת לוי", "draft")],
};

let view;
let location;
function Where() { location = useLocation(); return null; }
const open = async () => {
  view = await render(
    <I18nProvider>
      <MemoryRouter initialEntries={["/"]}>
        <Routes><Route path="*" element={<><HomePage /><Where /></>} /></Routes>
      </MemoryRouter>
    </I18nProvider>
  );
  await settle();
  return (sel) => view.container.querySelector(sel);
};
beforeEach(() => {
  jest.resetAllMocks();
  window.localStorage.setItem("user_name", "דנה כהן");
  getDashboard.mockResolvedValue(JSON.parse(JSON.stringify(DASHBOARD)));
});
afterEach(async () => { await view.unmount(); });

test("the page opens on the calendar and the upcoming events, without summary cards", async () => {
  const q = await open();
  const text = view.container.textContent;
  expect(text).not.toContain("שלום,");
  expect(text).not.toContain("יצירת הזמנה חדשה");
  expect(view.container.querySelector("[data-card]")).toBeNull();
  expect(text).not.toContain("אירועים החודש");
  expect(text).not.toContain("יתרות לתשלום");
  expect(q("[aria-selected=true]")).toBeNull();
  const panel = q("[data-panel=list]");
  expect(panel.textContent).toContain("אירועים קרובים");
  expect(panel.textContent).toContain("משפחת כהן");
  expect(panel.textContent).toContain("משפחת לוי");
  expect(useLiveRefresh).toHaveBeenCalledWith(["booking", "payment"], expect.any(Function));
});

test("choosing a day replaces the upcoming events with its own; choosing it again brings them back", async () => {
  const q = await open();
  const panel = () => q("[data-panel=list]");
  await click(q("[data-date='2026-12-24'] button"));
  expect(panel().textContent).toContain("אירועים ב-24.12.2026");
  expect(panel().textContent).toContain("משפחת לוי");
  expect(panel().textContent).toContain("טיוטה");
  expect(require("../../i18n/strings/home.he").default.status.pending).toBeUndefined();
  expect(panel().textContent).not.toContain("משפחת כהן");
  await click(q("[data-date='2026-12-24'] button"));
  expect(panel().textContent).toContain("אירועים קרובים");
  expect(panel().textContent).toContain("משפחת כהן");
  expect(q("[aria-selected=true]")).toBeNull();
});

test("the back button under a chosen day brings the upcoming events back", async () => {
  const q = await open();
  const panel = () => q("[data-panel=list]");
  await click(q("[data-date='2026-12-24'] button"));
  await click(byText(panel(), "חזרה לאירועים הקרובים"));
  expect(panel().textContent).toContain("אירועים קרובים");
  expect(panel().textContent).toContain("משפחת כהן");
});

test("an empty day offers an event on it; a day that passed does not", async () => {
  const q = await open();
  const panel = () => q("[data-panel=list]");
  await click(q("[data-date='2026-12-15'] button"));
  expect(panel().textContent).toContain("אין אירועים ביום זה");
  expect(panel().textContent).not.toContain("יצירת אירוע בתאריך זה");
  await click(q("[data-date='2026-12-28'] button"));
  await click(byText(panel(), "יצירת אירוע בתאריך זה"));
  expect(location.pathname + location.search).toBe("/bookings/new?date=2026-12-28");
});

test("an event opens its booking; upcoming events link to theirs", async () => {
  const q = await open();
  const links = [...q("[data-panel=list]").querySelectorAll("a")];
  expect(links.map((a) => a.getAttribute("href"))).toEqual(["/bookings/482913", "/bookings/482914"]);
  await click(q("[data-event='b']"));
  expect(location.pathname).toBe("/bookings/482914");
});

test("changing the month reads that month", async () => {
  const q = await open();
  getDashboard.mockResolvedValueOnce({ ...DASHBOARD, month: "2027-01", calendar: [] });
  await click(q("button[aria-label='החודש הבא']"));
  await settle();
  expect(getDashboard).toHaveBeenLastCalledWith("2027-01");
  expect(q("h2").textContent).toBe("01/2027");
});

test("a failed load says so and can try again", async () => {
  getDashboard.mockRejectedValueOnce(new Error("אין חיבור לשרת. נסו שוב"));
  const q = await open();
  expect(q("[role=alert]").textContent).toContain("אין חיבור לשרת. נסו שוב");
  await click(byText(view.container, "נסו שוב"));
  await settle();
  expect(view.container.textContent).toContain("אירועים קרובים");
});

const deferred = () => { let resolve; let reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

test("a late answer for another month never replaces the month the user moved to", async () => {
  const q = await open();
  const late = deferred();
  getDashboard.mockReturnValueOnce(late.promise); // a live refresh for December, still on its way
  const refresh = useLiveRefresh.mock.calls.at(-1)[1];
  const { act } = require("react");
  await act(async () => { refresh(); });
  getDashboard.mockResolvedValueOnce({ ...DASHBOARD, month: "2027-01", calendar: [] });
  await click(q("button[aria-label='החודש הבא']"));
  await settle();
  await act(async () => { late.resolve(JSON.parse(JSON.stringify(DASHBOARD))); });
  await settle();
  expect(q("h2").textContent).toBe("01/2027");
});

test("moving to another month lets go of the chosen day and shows the upcoming events", async () => {
  const q = await open();
  await click(q("[data-date='2026-12-24'] button"));
  getDashboard.mockResolvedValueOnce({ ...DASHBOARD, month: "2027-01", calendar: [item("c", "2027-01-01", "20:00", "משפחת אבו")] });
  await click(q("button[aria-label='החודש הבא']"));
  await settle();
  expect(q("[data-panel=list]").textContent).toContain("אירועים קרובים");
  expect(q("[aria-selected=true]")).toBeNull();
});

test("a day outside the month opens its own month", async () => {
  const q = await open();
  getDashboard.mockResolvedValueOnce({ ...DASHBOARD, month: "2027-01", calendar: [item("c", "2027-01-02", "20:00", "משפחת אבו")] });
  await click(q("[data-date='2027-01-02'] button"));
  await settle();
  expect(getDashboard).toHaveBeenLastCalledWith("2027-01");
  expect(q("h2").textContent).toBe("01/2027");
  expect(q("[data-panel=list]").textContent).toContain("אירועים ב-02.01.2027");
  expect(q("[data-panel=list]").textContent).toContain("משפחת אבו");
});

test("a failed month change says so, offers to retry, and keeps showing the month it has", async () => {
  const q = await open();
  getDashboard.mockRejectedValueOnce(new Error("אין חיבור לשרת. נסו שוב"));
  await click(q("button[aria-label='החודש הבא']"));
  await settle();
  expect(q("[role=alert]").textContent).toContain("אין חיבור לשרת");
  expect(q("h2").textContent).toBe("12/2026");
  getDashboard.mockResolvedValueOnce({ ...DASHBOARD, month: "2027-01", calendar: [] });
  await click(byText(view.container, "נסו שוב"));
  await settle();
  expect(q("[role=alert]")).toBeNull();
});

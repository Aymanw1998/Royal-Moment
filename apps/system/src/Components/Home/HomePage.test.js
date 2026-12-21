import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, settle, byText } from "../../testing/render";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../../WebServer/services/dashboard", () => ({ getDashboard: jest.fn() }));
jest.mock("../../locks/useLiveRefresh", () => jest.fn());
const { getDashboard } = require("../../WebServer/services/dashboard");
const useLiveRefresh = require("../../locks/useLiveRefresh");
const HomePage = require("./HomePage").default;

const item = (id, date, startTime, name, status = "approved") => ({ id, bookingNumber: 482913, customerName: name, eventType: "חתונה", date, startTime, endTime: "23:00", status, guests: 250 });
const DASHBOARD = {
  month: "2026-12",
  today: "2026-12-21",
  cards: { eventsThisMonth: 4, upcomingEvents: 3, incomeThisMonth: 1250000, openBalances: 830050 },
  calendar: [item("a", "2026-12-21", "19:00", "משפחת כהן"), item("b", "2026-12-24", "18:00", "משפחת לוי", "pending")],
  upcoming: [item("a", "2026-12-21", "19:00", "משפחת כהן"), item("b", "2026-12-24", "18:00", "משפחת לוי", "pending")],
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

test("greeting, today's date and the four cards", async () => {
  await open();
  const text = view.container.textContent;
  expect(text).toContain("שלום, דנה כהן");
  expect(text).toContain("יום שני, 21 בדצמבר 2026");
  const cards = [...view.container.querySelectorAll("[data-card]")].map((c) => c.textContent);
  expect(cards[0]).toContain("אירועים החודש");
  expect(cards[0]).toContain("4");
  expect(cards[1]).toContain("אירועים עתידיים");
  expect(cards[2]).toContain("הכנסות החודש");
  expect(cards[2]).toContain("12,500");
  expect(cards[3]).toContain("יתרות לתשלום");
  expect(cards[3]).toContain("8,300.50");
  expect(useLiveRefresh).toHaveBeenCalledWith(["booking", "payment"], expect.any(Function));
});

test("the new booking button goes to the booking form", async () => {
  await open();
  await click(byText(view.container, "יצירת הזמנה חדשה"));
  expect(location.pathname).toBe("/bookings/new");
});

test("today's events at first; another day when clicked; an empty day offers a booking on it", async () => {
  const q = await open();
  const panel = () => q("[data-panel=day]");
  expect(panel().textContent).toContain("משפחת כהן");
  await click(q("[data-date='2026-12-24'] button"));
  expect(panel().textContent).toContain("אירועים ב-");
  expect(panel().textContent).toContain("משפחת לוי");
  expect(panel().textContent).toContain("ממתינה לאישור");
  await click(q("[data-date='2026-12-15'] button"));
  expect(panel().textContent).toContain("אין אירועים ביום זה");
  await click(byText(panel(), "יצירת הזמנה בתאריך זה"));
  expect(location.pathname + location.search).toBe("/bookings/new?date=2026-12-15");
});

test("an event opens its booking; upcoming events link to theirs", async () => {
  const q = await open();
  const links = [...q("[data-panel=upcoming]").querySelectorAll("a")];
  expect(links.map((a) => a.getAttribute("href"))).toEqual(["/bookings/a", "/bookings/b"]);
  await click(q("[data-event='b']"));
  expect(location.pathname).toBe("/bookings/b");
});

test("changing the month reads that month", async () => {
  const q = await open();
  getDashboard.mockResolvedValueOnce({ ...DASHBOARD, month: "2027-01", calendar: [] });
  await click(q("button[aria-label='החודש הבא']"));
  await settle();
  expect(getDashboard).toHaveBeenLastCalledWith("2027-01");
  expect(q("h2").textContent).toBe("ינואר 2027");
});

test("a failed load says so and can try again", async () => {
  getDashboard.mockRejectedValueOnce(new Error("אין חיבור לשרת. נסו שוב"));
  const q = await open();
  expect(q("[role=alert]").textContent).toContain("אין חיבור לשרת. נסו שוב");
  await click(byText(view.container, "נסו שוב"));
  await settle();
  expect(view.container.textContent).toContain("אירועים החודש");
});

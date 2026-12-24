import { MemoryRouter, Route, Routes } from "react-router-dom";
import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, byText } from "../../testing/render";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../../locks/LiveEventsProvider", () => ({ children }) => children);
jest.mock("../../WebServer/services/auth/fuctionsAuth", () => ({ logout: jest.fn(() => Promise.resolve()) }));
jest.mock("../Provides/confirmBus", () => ({ ask: jest.fn() }));
jest.mock("../../WebServer/services/bookings", () => ({ getAlerts: jest.fn() }));
const { getAlerts } = require("../../WebServer/services/bookings");
jest.mock("../../WebServer/services/halls", () => ({ getHall: jest.fn(), logoUrl: jest.fn() }));
const { getHall, logoUrl } = require("../../WebServer/services/halls");
const { logout } = require("../../WebServer/services/auth/fuctionsAuth");
const { ask } = require("../Provides/confirmBus");
const { setUnsavedChanges } = require("../../utils/unsavedChanges");
const Layout = require("./Layout").default;
const { formatToday, formatShortToday } = require("../Header/Header");

let view;
const open = async (path = "/settings") => {
  view = await render(
    <I18nProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<p>home page</p>} />
            <Route path="/settings" element={<p>settings page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </I18nProvider>
  );
  return (sel) => view.container.querySelector(sel);
};
beforeEach(() => { window.localStorage.clear(); window.localStorage.setItem("user_name", "דנה כהן"); jest.clearAllMocks(); getAlerts.mockResolvedValue({ upcoming: [], unpaid: [] }); });
afterEach(async () => { await view.unmount(); });

test("a hall's own logo is in the top bar, the menu and the tab's icon; without one the system's is in all three", async () => {
  const { settle } = require("../../testing/render");
  document.head.innerHTML = '<link rel="icon" type="image/png" href="/favicon.png">';
  window.localStorage.setItem("user_hall", JSON.stringify({ id: "h1", name: "אולם אור" }));
  getHall.mockResolvedValue({ id: "h1", name: "אולם אור", hasLogo: true, logoVersion: 2 });
  logoUrl.mockResolvedValue("blob:hall-logo");
  let q = await open("/settings");
  await settle();
  expect(q("header img").getAttribute("src")).toBe("blob:hall-logo");
  expect(q("nav img").getAttribute("src")).toBe("blob:hall-logo");
  expect(document.head.querySelector('link[rel="icon"]').getAttribute("href")).toBe("blob:hall-logo");
  await view.unmount();
  getHall.mockResolvedValue({ id: "h1", name: "אולם אור", hasLogo: false, logoVersion: 3 });
  q = await open("/settings");
  await settle();
  const system = q("nav img").getAttribute("src");
  expect(system).not.toBe("blob:hall-logo");
  expect(q("header img").getAttribute("src")).toBe(system);
  expect(document.head.querySelector('link[rel="icon"]').getAttribute("href")).toBe("/favicon.png");
});

test("root before choosing a hall gets no bell (the alerts are a hall's)", async () => {
  window.localStorage.setItem("user_root", "1");
  await open("/settings");
  expect(getAlerts).not.toHaveBeenCalled();
});

test("the menu: the logo and the pages with the current one marked; sign-out is in the top bar, next to the user", async () => {
  const q = await open("/settings");
  const nav = q("nav[aria-label='תפריט ראשי']");
  expect(nav.querySelector("img[alt='ROYAL MOMENT']")).not.toBeNull();
  const links = [...nav.querySelectorAll("a")];
  expect(links.map((a) => a.textContent)).toEqual(["דף הבית", "אירועים", "תפריט אוכל", "סוגי שולחנות", "סוגי אירועים", "דוחות", "משתמשים", "סל מחזור", "הגדרות"]);
  expect(links[8].getAttribute("aria-current")).toBe("page");
  expect(links.map((l) => l.querySelector("svg").getAttribute("data-icon")))
    .toEqual(["home", "calendar_event", "kitchen", "layout_grid", "category", "report", "users_group", "trash", "settings"]);
  expect(links.every((l) => l.querySelector("svg path").getAttribute("d"))).toBe(true);
  expect(links[0].getAttribute("aria-current")).toBeNull();
  expect(nav.textContent).not.toContain("התנתקות");
  const out = q("header button[data-action=logout]");
  expect(out.textContent).toBe("התנתקות");
  expect(out.querySelector("svg").getAttribute("data-icon")).toBe("logout");
  expect(out.previousElementSibling.textContent).toContain("שלום, דנה כהן");
  await click(out);
  expect(logout).toHaveBeenCalled();
  expect(view.container.textContent).toContain("settings page");
});

test("the top bar greets the user and shows today's date", async () => {
  const q = await open("/");
  const bar = q("header");
  expect(bar.textContent).toContain("שלום, דנה כהן");
  expect(bar.textContent).toContain(formatToday(new Date()));
  const short = [...bar.querySelectorAll("span")].find((el) => el.textContent === formatShortToday(new Date()));
  expect(short).toBeTruthy();
  expect(short.getAttribute("aria-hidden")).toBeNull(); // phones show only it: a screen reader reads it too
});

test("formatToday: the Hebrew weekday, day, month name and year (as in the design)", () => {
  expect(formatToday(new Date(2026, 11, 21, 12))).toBe("שני, 21 בדצמבר 2026");
  expect(formatToday(new Date(2026, 11, 26, 12))).toBe("שבת, 26 בדצמבר 2026");
  expect(formatToday(new Date(2027, 0, 3, 12))).toBe("ראשון, 3 בינואר 2027");
});

test("on a phone the menu button opens and closes the menu", async () => {
  const q = await open("/");
  const button = q("button[aria-label='פתיחת התפריט']");
  expect(button.getAttribute("aria-expanded")).toBe("false");
  await click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  await click(q("[data-testid=menu-backdrop]"));
  expect(button.getAttribute("aria-expanded")).toBe("false");
});

test("leaving a page with unsaved edits through the menu asks first", async () => {
  const q = await open("/settings");
  setUnsavedChanges(true);
  const home = [...q("nav").querySelectorAll("a")].find((a) => a.textContent === "דף הבית");
  ask.mockResolvedValueOnce(false);
  await click(home);
  expect(ask).toHaveBeenCalledWith("navigate");
  expect(view.container.textContent).toContain("settings page");
  ask.mockResolvedValueOnce(true);
  await click(home);
  expect(view.container.textContent).toContain("home page");
  setUnsavedChanges(null);
});

test("signing out with unsaved edits asks first", async () => {
  const q = await open("/settings");
  setUnsavedChanges(true);
  ask.mockResolvedValueOnce(false);
  await click(q("header button[data-action=logout]"));
  expect(logout).not.toHaveBeenCalled();
  setUnsavedChanges(null);
});

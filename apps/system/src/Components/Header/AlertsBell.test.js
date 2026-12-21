import { MemoryRouter } from "react-router-dom";
import { act } from "react";
import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, settle } from "../../testing/render";
import { formatMoney } from "../../utils/money";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../../WebServer/services/bookings", () => ({ getAlerts: jest.fn() }));
jest.mock("../../locks/useLiveRefresh", () => (kinds, fn) => { global.mockLiveRefresh = fn; });
const { getAlerts } = require("../../WebServer/services/bookings");
const AlertsBell = require("./AlertsBell").default;

const event = (bookingNumber, date, more = {}) => ({ id: "id" + bookingNumber, bookingNumber, customerName: "משפחת " + bookingNumber,
  date, startTime: "19:00", endTime: "23:00", typeName: "חתונה", status: "approved", ...more });
const ALERTS = {
  upcoming: [event(100001, "2026-12-24"), event(100002, "2026-12-30"), event(100003, "2027-01-05")],
  unpaid: [event(200001, "2026-12-10", { balance: 250000 })],
};

let view;
const open = async () => {
  view = await render(<I18nProvider><MemoryRouter><AlertsBell /></MemoryRouter></I18nProvider>);
  await settle();
  return (sel) => view.container.querySelector(sel);
};
beforeEach(() => { jest.clearAllMocks(); getAlerts.mockResolvedValue(ALERTS); });
afterEach(async () => { await view.unmount(); });

test("the bell counts the alerts and warns when an event that passed is not paid in full", async () => {
  const q = await open();
  const bell = q("button[aria-label^='התראות']");
  expect(bell.getAttribute("aria-expanded")).toBe("false");
  expect(q("[data-badge]").textContent).toBe("4");
  expect(q("[data-badge]").getAttribute("data-badge")).toBe("warning");
  expect(bell.getAttribute("aria-label")).toBe("התראות: 3 אירועים קרובים, 1 לא שולמו במלואם");
});

test("opening it shows the next 3 events and the unpaid ones, each linking to its event", async () => {
  const q = await open();
  await click(q("button[aria-label^='התראות']"));
  const panel = q("[role=dialog]");
  const links = [...panel.querySelectorAll("a")];
  expect(links.map((a) => a.getAttribute("href"))).toEqual(["/bookings/100001", "/bookings/100002", "/bookings/100003", "/bookings/200001"]);
  expect(panel.textContent).toContain("אירועים קרובים");
  expect(panel.textContent).toContain("24.12.2026");
  expect(panel.textContent).toContain("לא שולמו במלואם");
  expect(panel.textContent).toContain(formatMoney(250000));
  expect(getAlerts).toHaveBeenCalledTimes(2);
  await click(links[0]);
  expect(q("[role=dialog]")).toBeNull();
});

test("once everything is paid the warning goes away; nothing at all says so", async () => {
  const q = await open();
  getAlerts.mockResolvedValue({ upcoming: ALERTS.upcoming, unpaid: [] });
  await act(async () => { global.mockLiveRefresh(); });
  await settle();
  expect(q("[data-badge]").getAttribute("data-badge")).toBe("info");
  expect(q("[data-badge]").textContent).toBe("3");
  getAlerts.mockResolvedValue({ upcoming: [], unpaid: [] });
  await act(async () => { global.mockLiveRefresh(); });
  await settle();
  expect(q("[data-badge]")).toBeNull();
  await click(q("button[aria-label^='התראות']"));
  expect(q("[role=dialog]").textContent).toContain("אין התראות");
});

test("Escape closes it", async () => {
  const q = await open();
  await click(q("button[aria-label^='התראות']"));
  await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(q("[role=dialog]")).toBeNull();
});

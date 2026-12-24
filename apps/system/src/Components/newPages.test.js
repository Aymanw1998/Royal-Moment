// The recycle bin, the reports and root's sign-in history.
import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { I18nProvider } from "../i18n/I18nContext";
import { render, click, settle, byText } from "../testing/render";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../locks/useLiveRefresh", () => jest.fn());
jest.mock("./Provides/confirmBus", () => ({ ask: jest.fn() }));
jest.mock("../WebServer/services/trash", () => ({ listTrash: jest.fn(), restoreTrash: jest.fn(), purgeTrash: jest.fn() }));
jest.mock("../WebServer/services/reports", () => ({ getReport: jest.fn(), getReportExcel: jest.fn() }));
jest.mock("../WebServer/services/logins", () => ({ listLogins: jest.fn() }));
jest.mock("../WebServer/services/halls", () => ({ listHalls: jest.fn() }));
jest.mock("../utils/openFile", () => ({ saveFile: jest.fn() }));
const { ask } = require("./Provides/confirmBus");
const trash = require("../WebServer/services/trash");
const reports = require("../WebServer/services/reports");
const { listLogins } = require("../WebServer/services/logins");
const { listHalls } = require("../WebServer/services/halls");
const { saveFile } = require("../utils/openFile");
const TrashPage = require("./Trash/TrashPage").default;
const { default: ReportsPage, periods } = require("./Reports/ReportsPage");
const LoginsPage = require("./Logins/LoginsPage").default;

let view;
const open = async (page) => { view = await render(<I18nProvider><MemoryRouter>{page}</MemoryRouter></I18nProvider>); await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); }); await settle(); };
const press = async (text) => { await click(byText(view.container, text)); await settle(); };
const text = () => view.container.textContent.replace(/[\u200e\u200f\u00a0]/g, (c) => (c === "\u00a0" ? " " : ""));
const setDate = async (name, value) => {
  const el = view.container.querySelector(`[name="${name}"]`);
  await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await settle();
};
afterEach(async () => { await view.unmount(); });

const soon = (days) => new Date(Date.now() + days * 86400000 - 1000).toISOString();
const ITEMS = [
  { id: "t1", kind: "booking", label: "100001 · דנה לוי", deletedAt: "2026-12-20T10:00:00Z", deletedBy: "רון", expiresAt: soon(20) },
  { id: "t2", kind: "food-item", label: "קינוח", deletedAt: "2026-12-01T10:00:00Z", deletedBy: "", expiresAt: soon(1) },
];

test("the recycle bin: what is there and for how long; restoring says so and reads the list again", async () => {
  trash.listTrash.mockResolvedValueOnce(ITEMS).mockResolvedValue([ITEMS[1]]);
  trash.restoreTrash.mockResolvedValue({});
  await open(<TrashPage />);
  expect(text()).toContain("100001 · דנה לוי");
  expect(text()).toContain("20.12.2026 12:00");
  expect(text()).toContain("20 ימים");
  expect(text()).toContain("יום אחרון");
  await press("שחזור");
  expect(trash.restoreTrash).toHaveBeenCalledWith("t1");
  expect(text()).toContain("«100001 · דנה לוי» שוחזר");
  expect(view.container.querySelectorAll("tbody tr").length).toBe(1);
});

test("the recycle bin: deleting for good asks first; a refused restore shows why", async () => {
  trash.listTrash.mockResolvedValue(ITEMS);
  ask.mockResolvedValue(false);
  await open(<TrashPage />);
  await press("מחיקה לתמיד");
  expect(ask).toHaveBeenCalledWith("delete", { message: expect.stringContaining("דנה לוי") });
  expect(trash.purgeTrash).not.toHaveBeenCalled();
  trash.restoreTrash.mockRejectedValue(new Error("מועד האירוע חופף לאירוע קיים"));
  await press("שחזור");
  expect(view.container.querySelector("[role=alert]").textContent).toBe("מועד האירוע חופף לאירוע קיים");
});

const REPORT = { income: { received: 60000, refunds: 10000, net: 50000, byMethod: [{ key: "bit", amount: 50000 }], byMonth: [{ key: "2026-12", amount: 50000 }] },
  totals: { events: 1, total: 100000, vat: 15254, paid: 50000, balance: 50000, drafts: 2, cancelled: 0 }, byType: [{ key: "חתונה", count: 1, total: 100000 }],
  events: [{ id: "b1", bookingNumber: 100001, customerName: "דנה לוי", typeName: "חתונה", date: "2026-12-10", status: "approved", total: 100000, paid: 50000, balance: 50000 }],
  payments: [{ id: "p1", bookingNumber: 100001, customerName: "דנה לוי", date: "2026-12-11", type: "deposit", method: "bit", amount: 60000, reference: "אסמכתא-7" }] };

test("the ready periods: whole months and years, also across a new year", () => {
  expect(periods("2027-01-15").map(([, p]) => [p.from, p.to])).toEqual([["2027-01-01", "2027-01-31"], ["2026-12-01", "2026-12-31"], ["2027-01-01", "2027-12-31"], ["2026-01-01", "2026-12-31"]]);
});

test("the report: figures of the chosen period, its payments, and the Excel file", async () => {
  reports.getReport.mockImplementation(async (p) => ({ ...REPORT, ...p }));
  reports.getReportExcel.mockResolvedValue("file");
  await open(<ReportsPage />);
  await setDate("from", "2026-12-01");
  await setDate("to", "2026-12-31");
  expect(reports.getReport).toHaveBeenLastCalledWith({ from: "2026-12-01", to: "2026-12-31" });
  expect(text()).toContain("500 ₪");
  expect(text()).toContain("החזרים של 100 ₪");
  expect(text()).toContain("חתונה · 1");
  await click([...view.container.querySelectorAll('[role="tab"]')][1]);
  expect(text()).toContain("אסמכתא-7");
  await press("הורדה ל-Excel");
  expect(saveFile).toHaveBeenCalledWith("file", "report-2026-12-01-2026-12-31.xlsx");
});

test("the report: an upside-down period is not asked for, and the old figures leave", async () => {
  reports.getReport.mockImplementation(async (p) => ({ ...REPORT, ...p }));
  await open(<ReportsPage />);
  await setDate("from", "2026-12-20");
  reports.getReport.mockClear();
  await setDate("to", "2026-12-01");
  expect(reports.getReport).not.toHaveBeenCalled();
  expect(text()).not.toContain("הכנסות נטו");
});

test("the sign-in history: who, when, how it ended and from where; failed ones on their own", async () => {
  listHalls.mockResolvedValue([{ id: "h1", name: "אולם אור" }]);
  listLogins.mockResolvedValue({ page: 1, pageSize: 50, total: 60, items: [
    { id: "l1", at: "2026-12-24T08:00:00Z", name: "דנה כהן", role: "manager", hallName: "אולם אור", result: "wrong_password", ip: "10.0.0.1", device: "Chrome · Android", site: "me.example.org" }] });
  await open(<LoginsPage />);
  for (const part of ["דנה כהן", "מנהל אולם", "24.12.2026 10:00", "סיסמה שגויה", "Chrome · Android", "10.0.0.1", "עמוד 1 מתוך 2"]) expect(text()).toContain(part);
  await press("הבא");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
  expect(listLogins).toHaveBeenLastCalledWith({ page: 2 });
  await press("ניסיונות שנכשלו");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
  expect(listLogins).toHaveBeenLastCalledWith({ result: "failed", page: 1 });
});

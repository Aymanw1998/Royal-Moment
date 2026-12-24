// The address without money: the server says so on every answer (X-Money), and
// no screen shows a price, a payment or an empty place for one. The data here is what the server sends there.
import { act } from "react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { I18nProvider } from "../i18n/I18nContext";
import { ConfirmProvider } from "./Provides/ConfirmContext";
import { render, typeInto, byText, click, settle } from "../testing/render";
import { noteMoney, moneyShown } from "../utils/moneyShown";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../locks/useItemLock", () => () => ({ status: "held" }));
jest.mock("../locks/useLiveRefresh", () => jest.fn());
jest.mock("../WebServer/services/settings", () => ({ getSettings: async () => ({ eventTypes: [{ id: "brit", name: "ברית" }], reminders: { daysBefore: [] } }) }));
const ITEM = { id: "f1", description: "בשר", updatedAt: "2026-12-01T10:00:00.000Z" };
const mockApi = { list: jest.fn(), get: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn() };
jest.mock("../WebServer/services/catalog", () => ({ catalogApi: () => mockApi }));
jest.mock("../WebServer/services/bookings", () => ({ saveBooking: jest.fn(), getBooking: jest.fn(), bookingAction: jest.fn(), getBookingDocument: jest.fn(), listBookings: jest.fn(), getAlerts: jest.fn() }));
jest.mock("./Profile/ChangeOwnPassword", () => () => null);
jest.mock("./Profile/MyDetails", () => () => null);
jest.mock("./Profile/PhoneNotifications", () => () => null);
jest.mock("./Settings/NotifyChoices", () => () => null);
const service = require("../WebServer/services/bookings");
const BookingForm = require("./Bookings/BookingForm").default;
const BookingView = require("./Bookings/BookingView").default;
const BookingEditRoute = require("./Bookings/BookingEditRoute").default;
const BookingsList = require("./Bookings/BookingsList").default;
const CatalogRoutes = require("./Catalog/CatalogRoutes").default;
const SettingsPage = require("./Settings/SettingsPage").default;
const AlertsBell = require("./Header/AlertsBell").default;

const ID = "a".repeat(24);
const BOOKING = { id: ID, bookingNumber: 100001, status: "approved", updatedAt: "2026-12-01T10:00:00.000Z",
  customer: { fullName: "דנה לוי", phone: "0501234567" }, event: { date: "2030-04-01", startTime: "19:00", endTime: "23:00", typeId: "brit", typeName: "ברית" },
  foodItems: [{ catalogId: "f1", description: "בשר", quantity: 10 }], tables: [], extras: [], terms: {} };
const MONEY = /₪|מחיר|תשלו|שולם|סכום|יתרה|מע״מ|הנחה|NaN|undefined/;

let view;
const q = (sel) => view.container.querySelector(sel);
const text = () => view.container.textContent;
const press = async (label) => { await click(byText(view.container, label)); await settle(); };
const open = async (path) => {
  view = await render(<I18nProvider><ConfirmProvider><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/bookings" element={<BookingsList />} /><Route path="/bookings/new" element={<BookingForm />} />
    <Route path="/bookings/:id" element={<BookingView />} /><Route path="/bookings/:id/edit" element={<BookingEditRoute />} />
    <Route path="/food-items/*" element={<CatalogRoutes kind="food-items" />} />
    <Route path="/settings" element={<SettingsPage />} /><Route path="/bell" element={<AlertsBell />} />
  </Routes></MemoryRouter></ConfirmProvider></I18nProvider>);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); }); // the lists load on a timer
  await settle();
};
beforeEach(() => {
  noteMoney({ "x-money": "hidden" });
  mockApi.list.mockResolvedValue([ITEM]);
  for (const k of ["get", "create", "update"]) mockApi[k].mockResolvedValue(ITEM);
  service.getBooking.mockResolvedValue({ booking: BOOKING });
  service.listBookings.mockResolvedValue({ items: [BOOKING], total: 1, page: 1, pageSize: 20, counts: { upcoming: 1, approved: 1, drafts: 0 } });
  service.getAlerts.mockResolvedValue({ upcoming: [{ ...BOOKING, customerName: "דנה לוי", date: "2030-04-01" }] });
  service.saveBooking.mockResolvedValue({ booking: BOOKING });
  service.bookingAction.mockResolvedValue({});
});
afterEach(async () => { await view?.unmount(); view = null; noteMoney({ "x-money": "shown" }); jest.clearAllMocks(); document.body.innerHTML = ""; });

test("only a clear word from the server changes it", () => {
  expect(moneyShown()).toBe(false);
  noteMoney({}); noteMoney(undefined); // a proxy's error page says nothing
  expect(moneyShown()).toBe(false);
  noteMoney({ "x-money": "shown" });
  expect(moneyShown()).toBe(true);
});

test("the bookings list: the events and their status, no money columns, count or filter", async () => {
  await open("/bookings");
  expect(text()).toContain("דנה לוי");
  expect([...view.container.querySelectorAll("th")].map((h) => h.textContent)).toEqual(["מס׳", "לקוח", "מועד", "סוג אירוע", "סטטוס"]);
  expect(view.container.querySelectorAll("tbody td")).toHaveLength(5);
  await press("סינון");
  expect(document.body.textContent).not.toMatch(MONEY);
});

test("a booking: its details, no payments; cancelling asks for the reason alone", async () => {
  await open("/bookings/100001");
  expect(text()).toContain("בשר");
  expect(text()).not.toMatch(MONEY);
  await press("ביטול אירוע");
  expect(q("[name=retainedAmount]")).toBeNull();
  await typeInto(q("[name=reason]"), "נדחה");
  await press("אישור ביטול האירוע");
  expect(service.bookingAction).toHaveBeenCalledWith(ID, "post", "/cancel", { reason: "נדחה", baseVersion: BOOKING.updatedAt });
});

test("a cancelled booking opens too", async () => {
  service.getBooking.mockResolvedValue({ booking: { ...BOOKING, status: "cancelled", cancelReason: "נדחה" } });
  await open("/bookings/100001");
  expect(text()).toContain("נדחה");
  expect(text()).not.toMatch(MONEY);
});

test("the signature: by hand only, with no PDF, as the document has the amounts", async () => {
  await open("/bookings/100001");
  await press("חתימת לקוח");
  expect(text()).not.toContain("PDF");
  await press("חתימה");
  expect(q("canvas")).toBeNull();
  expect(text()).not.toContain("ממוחשבת");
  await press("אישור חתימה");
  expect(service.bookingAction).toHaveBeenCalledWith(ID, "post", "/signature", expect.objectContaining({ method: "manual" }));
});

test("editing a booking sends no price at all", async () => {
  await open(`/bookings/${ID}/edit`);
  expect(text()).not.toMatch(MONEY);
  await typeInto(q('[name="customer.fullName"]'), "דנה כהן");
  await press("אישור הזמנה");
  const [, body] = service.saveBooking.mock.calls[0];
  expect(body.customer.fullName).toBe("דנה כהן");
  expect(body.foodItems).toEqual([{ catalogId: "f1", description: "בשר", quantity: 10 }]);
  expect(body.pricing).toBeUndefined();
});

test("a new booking with an item of the catalog is saved without a price", async () => {
  await open("/bookings/new?date=2030-04-01");
  await typeInto(q('[name="customer.fullName"]'), "דנה לוי");
  await typeInto(q('[name="customer.phone"]'), "0501234567");
  await typeInto(q('[name="event.startTime"]'), "19:00");
  const picker = [...view.container.querySelectorAll("select")].find((el) => el.querySelector('option[value="f1"]'));
  await act(async () => { picker.value = "f1"; picker.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(text()).not.toMatch(MONEY);
  await press("שמירת טיוטה");
  const [, body] = service.saveBooking.mock.calls[0];
  expect(body.foodItems).toEqual([{ catalogId: "f1", description: "בשר", quantity: 1 }]);
  expect(body.pricing).toBeUndefined();
});

test("the catalog: list, item and form without a price, and saving needs none", async () => {
  await open("/food-items");
  expect(text()).toContain("בשר");
  expect(text()).not.toMatch(MONEY);
  expect(view.container.querySelectorAll("th")).toHaveLength(1);
  await view.unmount();
  await open("/food-items/f1");
  expect(text()).not.toMatch(MONEY);
  await view.unmount();
  await open("/food-items/new");
  expect(q("[role=dialog]")).not.toBeNull();
  expect(q("[name=unitPrice]")).toBeNull();
  await typeInto(q("[name=description]"), "דג");
  await press("שמירה");
  expect(mockApi.create).toHaveBeenCalledWith({ description: "דג" });
});

test("an empty catalog does not speak of prices", async () => {
  mockApi.list.mockResolvedValueOnce([]);
  await open("/food-items");
  expect(text()).not.toMatch(MONEY);
});

test("the settings have no prices tab, not even by its address", async () => {
  await open("/settings?tab=money");
  expect([...view.container.querySelectorAll("[role=tab]")].map((b) => b.textContent)).toEqual(["פרטי אולם", "החשבון שלי", "תזכורות"]);
  expect(q("[aria-selected=true]").textContent).toBe("החשבון שלי");
});

test("the bell speaks of the coming events only", async () => {
  await open("/bell");
  expect(q("button").getAttribute("aria-label")).toBe("התראות: 1 אירועים קרובים");
  await click(q("button"));
  await settle();
  expect(text()).toContain("דנה לוי");
  expect(text()).not.toMatch(MONEY);
});

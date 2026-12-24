// Around an event: calling and WhatsApp, the document by e-mail, the staff's
// sheet and the history.
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { render, typeInto, byText, click, settle } from "../../testing/render";
import { whatsappLink } from "./ContactPhone";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../../locks/useLiveRefresh", () => jest.fn());
jest.mock("../../utils/openFile", () => ({ openPdf: jest.fn() }));
jest.mock("../../WebServer/services/bookings", () => ({ getBooking: jest.fn(), bookingAction: jest.fn(), getBookingDocument: jest.fn(), emailBookingDocument: jest.fn(), getProductionSheet: jest.fn(), getBookingHistory: jest.fn() }));
const service = require("../../WebServer/services/bookings");
const { openPdf } = require("../../utils/openFile");
const BookingView = require("./BookingView").default;

const BOOKING = { id: "a".repeat(24), bookingNumber: 100001, status: "approved", updatedAt: "2026-12-01T10:00:00.000Z",
  customer: { fullName: "דנה לוי", phone: "+972501234567", phone2: "+97248123456", email: "dana@example.com" },
  event: { date: "2030-04-01", startTime: "19:00", endTime: "23:00", typeName: "ברית" }, foodItems: [], tables: [], extras: [], terms: {},
  summary: { total: 0, paidNet: 0, balance: 0 }, paymentStatus: "unpaid" };
let view;
const q = (sel) => view.container.querySelector(sel);
const press = async (text) => { await click(byText(view.container, text)); await settle(); };
const open = async () => {
  service.getBooking.mockResolvedValue({ booking: BOOKING, payments: [] });
  view = await render(<MemoryRouter initialEntries={["/bookings/100001"]}><Routes><Route path="/bookings/:id" element={<BookingView />} /></Routes></MemoryRouter>);
  await settle();
};
afterEach(async () => { await view?.unmount(); view = null; });

test("a mobile gets a call and a WhatsApp button with a ready message; a landline only a call", async () => {
  await open();
  expect([...view.container.querySelectorAll('a[href^="tel:"]')].map((a) => a.getAttribute("href"))).toEqual(["tel:+972501234567", "tel:+97248123456"]);
  const links = [...view.container.querySelectorAll('a[href^="https://wa.me/"]')];
  expect(links).toHaveLength(1);
  const url = new URL(links[0].href);
  expect(url.pathname).toBe("/972501234567");
  expect(url.searchParams.get("text")).toBe("שלום דנה לוי,\nלגבי האירוע (ברית) בתאריך 01.04.2030: ");
  expect(whatsappLink("0501234567", { customer: { fullName: "א&ב" } }, "אולם אור")).toContain(encodeURIComponent("א&ב,\nכאן אולם אור, לגבי האירוע: "));
});

test("the document by e-mail: starts from the customer's address, checks it, and says where it went", async () => {
  service.emailBookingDocument.mockResolvedValue({ ok: true });
  await open();
  await press("מסמך (לחתימת לקוח)");
  await press("שליחה במייל");
  expect(q('[name="to"]').value).toBe("dana@example.com");
  await typeInto(q('[name="to"]'), "dana");
  await press("שליחת המסמך");
  expect(service.emailBookingDocument).not.toHaveBeenCalled();
  expect(q("#to-error").textContent).toContain("אינה תקינה");
  await typeInto(q('[name="to"]'), "levi@example.com");
  await press("שליחת המסמך");
  expect(service.emailBookingDocument).toHaveBeenCalledWith(BOOKING.id, "levi@example.com");
  expect(view.container.textContent).toContain("המסמך נשלח אל levi@example.com");
});

test("the document by e-mail: the server's refusal is shown and the form stays", async () => {
  service.emailBookingDocument.mockRejectedValue(new Error("שליחת מיילים לא הוגדרה בשרת"));
  await open();
  await press("מסמך (לחתימת לקוח)");
  await press("שליחה במייל");
  await press("שליחת המסמך");
  expect(q("[role=alert]").textContent).toContain("שליחת מיילים לא הוגדרה בשרת");
  expect(q('[name="to"]')).not.toBeNull();
});

test("the staff's sheet opens as a PDF; a failure is shown", async () => {
  openPdf.mockImplementation(async (load) => { await load(); });
  service.getProductionSheet.mockRejectedValue(new Error("הפקת המסמך נכשלה, נסו שוב"));
  await open();
  await press("דף הפקה");
  expect(service.getProductionSheet).toHaveBeenCalledWith(BOOKING.id);
  expect(q("[role=alert]").textContent).toContain("הפקת המסמך נכשלה");
});

test("the history is read only when opened, and shows who changed what", async () => {
  service.getBookingHistory.mockResolvedValue([{ id: "h1", at: "2026-12-24T08:00:00Z", action: "updated", by: "רון", changes: [{ label: "שעת התחלה", from: "18:00", to: "19:00" }, { label: "כתובת", from: "חיפה", to: "" }] }]);
  await open();
  expect(service.getBookingHistory).not.toHaveBeenCalled();
  await press("הצגה");
  const text = q("ol").textContent;
  for (const part of ["פרטי האירוע עודכנו", "24.12.2026 10:00", "רון", "שעת התחלה: 18:00 ← 19:00", "כתובת: חיפה ← ריק"]) expect(text).toContain(part);
});

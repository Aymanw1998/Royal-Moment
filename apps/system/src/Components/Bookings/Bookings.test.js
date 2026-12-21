import { MemoryRouter, Routes, Route } from "react-router-dom";
import { render, typeInto, byText, click, settle } from "../../testing/render";
import { formatMoney } from "../../utils/money";
import { getUnsavedChanges } from "../../utils/unsavedChanges";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../../locks/useItemLock", () => () => ({ status: "held" }));
jest.mock("../../locks/useLiveRefresh", () => jest.fn());
jest.mock("../../WebServer/services/settings", () => ({ getSettings: async () => ({
  vat: { rate: 18, included: true }, eventTypes: [{ id: "brit", name: "ברית" }], documentTexts: { fixedNotes: "הערה" },
}) }));
jest.mock("../../WebServer/services/catalog", () => ({ catalogApi: () => ({ list: async () => [] }) }));
jest.mock("../../WebServer/services/bookings", () => ({ saveBooking: jest.fn(), getBooking: jest.fn(), bookingAction: jest.fn() }));
const { saveBooking, getBooking, bookingAction } = require("../../WebServer/services/bookings");
const BookingForm = require("./BookingForm").default;
const BookingView = require("./BookingView").default;
let view;
const q = (sel) => view.container.querySelector(sel);
const press = async (text) => { await click(byText(view.container, text)); await settle(); };
const open = async (path) => {
  view = await render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/bookings/new" element={<BookingForm />} />
    <Route path="/bookings/:id" element={<BookingView />} />
  </Routes></MemoryRouter>);
  await settle();
};
afterEach(async () => { await view.unmount(); jest.clearAllMocks(); });

test("prefills a calendar date, updates totals in agorot, links to a conflict and retries the same request", async () => {
  await open("/bookings/new?date=2030-04-01");
  expect(q('[name="event.date"]').value).toBe("2030-04-01");
  expect(q('[name="terms.customerNotes"]').value).toBe("הערה");
  await press("＋ שורה");
  await typeInto(q('input[inputmode="decimal"]'), "19.99");
  expect(view.container.textContent).toContain(formatMoney(1999));
  expect(getUnsavedChanges()).toBe(true);
  saveBooking.mockRejectedValue({ code: "OVERLAP", message: "חופף", conflict: { id: "abc", bookingNumber: 111111 } });
  await press("שמירת טיוטה");
  expect(q('[role="alert"] a').getAttribute("href")).toBe("/bookings/abc");
  await press("שמירת הזמנה");
  const [draft, full] = saveBooking.mock.calls.map((args) => args[1]);
  expect(draft.draft).toBe(true);
  expect(full.draft).toBe(false);
  expect(full.requestId).toBe(draft.requestId);
  expect(full.foodItems[0].unitPrice).toBe(1999);
});

test("a cancelled booking allows a refund and submits it against the displayed version", async () => {
  getBooking.mockResolvedValue({ booking: { id: "b", status: "cancelled", summary: { paidNet: 100 }, updatedAt: "v1",
    customer: { fullName: "אדם" }, event: {}, pricing: {} }, payments: [] });
  bookingAction.mockResolvedValue({ ok: true });
  await open("/bookings/b");
  await press("רישום החזר");
  expect(q('[name="type"]').options).toHaveLength(1);
  await typeInto(q('[name="amount"]'), "1");
  await press("שמירת תשלום");
  expect(bookingAction).toHaveBeenCalledWith("b", "post", "/payments", expect.objectContaining({ type: "refund", amount: 100, baseVersion: "v1" }));
});

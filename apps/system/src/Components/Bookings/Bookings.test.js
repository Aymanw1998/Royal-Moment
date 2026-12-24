import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { render, typeInto, byText, click, settle } from "../../testing/render";
import { formatMoney } from "../../utils/money";
import { getUnsavedChanges } from "../../utils/unsavedChanges";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../../locks/useItemLock", () => () => ({ status: "held" }));
jest.mock("../../locks/useLiveRefresh", () => jest.fn());
jest.mock("../../WebServer/services/settings", () => ({ getSettings: async () => ({
  vat: { rate: 18, included: true }, hallPrice: 500000, eventTypes: [{ id: "brit", name: "ברית" }],
}) }));
const mockCatalog = { "/food-items": [], "/tables": [] };
jest.mock("../../WebServer/services/catalog", () => ({ catalogApi: (base) => ({ list: async () => mockCatalog[base] || [] }) }));
jest.mock("../../ALERT/SystemToasts", () => ({ toast: { success: jest.fn(), warn: jest.fn(), error: jest.fn(), info: jest.fn() } }));
const { toast } = require("../../ALERT/SystemToasts");
jest.mock("../../WebServer/services/bookings", () => ({ saveBooking: jest.fn(), getBooking: jest.fn(), bookingAction: jest.fn(), getBookingDocument: jest.fn(), listBookings: jest.fn() }));
const { saveBooking, getBooking, bookingAction, getBookingDocument, listBookings } = require("../../WebServer/services/bookings");
const BookingForm = require("./BookingForm").default;
const BookingView = require("./BookingView").default;
const BookingEditRoute = require("./BookingEditRoute").default;
const BookingsList = require("./BookingsList").default;
const BookingStatus = require("./BookingStatus").default;
let view;
let location;
function Where() { location = useLocation(); return null; }
const q = (sel) => view.container.querySelector(sel);
const press = async (text) => { await click(byText(view.container, text)); await settle(); };
const choose = async (sel, value) => { const { act } = require("react"); await act(async () => { sel.value = value; sel.dispatchEvent(new Event("change", { bubbles: true })); }); };
const fillWhen = async () => { await typeInto(q('[name="event.startTime"]'), "19:00"); await typeInto(q('[name="event.endTime"]'), "23:00"); };
const errorsShown = () => Object.fromEntries([...view.container.querySelectorAll("[id$=-error]")].map((e) => [e.id.slice(0, -6), e.textContent]));
const open = async (path) => {
  view = await render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/bookings" element={<BookingsList />} />
    <Route path="/bookings/new" element={<BookingForm />} />
    <Route path="/bookings/:id" element={<BookingView />} />
    <Route path="/bookings/:id/edit" element={<BookingEditRoute />} />
  </Routes><Where /></MemoryRouter>);
  await settle();
};
afterEach(async () => { await view.unmount(); jest.clearAllMocks(); mockCatalog["/food-items"] = []; mockCatalog["/tables"] = []; });

test("the customer's phone must be an Israeli number; a wrong one is caught at its field before saving", async () => {
  await open("/bookings/new?date=2030-04-01");
  await typeInto(q('[name="customer.fullName"]'), "דנה לוי");
  await typeInto(q('[name="customer.phone"]'), "12345");
  await press("שמירת טיוטה");
  expect(saveBooking).not.toHaveBeenCalled();
  expect(q('[name="customer.phone"]').getAttribute("aria-invalid")).toBe("true");
  expect(view.container.textContent).toContain("מספר הטלפון אינו תקין, למשל 050-123-4567 או 04-123-4567");
  await typeInto(q('[name="customer.phone"]'), "050-1234567");
  await typeInto(q('[name="customer.phone2"]'), "1");
  await press("שמירת טיוטה");
  expect(saveBooking).not.toHaveBeenCalled();
  expect(q('[name="customer.phone2"]').getAttribute("aria-invalid")).toBe("true");
});

test("picking a dish or a table already chosen says so in a pop-up and adds no second row", async () => {
  mockCatalog["/food-items"] = [{ id: "f1", description: "בשר", unitPrice: 20000 }];
  mockCatalog["/tables"] = [{ id: "t1", description: "שולחן מרובע", unitPrice: 1000 }];
  await open("/bookings/new?date=2030-04-01");
  const pickers = () => [...view.container.querySelectorAll("select")].filter((el) => el.querySelector('option[value="f1"], option[value="t1"]'));
  const { act } = require("react");
  const pick = async (sel, value) => { await act(async () => { sel.value = value; sel.dispatchEvent(new Event("change", { bubbles: true })); }); };
  const rows = () => [...view.container.querySelectorAll("input")].filter((el) => ["בשר", "שולחן מרובע"].includes(el.value)).length;
  await pick(pickers()[0], "f1");
  await pick(pickers()[1], "t1");
  expect(rows()).toBe(2);
  expect(toast.warn).not.toHaveBeenCalled();
  await pick(pickers()[0], "f1");
  expect(toast.warn).toHaveBeenLastCalledWith("«בשר» כבר נבחר. אפשר לשנות את הכמות בשורה שלו");
  await pick(pickers()[1], "t1");
  expect(toast.warn).toHaveBeenLastCalledWith("«שולחן מרובע» כבר נבחר. אפשר לשנות את הכמות בשורה שלו");
  expect(rows()).toBe(2);
});

test("prefills a calendar date, updates totals in agorot, links to a conflict and retries the same request", async () => {
  await open("/bookings/new?date=2030-04-01");
  await typeInto(q('[name="customer.fullName"]'), "דנה לוי");
  await typeInto(q('[name="customer.phone"]'), "0501234567");
  await choose(q('[name="event.typeId"]'), "brit");
  await fillWhen();
  expect(q('[name="event.date"]').value).toBe("2030-04-01");
  expect(q('[name="terms.notes"]').value).toBe("");
  expect(byText(view.container, "הערות")).toBeTruthy();
  expect(q('[name="terms.customerNotes"]')).toBeNull();
  expect(q('[name="terms.internalNotes"]')).toBeNull();
  expect(q('[name="terms.dealTerms"]')).toBeNull();
  await press("＋ שורה");
  await typeInto(q('[name="foodItems.0.description"]'), "בשר");
  await typeInto(q('input[inputmode="decimal"]'), "19.99");
  expect(view.container.textContent).toContain(formatMoney(1999));
  expect(getUnsavedChanges()).toBe(true);
  saveBooking.mockRejectedValue({ code: "OVERLAP", message: "חופף", conflict: { id: "abc", bookingNumber: 111111 } });
  await press("שמירת טיוטה");
  expect(q('[role="alert"] a').getAttribute("href")).toBe("/bookings/111111");
  expect(byText(view.container, "שמירת אירוע")).toBeNull();
  expect(q('[name="event.specialNotes"]')).toBeNull();
  await press("אישור הזמנה");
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

const stored = (extra = {}) => ({ booking: { id: "a".repeat(24), bookingNumber: 346880, status: "approved", summary: { total: 0, paidNet: 0, balance: 0 },
  updatedAt: "v1", customer: { fullName: "משפחת קודקס" }, event: { date: "2027-01-14", startTime: "19:00", endTime: "01:00" },
  pricing: { vatRate: 18, vatIncluded: true, discountType: "none", discountValue: 0 }, ...extra }, payments: [] });

test("a booking's address is its number: the view reads it by number and acts on its id", async () => {
  getBooking.mockResolvedValue(stored());
  bookingAction.mockResolvedValue({ ok: true });
  await open("/bookings/346880");
  expect(getBooking).toHaveBeenCalledWith("346880");
  expect(view.container.textContent).toContain("אירוע 346880");
  expect(byText(view.container, "עריכה").getAttribute("href")).toBe("/bookings/346880/edit");
  expect(q('select[aria-label="שינוי סטטוס"]')).toBeNull();
  expect(byText(view.container, "אישור הזמנה")).toBeNull();
  await press("העברה לטיוטה");
  expect(bookingAction).toHaveBeenCalledWith("a".repeat(24), "put", "/status", expect.objectContaining({ status: "draft" }));
});

test("an old address with the booking's id moves to its number", async () => {
  getBooking.mockResolvedValue(stored());
  await open("/bookings/" + "a".repeat(24));
  expect(location.pathname).toBe("/bookings/346880");
});

test("a booking stored without a price breakdown still opens", async () => {
  getBooking.mockResolvedValue(stored({ pricing: undefined }));
  await open("/bookings/346880");
  expect(view.container.textContent).toContain("משפחת קודקס");
  expect(q('[role="alert"]')).toBeNull();
});

test("editing by number opens the form for that booking and locks it by its id", async () => {
  getBooking.mockResolvedValue(stored({ pricing: undefined }));
  await open("/bookings/346880/edit");
  expect(getBooking.mock.calls.map((c) => c[0])).toEqual(["346880", "a".repeat(24)]);
  expect(view.container.textContent).toContain("עריכת אירוע 346880");
  expect(q('[name="customer.fullName"]').value).toBe("משפחת קודקס");
});

test("each status has its own colour mark", async () => {
  const marks = {};
  for (const status of ["draft", "approved", "completed", "cancelled"]) {
    view = await render(<BookingStatus status={status}>x</BookingStatus>);
    const el = q("[data-status]");
    expect(el.getAttribute("data-status")).toBe(status);
    marks[status] = el.className;
    await view.unmount();
  }
  expect(new Set(Object.values(marks)).size).toBe(4);
  view = await render(<span />);
});

test("a new booking starts with the hall's base price from the settings, counted in the total", async () => {
  await open("/bookings/new?date=2030-04-01");
  await typeInto(q('[name="customer.fullName"]'), "דנה לוי");
  await typeInto(q('[name="customer.phone"]'), "0501234567");
  await fillWhen();
  expect(q('[name="pricing.hallPrice"]').value).toBe("5000");
  expect(view.container.textContent).toContain("אולם");
  const total = [...view.container.querySelectorAll("[aria-live] strong")].find((d) => d.textContent.includes("סכום העסקה"));
  expect(total.textContent).toContain(formatMoney(500000));
  await typeInto(q('[name="pricing.hallPrice"]'), "7000");
  expect(total.textContent).toContain(formatMoney(700000));
  saveBooking.mockResolvedValue({ booking: { id: "n", bookingNumber: 1 } });
  await press("שמירת טיוטה");
  expect(saveBooking.mock.calls.at(-1)[1].pricing.hallPrice).toBe(700000);
});

test("times: choosing a start sets the end an hour later; an end at or before the start, or a past date, is refused next to its field", async () => {
  const { todayIL } = require("../../utils/dates");
  await open("/bookings/new?date=2030-04-01");
  expect(q('[name="event.date"]').getAttribute("min")).toBe(todayIL());
  await typeInto(q('[name="customer.fullName"]'), "משפחת לוי");
  await typeInto(q('[name="customer.phone"]'), "0501234567");
  await typeInto(q('[name="event.startTime"]'), "18:30");
  expect(q('[name="event.endTime"]').value).toBe("19:30");
  await typeInto(q('[name="event.endTime"]'), "23:00");
  await typeInto(q('[name="event.startTime"]'), "19:00");
  expect(q('[name="event.endTime"]').value).toBe("23:00", "a later end is kept");
  await typeInto(q('[name="event.endTime"]'), "18:00");
  await press("שמירת טיוטה");
  expect(saveBooking).not.toHaveBeenCalled();
  const end = q('[name="event.endTime"]');
  expect(end.getAttribute("aria-invalid")).toBe("true");
  expect(end.closest("label").textContent).toContain("שעת הסיום צריכה להיות אחרי שעת ההתחלה");
  await typeInto(end, "23:00");
  await typeInto(q('[name="event.date"]'), "2020-01-01");
  await press("שמירת טיוטה");
  expect(saveBooking).not.toHaveBeenCalled();
  expect(q('[name="event.date"]').closest("label").textContent).toContain("תאריך האירוע כבר עבר");
});

test("record a payment: type, method, amount, date, then the optional reference and note", async () => {
  getBooking.mockResolvedValue(stored());
  bookingAction.mockResolvedValue({ ok: true });
  await open("/bookings/346880");
  await press("רישום תשלום");
  const form = q("form");
  const labels = [...form.querySelectorAll("label")].map((l) => l.childNodes[0].textContent.trim());
  expect(labels).toEqual(["סוג תשלום *", "אמצעי תשלום *", "סכום (₪) *", "תאריך תשלום *", "אסמכתא (לא חובה)", "הערה (לא חובה)"]);
  expect([...q('[name="type"]').options].map((o) => o.textContent)).toEqual(["מקדמה", "חלקי", "סופי"]);
  expect([...q('[name="method"]').options].map((o) => o.textContent)).toEqual(["אשראי", "מזומן", "העברה בנקאית", "ביט"]);
  await typeInto(q('[name="amount"]'), "50");
  await press("שמירת תשלום");
  expect(bookingAction).toHaveBeenCalledWith("a".repeat(24), "post", "/payments", expect.objectContaining({ type: "deposit", method: "credit", amount: 5000 }));
});

test("the document for the customer to sign: no print button; open the PDF; sign by hand (today, or a date chosen) or on screen", async () => {
  getBooking.mockResolvedValue(stored());
  bookingAction.mockResolvedValue({ ok: true });
  await open("/bookings/346880");
  expect(view.container.textContent).not.toContain("הדפסה");
  await press("מסמך (לחתימת לקוח)");
  expect(view.container.textContent).toContain("טרם נחתם");

  const tab = { location: null, close: jest.fn() };
  const opened = jest.spyOn(window, "open").mockReturnValue(tab);
  global.URL.createObjectURL = jest.fn(() => "blob:doc");
  getBookingDocument.mockResolvedValue({ blob: new Blob(["%PDF"], { type: "application/pdf" }), fieldsMissing: false });
  await press("פתיחת PDF");
  expect(getBookingDocument).toHaveBeenCalledWith("a".repeat(24));
  expect(tab.location).toBe("blob:doc#view=FitH"); // fits the width: the same size every time
  opened.mockRestore();

  const ctx = { beginPath: jest.fn(), moveTo: jest.fn(), lineTo: jest.fn(), stroke: jest.fn(), clearRect: jest.fn(), lineWidth: 0, lineCap: "", strokeStyle: "" };
  jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
  jest.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AAAA");
  await press("חתימה");
  const { todayIL } = require("../../utils/dates");
  expect(q('input[type="date"]').value).toBe(todayIL());
  expect(q("canvas")).toBeNull();
  await typeInto(q('input[type="date"]'), "2026-12-01");
  await press("אישור חתימה");
  expect(bookingAction).toHaveBeenCalledWith("a".repeat(24), "post", "/signature", expect.objectContaining({ method: "manual", date: "2026-12-01", baseVersion: "v1" }));
  expect(bookingAction.mock.calls[0][3].image).toBeUndefined();
  bookingAction.mockClear();

  await press("מסמך (לחתימת לקוח)");
  await press("חתימה");
  { const { act } = require("react"); const sel = q("select"); await act(async () => { sel.value = "screen"; sel.dispatchEvent(new Event("change", { bubbles: true })); }); }
  expect(q('input[name="signerName"]').value).toBe("משפחת קודקס");
  await press("אישור חתימה");
  expect(q('[role="alert"]').textContent).toBe("יש לאשר את פרטי ההזמנה לפני החתימה");
  await click(q('input[type="checkbox"]'));
  await press("אישור חתימה");
  expect(q('[role="alert"]').textContent).toBe("יש לחתום במסגרת לפני האישור");
  expect(bookingAction).not.toHaveBeenCalled();
  const pad = q("canvas");
  pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 200 });
  const { act } = require("react");
  for (const [type, x, y] of [["pointerdown", 10, 10], ["pointermove", 60, 40], ["pointerup", 60, 40]]) {
    await act(async () => { pad.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })); });
  }
  await press("אישור חתימה");
  expect(bookingAction).toHaveBeenCalledWith("a".repeat(24), "post", "/signature", expect.objectContaining({ method: "screen", date: todayIL(), image: "data:image/png;base64,AAAA", accepted: true, signerName: "משפחת קודקס", baseVersion: "v1" }));
  jest.restoreAllMocks();
});

test("a signed event says how and on what date it was signed; no upload", async () => {
  getBooking.mockResolvedValue(stored({ signature: { method: "manual", date: "2026-12-19", signedAt: "2026-12-21T16:42:00Z" } }));
  await open("/bookings/346880");
  await press("מסמך (לחתימת לקוח)");
  expect(view.container.textContent).toContain("נחתם ידנית בתאריך 19.12.2026");
  expect(view.container.textContent).toContain("חתימה מחדש");
  expect(q('input[type="file"]')).toBeNull();
  getBooking.mockResolvedValue(stored({ signature: { method: "screen", signerName: "דנה לוי", date: "2026-12-20", signedAt: "2026-12-21T16:42:00Z" } }));
  await open("/bookings/346880");
  await press("מסמך (לחתימת לקוח)");
  expect(view.container.textContent).toContain("נחתם במסך על ידי דנה לוי בתאריך 20.12.2026");
});

test("a cancelled event: the document opens, but there is nothing to sign", async () => {
  getBooking.mockResolvedValue(stored({ status: "cancelled" }));
  await open("/bookings/346880");
  await press("מסמך (לחתימת לקוח)");
  expect(view.container.textContent).toContain("פתיחת PDF");
  expect(byText(view.container, "חתימה")).toBeNull();
  expect(view.container.textContent).toContain("האירוע בוטל, ולכן אין צורך בחתימה");
});

test("drawing, switching to by hand and back to on screen: the pad is empty again, so it asks to sign", async () => {
  getBooking.mockResolvedValue(stored());
  bookingAction.mockResolvedValue({ ok: true });
  await open("/bookings/346880");
  await press("מסמך (לחתימת לקוח)");
  await press("חתימה");
  const { act } = require("react");
  const choose = async (value) => { const sel = q("select"); await act(async () => { sel.value = value; sel.dispatchEvent(new Event("change", { bubbles: true })); }); };
  const ctx = { beginPath: jest.fn(), moveTo: jest.fn(), lineTo: jest.fn(), stroke: jest.fn(), clearRect: jest.fn() };
  jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
  await choose("screen");
  const pad = q("canvas");
  pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 200 });
  for (const [type, x, y] of [["pointerdown", 10, 10], ["pointermove", 60, 40], ["pointerup", 60, 40]]) {
    await act(async () => { pad.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })); });
  }
  await choose("manual");
  await choose("screen");
  await click(q('input[type="checkbox"]'));
  await press("אישור חתימה");
  expect(q('[role="alert"]').textContent).toBe("יש לחתום במסגרת לפני האישור");
  expect(bookingAction).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});

test("a document that came without its sign fields says so", async () => {
  getBooking.mockResolvedValue(stored());
  await open("/bookings/346880");
  await press("מסמך (לחתימת לקוח)");
  jest.spyOn(window, "open").mockReturnValue({ location: null, close: jest.fn() });
  global.URL.createObjectURL = jest.fn(() => "blob:doc");
  getBookingDocument.mockResolvedValue({ blob: new Blob(["%PDF"]), fieldsMissing: true });
  await press("פתיחת PDF");
  expect(view.container.textContent).toContain("במסמך הזה אין שדות חתימה. אפשר להדפיס ולחתום בעט, או לחתום כאן");
  jest.restoreAllMocks();
});

test("the event page: every detail as in the form, large and not editable; no duplicating", async () => {
  getBooking.mockResolvedValue(stored({
    customer: { fullName: "משפחת קודקס", phone: "+972501234567", phone2: "+97248123456", email: "a@b.co", address: "חיפה", notes: "לקוח קבוע" },
    event: { typeName: "חתונה", date: "2027-01-14", startTime: "19:00", endTime: "01:00" },
    foodItems: [{ description: "מנה עיקרית", quantity: 300, unitPrice: 15000, lineTotal: 4500000 }],
    pricing: { hallPrice: 1500000, vatRate: 18, vatIncluded: true, discountType: "percent", discountValue: 10 }, terms: {},
  }));
  await open("/bookings/346880");
  expect(byText(view.container, "שכפול")).toBeNull();
  for (const h of ["פרטי הלקוח", "פרטי האירוע", "תפריט אוכל", "מחיר ומע״מ", "הערות"]) expect(byText(view.container, h)).toBeTruthy();
  const value = (label) => byText(view.container, label).nextElementSibling.textContent;
  expect(value("שם מלא")).toBe("משפחת קודקס");
  expect(value("טלפון נוסף")).toBe("04-812-3456חיוג"); // with its call button
  expect(value("כתובת")).toBe("חיפה");
  expect(value("סוג אירוע")).toBe("חתונה");
  expect(value("תאריך")).toBe("14.01.2027");
  expect(value("שעת התחלה")).toBe("19:00");
  expect(value("שעת סיום")).toBe("01:00");
  expect(byText(view.container, "הערות מיוחדות")).toBeNull();
  expect(view.container.textContent).not.toContain("לקוח קבוע"); // the customer note from before
  expect(value("סוג הנחה")).toBe("אחוזים");
  expect(value("שיעור מע״מ")).toBe("18%");
  expect(value("המחיר כולל מע״מ")).toBe("כן");
  expect(value("כמות")).toBe("300");
  expect(value("הערות")).toBe("אין");
  expect(view.container.querySelectorAll("input, textarea").length).toBe(0);
});

test("a draft is approved with one button; there is no pending", async () => {
  getBooking.mockResolvedValue(stored({ status: "draft" }));
  bookingAction.mockResolvedValue({ ok: true });
  await open("/bookings/346880");
  expect(byText(view.container, "העברה לטיוטה")).toBeNull();
  await press("אישור הזמנה");
  expect(bookingAction).toHaveBeenCalledWith("a".repeat(24), "put", "/status", expect.objectContaining({ status: "approved" }));
  const { statuses } = require("./BookingParts");
  expect(Object.keys(statuses)).toEqual(["draft", "approved", "completed", "cancelled"]);
});

test("the events list: upcoming and history as tabs, free search always shown, the filters in a window behind «סינון»", async () => {
  const tick = async () => { await new Promise((r) => setTimeout(r, 250)); await settle(); }; // the list loads after a short pause while searching
  listBookings.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20, counts: { upcoming: 7, approved: 5, drafts: 2, notPaid: 3 } });
  await open("/bookings");
  await tick();
  const summary = q('[aria-label="סיכום אירועים"]').textContent;
  expect(summary).toContain("אירועים עתידיים7");
  expect(summary).toContain("5 מאושרים · 2 טיוטות");
  expect(summary).toContain("לא שולמו במלואם3");
  // The order is its own choice beside the search, not in the window.
  expect(q('select[name="sort"]').closest('[role="dialog"]')).toBeNull();
  const tabs = () => [...view.container.querySelectorAll('[role="tab"]')];
  expect(tabs().map((t) => t.textContent)).toEqual(["עתידיות", "היסטוריה"]);
  expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
  expect(q('input[type="search"]')).toBeTruthy();
  expect(q('input[type="date"]')).toBeNull();
  expect(q('[role="dialog"]')).toBeNull();
  await click(tabs()[1]); await tick();
  expect(listBookings).toHaveBeenLastCalledWith(expect.objectContaining({ tab: "history", sort: "-date" }));
  await typeInto(q('input[type="search"]'), "כהן");
  await new Promise((r) => setTimeout(r, 250)); await settle();
  expect(listBookings).toHaveBeenLastCalledWith(expect.objectContaining({ tab: "history", q: "כהן" }));
  await press("סינון");
  const dialog = q('[role="dialog"]');
  expect(dialog.querySelectorAll('input[type="date"]').length).toBe(2);
  expect(dialog.querySelector('select[name="sort"]')).toBeNull();
  expect(dialog.querySelector('select[name="paymentStatus"]')).toBeTruthy();
  const status = dialog.querySelector('select[name="status"]');
  const { act } = require("react");
  await act(async () => { status.value = "approved"; status.dispatchEvent(new Event("change", { bubbles: true })); });
  await tick();
  expect(listBookings).toHaveBeenLastCalledWith(expect.objectContaining({ status: "approved", q: "כהן" }));
  expect([...view.container.querySelectorAll("button")].find((b) => b.textContent.startsWith("סינון")).textContent).toBe("סינון1");
  await press("ניקוי הסינון"); await tick();
  expect(listBookings).toHaveBeenLastCalledWith(expect.objectContaining({ status: "", q: "כהן", tab: "history" }));
});

test("saving an incomplete booking shows every error at once, each at its field; a draft needs no event type", async () => {
  await open("/bookings/new");
  await press("＋ שורה");
  await typeInto(q('[name="foodItems.0.quantity"]'), "0");
  await typeInto(q('[name="foodItems.0.unitPrice"]'), "");
  await typeInto(q('[name="pricing.vatRate"]'), "120");
  await press("אישור הזמנה");
  expect(saveBooking).not.toHaveBeenCalled();
  expect(errorsShown()).toEqual({
    "customer.fullName": "יש להזין שם מלא", "customer.phone": "יש להזין מספר טלפון", "event.typeId": "יש לבחור סוג אירוע",
    "event.date": "יש לבחור תאריך", "event.startTime": "יש לבחור שעת התחלה", "event.endTime": "יש לבחור שעת סיום",
    "foodItems.0.description": "יש להזין תיאור", "foodItems.0.quantity": "הכמות צריכה להיות מספר שלם, 1 ומעלה", "foodItems.0.unitPrice": "יש להזין מחיר",
    "pricing.vatRate": "שיעור המע״מ צריך להיות בין 0 ל-100",
  });
  expect(q('[role="alert"]').textContent).toBe("יש לתקן 10 שדות המסומנים באדום");
  expect(document.activeElement).toBe(q('[name="customer.fullName"]'));
  await press("שמירת טיוטה");
  expect(errorsShown()["event.typeId"]).toBeUndefined();
  await typeInto(q('[name="foodItems.0.quantity"]'), "3");
  expect(errorsShown()["foodItems.0.quantity"]).toBeUndefined();
});

test("a discount: its amount is required; an agreed price above the sum is refused at its field", async () => {
  await open("/bookings/new?date=2030-04-01");
  await choose([...view.container.querySelectorAll("select")].find((el) => el.querySelector('option[value="agreed"]')), "agreed");
  await typeInto(q('[name="pricing.discountValue"]'), "");
  await press("שמירת טיוטה");
  expect(errorsShown()["pricing.discountValue"]).toBe("יש להזין מחיר מוסכם");
  await typeInto(q('[name="pricing.discountValue"]'), "9000");
  expect(errorsShown()["pricing.discountValue"]).toBe("המחיר המוסכם לא יכול להיות גבוה מהסכום לפני ההנחה");
  await typeInto(q('[name="pricing.discountValue"]'), "4000");
  expect(errorsShown()["pricing.discountValue"]).toBeUndefined();
});

test("the server's refusal of a line shows at that line", async () => {
  await open("/bookings/new?date=2030-04-01");
  await typeInto(q('[name="customer.fullName"]'), "דנה לוי");
  await typeInto(q('[name="customer.phone"]'), "0501234567");
  await fillWhen();
  await press("＋ שורה");
  await typeInto(q('[name="foodItems.0.description"]'), "בשר");
  saveBooking.mockRejectedValue({ code: "INVALID", field: "foodItems.0.description", message: "לא טוב" });
  await press("שמירת טיוטה");
  expect(errorsShown()).toEqual({ "foodItems.0.description": "לא טוב" });
});

test("a payment without an amount or a date is refused at the fields; so is a cancellation without the sum", async () => {
  getBooking.mockResolvedValue(stored());
  await open("/bookings/346880");
  await press("רישום תשלום");
  await typeInto(q('[name="paymentDate"]'), "");
  await press("שמירת תשלום");
  expect(errorsShown()).toEqual({ amount: "יש להזין סכום", paymentDate: "יש לבחור תאריך תשלום" });
  await typeInto(q('[name="amount"]'), "0");
  expect(errorsShown().amount).toBe("סכום צריך להיות גדול מאפס");
  await press("סגירה");
  await press("ביטול אירוע");
  await typeInto(q('[name="retainedAmount"]'), "-5");
  await press("אישור ביטול האירוע");
  expect(errorsShown()).toEqual({ retainedAmount: "סכום לא יכול להיות שלילי" });
  expect(bookingAction).not.toHaveBeenCalled();
  bookingAction.mockRejectedValueOnce({ code: "INVALID", field: "retainedAmount", message: "הסכום לא תקין" });
  await typeInto(q('[name="retainedAmount"]'), "5");
  await press("אישור ביטול האירוע");
  expect(errorsShown()).toEqual({ retainedAmount: "הסכום לא תקין" });
});

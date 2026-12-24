import api from "./api";
import { call } from "./serviceError";
import { getFile } from "./files";

const base = "/bookings";
export const listBookings = (params) => call(() => api.get(base, { params }));
export const getBooking = (id) => call(() => api.get(base + "/" + id));
export const saveBooking = (id, body) => call(() => id ? api.put(base + "/" + id, body) : api.post(base, body));
export const bookingAction = (id, method, suffix, body) => call(() =>
  api.request({ method, url: base + "/" + id + suffix, data: body }));
// The bell: { upcoming: the next 3 events, unpaid: past events with a balance left }.
export const getAlerts = () => call(() => api.get(base + "/alerts"));
// The document for the customer to sign, a PDF: { blob, fieldsMissing } (true
// when the server could not add the fields to sign in it).
export async function getBookingDocument(id) {
  const { blob, headers } = await getFile(base + "/" + id + "/document");
  return { blob, fieldsMissing: String(headers["x-sign-fields"] || "") === "missing" };
}
// The same document, sent to the customer by e-mail.
export const emailBookingDocument = (id, to) => call(() => api.post(base + "/" + id + "/document/email", { to }));
// The sheet for the kitchen and the staff, a PDF without prices.
export const getProductionSheet = async (id) => (await getFile(base + "/" + id + "/production")).blob;
// Who changed what and when, the latest first.
export const getBookingHistory = async (id) => (await call(() => api.get(base + "/" + id + "/history"))).history;

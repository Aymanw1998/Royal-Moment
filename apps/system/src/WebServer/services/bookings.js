import api from "./api";
import { call, serviceError } from "./serviceError";

const base = "/bookings";
export const listBookings = (params) => call(() => api.get(base, { params }));
export const getBooking = (id) => call(() => api.get(base + "/" + id));
export const saveBooking = (id, body) => call(() => id ? api.put(base + "/" + id, body) : api.post(base, body));
export const bookingAction = (id, method, suffix, body) => call(() =>
  api.request({ method, url: base + "/" + id + suffix, data: body }));
// The bell: { upcoming: the next 3 events, unpaid: past events with a balance left }.
export const getAlerts = () => call(() => api.get(base + "/alerts"));
// A PDF of the event as a Blob. A refusal comes back as JSON inside a Blob:
// read it for the Hebrew message.
async function pdfOf(id, suffix) {
  try {
    return (await api.get(base + "/" + id + suffix, { responseType: "blob" })).data;
  } catch (err) {
    const data = err?.response?.data;
    if (data && typeof data.text === "function") {
      try { err.response.data = JSON.parse(await data.text()); } catch { err.response.data = {}; }
    }
    throw serviceError(err);
  }
}
// The document for the customer to sign; the signed one they sent back.
export const getBookingDocument = (id) => pdfOf(id, "/document");
export const getSignedPdf = (id) => pdfOf(id, "/signed-pdf");
export const uploadSignedPdf = (id, file) => call(() =>
  api.post(base + "/" + id + "/signed-pdf", file, { headers: { "Content-Type": "application/pdf" } }));

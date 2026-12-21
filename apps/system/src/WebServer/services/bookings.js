import api from "./api";
import { call } from "./serviceError";

const base = "/bookings";
export const listBookings = (params) => call(() => api.get(base, { params }));
export const getBooking = (id) => call(() => api.get(base + "/" + id));
export const saveBooking = (id, body) => call(() => id ? api.put(base + "/" + id, body) : api.post(base, body));
export const bookingAction = (id, method, suffix, body) => call(() =>
  api.request({ method, url: base + "/" + id + suffix, data: body }));
// The bell: { upcoming: the next 3 events, unpaid: past events with a balance left }.
export const getAlerts = () => call(() => api.get(base + "/alerts"));

// A booking's address in the screens: its booking number (the id only when a
// booking has no number). The server reads a booking by either.
export const isBookingId = (ref) => /^[a-f0-9]{24}$/i.test(String(ref || ""));
export const bookingPath = (booking, suffix = "") => "/bookings/" + (booking?.bookingNumber ?? booking?.id) + suffix;

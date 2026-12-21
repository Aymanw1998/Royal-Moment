// The edit address carries the booking number; the form locks and saves by the
// booking's id, so the number is turned into the id before the form opens.
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { getBooking } from "../../WebServer/services/bookings";
import { isBookingId } from "../../utils/bookingPath";
import { Notice } from "./BookingParts";
import BookingForm from "./BookingForm";

export default function BookingEditRoute() {
  const { id: ref } = useParams();
  const [id, setId] = useState(isBookingId(ref) ? ref : null);
  const [error, fail] = useState(null);
  const seq = useRef(0);
  const resolve = useCallback(async () => {
    const n = ++seq.current;
    fail(null);
    if (isBookingId(ref)) { setId(ref); return; }
    setId(null);
    try {
      const { booking } = await getBooking(ref);
      if (n === seq.current) setId(booking.id);
    } catch (err) { if (n === seq.current) fail(err); }
  }, [ref]);
  useEffect(() => { resolve(); return () => { seq.current++; }; }, [resolve]);
  if (error) return <Notice error={error} reload={resolve} />;
  if (!id) return <p>בטעינה…</p>;
  return <BookingForm key={id} id={id} />;
}

// A booking status as a coloured mark, one colour per status, the same everywhere.
import s from "./BookingStatus.module.css";

export default function BookingStatus({ status, children }) {
  return <span data-status={status} className={`${s.status} ${s[status] || ""}`}>
    <span className={s.dot} aria-hidden="true" />{children}
  </span>;
}

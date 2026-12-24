// Who changed what in the event, and when: read when opened, and again after
// every change (version). At the address without money the server leaves out
// whatever is about money.
import { useEffect, useState } from "react";
import { getBookingHistory } from "../../WebServer/services/bookings";
import { formatDateTime } from "../../utils/dates";
import { Notice } from "./BookingParts";
import s from "./Bookings.module.css";

const ACTIONS = {
  created: "האירוע נוצר", updated: "פרטי האירוע עודכנו", status: "הסטטוס שונה", cancelled: "האירוע בוטל",
  signed: "נרשמה חתימת לקוח", emailed: "המסמך נשלח במייל", deleted: "האירוע הועבר לסל המחזור", restored: "האירוע שוחזר מסל המחזור",
  payment_added: "נרשם תשלום", payment_updated: "תשלום עודכן", payment_deleted: "תשלום נמחק",
};

export default function BookingHistory({ id, version }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    getBookingHistory(id).then((list) => { if (current) { setRows(list); setError(null); } }, (err) => { if (current) setError(err); });
    return () => { current = false; };
  }, [open, id, version]);
  return <section className={s.card}>
    <div className={s.head}><h2>היסטוריית שינויים</h2>
      <button type="button" className={s.secondary} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "הסתרה" : "הצגה"}</button></div>
    {open && <>
      <Notice error={error} />
      {!error && !rows && <p>בטעינה…</p>}
      {rows && !rows.length && <p className={s.muted}>עדיין לא נרשמו שינויים. ההיסטוריה נרשמת מהרגע שהאפשרות נוספה למערכת.</p>}
      {rows?.length > 0 && <ol className={s.history}>{rows.map((row) => <li key={row.id}>
        <strong>{ACTIONS[row.action] || row.action}</strong>
        <span className={s.muted}><bdi>{formatDateTime(row.at)}</bdi>{row.by && ` · ${row.by}`}</span>
        {row.changes.length > 0 && <ul>{row.changes.map((c, i) => <li key={i}>
          {c.label}: {c.from && <><del>{c.from}</del> ← </>}<span>{c.to || "ריק"}</span></li>)}</ul>}
      </li>)}</ol>}
    </>}
  </section>;
}

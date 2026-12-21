import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { listBookings } from "../../WebServer/services/bookings";
import useLiveRefresh from "../../locks/useLiveRefresh";
import { formatShortDate } from "../../utils/dates";
import { formatMoney } from "../../utils/money";
import { Field, Notice, statuses, paid } from "./BookingParts";
import table from "../Settings/SettingsForm.module.css";
import s from "./Bookings.module.css";
import { bookingPath } from "../../utils/bookingPath";
import BookingStatus from "./BookingStatus";

const initial = { tab: "upcoming", q: "", from: "", to: "", status: "", paymentStatus: "", sort: "date", page: 1 };
const headings = ["הזמנה", "לקוח", "מועד", "אירוע", "אורחים", "סטטוס", "סכום", "שולם", "יתרה", "מצב תשלום"];
export default function BookingsList() {
  const navigate = useNavigate();
  const [query, set] = useState(initial);
  const [page, show] = useState(null);
  const [error, fail] = useState(null);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    const number = ++sequence.current;
    try {
      const result = await listBookings(query);
      if (sequence.current === number) { show(result); fail(null); }
    } catch (err) { if (sequence.current === number) fail(err); }
  }, [query]);
  useEffect(() => {
    const timer = setTimeout(load, query.q ? 200 : 0);
    return () => { clearTimeout(timer); sequence.current++; };
  }, [query, load]);
  useLiveRefresh(["booking", "payment"], load);
  const filter = (name) => ({ name, value: query[name], onChange: (e) => set({ ...query, [name]: e.target.value, page: 1 }) });
  return <div className={s.page}>
    <div className={s.head}><h1>הזמנות</h1><Link className={s.primary} to="/bookings/new">＋ הזמנה חדשה</Link></div>
    <section className={s.card}>
      <div className={s.actions}>{["upcoming", "history"].map((tab) => <button key={tab} aria-pressed={tab === query.tab}
        className={tab === query.tab ? s.primary : s.secondary} onClick={() => set({ ...initial, tab, sort: tab === "history" ? "-date" : "date" })}>
        {tab === "history" ? "היסטוריה" : "עתידיות"}</button>)}</div>
      <div className={s.grid}>
        <Field label="חיפוש" type="search" placeholder="שם, טלפון או מספר הזמנה" {...filter("q")} />
        <Field label="מתאריך" type="date" {...filter("from")} /><Field label="עד תאריך" type="date" {...filter("to")} />
        <Field label="סטטוס" options={{ "": "כל ההזמנות", ...statuses }} {...filter("status")} />
        <Field label="מצב תשלום" options={{ "": "הכול", ...paid }} {...filter("paymentStatus")} />
        <Field label="מיון" options={{ date: "מועד עולה", "-date": "מועד יורד", number: "מספר עולה", "-number": "מספר יורד" }} {...filter("sort")} />
      </div>
    </section>
    <Notice error={error} reload={load} />
    {error ? <button className={s.secondary} onClick={load}>ניסיון נוסף</button> : !page ? <p>בטעינה…</p> : !page.total ?
      <p className={s.card}>לא נמצאו הזמנות</p> : <>
      <div className={table.tableWrap}><table className={table.table}><thead><tr>{headings.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{page.items.map((b) => {
          const link = bookingPath(b);
          const cells = [<Link to={link}>{b.bookingNumber}</Link>, <span>{b.customer.fullName}<br />{b.customer.phone}</span>,
            b.event.date ? <span>{formatShortDate(b.event.date)}<br /><bdi>{b.event.startTime}–{b.event.endTime}</bdi></span> : "טרם נקבע",
            b.event.typeName, b.event.guests, <span><BookingStatus status={b.status}>{statuses[b.status]}</BookingStatus>{b.pastDate && <><br />עבר התאריך</>}</span>,
            ...["total", "paidNet", "balance"].map((key) => formatMoney(b.summary[key])), paid[b.paymentStatus]];
          return <tr key={b.id} style={{ cursor: "pointer" }} onClick={(e) => { if (!e.target.closest("a")) navigate(link); }}>
            {cells.map((cell, i) => <td key={i} data-label={headings[i]}>{cell}</td>)}</tr>;
        })}</tbody></table></div>
      <div className={s.actions}><button className={s.secondary} disabled={page.page <= 1} onClick={() => set({ ...query, page: page.page - 1 })}>הקודם</button>
        עמוד {page.page} מתוך {Math.ceil(page.total / page.pageSize)}
        <button className={s.secondary} disabled={page.page * page.pageSize >= page.total} onClick={() => set({ ...query, page: page.page + 1 })}>הבא</button></div>
    </>}
  </div>;
}

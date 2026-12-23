import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { listBookings } from "../../WebServer/services/bookings";
import useLiveRefresh from "../../locks/useLiveRefresh";
import { formatShortDate } from "../../utils/dates";
import { showPhone } from "../../utils/phone";
import { formatMoney } from "../../utils/money";
import { moneyShown } from "../../utils/moneyShown";
import { Field, Notice, statuses, paid } from "./BookingParts";
import table from "../UI/DataTable.module.css";
import s from "./Bookings.module.css";
import { bookingPath } from "../../utils/bookingPath";
import BookingStatus from "./BookingStatus";
import FilterDialog from "../UI/FilterDialog";
import { ListTabs, SearchField, SortField } from "../UI/ListTools";

const initial = { tab: "upcoming", q: "", from: "", to: "", status: "", paymentStatus: "", sort: "date", page: 1 };
const headings = ["מס׳", "לקוח", "מועד", "סוג אירוע", "סטטוס", "סכום", "שולם", "יתרה", "מצב תשלום"];
const MONEY_FROM = 5; // the columns from here on are money
const NUMERIC = new Set([4, 6, 7, 8]);
const PAID_TONE = { paid: "toneGold", partial: "toneAmber", unpaid: "toneGrey", refund_due: "toneRed" };
function moneyCells({ summary, paymentStatus }) {
  const { total, paidNet, balance } = summary;
  return [
    <span className={table.strong}>{formatMoney(total)}</span>,
    formatMoney(paidNet),
    <span className={balance > 0 ? table.due : balance < 0 ? table.credit : table.muted}>{formatMoney(balance)}</span>,
    paid[paymentStatus]
      ? <span className={`${table.pill} ${table[PAID_TONE[paymentStatus]]}`}>{paid[paymentStatus]}</span>
      : <span className={table.muted}>—</span>,
  ];
}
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
  const chosen = ["from", "to", "status", "paymentStatus"].filter((k) => query[k]).length;
  const counts = page?.counts;
  const money = moneyShown();
  const shownHeadings = money ? headings : headings.slice(0, MONEY_FROM);
  const filter = (name) => ({ name, value: query[name], onChange: (e) => set({ ...query, [name]: e.target.value, page: 1 }) });
  return <div className={s.page}>
    <div className={s.head}><h1>אירועים</h1><Link className={s.primary} to="/bookings/new">＋ אירוע חדש</Link></div>
    {counts && <section className={s.summary} aria-label="סיכום אירועים">
      <div className={s.stat}><span>אירועים עתידיים</span><strong>{counts.upcoming}</strong><small>{counts.approved} מאושרים · {counts.drafts} טיוטות</small></div>
      {money && <div className={`${s.stat} ${s.statDue}`}>
        <span>לא שולמו במלואם</span><strong>{counts.notPaid}</strong><small>אירועים עם יתרה לתשלום</small></div>}
    </section>}
    <section className={s.card}>
      <ListTabs label="אירועים" value={query.tab} tabs={[{ key: "upcoming", label: "עתידיות" }, { key: "history", label: "היסטוריה" }]}
        onChange={(tab) => set({ ...initial, q: query.q, tab, sort: tab === "history" ? "-date" : "date" })} />
      <div className={s.tools}>
        <SearchField label="חיפוש" placeholder="שם, טלפון או מספר אירוע" value={query.q} onChange={(q) => set({ ...query, q, page: 1 })} />
        <SortField label="מיון" value={query.sort} onChange={(sort) => set({ ...query, sort, page: 1 })}
          options={{ date: "מועד עולה", "-date": "מועד יורד", number: "מספר עולה", "-number": "מספר יורד" }} />
        <FilterDialog count={chosen} onClear={() => set({ ...initial, tab: query.tab, q: query.q, sort: query.sort })}>
          <Field label="מתאריך" type="date" {...filter("from")} /><Field label="עד תאריך" type="date" {...filter("to")} />
          <Field label="סטטוס" options={{ "": "כל האירועים", ...statuses }} {...filter("status")} />
          {money && <Field label="מצב תשלום" options={{ "": "הכול", ...paid }} {...filter("paymentStatus")} />}
        </FilterDialog>
      </div>
    </section>
    <Notice error={error} reload={load} />
    {error ? <button className={s.secondary} onClick={load}>ניסיון נוסף</button> : !page ? <p>בטעינה…</p> : !page.total ?
      <p className={s.card}>לא נמצאו אירועים</p> : <>
      <div className={table.wrap}><div className={table.scroll}><table className={`${table.table} ${table.wide}`}>
        <thead><tr>{shownHeadings.map((h, i) => <th key={h} scope="col" className={NUMERIC.has(i) ? table.num : undefined}>{h}</th>)}</tr></thead>
        <tbody>{page.items.map((b) => {
          const link = bookingPath(b);
          const cells = [
            <Link className={table.idLink} to={link}>{b.bookingNumber}</Link>,
            <span><span className={table.strong}>{b.customer.fullName}</span><span className={`${table.sub} ${table.ltr}`}>{showPhone(b.customer.phone)}</span></span>,
            b.event.date
              ? <span className={table.nowrap}>{formatShortDate(b.event.date)}<span className={table.sub}><bdi>{b.event.startTime}–{b.event.endTime}</bdi></span></span>
              : <span className={table.muted}>טרם נקבע</span>,
            b.event.typeName || <span className={table.muted}>—</span>,
            <span><BookingStatus status={b.status}>{statuses[b.status]}</BookingStatus>{b.pastDate && <span className={table.sub}>עבר התאריך</span>}</span>,
            ...(money ? moneyCells(b) : []),
          ];
          return <tr key={b.id} className={table.clickable} onClick={(e) => { if (!e.target.closest("a")) navigate(link); }}>
            {cells.map((cell, i) => <td key={i} data-label={headings[i]} className={NUMERIC.has(i) ? table.num : undefined}>{cell}</td>)}</tr>;
        })}</tbody></table></div>
      <div className={table.footer}>
        <span>{page.total === 1 ? "אירוע אחד" : page.total + " אירועים"}</span>
        <span className={table.pager}>
          <button className={table.pageButton} disabled={page.page <= 1} onClick={() => set({ ...query, page: page.page - 1 })}>הקודם</button>
          עמוד {page.page} מתוך {Math.ceil(page.total / page.pageSize)}
          <button className={table.pageButton} disabled={page.page * page.pageSize >= page.total} onClick={() => set({ ...query, page: page.page + 1 })}>הבא</button>
        </span>
      </div></div>
    </>}
  </div>;
}

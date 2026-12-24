// The hall's report for a period: the money received in it, the events held in
// it and what is still owed for them, and the same as an Excel file.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getReport, getReportExcel } from "../../WebServer/services/reports";
import { addDays, formatShortDate, monthTitle, shiftMonth, todayIL } from "../../utils/dates";
import { formatMoney } from "../../utils/money";
import { bookingPath } from "../../utils/bookingPath";
import { saveFile } from "../../utils/openFile";
import useFormErrors from "../../utils/useFormErrors";
import { Field, Notice, methods, oldMethods, statuses, types } from "../Bookings/BookingParts";
import { ListTabs } from "../UI/ListTools";
import table from "../UI/DataTable.module.css";
import s from "../Bookings/Bookings.module.css";
import r from "./Reports.module.css";

const monthPeriod = (month) => ({ from: `${month}-01`, to: addDays(`${shiftMonth(month, 1)}-01`, -1) });
export function periods(today = todayIL()) {
  const month = today.slice(0, 7), year = today.slice(0, 4);
  return [["החודש", monthPeriod(month)], ["החודש שעבר", monthPeriod(shiftMonth(month, -1))],
    ["השנה", { from: `${year}-01-01`, to: `${year}-12-31` }], ["השנה שעברה", { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` }]];
}
const methodName = (key) => methods[key] || oldMethods[key] || key;

function Breakdown({ title, rows, name, count }) {
  return <section className={s.card}><h2>{title}</h2>
    {!rows.length ? <p className={s.muted}>אין נתונים בתקופה הזו</p>
      : <dl className={r.rows}>{rows.map((row) => <div key={row.key}><dt>{name(row.key)}{count && <span className={s.muted}> · {row.count}</span>}</dt><dd><bdi>{formatMoney(row.amount ?? row.total)}</bdi></dd></div>)}</dl>}
  </section>;
}

function Rows({ headings, numeric, rows, empty }) {
  if (!rows.length) return <p className={s.muted}>{empty}</p>;
  return <div className={table.wrap}><div className={table.scroll}><table className={`${table.table} ${table.wide}`}>
    <thead><tr>{headings.map((h, i) => <th key={h} scope="col" className={numeric.includes(i) ? table.num : undefined}>{h}</th>)}</tr></thead>
    <tbody>{rows.map(({ key, cells }) => <tr key={key}>{cells.map((cell, i) => <td key={i} data-label={headings[i]} className={numeric.includes(i) ? table.num : undefined}><span>{cell}</span></td>)}</tr>)}</tbody>
  </table></div></div>;
}

export default function ReportsPage() {
  const [period, setPeriod] = useState(() => periods()[0][1]);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("events");
  const [saving, setSaving] = useState(false);
  const sequence = useRef(0);
  const { from, to } = period;
  const form = useFormErrors({ from: from ? "" : "יש לבחור תאריך התחלה", to: !to ? "יש לבחור תאריך סיום" : from && from > to ? "תאריך הסיום צריך להיות אחרי תאריך ההתחלה" : "" });
  const valid = Boolean(from && to && from <= to);

  const load = async () => {
    const number = ++sequence.current;
    if (!valid) return;
    try {
      const answer = await getReport({ from, to });
      if (number === sequence.current) { setReport(answer); setError(null); }
    } catch (err) { if (number === sequence.current) { setReport(null); setError(err); } }
  };
  useEffect(() => { load(); return () => { sequence.current++; }; }, [from, to]);

  const excel = async () => {
    if (!form.validate()) return;
    setSaving(true);
    try { saveFile(await getReportExcel({ from, to }), `report-${from}-${to}.xlsx`); setError(null); }
    catch (err) { setError(err); }
    finally { setSaving(false); }
  };
  const field = (key) => ({ ...form.field(key), error: form.errors[key], value: period[key], onChange: (e) => { form.touch(key); setPeriod({ ...period, [key]: e.target.value }); } });
  // While another period is loading, the figures of the one before are not shown under its dates.
  const shown = report && valid && report.from === from && report.to === to ? report : null;
  const link = (row) => <Link className={table.idLink} to={bookingPath(row)}>{row.bookingNumber}</Link>;

  return <div className={s.page}>
    <div className={s.head}><h1>דוחות</h1><button type="button" className={s.primary} disabled={saving || !shown} onClick={excel}>{saving ? "מכין את הקובץ…" : "הורדה ל-Excel"}</button></div>
    <section className={s.card}>
      <div className={r.presets} role="group" aria-label="תקופות מוכנות">{periods().map(([label, value]) =>
        <button key={label} type="button" className={s.secondary} aria-pressed={value.from === from && value.to === to} onClick={() => { form.reset(); setPeriod(value); }}>{label}</button>)}</div>
      <div className={s.grid}><Field label="מתאריך" type="date" required {...field("from")} /><Field label="עד תאריך" type="date" required {...field("to")} /></div>
    </section>
    <Notice error={error} />
    {!shown ? !error && valid && <p>בטעינה…</p> : <>
      <section className={s.summary} aria-label="סיכום התקופה">
        <div className={s.stat}><span>הכנסות נטו</span><strong>{formatMoney(shown.income.net)}</strong><small>תשלומים שהתקבלו בתקופה{shown.income.refunds > 0 && `, אחרי החזרים של ${formatMoney(shown.income.refunds)}`}</small></div>
        <div className={s.stat}><span>אירועים בתקופה</span><strong>{shown.totals.events}</strong><small>ועוד {shown.totals.drafts} טיוטות · {shown.totals.cancelled} שבוטלו</small></div>
        <div className={s.stat}><span>סכום האירועים</span><strong>{formatMoney(shown.totals.total)}</strong><small>מתוכו מע״מ {formatMoney(shown.totals.vat)}</small></div>
        <div className={`${s.stat} ${s.statDue}`}><span>יתרות פתוחות</span><strong>{formatMoney(shown.totals.balance)}</strong><small>על האירועים בתקופה</small></div>
      </section>
      <div className={r.breakdowns}>
        <Breakdown title="הכנסות לפי אמצעי תשלום" rows={shown.income.byMethod} name={methodName} />
        <Breakdown title="אירועים לפי סוג" rows={shown.byType} name={(key) => key || "ללא סוג"} count />
        {shown.income.byMonth.length > 1 && <Breakdown title="הכנסות לפי חודש" rows={shown.income.byMonth} name={monthTitle} />}
      </div>
      <section className={s.card}>
        <ListTabs label="פירוט" value={tab} onChange={setTab} tabs={[{ key: "events", label: "אירועים", count: shown.events.length }, { key: "payments", label: "תשלומים", count: shown.payments.length }]} />
        {tab === "events"
          ? <Rows headings={["מס׳", "תאריך", "לקוח", "סוג", "סטטוס", "סכום", "שולם", "יתרה"]} numeric={[5, 6, 7]} empty="אין אירועים בתקופה הזו"
            rows={shown.events.map((e) => ({ key: e.id, cells: [link({ id: e.id, bookingNumber: e.bookingNumber }), formatShortDate(e.date), e.customerName, e.typeName || "—", statuses[e.status], formatMoney(e.total), formatMoney(e.paid), formatMoney(e.balance)] }))} />
          : <Rows headings={["מס׳ אירוע", "תאריך", "לקוח", "סוג", "אמצעי", "אסמכתא", "סכום"]} numeric={[6]} empty="לא התקבלו תשלומים בתקופה הזו"
            rows={shown.payments.map((p) => ({ key: p.id, cells: [link({ bookingNumber: p.bookingNumber }), formatShortDate(p.date), p.customerName, types[p.type], methodName(p.method), p.reference || "—", formatMoney(p.amount)] }))} />}
      </section>
    </>}
  </div>;
}

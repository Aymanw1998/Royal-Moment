import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { bookingAction, getBooking } from "../../WebServer/services/bookings";
import { formatShortDate, todayIL } from "../../utils/dates";
import { formatMoney, moneyInput, parseMoney } from "../../utils/money";
import useLiveRefresh from "../../locks/useLiveRefresh";
import { ask } from "../Provides/confirmBus";
import { Field, Notice, Summary, methods, oldMethods, types, paid, sections, statuses, terms } from "./BookingParts";
import { bookingPath, isBookingId } from "../../utils/bookingPath";
import BookingStatus from "./BookingStatus";
import BookingDocument from "./BookingDocument";
import s from "./Bookings.module.css";

function ActionForm({ booking, action, close, run, error, busy, reload }) {
  const { payment, cancel } = action;
  const [values, set] = useState(() => cancel ? { reason: "", retainedAmount: moneyInput(Math.max(0, booking.summary.paidNet)) } :
    { type: booking.status === "cancelled" ? "refund" : "deposit", method: "credit", paymentDate: todayIL(), ...payment,
      dueDate: payment?.dueDate || "", amount: payment ? moneyInput(payment.amount) : "" });
  const field = (key) => ({ name: key, value: values[key] ?? "", onChange: (e) => set({ ...values, [key]: e.target.value }) });
  const [validation, setValidation] = useState(null);
  // Deposit, partial or final; a refund only on a cancelled event, or when
  // editing one already recorded.
  const paymentTypes = booking.status === "cancelled" ? { refund: types.refund }
    : { deposit: types.deposit, partial: types.partial, final: types.final, ...(payment?.type === "refund" && { refund: types.refund }) };
  const methodOptions = { ...methods, ...(oldMethods[payment?.method] && { [payment.method]: oldMethods[payment.method] }) };
  const submit = async (e) => {
    setValidation(null);
    e.preventDefault();
    if (cancel) {
      const retainedAmount = parseMoney(values.retainedAmount);
      if (retainedAmount === null) return setValidation(new Error("יש להזין סכום תקין בשקלים"));
      return run("post", "/cancel", { ...values, retainedAmount });
    }
    if (payment && !await ask("change")) return;
    run(payment ? "put" : "post", payment ? "/payments/" + payment.id : "/payments", { ...values, amount: parseMoney(values.amount) });
  };
  return <form className={s.card} onSubmit={submit}>
    <h2>{cancel ? "ביטול אירוע" : payment ? "עריכת תשלום" : "רישום תשלום"}</h2>
    <div className={s.grid}>
      {cancel ? <>
        <Field label="סיבת הביטול" {...field("reason")} />
        <Field label="סכום שנשאר לעסק (₪)" required inputMode="decimal" {...field("retainedAmount")} />
      </> : <>
        <Field label="סוג תשלום" required options={paymentTypes} {...field("type")} />
        <Field label="אמצעי תשלום" required options={methodOptions} {...field("method")} />
        <Field label="סכום (₪)" inputMode="decimal" required {...field("amount")} />
        <Field label="תאריך תשלום" type="date" required {...field("paymentDate")} />
        <Field label="אסמכתא (לא חובה)" {...field("reference")} />
        <Field label="הערה (לא חובה)" {...field("notes")} />
      </>}
    </div>
    <Notice error={validation || error} reload={reload} />
    <div className={s.actions}><button className={cancel ? s.danger : s.primary} disabled={busy}>{cancel ? "אישור ביטול האירוע" : "שמירת תשלום"}</button>
      <button type="button" className={s.secondary} onClick={close}>סגירה</button></div>
  </form>;
}

export default function BookingView() {
  const { id: ref } = useParams(); // the booking number (or, in old links, its id)
  const navigate = useNavigate();
  const [data, show] = useState(null);
  const [action, open] = useState(null);
  const [error, fail] = useState(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const answer = await getBooking(ref);
      if (n === seq.current) { show(answer); fail(null); }
    } catch (err) { if (n === seq.current) fail(err); }
  }, [ref]);
  useEffect(() => { load(); return () => { seq.current++; }; }, [load]);
  const shown = data?.booking;
  const matches = shown && [shown.id, String(shown.bookingNumber)].includes(ref);
  // An old address with the id moves to the booking number.
  useEffect(() => {
    if (matches && isBookingId(ref) && shown.bookingNumber) navigate(bookingPath(shown), { replace: true });
  }, [matches, ref, shown, navigate]);
  useLiveRefresh(["booking", "payment"], () => { if (!action && !busy) load(); });
  if (!matches) return error ? <Notice error={error} reload={load} /> : <p>בטעינה…</p>;
  const { booking: b, payments } = data;
  const id = b.id;
  const { event = {}, customer = {} } = b;
  const pricing = b.pricing || {};
  const cancelled = b.status === "cancelled";
  const run = async (method, path, body = {}) => {
    if (busy) return;
    fail(null);
    setBusy(true);
    try {
      const answer = await bookingAction(id, method, path, { ...body, baseVersion: b.updatedAt });
      if (path === "/duplicate") navigate(bookingPath(answer.booking, "/edit"));
      else if (!path) navigate("/bookings");
      else { open(null); await load(); }
    } catch (err) { fail(err); }
    finally { setBusy(false); }
  };
  const close = () => { open(null); fail(null); load(); };
  const remove = async () => {
    if (await ask("trash", { message: "להעביר את אירוע " + b.bookingNumber + " של " + customer.fullName + " לסל המחזור?" })) run("delete", "");
  };
  const start = (form) => { fail(null); open(form); };
  return <div className={s.page}>
    <div className={s.head}><h1>אירוע {b.bookingNumber} · {customer.fullName}</h1><Link to="/bookings">כל האירועים</Link></div>
    <div className={s.card}>
      <div className={s.head}><h2>{event.typeName || "אירוע"} · {event.date ? formatShortDate(event.date) : "טרם נקבע תאריך"} <bdi>{event.startTime}–{event.endTime}</bdi></h2>
        <strong><BookingStatus status={b.status}>{statuses[b.status]}</BookingStatus> {b.pastDate && "· עבר התאריך"} · {paid[b.paymentStatus]}</strong></div>
      <Summary summary={b.summary} compact />
      {cancelled && <p>סכום שנשאר לעסק {formatMoney(b.cancellation?.retainedAmount)} · {b.cancelReason}</p>}
      {!action && <div className={s.actions}>
        <Link className={s.primary} to={bookingPath(b, "/edit")}>עריכה</Link>
        <button className={s.secondary} disabled={busy} onClick={() => start({})}>{cancelled ? "רישום החזר" : "רישום תשלום"}</button>
        {b.status !== "completed" && <select aria-label="שינוי סטטוס" disabled={busy} value="" onChange={(e) => { if (e.target.value) run("put", "/status", { status: e.target.value }); }}>
          <option value="">{cancelled ? "שחזור ביטול" : "שינוי סטטוס"}</option>
          {["draft","pending","approved"].filter((status) => status !== b.status).map((status) => <option key={status} value={status}>{statuses[status]}</option>)}
        </select>}
        <button className={s.secondary} disabled={busy} onClick={() => run("post", "/duplicate")}>שכפול</button>
        <button className={s.secondary} onClick={() => start({ document: true })}>מסמך (לחתימת לקוח)</button>
        {!cancelled && b.status !== "completed" && <button className={s.secondary} onClick={() => start({ cancel: true })}>ביטול אירוע</button>}
        <button className={s.danger} disabled={busy} onClick={remove}>מחיקה</button>
      </div>}
      {!action && <Notice error={error} reload={load} />}
    </div>
    {action?.document && <BookingDocument booking={b} run={run} busy={busy} close={close} error={error} reload={close} />}
    {action && !action.document && <ActionForm action={action} booking={b} run={run} busy={busy} close={close} error={error} reload={close} />}
    <section className={s.card}><h2>תשלומים</h2>
      {!payments.length && <p className={s.muted}>טרם נרשמו תשלומים</p>}
      {payments.map((p) => <div key={p.id} className={s.head}>
        <div><strong>#{p.paymentNumber} · {types[p.type]} · {formatMoney(p.amount)}</strong>
          <p>{formatShortDate(p.paymentDate)} · {methods[p.method] || oldMethods[p.method]} {p.dueDate && " · פירעון " + formatShortDate(p.dueDate)}</p>
          <p className={s.muted}>{[p.reference, p.notes].filter(Boolean).join(" · ")}</p></div>
        {!action && <div className={s.actions}>
          {(!cancelled || p.type === "refund") && <button className={s.secondary} onClick={() => start({ payment: p })}>עריכת תשלום</button>}
          <button className={s.secondary} disabled={busy} onClick={async () => {
            if (await ask("delete", { message: "למחוק תשלום בסך " + formatMoney(p.amount) + "?" })) run("delete", "/payments/" + p.id);
          }}>מחיקת תשלום</button></div>}
      </div>)}
    </section>
    <div className={s.grid}>
      <section className={s.card}><h2>לקוח ואירוע</h2><p>{[customer.fullName, customer.phone, customer.phone2, customer.email, customer.address].filter(Boolean).join(" · ")}</p>
        <p>{event.guests && event.guests + " אורחים"}</p><p className={s.details}>{customer.notes}</p><p className={s.details}>{event.specialNotes}</p></section>
      <section className={s.card}><h2>פירוט המחיר</h2>{pricing.vatRate !== undefined && <p>מע״מ {pricing.vatRate}% · {pricing.vatIncluded ? "כלול במחיר" : "נוסף למחיר"}</p>}<Summary summary={b.summary} /></section>
    </div>
    {Object.entries(sections).map(([k, title]) => b[k]?.length ? <section key={k} className={s.card}><h2>{title}</h2>
      {b[k].map((l, i) => <div key={i} className={s.head}><span>{l.description}</span><bdi>{l.quantity} × {formatMoney(l.unitPrice)} = {formatMoney(l.lineTotal)}</bdi></div>)}</section> : null)}
    {Object.entries(terms).map(([key, label]) => b.terms?.[key] && <section key={key} className={s.card}><h2>{label}</h2><p className={s.details}>{b.terms[key]}</p></section>)}
  </div>;
}

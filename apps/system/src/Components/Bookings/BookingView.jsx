import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { bookingAction, getBooking, getProductionSheet } from "../../WebServer/services/bookings";
import { formatShortDate, todayIL } from "../../utils/dates";
import { openPdf } from "../../utils/openFile";
import { formatMoney, moneyInput, parseMoney } from "../../utils/money";
import { moneyShown } from "../../utils/moneyShown";
import useLiveRefresh from "../../locks/useLiveRefresh";
import { ask } from "../Provides/confirmBus";
import { Detail, Field, Notice, Summary, discounts, methods, oldMethods, types, paid, sections, statuses } from "./BookingParts";
import { bookingPath, isBookingId } from "../../utils/bookingPath";
import BookingStatus from "./BookingStatus";
import BookingDocument from "./BookingDocument";
import BookingHistory from "./BookingHistory";
import ContactPhone from "./ContactPhone";
import useFormErrors from "../../utils/useFormErrors";
import { cancelErrors, paymentErrors } from "./bookingChecks";
import s from "./Bookings.module.css";

function ActionForm({ booking, action, close, run, error, busy, reload }) {
  const { payment, cancel } = action;
  const money = moneyShown();
  const [values, set] = useState(() => cancel ? !money ? { reason: "" } : { reason: "", retainedAmount: moneyInput(Math.max(0, booking.summary.paidNet)) } :
    { type: booking.status === "cancelled" ? "refund" : "deposit", method: "credit", paymentDate: todayIL(), ...payment,
      dueDate: payment?.dueDate || "", amount: payment ? moneyInput(payment.amount) : "" });
  const form = useFormErrors(cancel ? cancelErrors(values, money) : paymentErrors(values));
  const field = (key) => ({ ...form.field(key), error: form.errors[key], value: values[key] ?? "", onChange: (e) => { form.touch(key); set({ ...values, [key]: e.target.value }); } });
  // The server's refusal: at its field, or above the buttons when it names none here.
  const [general, setGeneral] = useState(null);
  const refuse = useRef();
  refuse.current = form.refuse;
  useEffect(() => { setGeneral(error && !refuse.current(error) ? error : null); }, [error]);
  // Deposit, partial or final; a refund only on a cancelled event, or when
  // editing one already recorded.
  const paymentTypes = booking.status === "cancelled" ? { refund: types.refund }
    : { deposit: types.deposit, partial: types.partial, final: types.final, ...(payment?.type === "refund" && { refund: types.refund }) };
  const methodOptions = { ...methods, ...(oldMethods[payment?.method] && { [payment.method]: oldMethods[payment.method] }) };
  const submit = async (e) => {
    e.preventDefault();
    if (!form.validate()) return;
    if (cancel && !money) return run("post", "/cancel", values);
    if (cancel) return run("post", "/cancel", { ...values, retainedAmount: parseMoney(values.retainedAmount) });
    if (payment && !await ask("change")) return;
    run(payment ? "put" : "post", payment ? "/payments/" + payment.id : "/payments", { ...values, amount: parseMoney(values.amount) });
  };
  return <form className={s.card} onSubmit={submit} noValidate>
    <h2>{cancel ? "ביטול אירוע" : payment ? "עריכת תשלום" : "רישום תשלום"}</h2>
    <div className={s.grid}>
      {cancel ? <>
        <Field label="סיבת הביטול" {...field("reason")} />
        {money && <Field label="סכום שנשאר לעסק (₪)" required inputMode="decimal" {...field("retainedAmount")} />}
      </> : <>
        <Field label="סוג תשלום" required options={paymentTypes} {...field("type")} />
        <Field label="אמצעי תשלום" required options={methodOptions} {...field("method")} />
        <Field label="סכום (₪)" inputMode="decimal" required {...field("amount")} />
        <Field label="תאריך תשלום" type="date" required {...field("paymentDate")} />
        <Field label="אסמכתא (לא חובה)" {...field("reference")} />
        <Field label="הערה (לא חובה)" {...field("notes")} />
      </>}
    </div>
    <Notice error={general} reload={reload} />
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
  const money = moneyShown();
  const { booking: b, payments = [] } = data;
  const id = b.id;
  const { event = {}, customer = {} } = b;
  const pricing = b.pricing || {};
  const cancelled = b.status === "cancelled";
  const run = async (method, path, body = {}) => {
    if (busy) return;
    fail(null);
    setBusy(true);
    try {
      await bookingAction(id, method, path, { ...body, baseVersion: b.updatedAt });
      if (!path) navigate("/bookings");
      else { open(null); await load(); }
    } catch (err) { fail(err); }
    finally { setBusy(false); }
  };
  const close = () => { open(null); fail(null); load(); };
  const remove = async () => {
    if (await ask("trash", { message: "להעביר את אירוע " + b.bookingNumber + " של " + customer.fullName + " לסל המחזור?" })) run("delete", "");
  };
  const production = async () => {
    fail(null);
    setBusy(true);
    try { await openPdf(() => getProductionSheet(id), `production-${b.bookingNumber}.pdf`); }
    catch (err) { fail(err); }
    finally { setBusy(false); }
  };
  const start = (form) => { fail(null); open(form); };
  return <div className={s.page}>
    <div className={s.head}><h1>אירוע {b.bookingNumber} · {customer.fullName}</h1><Link to="/bookings">כל האירועים</Link></div>
    <div className={s.card}>
      <div className={s.head}><h2>{event.typeName || "אירוע"} · {event.date ? formatShortDate(event.date) : "טרם נקבע תאריך"} <bdi>{event.startTime}–{event.endTime}</bdi></h2>
        <strong><BookingStatus status={b.status}>{statuses[b.status]}</BookingStatus> {b.pastDate && "· עבר התאריך"} {money && <>· {paid[b.paymentStatus]}</>}</strong></div>
      {money && <Summary summary={b.summary} compact />}
      {cancelled && <p>{money && <>סכום שנשאר לעסק {formatMoney(b.cancellation?.retainedAmount)} · </>}{b.cancelReason}</p>}
      {!action && <div className={s.actions}>
        <Link className={s.primary} to={bookingPath(b, "/edit")}>עריכה</Link>
        {money && <button className={s.secondary} disabled={busy} onClick={() => start({})}>{cancelled ? "רישום החזר" : "רישום תשלום"}</button>}
        {/* Only approved or draft: one button to the other (both after a cancellation). */}
        {b.status !== "completed" && b.status !== "approved" && <button className={s.primary} disabled={busy} onClick={() => run("put", "/status", { status: "approved" })}>אישור הזמנה</button>}
        {b.status !== "completed" && b.status !== "draft" && <button className={s.secondary} disabled={busy} onClick={() => run("put", "/status", { status: "draft" })}>העברה לטיוטה</button>}
        <button className={s.secondary} onClick={() => start({ document: true })}>{money ? "מסמך (לחתימת לקוח)" : "חתימת לקוח"}</button>
        <button className={s.secondary} disabled={busy} onClick={production}>דף הפקה</button>
        {!cancelled && b.status !== "completed" && <button className={s.secondary} onClick={() => start({ cancel: true })}>ביטול אירוע</button>}
        <button className={s.danger} disabled={busy} onClick={remove}>מחיקה</button>
      </div>}
      {!action && <Notice error={error} reload={load} />}
    </div>
    {action?.document && <BookingDocument booking={b} run={run} busy={busy} close={close} error={error} reload={close} />}
    {action && !action.document && <ActionForm action={action} booking={b} run={run} busy={busy} close={close} error={error} reload={close} />}
    {money && <section className={s.card}><h2>תשלומים</h2>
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
    </section>}
    {/* The details as in the form, large and not editable. */}
    <div className={money ? s.editor : undefined}>
      <div className={s.stack}>
        <section className={s.card}><h2>פרטי הלקוח</h2><div className={s.grid}>
          <Detail label="שם מלא">{customer.fullName}</Detail>
          <Detail label="טלפון"><ContactPhone phone={customer.phone} booking={b} /></Detail>
          <Detail label="טלפון נוסף"><ContactPhone phone={customer.phone2} booking={b} /></Detail>
          <Detail label="כתובת">{customer.address}</Detail>
          <Detail label="אימייל"><bdi>{customer.email}</bdi></Detail>
        </div></section>
        <section className={s.card}><h2>פרטי האירוע</h2><div className={s.grid}>
          <Detail label="סוג אירוע">{event.typeName}</Detail>
          <Detail label="תאריך">{event.date && formatShortDate(event.date)}</Detail>
          <Detail label="שעת התחלה"><bdi>{event.startTime}</bdi></Detail>
          <Detail label="שעת סיום"><bdi>{event.endTime}</bdi></Detail>
        </div></section>
        {Object.entries(sections).map(([k, title]) => b[k]?.length ? <section key={k} className={s.card}><h2>{title}</h2>
          {b[k].map((l, i) => <div key={i} className={s.viewLine}>
            <Detail label="תיאור">{l.description}</Detail><Detail label="כמות">{l.quantity}</Detail>
            {money && <><Detail label="מחיר ליחידה"><bdi>{formatMoney(l.unitPrice)}</bdi></Detail><Detail label="סה״כ"><bdi>{formatMoney(l.lineTotal)}</bdi></Detail></>}
          </div>)}</section> : null)}
        {money && <section className={s.card}><h2>מחיר ומע״מ</h2><div className={s.grid}>
          <Detail label="מחיר אולם"><bdi>{formatMoney(pricing.hallPrice || 0)}</bdi></Detail>
          <Detail label="סוג הנחה">{discounts[pricing.discountType || "none"]}</Detail>
          {pricing.discountType && pricing.discountType !== "none" && <Detail label={discounts[pricing.discountType]}>
            <bdi>{pricing.discountType === "percent" ? pricing.discountValue + "%" : formatMoney(pricing.discountValue)}</bdi></Detail>}
          <Detail label="שיעור מע״מ"><bdi>{pricing.vatRate !== undefined ? pricing.vatRate + "%" : ""}</bdi></Detail>
          <Detail label="המחיר כולל מע״מ">{pricing.vatIncluded ? "כן" : "לא"}</Detail>
        </div></section>}
        <section className={s.card}><h2>הערות</h2><div className={s.value}>{b.terms?.notes?.trim() || "אין"}</div></section>
      </div>
      {money && <aside className={s.card}><h2>סיכום כספי</h2><Summary summary={b.summary} /></aside>}
    </div>
    <BookingHistory id={id} version={b.updatedAt} />
  </div>;
}

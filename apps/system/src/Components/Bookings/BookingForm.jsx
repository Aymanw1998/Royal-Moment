import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { getBooking, saveBooking } from "../../WebServer/services/bookings";
import { catalogApi } from "../../WebServer/services/catalog";
import { getSettings } from "../../WebServer/services/settings";
import { confirmLeave, setUnsavedChanges } from "../../utils/unsavedChanges";
import { formatMoney, moneyInput, parseMoney } from "../../utils/money";
import { moneyShown } from "../../utils/moneyShown";
import { computeBooking } from "../../shared/bookingMath";
import useItemLock from "../../locks/useItemLock";
import LockedScreen from "../../locks/LockedScreen";
import LockLostBanner from "../../locks/LockLostBanner";
import useReloadOnUnblock from "../../locks/useReloadOnUnblock";
import ReadOnlyArea from "../../locks/ReadOnlyArea";
import { Field, Notice, Summary, sections, terms, discounts } from "./BookingParts";
import { bookingPath } from "../../utils/bookingPath";
import { toast } from "../../ALERT/SystemToasts";
import s from "./Bookings.module.css";
import { todayIL } from "../../utils/dates";
import { phoneError } from "../../utils/fieldChecks";

const kinds = Object.keys(sections);
// "HH:mm" an hour after `time`, at most 23:59 (an event ends on its own day).
export const hourAfter = (time) => {
  const [h, m] = String(time).split(":").map(Number);
  if (!Number.isInteger(h) || !Number.isInteger(m)) return "";
  return h >= 23 ? "23:59" : String(h + 1).padStart(2, "0") + ":" + String(m).padStart(2, "0");
};
const ISRAEL_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

// The same checks as the server, before sending: the end after the start, and a
// new date or start time not in the past. An unchanged date and start are let be.
export function whenError(event, previous, now = new Date()) {
  const refuse = (field, message) => Object.assign(new Error(message), { field });
  const { date, startTime, endTime } = event;
  if (startTime && endTime && endTime <= startTime) return refuse("event.endTime", "שעת הסיום צריכה להיות אחרי שעת ההתחלה");
  if (!date || (previous && previous.date === date && previous.startTime === startTime)) return null;
  const today = todayIL(now);
  if (date < today) return refuse("event.date", "תאריך האירוע כבר עבר. יש לבחור היום או תאריך עתידי");
  if (date === today && startTime && startTime <= ISRAEL_TIME.format(now)) return refuse("event.startTime", "שעת ההתחלה של היום כבר עברה");
  return null;
}
const newRequest = () => window.crypto?.randomUUID?.() || Date.now() + "-" + Math.random();

function startForm(booking, config, date) {
  const vat = config.vat || {}; // not sent at the address without money
  const fresh = { hallPrice: config.hallPrice || 0, vatRate: vat.rate, vatIncluded: vat.included, discountType: "none", discountValue: 0 };
  const data = booking || { customer: {}, event: { date }, terms: {}, pricing: fresh };
  // A booking stored without some parts (older records) opens with empty ones.
  const { customer = {}, event = {}, terms = {} } = data;
  const pricing = data.pricing || fresh;
  const value = { customer, event, terms, pricing: { ...pricing, hallPrice: moneyInput(pricing.hallPrice || 0),
    discountValue: pricing.discountType === "percent" ? pricing.discountValue : moneyInput(pricing.discountValue) } };
  for (const k of kinds) value[k] = (data[k] || []).map((l) => ({ ...l, unitPrice: moneyInput(l.unitPrice) }));
  return value;
}

// What is sent from the address without money: no price at all. The server keeps
// the stored prices, or takes the catalog's.
function withoutPrices({ pricing, ...input }) {
  for (const k of kinds) input[k] = input[k].map(({ unitPrice, ...line }) => line);
  return input;
}

export function bookingInput(values) {
  const { pricing, event } = values;
  const discountValue = pricing.discountType === "none" ? 0 :
    pricing.discountType === "percent" ? Number(pricing.discountValue) : parseMoney(pricing.discountValue);
  const { guests, ...when } = event;
  const result = { ...values, event: when,
    pricing: { ...pricing, hallPrice: parseMoney(pricing.hallPrice), discountValue, vatRate: Number(pricing.vatRate) } };
  for (const k of kinds) result[k] = values[k].map((line) => ({ ...line, quantity: Number(line.quantity), unitPrice: parseMoney(line.unitPrice) }));
  return result;
}

function Lines({ title, lines, catalog, change, locked }) {
  const money = moneyShown();
  const add = (item) => change([...lines, { catalogId: item?.id, description: item?.description || "", quantity: 1, unitPrice: moneyInput(item?.unitPrice) }]);
  return <fieldset disabled={locked} className={s.card}>
    <div className={s.head}><h2>{title}</h2>
      <button type="button" className={s.secondary} onClick={() => add()}>＋ שורה</button></div>
    {catalog && <Field label={"בחירה מהקטלוג · " + title} value="" options={{ "": "בחירת פריט", ...Object.fromEntries(catalog.map((c) => [c.id, c.description + (money ? " · " + formatMoney(c.unitPrice) : "")])) }}
      onChange={(e) => {
        const item = catalog.find((entry) => entry.id === e.target.value);
        if (!item) return;
        // Chosen already: one row per item; its quantity is changed in that row.
        if (lines.some((line) => line.catalogId === item.id)) return toast.warn(`«${item.description}» כבר נבחר. אפשר לשנות את הכמות בשורה שלו`);
        add(item);
      }} />}
    {lines.map((line, index) => {
      const field = (key) => ({ value: line[key], onChange: (e) => change(lines.map((l, i) => i === index ? { ...l, [key]: e.target.value } : l)) });
      return <div className={money ? s.line : `${s.line} ${s.lineBare}`} key={index}>
        <Field label="תיאור" {...field("description")} /><Field label="כמות" type="number" min={1} {...field("quantity")} />
        {money && <><Field label="מחיר ליחידה (₪)" inputMode="decimal" {...field("unitPrice")} />
          <bdi>{formatMoney(line.quantity * parseMoney(line.unitPrice))}</bdi></>}
        <button type="button" className={s.secondary} onClick={() => change(lines.filter((_, i) => i !== index))}>הסרה</button>
      </div>;
    })}
  </fieldset>;
}

// id: the booking being edited (BookingEditRoute turns the address into it); none for a new one.
export default function BookingForm({ id = null }) {
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const lock = useItemLock(id ? "booking:" + id : null);
  const [context, setContext] = useState(null);
  const [values, set] = useState(null);
  const [error, fail] = useState(null);
  const [busy, setBusy] = useState(false);
  const [requestId] = useState(newRequest);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    const n = ++sequence.current;
    try {
      const [config, foodItems, tables, { booking, payments }] = await Promise.all([
        getSettings(), catalogApi("/food-items").list(), catalogApi("/tables").list(), id ? getBooking(id) : { payments: [] },
      ]);
      if (n !== sequence.current) return;
      setContext({ config, foodItems, tables, booking, payments });
      set(startForm(booking, config, new URLSearchParams(search).get("date") || ""));
      fail(null);
      setUnsavedChanges(false);
    } catch (err) { if (n === sequence.current) fail(err); }
  }, [id, search]);
  useEffect(() => { load(); return () => { sequence.current++; setUnsavedChanges(null); }; }, [load]);
  useReloadOnUnblock(lock.status, load);
  if (id && lock.status === "blocked") return <LockedScreen holder={lock.holder} />;
  if (!values || (id && lock.status === "loading")) return error ? <Notice error={error} reload={load} /> : <p>בטעינה…</p>;

  const money = moneyShown();
  const { booking, config, payments } = context;
  const locked = ["completed", "cancelled"].includes(booking?.status);
  const update = (key, value) => { setUnsavedChanges(true); set({ ...values, [key]: value }); };
  const field = (group, key) => ({
    name: group + "." + key, value: values[group][key] ?? "", "aria-invalid": error?.field === group + "." + key,
    error: error?.field === group + "." + key ? error.message : undefined,
    onChange: (e) => update(group, { ...values[group], [key]: e.target.value }),
  });
  const input = bookingInput(values);
  let totals, mathError;
  try { totals = computeBooking({ ...input, payments, status: booking?.status, cancellation: booking?.cancellation }); }
  catch (err) { mathError = err; }
  const submit = async (draft) => {
    if (busy) return;
    if (mathError) return fail(mathError);
    // The customer's phones: Israeli numbers (a landline too), checked before sending.
    for (const [key, optional] of [["phone", false], ["phone2", true]]) {
      const wrong = phoneError(input.customer[key], { optional });
      if (wrong) return fail(Object.assign(new Error(wrong), { field: "customer." + key }));
    }
    const when = whenError(input.event, booking?.event);
    if (when) return fail(when);
    if (input.pricing.discountValue === null) return fail(new Error("יש להזין סכום הנחה תקין"));
    if (input.pricing.hallPrice === null) return fail(Object.assign(new Error("יש להזין מחיר אולם תקין"), { field: "pricing.hallPrice" }));
    setBusy(true);
    try {
      const status = locked ? booking.status : draft ? "draft" : "approved";
      const result = await saveBooking(id, { ...(money ? input : withoutPrices(input)), ...(id ? { status, baseVersion: booking.updatedAt } : { draft, requestId }) });
      setUnsavedChanges(false);
      navigate(bookingPath(result.booking), { replace: true });
    } catch (err) { fail(err); setBusy(false); }
  };
  const exit = async () => { if (await confirmLeave(pathname)) navigate(id ? bookingPath(context.booking || { id }) : "/bookings"); };
  const types = Object.fromEntries(config.eventTypes.map((t) => [t.id, t.name]));
  if (booking?.event.typeId) types[booking.event.typeId] = booking.event.typeName;
  return <form className={s.page} noValidate onSubmit={(e) => { e.preventDefault(); submit(false); }}>
    <div className={s.head}><h1>{id ? "עריכת אירוע " + booking.bookingNumber : "אירוע חדש"}</h1>
      <button className={s.secondary} type="button" onClick={exit}>חזרה</button></div>
    {id && lock.status === "readonly" && <LockLostBanner reason={lock.reason} onRestore={lock.retry} />}
    <ReadOnlyArea readonly={busy || (id && lock.status === "readonly")} className={s.editor}>
      <div className={s.stack}>
        <section className={s.card}><h2>פרטי הלקוח</h2><div className={s.grid}>
          <Field label="שם מלא *" {...field("customer", "fullName")} />
          <Field label="טלפון *" type="tel" {...field("customer", "phone")} />
          <Field label="טלפון נוסף" type="tel" {...field("customer", "phone2")} />
          <Field label="כתובת" {...field("customer", "address")} /><Field label="אימייל" type="email" {...field("customer", "email")} />
          <Field label="הערות ללקוח במערכת" {...field("customer", "notes")} />
        </div></section>
        <section className={s.card}><h2>פרטי האירוע</h2><div className={s.grid}>
          <Field label="סוג אירוע" options={{ "": "בחירת אירוע", ...types }} {...field("event", "typeId")} />
          <Field label="תאריך *" type="date" min={todayIL()} disabled={locked} {...field("event", "date")} />
          <Field label="שעת התחלה *" type="time" disabled={locked} {...field("event", "startTime")}
            onChange={(e) => { const startTime = e.target.value; const { endTime } = values.event;
              update("event", { ...values.event, startTime, endTime: !endTime || endTime <= startTime ? hourAfter(startTime) : endTime }); }} />
          <Field label="שעת סיום *" type="time" disabled={locked} {...field("event", "endTime")} />
        </div></section>
        {kinds.map((k) => <Lines key={k} title={sections[k]} lines={values[k]} catalog={context[k]} locked={locked} change={(rows) => update(k, rows)} />)}
        {money && <fieldset disabled={locked} className={s.card}><h2>מחיר ומע״מ</h2><div className={s.grid}>
          <Field label="מחיר אולם (₪)" inputMode="decimal" {...field("pricing", "hallPrice")} />
          <Field label="סוג הנחה" options={discounts} value={values.pricing.discountType}
            onChange={(e) => update("pricing", { ...values.pricing, discountType: e.target.value, discountValue: "0" })} />
          {values.pricing.discountType !== "none" && <Field label={discounts[values.pricing.discountType]} inputMode="decimal" {...field("pricing", "discountValue")} />}
          <Field label="שיעור מע״מ (%)" type="number" min="0" max="100" {...field("pricing", "vatRate")} />
          <label><input type="checkbox" checked={values.pricing.vatIncluded} onChange={(e) => update("pricing", { ...values.pricing, vatIncluded: e.target.checked })} /> המחיר כולל מע״מ</label>
        </div></fieldset>}
        <section className={s.card}><h2>הערות</h2>{Object.entries(terms).map(([key, label]) =>
          <Field key={key} label={label} multiline {...field("terms", key)} />)}</section>
      </div>
      <aside className={s.card}><h2>{money ? "סיכום כספי" : "שמירת האירוע"}</h2>
        {money && totals && <Summary summary={totals.summary} />}
        <Notice error={mathError || error} reload={load} />
        <button className={s.primary} type="submit">{busy ? "בשמירה…" : locked ? "שמירת אירוע" : "אישור הזמנה"}</button>
        {!locked && <button className={s.secondary} type="button" onClick={() => submit(true)}>שמירת טיוטה</button>}
      </aside>
    </ReadOnlyArea>
  </form>;
}

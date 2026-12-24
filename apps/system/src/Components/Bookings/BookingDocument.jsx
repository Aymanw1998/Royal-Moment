// The event's document for the customer to sign: open it as a PDF (to print and
// sign by pen, or to sign in the PDF itself), and record the signature here -
// by hand on the printed document, or on screen - with its date (today unless
// changed). The PDF then shows the signature (or "signed by hand") and the date.
// At the address without money there is no PDF (it has the amounts), and so no
// signing on screen either: only recording a signature made by hand.
import { useRef, useState } from "react";
import { emailBookingDocument, getBookingDocument } from "../../WebServer/services/bookings";
import { formatShortDate, todayIL } from "../../utils/dates";
import { formatMoney } from "../../utils/money";
import { moneyShown } from "../../utils/moneyShown";
import { emailError, textError } from "../../utils/fieldChecks";
import { openPdf } from "../../utils/openFile";
import useFormErrors from "../../utils/useFormErrors";
import FieldError from "../UI/FieldError";
import { Field, Notice } from "./BookingParts";
import s from "./Bookings.module.css";

const WIDTH = 600, HEIGHT = 200;
const METHODS = { manual: "ידנית (על מסמך מודפס)", screen: "ממוחשבת (במסך)" };

function SignaturePad({ canvas, onDraw }) {
  const drawing = useRef(false);
  const point = (e) => {
    const box = canvas.current.getBoundingClientRect();
    return [(e.clientX - box.left) * (WIDTH / (box.width || WIDTH)), (e.clientY - box.top) * (HEIGHT / (box.height || HEIGHT))];
  };
  const pen = () => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx) { ctx.lineWidth = 2.5; ctx.lineCap = "round"; ctx.strokeStyle = "#302820"; }
    return ctx;
  };
  const down = (e) => {
    const ctx = pen();
    if (!ctx) return;
    drawing.current = true;
    canvas.current.setPointerCapture?.(e.pointerId);
    ctx.beginPath();
    ctx.moveTo(...point(e));
  };
  const move = (e) => {
    if (!drawing.current) return;
    const ctx = pen();
    ctx.lineTo(...point(e));
    ctx.stroke();
    onDraw(true);
  };
  const up = () => { drawing.current = false; };
  const clear = () => { pen()?.clearRect(0, 0, WIDTH, HEIGHT); onDraw(false); };
  return <div>
    <p className={s.muted}>הלקוח חותם באצבע או בעכבר בתוך המסגרת:</p>
    <canvas ref={canvas} width={WIDTH} height={HEIGHT} className={s.signPad} aria-label="מסגרת לחתימת הלקוח"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
    <button type="button" className={s.secondary} onClick={clear}>ניקוי</button>
  </div>;
}

// On screen, as in Tamheed: the details shown, "I confirm" ticked, the signer's name, then the signature.
function SignForm({ booking, save, cancel, busy }) {
  const canvas = useRef(null);
  const [method, setMethod] = useState("manual");
  const [date, setDate] = useState(todayIL());
  const [drawn, setDrawn] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [signerName, setSignerName] = useState(booking.customer?.fullName || "");
  const { event = {}, summary = {} } = booking;
  const today = todayIL();
  const screen = method === "screen";
  const form = useFormErrors({
    signatureDate: !date ? "יש לבחור תאריך חתימה" : date > today ? "תאריך החתימה לא יכול להיות אחרי היום" : "",
    accepted: screen && !accepted ? "יש לאשר את פרטי ההזמנה לפני החתימה" : "",
    signerName: screen ? textError(signerName, "שם החותם", { max: 100 }) : "",
    drawn: screen && !drawn ? "יש לחתום במסגרת לפני האישור" : "",
  });
  const { errors } = form;
  const confirm = () => {
    if (!form.validate()) return;
    save(method === "screen" ? { method, date, accepted, signerName: signerName.trim(), image: canvas.current.toDataURL("image/png") } : { method, date });
  };
  return <div className={s.stack}>
    <div className={s.grid}>
      <Field label="סוג החתימה" options={moneyShown() ? METHODS : { manual: METHODS.manual }} value={method} onChange={(e) => { setMethod(e.target.value); setDrawn(false); form.reset(); }} />
      <Field label="תאריך החתימה" required type="date" max={today} {...form.field("signatureDate")} error={errors.signatureDate} value={date} onChange={(e) => { form.touch("signatureDate"); setDate(e.target.value); }} />
    </div>
    {method === "screen" && <>
      <p className={s.details}>אירוע {booking.bookingNumber} · {booking.customer?.fullName} · {event.typeName ? event.typeName + " · " : ""}{event.date ? formatShortDate(event.date) : ""} <bdi>{event.startTime}–{event.endTime}</bdi> · סכום העסקה {formatMoney(summary.total || 0)}</p>
      <label className={s.check}><input type="checkbox" {...form.field("accepted")} checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
        קראתי את פרטי ההזמנה במסמך ואני מאשר/ת אותם</label>
      <FieldError id="accepted" role="alert">{errors.accepted}</FieldError>
      <Field label="שם החותם" required maxLength={100} {...form.field("signerName")} error={errors.signerName} value={signerName} onChange={(e) => { form.touch("signerName"); setSignerName(e.target.value); }} />
      <SignaturePad canvas={canvas} onDraw={setDrawn} />
      <FieldError id="drawn" role="alert">{errors.drawn}</FieldError>
    </>}
    <div className={s.actions}>
      <button type="button" className={s.primary} disabled={busy} onClick={confirm}>אישור חתימה</button>
      <button type="button" className={s.secondary} onClick={cancel}>ביטול</button>
    </div>
  </div>;
}

// Sends the PDF to the customer: to the address in the event, or another one.
function EmailForm({ booking, close, sent }) {
  const [to, setTo] = useState(booking.customer?.email || "");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState(null);
  const form = useFormErrors({ to: emailError(to, { optional: false }) });
  const submit = async (e) => {
    e.preventDefault();
    if (!form.validate()) return;
    setProblem(null);
    setSending(true);
    try {
      await emailBookingDocument(booking.id, to.trim());
      sent(to.trim());
    } catch (err) {
      if (!form.refuse(err)) setProblem(err);
      setSending(false);
    }
  };
  return <form className={s.stack} onSubmit={submit} noValidate>
    <Field label="שליחה לכתובת" required type="email" dir="ltr" maxLength={200} {...form.field("to")} error={form.errors.to} value={to} onChange={(e) => { form.touch("to"); setTo(e.target.value); }} />
    <Notice error={problem} />
    <div className={s.actions}>
      <button className={s.primary} disabled={sending}>{sending ? "שולח…" : "שליחת המסמך"}</button>
      <button type="button" className={s.secondary} disabled={sending} onClick={close}>ביטול</button>
    </div>
  </form>;
}

export default function BookingDocument({ booking, run, busy, close, error, reload }) {
  const money = moneyShown();
  const [signing, setSigning] = useState(false);
  const [problem, setProblem] = useState(null);
  const [opening, setOpening] = useState(false);
  const [noFields, setNoFields] = useState(false);
  const [mailing, setMailing] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const sig = booking.signature;
  const cancelled = booking.status === "cancelled";
  const open = async () => {
    setProblem(null);
    setNoFields(false);
    setOpening(true);
    try {
      await openPdf(async () => {
        const { blob, fieldsMissing } = await getBookingDocument(booking.id);
        setNoFields(fieldsMissing);
        return blob;
      }, `event-${booking.bookingNumber}.pdf`);
    } catch (err) { setProblem(err); }
    finally { setOpening(false); }
  };
  return <section className={s.card}>
    <h2>{money ? "מסמך לחתימת הלקוח" : "חתימת הלקוח"}</h2>
    <p>{sig ? (sig.method === "manual" ? "נחתם ידנית בתאריך " : "נחתם במסך " + (sig.signerName ? "על ידי " + sig.signerName + " " : "") + "בתאריך ") + formatShortDate(sig.date)
      : cancelled ? "האירוע בוטל, ולכן אין צורך בחתימה"
      : !money ? "טרם נחתם. אפשר לרשום כאן חתימה ידנית על מסמך מודפס"
      : "טרם נחתם. אפשר להדפיס ולחתום בעט, לשלוח ללקוח את ה-PDF כדי שיחתום בתוכו, או לחתום כאן"}</p>
    {signing
      ? <SignForm booking={booking} busy={busy} cancel={() => setSigning(false)} save={(body) => run("post", "/signature", body)} />
      : mailing ? <EmailForm booking={booking} close={() => setMailing(false)} sent={(to) => { setMailing(false); setSentTo(to); }} />
      : <div className={s.actions}>
        {money && <button type="button" className={s.primary} disabled={opening} onClick={open}>{opening ? "מכין את המסמך…" : "פתיחת PDF"}</button>}
        {money && !cancelled && <button type="button" className={s.secondary} onClick={() => { setSentTo(""); setProblem(null); setMailing(true); }}>שליחה במייל</button>}
        {!cancelled && <button type="button" className={s.secondary} onClick={() => setSigning(true)}>{sig ? "חתימה מחדש" : "חתימה"}</button>}
        <button type="button" className={s.secondary} onClick={close}>סגירה</button>
      </div>}
    {sentTo && <p role="status">המסמך נשלח אל <bdi>{sentTo}</bdi></p>}
    {noFields && <p role="status" className={s.muted}>במסמך הזה אין שדות חתימה. אפשר להדפיס ולחתום בעט, או לחתום כאן</p>}
    <Notice error={problem || error} reload={reload} />
  </section>;
}

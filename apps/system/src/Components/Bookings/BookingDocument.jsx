// The event's document for the customer to sign: open it as a PDF (to print
// and sign by pen), or have the customer sign on screen; the signature is kept
// with the event and printed in the document.
import { useRef, useState } from "react";
import { getBookingDocument } from "../../WebServer/services/bookings";
import { Notice } from "./BookingParts";
import s from "./Bookings.module.css";

const WIDTH = 600, HEIGHT = 200;
const israel = (iso) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`;
};

function SignaturePad({ save, cancel, busy }) {
  const canvas = useRef(null);
  const drawing = useRef(false);
  const [drawn, setDrawn] = useState(false);
  const [missing, setMissing] = useState(false);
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
    setDrawn(true);
    setMissing(false);
  };
  const up = () => { drawing.current = false; };
  const clear = () => { pen()?.clearRect(0, 0, WIDTH, HEIGHT); setDrawn(false); };
  const confirm = () => {
    if (!drawn) return setMissing(true);
    save(canvas.current.toDataURL("image/png"));
  };
  return <div>
    <p className={s.muted}>הלקוח חותם באצבע או בעכבר בתוך המסגרת:</p>
    <canvas ref={canvas} width={WIDTH} height={HEIGHT} className={s.signPad} aria-label="מסגרת לחתימת הלקוח"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
    {missing && <p role="alert" className={s.fieldError}>יש לחתום במסגרת לפני האישור</p>}
    <div className={s.actions}>
      <button type="button" className={s.primary} disabled={busy} onClick={confirm}>אישור חתימה</button>
      <button type="button" className={s.secondary} onClick={clear}>ניקוי</button>
      <button type="button" className={s.secondary} onClick={cancel}>ביטול</button>
    </div>
  </div>;
}

export default function BookingDocument({ booking, run, busy, close, error, reload }) {
  const [signing, setSigning] = useState(false);
  const [problem, setProblem] = useState(null);
  const [opening, setOpening] = useState(false);
  const signedAt = booking.signature?.signedAt;
  const openPdf = async () => {
    setProblem(null);
    setOpening(true);
    const tab = window.open("", "_blank"); // opened now, while the click still counts
    try {
      const url = URL.createObjectURL(await getBookingDocument(booking.id));
      if (tab) tab.location = url;
      else {
        const link = document.createElement("a");
        link.href = url;
        link.download = `event-${booking.bookingNumber}.pdf`;
        link.click();
      }
    } catch (err) {
      tab?.close();
      setProblem(err);
    } finally { setOpening(false); }
  };
  return <section className={s.card}>
    <h2>מסמך לחתימת הלקוח</h2>
    <p>{signedAt ? "נחתם במסך ב-" + israel(signedAt) : "טרם נחתם. אפשר להדפיס ולחתום בעט, או לחתום כאן במסך"}</p>
    {signing
      ? <SignaturePad busy={busy} cancel={() => setSigning(false)} save={(image) => run("post", "/signature", { image })} />
      : <div className={s.actions}>
        <button type="button" className={s.primary} disabled={opening} onClick={openPdf}>{opening ? "מכין את המסמך…" : "פתיחת PDF"}</button>
        <button type="button" className={s.secondary} onClick={() => setSigning(true)}>{signedAt ? "חתימה מחדש במסך" : "חתימה במסך"}</button>
        <button type="button" className={s.secondary} onClick={close}>סגירה</button>
      </div>}
    <Notice error={problem || error} reload={reload} />
  </section>;
}

// The event's document for the customer to sign: open it as a PDF (to print
// and sign by pen, or to sign in the PDF itself and send back - then upload it
// here), or have the customer sign on screen; that signature is kept with the
// event and printed in the document.
import { useRef, useState } from "react";
import { getBookingDocument, getSignedPdf, uploadSignedPdf } from "../../WebServer/services/bookings";
import { Notice } from "./BookingParts";
import s from "./Bookings.module.css";

const WIDTH = 600, HEIGHT = 200;
const MAX_PDF = 10 * 1024 * 1024;
const isPdf = (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");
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
  const [uploading, setUploading] = useState(false);
  const [badFile, setBadFile] = useState(null);
  const signedAt = booking.signature?.signedAt;
  const pdf = booking.signedPdf;
  const openPdf = async (get, name) => {
    setProblem(null);
    setOpening(true);
    const tab = window.open("", "_blank"); // opened now, while the click still counts
    try {
      const url = URL.createObjectURL(await get(booking.id));
      if (tab) tab.location = url;
      else {
        const link = document.createElement("a");
        link.href = url;
        link.download = name;
        link.click();
      }
    } catch (err) {
      tab?.close();
      setProblem(err);
    } finally { setOpening(false); }
  };
  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setProblem(null);
    if (!isPdf(file)) return setBadFile("יש לבחור קובץ PDF");
    if (file.size > MAX_PDF) return setBadFile("הקובץ גדול מדי. אפשר להעלות PDF עד 10MB");
    setBadFile(null);
    setUploading(true);
    try {
      await uploadSignedPdf(booking.id, file);
      close();
    } catch (err) { setProblem(err); }
    finally { setUploading(false); }
  };
  const status = [
    signedAt && "נחתם במסך ב-" + israel(signedAt),
    pdf && ["PDF חתום הועלה ב-" + israel(pdf.uploadedAt), pdf.digital && "כולל חתימה דיגיטלית", !pdf.current && "נחתם על פרטים קודמים של האירוע"].filter(Boolean).join(" · "),
  ].filter(Boolean);
  return <section className={s.card}>
    <h2>מסמך לחתימת הלקוח</h2>
    {status.length ? status.map((line) => <p key={line}>{line}</p>)
      : <p>טרם נחתם. אפשר להדפיס ולחתום בעט, לשלוח ללקוח את ה-PDF כדי שיחתום בתוכו ויחזיר אותו, או לחתום כאן במסך</p>}
    {signing
      ? <SignaturePad busy={busy} cancel={() => setSigning(false)} save={(image) => run("post", "/signature", { image })} />
      : <div className={s.actions}>
        <button type="button" className={s.primary} disabled={opening} onClick={() => openPdf(getBookingDocument, `event-${booking.bookingNumber}.pdf`)}>{opening ? "מכין את המסמך…" : "פתיחת PDF"}</button>
        <label className={s.secondary} aria-disabled={uploading}>{uploading ? "מעלה…" : "העלאת PDF חתום"}
          <input type="file" accept="application/pdf,.pdf" className={s.hiddenFile} disabled={uploading} onChange={upload} /></label>
        {pdf && <button type="button" className={s.secondary} disabled={opening} onClick={() => openPdf(getSignedPdf, `event-${booking.bookingNumber}-signed.pdf`)}>פתיחת ה-PDF החתום</button>}
        <button type="button" className={s.secondary} onClick={() => setSigning(true)}>{signedAt ? "חתימה מחדש במסך" : "חתימה במסך"}</button>
        <button type="button" className={s.secondary} onClick={close}>סגירה</button>
      </div>}
    {badFile && <p role="alert" className={s.fieldError}>{badFile}</p>}
    <Notice error={problem || error} reload={reload} />
  </section>;
}

// A customer's phone with a call button and, for a mobile, a WhatsApp button
// that opens a ready message. The user sends it; nothing is sent from here.
import { formatShortDate } from "../../utils/dates";
import { isIsraeliPhone, localPhone, showPhone } from "../../utils/phone";
import { readSessionRole } from "../../utils/useSessionRole";
import Icon from "../UI/Icon";
import s from "./Bookings.module.css";

export function whatsappLink(phone, { customer = {}, event = {} }, hallName = "") {
  const digits = localPhone(phone);
  if (!/^05\d{8}$/.test(digits)) return "";
  const about = ["לגבי האירוע", event.typeName && `(${event.typeName})`, event.date && `בתאריך ${formatShortDate(event.date)}`].filter(Boolean).join(" ");
  const text = `שלום ${customer.fullName || ""}`.trim() + `,\n${hallName ? `כאן ${hallName}, ` : ""}${about}: `;
  return `https://wa.me/972${digits.slice(1)}?text=${encodeURIComponent(text)}`;
}

export default function ContactPhone({ phone, booking }) {
  if (!phone) return "—";
  const digits = localPhone(phone);
  const whatsapp = whatsappLink(phone, booking, readSessionRole().hallName);
  return <span className={s.contact}>
    <bdi>{showPhone(phone)}</bdi>
    {isIsraeliPhone(digits) && <a className={s.contactLink} href={`tel:+972${digits.slice(1)}`} aria-label={`חיוג אל ${showPhone(phone)}`}><Icon name="phone" size={17} />חיוג</a>}
    {whatsapp && <a className={s.contactLink} href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`הודעת WhatsApp אל ${showPhone(phone)}`}><Icon name="whatsapp" size={17} />WhatsApp</a>}
  </span>;
}

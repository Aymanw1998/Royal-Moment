// The e-mail that carries the event's document to the customer.
const { esc, day } = require("./bookingDocument");
const { showPhone } = require("../utils/phone");

function documentEmail(booking, { hall = null, pdf }) {
  const { customer: c = {}, event: e = {}, bookingNumber } = booking;
  const place = hall?.name || "ROYAL MOMENT";
  const lines = [
    `שלום ${c.fullName || ""},`.replace(" ,", ","),
    `מצורף מסמך ההזמנה לאירוע ${bookingNumber}${e.typeName ? ` (${e.typeName})` : ""}${e.date ? ` בתאריך ${day(e.date)}` : ""}.`,
    ...(booking.signature ? [] : ["אפשר לחתום בתוך הקובץ, או להדפיס ולחתום בעט, ולהחזיר אלינו."]),
    ...(hall?.phone ? [`לשאלות: ${showPhone(hall.phone)}`] : []),
    place,
  ];
  return {
    subject: `הזמנת אירוע ${bookingNumber} – ${place}`,
    text: lines.join("\n\n"),
    html: `<div dir="rtl" lang="he" style="font-family:Arial,sans-serif;line-height:1.6;color:#302820">${lines.map((l) => `<p>${esc(l)}</p>`).join("")}</div>`,
    attachments: [{ filename: `event-${bookingNumber}.pdf`, content: Buffer.from(pdf), contentType: "application/pdf" }],
  };
}

module.exports = { documentEmail };

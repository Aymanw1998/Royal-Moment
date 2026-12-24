const nodemailer = require('nodemailer');

const { createMailDelivery } = require('../services/mailDelivery');

const deliveryStats = { accepted: 0, failed: 0, lastElapsedMs: null };
const delivery = createMailDelivery({
  createTransport: (options) => nodemailer.createTransport(options),
  config: () => ({ host: process.env.SMTP_SERVER, port: Number(process.env.SMTP_PORT), secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } }),
  onMetric: ({ status, elapsedMs }) => { deliveryStats[status] += 1; deliveryStats.lastElapsedMs = elapsedMs; },
});

const smtpConfigured = () => Boolean(process.env.SMTP_SERVER && process.env.SMTP_PORT && process.env.SMTP_FROM);

// Any message of the system. Without SMTP settings it throws: the caller
// decides whether that matters (a reset code does; a notification is skipped).
const sendEmail = async (to, { subject, html, text, attachments }) => {
  if (!smtpConfigured()) throw new Error("SMTP is not configured");
  await delivery.sendMail({ from: process.env.SMTP_FROM, to, subject, html, text, ...(attachments && { attachments }) });
};

// The password reset code (Entities/Auth/auth.controller.js). Valid for minutes.
const sendResetPasswordEmail = async (to, code, minutes = 15) => {
  const html = `<div dir="rtl" lang="he" style="font-family:Arial,sans-serif;line-height:1.6">
                  <h2>איפוס סיסמה – ROYAL MOMENT</h2>
                  <p>קוד האימות שלך:</p>
                  <div style="font-size:28px;font-weight:700;letter-spacing:4px" dir="ltr">${code}</div>
                  <p>הקוד תקף ${minutes} דקות ולשימוש אחד. אם לא ביקשת לאפס את הסיסמה, אפשר להתעלם מההודעה.</p>
                </div>`;
  await sendEmail(to, { subject: "קוד לאיפוס סיסמה – ROYAL MOMENT", html, text: `קוד האימות שלך: ${code}. הקוד תקף ${minutes} דקות.` });
};

module.exports = {
  getDeliveryStats: () => ({ ...deliveryStats }),
  smtpConfigured,
  sendEmail,
  sendResetPasswordEmail,
};

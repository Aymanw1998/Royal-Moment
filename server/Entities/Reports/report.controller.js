// The report of the hall in effect, on screen or as an Excel file.
const { route, invalid } = require("../../middleware/refusal");
const { isDate } = require("../../services/bookings");
const { buildReport, reportSheets } = require("../../services/report");
const { xlsx } = require("../../services/xlsx");

async function reportOf(req) {
  const { from, to } = req.query;
  if (!isDate(from)) invalid("from", "יש לבחור תאריך התחלה תקין");
  if (!isDate(to)) invalid("to", "יש לבחור תאריך סיום תקין");
  if (from > to) invalid("to", "תאריך הסיום צריך להיות אחרי תאריך ההתחלה");
  const { BookingModelDef } = require("../Bookings/booking.model");
  const { PaymentModelDef } = require("../Payments/payment.model");
  const [bookings, payments] = await Promise.all([BookingModelDef.forHall(req.hallId).list(), PaymentModelDef.forHall(req.hallId).listActive()]);
  return buildReport({ bookings, payments, from, to });
}

const get = route(async (req, res) => res.json({ ok: true, report: await reportOf(req) }));
const excel = route(async (req, res) => {
  const report = await reportOf(req);
  res.set({
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="report-${report.from}-${report.to}.xlsx"`,
    "Cache-Control": "no-store",
  });
  res.send(xlsx(reportSheets(report)));
});

module.exports = { get, excel };

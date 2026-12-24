// The bookings' business logic: the list and its tabs, the bell, one booking,
// create (with the overlap check), edit and status, cancel, the document (PDF),
// the signature, delete into the recycle bin and back; and the safe writes the
// payments share (a lease per booking, the version check, the totals).
const { randomInt } = require("node:crypto");
const { checkVersion, editorStamp, lockedAnswer, nextStamp, staleAnswer } = require("../../middleware/lockGuard");
const { logWithSource } = require("../../middleware/logger");
const { normalizeBooking, canTransition, lockedView, daysOf, neighbourDays, overlaps, hasEnded,
  withTotals, withPayments, TAKES_TIME, isDate, signedView, toClient } = require("../../services/bookings");
const { phoneMatches } = require("../../utils/phone");
const { israelNow } = require("../../utils/israelTime");
const { shownName, SYSTEM_ACTOR_NAME } = require("../../utils/actor");
const { addSignatureFields } = require("../../services/signatureFields");
const { documentHtml, logoDataUrl } = require("../../services/bookingDocument");
const { productionHtml } = require("../../services/productionSheet");
const { documentEmail } = require("../../services/documentEmail");
const { changesOf, historyView } = require("../../services/bookingHistory");
const { renderReportPdf } = require("../../services/renderReportPdf");
const { paymentList } = require("../Payments/payment.controller");
const { Refusal, refuse, invalid, route } = require("../../middleware/refusal");
const { pricedLines } = require("../../middleware/moneySite");

// ---- the safe writes --------------------------------------------------------
function bookingWrites({ model, payments, slots, holderOf, history = null, notify = () => {}, now = () => new Date() }) {
  const view = (doc) => toClient(doc, now());
  function tell(id, kind = "booking") {
    try { notify(kind, String(id)); } catch { /* best effort */ }
  }
  // One line in the booking's history, after the change itself; a line that
  // cannot be written is logged and never fails what was already saved.
  async function record(actor, id, action, changes = []) {
    try {
      await history?.add({ bookingId: String(id), at: now(), action, by: shownName(actor), byId: String(actor?.id || ""), ...(changes.length && { changes }) });
    } catch (err) { logWithSource("Bookings.history", err); }
  }
  async function load(id) {
    const doc = await model.findById(id);
    if (!doc || doc.deletedAt) refuse(404, "NOT_FOUND", "האירוע לא נמצא");
    return doc;
  }
  async function underLock(keys, fn) {
    if (!keys.length) return fn();
    const release = await slots.hold(keys);
    try { return await fn(); } finally { await release(); }
  }
  const write = (fn) => route((req, res) => {
    const id = req.params.id.toLowerCase();
    if (!/^[a-f0-9]{24}$/.test(id)) refuse(404, "NOT_FOUND", "האירוע לא נמצא");
    return underLock(["booking:" + id], async () => {
      const current = await load(id);
      const holder = await holderOf("booking:" + id, req.get("X-Client-Id") || null);
      if (holder) throw new Refusal(423, lockedAnswer(holder));
      const stale = checkVersion(current, req, view);
      if (stale) throw new Refusal(409, stale);
      return fn(req, res, current, await payments.listFor(id));
    });
  });
  // action: what is being done, for the history; changes: its lines, when they
  // are not the difference between the two versions (a payment).
  async function save(req, current, patch, rows, action = "updated", changes = null) {
    const doc = withTotals({ ...current, ...patch, ...editorStamp(req), updatedAt: nextStamp(current, now().getTime()) }, rows);
    const saved = await model.replace(current._id, current, doc);
    if (!saved) throw new Refusal(409, staleAnswer(await model.findById(current._id), view));
    tell(current._id);
    const lines = changes || changesOf(current, saved);
    if (lines.length || action !== "updated") await record(req.actor, current._id, action, lines);
    return view(saved);
  }
  return { write, load, view, save, tell, record, underLock, now };
}

// ---- the list, the bell ----------------------------------------------------
function pageOf(rows, query, now, view) {
  const { tab = "upcoming", from, to, status, paymentStatus, q, sort = tab === "history" ? "-date" : "date" } = query;
  for (const [key, date] of [["from", from], ["to", to]]) {
    if (date && !isDate(date)) invalid(key, "תאריך לא תקין");
  }
  if (from && to && from > to) invalid("to", "טווח התאריכים אינו תקין");
  const page = Number(query.page || 1);
  const pageSize = Number(query.pageSize || 25);
  if (![page, pageSize].every((n) => Number.isSafeInteger(n) && n > 0) || pageSize > 100) invalid("page", "מספר עמוד או גודל עמוד לא תקין");
  if (!["upcoming", "history"].includes(tab) || !["date", "-date", "number", "-number"].includes(sort)) invalid("sort", "בחירה לא תקינה");
  const term = String(q || "").trim().toLowerCase();
  const items = rows.filter((b) => {
    const history = !TAKES_TIME.includes(b.status) || hasEnded(b.event, now);
    if (history !== (tab === "history") || (status && b.status !== status) || (paymentStatus && b.paymentStatus !== paymentStatus)) return false;
    if ((from && b.event.date < from) || (to && b.event.date > to)) return false;
    const { fullName, phone, phone2 } = b.customer;
    return !term || [fullName, b.bookingNumber, b.event.typeName].some((s) => String(s || "").toLowerCase().includes(term))
      || [phone, phone2].some((s) => phoneMatches(s, term));
  });
  const key = (b) => sort.endsWith("number") ? String(b.bookingNumber) : b.event.date + b.event.startTime;
  items.sort((a, b) => (key(a).localeCompare(key(b)) || a.bookingNumber - b.bookingNumber) * (sort.startsWith("-") ? -1 : 1));
  return { ok: true, page, pageSize, total: items.length, items: items.slice((page - 1) * pageSize, page * pageSize).map(view), counts: countsOf(rows, now) };
}

// The events page's summary, for the whole system (no tab or filter): future
// events (approved and drafts) and events not paid in full (any that are not
// drafts or cancelled, with money still owed).
function countsOf(rows, now) {
  const future = rows.filter((b) => TAKES_TIME.includes(b.status) && !hasEnded(b.event, now));
  const approved = future.filter((b) => b.status !== "draft").length;
  const notPaid = rows.filter((b) => !["draft", "cancelled"].includes(b.status) && ["unpaid", "partial"].includes(b.paymentStatus) && b.summary?.total > 0).length;
  return { upcoming: future.length, approved, drafts: future.length - approved, notPaid };
}

// A real PNG: its signature, its header chunk first and its end chunk last.
function isPng(dataUrl) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/.exec(dataUrl);
  if (!m) return false;
  const bytes = Buffer.from(m[1], "base64");
  return bytes.length >= 57 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    && bytes.subarray(12, 16).toString("latin1") === "IHDR" && bytes.subarray(bytes.length - 8, bytes.length - 4).toString("latin1") === "IEND";
}

const UNPAID_STATUSES = ["pending", "approved", "completed"];
const brief = (b) => ({ id: String(b._id), bookingNumber: b.bookingNumber, customerName: b.customer?.fullName || "",
  date: b.event.date, startTime: b.event.startTime, endTime: b.event.endTime, typeName: b.event.typeName || "", status: b.status });

// -> { upcoming: the next 3 events (any status but cancelled), unpaid: ended
// events with a balance left, the latest first }
function alertsOf(rows, all, now) {
  const byBooking = new Map();
  for (const p of all) byBooking.set(String(p.bookingId), [...(byBooking.get(String(p.bookingId)) || []), p]);
  const dated = rows.filter((b) => b.event?.date && b.status !== "cancelled" && !b.deletedAt);
  const key = (b) => b.event.date + (b.event.startTime || "");
  const upcoming = dated.filter((b) => !hasEnded(b.event, now)).sort((a, b) => key(a).localeCompare(key(b))).slice(0, 3).map(brief);
  const unpaid = dated.filter((b) => UNPAID_STATUSES.includes(b.status) && hasEnded(b.event, now))
    .map((b) => withPayments(b, byBooking.get(String(b._id)) || []))
    .filter((b) => b.summary.balance > 0)
    .sort((a, b) => key(b).localeCompare(key(a)))
    .map((b) => ({ ...brief(b), balance: b.summary.balance }));
  return { upcoming, unpaid };
}

// ---- the controller --------------------------------------------------------
function createBookingController(deps) {
  const { model, settings, payments, bin, random = () => randomInt(100000, 1000000),
    renderPdf = renderReportPdf, logo = logoDataUrl, hall = async () => null, addFields = addSignatureFields } = deps;
  // Phone notifications of this hall (services/hallAlerts): sent after the
  // save, never waited for, and never failing it.
  const alertOf = (name) => (...args) => { try { Promise.resolve(deps.alert?.[name]?.(...args)).catch(() => {}); } catch { /* best effort */ } };
  const alert = { bookingCreated: alertOf("bookingCreated"), paymentAdded: alertOf("paymentAdded") };
  const operations = bookingWrites(deps);
  const { load, write, save, view, underLock, tell, record, now } = operations;

  async function checkOverlap(doc) {
    const candidates = await model.takingTime(neighbourDays(doc.event), doc._id);
    const hit = candidates.find((other) => overlaps(doc.event, other.event));
    if (!hit) return;
    const { date, startTime, endTime } = hit.event;
    refuse(409, "OVERLAP", "מועד האירוע חופף לאירוע קיים", {
      conflict: { id: String(hit._id), bookingNumber: hit.bookingNumber, customerName: hit.customer.fullName, date, startTime, endTime },
    });
  }

  function reserve(doc, fn) {
    if (!TAKES_TIME.includes(doc.status) || !doc.event.date) return fn();
    return underLock(daysOf(doc.event), async () => {
      await checkOverlap(doc);
      return fn();
    });
  }

  async function insert(req, res, data) {
    const createdAt = now();
    const value = withTotals({ ...data, createdAt, createdBy: req.actor.id, updatedAt: createdAt, ...editorStamp(req) }, []);
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const saved = await model.create({ ...value, bookingNumber: random() });
        tell(saved._id);
        await record(req.actor, saved._id, "created");
        if (saved.status === "approved") alert.bookingCreated(saved, req.actor.id);
        return res.status(201).json({ ok: true, booking: view(saved) });
      } catch (err) {
        if (err.code !== 11000) throw err;
        if (data.requestId) {
          const same = await model.findByRequestId(data.requestId);
          if (same) return res.json({ ok: true, booking: view(same) });
        }
      }
    }
    refuse(409, "NUMBER_TAKEN", "לא ניתן להקצות מספר אירוע, נסו שוב");
  }

  // A booking sent from the address without money: its lines get their prices
  // from the stored booking, else from the catalog.
  async function withPrices(req, stored = {}) {
    const body = req.body || {};
    if (!req.hideMoney) return body;
    const [food, tables] = await Promise.all([deps.catalog.foodItems(), deps.catalog.tables()]);
    const priced = { ...body };
    for (const [kind, items] of [["foodItems", food], ["tables", tables], ["extras", []]]) {
      if (body[kind] !== undefined) priced[kind] = pricedLines(body[kind], stored[kind], items);
    }
    return priced;
  }

  // An HTML page as a PDF; what went wrong is said in words.
  async function printed(html) {
    try { return await renderPdf({ html }); } catch (err) {
      if (err.code === "PDF_UNAVAILABLE") refuse(503, "PDF_UNAVAILABLE", "לא ניתן להפיק PDF בשרת כרגע. פנו למי שמתחזק את המערכת");
      return refuse(500, "PDF_FAILED", "הפקת המסמך נכשלה, נסו שוב");
    }
  }
  const sendPdf = (res, pdf, name) => res.set({ "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "no-store" });
  // The customer's document. Not signed in the system yet: it can be signed in
  // the PDF itself. If the fields cannot be added, it still comes, to sign by pen.
  async function documentPdf(booking) {
    const pdf = await printed(documentHtml(booking, await payments.listFor(String(booking._id)), { logo: await logo(), hall: await hall(), now: now() }));
    if (booking.signature) return { pdf, fieldsMissing: false };
    try { return { pdf: await addFields(pdf), fieldsMissing: false }; } catch (err) {
      logWithSource("Bookings.document fields", err);
      return { pdf, fieldsMissing: true };
    }
  }

  const badStatus = () => refuse(409, "BAD_STATUS", "אי אפשר לשנות את סטטוס האירוע לפעולה זו");
  const edit = (statusOnly) => write(async (req, res, current, rows) => {
    const body = statusOnly ? req.body || {} : await withPrices(req, current);
    const status = statusOnly ? body.status : body.status ?? current.status;
    const changing = status !== current.status;
    if ((changing && (!canTransition(current.status, status) || status === "cancelled")) || (statusOnly && !changing)) badStatus();
    if (changing && current.status === "cancelled" && !statusOnly) badStatus();
    if (statusOnly && current.status === "cancelled" && status === "draft" && !current.event.date) {
      const restored = { status, cancellation: null, cancelReason: null, cancelledAt: null };
      return res.json({ ok: true, booking: await save(req, current, restored, rows, "status") });
    }
    const config = { ...await settings.get() };
    const input = statusOnly ? current : { ...current, ...body, pricing: { ...current.pricing, ...body.pricing }, terms: { ...current.terms, ...body.terms } };
    // Keep the original type name even if it has been renamed or removed in settings.
    if (current.event.typeId && input.event?.typeId === current.event.typeId) {
      config.eventTypes = [{ id: current.event.typeId, name: current.event.typeName }, ...config.eventTypes];
    }
    const checked = normalizeBooking(input, { draft: status === "draft" || status === "cancelled", settings: config, now: now(), previous: current.event });
    if (!checked.ok) invalid(checked.field, checked.message);
    const patch = { ...checked.value, status };
    if (current.customer?.notes) patch.customer.notes = current.customer.notes; // from before: an edit does not erase it
    if (!TAKES_TIME.includes(current.status) && lockedView(current) !== lockedView(patch)) {
      refuse(409, "LOCKED_FIELDS", "לא ניתן לשנות מחירים, פריטים או מועד באירוע שהושלם או בוטל");
    }
    if (changing && current.status === "cancelled") Object.assign(patch, { cancellation: null, cancelReason: null, cancelledAt: null });
    if (current.signature && signedView(current) !== signedView({ ...current, ...patch })) patch.signature = null;
    await reserve({ ...patch, _id: current._id }, async () => {
      const booking = await save(req, current, patch, rows, changing ? "status" : "updated");
      if (current.status === "draft" && status === "approved") alert.bookingCreated({ ...current, ...patch }, req.actor.id);
      res.json({ ok: true, booking });
    });
  });

  return {
    list: route(async (req, res) => {
      const [rows, all] = await Promise.all([model.list(), payments.listActive()]);
      const byBooking = new Map();
      for (const p of all) byBooking.set(String(p.bookingId), [...(byBooking.get(String(p.bookingId)) || []), p]);
      res.json(pageOf(rows.map((b) => withPayments(b, byBooking.get(String(b._id)) || [])), req.query, now(), view));
    }),
    // The bell: the next 3 events, and past events not paid in full.
    alerts: route(async (req, res) => {
      const [rows, all] = await Promise.all([model.list(), payments.listActive()]);
      res.json({ ok: true, ...alertsOf(rows, all, now()) });
    }),
    // The screens address a booking by its number; everything else by its id.
    get: route(async (req, res) => {
      const byNumber = /^\d{1,9}$/.test(req.params.id) && await model.findByNumber(req.params.id);
      const doc = byNumber || await load(req.params.id);
      const rows = await payments.listFor(doc._id);
      res.json({ ok: true, booking: view(withPayments(doc, rows)), payments: paymentList(rows) });
    }),
    create: route(async (req, res) => {
      const { requestId, draft = false } = req.body || {};
      if (typeof requestId !== "string" || !requestId.trim() || requestId.length > 100) invalid("requestId", "חסר מזהה בקשה");
      if (typeof draft !== "boolean") invalid("draft", "בחירה לא תקינה");
      await underLock(["request:" + requestId], async () => {
        const same = await model.findByRequestId(requestId);
        if (same) return res.json({ ok: true, booking: view(same) });
        const config = await settings.get();
        const checked = normalizeBooking(await withPrices(req), { draft, settings: config, now: now() });
        if (!checked.ok) invalid(checked.field, checked.message);
        const doc = { ...checked.value, requestId, status: draft ? "draft" : "approved" };
        return reserve(doc, () => insert(req, res, doc));
      });
    }),
    cancel: write(async (req, res, current, rows) => {
      if (!canTransition(current.status, "cancelled")) badStatus();
      const { reason = "", retainedAmount = Math.max(0, withTotals(current, rows).summary.paidNet) } = req.body || {};
      if (typeof reason !== "string" || reason.length > 4000) invalid("reason", "סיבת הביטול לא תקינה");
      if (!Number.isSafeInteger(retainedAmount) || retainedAmount < 0) invalid("retainedAmount", "הסכום שנשאר לעסק אינו תקין");
      const patch = { status: "cancelled", cancelReason: reason, cancelledAt: now(), cancellation: { retainedAmount } };
      res.json({ ok: true, booking: await save(req, current, patch, rows, "cancelled") });
    }),
    // The document for the customer to sign, as a PDF.
    document: route(async (req, res) => {
      const booking = await load(req.params.id);
      const { pdf, fieldsMissing } = await documentPdf(booking);
      sendPdf(res, pdf, `event-${booking.bookingNumber}.pdf`);
      if (fieldsMissing) res.set("X-Sign-Fields", "missing"); // the screen says so
      res.send(pdf);
    }),
    // The same document, sent to the customer by e-mail.
    emailDocument: route(async (req, res) => {
      const to = String(req.body?.to ?? "").trim();
      if (to.length > 200 || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(to)) invalid("to", "יש להזין כתובת אימייל תקינה");
      const booking = await load(req.params.id);
      if (booking.status === "cancelled") refuse(409, "CANCELLED", "האירוע בוטל, ולכן המסמך לא נשלח");
      if (!deps.mail.configured()) refuse(503, "MAIL_UNAVAILABLE", "שליחת מיילים לא הוגדרה בשרת. פנו למי שמתחזק את המערכת");
      const { pdf } = await documentPdf(booking);
      try {
        await deps.mail.send({ address: to }, documentEmail(booking, { hall: await hall(), pdf }));
      } catch (err) {
        logWithSource("Bookings.emailDocument", err);
        refuse(502, "MAIL_FAILED", "המייל לא נשלח. בדקו את הכתובת ונסו שוב");
      }
      await record(req.actor, booking._id, "emailed", [{ label: "נשלח אל", from: "", to }]);
      res.json({ ok: true });
    }),
    // What the kitchen and the staff need, without money.
    production: route(async (req, res) => {
      const booking = await load(req.params.id);
      const pdf = await printed(productionHtml(booking, { logo: await logo(), hall: await hall(), now: now() }));
      sendPdf(res, pdf, `production-${booking.bookingNumber}.pdf`).send(pdf);
    }),
    history: route(async (req, res) => {
      const booking = await load(req.params.id);
      res.json({ ok: true, history: historyView(await deps.history.listFor(booking._id), { hideMoney: req.hideMoney }) });
    }),
    // The customer signed: by hand on the printed document ("manual"), or on
    // screen ("screen", a PNG kept with the event), on a date (today or before).
    sign: write(async (req, res, current, rows) => {
      if (current.status === "cancelled") refuse(409, "CANCELLED", "האירוע בוטל, ולכן אין צורך בחתימה");
      const { method, image, date, accepted, signerName } = req.body || {};
      if (!["manual", "screen"].includes(method)) invalid("method", "יש לבחור חתימה ידנית או ממוחשבת");
      if (method === "screen" && (typeof image !== "string" || image.length > 90000 || !isPng(image))) {
        invalid("image", "יש לחתום במסגרת לפני האישור");
      }
      // On screen, as in Tamheed: the customer confirms the details and gives their name.
      const name = typeof signerName === "string" ? signerName.trim() : "";
      if (method === "screen" && accepted !== true) invalid("accepted", "יש לאשר את פרטי ההזמנה לפני החתימה");
      if (method === "screen" && (!name || name.length > 100)) invalid("signerName", "יש להזין את שם החותם (עד 100 תווים)");
      if (!isDate(date)) invalid("date", "יש להזין תאריך חתימה תקין");
      if (date > israelNow(now()).date) invalid("date", "תאריך החתימה לא יכול להיות אחרי היום");
      const signature = { method, ...(method === "screen" ? { image, signerName: name } : {}), date, signedAt: now().toISOString(), signedBy: req.actor.id };
      res.json({ ok: true, booking: await save(req, current, { signature }, rows, "signed", [{ label: "תאריך החתימה", from: "", to: date.split("-").reverse().join(".") + (method === "manual" ? " (ידנית)" : ` (במסך, ${name})`) }]) });
    }),
    remove: write(async (req, res, current, rows) => {
      if (rows.length) refuse(409, "HAS_PAYMENTS", "לאירוע יש תשלומים. אפשר לבטל אותו, אך אי אפשר למחוק אותו");
      const label = current.bookingNumber + " · " + current.customer.fullName;
      const binId = await bin.put("booking", { refId: current._id, label, data: current, actor: req.actor });
      let removed = false;
      try { removed = await model.remove(current._id, current); } finally { if (!removed) await bin.drop(binId); }
      if (!removed) refuse(409, "STALE", "האירוע השתנה, יש לרענן את הדף");
      tell(current._id);
      await record(req.actor, current._id, "deleted");
      res.json({ ok: true });
    }),
    update: edit(false),
    setStatus: edit(true),
    trashHooks: {
      async restore(entry, req) {
        try {
          await reserve(entry.data, () => model.restore(entry.data));
          tell(entry.refId);
          await record(req?.actor, entry.refId, "restored");
          return { ok: true };
        } catch (err) {
          if (err instanceof Refusal) return { status: err.status, ...err.body };
          if (err.code === 11000) return { ok: false, status: 409, code: "DUPLICATE", message: "מספר האירוע כבר קיים" };
          throw err;
        }
      },
      // Deleted for good: its history goes with it.
      async purge(entry) { await deps.history?.removeFor(entry.refId); return { failed: 0 }; },
    },

    // For the payments (payment.controller): the same writes and alerts.
    operations: { ...operations, alert },
  };
}

// The PDF's logo: the hall's own, else the system's (as in the menu, the top
// bar and the tab's icon).
function hallLogoFor({ halls, logos, systemLogo = logoDataUrl }) {
  return async (hallId) => {
    const hall = await halls.findById(hallId);
    if (hall?.logoExt) return logos.dataUrl(hallId, hall.logoExt);
    return systemLogo();
  };
}

// ---- the handlers ------------------------------------------------------------
// Each request works in its own hall (req.hallId): its bookings and payments,
// its settings and logo, its date leases, locks, recycle bin, live channel and
// phone notifications. A hall's controller is made from them once, the first
// time the hall is used; everything outside the server (the clock, the PDF,
// the notifications) is read when a request comes.
const MAX_HALLS = 500;
const ofHall = new Map();
const slots = require("../../services/dateSlots").createSlots();
// Booking numbers: six digits at random (a test may make them predictable).
const bookingNumbers = { next: () => randomInt(100000, 1000000) };

function depsOf(hallId) {
  const { BookingModelDef } = require("./booking.model");
  const { PaymentModelDef } = require("../Payments/payment.model");
  const { SettingsModelDef } = require("../Settings/settings.model");
  const { HallModelDef } = require("../Halls/hall.model");
  const { normalizeSettings } = require("../../services/businessSettings");
  const alerts = () => require("../../services/hallAlerts").hallAlerts();
  const logoOf = hallLogoFor({ halls: HallModelDef, logos: require("../../services/hallLogo").hallLogo });
  return {
    model: BookingModelDef.forHall(hallId),
    payments: PaymentModelDef.forHall(hallId),
    // The leases of one hall: its keys carry the hall's id.
    slots: { hold: (keys) => slots.hold(keys.map((key) => `${hallId}:${key}`)) },
    holderOf: (key, clientId) => require("../../middleware/lockGuard").holderOf(`${hallId}:${key}`, clientId),
    notify: (entity, id) => require("../../services/liveHub").notifyChange(entity, id, hallId),
    bin: require("../../services/recycleBin").recycleBin.forHall(hallId),
    settings: { get: async () => normalizeSettings(await SettingsModelDef.forHall(hallId).get()).value },
    catalog: {
      foodItems: () => require("../Catalog/catalog.model").FoodItemModel.forHall(hallId).list(),
      tables: () => require("../Catalog/catalog.model").TableModel.forHall(hallId).list(),
    },
    history: require("./history.model").HistoryModelDef.forHall(hallId),
    mail: {
      configured: () => require("../../utils/sendEmail").smtpConfigured(),
      send: (...args) => require("../../utils/sendEmail").sendEmail(...args),
    },
    logo: () => logoOf(hallId),
    hall: () => HallModelDef.findById(hallId),
    alert: {
      bookingCreated: (b, actorId) => alerts().bookingCreated(hallId, b, actorId),
      paymentAdded: (b, p, actorId) => alerts().paymentAdded(hallId, b, p, actorId),
    },
    now: () => require("../../utils/clock").now(),
    random: () => bookingNumbers.next(),
    renderPdf: (...args) => require("../../services/renderReportPdf").renderReportPdf(...args),
    addFields: (...args) => require("../../services/signatureFields").addSignatureFields(...args),
  };
}

// The controller of one hall (made once, kept for the next requests).
function inHall(hallId) {
  const key = String(hallId);
  let controller = ofHall.get(key);
  if (!controller) {
    controller = createBookingController(depsOf(key));
    ofHall.set(key, controller);
    if (ofHall.size > MAX_HALLS) ofHall.delete(ofHall.keys().next().value);
  }
  return controller;
}
const inRequestHall = (name) => (req, res, next) => inHall(req.hallId)[name](req, res, next);

// The recycle bin restores a booking in the hall it belongs to.
require("../../services/recycleBin").registerTrashKind("booking", {
  restore: (entry, req) => inHall(entry.hallId).trashHooks.restore(entry, req),
  purge: (entry) => inHall(entry.hallId).trashHooks.purge(entry),
});

// At startup: the indexes, and every 15 minutes the events that ended become
// completed (pending ones approved at once).
async function prepareBookings() {
  const { BookingModelDef } = require("./booking.model");
  const { PaymentModelDef } = require("../Payments/payment.model");
  const { HistoryModelDef } = require("./history.model");
  const { ensureSlotIndexes } = require("../../services/dateSlots");
  const { holderOf } = require("../../middleware/lockGuard");
  const { notifyChange } = require("../../services/liveHub");
  const { completeFinished } = require("../../services/bookings");
  await Promise.all([ensureSlotIndexes(), BookingModelDef.ensureIndexes(), PaymentModelDef.ensureIndexes(), HistoryModelDef.ensureIndexes()]);
  const complete = () => completeFinished({
    model: BookingModelDef, holderOf, notify: notifyChange,
    record: (before, after) => HistoryModelDef.forHall(before.hallId).add({ bookingId: before._id, at: new Date(), action: "status", by: SYSTEM_ACTOR_NAME, changes: changesOf(before, after) }),
  })
    .catch((err) => logWithSource("Bookings.complete", err));
  complete(); // at start too: old pending events become approved at once
  require("node-cron").schedule("*/15 * * * *", complete, { noOverlap: true });
}

module.exports = {
  list: inRequestHall("list"), alerts: inRequestHall("alerts"), get: inRequestHall("get"), create: inRequestHall("create"),
  update: inRequestHall("update"), setStatus: inRequestHall("setStatus"), cancel: inRequestHall("cancel"),
  document: inRequestHall("document"), emailDocument: inRequestHall("emailDocument"),
  production: inRequestHall("production"), history: inRequestHall("history"), sign: inRequestHall("sign"), remove: inRequestHall("remove"),
  inHall, bookingNumbers, bookingWrites, hallLogoFor, prepareBookings,
};

# ROYAL MOMENT – Stage 4: Bookings and Payments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bookings end to end: one shared money formula, the bookings API (create, edit, status, cancel, duplicate, delete, overlap blocking, random numbers, auto-complete) with payments, and the screens (list with tabs/search/filters, the A–H form with a live summary, the booking page with payments).

**Architecture:** `shared/bookingMath.js` (CommonJS, no imports) is the only formula; `tools/sync-shared.js` copies it to `apps/system/src/shared/` and a server test fails when the copies differ. Server: `services/bookings.js` (normalize, status rules, overlap), `Entities/Bookings/*` (model, route, payments route), a date-slot lock collection for overlap, a 15-minute job. Client: `Components/Bookings/*`.

**Tech Stack:** Express + api.js + MongoDB, node-cron, node --test; React 18, react-router 6, Jest.

**Spec:** docs/superpowers/specs/2026-12-21-royal-moment-design.md §5, §7 stage 4 (binding: fields, formula, overlap, statuses, cancel, delete, duplicate, payments, screens), source spec docs/superpowers/specs/royal-moment-source/spec.md §10–15, §18–19. UI: docs/superpowers/specs/2026-12-21-royal-moment-ui-design.md.

## Global Constraints

- Money: integer agorot everywhere; rounding half-up (`Math.floor(x + 0.5)` on non-negative values).
- Formula exactly as spec §7 stage 4 (`lineTotal`, totals, discount none/amount/percent/agreed, VAT included / not included, payments, `balance`, `paymentStatus`; cancelled: `total = cancellation.retainedAmount`).
- `bookingNumber`: random 100000–999999, unique index, up to 5 draws.
- Overlap: end ≤ start → next day; overlap iff `startA < endB && startB < endA`; checked on create, edit and any change into draft/pending/approved, against bookings in draft/pending/approved, under a date-slot lock; 409 `OVERLAP` with `{ conflict: { id, bookingNumber, customerName, date, startTime, endTime } }`.
- Statuses: draft ↔ pending ↔ approved; those → cancelled; cancelled → draft/pending/approved (overlap re-checked, total back to the formula); approved → completed only by the job; completed/cancelled lock items, prices, discount, VAT, date and times (payments, refunds and notes still allowed).
- Delete: refused (409 `HAS_PAYMENTS`) when the booking has payments; otherwise to the recycle bin; restore re-checks overlap.
- Payments: `paymentNumber` running per booking; `paymentDate` YYYY-MM-DD; `type` deposit/partial/final/refund; `method` cash/credit/transfer/check/other; amount > 0; on a cancelled booking only refunds; none on a deleted one; every change recomputes `summary` and `paymentStatus` in the same request.
- Free text stored as typed (no HTML escaping), length-limited; `/api/bookings` added to cleanBody's raw-text routes.
- Duplicate creation: `requestId` (client UUID) unique per create; a repeat returns the first booking (200).
- Drafts need only name, phone, date, start, end; "save booking" needs every required field (guests > 0, event type).
- Terms (`dealTerms`, `paymentTerms`, `cancellationTerms`, `customerNotes` from settings `fixedNotes`) and VAT (`vatIncluded`, `vatRate`) come from the business settings on create.
- Dashboard (stage 2) reads `event.date/startTime/endTime`, `status`, `summary.balance`, `customer.fullName`, `event.typeName`, `event.guests`; payments `bookingId`, `paymentDate`, `amount`, `type`.

## Review Focus

1. 18:00–02:00 on the 24th vs 01:00–03:00 on the 25th — overlap; 18:00–23:00 then 23:00–02:00 — no overlap; two saves for the same evening at once — exactly one wins.
2. Agreed price above the subtotal → refused on the field; percent 33.33 with VAT not included → whole agorot, half-up, the same on client preview and server.
3. Editing a booking (items changed) keeps its payments; the balance and payment status update; a refund beyond what was paid → "נדרש החזר".
4. A completed or cancelled booking: editing items, date or prices is refused with a Hebrew message; notes and payments still save.
5. A double click on "save booking" creates one booking.

---

### Task 1: Shared booking math

**Files:** Create `shared/bookingMath.js`, `tools/sync-shared.js`, `apps/system/src/shared/bookingMath.js` (generated copy), `server/test/booking-math.test.js`.

**Produces:** `computeBooking({ foodItems, tables, extras, pricing, payments, status, cancellation }) -> { lines: { foodItems, tables, extras }, summary: { foodTotal, tablesTotal, extrasTotal, subtotal, discount, afterDiscount, beforeVat, vat, total, deposits, otherPayments, refunds, paidNet, balance }, paymentStatus }` | throws `{ field, message }` for an agreed price above the subtotal or percent outside 0..100; `PAYMENT_STATUSES = ["unpaid","partial","paid","refund_due"]`; `roundHalfUp(x)`.

- [ ] Tests (RED): the source spec's example lines (5×8000 + 100×6500 + 4×12000 = 738000); each discount type; VAT included 18% on 118000 → vat 18000; not included; percent rounding half-up; refunds; each paymentStatus; cancelled total = retainedAmount; the two copies are identical.
- [ ] Implement; run `node tools/sync-shared.js`; server suite; commit.

### Task 2: Bookings API

**Files:** Create `server/services/bookings.js`, `server/services/dateSlots.js`, `server/Entities/Bookings/Bookings.route.js`; extend `Booking.model.js`; modify `server.js` (mount, indexes, job, raw text); tests `server/test/bookings.test.js`, `server/test/date-slots.test.js`.

**Produces (HTTP):** `GET /api/bookings?tab=upcoming|history&q=&status=&paymentStatus=&from=&to=&sort=date|-date|number|-number&page=&pageSize=` → `{ ok, items, total, page, pageSize }`; `GET /:id` → `{ ok, booking, payments }`; `POST /` `{ requestId, draft?, ...booking }` → 201; `PUT /:id` (lock `booking:<id>`, baseVersion); `PUT /:id/status { status }`; `POST /:id/cancel { reason, retainedAmount? }`; `POST /:id/duplicate` → 201 draft; `DELETE /:id`. Booking JSON = stored fields + `id`, `summary`, `paymentStatus`, `pastDate` (draft/pending whose end passed).

- [ ] Tests (RED) with in-memory models: create/validate (draft vs full), random number retry, requestId repeat, overlap cases incl. midnight and concurrency (two creates in parallel → one 409), status transitions table, locked fields after completed/cancelled, cancel default retainedAmount = paidNet, restore-cancel overlap, duplicate shape, delete refused with payments, list tabs/search/filter/sort/paging, settings snapshot on create.
- [ ] Implement; `dateSlots.hold([dates])` = insert-unique rows `{ date, holder, expiresAt }` (TTL 30 s), retry for 3 s, released in finally; completion job every 15 min (approved whose end passed → completed).
- [ ] Server suite; commit.

### Task 3: Payments API

**Files:** Create `server/Entities/Payments/Payments.route.js` (mounted at `/api/bookings/:id/payments`); extend `Payment.model.js`; tests `server/test/payments.test.js`.

**Produces:** `GET /` → `{ ok, payments }`; `POST /` → 201 `{ ok, payment, booking }`; `PUT /:pid` / `DELETE /:pid` (confirmation is client-side) → `{ ok, booking }`. Each recomputes and stores `summary`/`paymentStatus`; booking lock respected (423).

- [ ] Tests (RED): numbering 1,2,3 (not reused after delete), validation, refund-only on cancelled, none on deleted, summary/balance after each change, refund beyond paid → refund_due.
- [ ] Implement; server suite; commit.

### Task 4: Bookings list screen

**Files:** `apps/system/src/WebServer/services/bookings.js`, `Components/Bookings/{BookingsList.jsx, BookingsList.module.css, bookingLabels.js}`, `i18n/strings/bookings.he.js`, routes, menu link "הזמנות" (icon calendar).

- [ ] Tests (RED): two tabs, columns per source spec §10, search, filters (date, range, status, payment status), sort, paging, live refresh on booking/payment, row → `/bookings/:id`, "new booking".
- [ ] Implement; client suite; commit.

### Task 5: Booking form (create and edit)

**Files:** `Components/Bookings/{BookingForm.jsx, LinesEditor.jsx, SummaryPanel.jsx, BookingForm.module.css}`.

- [ ] Tests (RED): sections A–H; `?date=` prefill; event types from settings; pick from catalog copies description and price with quantity 1, editable; add/remove extra lines; live summary from shared math; discount types; VAT toggle; draft vs full validation; double click → one create (button disabled + same requestId); overlap 409 shows the conflicting booking with a link; edit under lock (loading/blocked/readonly) and STALE; locked fields shown read-only for completed/cancelled; leave guard.
- [ ] Implement; client suite; commit.

### Task 6: Booking page and payments

**Files:** `Components/Bookings/{BookingView.jsx, PaymentDialog.jsx, CancelDialog.jsx, BookingView.module.css}`.

- [ ] Tests (RED): every section; total / paid / balance prominent; payment history; add/edit/delete payment (confirm), refund only when cancelled; status change; cancel with reason and retained amount; restore cancel; duplicate → new draft form; delete (refused message when payments); print; past-date mark.
- [ ] Implement; client suite + build; commit.

### Task 7: E2E, review, fixes

- [ ] Browser on the real DB: create with catalog lines, overlap refusal, payments, cancel/restore, duplicate, delete; home page reflects them; 375 px.
- [ ] Final review on the most capable model; one fix pass.

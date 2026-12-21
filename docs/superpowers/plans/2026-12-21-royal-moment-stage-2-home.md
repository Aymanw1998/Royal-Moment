# ROYAL MOMENT Stage 2 – Home Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The home page: a greeting with today's date, a "new booking" button, four summary cards, a monthly calendar, "events on the selected date" and "upcoming events", fed by `GET /api/dashboard` and refreshed live.

**Architecture:** The server computes everything in one pure function, `buildDashboard`, from the bookings and payments documents. Those collections are empty until stage 4, which writes them in the shape spec §7 stage 4 defines. The route reads them through two small models and returns one JSON object. The client draws it with a `MonthCalendar` component and a `HomePage` that re-reads on live changes to `booking` or `payment`.

**Tech Stack:** Express + MongoDB (`Entities/api.js`), React 18 CRA, Jest, node:test.

**Spec:** docs/superpowers/specs/2026-12-21-royal-moment-design.md (§7 stage 2, stage 4 data shapes); docs/superpowers/specs/2026-12-21-royal-moment-ui-design.md (look).

## Global Constraints
- Hebrew only, RTL. Gregorian calendar with Hebrew month and day names. Sunday on the right, Saturday on the left. No Hebrew dates.
- Money is whole agorot on the server. It is shown in ₪ with Intl `he-IL`.
- "This month" and "today" are in Israel time (`Asia/Jerusalem`).
- An event whose end is earlier than its start ends the next day (18:00–02:00).
- The design rules from the UI spec apply: no green, Heebo, tokens, `card` and `btn*` classes, tables become cards on phones, no sideways scrolling.
- Every route sits behind sign-in. Errors are Hebrew `{ ok:false, code, message }`.
- No made-up data ships. Test data used for e2e is removed afterwards.

## Review Focus
1. **Month edges and Israel time:** at 23:30 UTC on the last day of a month, Israel is already in the next month. The cards must follow Israel's month.
2. **An event across midnight:** an approved event on the 31st at 20:00–02:00 is still "upcoming" at 01:00 on the 1st.
3. **A busy day:** six events on one date. The calendar cell shows two, then "+4", and nothing overflows.
4. **Payments:** a refund in this month lowers "income this month". A payment on a deleted booking doesn't count.
5. **Balances:** a cancelled booking with a positive balance counts in "open balances", and a deleted one doesn't.

---

### Task 1: Dashboard data on the server

**Files:**
- Create: `server/utils/israelTime.js`, `server/services/dashboard.js`, `server/Entities/Bookings/Booking.model.js`, `server/Entities/Payments/Payment.model.js`, `server/Entities/Dashboard/Dashboard.route.js`
- Modify: `server/server.js` (mount `/api/dashboard`)
- Test: `server/test/israel-time.test.js`, `server/test/dashboard.test.js`, `server/test/server-boot.test.js`

**Interfaces:**
- Produces: `israelNow(date) -> { date: "YYYY-MM-DD", time: "HH:mm", month: "YYYY-MM" }`.
- Produces: `eventEnd(event) -> { date, time }`, which moves to the next date when `endTime <= startTime`.
- Produces: `buildDashboard({ bookings, payments, month, now }) -> { month, today, cards: { eventsThisMonth, upcomingEvents, incomeThisMonth, openBalances }, calendar: [Item], upcoming: [Item] }`.
  - `Item = { id, bookingNumber, customerName, eventType, date, startTime, endTime, status, guests }`.
- Produces: `GET /api/dashboard?month=YYYY-MM -> { ok, dashboard }`. A bad month → 400 `INVALID_MONTH` "חודש לא תקין".
- Rules:
  - Bookings with `deletedAt` are ignored everywhere.
  - "Takes time" means `draft`, `pending` or `approved`.
  - `eventsThisMonth`: bookings in Israel's current month that aren't cancelled.
  - `upcomingEvents`: bookings that take time and whose end is after now.
  - `incomeThisMonth`: payments in Israel's current month by `paymentDate`, on bookings that aren't deleted. Types `deposit`, `partial` and `final` add; `refund` subtracts.
  - `openBalances`: the sum of positive `summary.balance` over bookings that aren't deleted, cancelled ones included.
  - `calendar`: bookings in the requested month that aren't cancelled, sorted by date and then start time.
  - `upcoming`: the next 6 upcoming events, by start.

- [ ] Step 1: Write the tests.
  - israel-time:
    - 2026-12-31T22:30Z → date 2027-01-01, month 2027-01.
    - 2026-07-15T21:30Z → 2026-07-16 (summer, UTC+3).
    - `eventEnd({date:"2026-12-31",startTime:"20:00",endTime:"02:00"})` → `{date:"2027-01-01",time:"02:00"}`.
  - dashboard: one test per rule above, plus each line of the Review Focus.
  - Route: 401 when not signed in; 400 for `month=2026-13`; 200 with the default month.
- [ ] Step 2: Run them: `node --test server/test/israel-time.test.js server/test/dashboard.test.js`. They must FAIL because the modules are missing.
- [ ] Step 3: Implement.
  - Use `Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", … })`.
  - Each model exposes one method, `listActive()`, which reads documents without `deletedAt`. The route is `createDashboardRouter({ bookings, payments, protect, now })`.
- [ ] Step 4: `npm test --prefix server` → all pass.
- [ ] Step 5: Commit "feat(server): dashboard — the home page's numbers, calendar and upcoming events".

### Task 2: Month calendar component

**Files:**
- Create: `apps/system/src/Components/Home/MonthCalendar.jsx`, `MonthCalendar.module.css`, `apps/system/src/utils/dates.js`
- Test: `MonthCalendar.test.js`, `utils/dates.test.js`

**Interfaces:**
- Produces: `monthGrid("YYYY-MM") -> [{ date, inMonth }]`. Always whole weeks, Sunday to Saturday.
- Produces: `shiftMonth(month, delta)`, `todayIL()`, and `formatDateHe(date)` → "יום שני, 21 בדצמבר 2026".
- Produces: `<MonthCalendar month events selected today onSelect(date) onMonthChange(month) onOpen(event) />`.
- Behaviour:
  - Seven columns headed א׳–ש׳, Sunday first, which is the right-hand column in RTL.
  - A header with the Hebrew month and year, previous and next buttons, a year select, and "היום".
  - Each day: its number, then up to 2 events as "HH:mm name" coloured by status, then "+N".
  - Clicking an event calls `onOpen`. Clicking a day calls `onSelect`.
  - The today cell has `aria-current="date"`; the selected cell `aria-selected="true"`.
  - It is a `role="grid"` with buttons. Arrow keys aren't required.
- Status colours (tokens, no green):
  - draft: secondary text on a neutral background
  - pending: warning
  - approved: dark gold
  - completed: muted brown
  - (cancelled isn't shown)

- [ ] Steps: tests first. Cover:
  - The grid for 2026-12: starts 2026-11-29 and has 35 cells.
  - The first header is "א׳".
  - Next/previous change the month; "היום" returns to today's month.
  - Three events → two shown plus "+1".
  - Event and day clicks.
  - aria-current and aria-selected.
  
  Then run them RED, implement, run them GREEN, and commit "feat(system): month calendar".

### Task 3: Home page

**Files:**
- Create: `apps/system/src/WebServer/services/dashboard.js`, `apps/system/src/utils/money.js`, `apps/system/src/i18n/strings/home.he.js`, `Components/Home/HomePage.module.css`
- Modify: `Components/Home/HomePage.jsx`, `i18n` registry
- Test: `Components/Home/HomePage.test.js`, `utils/money.test.js`

**Interfaces:**
- Consumes: `GET /api/dashboard`; `MonthCalendar`.
- Produces: `formatMoney(agorot) -> "‏12,500 ₪"`, using Intl he-IL, ILS, no fraction when whole.
- Page behaviour:
  - **Greeting:** "שלום, {name}", today's date, and a "יצירת הזמנה חדשה" button that goes to `/bookings/new`.
  - **Cards:** אירועים החודש, אירועים עתידיים, הכנסות החודש, יתרות לתשלום (money in `price` style).
  - **Calendar and day panel:** the calendar, then "אירועים ב-{date}" for the selected day (today at first). Each item has its time, name, type, guests and status. An empty day says "אין אירועים ביום זה" and offers "יצירת הזמנה בתאריך זה" → `/bookings/new?date=…`.
  - **Upcoming:** "אירועים קרובים", the next six, each linking to `/bookings/:id`.
  - **Loading and errors:** loading skeletons; an error shows the Hebrew message with "נסו שוב".
  - **Refresh:** live changes to `booking` and `payment` re-read the page. Changing the month re-reads that month.
- Layout: the cards in a 4-column grid that drops to 2 and then 1. The calendar and side panels sit side by side on wide screens and stack on narrow ones.

- [ ] Steps: tests first. Cover:
  - The cards show the formatted numbers.
  - Clicking a day lists its events.
  - An empty day offers create with the date.
  - A month change calls the service with the new month.
  - An error shows retry.
  - formatMoney(1250000) contains "12,500" and "₪".
  
  Then RED, implement, GREEN. Run the full client suite and the build, then commit "feat(system): home page".

### Task 4: Check, e2e, finish

- [ ] Run both suites, the build, and `bash tools/check-clean.sh`.
- [ ] E2E in the browser on desktop and phone:
  - Insert temporary test bookings and payments straight into the local database with `e2e-seed.js`.
  - Check the cards, the calendar, the day panel, the upcoming list, the "+N" overflow and the month change.
  - Check that a live change refreshes the page.
  - Check there is no sideways scroll at 375px and the console is clean.
  - Take screenshots, then remove the test data.
- [ ] Final review by a subagent on opus, then one TDD fix pass.
- [ ] Show the home page to the owner (spec: approval before going on).

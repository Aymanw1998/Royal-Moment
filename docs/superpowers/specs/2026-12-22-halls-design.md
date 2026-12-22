# ROYAL MOMENT – one system for many halls (design, 2026-12-22)

## Intent

ROYAL MOMENT becomes one system that serves many event halls. The owner said "שיהיה גלובלי, שיהיה שימושי אצל כולם". Each hall's manager runs their own hall, and that hall's employees, food menu, tables, events and money belong to it alone. A hall never sees another hall's data.

The root user is "the system". It stands above every hall and stays hidden. It creates halls, and it can enter any hall and do anything there.

## What was decided with the owner

1. **Root (systemAdmin)**
   - It is created at setup, as it is today, and belongs to no hall.
   - It is never shown anywhere: not in lists, locks, the recycle bin, stale messages or the document. When root acts, no name shows.
   - It has a halls screen where it creates a hall together with its manager, in one save. It can also deactivate a hall and activate it again.
   - It can enter any hall and do everything a manager can there: view, add, edit and delete.
2. **Hall**
   - For now each manager has exactly one hall.
   - Each hall has its own:
     - employees
     - food menu
     - tables
     - events, with their own event numbers and their own overlap check
     - payments
     - recycle bin
     - settings: hall price, VAT, event types, reminders
   - It also has **hall details**: name, address, phone, business number (מספר עוסק) and a logo. The manager fills these in Settings.
   - The hall details and logo appear in the event's PDF and in the app header.
3. **Branches**
   - The data model is ready for a business with several branches. Each branch would have its own menu, tables, employees and events.
   - This is **hidden for now**: no screen shows branches.
   - When it is turned on later, the business's manager creates the branches and sees all of them.
4. **Manager and employee**
   - An employee belongs to one hall and can do everything there except manage users.
   - The hall's manager manages that hall's users: adding, editing, deactivating and resetting passwords.
5. **Creating a hall**
   - Root fills one form, "אולם חדש": the hall's name, plus the manager's first name, last name, phone, ID number and password.
   - One save creates both, so a hall never exists without a manager and a manager never exists without a hall.
   - The manager fills in the rest of the hall details later.
6. **Existing data**
   - Everything in the database today moves to a first hall named "ROYAL MOMENT": settings, menu, tables, events, payments, the recycle bin, locks and the event counter.
   - That hall has no manager yet, so root gets a "הוספת מנהל" button for it.
   - Nothing is deleted.

## Goals, non-goals, anti-goals

- **Goal.** Every request a hall user makes reads and writes only their own hall's data. A test checks this for every route.
- **Goal.** Root works inside a chosen hall with the same screens a manager has.
- **Non-goal for now.**
  - Billing or plans per hall.
  - A branches screen.
  - Per-employee permissions.
  - Reports that span halls.
  - Moving an event between halls.
- **Anti-goal.** It is a failure if any screen, list, live update, push notification, alert, PDF or search can show one hall's data, names or numbers to another hall. That holds even if everything else works.
- **Anti-goal.** It is a failure if a hall can learn that root exists or see its name.

## Constraints

- Hebrew only. RTL and responsive. The design rules in `2026-12-21-royal-moment-ui-design.md` still apply.
- Secrets stay only in `server/config/.env`.
- The existing 2 events and their data must survive the move.
- The server test suite (`npm test` in server) and the client tests and build stay green.

## Approaches

1. **One database; every record carries the hall it belongs to (`hallId`), and the server always filters by the signed-in user's hall.** *Picked.*
   - It fits the current code: one generic data layer (`Entities/api.js`), router factories with injected models, and memory models in tests.
   - Live updates, locks, the recycle bin and the timers keep working once they are scoped.
   - The risk is one forgotten filter. A test that walks every route with two halls guards against that.
2. **A separate database per hall.** Rejected.
   - Isolation would be stronger.
   - But it needs a connection per hall, index and migration runs per database, and per-database backup and timers. That is too much for this system's size.

## Shape of the how (decided)

- **New `halls` collection:** `{ name, address, phone, businessNumber, logo, active, parentId? (future branches), createdAt }`.
  - **The logo (owner's decision):**
    - It is kept on the system's own server, never on an outside service.
    - Each hall has one logo. A new upload deletes the old one and saves the new one in its place.
    - Only a real PNG or JPEG is accepted, with a size cap.
    - It is saved as a file in a folder on the server, one file per hall, under `server/uploads/halls/<hallId>/logo.<png|jpg>`. The server will run on Kamatera, a cloud server with a permanent disk.
    - The folder is outside the client build, is never served as a public static path, and is ignored by git.
    - A new upload is written beside the old file and then swapped in for it, so a failed upload never leaves a hall without a logo.
    - Backups of the server must include this folder, because a database backup does not contain it.
- **Users**
  - Each user except root gets `hallId` and `role: "manager" | "employee"`.
  - The data a request reads is chosen by the **hall in effect**:
    - For a hall user, it is their own `hallId`.
    - For root, it is the hall root has chosen to enter. Root holds no data of its own.
- **Records that carry a `hallId`:**
  - bookings
  - payments
  - food items
  - tables
  - settings (one settings document per hall)
  - the recycle bin
  - locks
  - the event counter (per hall)
  - live tickets and their events
  - push subscriptions and settings, where they are hall-specific
- **Uniqueness and checks are per hall:**
  - event numbers
  - catalog descriptions
  - payment numbers (already per event)
  - the event overlap check
- **These stay global:**
  - a user's ID number, phone and email, because sign-in is by ID number for the whole system
  - an event's `requestId`
- **Every route, list, count, alert and dashboard filters by the hall in effect.** These include:
  - `/bookings` and its counts and alerts
  - `/dashboard`
  - `/trash`
  - `/locks`
  - the live stream
  - push
  - the bell
  - PDF documents
- **Live updates and locks.** A change is broadcast only to the listeners of the same hall. Lock keys include the hall.
- **Timers** (completing finished events, emptying the recycle bin, reminders) run over all halls and keep each hall's data apart.
- **A deactivated hall:** its users can't sign in, and their open sessions end on their next request. Root can still enter it.
- **Users screen**
  - A hall manager sees and manages only their hall's users.
  - An employee doesn't see the users page at all, and the server refuses them with 403.
  - **One manager per hall (owner's decision).** Only root sets or changes a hall's manager.
  - The manager adds employees only. Their form has no role choice.
  - The manager can't deactivate themselves or change their own role.
- **Root's screens**
  - A halls list showing each hall's name, manager, status and number of events.
  - The "אולם חדש" form.
  - Deactivate and activate a hall.
  - "הוספת מנהל" for a hall without a manager.
  - "כניסה לאולם": inside a hall, root sees a thin bar with the hall's name and "חזרה לרשימת האולמות". The bar is shown only to root.
- **Migration**
  - An idempotent startup step creates the first hall, "ROYAL MOMENT", if no hall exists, and stamps every existing record with its `hallId`.
  - It moves the current single settings document and the event counter into that hall.
  - It replaces the global unique indexes with per-hall ones (`hallId` + field).
- **The PDF** uses the hall's name, details and logo. It falls back to the current bundled logo only for the first hall until a logo is uploaded.

## Settled after the builder check

- **Existing users.** The database today holds one user, the root, and no other. The first hall starts with no users, and root adds its manager.
- **Settings and hall details (owner's rule: an employee can do everything except manage users).**
  - Employees may edit Settings and the hall details.
  - Only the users page and its routes are manager-only.
- **Push (my call).**
  - The VAPID keys stay system-wide.
  - The on/off switch and its settings become per hall.
  - Notifications and the bell go only to users of the same hall.
  - Root gets no push and no bell.
- **A deactivated hall (my call).**
  - Its users can't sign in, their requests are refused with 401, and their live streams and push stop.
  - The timers keep running for it, so its data stays correct.
  - Root can still enter it and do everything there.
- **Branches (my call).**
  - Records and employees point at the branch they belong to: the leaf hall.
  - A business with branches is a parent hall (`parentId`).
  - Today every hall is its own leaf, with no parent.

## Left to the builder

- How the hall in effect travels from root's screen to the server (a header, a path segment, or the session), as long as the server checks it and root alone may choose it.
- Exact screens and copy for the halls list and the hall-details settings, following the UI rules.
- The logo's size limit.

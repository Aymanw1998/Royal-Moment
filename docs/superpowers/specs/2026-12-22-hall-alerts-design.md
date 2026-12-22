# Phone notifications for each hall: short design

Approved by the owner on 2026-12-22.

## Why
The system can already send phone notifications, but nothing triggers one. The owner wants the hall's staff to hear about everything that matters: upcoming events, new events and new payments.

## What is sent
1. **A reminder before an event.**
   - Every day at 09:00 Israel time, for each active hall.
   - It covers that hall's approved events that are N days away, where N comes from the reminder days in that hall's settings (7 and 1 by default).
   - Title: "בעוד N ימים" (or "מחר"). Body: "<type> · <customer> · <date>". When money is still owed, the body adds " · יתרה לתשלום X ₪".
   - Each reminder goes out once, even if the server restarts. A start after 09:00 sends that day's reminders that have not gone out yet.
2. **A new event:** title "אירוע חדש", body "<type> · <customer> · <date>". It is sent when an event is saved as approved, or when a draft becomes approved.
3. **A new payment:** title "נרשם תשלום", body "<amount> · <customer>". Refunds are not sent, and neither are edits or deletions.

## Who gets them
- Every active user of that hall (the manager and the employees) who turned on notifications on their phone.
- Items 2 and 3 are not sent to the person who made the change.
- Nothing goes to another hall, or to root.
- Tapping a notification opens the event's page.
- Nothing is sent unless root has turned on the system-wide switch.

## Approaches considered
- **Chosen:** one service, `services/hallAlerts.js`, that the bookings and payments routes call after a successful save (it never blocks the save), plus a daily job. A small `reminder_log` collection, unique by key, makes sure each reminder goes out only once.
- **Not chosen:** a flag on each booking. Writing it would bump the booking's version and clash with edits made at the same time.

## Builder's calls
- Only approved events get reminders. Drafts, completed events and cancelled events do not.
- A `reminder_log` row is kept for 60 days (TTL).
- The notification's language mark is corrected from "ar" to "he".

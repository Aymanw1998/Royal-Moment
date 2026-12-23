# Pop-up forms and clear validation (approved 2026-12-23)

**Why:** the owner wants a lighter app: add and edit without leaving the list, and errors that say plainly what to fix.

**Approaches:** (1, chosen) one shared window and one shared error helper used by every form; (2) a separate window per screen - the same code three times; (3) a form library - a new dependency for little gain.

## Pop-ups
- Users: new, edit and new password open in a window over the list.
- Food menu and table types: a row opens the edit window (delete inside); the item page is gone. The address still names the item (`/food-items/:id`, `/new`), so the phone's Back closes the window and old links work (`/:id/edit` moves to `/:id`).
- Saving closes the window and refreshes the list. Closing with unsaved edits asks first (X, cancel, Esc, a click outside).
- The booking form stays a full page. Edit locks and stale-version checks stay as they were.

## Validation
- Every error at once, each under its field, and the page goes to the first one.
- A field that was edited is checked when it is left; its error goes away as soon as it is right.
- Required fields carry a star. Messages say what to enter.
- **Rule change:** a user's first and last name are required (server and app).
- The server still checks everything and has the last word; its refusal shows at the field it names.
- Forms: users, catalogs, bookings, payments, cancelling, signing, event types, prices, hall details, profile, password, halls, sign-in, password reset.

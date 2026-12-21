# ROYAL MOMENT – Stage 3: Catalogs (food menu, table types) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two catalogs, the food menu (`food_items`) and table types (`tables`): description + unit price, list with search, create, view, edit, delete to the recycle bin, edit locks.

**Architecture:** One catalog module serves both kinds. Server: `createCatalogModel(collection)`, `normalizeCatalogItem(body)`, and `createCatalogRouter({ kind, ... })` mounted twice (`/api/food-items`, `/api/tables`); each kind registers itself in the recycle bin. Client: one set of screens (`CatalogList`, `CatalogView`, `CatalogForm`) driven by a config object per kind, routes `/food-items…` and `/tables…`.

**Tech Stack:** Express + api.js (MongoDB), node --test; React 18, react-router 6, Jest.

**Spec:** docs/superpowers/specs/2026-12-21-royal-moment-design.md §5 ("קטלוג"), §6, §7 stage 3. UI: docs/superpowers/specs/2026-12-21-royal-moment-ui-design.md.

## Global Constraints

- Fields: `description` (required, unique ignoring case and spaces), `unitPrice` (agorot, integer ≥ 0), `createdAt`/`updatedAt`. No quantity, no total, no "catalog total" row.
- Delete moves the record to the recycle bin (removes it from its collection); a deleted item never appears in a booking's picker.
- Edit lock like every record: lock key `food-item:<id>` / `table:<id>`; PUT and DELETE refuse 423 when another tab holds it; PUT with an older `baseVersion` → 409 STALE.
- Hebrew messages; money shown as ₪ (utils/money.formatMoney); the UI rules (white cards, gold primary, cream table headers, cards on phones).
- Live updates: every write notifies (`food-item` / `table`, id); lists refresh through useLiveRefresh.

## Review Focus

1. "  Salad " vs "salad" vs "SALAD  " — the same description: create and rename both refuse with 409 DUPLICATE on the field `description`.
2. Price typed as "12.5", "12,50", "₪ 1,200" or "-3" in the form — sent as agorot 1250 / 1250 / 120000, and a negative or non-number is refused with a message on the field.
3. Restore from the recycle bin when another item now has the same description — refused with a clear message, the bin row stays.
4. Two tabs: one edits, the other opens edit — the second sees the locked screen; a save based on an older version gets the stale notice and keeps the draft.
5. A search with regex characters ("(", "*") — no server error; search runs on the client's loaded list or escapes the text.

---

### Task 1: Server catalogs

**Files:** Create `server/services/catalog.js`, `server/Entities/Catalog/Catalog.model.js`, `server/Entities/Catalog/Catalog.route.js`; modify `server/server.js` (mount both, ensure indexes); tests `server/test/catalog.test.js`, `server/test/catalog-route.test.js`, `server/test/server-boot.test.js`.

**Interfaces – Produces:**
- `descriptionKey(text) -> string` (trim, collapse whitespace, lowercase).
- `normalizeCatalogItem(body) -> { ok:true, value:{ description, unitPrice } } | { ok:false, field, message }` — description 1..200 chars after trim; unitPrice integer 0..100,000,000 agorot.
- `createCatalogModel(collection)` → `{ list(), findById(id), create(data), replace(id, current, patch), remove(id), restore(doc) }`; unique index on `descriptionKey`.
- `createCatalogRouter({ kind, label, model, protect, notify, bin, holderOf, now })`:
  - `GET /` → `{ ok, items:[{ id, description, unitPrice, createdAt, updatedAt }] }` sorted by description (he).
  - `GET /:id` → `{ ok, item }` | 404 NOT_FOUND.
  - `POST /` → 201 `{ ok, item }` | 400 INVALID `{ field, message }` | 409 DUPLICATE `{ field:"description" }`.
  - `PUT /:id` (lock + baseVersion) → `{ ok, item }` | 404 | 409 STALE | 409 DUPLICATE | 423 LOCKED.
  - `DELETE /:id` (lock) → `{ ok }`; record into the bin as kind `food-item`/`table`, label = description.
  - Bin hooks: restore re-inserts the doc unless the description is taken (409 DUPLICATE, "כבר קיים פריט בשם הזה"); purge → `{ failed:0 }`.

- [ ] Tests first (RED): normalize (spaces/case key, price bounds, non-integer), routes with fake model/bin/holderOf (list sorted, create, duplicate on create and rename, 423, STALE, delete→bin, restore duplicate refused, notify called).
- [ ] Implement; mount `/api/food-items` and `/api/tables`; boot test lists them.
- [ ] `npm test --prefix server` all pass; commit `feat(server): catalogs — food menu and table types`.

### Task 2: Client catalog screens

**Files:** Create `apps/system/src/WebServer/services/catalog.js`, `apps/system/src/Components/Catalog/{catalogs.js, CatalogList.jsx, CatalogView.jsx, CatalogForm.jsx, Catalog.module.css}`, `apps/system/src/i18n/strings/catalog.he.js`, `apps/system/src/utils/money.js` (`parseMoney`); modify `Routes.jsx`, `NavigationMenu.jsx`, `I18nContext.jsx`, `app.he.js`; tests `Components/Catalog/*.test.js`, `utils/money.test.js`.

**Interfaces – Consumes:** Task 1 routes. **Produces:** `catalogApi(kind)` → `{ list, get, create, update, remove }`; `CATALOGS["food-items"|"tables"]` config `{ kind, path, api, lockKind, strings }`; `parseMoney(text) -> agorot | null`.

- [ ] Tests first (RED): parseMoney ("12.5"→1250, "12,50"→1250, "₪ 1,200"→120000, ""→null, "-3"→null, "abc"→null); list shows rows with ₪ and filters by search ignoring case; "add" goes to /food-items/new; form validates (required description, bad price) and saves then opens the item; duplicate error shows on the description field; view shows edit/delete, delete asks (danger) and returns to the list; edit screen shows LockedScreen when blocked; stale save shows the notice.
- [ ] Implement; nav links "תפריט אוכל" (icon folder) and "סוגי שולחנות" (icon menu) after home.
- [ ] Full client suite + build; commit `feat(system): catalog screens — food menu and table types`.

### Task 3: E2E, review, fixes

- [ ] Browser: create/edit/search/delete in both catalogs at 1280 and 375 px; a second tab sees the lock; restore from the bin via API.
- [ ] Final review on the most capable model; one fix pass.

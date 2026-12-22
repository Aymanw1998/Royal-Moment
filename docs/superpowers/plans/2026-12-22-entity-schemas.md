# Entities: schema, route, controller — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Every server entity gets a real Mongoose schema model, a routing-only route file and a controller; the generic schema-less layer goes.

**Architecture:** Routes are already built by factories with their models injected (`createHallsRouter({ halls, users, ... })`), and route tests inject in-memory fakes of the model interface. So each entity keeps its model *interface* (method names, arguments, returned plain objects with string `_id`) and only the model's insides change to Mongoose. Route tests stay as they are; each model gets a test against a real MongoDB.

**Tech Stack:** Node, Express, Mongoose 8, node:test, local MongoDB 8.2.

**Spec:** docs/superpowers/specs/2026-12-22-entity-schemas-design.md

## Global Constraints

- Routes keep their paths, answers and Hebrew messages; the server suite stays green after every task.
- Same collections, same field names, same database (`DB_NAME`, default `royal_moment`).
- `strict` schemas: every field stored today is declared; open shapes are `Schema.Types.Mixed`.
- A hall-owned model reads and writes one hall only and refuses without a valid hall (24 hex chars).
- Returned documents are plain objects with `_id` as a string (as `api.js` returned them).
- Model tests use the local MongoDB (`TEST_MONGO_URI`, default `mongodb://127.0.0.1:27017`), a database `royalmoment_test_<random>` per file, dropped after; without a reachable MongoDB the model tests are skipped with a printed reason.
- Never touch the client app (`apps/system`).

## Review Focus

- A field stored today but missing from a schema (dropped silently on the next save).
- `_id` returned as an ObjectId instead of a string (breaks `===` comparisons in routes).
- An update that used to upsert (`api.update`) no longer creating the record (or the reverse).
- A hall filter lost when a query moved from `scopedApi` to the model.
- Models connecting to a different database than `DB_NAME` (e.g. the URI's default).

---

### Task 1: Shared Mongoose base and test database

**Files:** Create `Entities/db.js` (connection helpers: `modelFor(name, schema, collection)` on the `DB_NAME` database, `plain(doc)`, `hallFilter(hallId)`), `test/helpers/testDb.js` (`useTestDb(test)`: connects to a throwaway database before, drops it after, skips without MongoDB).
Test: `test/db-base.test.js`: a model made by `modelFor` stores in the test database; `plain` turns `_id` into a string; `hallFilter("x")` throws.

### Tasks 2–11: one entity each (in this order)

Halls · User/Users · Settings · Catalog · Bookings+Payments · Trash · Lock · Live · Push · Dashboard/Me.

For each:
1. Write `test/<entity>-model.test.js` on the real database: the interface methods return what they did; an unknown field is not stored; required fields refused; hall scope (another hall's records invisible).
2. Run it: fails (the model still on `api.js`).
3. Rewrite `<name>.model.js` with a `mongoose.Schema` behind the same interface.
4. Move the business logic out of the route into `<name>.controller.js` (route: path, middleware, controller call). Logic in `services/` used only by this entity moves into the controller.
5. Rename files to the owner's pattern (`hall.model.js`, `halls.route.js`, `hall.controller.js`) and update every `require`.
6. Full server suite green → commit.

### Task 12: Remove the generic layer

Move `utils/errorLog.js`, `services/dateSlots.js`, `services/hallAlerts.js` to models; delete `Entities/api.js`, `Entities/hallScope.js`, `test/helpers/memoryApi.js` and `test/api-read-page.test.js`; suite green; commit.

# Entities: a Mongoose schema, a route and a controller each

## Why

The server's entities have no real schema: every collection goes through one
generic, schema-less layer (`Entities/api.js`), and each entity is built
differently (routing and business logic mixed in one route file, logic spread
over `services/`, `bookingWrites.js`, `*Input.js`). The owner wants the
standard structure, the same for every entity, so it is clear where each thing
lives.

## Goals

- Every entity folder has the same three kinds of file:
  - `<name>.model.js`: a real `mongoose.Schema` (fields, types, required,
    defaults, indexes) and the Mongoose model. Only data access.
  - `<name>.route.js`: the routing only: path, middleware (auth, hall,
    lock), and which controller function answers.
  - `<name>.controller.js`: the business logic (validation, rules,
    calculations, the answer).
- Models talk to Mongoose directly (`Model.find`, `Model.create`, ...).
  `Entities/api.js` and `Entities/hallScope.js` are removed at the end.
- What a person using the system sees does not change: every route keeps its
  path, its answers and its Hebrew messages.

## Non-goals

- No new features, no change to the client app.
- No change to the data already stored: same collections, same field names,
  same database (`DB_NAME`).

## Anti-goals (a failure even if it "works")

- A stored field silently dropped because the schema forgot it.
- A request of one hall reading or writing another hall's data.
- A route whose answer or message changed.

## Decisions

- **Approach (owner's choice):** models on Mongoose directly; the generic
  layer goes (option B). Option A (schemas registered in the existing layer)
  was declined.
- **Schemas:** `strict: true` (a field not in the schema is not stored),
  `timestamps` only where the entity already keeps `createdAt`/`updatedAt`
  the same way. Every field an entity stores today is in its schema;
  fields of an open shape (e.g. a hall's settings, a live event's payload)
  are `Schema.Types.Mixed`.
- **Hall scope:** every hall-owned model takes the hall explicitly
  (`Booking.forHall(hallId)` returns functions whose filters and new records
  carry that hallId, and refuse without a valid hall), as today.
- **Tests:** against a real MongoDB: the local MongoDB service on the
  developer's machine, a throwaway database per test file
  (`royalmoment_test_<random>`), dropped at the end. No new download.
  The in-memory fakes (`test/helpers/memoryApi.js` and friends) are replaced.
- **Order:** one entity at a time, each its own commit, the whole server
  suite green after each: Halls, Users/User (auth), Settings, Catalog,
  Bookings + Payments, Trash, Lock, Live, Push, Dashboard/Me (controllers
  only), then `utils/errorLog.js`, then removing `api.js`/`hallScope.js`.
- **Logic now in `services/`** that belongs to one entity moves into its
  controller; services shared by several entities (PDF, email, push sending,
  locks, recycle bin) stay in `services/`.

## Left to the builder

- Exact file names follow the owner's example (`booking.model.js`,
  `bookings.route.js`, `booking.controller.js`); the server's `require`s
  are updated with them.
- How each existing test file is moved onto the real database.

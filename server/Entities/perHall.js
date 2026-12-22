// A router per hall: build(hallId) makes the router with that hall's models
// (model.forHall(hallId)), once per hall, and every request goes to the router
// of the hall it works in (req.hallId, set by loadActor; requireHall runs first).
// So each route's code stays as it was, and cannot reach another hall.
const MAX_HALLS = 500;

function perHall(build) {
  const routers = new Map();
  function forHall(hallId) {
    const key = String(hallId);
    let router = routers.get(key);
    if (!router) {
      router = build(key);
      routers.set(key, router);
      if (routers.size > MAX_HALLS) routers.delete(routers.keys().next().value);
    }
    return router;
  }
  const middleware = (req, res, next) => forHall(req.hallId)(req, res, next);
  middleware.forHall = forHall;
  return middleware;
}

// A trash kind's hooks run in the hall the entry belongs to.
const trashHooksPerHall = (routers) => ({
  restore: (entry, req) => routers.forHall(entry.hallId).trashHooks.restore(entry, req),
  purge: (entry) => routers.forHall(entry.hallId).trashHooks.purge(entry),
});

// The date and booking leases (dateSlots) of one hall: keys get the hall's id.
const slotsOf = (slots, hallId) => ({ hold: (keys) => slots.hold(keys.map((key) => `${hallId}:${key}`)) });

module.exports = { perHall, trashHooksPerHall, slotsOf };

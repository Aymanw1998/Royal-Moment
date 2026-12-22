// The halls' routes. Root's own screen (/api/halls; to anyone else it does
// not exist: 404):
//   GET   /                 -> { ok, halls: [{ id, name, active, manager: { id, name, tz, phone } | null, bookings }] }
//   POST  /                 { hall: { name }, manager: { firstName, lastName, phone, tz, password } }
//                           -> 201 { ok, hall } | 400/409 { code, part: "hall" | "manager", field, message }
//   PATCH /:id              { active } -> { ok, hall }
//   POST  /:id/manager      { firstName, lastName, phone, tz, password } -> 201 | 409 HAS_MANAGER
//   PUT   /:id/manager      { userId } -> { ok }
// The hall in effect (/api/hall), for any of its users (an employee too) and root inside it:
//   GET    /         -> { ok, hall }
//   PUT    /         { name, address, phone, businessNumber } -> { ok, hall } | 400 INVALID (field)
//   PUT    /logo     the image itself (Content-Type image/png | image/jpeg, at most 1 MB)
//                    -> { ok, hall } | 400 INVALID_IMAGE | 413 TOO_LARGE; it replaces the old logo
//   DELETE /logo     -> { ok, hall }
//   GET    /logo     the file (404 when there is none)
const express = require("express");
const { createHallController } = require("./hall.controller");
const { MAX_LOGO_BYTES } = require("../../services/hallLogo");

function createHallsRouter({ halls, users, bookings, protect, requireRoot, notify }) {
  const c = createHallController({ halls, users, bookings, notify });
  const router = express.Router();
  router.use(...protect, requireRoot);
  router.get("/", c.list);
  router.post("/", c.create);
  router.patch("/:id", c.setActive);
  router.post("/:id/manager", c.addManager);
  router.put("/:id/manager", c.setManager);
  return router;
}

function createHallRouter({ halls, logos, protect, notify }) {
  const c = createHallController({ halls, logos, notify });
  const router = express.Router();
  router.use(...protect);
  // The logo's body is read here, as the file itself, up to one byte over the limit.
  const rawImage = express.raw({ type: () => true, limit: MAX_LOGO_BYTES + 1 });
  const readImage = (req, res, next) => rawImage(req, res, (err) => (err ? c.logoUnreadable(req, res, err.type === "entity.too.large") : next()));
  router.get("/", c.get);
  router.put("/", c.save);
  router.put("/logo", readImage, c.saveLogo);
  router.delete("/logo", c.removeLogo);
  router.get("/logo", c.readLogo);
  return router;
}

function mountHalls(deps = {}) {
  const loadActor = require("../../middleware/loadActor");
  const {
    halls = require("./hall.model").HallModelDef, users = require("../Users/user.model").UserModelDef,
    bookings = require("../Bookings/Booking.model").BookingModelDef, protect = loadActor.protect,
    requireRoot = loadActor.requireRoot, notify = require("../../services/liveHub").notifyChange,
  } = deps;
  return createHallsRouter({ halls, users, bookings, protect, requireRoot, notify });
}

function mountHall(deps = {}) {
  const {
    halls = require("./hall.model").HallModelDef, logos = require("../../services/hallLogo").hallLogo,
    protect = require("../../middleware/loadActor").protectHall, notify = require("../../services/liveHub").notifyChange,
  } = deps;
  return createHallRouter({ halls, logos, protect, notify });
}

module.exports = { createHallsRouter, createHallRouter, mountHalls, mountHall };

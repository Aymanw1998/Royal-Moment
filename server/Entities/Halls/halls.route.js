// The halls' routes.
//
// hallsRouter, /api/halls: root's own screen (to anyone else it does not exist: 404):
//   GET   /                 -> { ok, halls: [{ id, name, active, manager: { id, name, tz, phone } | null, bookings }] }
//   POST  /                 { hall: { name }, manager: { firstName, lastName, phone, tz, password } }
//                           -> 201 { ok, hall } | 400/409 { code, part: "hall" | "manager", field, message }
//   PATCH /:id              { active } -> { ok, hall }
//   POST  /:id/manager      { firstName, lastName, phone, tz, password } -> 201 | 409 HAS_MANAGER
//   PUT   /:id/manager      { userId } -> { ok }
//
// hallRouter, /api/hall: the hall in effect, for any of its users (an employee too) and root inside it:
//   GET    /         -> { ok, hall }
//   PUT    /         { name, address, phone, businessNumber } -> { ok, hall } | 400 INVALID (field)
//   PUT    /logo     the image itself (Content-Type image/png | image/jpeg, at most 1 MB)
//                    -> { ok, hall } | 400 INVALID_IMAGE | 413 TOO_LARGE; it replaces the old logo
//   DELETE /logo     -> { ok, hall }
//   GET    /logo     the file (404 when there is none)
const express = require("express");
const { protect, protectHall, requireRoot } = require("../../middleware/loadActor");
const { MAX_LOGO_BYTES } = require("../../services/hallLogo");
const halls = require("./hall.controller");

const hallsRouter = express.Router();
hallsRouter.use(...protect, requireRoot);
hallsRouter.get("/", halls.list);
hallsRouter.post("/", halls.create);
hallsRouter.patch("/:id", halls.setActive);
hallsRouter.post("/:id/manager", halls.addManager);
hallsRouter.put("/:id/manager", halls.setManager);

// The logo's body is read here, as the file itself, up to one byte over the limit.
const rawImage = express.raw({ type: () => true, limit: MAX_LOGO_BYTES + 1 });
const readImage = (req, res, next) => rawImage(req, res, (err) => (err ? halls.logoUnreadable(req, res, err.type === "entity.too.large") : next()));

const hallRouter = express.Router();
hallRouter.use(...protectHall);
hallRouter.get("/", halls.get);
hallRouter.put("/", halls.save);
hallRouter.put("/logo", readImage, halls.saveLogo);
hallRouter.delete("/logo", halls.removeLogo);
hallRouter.get("/logo", halls.readLogo);

module.exports = { hallsRouter, hallRouter };

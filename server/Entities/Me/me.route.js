// /api/me, signed in: the user's own choices.
//   GET /preferences -> { ok, preferences }
//   PUT /preferences   { preset, primary, accent, mode, textSize } -> { ok, preferences } (normalized)
//   PUT /notify        { push?, email? } -> { ok, notify }; email needs an address
//   PUT /profile       { firstName, lastName, phone, email, birth_date, gender, city, street }
//                      -> { ok, user }; the ID (tz) is never changed here
const express = require("express");
const { protect } = require("../../middleware/loadActor");
const me = require("./me.controller");

const router = express.Router();
router.use(...protect);
router.get("/preferences", me.preferences);
router.put("/preferences", me.savePreferences);
router.put("/notify", me.notify);
router.put("/profile", me.profile);

module.exports = router;

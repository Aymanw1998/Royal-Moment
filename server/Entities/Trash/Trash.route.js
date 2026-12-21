const express = require("express");
const controller = require("./Trash.controller");
const { protect } = require("../../middleware/loadActor");

// The recycle bin: any signed-in user (every user is a manager).
const router = express.Router();
router.use(...protect);

router.get("/", controller.list);
router.post("/:id/restore", controller.restore);
router.delete("/:id", controller.purge);

module.exports = router;

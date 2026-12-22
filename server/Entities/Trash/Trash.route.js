const express = require("express");
const { createTrashController } = require("./Trash.controller");

// The recycle bin of the hall in effect: any of its users (an employee too).
function mountTrash(deps = {}) {
  const { perHall } = require("../perHall");
  const { protect = require("../../middleware/loadActor").protectHall, bin = require("../../services/recycleBin").recycleBin } = deps;
  const routers = perHall((hallId) => {
    const controller = createTrashController({ bin: bin.forHall(hallId) });
    const router = express.Router();
    router.get("/", controller.list);
    router.post("/:id/restore", controller.restore);
    router.delete("/:id", controller.purge);
    return router;
  });
  const router = express.Router();
  router.use(...protect, routers);
  return router;
}

module.exports = { mountTrash };

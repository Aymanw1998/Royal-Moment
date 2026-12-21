const express = require("express");
const { requireAuth } = require("../../middleware/authMiddleware");
const { loadActor } = require("../../middleware/loadActor");
const { rateLimit } = require("../../middleware/rateLimit");
const { createAuthController } = require("./Auth.controller");

// /api/auth. Sign-in, the reset code and its use are rate limited per address
// (the account lock and the code's attempt count limit them per account too).
//   POST /login, /refresh, /logout, /forgot-password, /reset-password   public
//   POST /me, /change-password                                          signed in
// /logout is public: it ends the session its refresh cookie names, so a device
// whose access token expired can still sign out.
function createAuthRouter({ controller, requireAuth, loadActor, rateLimits = true }) {
  const router = express.Router();
  const limit = (scope, max) => (rateLimits ? [rateLimit({ scope, windowMs: 15 * 60 * 1000, max })] : []);
  // One budget for asking for a code and for using it.
  const passwordReset = limit("password-reset", 8);
  const signedIn = [requireAuth, loadActor];

  router.post("/login", ...limit("auth-login", 30), controller.login);
  router.post("/refresh", ...limit("auth-refresh", 300), controller.refresh);
  router.post("/forgot-password", ...passwordReset, controller.forgotPassword);
  router.post("/reset-password", ...passwordReset, controller.resetPassword);
  router.post("/logout", ...limit("auth-logout", 60), controller.logout);
  router.post("/me", ...signedIn, controller.me);
  router.get("/me", ...signedIn, controller.me);
  router.post("/change-password", ...signedIn, ...limit("auth-change", 10), controller.changePassword);
  return router;
}

const router = createAuthRouter({ controller: createAuthController(), requireAuth, loadActor });

module.exports = router;
module.exports.createAuthRouter = createAuthRouter;

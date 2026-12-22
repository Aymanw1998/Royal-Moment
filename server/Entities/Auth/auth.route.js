// /api/auth. Sign-in, the reset code and its use are rate limited per address
// (the account lock and the code's attempt count limit them per account too).
//   POST /login, /refresh, /logout, /forgot-password, /reset-password   public
//   POST /me, /change-password                                          signed in
// /logout is public: it ends the session its refresh cookie names, so a device
// whose access token expired can still sign out.
const express = require("express");
const { protect } = require("../../middleware/loadActor");
const { rateLimit } = require("../../middleware/rateLimit");
const auth = require("./auth.controller");

const limit = (scope, max) => rateLimit({ scope, windowMs: 15 * 60 * 1000, max });
// One budget for asking for a code and for using it.
const passwordReset = limit("password-reset", 8);

const router = express.Router();
router.post("/login", limit("auth-login", 30), auth.login);
router.post("/refresh", limit("auth-refresh", 300), auth.refresh);
router.post("/forgot-password", passwordReset, auth.forgotPassword);
router.post("/reset-password", passwordReset, auth.resetPassword);
router.post("/logout", limit("auth-logout", 60), auth.logout);
router.post("/me", ...protect, auth.me);
router.get("/me", ...protect, auth.me);
router.post("/change-password", ...protect, limit("auth-change", 10), auth.changePassword);

module.exports = router;

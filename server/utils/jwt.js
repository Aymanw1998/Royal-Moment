const jwt = require('jsonwebtoken');
const crypto = require('crypto');

// Signed in until signing out: the refresh token lasts a year and every
// refresh issues a new one, so only a year without any visit ends a session.
// The access token stays short, so a disabled account or a password change
// takes effect soon (middleware/loadActor checks both on every request).
const ACCESS_TOKEN_TTL_SEC  = Number(process.env.JWT_ACCESS_TTL_SEC  || 15 * 60);
const REFRESH_TOKEN_TTL_SEC = Number(process.env.JWT_REFRESH_TTL_SEC || 365 * 24 * 60 * 60);
exports.ACCESS_TOKEN_TTL_SEC = ACCESS_TOKEN_TTL_SEC;
exports.REFRESH_TOKEN_TTL_SEC = REFRESH_TOKEN_TTL_SEC;

exports.signAccessToken = (payload) =>
  jwt.sign(payload, process.env.JWT_ACCESS_SECRET, { algorithm: 'HS256', expiresIn: ACCESS_TOKEN_TTL_SEC });

// Each refresh token gets its own id (jwtid): two signed in the same second
// for the same user would otherwise be identical, and a device's rotation
// would then end the other device's session too (utils/refreshSessions).
exports.signRefreshToken = (payload) => jwt.sign(payload, process.env.JWT_REFRESH_SECRET, { algorithm: 'HS256', expiresIn: REFRESH_TOKEN_TTL_SEC, jwtid: crypto.randomUUID() });

exports.computeAccessExpMsFromNow = () => Date.now() + ACCESS_TOKEN_TTL_SEC * 1000;

exports.sha256 = (str) => crypto.createHash('sha256').update(String(str)).digest('hex');

// The app and its API share one origin (CRA proxy in development, the server
// serves the built app in production): a host-only, same-site cookie.
const refreshCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: "Lax",
  path: "/",
});

// maxAge keeps the cookie after the browser closes; clearing uses the same
// options without it.
exports.setRefreshCookie = (res, token) => {
  res.cookie("refresh", token, { ...refreshCookieOptions(), maxAge: REFRESH_TOKEN_TTL_SEC * 1000 });
};

exports.clearRefreshCookie = (res) => res.clearCookie('refresh', refreshCookieOptions());

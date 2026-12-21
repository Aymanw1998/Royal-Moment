// Checks the access token (Authorization: Bearer <token>) and sets req.user
// ({ id, cv, iat }). middleware/loadActor then loads the user behind it.
const jwt = require('jsonwebtoken');

const requireAuth = (req, res, next) => {
  try {
    const [type, token] = (req.headers.authorization || '').split(' ');
    if (type !== 'Bearer' || !token) {
      return res.status(401).json({ code: 'NO_TOKEN', message: 'נדרשת התחברות' });
    }
    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: ['HS256'], clockTolerance: 5 });
    req.user = { id: payload.id, cv: payload.cv, iat: payload.iat };
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ code: 'TOKEN_EXPIRED', message: 'פג תוקף ההתחברות' });
    }
    return res.status(401).json({ code: 'TOKEN_INVALID', message: 'ההתחברות אינה תקינה' });
  }
};

module.exports = { requireAuth };

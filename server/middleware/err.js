// The last error handler: every error leaves in the API's shape
// { ok: false, code, message }, in Hebrew, with the right status. The error's
// own text (often English, sometimes naming paths) is logged, never sent.
const { logWithSource } = require('./logger');

const BAD_REQUEST = 'הבקשה אינה תקינה';

function describe(err) {
  if (err?.name === 'CastError') return [404, 'NOT_FOUND', 'הפריט לא נמצא'];
  if (err?.code === 11000) return [409, 'DUPLICATE', 'כבר קיים פריט עם הערך הזה'];
  if (err?.name === 'ValidationError') return [400, 'INVALID', BAD_REQUEST];
  const status = Number(err?.status || err?.statusCode);
  if (status >= 400 && status < 500) {
    const code = err?.type === 'entity.parse.failed' ? 'BAD_JSON' : status === 404 ? 'NOT_FOUND' : 'BAD_REQUEST';
    return [status, code, BAD_REQUEST];
  }
  return [500, 'SERVER_ERROR', 'אירעה שגיאה בשרת. נסו שוב'];
}

const errorHandler = (err, req, res, next) => {
  const [status, code, message] = describe(err);
  if (status >= 500) logWithSource('errorHandler', err);
  else if (process.env.NODE_ENV !== 'production') console.log('errorHandler:', code, err?.message);
  if (res.headersSent) return next(err);
  return res.status(status).json({ ok: false, code, message });
};

module.exports = errorHandler;

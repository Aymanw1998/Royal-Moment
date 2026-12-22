// A refusal thrown from deep inside a handler (Refusal), and route(fn), which
// answers it with its status and body; any other error is a 500 (logged), and
// a busy lease (code BUSY) a 409. Used by the bookings and their payments.
const { logWithSource } = require("./logger");

class Refusal extends Error {
  constructor(status, body) { super(body.message); this.status = status; this.body = body; }
}
function refuse(status, code, message, details) {
  throw new Refusal(status, { ok: false, code, message, ...details });
}
const invalid = (field, message) => refuse(400, "INVALID", message, { field });
const route = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (error) {
    // Already answered (e.g. a lease released after the save failed): log only.
    // A second answer would throw, and an unhandled rejection stops the server.
    if (res.headersSent) return logWithSource("Bookings after the answer", error);
    if (error instanceof Refusal) return res.status(error.status).json(error.body);
    if (error.code === "BUSY") return res.status(409).json({ ok: false, code: "BUSY", message: error.message });
    logWithSource("Bookings", error);
    res.status(500).json({ ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה, נסו שוב" });
  }
};

module.exports = { Refusal, refuse, invalid, route };

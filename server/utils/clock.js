// The server's clock. Code reads the time through clock.now(), so a test can
// set it (helpers/app swap) without touching the system time.
module.exports = { now: () => new Date() };

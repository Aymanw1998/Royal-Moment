// Server errors kept for the weekly error summary.
// Every answer of 500 or more is written here (utils/recentErrors.js), kept
// 90 days; the summary shows the last 7 days grouped by error.
// No user, no query string, no body: only where it failed and the message.
const { logWithSource } = require("../middleware/logger");

const KEEP_DAYS = 90;
const MAX_PER_HOUR = 300; // a storm of the same failure is counted, not stored row by row
const DAY_MS = 24 * 60 * 60 * 1000;

// IDs in a path become ":id", so the same failure on different records groups together.
const pathPattern = (path) => String(path || "")
  .split("/")
  .map((part) => (/^[0-9a-f]{24}$/i.test(part) || /^\d{3,}$/.test(part) || /•/.test(part) ? ":id" : part))
  .join("/");

function createErrorLog({
  // create(row); since(date) -> the rows from that moment on.
  create = (data) => require("../Entities/System/system.model").ErrorLogModel.create(data),
  since: readSince = (from) => require("../Entities/System/system.model").ErrorLogModel.since(from),
  now = () => new Date(),
  log = logWithSource,
} = {}) {
  let hour = "";
  let written = 0;
  let dropped = 0;

  // Never throws.
  async function record({ status, method, path, message, code, source }) {
    try {
      const at = now();
      const thisHour = at.toISOString().slice(0, 13);
      if (thisHour !== hour) { hour = thisHour; written = 0; dropped = 0; }
      if (written >= MAX_PER_HOUR) { dropped += 1; return false; }
      written += 1;
      await create({
        at,
        status: Number(status) || 500,
        action: `${String(method || "").toUpperCase()} ${pathPattern(path)}`.trim(),
        message: String(message || "").slice(0, 500),
        code: String(code || "").slice(0, 60),
        source: String(source || "").slice(0, 80),
      });
      return true;
    } catch (err) {
      log("errorLog.record", err);
      return false;
    }
  }

  // The last `days` days, grouped by where and what failed; the most frequent first.
  async function summary({ days = 7 } = {}) {
    const end = now();
    const since = new Date(end.getTime() - days * DAY_MS);
    const rows = (await readSince(since) || []).filter((row) => new Date(row.at) >= since);
    const groups = new Map();
    const perDay = new Map();
    for (const row of rows) {
      const key = [row.source, row.code, row.message, row.action].join("|");
      const group = groups.get(key) || { source: row.source || "", code: row.code || "", message: row.message || "", action: row.action || "", status: row.status, count: 0, firstAt: row.at, lastAt: row.at };
      group.count += 1;
      if (new Date(row.at) < new Date(group.firstAt)) group.firstAt = row.at;
      if (new Date(row.at) > new Date(group.lastAt)) group.lastAt = row.at;
      groups.set(key, group);
      const day = new Date(row.at).toISOString().slice(0, 10);
      perDay.set(day, (perDay.get(day) || 0) + 1);
    }
    return {
      since,
      days,
      total: rows.length,
      perDay: [...perDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, count]) => ({ day, count })),
      groups: [...groups.values()].sort((a, b) => b.count - a.count || new Date(b.lastAt) - new Date(a.lastAt)).slice(0, 30),
    };
  }

  return { record, summary, droppedThisHour: () => dropped };
}

const errorLog = createErrorLog();

const { ERROR_LOG_TTL: TTL_INDEX, ensureErrorLogIndexes } = require("../Entities/System/system.model");

module.exports = { createErrorLog, errorLog, ensureErrorLogIndexes, pathPattern, KEEP_DAYS, MAX_PER_HOUR, TTL_INDEX };

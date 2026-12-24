// Which requests the service worker may keep in the API cache: only plain
// GETs under /api/, and never the sign-in, lock, live or file endpoints.
// Matching ignores case, because the server treats paths that way.
const NEVER = [
  /^\/api\/report\/[^/]+\/pdf(\/|$)/i,
  /^\/api\/auth(\/|$)/i,
  /^\/api\/storage/i,
  /^\/api\/live(\/|$)/i,
  /^\/api\/locks(\/|$)/i, // a lock's holder must always be read live
  /^\/api\/push(\/|$)/i, // the phone notifications switch must always be read live
  /\/documents\/[^/]+\/download$/i,
  /^\/api\/(logins|reports|trash)(\/|$)/i, // always as they are now
  /^\/api\/bookings\/[^/]+\/(document|production|history)$/i, // files, and who did what
  /^\/api\/hall(\/|$)/i, // the hall's details and logo: always the hall's own, read live
];

// The service worker's rule. A request that names a hall (X-Hall-Id: root's)
// is never kept: the cache is by address only, and root may have two halls
// open in two tabs. A hall's own users have one hall, and every sign-in and
// sign-out empties the cache.
export function cacheableRequest(request) {
  if (request?.headers?.get?.("X-Hall-Id")) return false;
  return shouldCache(request?.url, request?.method);
}

export function shouldCache(url, method) {
  if (String(method || "").toUpperCase() !== "GET") return false;
  let path;
  try {
    path = new URL(url, "http://local.invalid").pathname;
  } catch {
    return false;
  }
  if (!/^\/api\//i.test(path)) return false;
  return !NEVER.some((re) => re.test(path));
}

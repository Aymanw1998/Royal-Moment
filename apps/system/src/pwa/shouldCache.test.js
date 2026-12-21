import { shouldCache } from "./shouldCache";

describe("shouldCache", () => {
  test.each([
    ["https://x.test/api/events", "GET"],
    ["/api/clients/1", "GET"],
  ])("caches %s", (url, method) => expect(shouldCache(url, method)).toBe(true));

  test.each([
    ["/api/report/aaaaaaaaaaaaaaaaaaaaaaaa/pdf/jobs/job/file", "GET"],
    ["/api/report/aaaaaaaaaaaaaaaaaaaaaaaa/pdf/jobs/job", "GET"],
    ["/api/events/bulk-save", "POST"],
    ["/api/auth/refresh", "GET"],
    ["/api/AUTH/refresh", "GET"],
    ["/api/storage/file/1", "GET"],
    ["/api/live/stream?ticket=abc", "GET"],
    ["/api/LIVE/stream", "GET"],
    ["/api/locks/event%3A1", "GET"],
    ["/api/LOCKS/event:1", "GET"],
    ["/api/push/key", "GET"],
    ["/api/push/settings", "GET"],
    ["/api/suppliers/12/documents/5/download", "GET"],
    ["/api/storage-backend/file/1", "GET"],
    ["/static/x.js", "GET"],
  ])("does not cache %s %s", (url, method) => expect(shouldCache(url, method)).toBe(false));
});

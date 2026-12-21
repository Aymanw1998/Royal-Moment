import { clearApiCache } from "./clearApiCache";

afterEach(() => { delete global.caches; });

test("deletes the royal-moment-api cache", async () => {
  const del = jest.fn().mockResolvedValue(true);
  global.caches = { delete: del };
  await clearApiCache();
  expect(del).toHaveBeenCalledWith("royal-moment-api");
});

test("never throws when the cache API fails", async () => {
  global.caches = { delete: jest.fn().mockRejectedValue(new Error("x")) };
  await expect(clearApiCache()).resolves.toBeUndefined();
});

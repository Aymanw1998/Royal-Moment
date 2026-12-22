jest.mock("../api", () => ({
  __esModule: true,
  default: { post: jest.fn() },
  publicApi: { post: jest.fn() },
  refreshSession: jest.fn(),
  setAuthTokens: jest.fn(),
}));
jest.mock("../../utils/accessScheduler", () => ({ scheduleAccessRefresh: jest.fn(), clearAccessRefresh: jest.fn() }));
jest.mock("../../../pwa/clearApiCache", () => ({ clearApiCache: jest.fn(() => Promise.resolve()) }));
jest.mock("../../../pwa/pushOptIn", () => ({ dropDevicePush: jest.fn(), unsubscribeDevice: jest.fn(() => Promise.resolve()) }));

const api = require("../api").default;
const { publicApi, setAuthTokens } = require("../api");
const { clearApiCache } = require("../../../pwa/clearApiCache");
const { dropDevicePush, unsubscribeDevice } = require("../../../pwa/pushOptIn");
const auth = require("./fuctionsAuth");

const USER = { id: "u1", tz: "123456782", firstName: "דנה", lastName: "כהן", email: "" };
const originalLocation = window.location;
beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  delete window.location;
  window.location = { assign: jest.fn() };
});
afterAll(() => { window.location = originalLocation; });

test("login posts { tz, password }, keeps the token and remembers the user", async () => {
  api.post.mockResolvedValue({ status: 200, data: { ok: true, accessToken: "a.b.c", accessExpMs: 99, user: USER } });
  await expect(auth.login("123456782", "pw")).resolves.toEqual(USER);
  expect(api.post).toHaveBeenCalledWith("/auth/login", { tz: "123456782", password: "pw" });
  expect(setAuthTokens).toHaveBeenCalledWith("a.b.c", 99);
  expect(window.localStorage.getItem("user_name")).toBe("דנה כהן");
});

test("the user's appearance from the server is applied at sign-in and on /me", async () => {
  api.post.mockResolvedValueOnce({ status: 200, data: { ok: true, accessToken: "a.b.c", user: { ...USER, preferences: { preset: "black-gold", mode: "dark" } } } });
  await auth.login("123456782", "pw");
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(JSON.parse(window.localStorage.getItem("rm.appearance")).preset).toBe("black-gold");
  api.post.mockResolvedValueOnce({ status: 200, data: { ok: true, user: { ...USER, preferences: { preset: "black-gold", mode: "light" } } } });
  await auth.getMeChecked();
  expect(document.documentElement.dataset.theme).toBe("light");
  expect(JSON.parse(window.localStorage.getItem("rm.appearance")).preset).toBe("black-gold");
});

test("a successful login empties the cache and drops the device's push subscription", async () => {
  api.post.mockResolvedValue({ status: 200, data: { ok: true, accessToken: "a.b.c", user: USER } });
  await auth.login("123456782", "pw");
  expect(clearApiCache).toHaveBeenCalled();
  expect(dropDevicePush).toHaveBeenCalled();
});

test("a refused login throws the server's answer", async () => {
  const refusal = { response: { status: 401, data: { code: "BAD_CREDENTIALS", message: "פרטי ההתחברות שגויים" } } };
  api.post.mockRejectedValue(refusal);
  await expect(auth.login("1", "x")).rejects.toBe(refusal);
  expect(setAuthTokens).not.toHaveBeenCalled();
});

test("logout unsubscribes this device, tells the server, clears the device and opens /login", async () => {
  window.localStorage.setItem("rm.appearance", JSON.stringify({ preset: "black-gold" }));
  window.localStorage.setItem("user_tz", "1");
  window.sessionStorage.setItem("hall_choice", JSON.stringify({ id: "a1", name: "אולם" }));
  api.post.mockResolvedValue({ status: 200, data: { ok: true } });
  await auth.logout();
  expect(window.sessionStorage.getItem("hall_choice")).toBeNull(); // the next one signed in starts with no hall
  expect(unsubscribeDevice).toHaveBeenCalled();
  expect(api.post).toHaveBeenCalledWith("/auth/logout", {});
  expect(setAuthTokens).toHaveBeenCalledWith(null);
  expect(window.localStorage.getItem("user_tz")).toBeNull();
  expect(JSON.parse(window.localStorage.getItem("rm.appearance")).preset).toBe("black-gold");
  expect(window.location.assign).toHaveBeenCalledWith("/login");
});

test("forgotPassword posts the email; resetPassword posts email, code and password", async () => {
  publicApi.post.mockResolvedValue({ data: { ok: true, message: "נשלח" } });
  await expect(auth.forgotPassword("dana@example.com")).resolves.toEqual({ ok: true, message: "נשלח" });
  expect(publicApi.post).toHaveBeenCalledWith("/auth/forgot-password", { email: "dana@example.com" });
  await auth.resetPassword("dana@example.com", "123456", "New-Password-2");
  expect(publicApi.post).toHaveBeenCalledWith("/auth/reset-password", { email: "dana@example.com", code: "123456", password: "New-Password-2" });
});

test("resetPassword returns the server's Hebrew refusal", async () => {
  publicApi.post.mockRejectedValue({ response: { status: 400, data: { ok: false, code: "BAD_CODE", message: "הקוד שגוי או שפג תוקפו" } } });
  await expect(auth.resetPassword("e", "1", "p")).resolves.toEqual({ ok: false, code: "BAD_CODE", message: "הקוד שגוי או שפג תוקפו" });
});

test("changePassword keeps the new session and throws the server's code on refusal", async () => {
  api.post.mockResolvedValueOnce({ data: { ok: true, accessToken: "n.e.w", accessExpMs: 5 } });
  await auth.changePassword("old", "New-Password-2");
  expect(api.post).toHaveBeenCalledWith("/auth/change-password", { currentPassword: "old", newPassword: "New-Password-2" });
  expect(setAuthTokens).toHaveBeenCalledWith("n.e.w", 5);
  api.post.mockRejectedValueOnce({ response: { status: 400, data: { code: "WRONG_PASSWORD" } } });
  await expect(auth.changePassword("bad", "New-Password-2")).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
});

import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, settle } from "../../testing/render";

// No connection never sends a signed-in user to the sign-in page; a refusal
// from the server does.
jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../../WebServer/services/api", () => ({ refreshSession: jest.fn(), setAuthTokens: jest.fn() }));
jest.mock("../../WebServer/services/auth/fuctionsAuth", () => ({ getMeChecked: jest.fn() }));
jest.mock("../../WebServer/utils/accessScheduler", () => ({ scheduleAccessRefresh: jest.fn() }));

const { refreshSession } = require("../../WebServer/services/api");
const { getMeChecked } = require("../../WebServer/services/auth/fuctionsAuth");
const RequireAuth = require("./RequireAuth").default;

const validToken = () => `x.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.y`;
const ME = { id: "u1", tz: "123456782", firstName: "דנה", lastName: "כהן", email: "" };

let view;
const open = async () => {
  view = await render(
    <MemoryRouter initialEntries={["/settings"]}>
      <Routes>
        <Route path="/login" element={<p>sign in</p>} />
        <Route element={<RequireAuth />}><Route path="/settings" element={<p>settings</p>} /></Route>
      </Routes>
    </MemoryRouter>
  );
  await settle(5);
  return () => view.container.textContent;
};

beforeEach(() => {
  window.localStorage.clear();
  jest.clearAllMocks();
});
afterEach(async () => { await view.unmount(); });

test("RequireAuth with stale token redirects to /login", async () => {
  window.localStorage.setItem("accessToken", "old");
  refreshSession.mockRejectedValue({ response: { status: 401 } });
  const text = await open();
  expect(text()).toBe("sign in");
});

test("RequireAuth renders children for a valid session", async () => {
  window.localStorage.setItem("accessToken", validToken());
  getMeChecked.mockResolvedValue({ me: ME, connectionFailed: false });
  const text = await open();
  expect(text()).toBe("settings");
  expect(window.localStorage.getItem("user_name")).toBe("דנה כהן");
});

test("a valid token the server no longer accepts: sign-in page", async () => {
  window.localStorage.setItem("accessToken", validToken());
  getMeChecked.mockResolvedValue({ me: null, connectionFailed: false });
  const text = await open();
  expect(text()).toBe("sign in");
  expect(window.localStorage.getItem("accessToken")).toBeNull();
});

test("signed in on this device, no connection: the app stays open", async () => {
  window.localStorage.setItem("user_tz", "123456782");
  refreshSession.mockRejectedValue(new Error("Network Error"));
  const text = await open();
  expect(text()).toBe("settings");
  expect(getMeChecked).not.toHaveBeenCalled();
});

test("nobody signed in here before: no connection still means the sign-in page", async () => {
  refreshSession.mockRejectedValue(new Error("Network Error"));
  const text = await open();
  expect(text()).toBe("sign in");
});

test("nobody signed in on this device: the sign-in page, without asking the server", async () => {
  const text = await open();
  expect(text()).toBe("sign in");
  expect(refreshSession).not.toHaveBeenCalled();
});

test("signed in here before, token gone: the cookie session is tried", async () => {
  window.localStorage.setItem("user_id", "u1");
  refreshSession.mockResolvedValue({ accessToken: validToken(), accessExpMs: Date.now() + 3600e3 });
  getMeChecked.mockResolvedValue({ me: ME, connectionFailed: false });
  const text = await open();
  expect(refreshSession).toHaveBeenCalledTimes(1);
  expect(text()).toBe("settings");
});

describe("PublicOnly", () => {
  const PublicOnly = require("./PublicOnly").default;
  const openLogin = async () => {
    view = await render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/" element={<p>home</p>} />
          <Route element={<PublicOnly />}><Route path="/login" element={<p>sign in</p>} /></Route>
        </Routes>
      </MemoryRouter>
    );
    await settle(5);
    return view.container.textContent;
  };

  test("nobody signed in on this device: the page shows without asking the server", async () => {
    expect(await openLogin()).toBe("sign in");
    expect(refreshSession).not.toHaveBeenCalled();
  });

  test("a session the cookie brings back goes to the app", async () => {
    window.localStorage.setItem("user_id", "u1");
    refreshSession.mockResolvedValue({ accessToken: validToken(), accessExpMs: Date.now() + 3600e3 });
    expect(await openLogin()).toBe("home");
  });
});

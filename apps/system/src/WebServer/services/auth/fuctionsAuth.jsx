// Sign-in, the session and the password (server: /api/auth).
import api, { publicApi, refreshSession, setAuthTokens } from "../api";
import { scheduleAccessRefresh, clearAccessRefresh } from "../../utils/accessScheduler";
import { rememberSessionUser } from "../../../utils/session";
import { clearApiCache } from "../../../pwa/clearApiCache";
import { dropDevicePush, unsubscribeDevice } from "../../../pwa/pushOptIn";
import { applyAppearance, clearStorageKeepingAppearance } from "../../../appearance/appearance";
import { isConnectionFailure } from "../../utils/authNetwork";
import { markSignOutPending, signOutReached } from "../../../utils/pendingSignOut";
import { hallChoice } from "../../../utils/hallChoice";

function startSession({ accessToken, accessExpMs, user }) {
  // A new session never starts on top of the previous person's cached data.
  clearApiCache();
  dropDevicePush();
  setAuthTokens(accessToken, accessExpMs);
  scheduleAccessRefresh(accessToken);
  rememberSessionUser(user);
  if (user?.preferences) applyAppearance(user.preferences);
}

// Resolves to the user. A refusal rejects with the axios error, whose
// response.data carries the server's Hebrew message.
export async function login(tz, password) {
  const { data } = await api.post("/auth/login", { tz, password });
  if (!data?.ok || !data.accessToken) throw Object.assign(new Error("LOGIN_FAILED"), { response: { data } });
  startSession(data);
  return data.user;
}

export async function refresh() {
  const data = await refreshSession();
  if (!data?.ok || !data?.accessToken) throw new Error("REFRESH_INVALID");
  setAuthTokens(data.accessToken, data.accessExpMs);
  scheduleAccessRefresh(data.accessToken);
  return data;
}

// The signed-in user, telling a refusal from a missing connection: { me, connectionFailed }.
export async function getMeChecked() {
  try {
    const { data } = await api.post("/auth/me", {});
    // The hall the user works in rides along (null for root outside a hall).
    const me = data?.ok && data.user ? { ...data.user, hall: data.hall || null } : null;
    if (me?.preferences) applyAppearance(me.preferences);
    return { me, connectionFailed: false };
  } catch (err) {
    return { me: null, connectionFailed: isConnectionFailure(err) };
  }
}

export async function getMe() {
  return (await getMeChecked()).me;
}

export async function logout() {
  // Stop phone notifications for this device while the session still works,
  // so a shared device does not keep receiving them. Capped at 3 s.
  try {
    await Promise.race([unsubscribeDevice(), new Promise((resolve) => setTimeout(resolve, 3000))]);
  } catch {}
  // No answer from the server: the sign-out is remembered and finished later,
  // and the session is not brought back meanwhile (utils/pendingSignOut.js).
  let reached = false;
  try {
    await api.post("/auth/logout", {});
    reached = true;
  } catch (err) {
    reached = signOutReached(err?.response?.status || 0);
  }
  await clearApiCache();
  clearAccessRefresh();
  setAuthTokens(null);
  clearStorageKeepingAppearance();
  hallChoice.leave(); // the next one signed in on this tab starts with no hall
  if (!reached) markSignOutPending();
  localStorage.setItem("LOGOUT_BROADCAST", String(Date.now()));
  window.location.assign("/login");
}

// The new session the server returns replaces this one (other devices are
// signed out). Throws with the server's error code on .code.
export async function changePassword(currentPassword, newPassword) {
  let data;
  try {
    ({ data } = await api.post("/auth/change-password", { currentPassword, newPassword }));
  } catch (err) {
    const status = err?.response?.status;
    const code = status === 401 ? "EXPIRED" : status === 429 ? "RATE_LIMITED" : err?.response?.data?.code || "generic";
    throw Object.assign(new Error(code), { code });
  }
  if (!data?.ok) throw Object.assign(new Error("generic"), { code: data?.code || "generic" });
  if (data.accessToken) {
    setAuthTokens(data.accessToken, data.accessExpMs);
    scheduleAccessRefresh(data.accessToken);
  }
  return { ok: true };
}

// The server answers the same for any address; { ok, message } or { ok: false, code, message }.
const answer = async (path, body) => {
  try {
    const { data } = await publicApi.post(path, body);
    return { ok: true, message: data?.message || "" };
  } catch (err) {
    const data = err?.response?.data || {};
    return { ok: false, code: data.code || (err?.response ? "generic" : "NETWORK"), message: data.message || "" };
  }
};

export const forgotPassword = (email) => answer("/auth/forgot-password", { email });
export const resetPassword = (email, code, password) => answer("/auth/reset-password", { email, code, password });

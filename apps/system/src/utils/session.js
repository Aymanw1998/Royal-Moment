// Who is signed in on this device, for the pages to show (the server checks
// every request; nothing here grants anything). Saved on sign-in and after
// every /auth/me check, so a session restored from the refresh cookie gets it back.
const KEYS = { id: "user_id", tz: "user_tz", name: "user_name" };

const read = (key) => {
  if (typeof window === "undefined") return "";
  try { return window.localStorage.getItem(key) || ""; } catch { return ""; }
};

export function rememberSessionUser(user) {
  if (!user) return;
  const id = user.id || user._id;
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  try {
    if (id) window.localStorage.setItem(KEYS.id, String(id));
    if (user.tz) window.localStorage.setItem(KEYS.tz, String(user.tz));
    if (name) window.localStorage.setItem(KEYS.name, name);
    window.dispatchEvent(new Event("session-user"));
  } catch { /* blocked storage */ }
}

export function forgetSessionUser() {
  try { Object.values(KEYS).forEach((key) => window.localStorage.removeItem(key)); } catch { /* blocked storage */ }
}

export const getStoredUserId = () => read(KEYS.id);
export const getStoredUserTz = () => read(KEYS.tz);
export const getStoredUserName = () => read(KEYS.name);

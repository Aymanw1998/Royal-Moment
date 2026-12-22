// Who is signed in on this device, for the pages to show (the server checks
// every request; nothing here grants anything). Saved on sign-in and after
// every /auth/me check, so a session restored from the refresh cookie gets it back.
// role and root only shape the menu and the pages shown; hall: the user's own
// hall (for the top bar), as the server last said.
const KEYS = { id: "user_id", tz: "user_tz", name: "user_name", role: "user_role", root: "user_root", hall: "user_hall" };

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
    if (user.root !== undefined) window.localStorage.setItem(KEYS.root, user.root === true ? "1" : "");
    if (user.role !== undefined) window.localStorage.setItem(KEYS.role, String(user.role || ""));
    if (user.hall !== undefined) window.localStorage.setItem(KEYS.hall, user.hall ? JSON.stringify(user.hall) : "");
    window.dispatchEvent(new Event("session-user"));
  } catch { /* blocked storage */ }
}

// Someone signed in on this device (an access token or a remembered user):
// only then is the refresh cookie worth trying. Signing out clears both.
export const signedInHereBefore = () =>
  Boolean(read("accessToken") || Object.values(KEYS).some((key) => read(key)));

export function forgetSessionUser() {
  try { Object.values(KEYS).forEach((key) => window.localStorage.removeItem(key)); } catch { /* blocked storage */ }
}

export const getStoredUserId = () => read(KEYS.id);
export const getStoredUserTz = () => read(KEYS.tz);
export const getStoredUserName = () => read(KEYS.name);
export const isStoredRoot = () => read(KEYS.root) === "1";
export const getStoredRole = () => read(KEYS.role);
export const getStoredHall = () => { try { return JSON.parse(read(KEYS.hall) || "null"); } catch { return null; } };

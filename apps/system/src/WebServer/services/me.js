// The signed-in user's own choices (server: /api/me).
import api from "./api";
import { call } from "./serviceError";

const failure = (err, fallback) => new Error(err?.response?.data?.message || fallback);

// -> the preferences as the server kept them (normalized).
export async function savePreferences(preferences) {
  const { data } = await api.put("/me/preferences", preferences);
  return data.preferences;
}

// { push?, email? } -> { push, email }. Rejects with the server's Hebrew message.
export async function saveNotify(notify) {
  try {
    const { data } = await api.put("/me/notify", notify);
    return data.notify;
  } catch (err) {
    throw failure(err, "לא הצלחנו לשמור. נסו שוב");
  }
}

// The user's own details (not the ID) -> the details as saved. Rejects with the
// server's Hebrew message and the field it names.
export const saveProfile = (profile) => call(() => api.put("/me/profile", profile)).then((data) => data.user);

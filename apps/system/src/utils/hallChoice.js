// The hall root is working in, in this browser tab only (sessionStorage): root
// can keep two halls open in two tabs. Hall users never set it (their hall is
// the server's to know). Changes are announced with the "hall-choice" event.
const KEY = "hall_choice";

const read = () => {
  try { return JSON.parse(window.sessionStorage.getItem(KEY) || "null"); } catch { return null; }
};
const announce = () => { try { window.dispatchEvent(new Event("hall-choice")); } catch { /* no window */ } };

export const hallChoice = {
  get: () => String(read()?.id || ""),
  name: () => String(read()?.name || ""),
  enter(id, name) {
    try { window.sessionStorage.setItem(KEY, JSON.stringify({ id: String(id), name: String(name || "") })); } catch { /* blocked storage */ }
    announce();
  },
  leave() {
    try { window.sessionStorage.removeItem(KEY); } catch { /* blocked storage */ }
    announce();
  },
};

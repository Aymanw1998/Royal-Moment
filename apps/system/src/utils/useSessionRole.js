// Who the signed-in user is to the screens, kept current: { root, role, hallId, hallName }.
// hallId/hallName: root's chosen hall (this tab), or the user's own hall.
import { useEffect, useState } from "react";
import { getStoredHall, getStoredRole, isStoredRoot } from "./session";
import { hallChoice } from "./hallChoice";

export function readSessionRole() {
  const root = isStoredRoot();
  const own = getStoredHall();
  return {
    root,
    role: getStoredRole(),
    hallId: root ? hallChoice.get() : String(own?.id || ""),
    hallName: root ? hallChoice.name() : String(own?.name || ""),
    hall: root ? null : own,
  };
}

export function useSessionRole() {
  const [state, setState] = useState(readSessionRole);
  useEffect(() => {
    const update = () => setState(readSessionRole());
    window.addEventListener("session-user", update);
    window.addEventListener("hall-choice", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("session-user", update);
      window.removeEventListener("hall-choice", update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return state;
}

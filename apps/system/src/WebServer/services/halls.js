// Root's halls (server: /api/halls) and the hall in effect (/api/hall).
// A refusal rejects with { message, part, field, code } (serviceError).
import api from "./api";
import { call } from "./serviceError";
import { hallChoice } from "../../utils/hallChoice";
import { clearApiCache } from "../../pwa/clearApiCache";
import { clearTraffic } from "./traffic";

// The header that names root's hall on every request (api.jsx adds it).
export const hallHeader = () => (hallChoice.get() ? { "X-Hall-Id": hallChoice.get() } : {});

export const listHalls = async () => (await call(() => api.get("/halls"))).halls;
export const createHall = async (input) => (await call(() => api.post("/halls", input))).hall;
export const setHallActive = async (id, active) => (await call(() => api.patch(`/halls/${encodeURIComponent(id)}`, { active }))).hall;
export const addManager = async (id, manager) => (await call(() => api.post(`/halls/${encodeURIComponent(id)}/manager`, manager))).manager;

// Entering or leaving a hall: nothing kept from the hall before is shown in the next.
const forget = () => { clearTraffic(); clearApiCache(); };
export function enterHall(hall) { forget(); hallChoice.enter(hall.id, hall.name); }
export function leaveHall() { forget(); hallChoice.leave(); }

// The hall in effect: its details and logo (any of its users, and root inside it).
export const getHall = async () => (await call(() => api.get("/hall"))).hall;
export const saveHall = async (details) => (await call(() => api.put("/hall", details))).hall;
export const uploadLogo = async (file) => (await call(() => api.put("/hall/logo", file, { headers: { "Content-Type": file.type } }))).hall;
export const removeLogo = async () => (await call(() => api.delete("/hall/logo"))).hall;
// The logo for an <img>: it needs the sign-in, so it comes as a blob URL ("" when there is none).
// The address names the hall and the version: two halls' first logos are both
// version 1, and the browser keeps a logo by its address.
export async function logoUrl(hall) {
  try {
    const query = `h=${encodeURIComponent(hall?.id || "")}&v=${encodeURIComponent(hall?.logoVersion || 0)}`;
    const { data } = await api.get(`/hall/logo?${query}`, { responseType: "blob" });
    return URL.createObjectURL(data);
  } catch {
    return "";
  }
}
export const MAX_LOGO_BYTES = 1024 * 1024;

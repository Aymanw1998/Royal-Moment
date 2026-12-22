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

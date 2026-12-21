// The business settings (server: /api/settings). A refusal rejects with
// { message, field, code } (serviceError).
import api from "./api";
import { call } from "./serviceError";

export const getSettings = async () => (await call(() => api.get("/settings"))).settings;
export const saveSettings = async (patch) => (await call(() => api.put("/settings", patch))).settings;

// The recycle bin of the hall in effect (server: /api/trash).
import api from "./api";
import { call } from "./serviceError";

export const listTrash = async () => (await call(() => api.get("/trash"))).items;
export const restoreTrash = (id) => call(() => api.post(`/trash/${encodeURIComponent(id)}/restore`));
export const purgeTrash = (id) => call(() => api.delete(`/trash/${encodeURIComponent(id)}`));

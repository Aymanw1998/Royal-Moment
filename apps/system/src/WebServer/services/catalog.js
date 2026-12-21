// The catalogs (server: /api/food-items, /api/tables). Prices in agorot.
// A refusal rejects with { message, field, code, status } (serviceError).
import api from "./api";
import { call } from "./serviceError";

export function catalogApi(path) {
  return {
    list: async () => (await call(() => api.get(path))).items,
    get: async (id) => (await call(() => api.get(`${path}/${id}`))).item,
    create: async (body) => (await call(() => api.post(path, body))).item,
    update: async (id, body) => (await call(() => api.put(`${path}/${id}`, body))).item,
    remove: async (id) => { await call(() => api.delete(`${path}/${id}`)); },
  };
}

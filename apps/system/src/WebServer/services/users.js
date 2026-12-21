// User management (server: /api/users). A refusal rejects with
// { message, field, code } (serviceError).
import api from "./api";
import { call } from "./serviceError";

export const listUsers = async () => (await call(() => api.get("/users"))).users;
export const createUser = async (user) => (await call(() => api.post("/users", user))).user;
export const updateUser = async (id, patch) => (await call(() => api.put(`/users/${encodeURIComponent(id)}`, patch))).user;
export const setUserPassword = async (id, password) => call(() => api.put(`/users/${encodeURIComponent(id)}/password`, { password }));

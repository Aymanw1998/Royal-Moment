// The sign-in history of every user, for root (server: /api/logins).
import api from "./api";
import { call } from "./serviceError";

export const listLogins = (params) => call(() => api.get("/logins", { params }));

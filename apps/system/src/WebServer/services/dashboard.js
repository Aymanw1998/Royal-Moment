// The home page's data: GET /api/dashboard?month=YYYY-MM.
import api from "./api";
import { call } from "./serviceError";

export const getDashboard = async (month) =>
  (await call(() => api.get("/dashboard", { params: month ? { month } : {} }))).dashboard;

// The hall's report for a period (server: /api/reports), at the address with money.
import api from "./api";
import { call } from "./serviceError";
import { getFile } from "./files";

export const getReport = async (period) => (await call(() => api.get("/reports", { params: period }))).report;
export const getReportExcel = async (period) => (await getFile("/reports/excel", period)).blob;

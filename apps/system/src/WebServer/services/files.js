// A file from the server (a PDF, an Excel file): { blob, headers }. A refusal
// comes back as JSON inside a Blob: read here for its Hebrew message.
import api from "./api";
import { serviceError } from "./serviceError";

export async function getFile(url, params) {
  try {
    const res = await api.get(url, { responseType: "blob", params });
    return { blob: res.data, headers: res.headers || {} };
  } catch (err) {
    const data = err?.response?.data;
    if (data && typeof data.text === "function") {
      try { err.response.data = JSON.parse(await data.text()); } catch { err.response.data = {}; }
    }
    throw serviceError(err);
  }
}

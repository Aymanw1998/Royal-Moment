import api from "./api";
import { savePreferences, saveNotify } from "./me";

jest.mock("./api", () => ({ __esModule: true, default: { put: jest.fn() } }));

test("savePreferences puts them and returns what the server kept", async () => {
  api.put.mockResolvedValue({ data: { ok: true, preferences: { preset: "black-gold" } } });
  await expect(savePreferences({ preset: "black-gold", x: 1 })).resolves.toEqual({ preset: "black-gold" });
  expect(api.put).toHaveBeenCalledWith("/me/preferences", { preset: "black-gold", x: 1 });
});

test("saveNotify returns the switches; a refusal rejects with the server's message", async () => {
  api.put.mockResolvedValueOnce({ data: { ok: true, notify: { push: true, email: false } } });
  await expect(saveNotify({ push: true })).resolves.toEqual({ push: true, email: false });
  api.put.mockRejectedValueOnce({ response: { data: { ok: false, message: "כדי לקבל התראות באימייל יש להוסיף כתובת אימייל" } } });
  await expect(saveNotify({ email: true })).rejects.toThrow("כדי לקבל התראות באימייל יש להוסיף כתובת אימייל");
});

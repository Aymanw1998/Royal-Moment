import api from "./api";
import { getSettings, saveSettings } from "./settings";
import { listUsers, createUser, updateUser, setUserPassword } from "./users";

jest.mock("./api", () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn(), post: jest.fn() } }));
beforeEach(() => jest.resetAllMocks());

const refusal = (status, data) => Object.assign(new Error("x"), { response: { status, data } });

test("settings: read and save", async () => {
  api.get.mockResolvedValue({ data: { ok: true, settings: { vat: { rate: 18 } } } });
  await expect(getSettings()).resolves.toEqual({ vat: { rate: 18 } });
  expect(api.get).toHaveBeenCalledWith("/settings");
  api.put.mockResolvedValue({ data: { ok: true, settings: { vat: { rate: 17 } } } });
  await expect(saveSettings({ vat: { rate: 17 } })).resolves.toEqual({ vat: { rate: 17 } });
  expect(api.put).toHaveBeenCalledWith("/settings", { vat: { rate: 17 } });
});

test("a refusal rejects with the server's field and Hebrew message", async () => {
  api.put.mockRejectedValue(refusal(400, { ok: false, code: "INVALID", field: "vat.rate", message: "שיעור המע\"מ צריך להיות מספר בין 0 ל-100" }));
  await expect(saveSettings({ vat: { rate: 120 } })).rejects.toMatchObject({ field: "vat.rate", code: "INVALID", message: "שיעור המע\"מ צריך להיות מספר בין 0 ל-100" });
  api.post.mockRejectedValue(new Error("Network Error"));
  await expect(createUser({})).rejects.toMatchObject({ message: "אין חיבור לשרת. נסו שוב" });
});

test("users: list, create, edit and set a password", async () => {
  api.get.mockResolvedValue({ data: { ok: true, users: [{ id: "1" }] } });
  await expect(listUsers()).resolves.toEqual([{ id: "1" }]);
  api.post.mockResolvedValue({ data: { ok: true, user: { id: "2" } } });
  await expect(createUser({ firstName: "א" })).resolves.toEqual({ id: "2" });
  expect(api.post).toHaveBeenCalledWith("/users", { firstName: "א" });
  api.put.mockResolvedValue({ data: { ok: true, user: { id: "2", active: false } } });
  await expect(updateUser("2", { active: false })).resolves.toEqual({ id: "2", active: false });
  expect(api.put).toHaveBeenCalledWith("/users/2", { active: false });
  api.put.mockResolvedValue({ data: { ok: true } });
  await setUserPassword("2", "Strong-Pass-1");
  expect(api.put).toHaveBeenCalledWith("/users/2/password", { password: "Strong-Pass-1" });
});

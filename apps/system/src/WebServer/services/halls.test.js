jest.mock("./api", () => ({ __esModule: true, default: { get: jest.fn() } }));
const api = require("./api").default;
const { logoUrl } = require("./halls");

test("the logo's address names the hall and its version, so one hall's cached logo is never another's", async () => {
  global.URL.createObjectURL = jest.fn(() => "blob:x");
  api.get.mockResolvedValue({ data: new Blob(["x"]) });
  expect(await logoUrl({ id: "a1", logoVersion: 1 })).toBe("blob:x");
  expect(api.get).toHaveBeenCalledWith("/hall/logo?h=a1&v=1", { responseType: "blob" });
});

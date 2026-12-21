import { I18nProvider } from "../../i18n/I18nContext";
import { render, settle } from "../../testing/render";

jest.mock("../../WebServer/services/auth/fuctionsAuth", () => ({ getMe: jest.fn() }));
const { getMe } = require("../../WebServer/services/auth/fuctionsAuth");
const MyDetails = require("./MyDetails").default;

let view;
const open = async () => {
  view = await render(<I18nProvider><MyDetails /></I18nProvider>);
  await settle();
};
afterEach(async () => { await view.unmount(); });

test("all of the signed-in user's details, the ID included, to read only", async () => {
  getMe.mockResolvedValue({ firstName: "דנה", lastName: "כהן", tz: "123456782", phone: "0501234567", email: "dana@example.com",
    birth_date: "1990-05-01", gender: "נקבה", city: "חיפה", street: "" });
  await open();
  const rows = [...view.container.querySelectorAll("dl > div")].map((d) => [d.querySelector("dt").textContent, d.querySelector("dd").textContent]);
  expect(rows).toEqual([
    ["שם פרטי", "דנה"], ["שם משפחה", "כהן"], ["תעודת זהות", "123456782"], ["טלפון", "0501234567"], ["אימייל", "dana@example.com"],
    ["תאריך לידה", "01.05.1990"], ["מגדר", "נקבה"], ["עיר", "חיפה"], ["רחוב", "—"],
  ]);
  expect(view.container.querySelector("input, textarea, select, button")).toBeNull();
  expect(view.container.textContent).toContain("אי אפשר לשנות");
});

test("a failed load says so", async () => {
  getMe.mockResolvedValue(null);
  await open();
  expect(view.container.querySelector("[role=alert]").textContent).toBe("לא הצלחנו לטעון את הפרטים. נסו לרענן את הדף");
});

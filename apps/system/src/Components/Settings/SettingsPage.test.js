import { MemoryRouter } from "react-router-dom";
import { I18nProvider } from "../../i18n/I18nContext";
import { render } from "../../testing/render";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../Profile/ChangeOwnPassword", () => () => <form data-testid="change-password" />);
jest.mock("../Profile/PhoneNotifications", () => () => <div data-testid="phone-notifications" />);
jest.mock("./AppearanceSettings", () => () => <div data-testid="appearance" />);
const SettingsPage = require("./SettingsPage").default;

let view;
const open = async () => {
  view = await render(<I18nProvider><MemoryRouter><SettingsPage /></MemoryRouter></I18nProvider>);
  return (sel) => view.container.querySelector(sel);
};
beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.style.removeProperty("font-size");
});
afterEach(async () => { await view.unmount(); });

test("settings shows password, appearance and notifications sections", async () => {
  const q = await open();
  const headings = [...view.container.querySelectorAll("h2")].map((h) => h.textContent);
  expect(headings).toEqual(["שינוי סיסמה", "מראה", "התראות לטלפון"]);
  expect(q("[data-testid=change-password]")).not.toBeNull();
  expect(q("[data-testid=phone-notifications]")).not.toBeNull();
  expect(q("[data-testid=appearance]")).not.toBeNull();
});

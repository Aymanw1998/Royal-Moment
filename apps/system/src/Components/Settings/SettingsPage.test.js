import { MemoryRouter } from "react-router-dom";
import { I18nProvider } from "../../i18n/I18nContext";
import { render, click } from "../../testing/render";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../Profile/ChangeOwnPassword", () => () => <form data-testid="change-password" />);
jest.mock("../Profile/PhoneNotifications", () => () => <div data-testid="phone-notifications" />);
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
  expect(q("[role=radiogroup][aria-label='ערכת צבעים']")).not.toBeNull();
  expect(q("[role=radiogroup][aria-label='גודל טקסט']")).not.toBeNull();
});

test("text size choice is saved and applied", async () => {
  const q = await open();
  const options = [...q("[role=radiogroup][aria-label='גודל טקסט']").querySelectorAll("[role=radio]")];
  expect(options.map((o) => o.textContent)).toEqual(["רגיל", "גדול", "גדול מאוד"]);
  await click(options[2]);
  expect(window.localStorage.getItem("ui.textSize")).toBe("xlarge");
  expect(document.documentElement.style.getPropertyValue("font-size")).toBe("125%");
  expect(options[2].getAttribute("aria-checked")).toBe("true");
});

test("theme choice is saved", async () => {
  const q = await open();
  const dark = [...q("[role=radiogroup][aria-label='ערכת צבעים']").querySelectorAll("[role=radio]")].find((o) => o.textContent === "כהה");
  await click(dark);
  expect(window.localStorage.getItem("ui.theme")).toBe("dark");
  expect(document.documentElement.dataset.theme).toBe("dark");
});

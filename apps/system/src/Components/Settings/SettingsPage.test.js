import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, settle } from "../../testing/render";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../Profile/ChangeOwnPassword", () => () => <form data-testid="change-password" />);
jest.mock("../Profile/PhoneNotifications", () => () => <div data-testid="phone-notifications" />);
jest.mock("./NotifyChoices", () => () => <div data-testid="notify-choices" />);
jest.mock("./AppearanceSettings", () => () => <div data-testid="appearance" />);
jest.mock("./UsersSettings", () => ({ onDirty }) => (
  <div data-testid="users"><button type="button" onClick={() => onDirty(true)}>edit</button></div>
));
jest.mock("./BusinessSettings", () => ({ section, onDirty }) => (
  <div data-testid={`business-${section}`}><button type="button" onClick={() => onDirty(true)}>edit</button></div>
));
jest.mock("../Provides/confirmBus", () => ({ ask: jest.fn() }));
const { ask } = require("../Provides/confirmBus");
const SettingsPage = require("./SettingsPage").default;
const { getUnsavedChanges } = require("../../utils/unsavedChanges");

let view;
let location;
function Where() { location = useLocation(); return null; }
const open = async (path = "/settings") => {
  view = await render(
    <I18nProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/settings" element={<><SettingsPage /><Where /></>} /></Routes>
      </MemoryRouter>
    </I18nProvider>
  );
  return (sel) => view.container.querySelector(sel);
};
const tab = (name) => [...view.container.querySelectorAll("[role=tab]")].find((b) => b.textContent === name);
beforeEach(() => jest.resetAllMocks());
afterEach(async () => { await view.unmount(); });

test("the tabs, appearance first", async () => {
  const q = await open();
  expect([...view.container.querySelectorAll("[role=tab]")].map((b) => b.textContent))
    .toEqual(["עיצוב", "החשבון שלי", "משתמשים", "פרטי העסק", "כספים ותשלומים", "סוגי אירועים", "טקסטים למסמך", "תזכורות"]);
  expect(tab("עיצוב").getAttribute("aria-selected")).toBe("true");
  expect(q("[role=tabpanel] [data-testid=appearance]")).not.toBeNull();
});

test("a tab opens its part, and the address keeps it", async () => {
  const q = await open();
  await click(tab("משתמשים"));
  expect(q("[data-testid=users]")).not.toBeNull();
  expect(location.search).toBe("?tab=users");
  await click(tab("החשבון שלי"));
  expect(q("[data-testid=change-password]")).not.toBeNull();
  expect(q("[data-testid=notify-choices]")).not.toBeNull();
  expect(q("[data-testid=phone-notifications]")).not.toBeNull();
});

test("opening the page on a tab's address", async () => {
  const q = await open("/settings?tab=money");
  expect(q("[data-testid=business-money]")).not.toBeNull();
  expect(tab("כספים ותשלומים").getAttribute("aria-selected")).toBe("true");
});

test("leaving a tab with unsaved edits asks first", async () => {
  const q = await open("/settings?tab=business");
  await click(q("[data-testid=business-business] button"));
  ask.mockResolvedValueOnce(false);
  await click(tab("תזכורות"));
  await settle();
  expect(ask).toHaveBeenCalledWith("navigate");
  expect(q("[data-testid=business-business]")).not.toBeNull();
  ask.mockResolvedValueOnce(true);
  await click(tab("תזכורות"));
  await settle();
  expect(q("[data-testid=business-reminders]")).not.toBeNull();
});

test("unsaved edits are reported to the menu, and cleared when leaving the tab", async () => {
  const q = await open("/settings?tab=users");
  await click(q("[data-testid=users] button"));
  expect(getUnsavedChanges()).toBe(true);
  ask.mockResolvedValueOnce(true);
  await click(tab("עיצוב"));
  await settle();
  expect(getUnsavedChanges()).not.toBe(true);
});

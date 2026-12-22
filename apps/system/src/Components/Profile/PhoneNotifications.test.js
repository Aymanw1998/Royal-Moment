import PhoneNotifications from "./PhoneNotifications";
import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, settle } from "../../testing/render";
import * as optIn from "../../pwa/pushOptIn";

jest.mock("../../pwa/pushOptIn", () => ({
  getPushSettings: jest.fn(),
  setPushSettings: jest.fn(),
  isSubscribed: jest.fn(),
  needsHomeScreen: jest.fn(),
  pushSupported: jest.fn(),
  resyncDevice: jest.fn(),
  subscribeDevice: jest.fn(),
  unsubscribeDevice: jest.fn(),
}));
jest.mock("../../ALERT/SystemToasts.jsx", () => ({ toast: { success: jest.fn(), warn: jest.fn() } }));
const { toast } = require("../../ALERT/SystemToasts.jsx");

let view;
const q = (id) => view.container.querySelector(`[data-testid="${id}"]`);
async function open({ enabled = false, supported = true, homeScreen = false, mine = false } = {}) {
  optIn.getPushSettings.mockResolvedValue({ ok: true, enabled });
  optIn.isSubscribed.mockResolvedValue(mine);
  optIn.pushSupported.mockReturnValue(supported);
  optIn.needsHomeScreen.mockReturnValue(homeScreen);
  view = await render(<I18nProvider><PhoneNotifications /></I18nProvider>);
  await settle();
}
// The system switch is root's (a hall user gets only the device toggle).
beforeEach(() => { jest.clearAllMocks(); window.localStorage.setItem("user_root", "1"); });
afterEach(async () => { await view.unmount(); });

test("system off: the system switch shows, the device toggle does not", async () => {
  await open({ enabled: false });
  expect(q("push-system").checked).toBe(false);
  expect(q("push-mine")).toBeNull();
  expect(view.container.textContent).toContain("ההתראות לטלפון כבויות במערכת");
  expect(q("push-system").closest("label").textContent).toBe("שליחת התראות לטלפון מהמערכת (לכל המשתמשים)");
});

test("turning the system switch on sends a boolean and then offers the device toggle", async () => {
  await open({ enabled: false });
  optIn.setPushSettings.mockResolvedValue({ ok: true, enabled: true });
  await click(q("push-system"));
  await settle();
  expect(optIn.setPushSettings).toHaveBeenCalledWith(true);
  expect(q("push-mine")).not.toBeNull();
});

test("system on: the device toggle subscribes this device", async () => {
  await open({ enabled: true });
  optIn.subscribeDevice.mockResolvedValue({ ok: true });
  await click(q("push-mine"));
  await settle();
  expect(optIn.subscribeDevice).toHaveBeenCalledTimes(1);
  expect(q("push-mine").checked).toBe(true);
});

test("a refusal in the browser shows a Hebrew warning", async () => {
  await open({ enabled: true });
  optIn.subscribeDevice.mockResolvedValue({ ok: false, reason: "denied" });
  await click(q("push-mine"));
  await settle();
  expect(toast.warn).toHaveBeenCalledWith("ההתראות חסומות בהגדרות הדפדפן");
});

test("iPhone in the browser: a hint to add the app to the home screen instead of the toggle", async () => {
  await open({ enabled: true, supported: false, homeScreen: true });
  expect(q("push-mine")).toBeNull();
  expect(q("push-home-hint")).not.toBeNull();
});

test("a hall's user does not see the system-wide switch", async () => {
  window.localStorage.setItem("user_root", "");
  await open({ enabled: true });
  expect(q("push-system")).toBeNull();
});

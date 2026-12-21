import { I18nProvider } from "../../i18n/I18nContext";
import { render, click, settle } from "../../testing/render";
import { getMe } from "../../WebServer/services/auth/fuctionsAuth";
import { saveNotify } from "../../WebServer/services/me";
import NotifyChoices from "./NotifyChoices";

jest.mock("../../WebServer/services/auth/fuctionsAuth", () => ({ getMe: jest.fn() }));
jest.mock("../../WebServer/services/me", () => ({ saveNotify: jest.fn() }));

let view;
const open = async () => {
  view = await render(<I18nProvider><NotifyChoices /></I18nProvider>);
  await settle();
  return (sel) => view.container.querySelector(sel);
};
beforeEach(() => jest.resetAllMocks());
afterEach(async () => { await view.unmount(); });

test("shows the user's choices and saves a change", async () => {
  getMe.mockResolvedValue({ email: "d@example.com", notify: { push: true, email: false } });
  saveNotify.mockResolvedValue({ push: true, email: true });
  const q = await open();
  expect(q("input[name=notify-push]").checked).toBe(true);
  expect(q("input[name=notify-email]").checked).toBe(false);
  await click(q("input[name=notify-email]"));
  await settle();
  expect(saveNotify).toHaveBeenCalledWith({ email: true });
  expect(q("input[name=notify-email]").checked).toBe(true);
});

test("email without an address: disabled, with a hint; a refusal is shown", async () => {
  getMe.mockResolvedValue({ email: "", notify: { push: true, email: false } });
  const q = await open();
  expect(q("input[name=notify-email]").disabled).toBe(true);
  expect(view.container.textContent).toContain("כדי לקבל התראות באימייל יש להוסיף כתובת אימייל");
  saveNotify.mockRejectedValue(new Error("לא הצלחנו לשמור. נסו שוב"));
  await click(q("input[name=notify-push]"));
  await settle();
  expect(q("[role=alert]").textContent).toBe("לא הצלחנו לשמור. נסו שוב");
  expect(q("input[name=notify-push]").checked).toBe(true);
});

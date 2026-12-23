import { MemoryRouter } from "react-router-dom";
import { I18nProvider } from "../../../i18n/I18nContext";
import { render, typeInto, click, settle } from "../../../testing/render";
import ForgotPassword from "./ForgotPassword";

jest.mock("../../../WebServer/services/auth/fuctionsAuth", () => ({ forgotPassword: jest.fn(), resetPassword: jest.fn() }));
const { forgotPassword, resetPassword } = require("../../../WebServer/services/auth/fuctionsAuth");
jest.mock("react-router-dom", () => ({ ...jest.requireActual("react-router"), Link: ({ to, children, ...p }) => <a href={to} {...p}>{children}</a> }));

test("each step checks its fields before sending, all at once", async () => {
  const view = await render(<MemoryRouter><I18nProvider><ForgotPassword /></I18nProvider></MemoryRouter>);
  const q = (s) => view.container.querySelector(s);
  const send = async () => { await click(q("button[type=submit]")); await settle(); };
  await send();
  expect(q("#forgot-email-error").textContent).toBe("יש להזין כתובת אימייל");
  await typeInto(q("[name=email]"), "abc");
  expect(q("#forgot-email-error").textContent).toContain("כתובת האימייל אינה תקינה");
  expect(forgotPassword).not.toHaveBeenCalled();
  forgotPassword.mockResolvedValue({ ok: true, message: "נשלח" });
  await typeInto(q("[name=email]"), "a@b.co");
  await send();
  await typeInto(q("[name=code]"), "12");
  await typeInto(q("[name=password]"), "1234");
  await typeInto(q("[name=confirm]"), "12345");
  await send();
  expect(q("#forgot-code-error").textContent).toBe("הקוד צריך להכיל 6 ספרות");
  expect(q("#forgot-new-error").textContent).toBe("הסיסמה צריכה להכיל לפחות 8 תווים (הוזנו 4)");
  expect(q("#forgot-confirm-error").textContent).toBe("הסיסמאות אינן תואמות");
  expect(resetPassword).not.toHaveBeenCalled();
  resetPassword.mockResolvedValue({ ok: true });
  await typeInto(q("[name=code]"), "123456");
  await typeInto(q("[name=password]"), "Strong-Pass-1");
  await typeInto(q("[name=confirm]"), "Strong-Pass-1");
  await send();
  expect(resetPassword).toHaveBeenCalledWith("a@b.co", "123456", "Strong-Pass-1");
  await view.unmount();
});

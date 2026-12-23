import ChangeOwnPassword from "./ChangeOwnPassword";
import { I18nProvider } from "../../i18n/I18nContext";
import { render, typeInto, click, settle } from "../../testing/render";

jest.mock("../../WebServer/services/auth/fuctionsAuth", () => ({ changePassword: jest.fn() }));
jest.mock("../../ALERT/SystemToasts.jsx", () => ({ toast: { success: jest.fn(), warn: jest.fn(), error: jest.fn(), info: jest.fn() } }));
const { changePassword } = require("../../WebServer/services/auth/fuctionsAuth");
const { toast } = require("../../ALERT/SystemToasts.jsx");

let view;
const q = (sel) => view.container.querySelector(sel);
const fill = async (current, next, confirm = next) => {
  await typeInto(q("input[name=currentPassword]"), current);
  await typeInto(q("input[name=newPassword]"), next);
  await typeInto(q("input[name=confirmPassword]"), confirm);
};
beforeEach(async () => {
  jest.clearAllMocks();
  view = await render(<I18nProvider><ChangeOwnPassword /></I18nProvider>);
});
afterEach(async () => { await view.unmount(); });

test("a valid change is sent, the form empties and a Hebrew success shows", async () => {
  changePassword.mockResolvedValue({ ok: true });
  await fill("old-pass-1", "brand-new-9");
  await click(q("button[type=submit]"));
  await settle();
  expect(changePassword).toHaveBeenCalledWith("old-pass-1", "brand-new-9");
  expect(q("input[name=newPassword]").value).toBe("");
  expect(toast.success).toHaveBeenCalledWith("הסיסמה שונתה. שאר המכשירים נותקו");
});

test("a mismatch is caught before sending", async () => {
  await fill("old-pass-1", "brand-new-9", "other-pass-9");
  await click(q("button[type=submit]"));
  expect(changePassword).not.toHaveBeenCalled();
  expect(q("#own-confirmPassword-error").textContent).toBe("הסיסמאות אינן תואמות");
});

test("an empty form: every field says what is missing", async () => {
  await click(q("button[type=submit]"));
  expect([...view.container.querySelectorAll("[id$=-error]")].map((e) => e.textContent)).toEqual(["יש להזין את הסיסמה הנוכחית", "יש להזין סיסמה", "יש להזין את הסיסמה החדשה שוב"]);
});

test("the server's refusal is shown in Hebrew", async () => {
  changePassword.mockRejectedValue(Object.assign(new Error("WRONG_PASSWORD"), { code: "WRONG_PASSWORD" }));
  await fill("bad-pass-1", "brand-new-9");
  await click(q("button[type=submit]"));
  await settle();
  expect(q("#own-currentPassword-error").textContent).toBe("הסיסמה הנוכחית שגויה");
});

test("cancel is off while the form is empty, and empties a filled form without sending", async () => {
  const cancel = q("button[data-action=cancel]");
  expect(cancel.disabled).toBe(true);
  expect(cancel.textContent).toBe("ביטול");
  await fill("old-pass-1", "brand-new-9");
  expect(cancel.disabled).toBe(false);
  await click(cancel);
  ["currentPassword", "newPassword", "confirmPassword"].forEach((n) => expect(q(`input[name=${n}]`).value).toBe(""));
  expect(changePassword).not.toHaveBeenCalled();
});

test("every password field has its own eye", async () => {
  const { render: r } = require("../../testing/render");
  const { I18nProvider } = require("../../i18n/I18nContext");
  const ChangeOwnPassword = require("./ChangeOwnPassword").default;
  const v = await r(<I18nProvider><ChangeOwnPassword /></I18nProvider>);
  const ids = [...v.container.querySelectorAll("input")].map((i) => i.id);
  expect(ids.length).toBe(3);
  for (const id of ids) expect(v.container.querySelector(`button[aria-controls="${id}"]`)).not.toBeNull();
  await v.unmount();
});

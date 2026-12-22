import { render, click } from "../../testing/render";
import { I18nProvider } from "../../i18n/I18nContext";
import PasswordInput from "./PasswordInput";

test("a password field with its own show/hide button", async () => {
  const view = await render(<I18nProvider><PasswordInput id="p" value="Secret-1" onChange={() => {}} /></I18nProvider>);
  const input = view.container.querySelector("#p");
  const eye = view.container.querySelector("button[aria-controls=p]");
  expect(input.type).toBe("password");
  expect(eye.getAttribute("aria-label")).toBe("הצגת הסיסמה");
  await click(eye);
  expect(input.type).toBe("text");
  expect(eye.getAttribute("aria-pressed")).toBe("true");
  expect(eye.getAttribute("aria-label")).toBe("הסתרת הסיסמה");
  await click(eye);
  expect(input.type).toBe("password");
  await view.unmount();
});

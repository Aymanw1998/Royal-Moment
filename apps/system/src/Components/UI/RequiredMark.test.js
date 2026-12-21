import RequiredMark from "./RequiredMark";
import ChangeOwnPassword from "../Profile/ChangeOwnPassword";
import { I18nProvider } from "../../i18n/I18nContext";
import { render } from "../../testing/render";

jest.mock("../../WebServer/services/auth/fuctionsAuth", () => ({ changePassword: jest.fn() }));

test("the mark is a star that screen readers skip", async () => {
  const view = await render(<label>שם<RequiredMark /></label>);
  const star = view.container.querySelector("span");
  expect(star.textContent.trim()).toBe("*");
  expect(star.getAttribute("aria-hidden")).toBe("true");
  await view.unmount();
});

test("every field of the own-password form is marked required", async () => {
  const view = await render(<I18nProvider><ChangeOwnPassword /></I18nProvider>);
  const labels = [...view.container.querySelectorAll("label")];
  expect(labels).toHaveLength(3);
  labels.forEach((label) => expect(label.querySelector('span[aria-hidden="true"]')).not.toBeNull());
  await view.unmount();
});

import { MemoryRouter, Route, Routes } from "react-router-dom";
import { I18nProvider } from "../../../i18n/I18nContext";
import { render, typeInto, click, settle } from "../../../testing/render";

jest.mock("react-router-dom", () => jest.requireActual("react-router"));
jest.mock("../../../WebServer/services/auth/fuctionsAuth", () => ({ login: jest.fn() }));
const { login } = require("../../../WebServer/services/auth/fuctionsAuth");
const LoginPage = require("./LoginPage").default;

let view;
const open = async () => {
  view = await render(
    <I18nProvider>
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<p>home</p>} />
          <Route path="/forgot-password" element={<p>forgot</p>} />
        </Routes>
      </MemoryRouter>
    </I18nProvider>
  );
  const q = (sel) => view.container.querySelector(sel);
  return { q, text: () => view.container.textContent };
};
const submit = async (q) => {
  await typeInto(q("input[name=tz]"), "123456782");
  await typeInto(q("input[name=password]"), "Correct-Horse-1");
  await click(q("button[type=submit]"));
  await settle();
};

beforeEach(() => jest.clearAllMocks());
afterEach(async () => { await view.unmount(); });

test("login posts the ID number and the password, and goes to /", async () => {
  login.mockResolvedValue({ id: "u1" });
  const { q, text } = await open();
  expect(q("label[for=login-identifier]").textContent).toBe("תעודת זהות");
  expect(q("label[for=login-password]").textContent).toContain("סיסמה");
  await submit(q);
  expect(login).toHaveBeenCalledWith("123456782", "Correct-Horse-1");
  expect(text()).toBe("home");
});

test("login shows the server's Hebrew error", async () => {
  login.mockRejectedValue({ response: { status: 401, data: { code: "BAD_CREDENTIALS", message: "פרטי ההתחברות שגויים" } } });
  const { q, text } = await open();
  await submit(q);
  expect(q("[role=alert]").textContent).toBe("פרטי ההתחברות שגויים");
  expect(text()).not.toBe("home");
});

test("no connection shows a Hebrew message, not a technical one", async () => {
  login.mockRejectedValue(new Error("Network Error"));
  const { q } = await open();
  await submit(q);
  expect(q("[role=alert]").textContent).toBe("אין חיבור לשרת. בדקו את החיבור ונסו שוב");
});

test("password visibility toggles", async () => {
  const { q } = await open();
  const field = q("input[name=password]");
  const toggle = q("button[aria-controls=login-password]");
  expect(field.type).toBe("password");
  expect(toggle.getAttribute("aria-label")).toBe("הצגת הסיסמה");
  await click(toggle);
  expect(field.type).toBe("text");
  expect(toggle.getAttribute("aria-label")).toBe("הסתרת הסיסמה");
  await click(toggle);
  expect(field.type).toBe("password");
});

test("forgot password link goes to /forgot-password", async () => {
  const { q, text } = await open();
  await click(q("a[href='/forgot-password']"));
  expect(text()).toBe("forgot");
});

test("the sign-in page shows the logo", async () => {
  const { q } = await open();
  expect(q("img[alt='ROYAL MOMENT']")).not.toBeNull();
});

test("an empty sign-in says what is missing at each field; an ID number that is not digits too", async () => {
  const { q } = await open();
  await click(q("button[type=submit]"));
  expect(q("#login-identifier-error").textContent).toBe("יש להזין מספר תעודת זהות");
  expect(q("#login-password-error").textContent).toBe("יש להזין סיסמה");
  await typeInto(q("input[name=tz]"), "abc");
  expect(q("#login-identifier-error").textContent).toBe("מספר תעודת הזהות צריך להכיל 5 עד 9 ספרות");
  expect(login).not.toHaveBeenCalled();
});

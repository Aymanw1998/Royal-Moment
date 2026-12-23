import { I18nProvider } from "../../i18n/I18nContext";
import { render, settle, typeInto, click, byText } from "../../testing/render";

jest.mock("../../WebServer/services/auth/fuctionsAuth", () => ({ getMe: jest.fn() }));
jest.mock("../../WebServer/services/me", () => ({ saveProfile: jest.fn() }));
const { getMe } = require("../../WebServer/services/auth/fuctionsAuth");
const { saveProfile } = require("../../WebServer/services/me");
const MyDetails = require("./MyDetails").default;

const ME = { firstName: "דנה", lastName: "כהן", tz: "123456782", phone: "+972501234567", email: "dana@example.com",
  birth_date: "1990-05-01", gender: "נקבה", city: "חיפה", street: "" };
let view;
const q = (sel) => view.container.querySelector(sel);
const open = async () => {
  view = await render(<I18nProvider><MyDetails /></I18nProvider>);
  await settle();
};
beforeEach(() => { getMe.mockResolvedValue({ ...ME }); });
afterEach(async () => { await view.unmount(); jest.clearAllMocks(); });

test("one field under the other: the ID first and locked, the rest to edit", async () => {
  await open();
  const labels = [...view.container.querySelectorAll("label")].map((l) => l.childNodes[0].textContent);
  expect(labels).toEqual(["תעודת זהות", "שם פרטי *", "שם משפחה *", "טלפון", "אימייל", "תאריך לידה", "מגדר", "עיר", "רחוב"]);
  const tz = q("input[name=tz]");
  expect(tz.value).toBe("123456782");
  expect(tz.readOnly).toBe(true);
  expect(tz.closest("label").textContent).toContain("לא ניתן לשנות");
  expect(q("input[name=firstName]").value).toBe("דנה");
  expect(q("input[name=birth_date]").value).toBe("1990-05-01");
  expect(q("input[name=firstName]").readOnly).toBe(false);
});

test("edit and save: only the details are sent, never the ID; a refusal shows next to its field", async () => {
  await open();
  await typeInto(q("input[name=city]"), "תל אביב");
  saveProfile.mockResolvedValueOnce({ ...ME, city: "תל אביב" });
  await click(byText(view.container, "שמירה"));
  await settle();
  const sent = saveProfile.mock.calls[0][0];
  expect(sent.city).toBe("תל אביב");
  expect("tz" in sent).toBe(false);
  expect(view.container.textContent).toContain("נשמר");

  // A phone that is not an Israeli mobile is caught here, before sending.
  const calls = saveProfile.mock.calls.length;
  await typeInto(q("input[name=phone]"), "123");
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(saveProfile.mock.calls.length).toBe(calls);
  expect(q("input[name=phone]").getAttribute("aria-invalid")).toBe("true");
  expect(q("input[name=phone]").closest("label").textContent).toContain("יש להזין מספר נייד ישראלי, למשל 050-123-4567");
  // The server's own refusal still shows next to its field.
  await typeInto(q("input[name=phone]"), "0509999999");
  saveProfile.mockRejectedValueOnce(Object.assign(new Error("מספר הטלפון כבר רשום"), { field: "phone" }));
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(q("input[name=phone]").closest("label").textContent).toContain("מספר הטלפון כבר רשום");
});

test("a failed load says so", async () => {
  getMe.mockResolvedValue(null);
  await open();
  expect(q("[role=alert]").textContent).toBe("לא הצלחנו לטעון את הפרטים. נסו לרענן את הדף");
});

test("a full name is required, and a wrong email is shown with it", async () => {
  await open();
  await typeInto(q("input[name=lastName]"), " ");
  await typeInto(q("input[name=email]"), "abc");
  await click(byText(view.container, "שמירה"));
  await settle();
  expect(q("#me-lastName-error").textContent).toBe("יש להזין שם משפחה");
  expect(q("#me-email-error").textContent).toContain("כתובת האימייל אינה תקינה");
});

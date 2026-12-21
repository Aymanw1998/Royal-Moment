import { I18nProvider, useI18n, t as translate } from "./I18nContext";
import { render } from "../testing/render";

function Probe({ k, vars }) {
  const { t, lang, dir } = useI18n();
  return <p data-lang={lang} data-dir={dir}>{t(k, vars)}</p>;
}

test("t returns the Hebrew string and sets html lang/dir", async () => {
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
  const view = await render(<I18nProvider><Probe k="auth.login.submit" /></I18nProvider>);
  const p = view.container.querySelector("p");
  expect(p.textContent).toBe("כניסה");
  expect(p.dataset.lang).toBe("he");
  expect(p.dataset.dir).toBe("rtl");
  expect(document.documentElement.lang).toBe("he");
  expect(document.documentElement.dir).toBe("rtl");
  await view.unmount();
});

test("t returns the key for a missing string", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  const view = await render(<I18nProvider><Probe k="auth.no.such.key" /></I18nProvider>);
  expect(view.container.querySelector("p").textContent).toBe("auth.no.such.key");
  warn.mockRestore();
  await view.unmount();
});

test("t fills {name} placeholders from vars", () => {
  expect(translate("common.greeting", { name: "דנה" })).toBe("שלום, דנה");
});

test("the strings contain no Arabic letters", () => {
  const areas = ["common", "auth", "settings"].map((a) => require(`./strings/${a}.he.js`).default);
  const all = JSON.stringify(areas);
  expect(/[\u0600-\u06FF]/.test(all)).toBe(false);
});

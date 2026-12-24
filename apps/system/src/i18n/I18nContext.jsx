// The app is Hebrew only and right to left.
//   t("<area>.<key>", vars?) -> the string from strings/<area>.he.js, with
//   {name} placeholders filled from vars. A missing key returns the key itself
//   (and warns in development), so a gap shows on screen instead of breaking it.
// t is also exported for code outside React (services, toasts).
import { createContext, useContext, useEffect } from "react";

import common from "./strings/common.he";
import auth from "./strings/auth.he";
import settings from "./strings/settings.he";
import locks from "./strings/locks.he";
import app from "./strings/app.he";
import home from "./strings/home.he";
import catalog from "./strings/catalog.he";
import halls from "./strings/halls.he";
import trash from "./strings/trash.he";
import logins from "./strings/logins.he";

const dictionary = { common, auth, settings, locks, app, home, catalog, halls, trash, logins };

const readPath = (key) => String(key).split(".").reduce(
  (value, part) => (value && Object.prototype.hasOwnProperty.call(value, part) ? value[part] : undefined),
  dictionary,
);

export function t(key, vars) {
  const found = readPath(key);
  if (typeof found !== "string") {
    if (process.env.NODE_ENV !== "production") console.warn(`Missing string: ${key}`);
    return String(key);
  }
  if (!vars) return found;
  return found.replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined || vars[name] === null ? match : String(vars[name])));
}

const value = { t, lang: "he", dir: "rtl" };
const I18nContext = createContext(value);

export function I18nProvider({ children }) {
  useEffect(() => {
    document.documentElement.lang = "he";
    document.documentElement.dir = "rtl";
  }, []);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import AppChrome, { canApplySystemUpdate } from "./AppChrome";
import { setUnsavedChanges } from "../utils/unsavedChanges";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const OFFLINE = "אין חיבור לאינטרנט. מה שכבר נטען עדיין זמין";

test("unreported edit pages and public forms wait even for photo-only work", () => {
  const path = window.location.pathname;
  const form = document.createElement("input"); document.body.appendChild(form);
  setUnsavedChanges(null);
  for (const route of ["/events/new", "/events/one/edit", "/login", "/forgot-password"]) {
    window.history.replaceState({}, "", route); expect(canApplySystemUpdate()).toBe(false);
  }
  window.history.replaceState({}, "", "/dashboard"); setUnsavedChanges(true);
  expect(canApplySystemUpdate()).toBe(false);
  setUnsavedChanges(false); expect(canApplySystemUpdate()).toBe(true);
  setUnsavedChanges(null); form.remove(); window.history.replaceState({}, "", path);
});

test("offline bar follows the offline and online events", () => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => { root.render(<AppChrome />); });
  expect(host.textContent).not.toContain(OFFLINE);
  act(() => { window.dispatchEvent(new Event("offline")); });
  expect(host.textContent).toContain(OFFLINE);
  act(() => { window.dispatchEvent(new Event("online")); });
  expect(host.textContent).not.toContain(OFFLINE);
  act(() => { root.unmount(); });
  host.remove();
});

// With a bar showing, "close" in the install help once did nothing: the help sat inside the bars' wrapper, which lets
// clicks through (pointer-events: none), so the help got no clicks at all.
test("the install help is not inside the click-through bar wrapper", () => {
  const { openInstallHelp } = require("./installState");
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => { root.render(<AppChrome />); });
  act(() => { window.dispatchEvent(new Event("offline")); });
  act(() => { openInstallHelp(); });
  const help = host.querySelector('[data-testid="install-help"]');
  expect(help).not.toBeNull();
  for (let el = help; el && el !== host; el = el.parentElement) expect(el.style.pointerEvents).not.toBe("none");
  act(() => { host.querySelector('[data-testid="install-help-close"]').click(); });
  expect(host.querySelector('[data-testid="install-help"]')).toBeNull();
  act(() => { window.dispatchEvent(new Event("online")); });
  act(() => { root.unmount(); });
  host.remove();
});

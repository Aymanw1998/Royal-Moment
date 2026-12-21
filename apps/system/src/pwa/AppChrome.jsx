import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { onUpdate } from "../serviceWorkerRegistration";
import { applyWhenSafe, createAutoUpdate } from "./autoUpdate";
import { getUnsavedChanges, needsLeaveConfirm } from "../utils/unsavedChanges";
import { canPromptInstall, openInstallHelp, subscribeInstall } from "./installState";
import { InstallHelp } from "./InstallApp";
import { t } from "../i18n/I18nContext";

const HINT_KEY = "pwa_ios_hint_dismissed";

export function canApplySystemUpdate() {
  const path = window.location.pathname;
  // Hold unreported edit pages, and the public forms (sign-in, password reset)
  // while they show fields, even before a keyboard event is seen.
  const publicForm = /^\/(login|forgot-password)(\/|$)/.test(path);
  return getUnsavedChanges() !== true && !needsLeaveConfirm(path) &&
    !(publicForm && document.querySelector("input:not([type=hidden]),textarea,select,canvas"));
}

function readFlag() {
  try { return localStorage.getItem(HINT_KEY) === "1"; } catch { return false; }
}
function writeFlag() {
  try { localStorage.setItem(HINT_KEY, "1"); } catch {}
}

function isStandalone() {
  try {
    return (
      window.matchMedia?.("(display-mode: standalone)")?.matches === true ||
      window.navigator.standalone === true
    );
  } catch { return false; }
}

function isIosSafari() {
  const ua = window.navigator.userAgent || "";
  const ios = /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

// In the page's flow, not fixed (owner, 2026-11-04): a fixed bar covers the buttons
// at the end of the page. Stuck to the bottom while scrolling; at the end of the
// page it sits after them.
const wrap = {
  position: "sticky",
  bottom: 0,
  zIndex: 9500,
  display: "flex",
  flexDirection: "column",
  pointerEvents: "none",
};
const bar = {
  pointerEvents: "auto",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 12,
  padding: "6px 12px",
  fontSize: 14,
  lineHeight: 1.5,
  fontWeight: 600,
  color: "var(--color-text-on-primary)",
  background: "var(--color-primary-500)",
};
const btn = {
  font: "inherit",
  color: "var(--color-primary-700)",
  background: "var(--color-surface-raised)",
  border: 0,
  borderRadius: 6,
  padding: "2px 12px",
  cursor: "pointer",
};

export default function AppChrome() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  // The browser's install prompt is caught once, in installState.
  const [installEvt, setInstallEvt] = useState(canPromptInstall);
  const [hintDismissed, setHintDismissed] = useState(readFlag);
  const [showIosHint, setShowIosHint] = useState(false);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(() => {
    // Started at once, so what is typed before an update arrives counts too.
    const guard = createAutoUpdate({ canApply: canApplySystemUpdate });
    let stopApplying = null;
    const off = onUpdate((worker) => { stopApplying?.(); stopApplying = applyWhenSafe(worker, guard); });
    return () => { off(); stopApplying?.(); guard.stop(); };
  }, []);

  useEffect(() => {
    setShowIosHint(isIosSafari() && !isStandalone());
    return subscribeInstall(() => setInstallEvt(canPromptInstall()));
  }, []);

  const dismissHint = () => { writeFlag(); setHintDismissed(true); };

  const iosHint = showIosHint && !hintDismissed && !installEvt;

  // What else sits in that corner (the report button) stays above the bars.
  const bars = useRef(null);
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--app-chrome-height", `${bars.current?.offsetHeight || 0}px`);
    return () => root.removeProperty("--app-chrome-height");
  }, [online, iosHint, installEvt]);

  if (online && !installEvt && !iosHint) return <InstallHelp />;

  // The help sits outside the wrapper: the wrapper lets clicks through
  // (pointer-events: none), which would make the help unclickable.
  return (
    <>
    <div dir="rtl" ref={bars} style={wrap} data-testid="app-chrome">
      {!online && (
        <div role="status" style={{ ...bar, background: "var(--color-warning-700)" }}>
          {t("app.offline")}
        </div>
      )}
      {iosHint && (
        <div role="status" style={bar}>
          <span>{t("app.install.iosHint")}</span>
          <button type="button" style={btn} onClick={openInstallHelp}>
            {t("app.install.how")}
          </button>
          <button type="button" style={btn} onClick={dismissHint} aria-label={t("common.close")}>
            ×
          </button>
        </div>
      )}
    </div>
    <InstallHelp />
    </>
  );
}

import React, { useEffect, useState } from "react";
import {
  canPromptInstall, installPlatform, isPhone, onInstallHelp, openInstallHelp, promptInstall, subscribeInstall,
} from "./installState";
import { t } from "../i18n/I18nContext";

// "Install the app" on a phone, for people who do not know how: one tap where
// the browser can install (Android), otherwise a help with the steps for this phone.

const ShareIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" style={{ verticalAlign: "middle" }}>
    <path d="M12 3v12M7 8l5-5 5 5" fill="none" stroke="#0a84ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" fill="none" stroke="#0a84ff" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const AddIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" style={{ verticalAlign: "middle" }}>
    <rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="#111" strokeWidth="2" />
    <path d="M12 8v8M8 12h8" stroke="#111" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const Key = ({ children }) => (
  <b style={{ background: "#eef2f7", borderRadius: 6, padding: "0 6px", whiteSpace: "nowrap" }}>{children}</b>
);

// The {name} places in a step become the buttons to look for.
const KEYS = {
  share: () => <Key>{t("app.install.keys.share")} <ShareIcon /></Key>,
  addHome: () => <Key>{t("app.install.keys.addHome")} <AddIcon /></Key>,
  add: () => <Key>{t("app.install.keys.add")}</Key>,
  install: () => <Key>{t("app.install.keys.install")}</Key>,
  installApp: () => <Key>{t("app.install.keys.installApp")}</Key>,
  menu: () => <Key>⋮</Key>,
};
const withKeys = (text) => String(text).split(/\{(\w+)\}/).map((part, i) =>
  i % 2 ? <React.Fragment key={i}>{(KEYS[part] || (() => part))()}</React.Fragment> : part);

function steps(platform) {
  const name = platform === "ios-safari" ? "iosSafari" : platform === "ios-other" ? "iosOther" : "android";
  return [0, 1, 2].map((i) => withKeys(t(`app.install.steps.${name}.${i}`)));
}

// Only on a phone where the app is not installed yet.
export function InstallAppButton({ platform = installPlatform(), className = "", style }) {
  if (!isPhone(platform)) return null;
  const onClick = async () => {
    if (platform === "android" && canPromptInstall()) {
      const outcome = await promptInstall();
      if (outcome !== "unavailable") return;
    }
    openInstallHelp();
  };
  return (
    <button type="button" className={className} style={style} onClick={onClick} data-testid="install-app">
      📲 {t("app.install.phoneButton")}
    </button>
  );
}

const backdrop = {
  position: "fixed", inset: 0, zIndex: 9600, display: "flex", alignItems: "flex-end", justifyContent: "center",
  background: "rgba(15, 23, 42, 0.55)", padding: 12,
};
const sheet = {
  width: "100%", maxWidth: 420, background: "#fff", color: "#0f172a", borderRadius: 18, padding: "18px 18px 14px",
  boxShadow: "0 10px 30px rgba(0,0,0,.25)", fontSize: 15, lineHeight: 1.7,
};
const primary = {
  font: "inherit", fontWeight: 700, width: "100%", border: 0, borderRadius: 10, padding: "10px 12px",
  background: "#1e6580", color: "#fff", cursor: "pointer", marginBottom: 8,
};
const secondary = { ...primary, background: "#eef2f7", color: "#0f172a", marginBottom: 0 };

// Mounted once (in AppChrome); opened by any InstallAppButton.
export function InstallHelp({ platform = installPlatform() }) {
  const [open, setOpen] = useState(false);
  const [canPrompt, setCanPrompt] = useState(canPromptInstall);
  useEffect(() => onInstallHelp(() => setOpen(true)), []);
  useEffect(() => subscribeInstall(() => setCanPrompt(canPromptInstall())), []);
  if (!open) return null;

  const close = () => setOpen(false);
  const installNow = async () => {
    const outcome = await promptInstall();
    if (outcome === "accepted") close();
  };

  return (
    <div style={backdrop} onClick={close} dir="rtl">
      <div style={sheet} role="dialog" aria-modal="true" aria-label={t("app.install.title")} data-testid="install-help" onClick={(e) => e.stopPropagation()}>
        <h2 style={{ margin: "0 0 4px", fontSize: 18 }}>📲 {t("app.install.phoneButton")}</h2>
        <p style={{ margin: "0 0 8px", color: "#475569" }}>{t("app.install.helpText")}</p>
        {platform === "android" && canPrompt && (
          <button type="button" style={primary} onClick={installNow}>{t("app.install.now")}</button>
        )}
        <ol style={{ margin: "0 0 12px", paddingInlineStart: 22 }}>
          {steps(platform).map((step, i) => <li key={i} style={{ marginBottom: 6 }}>{step}</li>)}
        </ol>
        <button type="button" style={secondary} onClick={close} data-testid="install-help-close">{t("common.close")}</button>
      </div>
    </div>
  );
}

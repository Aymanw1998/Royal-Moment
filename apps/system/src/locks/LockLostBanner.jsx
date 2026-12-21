import React, { useEffect, useRef, useState } from "react";
import { StaleNotice } from "./staleSave";
import { t } from "../i18n/I18nContext";

const LOST_REASONS = ["forced", "expired", "idle"];

const bar = {
  background: "var(--color-warning-100)",
  color: "var(--color-warning-700)",
  border: "1px solid var(--color-warning-500)",
  borderRadius: 8,
  padding: "8px 12px",
  margin: "8px 0",
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 8,
};

// The banner of a screen whose lock was lost (useItemLock status "readonly").
export default function LockLostBanner({ reason, onRestore, busy = false }) {
  if (!LOST_REASONS.includes(reason)) return null;
  const text = t(`locks.lostReasons.${reason}`);
  return (
    <div role="alert" style={bar}>
      <span>{text}</span>
      <button type="button" onClick={onRestore} disabled={busy}>{t("locks.restore")}</button>
    </div>
  );
}

// Keeps the lost-lock banner and its recovery across the screen's loading
// view: "back to editing" calls lock.retry(); once the lock is held again the
// item's latest version is reloaded and the draft typed before stays visible
// (read-only, with "copy") so nothing is lost. Render `element` on the screen.
export function useLockRecovery(lock, { reload, draft = "" } = {}) {
  const [kept, setKept] = useState(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(null);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  useEffect(() => {
    if (pending.current === null) return;
    if (lock.status === "held") {
      const saved = pending.current;
      pending.current = null;
      setBusy(false);
      setKept(saved);
      reloadRef.current?.();
    } else if (lock.status === "readonly") {
      // The retry did not get the lock back; the banner shows again.
      pending.current = null;
      setBusy(false);
    }
  }, [lock.status]);

  const restore = () => {
    pending.current = String(draft ?? "");
    setBusy(true);
    lock.retry?.();
  };

  let element = null;
  if (lock.status === "readonly" && LOST_REASONS.includes(lock.reason)) {
    element = <LockLostBanner reason={lock.reason} onRestore={restore} busy={busy} />;
  } else if (kept !== null && kept !== "") {
    element = <StaleNotice message={t("locks.kept")} draft={kept} />;
  }
  return { element };
}

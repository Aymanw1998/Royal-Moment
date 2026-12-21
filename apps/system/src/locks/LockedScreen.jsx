import React from "react";
import styles from "./LockedScreen.module.css";
import { t } from "../i18n/I18nContext";

// Shown instead of an item that another tab holds. The screen opens the item
// by itself when the lock is released (useItemLock re-tries).
export default function LockedScreen({ holder }) {
  const name = holder?.name || t("locks.someone");
  const tz = holder?.tz ? ` (${holder.tz})` : "";

  return (
    <div className={styles.wrap} role="status">
      <div className={styles.icon} aria-hidden="true">🔒</div>
      <p className={styles.text}>{t("locks.openBy", { name: name + tz })}</p>
    </div>
  );
}

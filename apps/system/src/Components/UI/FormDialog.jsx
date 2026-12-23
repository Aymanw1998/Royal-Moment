// A form in a window over the page (a sheet from the bottom on a phone). The
// fields scroll; the title and the buttons stay. Closing with unsaved edits
// (dirty) asks first; while saving (busy) it does not close. Without onSubmit
// (loading, or locked by someone else) there is only "close".
// extra: another button at the end of the row (delete).
import { useEffect, useId, useRef } from "react";
import useDialogFocus from "../../utils/useDialogFocus";
import { ask } from "../Provides/confirmBus";
import { t } from "../../i18n/I18nContext";
import Icon from "./Icon";
import "../Provides/ConfirmContext.css";
import styles from "./FormDialog.module.css";

export default function FormDialog({ title, dirty = false, busy = false, disabled = false, wide = false, onClose, onSubmit, submitLabel = t("common.save"), extra, children }) {
  const ref = useRef(null);
  const titleId = useId();
  useDialogFocus(true, ref);

  const close = async () => {
    if (busy) return;
    if (dirty && !(await ask("discard"))) return;
    onClose();
  };
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      const windows = document.querySelectorAll('[aria-modal="true"]');
      if (windows[windows.length - 1] === ref.current) latest.current(); // not under a question on top of it
    };
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = before; };
  }, []);

  return (
    <div className="c-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <form ref={ref} className={`c-dialog ${styles.dialog} ${wide ? styles.wide : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId}
        aria-busy={busy || undefined} noValidate onSubmit={onSubmit || ((e) => e.preventDefault())}>
        <h2 id={titleId} className={styles.title}>{title}</h2>
        <div className={styles.body}>{children}</div>
        <div className={`c-actions ${styles.actions}`}>
          {onSubmit && <button type="submit" className="c-btn c-btn-primary" disabled={busy || disabled}>{busy ? t("common.saving") : submitLabel}</button>}
          <button type="button" className="c-btn" onClick={close} disabled={busy}>{t(onSubmit ? "common.cancel" : "common.back")}</button>
          {extra && <div className={styles.extra}>{extra}</div>}
        </div>
        {/* Last, so that focus starts in the first field. */}
        <button type="button" className={styles.x} aria-label={t("common.close")} onClick={close} disabled={busy}><Icon name="x" size={20} /></button>
      </form>
    </div>
  );
}

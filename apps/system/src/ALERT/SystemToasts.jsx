import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./SystemToasts.module.css";
import { t as translate } from "../i18n/I18nContext";
import Icon from "../Components/UI/Icon";

const VARIANT_ICON = { success: "check", info: "info", warning: "warning", destructive: "error" };

const _queue = [];
export const toast = {
  _push: (t) => {_queue.length = 0; _queue.push(t)},
  success: (msg, opts = {}) => toast._push({ description: msg, variant: "success", ...opts }),
  info:    (msg, opts = {}) => toast._push({ description: msg, variant: "info",    ...opts }),
  warn:    (msg, opts = {}) => toast._push({ description: msg, variant: "warning", ...opts }),
  error:   (msg, opts = {}) => toast._push({ description: msg, variant: "destructive", ...opts }),
};

// ---------- Context ----------
const ToastContext = createContext(null);
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast inside <ToastProvider>");
  return ctx;
}

// ---------- Provider ----------
export function ToastProvider({ children, rtl = true, baseZIndex = 50 }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);
  const clear = useCallback(() => setToasts([]), []);

  const push = useCallback((t) => {
    const id = t.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const withDefaults = {
      id,
      title: t.title,
      description: t.description,
      variant: t.variant || "info",
      duration: t.duration ?? (t.variant === "destructive" ? 8000 : t.variant === "warning" ? 7000 : 5000),
      sticky: !!t.sticky,
      // { label, onClick }: one action in the toast, e.g. "undo" after a move to the trash.
      action: t.action && typeof t.action.onClick === "function" ? t.action : null,
    };
    // A toast with a fixed id replaces its earlier copy (a repeated status
    // check never stacks the same sticky warning).
    setToasts((prev) => [withDefaults, ...prev.filter((x) => x.id !== id)]);
    return id;
  }, []);

  useEffect(() => {
    toast._push = (t) => {
      return push(t);
    };
    if (_queue.length) for (const t of _queue.splice(0)) push(t);
  }, [push]);

  const value = useMemo(() => ({ toasts, push, dismiss, clear }), [toasts, push, dismiss, clear]);

  return (
    <ToastContext.Provider value={value}>
      <div dir={rtl ? "rtl" : undefined}>{children}</div>
      <ToastViewport baseZIndex={baseZIndex} />
    </ToastContext.Provider>
  );
}

// ---------- Viewport ----------
function ToastViewport({ baseZIndex = 50 }) {
  const { toasts, dismiss } = useToast();
  const view = (
    <div className={styles.toastViewport} style={{ zIndex: baseZIndex }}>
      <div className={styles.toastStack}>
        {toasts.map((t) => (
          <ToastItem key={t.id} t={t} onClose={() => dismiss(t.id)} />
        ))}
      </div>
    </div>
  );
  return createPortal(view, document.body);
}

// ---------- Item ----------
function ToastItem({ t, onClose }) {
  const [hover, setHover] = useState(false);
  const isSticky = !!t.sticky;
  // Each toast runs for its own duration; a sticky one stays until closed.
  const total = t.duration || 5000;

  const [remaining, setRemaining] = useState(total);

  const intervalRef = useRef(null);
  const endAtRef = useRef(null);


  const stopTick = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  const startTick = () => {
    stopTick();
    if (isSticky) return;
    endAtRef.current = Date.now() + (remaining ?? total);
    intervalRef.current = setInterval(() => {
      const left = endAtRef.current - Date.now();
      if (left <= 0) {
        setRemaining(0);
        stopTick();
        onClose();
      } else {
        setRemaining(left);
      }
    }, 100);
  };

  useEffect(() => {
    startTick();
    return () => stopTick();
  }, []);

  useEffect(() => {
    if (hover) {
      stopTick();
    } else {
      startTick();
    }
  }, [hover, isSticky]);

  const variantClass = `${styles.toast} ${styles[t.variant || "info"]}`;

  const pct = Math.max(0, Math.min(100, Math.round(((remaining || 0) / total) * 100)));

  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={variantClass}
      role={t.variant === "destructive" ? "alert" : "status"}
      aria-live={t.variant === "destructive" ? "assertive" : "polite"}
    >
      <div className={styles.toastRow}>
        <span className={styles.toastIcon}><Icon name={VARIANT_ICON[t.variant] || "info"} size={18} strokeWidth={2.2} /></span>
        <div className={styles.toastBody}>
          {t.title && <div className={styles.toastTitle}>{t.title}</div>}
          {t.description && <div className={styles.toastDesc}>{t.description}</div>}
        </div>

        {t.action && (
          <button type="button" className={styles.toastAction} onClick={() => { t.action.onClick(); onClose(); }}>
            {t.action.icon && <Icon name={t.action.icon} size={16} />}
            {t.action.label}
          </button>
        )}

        <button onClick={onClose} aria-label={translate("app.toasts.close")} className={styles.toastClose}>×</button>
      </div>

      {!isSticky && (
        <div className={styles.progressBar} aria-hidden="true">
          <div className={styles.progressFill} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

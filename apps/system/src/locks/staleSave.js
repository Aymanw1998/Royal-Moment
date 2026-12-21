import React from "react";
import { t } from "../i18n/I18nContext";

// Sends the version the user opened, so the server can refuse an older one.
export function withBaseVersion(body, openedDoc) {
  return { ...body, baseVersion: openedDoc?.updatedAt };
}

function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) return Promise.resolve(navigator.clipboard.writeText(text)).catch(() => {});
  } catch {}
  return Promise.resolve();
}

// The user's draft, read-only, with "copy"; onReload adds "load the latest version"
// (the screen reads the item again; the draft stays here to copy).
export function StaleNotice({ message, draft, onReload }) {
  return React.createElement(
    "div",
    { role: "alert" },
    React.createElement("p", null, message),
    React.createElement("textarea", {
      readOnly: true,
      value: draft || "",
      rows: 6,
      style: { width: "100%", direction: "rtl" },
      "aria-label": t("locks.yourText"),
    }),
    React.createElement("button", { type: "button", onClick: () => copyText(draft || "") }, t("locks.copy")),
    typeof onReload === "function"
      ? React.createElement("button", { type: "button", onClick: () => onReload(), style: { marginInlineStart: 8 } }, t("locks.reload"))
      : null
  );
}

// Returns true when it handled the error (409 STALE or 423 LOCKED): the draft
// is left untouched and a notice is passed to setNotice (a string or an element).
export function handleSaveError(err, { draft = "", setNotice, onReload } = {}) {
  const status = err?.response?.status ?? err?.status;
  const data = err?.response?.data ?? err?.data ?? {};
  if (status === 409 && data.code === "STALE") {
    const current = data.current || {};
    const who = current.updatedByName || current.updatedBy?.name || t("locks.someone");
    const message = t("locks.staleCopied", { name: who });
    copyText(draft);
    setNotice?.(React.createElement(StaleNotice, { message, draft, onReload }));
    return true;
  }
  if (status === 423) {
    const holder = data.holder;
    const message = holder?.name
      ? t("locks.lockedBy", { name: `${holder.name}${holder.tz ? ` (${holder.tz})` : ""}` })
      : t("locks.lockedByUnknown");
    setNotice?.(message);
    return true;
  }
  return false;
}

import React from "react";
import "../Components/Provides/ConfirmContext.css";
import { t } from "../i18n/I18nContext";

// "Still here?" uses the same look as the app's confirm dialog.
export default function StillHereDialog({ onStay }) {
  return (
    <div className="c-overlay" role="dialog" aria-modal="true">
      <div className="c-dialog">
        <div className="c-header">
          <h3>{t("locks.stillHere.title")}</h3>
        </div>
        <div className="c-body">
          <p>{t("locks.stillHere.text")}</p>
        </div>
        <div className="c-actions">
          <button className="c-btn c-btn-primary" autoFocus onClick={onStay}>
            {t("locks.stillHere.stay")}
          </button>
        </div>
      </div>
    </div>
  );
}

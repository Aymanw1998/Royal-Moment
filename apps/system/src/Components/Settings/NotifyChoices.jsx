// The user's own notification choices: push (to their phones) and, for a hall's
// manager, the event reminders by email (needs an address on their user). Saved at once on /api/me/notify.
import { useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nContext";
import { getMe } from "../../WebServer/services/auth/fuctionsAuth";
import { saveNotify } from "../../WebServer/services/me";
import { getStoredRole, isStoredRoot } from "../../utils/session";
import styles from "./SettingsForm.module.css";

export default function NotifyChoices() {
  const { t } = useI18n();
  const [me, setMe] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    getMe().then((user) => alive && setMe(user)).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!me) return null;

  const change = async (key, value) => {
    setSaving(true);
    setError("");
    try {
      const notify = await saveNotify({ [key]: value });
      setMe((m) => ({ ...m, notify }));
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };
  const manager = !isStoredRoot() && getStoredRole() === "manager"; // the server sends to managers only
  const notify = me.notify || { push: true, email: true };

  return (
    <div className={styles.field}>
      <label className={styles.check}>
        <input name="notify-push" type="checkbox" checked={notify.push} disabled={saving}
          onChange={(e) => change("push", e.target.checked)} />
        {t("settings.notify.push")}
      </label>
      {manager && <label className={styles.check}>
        <input name="notify-email" type="checkbox" checked={notify.email && !!me.email} disabled={saving || !me.email}
          onChange={(e) => change("email", e.target.checked)} />
        {t("settings.notify.email")}
      </label>}
      {manager && !me.email && <span className={styles.hint}>{t("settings.notify.needsEmail")}</span>}
      {error && <p role="alert" className={styles.alert}>{error}</p>}
    </div>
  );
}

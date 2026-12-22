// Phone notifications: the system-wide switch (root's only: it is for every hall) and,
// while it is on, this device's own toggle. iPhone gets notifications only
// from the app added to the home screen, so there it shows how instead.
import React, { useEffect, useState } from "react";
import styles from "./Profile.module.css";
import { toast } from "../../ALERT/SystemToasts.jsx";
import { useI18n } from "../../i18n/I18nContext";
import { isStoredRoot } from "../../utils/session";
import {
  getPushSettings, setPushSettings, isSubscribed, needsHomeScreen, pushSupported,
  resyncDevice, subscribeDevice, unsubscribeDevice,
} from "../../pwa/pushOptIn";

export default function PhoneNotifications() {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(null); // null while loading
  const [systemBusy, setSystemBusy] = useState(false);
  const [mine, setMine] = useState(false);
  const [mineBusy, setMineBusy] = useState(false);

  useEffect(() => {
    let live = true;
    getPushSettings().then((r) => live && setEnabled(r.ok ? r.enabled : false));
    isSubscribed().then((on) => {
      if (!live) return;
      setMine(on);
      if (on) resyncDevice(); // repairs an earlier failed POST; the server keeps one row per device
    });
    return () => { live = false; };
  }, []);

  const toggleSystem = async () => {
    setSystemBusy(true);
    const r = await setPushSettings(!enabled);
    setSystemBusy(false);
    if (!r.ok) return toast.warn(t("settings.push.failed"));
    setEnabled(r.enabled);
  };

  const toggleMine = async () => {
    setMineBusy(true);
    const r = mine ? await unsubscribeDevice() : await subscribeDevice();
    setMineBusy(false);
    if (!r.ok) return toast.warn(t(r.reason === "denied" ? "settings.push.denied" : "settings.push.failed"));
    setMine(!mine);
  };

  if (enabled === null) return null;
  const supported = pushSupported();
  return (
    <div className={styles.form} data-testid="phone-notifications">
      {isStoredRoot() && (
        <label className={styles.check}>
          <input type="checkbox" checked={enabled} disabled={systemBusy} onChange={toggleSystem} data-testid="push-system" />
          {t("settings.push.system")}
        </label>
      )}
      {!enabled && <p className={styles.status}>{t("settings.push.unavailable")}</p>}
      {enabled && supported && (
        <>
          <p className={styles.status}>{t("settings.push.intro")}</p>
          <label className={styles.check}>
            <input type="checkbox" checked={mine} disabled={mineBusy} onChange={toggleMine} data-testid="push-mine" />
            {t("settings.push.on")}
          </label>
        </>
      )}
      {enabled && !supported && (
        <p className={styles.status} data-testid="push-home-hint">
          {needsHomeScreen() ? t("app.install.iosText") : t("settings.push.unsupported")}
        </p>
      )}
    </div>
  );
}

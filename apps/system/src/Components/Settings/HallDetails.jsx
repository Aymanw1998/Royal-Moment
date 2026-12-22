// The hall's own details (name, address, phone, business number) and its
// logo, for any of its users. The logo is one file on the server: a new one
// replaces the old one; removing it asks first. onDirty(true|false) reports
// unsaved edits to the details.
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/I18nContext";
import { getHall, saveHall, uploadLogo, removeLogo, logoUrl, MAX_LOGO_BYTES } from "../../WebServer/services/halls";
import { ask } from "../Provides/confirmBus";
import styles from "./SettingsForm.module.css";

const FIELDS = [
  { name: "name", autoComplete: "organization", maxLength: 80 },
  { name: "address", autoComplete: "street-address", maxLength: 200, optional: true },
  { name: "phone", type: "tel", ltr: true, autoComplete: "tel", optional: true },
  { name: "businessNumber", ltr: true, inputMode: "numeric", maxLength: 9, optional: true },
];
const pick = (hall) => Object.fromEntries(FIELDS.map(({ name }) => [name, String(hall?.[name] || "")]));
// The hall changed (its name or logo): the top bar reads it again.
const announce = () => { try { window.dispatchEvent(new Event("hall-details")); } catch { /* no window */ } };

export default function HallDetails({ onDirty = () => {} }) {
  const { t } = useI18n();
  const [hall, setHall] = useState(null);
  const [values, setValues] = useState(null);
  const [error, setError] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [logo, setLogo] = useState("");
  const [logoError, setLogoError] = useState("");
  const [logoBusy, setLogoBusy] = useState(false);
  const report = useRef(onDirty);
  report.current = onDirty;

  useEffect(() => {
    let live = true;
    getHall().then((h) => { if (live) { setHall(h); setValues(pick(h)); } }).catch((err) => live && setLoadError(err.message));
    return () => { live = false; };
  }, []);
  // The preview follows the hall's logo version; the blob URL is freed when it changes.
  const version = hall?.hasLogo ? hall.logoVersion : null;
  const hallId = hall?.id || "";
  useEffect(() => {
    let live = true;
    let url = "";
    if (version === null) { setLogo(""); return undefined; }
    logoUrl({ id: hallId, logoVersion: version }).then((u) => { url = u; if (live) setLogo(u); });
    return () => { live = false; if (url && url.startsWith("blob:") && URL.revokeObjectURL) URL.revokeObjectURL(url); };
  }, [version, hallId]);

  const dirty = Boolean(hall && values) && JSON.stringify(values) !== JSON.stringify(pick(hall));
  useEffect(() => { report.current(dirty); }, [dirty]);
  useEffect(() => () => report.current(false), []);

  if (loadError) return <p role="alert" className={styles.alert}>{loadError}</p>;
  if (!values) return <p>{t("common.loading")}</p>;

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice("");
    try {
      const saved = await saveHall(values);
      setHall(saved);
      setValues(pick(saved));
      setNotice(t("common.saved"));
      announce();
    } catch (err) {
      setError({ field: err.field, message: err.message });
    }
    setSaving(false);
  };

  const upload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    setLogoError("");
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) { setLogoError(t("settings.hall.logoType")); return; }
    if (file.size > MAX_LOGO_BYTES) { setLogoError(t("settings.hall.logoTooBig")); return; }
    setLogoBusy(true);
    try {
      setHall(await uploadLogo(file));
      announce();
    } catch (err) {
      setLogoError(err.message);
    }
    setLogoBusy(false);
  };

  const remove = async () => {
    setLogoError("");
    const yes = await ask({
      title: t("settings.hall.removeTitle"),
      message: t("settings.hall.removeMessage"),
      confirmText: t("settings.hall.remove"),
      cancelText: t("common.cancel"),
      danger: true,
    });
    if (!yes) return;
    setLogoBusy(true);
    try {
      setHall(await removeLogo());
      announce();
    } catch (err) {
      setLogoError(err.message);
    }
    setLogoBusy(false);
  };

  return (
    <div>
      <form onSubmit={submit} noValidate>
        <div className={styles.fields}>
          {FIELDS.map((f) => {
            const invalid = error?.field === f.name;
            return (
              <div key={f.name} className={styles.field}>
                <label htmlFor={`hall-${f.name}`}>{t(`settings.hall.fields.${f.name}`)}{f.optional ? ` (${t("common.optional")})` : ""}</label>
                <input id={`hall-${f.name}`} name={f.name} type={f.type || "text"} dir={f.ltr ? "ltr" : undefined}
                  inputMode={f.inputMode} autoComplete={f.autoComplete} maxLength={f.maxLength} required={!f.optional}
                  value={values[f.name]} aria-invalid={invalid || undefined} aria-describedby={invalid ? `hall-${f.name}-error` : undefined}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} />
                {invalid && <p id={`hall-${f.name}-error`} className={styles.fieldError}>{error.message}</p>}
              </div>
            );
          })}
        </div>
        {error && !FIELDS.some((f) => f.name === error.field) && <p role="alert" className={styles.alert}>{error.message}</p>}
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} disabled={saving}>{saving ? t("common.saving") : t("common.save")}</button>
        </div>
      </form>

      <h3>{t("settings.hall.logo")}</h3>
      <p className={styles.hint}>{t("settings.hall.logoHint")}</p>
      {hall.hasLogo && logo && (
        <img data-testid="hall-logo" src={logo} alt={t("settings.hall.logoAlt", { name: hall.name })}
          style={{ display: "block", maxHeight: 96, maxWidth: 240, objectFit: "contain", margin: "var(--space-3) 0", background: "#FFFFFF", border: "1px solid #E6D9C5", borderRadius: 8, padding: 8 }} />
      )}
      {logoError && <p role="alert" className={styles.alert}>{logoError}</p>}
      <div className={styles.actions}>
        <label className={styles.secondary} style={{ cursor: logoBusy ? "default" : "pointer" }}>
          {t(hall.hasLogo ? "settings.hall.replace" : "settings.hall.upload")}
          <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={upload} disabled={logoBusy} />
        </label>
        {hall.hasLogo && <button type="button" className={`${styles.small} ${styles.danger}`} onClick={remove} disabled={logoBusy}>{t("settings.hall.remove")}</button>}
      </div>
    </div>
  );
}

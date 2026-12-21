// How the app looks for this user: colours (a preset or their own), light /
// dark / automatic, and the text size. A choice is applied at once and saved
// on the user's record; own colours are previewed and saved with a button.
import { useState } from "react";
import { useI18n } from "../../i18n/I18nContext";
import { PRESETS, TEXT_SIZES, applyAppearance, contrastWarning, currentAppearance, buildTheme } from "../../appearance/appearance";
import { savePreferences } from "../../WebServer/services/me";
import styles from "./AppearanceSettings.module.css";

function Choice({ label, options, value, onPick }) {
  return (
    <div className={styles.group}>
      <span className={styles.label}>{label}</span>
      <div className={styles.options} role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={value === o.id}
            className={`${styles.option} ${value === o.id ? styles.on : ""}`} onClick={() => onPick(o.id)}>
            {o.swatch && <span className={styles.swatch} style={{ background: o.swatch }} aria-hidden="true" />}
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function AppearanceSettings() {
  const { t } = useI18n();
  const [prefs, setPrefs] = useState(currentAppearance);
  const [status, setStatus] = useState(null); // null | "saving" | "saved" | "failed"

  const save = async (next) => {
    setStatus("saving");
    try {
      await savePreferences(next);
      setStatus("saved");
    } catch {
      setStatus("failed");
    }
  };
  const preview = (change) => {
    const next = applyAppearance({ ...prefs, ...change });
    setPrefs({ ...prefs, ...change });
    return next;
  };
  const choose = (change) => save(preview(change));

  const pickPreset = (id) => {
    if (id !== "custom") return choose({ preset: id });
    // Own colours start from the current preset's colours.
    const vars = buildTheme({ ...prefs, mode: "light" }).vars;
    const start = { preset: "custom", primary: prefs.primary || vars["--color-primary-500"], accent: prefs.accent || vars["--color-accent-500"] };
    applyAppearance({ ...prefs, ...start });
    setPrefs({ ...prefs, ...start });
    setStatus(null);
    return undefined;
  };

  const presetOptions = [
    ...Object.entries(PRESETS).map(([id, p]) => ({ id, label: p.name, swatch: `linear-gradient(135deg, ${p.primary} 50%, ${p.accent} 50%)` })),
    { id: "custom", label: t("settings.look.custom") },
  ];
  const warning = prefs.preset === "custom" ? contrastWarning(prefs) : "";

  return (
    <div className={styles.wrap}>
      <Choice label={t("settings.look.colors")} options={presetOptions} value={prefs.preset} onPick={pickPreset} />
      {prefs.preset === "custom" && (
        <div className={styles.custom}>
          {["primary", "accent"].map((name) => (
            <div key={name} className={styles.color}>
              <label htmlFor={`appearance-${name}`}>{t(`settings.look.${name}`)}</label>
              <input id={`appearance-${name}`} name={name} type="color" value={prefs[name]}
                onChange={(e) => { preview({ [name]: e.target.value }); setStatus(null); }} />
            </div>
          ))}
          {warning && <p className={styles.warning} data-testid="contrast-warning">{warning}</p>}
          <button type="button" className={styles.save} disabled={status === "saving"} onClick={() => save(prefs)}>
            {t("settings.look.saveColors")}
          </button>
        </div>
      )}
      <Choice label={t("settings.look.mode")} value={prefs.mode} onPick={(mode) => choose({ mode })}
        options={["light", "dark", "auto"].map((id) => ({ id, label: t(`settings.look.${id}`) }))} />
      <Choice label={t("settings.textSize.label")} value={prefs.textSize} onPick={(textSize) => choose({ textSize })}
        options={TEXT_SIZES.map(({ id }) => ({ id, label: t(`settings.textSize.${id}`) }))} />
      <div className={styles.status} aria-live="polite">
        {status === "saved" && <span>{t("settings.look.saved")}</span>}
        {status === "failed" && <span role="alert" className={styles.error}>{t("settings.look.failed")}</span>}
      </div>
    </div>
  );
}

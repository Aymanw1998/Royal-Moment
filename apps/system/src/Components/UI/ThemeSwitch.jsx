import React, { useEffect, useState } from "react";
import Icon from "./Icon";
import { useI18n } from "../../i18n/I18nContext";
import { getThemePreference, onThemeChange, setThemePreference } from "../../utils/theme";
import styles from "./ThemeSwitch.module.css";

const OPTIONS = [
  { value: "auto", icon: "device" },
  { value: "light", icon: "sun" },
  { value: "dark", icon: "moon" },
];

// The colour theme: by the device's setting, light or dark (kept on this device).
export default function ThemeSwitch() {
  const { t } = useI18n();
  const [choice, setChoice] = useState(getThemePreference);
  useEffect(() => onThemeChange((_theme, preference) => setChoice(preference)), []);
  return (
    <div className={styles.wrap} role="radiogroup" aria-label={t("settings.theme.label")}>
      <span className={styles.title}>{t("settings.theme.label")}</span>
      <div className={styles.options}>
        {OPTIONS.map((option) => (
          <button key={option.value} type="button" role="radio" aria-checked={choice === option.value}
            className={`${styles.option} ${choice === option.value ? styles.on : ""}`}
            onClick={(event) => { event.stopPropagation(); setChoice(option.value); setThemePreference(option.value); }}>
            <Icon name={option.icon} size={16} />
            <span>{t(`settings.theme.${option.value}`)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

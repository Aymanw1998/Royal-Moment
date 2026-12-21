// Settings: the password, how the app looks (kept on this device for now;
// stage 1 moves both to the user's record), and phone notifications.
import { useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import ChangeOwnPassword from '../Profile/ChangeOwnPassword';
import PhoneNotifications from '../Profile/PhoneNotifications';
import ThemeSwitch from '../UI/ThemeSwitch';
import themeStyles from '../UI/ThemeSwitch.module.css';
import { TEXT_SIZES, getTextSize, setTextSize } from '../../utils/textSize';
import styles from './SettingsPage.module.css';

function TextSizeSwitch() {
  const { t } = useI18n();
  const [size, setSize] = useState(getTextSize);
  return (
    <div className={themeStyles.wrap} role="radiogroup" aria-label={t('settings.textSize.label')}>
      <span className={themeStyles.title}>{t('settings.textSize.label')}</span>
      <div className={themeStyles.options}>
        {TEXT_SIZES.map((option) => (
          <button key={option.id} type="button" role="radio" aria-checked={size === option.id}
            className={`${themeStyles.option} ${size === option.id ? themeStyles.on : ''}`}
            onClick={() => setSize(setTextSize(option.id))}>
            {t(`settings.textSize.${option.id}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { t } = useI18n();
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t('settings.title')}</h1>
      <section className={styles.section} aria-labelledby="settings-password">
        <h2 id="settings-password">{t('settings.password')}</h2>
        <ChangeOwnPassword />
      </section>
      <section className={styles.section} aria-labelledby="settings-appearance">
        <h2 id="settings-appearance">{t('settings.appearance')}</h2>
        <ThemeSwitch />
        <TextSizeSwitch />
      </section>
      <section className={styles.section} aria-labelledby="settings-notifications">
        <h2 id="settings-notifications">{t('settings.notifications')}</h2>
        <PhoneNotifications />
      </section>
    </div>
  );
}

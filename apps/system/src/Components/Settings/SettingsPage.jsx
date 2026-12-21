// Settings: the password, how the app looks (kept on the user's record), and
// phone notifications.
import { useI18n } from '../../i18n/I18nContext';
import ChangeOwnPassword from '../Profile/ChangeOwnPassword';
import PhoneNotifications from '../Profile/PhoneNotifications';
import AppearanceSettings from './AppearanceSettings';
import styles from './SettingsPage.module.css';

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
        <AppearanceSettings />
      </section>
      <section className={styles.section} aria-labelledby="settings-notifications">
        <h2 id="settings-notifications">{t('settings.notifications')}</h2>
        <PhoneNotifications />
      </section>
    </div>
  );
}

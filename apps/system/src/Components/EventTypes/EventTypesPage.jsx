// The event types (wedding, henna, …) on their own page, like the food menu.
import { useEffect } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import BusinessSettings from '../Settings/BusinessSettings';
import { setUnsavedChanges } from '../../utils/unsavedChanges';
import styles from '../Settings/SettingsPage.module.css';

export default function EventTypesPage() {
  const { t } = useI18n();
  useEffect(() => () => setUnsavedChanges(null), []);
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t('app.nav.eventTypes')}</h1>
      <section className={styles.section}>
        <BusinessSettings section="eventTypes" onDirty={setUnsavedChanges} />
      </section>
    </div>
  );
}

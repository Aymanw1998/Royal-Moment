// The system's users on their own page: add, edit, deactivate, reset a password.
import { useEffect } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import UsersSettings from '../Settings/UsersSettings';
import { setUnsavedChanges } from '../../utils/unsavedChanges';
import styles from '../Settings/SettingsPage.module.css';
import table from '../UI/DataTable.module.css';

export default function UsersPage() {
  const { t } = useI18n();
  useEffect(() => () => setUnsavedChanges(null), []);
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t('app.nav.users')}</h1>
      <section className={`${styles.section} ${table.host}`}>
        <UsersSettings onDirty={setUnsavedChanges} />
      </section>
    </div>
  );
}

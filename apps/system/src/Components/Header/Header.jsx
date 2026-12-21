// The top bar: the menu button (on narrow screens), the greeting and today's date.
import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { getStoredUserName } from '../../utils/session';
import { formatDate } from '../../generated/dateFormat';
import Icon from '../UI/Icon';
import styles from './Header.module.css';

export default function Header({ onOpenMenu }) {
  const { t } = useI18n();
  const [name, setName] = useState(getStoredUserName);
  useEffect(() => {
    const update = () => setName(getStoredUserName());
    window.addEventListener('session-user', update);
    return () => window.removeEventListener('session-user', update);
  }, []);
  return (
    <header className={styles.bar}>
      <button type="button" className={styles.menuButton} onClick={onOpenMenu} aria-label={t('app.nav.open')}>
        <Icon name="menu" />
      </button>
      <h1 className={styles.greeting}>{name ? t('common.greeting', { name }) : t('common.appName')}</h1>
      <span className={styles.date}>{t('app.today', { date: formatDate(new Date()) })}</span>
    </header>
  );
}

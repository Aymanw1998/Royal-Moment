// The top bar: the menu button (on narrow screens), today's date, the bell
// (upcoming events and unpaid ones) and the signed-in user, in a rounded bar with a gold edge (the design reference).
import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import app from '../../i18n/strings/app.he';
import { getStoredUserName } from '../../utils/session';
import Icon from '../UI/Icon';
import AlertsBell from './AlertsBell';
import logo from '../../images/logo.png';
import styles from './Header.module.css';

// "שני, 21 בדצמבר 2026"
export const formatToday = (date) =>
  `${app.weekdays[date.getDay()]}, ${date.getDate()} ${app.months[date.getMonth()]} ${date.getFullYear()}`;

export default function Header({ menuOpen = false, onOpenMenu }) {
  const { t } = useI18n();
  const [name, setName] = useState(getStoredUserName);
  useEffect(() => {
    const update = () => setName(getStoredUserName());
    window.addEventListener('session-user', update);
    return () => window.removeEventListener('session-user', update);
  }, []);
  return (
    <header className={styles.bar}>
      <button type="button" className={styles.menuButton} onClick={onOpenMenu}
        aria-label={t('app.nav.open')} aria-expanded={menuOpen} aria-controls="main-menu">
        <Icon name="menu" />
      </button>
      <img src={logo} alt={t('common.appName')} className={styles.logo} />
      <span className={styles.date}>{formatToday(new Date())}</span>
      <AlertsBell />
      <span className={styles.user}>
        <span className={styles.greeting}>{name ? t('common.greeting', { name }) : t('common.appName')}</span>
        <span className={styles.avatar} aria-hidden="true"><Icon name="user" size={18} /></span>
      </span>
    </header>
  );
}

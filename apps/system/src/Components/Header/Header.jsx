// The top bar: the menu button (on narrow screens), today's date, the bell
// (upcoming events and unpaid ones), the signed-in user and sign-out (light red), in a rounded bar with a gold edge (the design reference).
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { logout } from '../../WebServer/services/auth/fuctionsAuth';
import { confirmLeave } from '../../utils/unsavedChanges';
import { useI18n } from '../../i18n/I18nContext';
import app from '../../i18n/strings/app.he';
import { getStoredUserName } from '../../utils/session';
import Icon from '../UI/Icon';
import AlertsBell from './AlertsBell';
import logo from '../../images/logo.png';
import styles from './Header.module.css';

// "שני, 21 בדצמבר 2026"
// "22.12.2026": the short form for phones.
export const formatShortToday = (date) =>
  `${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")}.${date.getFullYear()}`;
export const formatToday = (date) =>
  `${app.weekdays[date.getDay()]}, ${date.getDate()} ${app.months[date.getMonth()]} ${date.getFullYear()}`;

export default function Header({ menuOpen = false, onOpenMenu }) {
  const { t } = useI18n();
  const [name, setName] = useState(getStoredUserName);
  const [leaving, setLeaving] = useState(false);
  const { pathname } = useLocation();
  // A page with unsaved edits asks first.
  const signOut = async () => {
    if (!(await confirmLeave(pathname))) return;
    setLeaving(true);
    try { await logout(); } finally { setLeaving(false); }
  };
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
      <span className={styles.date}><span className={styles.dateLong}>{formatToday(new Date())}</span>
        <span className={styles.dateShort} aria-hidden="true">{formatShortToday(new Date())}</span></span>
      <AlertsBell />
      <span className={styles.user}>
        <span className={styles.greeting}>{name ? t('common.greeting', { name }) : t('common.appName')}</span>
        <span className={styles.avatar} aria-hidden="true"><Icon name="user" size={18} /></span>
      </span>
      <button type="button" className={styles.logout} data-action="logout" onClick={signOut} disabled={leaving}>
        <Icon name="logout" size={18} />
        <span className={styles.logoutText}>{t('auth.logout')}</span>
      </button>
    </header>
  );
}

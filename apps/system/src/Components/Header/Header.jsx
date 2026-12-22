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
import { useSessionRole } from '../../utils/useSessionRole';
import { getHall, logoUrl } from '../../WebServer/services/halls';
import { setTabIcon } from '../../utils/tabIcon';
import styles from './Header.module.css';

// The hall in effect: its name, and its own logo when it has one (else the
// system's); the same logo is the browser tab's icon. Read again when the hall
// changes or its details are saved.
function useHallBrand(hallId) {
  const [brand, setBrand] = useState({ name: '', logo: '' });
  useEffect(() => {
    let live = true;
    let url = '';
    const load = async () => {
      if (!hallId) { setBrand({ name: '', logo: '' }); setTabIcon(''); return; }
      try {
        const hall = await getHall();
        const next = hall?.hasLogo ? await logoUrl(hall) : '';
        if (!live) return;
        if (url && url.startsWith('blob:')) URL.revokeObjectURL?.(url);
        url = next;
        setBrand({ name: hall?.name || '', logo: next });
        setTabIcon(next);
      } catch { /* the bar keeps what it shows */ }
    };
    load();
    window.addEventListener('hall-details', load);
    return () => {
      live = false;
      window.removeEventListener('hall-details', load);
      setTabIcon('');
      if (url && url.startsWith('blob:')) URL.revokeObjectURL?.(url);
    };
  }, [hallId]);
  return brand;
}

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
  const { root, hallId } = useSessionRole();
  const brand = useHallBrand(hallId);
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
      <img src={brand.logo || logo} alt={brand.name || t('common.appName')} className={styles.logo} />
      {brand.name && <span className={styles.hallName}>{brand.name}</span>}
      <span className={styles.date}><span className={styles.dateLong}>{formatToday(new Date())}</span>
        <span className={styles.dateShort}>{formatShortToday(new Date())}</span></span>
      {!(root && !hallId) && <AlertsBell />}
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

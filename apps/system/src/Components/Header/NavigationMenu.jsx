// The menu on the right: the pages, and at the bottom who is signed in and
// the sign-out button. On narrow screens it opens over the page.
import { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext';
import { getStoredUserName } from '../../utils/session';
import { logout } from '../../WebServer/services/auth/fuctionsAuth';
import Icon from '../UI/Icon';
import styles from './NavigationMenu.module.css';

const LINKS = [
  { to: '/', key: 'app.nav.home', icon: 'home', end: true },
  { to: '/settings', key: 'app.nav.settings', icon: 'settings' },
];

export default function NavigationMenu({ open = false, onClose = () => {}, pathname = '' }) {
  const { t } = useI18n();
  const [name, setName] = useState(getStoredUserName);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const update = () => setName(getStoredUserName());
    window.addEventListener('session-user', update);
    return () => window.removeEventListener('session-user', update);
  }, []);
  // A page change closes the menu on a phone (the latest onClose, not a new effect per render).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => { closeRef.current(); }, [pathname]);

  const signOut = async () => {
    setLeaving(true);
    try { await logout(); } finally { setLeaving(false); }
  };

  return (
    <>
      {open && <div className={styles.backdrop} onClick={onClose} aria-hidden="true" />}
      <nav className={`${styles.menu} ${open ? styles.open : ''}`} aria-label={t('app.nav.label')}>
        <div className={styles.brand}>{t('common.appName')}</div>
        <ul className={styles.links}>
          {LINKS.map((link) => (
            <li key={link.to}>
              <NavLink to={link.to} end={link.end} className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`}>
                <Icon name={link.icon} size={18} />
                <span>{t(link.key)}</span>
              </NavLink>
            </li>
          ))}
        </ul>
        <div className={styles.footer}>
          {name && <div className={styles.user}>{name}</div>}
          <button type="button" className={styles.logout} onClick={signOut} disabled={leaving}>
            {t('auth.logout')}
          </button>
        </div>
      </nav>
    </>
  );
}

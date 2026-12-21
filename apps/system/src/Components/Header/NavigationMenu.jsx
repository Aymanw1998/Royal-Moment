// The menu on the right: the logo, the pages (the current one in a gold pill)
// and sign-out at the end. On narrow screens it opens over the page.
// Pages are added here as each stage builds them (no links to empty pages).
import { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext';
import { logout } from '../../WebServer/services/auth/fuctionsAuth';
import logo from '../../images/logo.png';
import Icon from '../UI/Icon';
import { confirmLeave, needsLeaveConfirm } from '../../utils/unsavedChanges';
import styles from './NavigationMenu.module.css';

const LINKS = [
  { to: '/', key: 'app.nav.home', icon: 'home', end: true },
  { to: '/bookings', key: 'app.nav.bookings', icon: 'calendar' },
  { to: '/food-items', key: 'app.nav.foodItems', icon: 'folder' },
  { to: '/tables', key: 'app.nav.tables', icon: 'menu' },
  { to: '/event-types', key: 'app.nav.eventTypes', icon: 'ball' },
  { to: '/users', key: 'app.nav.users', icon: 'users' },
  { to: '/settings', key: 'app.nav.settings', icon: 'settings' },
];

export default function NavigationMenu({ open = false, onClose = () => {}, pathname = '' }) {
  const { t } = useI18n();
  const [leaving, setLeaving] = useState(false);
  const navigate = useNavigate();
  // A page change closes the menu on a phone (the latest onClose, not a new effect per render).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => { closeRef.current(); }, [pathname]);

  // A page with unsaved edits asks before the menu takes the user away.
  const guard = (to) => (event) => {
    if (!needsLeaveConfirm(pathname)) return;
    event.preventDefault();
    confirmLeave(pathname).then((ok) => ok && navigate(to));
  };
  const signOut = async () => {
    if (!(await confirmLeave(pathname))) return;
    setLeaving(true);
    try { await logout(); } finally { setLeaving(false); }
  };

  return (
    <>
      {open && <div className={styles.backdrop} onClick={onClose} aria-hidden="true" data-testid="menu-backdrop" />}
      <nav id="main-menu" className={`${styles.menu} ${open ? styles.open : ''}`} aria-label={t('app.nav.label')}>
        <div className={styles.brand}>
          <img src={logo} alt={t('common.appName')} className={styles.logo} />
          <span className={styles.tagline}>{t('app.nav.tagline')}</span>
          <span className={styles.ornament} aria-hidden="true" />
        </div>
        <ul className={styles.links}>
          {LINKS.map((link) => (
            <li key={link.to}>
              <NavLink to={link.to} end={link.end} onClick={guard(link.to)} className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`}>
                <Icon name={link.icon} size={22} className={styles.icon} />
                <span>{t(link.key)}</span>
              </NavLink>
            </li>
          ))}
          <li>
            <button type="button" className={styles.link} onClick={signOut} disabled={leaving}>
              <Icon name="logout" size={22} className={styles.icon} />
              <span>{t('auth.logout')}</span>
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}

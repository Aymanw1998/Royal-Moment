// The menu on the right: the logo and the pages (the current one in a gold
// pill). Sign-out is in the top bar. On narrow screens it opens over the page.
// Pages are added here as each stage builds them (no links to empty pages).
import { useEffect, useRef } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext';
import logo from '../../images/logo.png';
import Icon from '../UI/Icon';
import { confirmLeave, needsLeaveConfirm } from '../../utils/unsavedChanges';
import { moneyShown } from '../../utils/moneyShown';
import { useSessionRole } from '../../utils/useSessionRole';
import styles from './NavigationMenu.module.css';

const LINKS = [
  { to: '/', key: 'app.nav.home', icon: 'home', end: true },
  { to: '/bookings', key: 'app.nav.bookings', icon: 'calendar_event' },
  { to: '/food-items', key: 'app.nav.foodItems', icon: 'kitchen' },
  { to: '/tables', key: 'app.nav.tables', icon: 'layout_grid' },
  { to: '/event-types', key: 'app.nav.eventTypes', icon: 'category' },
  { to: '/reports', key: 'app.nav.reports', icon: 'report', money: true },
  { to: '/users', key: 'app.nav.users', icon: 'users_group' },
  { to: '/trash', key: 'app.nav.trash', icon: 'trash' },
  { to: '/settings', key: 'app.nav.settings', icon: 'settings' },
];
// Root before choosing a hall: what belongs to the whole system.
const ROOT_LINKS = [{ to: '/halls', key: 'halls.nav', icon: 'building' }, { to: '/logins', key: 'logins.title', icon: 'history' }];

// logo: the hall's own logo ('' = the system's).
export default function NavigationMenu({ open = false, onClose = () => {}, pathname = '', logo: hallLogo = '' }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { root, role, hallId } = useSessionRole();
  const links = root && !hallId ? ROOT_LINKS : LINKS.filter((link) => (!link.money || moneyShown()) && !(link.to === '/users' && !root && role === 'employee'));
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

  return (
    <>
      {open && <div className={styles.backdrop} onClick={onClose} aria-hidden="true" data-testid="menu-backdrop" />}
      <nav id="main-menu" className={`${styles.menu} ${open ? styles.open : ''}`} aria-label={t('app.nav.label')}>
        <div className={styles.brand}>
          <img src={hallLogo || logo} alt={t('common.appName')} className={styles.logo} />
          <span className={styles.tagline}>{t('app.nav.tagline')}</span>
          <span className={styles.ornament} aria-hidden="true" />
        </div>
        <ul className={styles.links}>
          {links.map((link) => (
            <li key={link.to}>
              <NavLink to={link.to} end={link.end} onClick={guard(link.to)} className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`}>
                <Icon name={link.icon} size={22} className={styles.icon} />
                <span>{t(link.key)}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}

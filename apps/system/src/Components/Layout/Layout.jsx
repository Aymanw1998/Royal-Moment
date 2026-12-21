// The signed-in frame: the menu on the right (RTL), the top bar with the
// greeting and today's date, and the page. Plain on purpose: the visual design
// comes in stage 1. The live channel (changes and locks) runs while signed in.
import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Header from '../Header/Header';
import NavigationMenu from '../Header/NavigationMenu';
import LiveEventsProvider from '../../locks/LiveEventsProvider';
import styles from './Layout.module.css';

export default function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  return (
    <LiveEventsProvider>
    <div className={styles.shell}>
      <NavigationMenu open={menuOpen} onClose={() => setMenuOpen(false)} pathname={pathname} />
      <div className={styles.main}>
        <Header onOpenMenu={() => setMenuOpen(true)} />
        <main className={styles.page} id="main">
          <Outlet />
        </main>
      </div>
    </div>
    </LiveEventsProvider>
  );
}

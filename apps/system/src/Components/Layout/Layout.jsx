// The signed-in frame (the design reference): the menu on the right (RTL), the
// top bar and the page. The live channel (changes and locks) runs while signed in.
import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Header from '../Header/Header';
import NavigationMenu from '../Header/NavigationMenu';
import LiveEventsProvider from '../../locks/LiveEventsProvider';
import HallBar from '../Halls/HallBar';
import { useSessionRole } from '../../utils/useSessionRole';
import styles from './Layout.module.css';

export default function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  // Another hall is another live channel (and nothing of the hall before).
  const { hallId } = useSessionRole();
  return (
    <LiveEventsProvider key={hallId || 'none'}>
      <div className={styles.shell}>
        <NavigationMenu open={menuOpen} onClose={() => setMenuOpen(false)} pathname={pathname} />
        <div className={styles.main}>
          <Header menuOpen={menuOpen} onOpenMenu={() => setMenuOpen(true)} />
          <HallBar />
          <main className={styles.page} id="main">
            <Outlet />
          </main>
        </div>
      </div>
    </LiveEventsProvider>
  );
}

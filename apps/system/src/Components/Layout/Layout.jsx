// The signed-in frame (the design reference): the menu on the right (RTL), the
// top bar and the page. The live channel (changes and locks) runs while signed in.
import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Header from '../Header/Header';
import NavigationMenu from '../Header/NavigationMenu';
import LiveEventsProvider from '../../locks/LiveEventsProvider';
import HallBar from '../Halls/HallBar';
import { useSessionRole } from '../../utils/useSessionRole';
import { useHallBrand } from '../../utils/useHallBrand';
import styles from './Layout.module.css';

export default function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  // Another hall is another live channel (and nothing of the hall before).
  const { hallId } = useSessionRole();
  // The hall's logo (else the system's) in the menu, the top bar and the tab.
  const brand = useHallBrand(hallId);
  return (
    <LiveEventsProvider key={hallId || 'none'}>
      <div className={styles.shell}>
        <NavigationMenu open={menuOpen} onClose={() => setMenuOpen(false)} pathname={pathname} logo={brand.logo} />
        <div className={styles.main}>
          <Header menuOpen={menuOpen} onOpenMenu={() => setMenuOpen(true)} brand={brand} />
          <HallBar />
          <main className={styles.page} id="main">
            <Outlet />
          </main>
        </div>
      </div>
    </LiveEventsProvider>
  );
}

// The hall in effect, for the frame: its name and its own logo when it has one
// ('' = the system's). The same logo is the browser tab's icon. Read again
// when the hall changes or its details are saved (the "hall-details" event).
import { useEffect, useState } from 'react';
import { getHall, logoUrl } from '../WebServer/services/halls';
import { setTabIcon } from './tabIcon';

export function useHallBrand(hallId) {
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

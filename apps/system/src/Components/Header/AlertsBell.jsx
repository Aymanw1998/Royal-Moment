// The bell in the top bar: the next 3 events, and a warning for every event
// that has passed and is not paid in full. A warning goes away once the
// payments cover the price. Refreshed when opened and on any change to an
// event or a payment.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext';
import { getAlerts } from '../../WebServer/services/bookings';
import useLiveRefresh from '../../locks/useLiveRefresh';
import { formatShortDate } from '../../utils/dates';
import { formatMoney } from '../../utils/money';
import { moneyShown } from '../../utils/moneyShown';
import { bookingPath } from '../../utils/bookingPath';
import Icon from '../UI/Icon';
import styles from './AlertsBell.module.css';

const EMPTY = { upcoming: [], unpaid: [] };

export default function AlertsBell() {
  const { t } = useI18n();
  const [alerts, setAlerts] = useState(EMPTY);
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  const load = useCallback(() => getAlerts()
    .then((res) => setAlerts({ upcoming: res.upcoming || [], unpaid: res.unpaid || [] }))
    .catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(['booking', 'payment'], load);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    const onDown = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, [open]);

  const { upcoming, unpaid } = alerts;
  const count = upcoming.length + unpaid.length;
  const toggle = () => { if (!open) load(); setOpen(!open); };
  const close = () => setOpen(false);
  const label = t(moneyShown() ? 'app.bell.label' : 'app.bell.labelUpcoming', { upcoming: upcoming.length, unpaid: unpaid.length });
  const when = (e) => `${formatShortDate(e.date)}${e.startTime ? ' · ' + e.startTime : ''}`;

  return (
    <div className={styles.wrap} ref={box}>
      <button type="button" className={styles.bell} onClick={toggle} aria-label={label}
        aria-expanded={open} aria-haspopup="dialog">
        <Icon name="bell" size={22} />
        {count > 0 && <span className={styles.badge} data-badge={unpaid.length ? 'warning' : 'info'}>{count}</span>}
      </button>
      {open && (
        <div className={styles.panel} role="dialog" aria-label={t('app.bell.title')}>
          <h2 className={styles.title}>{t('app.bell.title')}</h2>
          {!count && <p className={styles.empty}>{t('app.bell.empty')}</p>}
          {upcoming.length > 0 && (
            <section>
              <h3 className={styles.heading}>{t('app.bell.upcoming')}</h3>
              <ul className={styles.list}>
                {upcoming.map((e) => (
                  <li key={e.id}>
                    <Link to={bookingPath(e)} className={styles.item} onClick={close}>
                      <span className={styles.icon}><Icon name="calendar" size={18} /></span>
                      <span className={styles.text}>
                        <strong>{e.customerName || t('app.bell.event', { number: e.bookingNumber })}</strong>
                        <span className={styles.sub}>{[e.typeName, when(e)].filter(Boolean).join(' · ')}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {unpaid.length > 0 && (
            <section>
              <h3 className={`${styles.heading} ${styles.warnHeading}`}>{t('app.bell.unpaid')}</h3>
              <ul className={styles.list}>
                {unpaid.map((e) => (
                  <li key={e.id}>
                    <Link to={bookingPath(e)} className={`${styles.item} ${styles.warn}`} onClick={close}>
                      <span className={styles.icon}><Icon name="warning" size={18} /></span>
                      <span className={styles.text}>
                        <strong>{e.customerName || t('app.bell.event', { number: e.bookingNumber })}</strong>
                        <span className={styles.sub}>{when(e)} · {t('app.bell.balance')} <bdi>{formatMoney(e.balance)}</bdi></span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

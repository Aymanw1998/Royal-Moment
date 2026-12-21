// The signed-in user's own details, the ID included, to read only. Changing
// them is done by whoever manages the users (the users page).
import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { getMe } from '../../WebServer/services/auth/fuctionsAuth';
import { formatShortDate } from '../../utils/dates';
import styles from './MyDetails.module.css';

const FIELDS = ['firstName', 'lastName', 'tz', 'phone', 'email', 'birth_date', 'gender', 'city', 'street'];
const LTR = new Set(['tz', 'phone', 'email']);

export default function MyDetails() {
  const { t } = useI18n();
  const [me, setMe] = useState(undefined);
  useEffect(() => {
    let alive = true;
    getMe().then((user) => alive && setMe(user || null)).catch(() => alive && setMe(null));
    return () => { alive = false; };
  }, []);

  if (me === undefined) return <p>{t('common.loading')}</p>;
  if (!me) return <p role="alert" className={styles.alert}>{t('settings.details.failed')}</p>;
  const shown = (name) => {
    const value = me[name];
    if (!value) return '—';
    return name === 'birth_date' ? formatShortDate(value) : value;
  };
  return (
    <div>
      <dl className={styles.list}>
        {FIELDS.map((name) => (
          <div key={name} className={styles.row}>
            <dt>{t(`settings.details.${name}`)}</dt>
            <dd>{LTR.has(name) && me[name] ? <bdi dir="ltr">{shown(name)}</bdi> : shown(name)}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.hint}>{t('settings.details.readOnly')}</p>
    </div>
  );
}

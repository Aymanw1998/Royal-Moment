// The signed-in user's own details, one under the other: the ID first, shown
// and never changed; the rest can be edited and saved. A refusal is shown next
// to the field it names.
import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { getMe } from '../../WebServer/services/auth/fuctionsAuth';
import { saveProfile } from '../../WebServer/services/me';
import { rememberSessionUser } from '../../utils/session';
import styles from '../Settings/SettingsForm.module.css';
import { mobileError } from '../../utils/fieldChecks';

const EDITABLE = [
  { name: 'firstName' }, { name: 'lastName' },
  { name: 'phone', type: 'tel', ltr: true }, { name: 'email', type: 'email', ltr: true },
  { name: 'birth_date', type: 'date' }, { name: 'gender' }, { name: 'city' }, { name: 'street' },
];
const draftOf = (me) => Object.fromEntries(EDITABLE.map(({ name }) => [name, me[name] || '']));

export default function MyDetails() {
  const { t } = useI18n();
  const [me, setMe] = useState(undefined);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let alive = true;
    getMe().then((user) => {
      if (!alive) return;
      setMe(user || null);
      if (user) setDraft(draftOf(user));
    }).catch(() => alive && setMe(null));
    return () => { alive = false; };
  }, []);

  if (me === undefined) return <p>{t('common.loading')}</p>;
  if (!me) return <p role="alert" className={styles.alert}>{t('settings.details.failed')}</p>;

  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(me));
  const submit = async (event) => {
    event.preventDefault();
    setError(null);
    const wrongPhone = mobileError(draft.phone, { optional: true });
    if (wrongPhone) { setError({ field: 'phone', message: wrongPhone }); return; }
    setStatus('saving');
    try {
      const saved = await saveProfile({ ...draft, birth_date: draft.birth_date || '' });
      const next = { ...me, ...saved };
      setMe(next);
      setDraft(draftOf(next));
      rememberSessionUser(next);
      setStatus('saved');
    } catch (err) {
      setError({ field: err.field, message: err.message });
      setStatus(null);
    }
  };
  const errorFor = (name) => (error?.field === name ? error.message : '');

  return (
    <form onSubmit={submit} noValidate>
      <div className={styles.stack}>
        <label className={styles.field}>{t('settings.details.tz')}
          <input name="tz" value={me.tz || ''} readOnly aria-readonly="true" dir="ltr" className={styles.locked} />
          <span className={styles.hint}>{t('settings.details.tzLocked')}</span>
        </label>
        {EDITABLE.map(({ name, type = 'text', ltr }) => (
          <label key={name} className={styles.field}>{t(`settings.details.${name}`)}
            <input name={name} type={type} dir={ltr ? 'ltr' : undefined} value={draft[name]}
              aria-invalid={errorFor(name) ? true : undefined}
              onChange={(e) => { setDraft({ ...draft, [name]: e.target.value }); setStatus(null); }} />
            {errorFor(name) && <span className={styles.fieldError}>{errorFor(name)}</span>}
          </label>
        ))}
      </div>
      {error && !EDITABLE.some((f) => f.name === error.field) && <p role="alert" className={styles.alert}>{error.message}</p>}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={status === 'saving' || !dirty}>
          {status === 'saving' ? t('common.saving') : t('common.save')}
        </button>
        {status === 'saved' && <span className={styles.notice} role="status">{t('common.saved')}</span>}
      </div>
    </form>
  );
}

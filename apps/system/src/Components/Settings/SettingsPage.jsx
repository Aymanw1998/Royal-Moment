// Settings, in tabs: the hall's details and logo, my account (my details to read, password and notifications), prices and
// reminders. The open tab is kept in the address (?tab=…); leaving a tab with
// unsaved edits asks first. Users and event types have their own pages.
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext';
import ChangeOwnPassword from '../Profile/ChangeOwnPassword';
import MyDetails from '../Profile/MyDetails';
import PhoneNotifications from '../Profile/PhoneNotifications';
import BusinessSettings from './BusinessSettings';
import HallDetails from './HallDetails';
import NotifyChoices from './NotifyChoices';
import { ask } from '../Provides/confirmBus';
import { getUnsavedChanges, setUnsavedChanges } from '../../utils/unsavedChanges';
import { moneyShown } from '../../utils/moneyShown';
import styles from './SettingsPage.module.css';

// The hall's details come first; the page still opens on my account.
const ALL_TABS = ['hall', 'account', 'money', 'reminders'];
const BUSINESS_TABS = new Set(['money', 'reminders']);

export default function SettingsPage() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const TABS = moneyShown() ? ALL_TABS : ALL_TABS.filter((tab) => tab !== 'money');
  const requested = params.get('tab');
  const current = TABS.includes(requested) ? requested : 'account';
  // Unsaved edits are reported where the menu sees them too (utils/unsavedChanges).
  const onDirty = (value) => setUnsavedChanges(value);
  useEffect(() => () => setUnsavedChanges(null), []);

  const choose = async (tab) => {
    if (tab === current) return;
    if (getUnsavedChanges() === true && !(await ask('navigate'))) return;
    setUnsavedChanges(null);
    setParams({ tab }, { replace: true });
  };
  const onKey = (event) => {
    const step = { ArrowLeft: 1, ArrowRight: -1, Home: -TABS.length, End: TABS.length }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = TABS[Math.min(TABS.length - 1, Math.max(0, TABS.indexOf(current) + step))];
    choose(next).then(() => document.getElementById(`settings-tab-${next}`)?.focus());
  };

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t('settings.title')}</h1>
      <div className={styles.tabs} role="tablist" aria-label={t('settings.title')} onKeyDown={onKey}>
        {TABS.map((tab) => (
          <button key={tab} id={`settings-tab-${tab}`} type="button" role="tab" aria-selected={tab === current}
            aria-controls="settings-panel" tabIndex={tab === current ? 0 : -1}
            className={`${styles.tab} ${tab === current ? styles.on : ''}`} onClick={() => choose(tab)}>
            {t(`settings.tabs.${tab}`)}
          </button>
        ))}
      </div>
      <section id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${current}`} className={styles.section}>
        {current === 'account' && (
          <>
            <h2>{t('settings.myDetails')}</h2>
            <MyDetails />
            <h2>{t('settings.password')}</h2>
            <ChangeOwnPassword />
            <h2>{t('settings.notifications')}</h2>
            <NotifyChoices />
            <PhoneNotifications />
          </>
        )}
        {current === 'hall' && (
          <>
            <h2>{t('settings.hall.title')}</h2>
            <HallDetails onDirty={onDirty} />
          </>
        )}
        {BUSINESS_TABS.has(current) && (
          <BusinessSettings key={current} section={current} onDirty={onDirty} />
        )}
      </section>
    </div>
  );
}

// Password reset in two steps: the email gets a 6-digit code, then the code
// and a new password. The server answers the same for any address.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../../i18n/I18nContext';
import { forgotPassword, resetPassword } from '../../../WebServer/services/auth/fuctionsAuth';
import styles from '../LoginPage/LoginPage.module.css';
import PasswordInput from '../../UI/PasswordInput';

const MIN_PASSWORD = 8;

export default function ForgotPassword() {
  const { t } = useI18n();
  const [step, setStep] = useState('email'); // email | code | done
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const failure = (r) => r.message || t(r.code === 'NETWORK' ? 'common.errors.network' : 'common.errors.generic');

  const send = async (event) => {
    event.preventDefault();
    if (!email.trim()) return setError(t('common.required'));
    setBusy(true);
    setError('');
    const r = await forgotPassword(email.trim());
    setBusy(false);
    if (!r.ok) return setError(failure(r));
    setNotice(r.message);
    setStep('code');
  };

  const reset = async (event) => {
    event.preventDefault();
    if (password.length < MIN_PASSWORD) return setError(t('auth.forgot.tooShort'));
    if (password !== confirm) return setError(t('auth.forgot.mismatch'));
    setBusy(true);
    setError('');
    const r = await resetPassword(email.trim(), code.trim(), password);
    setBusy(false);
    if (!r.ok) return setError(failure(r));
    setStep('done');
  };

  return (
    <div className={styles.page}>
      <form className={styles.card} onSubmit={step === 'email' ? send : reset} noValidate>
        <h1 className={styles.title}>{t('auth.forgot.title')}</h1>
        {step === 'email' && (
          <>
            <p className={styles.intro}>{t('auth.forgot.intro')}</p>
            <label htmlFor="forgot-email" className={styles.label}>{t('auth.forgot.email')}</label>
            <input id="forgot-email" name="email" type="email" dir="ltr" autoComplete="email" className={styles.input}
              value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} />
          </>
        )}
        {step === 'code' && (
          <>
            {notice && <p className={styles.success} role="status">{notice}</p>}
            <label htmlFor="forgot-code" className={styles.label}>{t('auth.forgot.code')}</label>
            <input id="forgot-code" name="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" className={styles.input}
              value={code} onChange={(e) => setCode(e.target.value)} disabled={busy} />
            <label htmlFor="forgot-new" className={styles.label}>{t('auth.forgot.newPassword')}</label>
            <PasswordInput id="forgot-new" name="password" autoComplete="new-password" className={styles.input}
              value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
            <label htmlFor="forgot-confirm" className={styles.label}>{t('auth.forgot.confirmPassword')}</label>
            <PasswordInput id="forgot-confirm" name="confirm" autoComplete="new-password" className={styles.input}
              value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={busy} />
          </>
        )}
        {step === 'done' && <p className={styles.success} role="status">{t('auth.forgot.done')}</p>}

        {error && <p className={styles.error} role="alert">{error}</p>}
        {step !== 'done' && (
          <button type="submit" className={styles.submit} disabled={busy}>
            {step === 'email'
              ? (busy ? t('auth.forgot.sending') : t('auth.forgot.send'))
              : (busy ? t('auth.forgot.resetting') : t('auth.forgot.reset'))}
          </button>
        )}
        {step === 'code' && (
          <button type="button" className={styles.link} style={{ border: 0, background: 'none', cursor: 'pointer' }}
            onClick={() => { setStep('email'); setError(''); }}>{t('auth.forgot.resend')}</button>
        )}
        <Link to="/login" className={styles.link}>{t('auth.forgot.backToLogin')}</Link>
      </form>
    </div>
  );
}

// Password reset in two steps: the email gets a 6-digit code, then the code
// and a new password. The server answers the same for any address.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../../i18n/I18nContext';
import { forgotPassword, resetPassword } from '../../../WebServer/services/auth/fuctionsAuth';
import styles from '../LoginPage/LoginPage.module.css';
import PasswordInput from '../../UI/PasswordInput';
import FieldError from '../../UI/FieldError';
import useFormErrors from '../../../utils/useFormErrors';
import { emailError, passwordError } from '../../../utils/fieldChecks';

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

  const form = useFormErrors(step === 'email' ? { email: emailError(email, { optional: false }) } : {
    code: /^\d{6}$/.test(code.trim()) ? '' : 'הקוד צריך להכיל 6 ספרות',
    password: passwordError(password),
    confirm: !confirm ? 'יש להזין את הסיסמה החדשה שוב' : confirm !== password ? t('auth.forgot.mismatch') : '',
  });
  const edit = (name, set) => (e) => { form.touch(name); set(e.target.value); };

  const failure = (r) => r.message || t(r.code === 'NETWORK' ? 'common.errors.network' : 'common.errors.generic');

  const send = async (event) => {
    event.preventDefault();
    setError('');
    if (!form.validate()) return;
    setBusy(true);
    const r = await forgotPassword(email.trim());
    setBusy(false);
    if (!r.ok) return setError(failure(r));
    setNotice(r.message);
    setStep('code');
  };

  const reset = async (event) => {
    event.preventDefault();
    setError('');
    if (!form.validate()) return;
    setBusy(true);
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
            <input id="forgot-email" {...form.field('email', 'forgot-email')} type="email" dir="ltr" autoComplete="email" className={styles.input}
              value={email} onChange={edit('email', setEmail)} disabled={busy} />
            <FieldError id="forgot-email">{form.errors.email}</FieldError>
          </>
        )}
        {step === 'code' && (
          <>
            {notice && <p className={styles.success} role="status">{notice}</p>}
            <label htmlFor="forgot-code" className={styles.label}>{t('auth.forgot.code')}</label>
            <input id="forgot-code" {...form.field('code', 'forgot-code')} inputMode="numeric" autoComplete="one-time-code" dir="ltr" className={styles.input}
              value={code} onChange={edit('code', setCode)} disabled={busy} />
            <FieldError id="forgot-code">{form.errors.code}</FieldError>
            <label htmlFor="forgot-new" className={styles.label}>{t('auth.forgot.newPassword')}</label>
            <PasswordInput id="forgot-new" {...form.field('password', 'forgot-new')} autoComplete="new-password" className={styles.input}
              value={password} onChange={edit('password', setPassword)} disabled={busy} />
            <FieldError id="forgot-new">{form.errors.password}</FieldError>
            <label htmlFor="forgot-confirm" className={styles.label}>{t('auth.forgot.confirmPassword')}</label>
            <PasswordInput id="forgot-confirm" {...form.field('confirm', 'forgot-confirm')} autoComplete="new-password" className={styles.input}
              value={confirm} onChange={edit('confirm', setConfirm)} disabled={busy} />
            <FieldError id="forgot-confirm">{form.errors.confirm}</FieldError>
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

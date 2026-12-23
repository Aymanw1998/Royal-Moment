// Sign-in with the ID number, and the password. The server's message is shown as it
// comes (Hebrew); no connection gets a message of its own.
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useI18n } from '../../../i18n/I18nContext';
import { login } from '../../../WebServer/services/auth/fuctionsAuth';
import useFormErrors from '../../../utils/useFormErrors';
import FieldError from '../../UI/FieldError';
import EyeIcon from '../../UI/EyeIcon';
import logo from '../../../images/logo.png';
import styles from './LoginPage.module.css';

export function errorMessage(err, t) {
  const data = err?.response?.data;
  if (data?.message) return data.message;
  if (err?.response?.status === 429) return t('common.errors.rateLimited');
  if (!err?.response) return t('common.errors.network');
  return t('common.errors.generic');
}

export default function LoginPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const digits = identifier.replace(/[\s-]/g, '');
  const form = useFormErrors({
    tz: !digits ? 'יש להזין מספר תעודת זהות' : /^\d{5,9}$/.test(digits) ? '' : 'מספר תעודת הזהות צריך להכיל 5 עד 9 ספרות',
    password: password ? '' : 'יש להזין סיסמה',
  });

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!form.validate()) return;
    setBusy(true);
    try {
      await login(identifier.trim(), password);
      const back = location.state?.from?.pathname;
      navigate(back && back !== '/login' ? back : '/', { replace: true });
    } catch (err) {
      setError(errorMessage(err, t));
      setBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <form className={styles.card} onSubmit={submit} noValidate>
        <img src={logo} alt={t('common.appName')} className={styles.logo} />
        <h1 className={styles.title}>{t('auth.login.title')}</h1>

        <label htmlFor="login-identifier" className={styles.label}>{t('auth.login.identifier')}</label>
        <input id="login-identifier" {...form.field('tz', 'login-identifier')} className={styles.input} inputMode="numeric" autoComplete="username"
          dir="ltr" value={identifier} onChange={(e) => { form.touch('tz'); setIdentifier(e.target.value); }} disabled={busy} />
        <FieldError id="login-identifier">{form.errors.tz}</FieldError>

        <label htmlFor="login-password" className={styles.label}>{t('auth.login.password')}</label>
        <div className={styles.passwordRow}>
          <input id="login-password" {...form.field('password', 'login-password')} className={styles.input} autoComplete="current-password"
            type={showPassword ? 'text' : 'password'} dir="ltr" value={password}
            onChange={(e) => { form.touch('password'); setPassword(e.target.value); }} disabled={busy} />
          <button type="button" className={styles.eye} aria-controls="login-password"
            aria-label={t(showPassword ? 'common.hidePassword' : 'common.showPassword')}
            aria-pressed={showPassword} onClick={() => setShowPassword((v) => !v)}>
            <EyeIcon open={showPassword} />
          </button>
        </div>
        <FieldError id="login-password">{form.errors.password}</FieldError>

        {error && <p className={styles.error} role="alert">{error}</p>}

        <button type="submit" className={styles.submit} disabled={busy}>
          {busy ? t('auth.login.submitting') : t('auth.login.submit')}
        </button>
        <Link to="/forgot-password" className={styles.link}>{t('auth.login.forgot')}</Link>
      </form>
    </div>
  );
}

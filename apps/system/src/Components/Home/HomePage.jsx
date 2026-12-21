import { useI18n } from '../../i18n/I18nContext';

export default function HomePage() {
  const { t } = useI18n();
  return <h2>{t('app.home.title')}</h2>;
}

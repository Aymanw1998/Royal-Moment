// One catalog item: its description and unit price, edit and delete (to the
// recycle bin, after a confirmation).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext";
import { catalogApi } from "../../WebServer/services/catalog";
import useLiveRefresh from "../../locks/useLiveRefresh";
import { useConfirm } from "../Provides/ConfirmContext";
import { toast } from "../../ALERT/SystemToasts";
import { formatMoney } from "../../utils/money";
import { moneyShown } from "../../utils/moneyShown";
import Icon from "../UI/Icon";
import styles from "./Catalog.module.css";

const formatWhen = (iso) => (iso ? new Intl.DateTimeFormat("he-IL", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jerusalem" }).format(new Date(iso)) : "");

export default function CatalogView({ catalog }) {
  const { t } = useI18n();
  const { id } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const service = useMemo(() => catalogApi(catalog.api), [catalog.api]);
  const [item, setItem] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setItem(await service.get(id));
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [service, id]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh([catalog.lockKind], load);

  const remove = async () => {
    const ok = await confirm({
      title: t("catalog.deleteTitle"),
      message: t("catalog.deleteMessage", { name: item.description }),
      confirmText: t("catalog.delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await service.remove(id);
      toast.success(t("catalog.deleted"));
      navigate(catalog.path, { replace: true });
    } catch (err) {
      setBusy(false);
      toast.error(err.message);
    }
  };

  const back = (
    <button type="button" className={styles.backLink} onClick={() => navigate(catalog.path)}>
      <span aria-hidden="true">→</span> {t("catalog.back")}
    </button>
  );

  if (error) return <div className={styles.page}>{back}<div className={styles.card} role="alert"><p>{error}</p></div></div>;
  if (!item) return <div className={styles.page}><div className={styles.card} aria-busy="true"><p className={styles.muted}>{t("common.loading")}</p></div></div>;

  return (
    <div className={styles.page}>
      {back}
      <article className={`${styles.card} ${styles.record}`}>
        <span className={styles.recordIcon} aria-hidden="true"><Icon name={catalog.icon} size={24} /></span>
        <div className={styles.recordBody}>
          <h1 className={styles.title}>{item.description}</h1>
          <dl className={styles.facts}>
            {moneyShown() && <div><dt>{t("catalog.unitPrice")}</dt><dd className="price">{formatMoney(item.unitPrice)}</dd></div>}
            {item.updatedAt && <div><dt>{t("catalog.updated")}</dt><dd>{formatWhen(item.updatedAt)}</dd></div>}
          </dl>
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={() => navigate(`${catalog.path}/${id}/edit`)}>
            <span>{t("catalog.edit")}</span>
          </button>
          <button type="button" className={styles.danger} onClick={remove} disabled={busy}>
            <Icon name="trash" size={18} /><span>{t("catalog.delete")}</span>
          </button>
        </div>
      </article>
    </div>
  );
}

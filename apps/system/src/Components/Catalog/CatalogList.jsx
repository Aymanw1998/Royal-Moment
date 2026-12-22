// A catalog's list: search by description, each item with its unit price,
// "add". Re-read when someone changes the catalog (live updates).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext";
import { catalogApi } from "../../WebServer/services/catalog";
import useLiveRefresh from "../../locks/useLiveRefresh";
import { formatMoney } from "../../utils/money";
import EmptyState from "../UI/EmptyState";
import Icon from "../UI/Icon";
import styles from "./Catalog.module.css";
import table from "../UI/DataTable.module.css";

const fold = (text) => String(text).replace(/\s+/g, " ").trim().toLocaleLowerCase("he");

export default function CatalogList({ catalog }) {
  const { t } = useI18n();
  const w = (key, vars) => t(`catalog.${catalog.words}.${key}`, vars);
  const navigate = useNavigate();
  const service = useMemo(() => catalogApi(catalog.api), [catalog.api]);
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    try {
      setItems(await service.list());
      setError("");
    } catch (err) {
      setError(err.message || t("catalog.loadError"));
    }
  }, [service, t]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh([catalog.lockKind], load);

  const shown = (items || []).filter((item) => fold(item.description).includes(fold(query)));
  const add = (
    <button type="button" className={styles.primary} onClick={() => navigate(`${catalog.path}/new`)}>
      <Icon name="plus" size={18} /><span>{w("add")}</span>
    </button>
  );

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>{w("title")}</h1>
          {items && items.length > 0 && <p className={styles.sub}>{t("catalog.count", { count: items.length })}</p>}
        </div>
        {add}
      </header>

      {error && (
        <div role="alert" className={styles.error}>
          <span>{error}</span>
          <button type="button" className={styles.secondary} onClick={load}>{t("catalog.retry")}</button>
        </div>
      )}

      {!items && !error && <div className={styles.card} aria-busy="true"><p className={styles.muted}>{t("common.loading")}</p></div>}

      {items && items.length === 0 && (
        <div className={styles.card}><EmptyState icon={catalog.icon} title={w("empty")} hint={w("emptyHint")} action={add} /></div>
      )}

      {items && items.length > 0 && (
        <section className={`${styles.card} ${table.host}`}>
          <label className={styles.search}>
            <Icon name="search" size={18} />
            <input type="search" value={query} placeholder={t("catalog.search")} aria-label={t("catalog.search")}
              onChange={(e) => setQuery(e.target.value)} />
          </label>
          {shown.length === 0
            ? <p className={styles.muted}>{t("catalog.noResults")}</p>
            : (
              <div className={table.wrap}><div className={table.scroll}><table className={table.table}>
                <thead><tr><th scope="col">{t("catalog.description")}</th><th scope="col" className={`${table.num} ${styles.priceCol}`}>{t("catalog.unitPrice")}</th></tr></thead>
                <tbody>
                  {shown.map((item) => (
                    <tr key={item.id} className={table.clickable} onClick={() => navigate(`${catalog.path}/${item.id}`)}>
                      <td data-label={t("catalog.description")}>
                        <button type="button" className={`${styles.rowLink} ${table.strong}`} onClick={(e) => { e.stopPropagation(); navigate(`${catalog.path}/${item.id}`); }}>
                          {item.description}
                        </button>
                      </td>
                      <td data-label={t("catalog.unitPrice")} className={`${table.num} ${styles.priceCol} price`}>{formatMoney(item.unitPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
              {shown.length !== items.length && <div className={table.footer}><span>{shown.length} / {items.length}</span></div>}</div>
            )}
        </section>
      )}
    </div>
  );
}

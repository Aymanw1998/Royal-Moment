// A catalog's list: a free search by description, price and order in the
// «סינון» window, each item with its unit price, "add". An item (and a new one)
// opens in a window over the list (Outlet). Re-read when someone changes the catalog (live updates).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext";
import { catalogApi } from "../../WebServer/services/catalog";
import useLiveRefresh from "../../locks/useLiveRefresh";
import { formatMoney, parseMoney } from "../../utils/money";
import { moneyShown } from "../../utils/moneyShown";
import FilterDialog from "../UI/FilterDialog";
import { SearchField, SortField } from "../UI/ListTools";
import EmptyState from "../UI/EmptyState";
import Icon from "../UI/Icon";
import styles from "./Catalog.module.css";
import table from "../UI/DataTable.module.css";

const fold = (text) => String(text).replace(/\s+/g, " ").trim().toLocaleLowerCase("he");

export default function CatalogList({ catalog }) {
  const { t } = useI18n();
  const w = (key, vars) => t(`catalog.${catalog.words}.${key}`, vars);
  const navigate = useNavigate();
  const money = moneyShown();
  const service = useMemo(() => catalogApi(catalog.api), [catalog.api]);
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const NO_FILTER = { sort: "name", minPrice: "", maxPrice: "" };
  const [filters, setFilters] = useState(NO_FILTER);
  const setFilter = (name) => (e) => setFilters({ ...filters, [name]: e.target.value });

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

  const min = parseMoney(filters.minPrice), max = parseMoney(filters.maxPrice);
  const shown = (items || []).filter((item) => fold(item.description).includes(fold(query))
      && (filters.minPrice === "" || min === null || item.unitPrice >= min) && (filters.maxPrice === "" || max === null || item.unitPrice <= max))
    .sort((a, b) => (filters.sort === "price" ? a.unitPrice - b.unitPrice : filters.sort === "-price" ? b.unitPrice - a.unitPrice
      : String(a.description).localeCompare(String(b.description), "he")));
  const chosen = (filters.minPrice ? 1 : 0) + (filters.maxPrice ? 1 : 0);
  const show = (id) => navigate(`${catalog.path}/${id}`, { state: { fromList: true } });
  const add = (
    <button type="button" className={styles.primary} onClick={() => show("new")}>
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
        <div className={styles.card}><EmptyState icon={catalog.icon} title={w("empty")} hint={money ? w("emptyHint") : undefined} action={add} /></div>
      )}

      {items && items.length > 0 && (
        <section className={`${styles.card} ${table.host}`}>
          <div className={styles.tools}>
            <SearchField label={t("catalog.search")} placeholder={t("catalog.search")} value={query} onChange={setQuery} />
            {money && <><SortField label={t("common.list.sort")} value={filters.sort} onChange={(sort) => setFilters({ ...filters, sort })}
              options={Object.fromEntries(["name", "price", "-price"].map((k) => [k, t(`common.list.sorts.${k}`)]))} />
            <FilterDialog count={chosen} onClear={() => setFilters({ ...NO_FILTER, sort: filters.sort })}>
              <label className={styles.filterField}>{t("common.list.minPrice")}<input name="minPrice" inputMode="decimal" dir="ltr" value={filters.minPrice} onChange={setFilter("minPrice")} /></label>
              <label className={styles.filterField}>{t("common.list.maxPrice")}<input name="maxPrice" inputMode="decimal" dir="ltr" value={filters.maxPrice} onChange={setFilter("maxPrice")} /></label>
            </FilterDialog></>}
          </div>
          {shown.length === 0
            ? <p className={styles.muted}>{t("catalog.noResults")}</p>
            : (
              <div className={table.wrap}><div className={table.scroll}><table className={table.table}>
                <thead><tr><th scope="col">{t("catalog.description")}</th>{money && <th scope="col" className={`${table.num} ${styles.priceCol}`}>{t("catalog.unitPrice")}</th>}</tr></thead>
                <tbody>
                  {shown.map((item) => (
                    <tr key={item.id} className={table.clickable} onClick={() => show(item.id)}>
                      <td data-label={t("catalog.description")}>
                        <button type="button" className={`${styles.rowLink} ${table.strong}`} onClick={(e) => { e.stopPropagation(); show(item.id); }}>
                          {item.description}
                        </button>
                      </td>
                      {money && <td data-label={t("catalog.unitPrice")} className={`${table.num} ${styles.priceCol} price`}>{formatMoney(item.unitPrice)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table></div>
              {shown.length !== items.length && <div className={table.footer}><span>{shown.length} / {items.length}</span></div>}</div>
            )}
        </section>
      )}
      <Outlet context={{ reload: load }} />
    </div>
  );
}

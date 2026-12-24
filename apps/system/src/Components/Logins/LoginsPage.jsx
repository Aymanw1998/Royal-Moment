// Root's sign-in history: every user's sign-ins, in every hall, the latest first.
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/I18nContext";
import { listLogins } from "../../WebServer/services/logins";
import { listHalls } from "../../WebServer/services/halls";
import { formatDateTime } from "../../utils/dates";
import FilterDialog from "../UI/FilterDialog";
import { ListTabs, SearchField } from "../UI/ListTools";
import { Field } from "../Bookings/BookingParts";
import page from "../Settings/SettingsPage.module.css";
import form from "../Settings/SettingsForm.module.css";
import table from "../UI/DataTable.module.css";

const NO_FILTER = { hallId: "", from: "", to: "" };
const initial = { ...NO_FILTER, result: "", q: "", page: 1 };

export default function LoginsPage() {
  const { t } = useI18n();
  const [query, setQuery] = useState(initial);
  const [data, setData] = useState(null);
  const [halls, setHalls] = useState([]);
  const [error, setError] = useState("");
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const number = ++sequence.current;
    try {
      const sent = Object.fromEntries(Object.entries(query).filter(([, value]) => value));
      const answer = await listLogins(sent);
      if (number === sequence.current) { setData(answer); setError(""); }
    } catch (err) { if (number === sequence.current) setError(err.message); }
  }, [query]);
  useEffect(() => {
    const timer = setTimeout(load, query.q ? 200 : 0);
    return () => { clearTimeout(timer); sequence.current++; };
  }, [load, query.q]);
  useEffect(() => { listHalls().then(setHalls, () => {}); }, []); // without it only the hall filter is empty

  const change = (patch) => setQuery((now) => ({ ...now, page: 1, ...patch }));
  const filter = (name) => ({ name, value: query[name], onChange: (e) => change({ [name]: e.target.value }) });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const col = (name) => t(`logins.columns.${name}`);
  return (
    <div className={page.page}>
      <h1 className={page.title}>{t("logins.title")}</h1>
      <section className={`${page.section} ${table.host}`}>
        <p className={form.hint}>{t("logins.hint")}</p>
        <ListTabs label={t("logins.title")} value={query.result || "all"} onChange={(key) => change({ result: key === "all" ? "" : key })}
          tabs={["all", "ok", "failed"].map((key) => ({ key, label: t(`logins.tabs.${key}`) }))} />
        <div className={form.toolbar}>
          <SearchField label={t("common.search")} placeholder={t("logins.search")} value={query.q} onChange={(q) => change({ q })} />
          <FilterDialog count={Object.keys(NO_FILTER).filter((key) => query[key]).length} onClear={() => change(NO_FILTER)}>
            <Field label={t("logins.hall")} options={{ "": t("logins.allHalls"), ...Object.fromEntries(halls.map((h) => [h.id, h.name])) }} {...filter("hallId")} />
            <Field label={t("logins.from")} type="date" {...filter("from")} /><Field label={t("logins.to")} type="date" {...filter("to")} />
          </FilterDialog>
        </div>
        {error && <p role="alert" className={form.alert}>{error}</p>}
        {!data ? !error && <p>{t("common.loading")}</p> : (
          <div className={table.wrap}><div className={table.scroll}><table className={`${table.table} ${table.wide}`}>
            <thead><tr>{["user", "at", "result", "hall", "device"].map((name) => <th key={name} scope="col">{col(name)}</th>)}</tr></thead>
            <tbody>
              {!data.items.length && <tr><td colSpan={5} className={table.muted}>{t("logins.empty")}</td></tr>}
              {data.items.map((row) => <tr key={row.id}>
                <td data-label={col("user")}><span><span className={table.strong}>{row.name || "—"}</span>{row.role && <span className={table.sub}>{t(`logins.roles.${row.role}`)}</span>}</span></td>
                <td data-label={col("at")}><bdi className={table.nowrap}>{formatDateTime(row.at)}</bdi></td>
                <td data-label={col("result")}><span className={`${table.pill} ${row.result === "ok" ? table.toneGold : table.toneRed}`}>{t(`logins.results.${row.result}`)}</span></td>
                <td data-label={col("hall")}><span>{row.hallName || "—"}{row.site && <span className={`${table.sub} ${table.ltr}`}>{row.site}</span>}</span></td>
                <td data-label={col("device")}><span>{row.device || "—"}{row.ip && <span className={`${table.sub} ${table.ltr}`}>{row.ip}</span>}</span></td>
              </tr>)}
            </tbody>
          </table></div>
          <div className={table.footer}><span>{t("logins.count", { count: data.total })}</span>
            <span className={table.pager}>
              <button type="button" className={table.pageButton} disabled={data.page <= 1} onClick={() => change({ page: data.page - 1 })}>{t("logins.previous")}</button>
              {t("logins.page", { page: data.page, pages })}
              <button type="button" className={table.pageButton} disabled={data.page >= pages} onClick={() => change({ page: data.page + 1 })}>{t("logins.next")}</button>
            </span></div></div>
        )}
      </section>
    </div>
  );
}

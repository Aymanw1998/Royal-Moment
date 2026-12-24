// The recycle bin: what was deleted in the last 30 days, to put back or to
// delete for good (asks first).
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nContext";
import { listTrash, restoreTrash, purgeTrash } from "../../WebServer/services/trash";
import useLiveRefresh from "../../locks/useLiveRefresh";
import { formatDateTime } from "../../utils/dates";
import { ask } from "../Provides/confirmBus";
import EmptyState from "../UI/EmptyState";
import { ListTabs, SearchField, matches } from "../UI/ListTools";
import page from "../Settings/SettingsPage.module.css";
import form from "../Settings/SettingsForm.module.css";
import table from "../UI/DataTable.module.css";

const KINDS = ["booking", "food-item", "table"];
const DAY_MS = 86400000;
const daysLeft = (iso) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / DAY_MS));

export default function TrashPage() {
  const { t } = useI18n();
  const [items, setItems] = useState(null);
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try { setItems(await listTrash()); } catch (err) { setError(err.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(KINDS, load);

  const act = async (item, work, done) => {
    setError(""); setNotice(""); setBusy(item.id);
    try {
      await work(item.id);
      setNotice(t(done, { name: item.label }));
    } catch (err) { setError(err.message); }
    await load();
    setBusy("");
  };
  const purge = async (item) => {
    if (await ask("delete", { message: t("trash.purgeMessage", { name: item.label }) })) await act(item, purgeTrash, "trash.purged");
  };

  const shown = (items || []).filter((i) => (tab === "all" || i.kind === tab) && matches(query, i.label, i.deletedBy));
  const kindName = (kind) => (KINDS.includes(kind) ? t(`trash.kinds.${kind}`) : kind);
  return (
    <div className={page.page}>
      <h1 className={page.title}>{t("trash.title")}</h1>
      <section className={`${page.section} ${table.host}`}>
        <p className={form.hint}>{t("trash.hint")}</p>
        {error && <p role="alert" className={form.alert}>{error}</p>}
        {notice && <p role="status" className={form.notice}>{notice}</p>}
        {!items ? !error && <p>{t("common.loading")}</p> : !items.length ? <EmptyState icon="trash" title={t("trash.empty")} /> : <>
          <ListTabs label={t("trash.title")} value={tab} onChange={setTab}
            tabs={[{ key: "all", label: t("trash.all"), count: items.length },
              ...KINDS.map((kind) => ({ key: kind, label: t(`trash.tabs.${kind}`), count: items.filter((i) => i.kind === kind).length }))]} />
          <div className={form.toolbar}><SearchField label={t("common.search")} placeholder={t("trash.search")} value={query} onChange={setQuery} /></div>
          <div className={table.wrap}><div className={table.scroll}><table className={table.table}>
            <thead><tr>
              <th scope="col">{t("trash.columns.item")}</th><th scope="col">{t("trash.columns.kind")}</th><th scope="col">{t("trash.columns.deleted")}</th>
              <th scope="col">{t("trash.columns.left")}</th><th scope="col"><span className="sr-only">{t("trash.columns.actions")}</span></th>
            </tr></thead>
            <tbody>
              {!shown.length && <tr><td colSpan={5} className={table.muted}>{t("common.noResults")}</td></tr>}
              {shown.map((item) => {
                const left = daysLeft(item.expiresAt);
                return <tr key={item.id}>
                  <td data-label={t("trash.columns.item")}><span className={table.strong}>{item.label}</span></td>
                  <td data-label={t("trash.columns.kind")}>{kindName(item.kind)}</td>
                  <td data-label={t("trash.columns.deleted")}><span><bdi className={table.nowrap}>{formatDateTime(item.deletedAt)}</bdi>{item.deletedBy && <span className={table.sub}>{item.deletedBy}</span>}</span></td>
                  <td data-label={t("trash.columns.left")}><span className={left <= 3 ? table.due : undefined}>{left <= 1 ? t("trash.lastDay") : t("trash.days", { count: left })}</span></td>
                  <td className={table.actionsCell}><div className={table.actions}>
                    <button type="button" className={form.small} disabled={Boolean(busy)} onClick={() => act(item, restoreTrash, "trash.restored")}>{t("trash.restore")}</button>
                    <button type="button" className={`${form.small} ${form.danger}`} disabled={Boolean(busy)} onClick={() => purge(item)}>{t("trash.purge")}</button>
                  </div></td>
                </tr>;
              })}
            </tbody>
          </table></div></div>
        </>}
      </section>
    </div>
  );
}

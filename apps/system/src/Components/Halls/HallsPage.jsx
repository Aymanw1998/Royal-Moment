// Root's halls: every hall with its manager and number of events; a new hall
// and its manager in one form; deactivate and activate (asks first); a manager
// for a hall without one; and entering a hall to work in it.
// Every check is the server's; its refusal is shown next to the field it names.
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext";
import { listHalls, createHall, setHallActive, addManager, enterHall } from "../../WebServer/services/halls";
import { ask } from "../Provides/confirmBus";
import { ListTabs, SearchField, matches } from "../UI/ListTools";
import { showPhone } from "../Settings/UsersSettings";
import { setUnsavedChanges } from "../../utils/unsavedChanges";
import page from "../Settings/SettingsPage.module.css";
import form from "../Settings/SettingsForm.module.css";
import table from "../UI/DataTable.module.css";
import PasswordInput from "../UI/PasswordInput";
import { idError, mobileError } from "../../utils/fieldChecks";

const MANAGER_FIELDS = [
  { name: "firstName", autoComplete: "off" },
  { name: "lastName", autoComplete: "off" },
  { name: "phone", type: "tel", ltr: true, autoComplete: "off" },
  { name: "tz", ltr: true, inputMode: "numeric", autoComplete: "off" },
  { name: "password", type: "password", ltr: true, autoComplete: "new-password" },
];
const NO_MANAGER = Object.fromEntries(MANAGER_FIELDS.map((f) => [f.name, ""]));

function Field({ id, label, value, onChange, error, ...input }) {
  const invalid = Boolean(error);
  const Input = input.type === "password" ? PasswordInput : "input";
  return (
    <div className={form.field}>
      <label htmlFor={id}>{label}</label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined} {...input} />
      {invalid && <p id={`${id}-error`} className={form.fieldError}>{error}</p>}
    </div>
  );
}

// hall: null for a new hall (its name too), else a manager for that hall.
function HallForm({ hall, onSaved, onCancel }) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [manager, setManager] = useState(NO_MANAGER);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const dirty = Boolean(name) || Object.values(manager).some(Boolean);
  useEffect(() => { setUnsavedChanges(dirty); }, [dirty]);
  useEffect(() => () => setUnsavedChanges(false), []);
  // The manager's ID number and mobile are checked here first (every wrong one shown at once).
  const [checks, setChecks] = useState({});
  const errorOf = (part, field) => (part === "manager" && checks[field]) || (error && error.part === part && error.field === field ? error.message : "");

  const submit = async (event) => {
    event.preventDefault();
    setError(null);
    const found = Object.fromEntries([["phone", mobileError(manager.phone)], ["tz", idError(manager.tz)]].filter(([, m]) => m));
    setChecks(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      if (hall) await addManager(hall.id, manager);
      else await createHall({ hall: { name }, manager });
      setUnsavedChanges(false);
      onSaved(t(hall ? "halls.managerAdded" : "halls.created"));
    } catch (err) {
      setError({ part: err.part || (hall ? "manager" : ""), field: err.field, message: err.message });
      setSaving(false);
    }
  };
  const known = error && ((error.part === "hall" && error.field === "name") || (error.part === "manager" && MANAGER_FIELDS.some((f) => f.name === error.field)));

  return (
    <form className={form.panel} onSubmit={submit} noValidate>
      <h3>{hall ? t("halls.addManagerTitle", { name: hall.name }) : t("halls.newTitle")}</h3>
      {!hall && (
        <>
          <p className={form.hint}>{t("halls.newHint")}</p>
          <h4>{t("halls.hallPart")}</h4>
          <div className={form.fields}>
            <Field id="hall-name" label={t("halls.fields.name")} value={name} onChange={setName} error={errorOf("hall", "name")} required maxLength={80} />
          </div>
          <h4>{t("halls.managerPart")}</h4>
        </>
      )}
      <div className={form.fields}>
        {MANAGER_FIELDS.map((f) => (
          <Field key={f.name} id={`manager-${f.name}`} label={t(`settings.users.fields.${f.name}`)} value={manager[f.name]}
            onChange={(v) => setManager((m) => ({ ...m, [f.name]: v }))} error={errorOf("manager", f.name)}
            type={f.type || "text"} dir={f.ltr ? "ltr" : undefined} inputMode={f.inputMode} autoComplete={f.autoComplete} required />
        ))}
      </div>
      {error && !known && <p role="alert" className={form.alert}>{error.message}</p>}
      <div className={form.actions}>
        <button type="submit" className={form.primary} disabled={saving}>
          {saving ? t("common.saving") : t(hall ? "halls.saveManager" : "halls.create")}
        </button>
        <button type="button" className={form.secondary} onClick={onCancel} disabled={saving}>{t("common.cancel")}</button>
      </div>
    </form>
  );
}

export default function HallsPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [halls, setHalls] = useState(null);
  const [tab, setTab] = useState("active");
  const [query, setQuery] = useState("");
  const [loadError, setLoadError] = useState("");
  const [open, setOpen] = useState(null); // null | { kind: "new" } | { kind: "manager", hall }
  const [notice, setNotice] = useState("");
  const [rowError, setRowError] = useState("");

  const load = useCallback(async () => {
    try {
      setHalls(await listHalls());
      setLoadError("");
    } catch (err) {
      setLoadError(err.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const saved = async (message) => {
    setOpen(null);
    setNotice(message);
    await load();
  };

  const setActive = async (hall, active) => {
    setRowError("");
    setNotice("");
    if (!active) {
      const yes = await ask({
        title: t("halls.deactivateTitle"),
        message: t("halls.deactivateMessage", { name: hall.name }),
        confirmText: t("halls.deactivate"),
        cancelText: t("common.cancel"),
        danger: true,
      });
      if (!yes) return;
    }
    try {
      await setHallActive(hall.id, active);
      await load();
    } catch (err) {
      setRowError(err.message);
    }
  };

  const enter = (hall) => {
    enterHall(hall);
    navigate("/");
  };

  const body = () => {
    if (loadError) return <p role="alert" className={form.alert}>{loadError}</p>;
    if (!halls) return <p>{t("common.loading")}</p>;
    const inTab = halls.filter((h) => (tab === "active") === (h.active === true));
    const shown = inTab.filter((h) => matches(query, h.name, h.manager?.name, h.manager?.phone, showPhone(h.manager?.phone)));
    return (
      <>
        <div className={form.toolbar}>
          <span className={form.hint}>{halls.length === 1 ? t("halls.countOne") : t("halls.count", { count: halls.length })}</span>
          <button type="button" className={form.primary} onClick={() => { setOpen({ kind: "new" }); setNotice(""); }}>{t("halls.new")}</button>
        </div>
        <ListTabs label={t("halls.title")} value={tab} onChange={setTab}
          tabs={[{ key: "active", label: t("halls.tabs.active"), count: halls.filter((h) => h.active === true).length },
            { key: "inactive", label: t("halls.tabs.inactive"), count: halls.filter((h) => h.active !== true).length }]} />
        <div className={form.toolbar}>
          <SearchField label={t("common.search")} placeholder={t("halls.search")} value={query} onChange={setQuery} />
        </div>
        {rowError && <p role="alert" className={form.alert}>{rowError}</p>}
        {notice && <p className={form.notice} role="status">{notice}</p>}
        <div className={table.wrap}><div className={table.scroll}>
          <table className={table.table}>
            <thead>
              <tr>
                <th scope="col">{t("halls.columns.name")}</th>
                <th scope="col">{t("halls.columns.manager")}</th>
                <th scope="col">{t("halls.columns.status")}</th>
                <th scope="col">{t("halls.columns.bookings")}</th>
                <th scope="col"><span className="sr-only">{t("halls.columns.actions")}</span></th>
              </tr>
            </thead>
            <tbody>
              {!shown.length && <tr><td colSpan={5} className={table.muted}>{halls.length ? t("common.noResults") : t("halls.empty")}</td></tr>}
              {shown.map((hall) => (
                <tr key={hall.id}>
                  <td data-label={t("halls.columns.name")}><span className={`${table.strong} ${table.nowrap}`}>{hall.name}</span></td>
                  <td data-label={t("halls.columns.manager")}>
                    {hall.manager
                      ? <><span className={table.nowrap}>{hall.manager.name}</span>{hall.manager.phone && <span className={`${table.sub} ${table.ltr}`}>{showPhone(hall.manager.phone)}</span>}</>
                      : <span className={table.muted}>{t("halls.noManager")}</span>}
                  </td>
                  <td data-label={t("halls.columns.status")}>
                    <span className={`${table.pill} ${hall.active ? table.toneGold : table.toneGrey}`}>{t(hall.active ? "halls.active" : "halls.inactive")}</span>
                  </td>
                  <td data-label={t("halls.columns.bookings")}>{hall.bookings ?? 0}</td>
                  <td className={table.actionsCell}>
                    <div className={table.actions}>
                      <button type="button" className={form.primary} onClick={() => enter(hall)}>{t("halls.enter")}</button>
                      {!hall.manager && <button type="button" className={form.small} onClick={() => { setOpen({ kind: "manager", hall }); setNotice(""); }}>{t("halls.addManager")}</button>}
                      {hall.active
                        ? <button type="button" className={`${form.small} ${form.danger}`} onClick={() => setActive(hall, false)}>{t("halls.deactivate")}</button>
                        : <button type="button" className={form.small} onClick={() => setActive(hall, true)}>{t("halls.activate")}</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div></div>
        {open?.kind === "new" && <HallForm key="new" onSaved={saved} onCancel={() => setOpen(null)} />}
        {open?.kind === "manager" && <HallForm key={`m-${open.hall.id}`} hall={open.hall} onSaved={saved} onCancel={() => setOpen(null)} />}
      </>
    );
  };

  return (
    <div className={page.page}>
      <h1 className={page.title}>{t("halls.title")}</h1>
      <section className={`${page.section} ${table.host}`}>{body()}</section>
    </div>
  );
}

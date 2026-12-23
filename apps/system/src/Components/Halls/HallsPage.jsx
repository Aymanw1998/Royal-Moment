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
import { phoneSearch, showPhone } from "../../utils/phone";
import { IdInput, PhoneInput } from "../UI/TidyInput";
import { setUnsavedChanges } from "../../utils/unsavedChanges";
import page from "../Settings/SettingsPage.module.css";
import form from "../Settings/SettingsForm.module.css";
import table from "../UI/DataTable.module.css";
import PasswordInput from "../UI/PasswordInput";
import FieldError from "../UI/FieldError";
import RequiredMark from "../UI/RequiredMark";
import useFormErrors from "../../utils/useFormErrors";
import { idError, mobileError, passwordError, textError } from "../../utils/fieldChecks";

const MANAGER_FIELDS = [
  { name: "firstName", autoComplete: "off" },
  { name: "lastName", autoComplete: "off" },
  { name: "phone", type: "tel", ltr: true, autoComplete: "off" },
  { name: "tz", ltr: true, inputMode: "numeric", autoComplete: "off" },
  { name: "password", type: "password", ltr: true, autoComplete: "new-password" },
];
const NO_MANAGER = Object.fromEntries(MANAGER_FIELDS.map((f) => [f.name, ""]));

// name: "hall.name" or "manager.<field>", as the server names them.
function Field({ id, name, label, value, onChange, errors, ...input }) {
  const Input = { password: PasswordInput, tel: PhoneInput }[input.type] || (name === "manager.tz" ? IdInput : "input");
  return (
    <div className={form.field}>
      <label htmlFor={id}>{label}<RequiredMark /></label>
      <Input id={id} value={value} onChange={(e) => { errors.touch(name); onChange(e.target.value); }} aria-required {...errors.field(name, id)} {...input} />
      <FieldError id={id}>{errors.errors[name]}</FieldError>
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
  const errors = useFormErrors({
    ...(!hall && { "hall.name": textError(name, "שם אולם", { max: 80 }) }),
    "manager.firstName": textError(manager.firstName, "שם פרטי", { max: 60 }),
    "manager.lastName": textError(manager.lastName, "שם משפחה", { max: 60 }),
    "manager.phone": mobileError(manager.phone),
    "manager.tz": idError(manager.tz),
    "manager.password": passwordError(manager.password),
  });

  const submit = async (event) => {
    event.preventDefault();
    setError(null);
    if (!errors.validate()) return;
    setSaving(true);
    try {
      if (hall) await addManager(hall.id, manager);
      else await createHall({ hall: { name }, manager });
      setUnsavedChanges(false);
      onSaved(t(hall ? "halls.managerAdded" : "halls.created"));
    } catch (err) {
      setSaving(false);
      if (!errors.refuse(err, `${err.part || "manager"}.${err.field}`)) setError(err.message);
    }
  };

  return (
    <form className={form.panel} onSubmit={submit} noValidate>
      <h3>{hall ? t("halls.addManagerTitle", { name: hall.name }) : t("halls.newTitle")}</h3>
      {!hall && (
        <>
          <p className={form.hint}>{t("halls.newHint")}</p>
          <h4>{t("halls.hallPart")}</h4>
          <div className={form.fields}>
            <Field id="hall-name" name="hall.name" errors={errors} label={t("halls.fields.name")} value={name} onChange={setName} maxLength={80} />
          </div>
          <h4>{t("halls.managerPart")}</h4>
        </>
      )}
      <div className={form.fields}>
        {MANAGER_FIELDS.map((f) => (
          <Field key={f.name} id={`manager-${f.name}`} name={`manager.${f.name}`} errors={errors} label={t(`settings.users.fields.${f.name}`)} value={manager[f.name]}
            onChange={(v) => setManager((m) => ({ ...m, [f.name]: v }))}
            type={f.type || "text"} dir={f.ltr ? "ltr" : undefined} inputMode={f.inputMode} autoComplete={f.autoComplete} />
        ))}
      </div>
      {error && <p role="alert" className={form.alert}>{error}</p>}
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
    const shown = inTab.filter((h) => matches(query, h.name, h.manager?.name, ...phoneSearch(h.manager?.phone)));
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

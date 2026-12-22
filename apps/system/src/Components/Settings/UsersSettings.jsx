// The system's users: the list, a new user, editing (the phone included),
// deactivating (asks first; never one's own user) and a new password.
// Every check is the server's; its refusal is shown next to the field it names.
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/I18nContext";
import { listUsers, createUser, updateUser, setUserPassword } from "../../WebServer/services/users";
import { ask } from "../Provides/confirmBus";
import { getStoredUserId } from "../../utils/session";
import styles from "./SettingsForm.module.css";
import { ListTabs, SearchField, SortField, matches } from "../UI/ListTools";
import table from "../UI/DataTable.module.css";
import PasswordInput from "../UI/PasswordInput";
import { idError, mobileError } from "../../utils/fieldChecks";

const EMPTY = { birth_date: "", gender: "", city: "", street: "", firstName: "", lastName: "", phone: "", tz: "", email: "", password: "" };
const FIELDS = [
  { name: "tz", ltr: true, inputMode: "numeric" },
  { name: "firstName", optional: true, autoComplete: "given-name" },
  { name: "lastName", optional: true, autoComplete: "family-name" },
  { name: "phone", optional: true, type: "tel", ltr: true, autoComplete: "tel" },
  { name: "birth_date", type: "date", ltr: true, optional: true, autoComplete: "bday" },
  { name: "gender", optional: true },
  { name: "city", optional: true, autoComplete: "address-level2" },
  { name: "street", optional: true, autoComplete: "street-address" },
  { name: "email", type: "email", ltr: true, optional: true, autoComplete: "email" },
  { name: "password", type: "password", ltr: true, newOnly: true, autoComplete: "new-password" },
];
// Tells the page whether a form holds unsaved edits; false again when it closes.
function useReportDirty(dirty, onDirty) {
  const report = useRef(onDirty);
  report.current = onDirty;
  useEffect(() => { report.current(dirty); }, [dirty]);
  useEffect(() => () => report.current(false), []);
}

export const showPhone = (phone) => (phone && phone.length === 10 ? `${phone.slice(0, 3)}-${phone.slice(3)}` : phone || "");

// A password field gets its own show/hide button.
const Input = ({ type, ...props }) => (type === "password" ? <PasswordInput {...props} /> : <input type={type} {...props} />);

function UserForm({ user, onSaved, onCancel, onDirty }) {
  const { t } = useI18n();
  const isNew = !user;
  const [initial] = useState(() => (isNew ? EMPTY : { ...EMPTY, ...user, birth_date: user.birth_date || "" }));
  const [values, setValues] = useState(initial);
  useReportDirty(JSON.stringify(values) !== JSON.stringify(initial), onDirty);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const profile = Object.fromEntries(FIELDS.filter((f) => isNew || !f.newOnly).map(({ name }) => [name, values[name]]));
    // An Israeli ID number and mobile, checked here before sending (the server checks again).
    const wrong = [["tz", idError(values.tz)], ["phone", mobileError(values.phone, { optional: true })]].find(([, m]) => m);
    if (wrong) { setError({ field: wrong[0], message: wrong[1] }); setSaving(false); return; }
    try {
      const saved = isNew
        ? await createUser(profile)
        : await updateUser(user.id, profile);
      onSaved(saved);
    } catch (err) {
      setError({ field: err.field, message: err.message });
      setSaving(false);
    }
  };

  return (
    <form className={styles.panel} onSubmit={submit} noValidate>
      <h3>{isNew ? t("settings.users.new") : t("settings.users.editTitle", { name: `${user.firstName} ${user.lastName}` })}</h3>
      <p className={styles.hint}>{t("settings.users.idHint")}</p>
      <div className={styles.fields}>
        {FIELDS.filter((f) => isNew || !f.newOnly).map((f) => {
          const invalid = error?.field === f.name;
          return (
            <div key={f.name} className={styles.field}>
              <label htmlFor={`user-${f.name}`}>
                {t(`settings.users.fields.${f.name}`)}{f.optional ? ` (${t("common.optional")})` : ""}
              </label>
              <Input id={`user-${f.name}`} name={f.name} type={f.type || "text"} dir={f.ltr ? "ltr" : undefined}
                required={!f.optional} inputMode={f.inputMode} autoComplete={f.autoComplete} value={values[f.name]}
                aria-invalid={invalid || undefined} aria-describedby={invalid ? `user-${f.name}-error` : undefined}
                onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} />
              {invalid && <p id={`user-${f.name}-error`} className={styles.fieldError}>{error.message}</p>}
            </div>
          );
        })}
      </div>
      {error && !FIELDS.some((f) => f.name === error.field) && <p role="alert" className={styles.alert}>{error.message}</p>}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={saving}>{saving ? t("common.saving") : t("common.save")}</button>
        <button type="button" className={styles.secondary} onClick={onCancel} disabled={saving}>{t("common.cancel")}</button>
      </div>
    </form>
  );
}

function PasswordForm({ user, onDone, onDirty }) {
  const { t } = useI18n();
  const [password, setPassword] = useState("");
  useReportDirty(password !== "", onDirty);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await setUserPassword(user.id, password);
      onDone(t("settings.users.passwordDone"));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };
  return (
    <form className={styles.panel} onSubmit={submit} noValidate>
      <h3>{t("settings.users.passwordTitle", { name: `${user.firstName} ${user.lastName}` })}</h3>
      <div className={styles.field}>
        <label htmlFor="user-new-password">{t("settings.users.fields.password")}</label>
        <PasswordInput id="user-new-password" name="newPassword" autoComplete="new-password"
          value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={Boolean(error) || undefined} />
        <span className={styles.hint}>{t("settings.users.passwordHint")}</span>
      </div>
      {error && <p role="alert" className={styles.alert}>{error}</p>}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={saving}>{t("settings.users.savePassword")}</button>
        <button type="button" className={styles.secondary} onClick={() => onDone("")} disabled={saving}>{t("common.cancel")}</button>
      </div>
    </form>
  );
}

export default function UsersSettings({ onDirty = () => {} }) {
  const { t } = useI18n();
  const me = getStoredUserId();
  const [users, setUsers] = useState(null);
  const [tab, setTab] = useState("active");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("name");
  const [loadError, setLoadError] = useState("");
  const [open, setOpen] = useState(null); // null | { kind: "new" | "edit" | "password", user }
  const [notice, setNotice] = useState("");
  const [rowError, setRowError] = useState("");

  const load = useCallback(async () => {
    try {
      setUsers(await listUsers());
      setLoadError("");
    } catch (err) {
      setLoadError(err.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const saved = async () => {
    setOpen(null);
    setNotice(t("common.saved"));
    await load();
  };

  const setActive = async (user, active) => {
    setRowError("");
    setNotice("");
    if (!active) {
      const yes = await ask({
        title: t("settings.users.deactivateTitle"),
        message: t("settings.users.deactivateMessage", { name: `${user.firstName} ${user.lastName}` }),
        confirmText: t("settings.users.deactivate"),
        cancelText: t("common.cancel"),
        danger: true,
      });
      if (!yes) return;
    }
    try {
      await updateUser(user.id, { active });
      await load();
    } catch (err) {
      setRowError(err.message);
    }
  };

  if (loadError) return <p role="alert" className={styles.alert}>{loadError}</p>;
  if (!users) return <p>{t("common.loading")}</p>;
  // Tabs: active or inactive; a free search; the order in the «סינון» window.
  const name = (u) => `${u.firstName} ${u.lastName}`;
  const inTab = users.filter((u) => (tab === "active") === (u.active === true));
  const shown = inTab.filter((u) => matches(query, name(u), u.phone, showPhone(u.phone), u.tz, u.email))
    .sort((a, b) => (sort === "newest" ? String(b.createdAt || "").localeCompare(String(a.createdAt || "")) : name(a).localeCompare(name(b), "he") * (sort === "-name" ? -1 : 1)));

  return (
    <div>
      <div className={styles.toolbar}>
        <span className={styles.hint}>{users.length === 1 ? t("settings.users.countOne") : t("settings.users.count", { count: users.length })}</span>
        <button type="button" className={styles.primary} onClick={() => { setOpen({ kind: "new" }); setNotice(""); }}>
          {t("settings.users.new")}
        </button>
      </div>
      <ListTabs label={t("app.nav.users")} value={tab} onChange={setTab}
        tabs={[{ key: "active", label: t("settings.users.tabs.active"), count: users.filter((u) => u.active === true).length },
          { key: "inactive", label: t("settings.users.tabs.inactive"), count: users.filter((u) => u.active !== true).length }]} />
      <div className={styles.toolbar}>
        <SearchField label={t("common.search")} placeholder={t("settings.users.search")} value={query} onChange={setQuery} />
        <SortField label={t("settings.users.sort.label")} value={sort} onChange={setSort}
          options={Object.fromEntries(["name", "-name", "newest"].map((k) => [k, t(`settings.users.sort.${k}`)]))} />
      </div>
      {rowError && <p role="alert" className={styles.alert}>{rowError}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      <div className={table.wrap}><div className={table.scroll}>
        <table className={table.table}>
          <thead>
            <tr>
              <th scope="col">{t("settings.users.columns.name")}</th>
              <th scope="col">{t("settings.users.fields.phone")}</th>
              <th scope="col">{t("settings.users.fields.tz")}</th>
              <th scope="col">{t("settings.users.fields.email")}</th>
              <th scope="col">{t("settings.users.columns.status")}</th>
              <th scope="col"><span className="sr-only">{t("settings.users.columns.actions")}</span></th>
            </tr>
          </thead>
          <tbody>
            {!shown.length && <tr><td colSpan={6} className={table.muted}>{t("common.noResults")}</td></tr>}
            {shown.map((user) => (
              <tr key={user.id}>
                <td data-label={t("settings.users.columns.name")}><span className={`${table.strong} ${table.nowrap}`}>{user.firstName} {user.lastName}</span>{user.id === me && <span className={table.sub}>{t("settings.users.you")}</span>}</td>
                <td data-label={t("settings.users.fields.phone")}><span className={table.ltr}>{showPhone(user.phone) || "—"}</span></td>
                <td data-label={t("settings.users.fields.tz")}>{user.tz ? <span className={table.ltr}>{user.tz}</span> : <span className={styles.fieldError}>{t("settings.users.missingId")}</span>}</td>
                <td data-label={t("settings.users.fields.email")}>{user.email ? <span className={table.ltr}>{user.email}</span> : <span className={table.muted}>—</span>}</td>
                <td data-label={t("settings.users.columns.status")}>
                  <span className={`${table.pill} ${user.active ? table.toneGold : table.toneGrey}`}>
                    {t(user.active ? "settings.users.active" : "settings.users.inactive")}
                  </span>
                </td>
                <td className={table.actionsCell}>
                  <div className={table.actions}>
                    <button type="button" className={styles.small} onClick={() => setOpen({ kind: "edit", user })}>{t("settings.users.edit")}</button>
                    <button type="button" className={styles.small} onClick={() => setOpen({ kind: "password", user })}>{t("settings.users.password")}</button>
                    {user.id !== me && (user.active
                      ? <button type="button" className={`${styles.small} ${styles.danger}`} onClick={() => setActive(user, false)}>{t("settings.users.deactivate")}</button>
                      : <button type="button" className={styles.small} onClick={() => setActive(user, true)}>{t("settings.users.activate")}</button>)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div></div>
      {open?.kind === "new" && <UserForm key="new" onSaved={saved} onCancel={() => setOpen(null)} onDirty={onDirty} />}
      {open?.kind === "edit" && <UserForm key={open.user.id} user={open.user} onSaved={saved} onCancel={() => setOpen(null)} onDirty={onDirty} />}
      {open?.kind === "password" && (
        <PasswordForm key={`p-${open.user.id}`} user={open.user} onDone={(message) => { setOpen(null); setNotice(message); }} onDirty={onDirty} />
      )}
    </div>
  );
}

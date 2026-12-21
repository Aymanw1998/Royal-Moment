// The system's users: the list, a new user, editing (the phone included),
// deactivating (asks first; never one's own user) and a new password.
// Every check is the server's; its refusal is shown next to the field it names.
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/I18nContext";
import { listUsers, createUser, updateUser, setUserPassword } from "../../WebServer/services/users";
import { ask } from "../Provides/confirmBus";
import { getStoredUserId } from "../../utils/session";
import styles from "./SettingsForm.module.css";
import table from "../UI/DataTable.module.css";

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
              <input id={`user-${f.name}`} name={f.name} type={f.type || "text"} dir={f.ltr ? "ltr" : undefined}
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
        <input id="user-new-password" name="newPassword" type="password" dir="ltr" autoComplete="new-password"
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

  return (
    <div>
      <div className={styles.toolbar}>
        <span className={styles.hint}>{users.length === 1 ? t("settings.users.countOne") : t("settings.users.count", { count: users.length })}</span>
        <button type="button" className={styles.primary} onClick={() => { setOpen({ kind: "new" }); setNotice(""); }}>
          {t("settings.users.new")}
        </button>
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
            {users.map((user) => (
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

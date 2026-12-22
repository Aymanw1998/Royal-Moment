// One's own password. Goes through POST /auth/change-password with the current
// password; the server signs out every other device and starts a new session here.
import React, { useState } from "react";
import RequiredMark from "../UI/RequiredMark";
import styles from "./Profile.module.css";
import { toast } from "../../ALERT/SystemToasts.jsx";
import { changePassword } from "../../WebServer/services/auth/fuctionsAuth";
import { newPasswordError } from "../../utils/passwordChange";
import { useI18n } from "../../i18n/I18nContext";
import PasswordInput from "../UI/PasswordInput";

const PROBLEM_KEYS = { BAD_INPUT: "common.required", TOO_SHORT: "auth.change.tooShort", SAME: "auth.change.same", MISMATCH: "auth.change.mismatch" };

export default function ChangeOwnPassword() {
  const { t } = useI18n();
  const [values, setValues] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (name) => (e) => setValues((v) => ({ ...v, [name]: e.target.value }));
  const reset = () => setValues({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const serverError = (code) => {
    const known = ["WRONG_PASSWORD", "WEAK_PASSWORD", "EXPIRED", "RATE_LIMITED"];
    return t(`auth.change.errors.${known.includes(code) ? code : "generic"}`);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    const problem = newPasswordError(values);
    if (problem) return setError(t(PROBLEM_KEYS[problem]));
    setSaving(true);
    try {
      await changePassword(values.currentPassword, values.newPassword);
      reset();
      toast.success(t("auth.change.done"));
    } catch (err) {
      setError(serverError(err?.code));
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    reset();
    setError("");
  };
  const filled = Object.values(values).some(Boolean);

  const field = (name, label, autoComplete) => (
    <>
      <label htmlFor={`own-${name}`}>{label}<RequiredMark /></label>
      <PasswordInput id={`own-${name}`} name={name} autoComplete={autoComplete} value={values[name]} onChange={set(name)} disabled={saving} />
    </>
  );

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {field("currentPassword", t("auth.change.current"), "current-password")}
      {field("newPassword", t("auth.change.next"), "new-password")}
      {field("confirmPassword", t("auth.change.confirm"), "new-password")}
      <small>{t("auth.change.tooShort")}</small>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={saving}>{saving ? t("auth.change.submitting") : t("auth.change.submit")}</button>
        <button type="button" className={styles.secondary} data-action="cancel" onClick={cancel} disabled={saving || !filled}>{t("common.cancel")}</button>
      </div>
    </form>
  );
}

// One's own password. Goes through POST /auth/change-password with the current
// password; the server signs out every other device and starts a new session here.
import React, { useState } from "react";
import RequiredMark from "../UI/RequiredMark";
import styles from "./Profile.module.css";
import { toast } from "../../ALERT/SystemToasts.jsx";
import { changePassword } from "../../WebServer/services/auth/fuctionsAuth";
import { passwordError } from "../../utils/fieldChecks";
import useFormErrors from "../../utils/useFormErrors";
import FieldError from "../UI/FieldError";
import { useI18n } from "../../i18n/I18nContext";
import PasswordInput from "../UI/PasswordInput";

export default function ChangeOwnPassword() {
  const { t } = useI18n();
  const [values, setValues] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const form = useFormErrors({
    currentPassword: values.currentPassword ? "" : "יש להזין את הסיסמה הנוכחית",
    newPassword: passwordError(values.newPassword) || (values.newPassword === values.currentPassword ? t("auth.change.same") : ""),
    confirmPassword: !values.confirmPassword ? "יש להזין את הסיסמה החדשה שוב" : values.confirmPassword !== values.newPassword ? t("auth.change.mismatch") : "",
  });
  const set = (name) => (e) => { form.touch(name); setValues((v) => ({ ...v, [name]: e.target.value })); };
  const reset = () => { setValues({ currentPassword: "", newPassword: "", confirmPassword: "" }); form.reset(); };
  const serverError = (code) => {
    const known = ["WRONG_PASSWORD", "WEAK_PASSWORD", "EXPIRED", "RATE_LIMITED"];
    return t(`auth.change.errors.${known.includes(code) ? code : "generic"}`);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (!form.validate()) return;
    setSaving(true);
    try {
      await changePassword(values.currentPassword, values.newPassword);
      reset();
      toast.success(t("auth.change.done"));
    } catch (err) {
      const message = serverError(err?.code);
      const name = { WRONG_PASSWORD: "currentPassword", WEAK_PASSWORD: "newPassword" }[err?.code];
      if (!form.refuse({ message }, name)) setError(message);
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
      <PasswordInput id={`own-${name}`} aria-required {...form.field(name, `own-${name}`)} autoComplete={autoComplete} value={values[name]} onChange={set(name)} disabled={saving} />
      <FieldError id={`own-${name}`}>{form.errors[name]}</FieldError>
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

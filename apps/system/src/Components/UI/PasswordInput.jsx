// A password field with its own show/hide button (the eye), for every
// password field in the system. Every prop but `className` goes to the input.
import { useState } from "react";
import { useI18n } from "../../i18n/I18nContext";
import EyeIcon from "./EyeIcon";
import styles from "./PasswordInput.module.css";

export default function PasswordInput({ id, className = "", ...props }) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  return (
    <div className={styles.wrap}>
      <input id={id} dir="ltr" {...props} className={className} type={show ? "text" : "password"} />
      <button type="button" className={styles.eye} aria-controls={id} aria-pressed={show}
        aria-label={t(show ? "common.hidePassword" : "common.showPassword")} onClick={() => setShow((v) => !v)}>
        <EyeIcon open={show} />
      </button>
    </div>
  );
}

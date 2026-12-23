// The error line under a field: a drawn mark and what to fix. Nothing when there is no message.
import Icon from "./Icon";
import styles from "./FieldError.module.css";

export default function FieldError({ id, children, ...props }) {
  if (!children) return null;
  return <span id={id && `${id}-error`} className={styles.error} {...props}><Icon name="warning" size={16} />{children}</span>;
}

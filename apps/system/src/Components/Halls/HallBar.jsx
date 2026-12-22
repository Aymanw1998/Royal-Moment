// While root works inside a hall: which hall, and the way back to the list.
import { useNavigate } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext";
import { leaveHall } from "../../WebServer/services/halls";
import { useSessionRole } from "../../utils/useSessionRole";
import styles from "./HallsPage.module.css";

export default function HallBar() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { root, hallId, hallName } = useSessionRole();
  if (!root || !hallId) return null;
  const [before, after = ""] = t("halls.inHall", { name: "\u0000" }).split("\u0000");
  return (
    <div className={styles.bar} role="region" aria-label={t("halls.inHall", { name: hallName })}>
      <span>{before}<span className={styles.name}>{hallName}</span>{after}</span>
      <button type="button" className={styles.back} onClick={() => { leaveHall(); navigate("/halls"); }}>{t("halls.back")}</button>
    </div>
  );
}

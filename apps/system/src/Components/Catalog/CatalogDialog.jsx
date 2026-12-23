// A catalog item's window over the list: new (/x/new) or edit (/x/:id, under
// the item's edit lock; delete is here too). Description and unit price in
// shekels; saved in agorot.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext";
import { catalogApi } from "../../WebServer/services/catalog";
import useItemLock from "../../locks/useItemLock";
import LockedScreen from "../../locks/LockedScreen";
import LockLostBanner from "../../locks/LockLostBanner";
import ReadOnlyArea from "../../locks/ReadOnlyArea";
import useReloadOnUnblock from "../../locks/useReloadOnUnblock";
import { toast } from "../../ALERT/SystemToasts";
import { ask } from "../Provides/confirmBus";
import { setUnsavedChanges } from "../../utils/unsavedChanges";
import { moneyInput, parseMoney } from "../../utils/money";
import { moneyShown } from "../../utils/moneyShown";
import { priceError, textError } from "../../utils/fieldChecks";
import useFormErrors from "../../utils/useFormErrors";
import FieldError from "../UI/FieldError";
import FormDialog from "../UI/FormDialog";
import Icon from "../UI/Icon";
import RequiredMark from "../UI/RequiredMark";
import styles from "./Catalog.module.css";

const EMPTY = { description: "", unitPrice: "" };
const formatWhen = (iso) => new Intl.DateTimeFormat("he-IL", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jerusalem" }).format(new Date(iso));

export default function CatalogDialog({ catalog }) {
  const { t } = useI18n();
  const w = (key) => t(`catalog.${catalog.words}.${key}`);
  const { id } = useParams();
  const editing = Boolean(id);
  const money = moneyShown(); // without it no price is asked or sent; the server keeps the stored one
  const navigate = useNavigate();
  const { state } = useLocation();
  const { reload } = useOutletContext() || {};
  const service = useMemo(() => catalogApi(catalog.api), [catalog.api]);
  const lock = useItemLock(editing ? `${catalog.lockKind}:${id}` : null);
  const [opened, setOpened] = useState(null);
  const [values, setValues] = useState(EMPTY);
  const [notice, setNotice] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const form = useFormErrors({
    description: textError(values.description.replace(/\s+/g, " "), t("catalog.description"), { max: 200 }),
    unitPrice: money ? priceError(values.unitPrice, "מחיר") : "",
  });

  useEffect(() => { setUnsavedChanges(dirty); }, [dirty]);
  useEffect(() => () => setUnsavedChanges(null), []);

  const { reset } = form;
  const read = useCallback(async () => {
    try {
      const item = await service.get(id);
      setOpened(item);
      setValues({ description: item.description, unitPrice: moneyInput(item.unitPrice) });
      setNotice(null);
      setDirty(false);
      return true;
    } catch (err) {
      setLoadError(err.message);
      return false;
    }
  }, [service, id]);
  useEffect(() => { if (editing) read(); }, [editing, read]);
  // Another tab saved while this one waited: start from what it saved.
  useReloadOnUnblock(lock.status, read);

  // Opened from the list: back to it, so that "back" does not open the window again.
  const close = () => (state?.fromList ? navigate(-1) : navigate(catalog.path, { replace: true }));
  const done = (message) => { toast.success(message); reload?.(); close(); };

  const change = (name) => (e) => {
    setValues((v) => ({ ...v, [name]: e.target.value }));
    form.touch(name);
    setDirty(true);
  };

  const failed = (err) => {
    setSaving(false);
    if (!form.refuse(err)) setNotice({ message: err.message, stale: err.code === "STALE" });
  };
  const submit = async (e) => {
    e.preventDefault();
    setNotice(null);
    if (!form.validate()) return;
    const description = values.description.replace(/\s+/g, " ").trim();
    const input = money ? { description, unitPrice: parseMoney(values.unitPrice) } : { description };
    setSaving(true);
    try {
      if (editing) await service.update(id, { ...input, baseVersion: opened?.updatedAt });
      else await service.create(input);
      done(t("catalog.saved"));
    } catch (err) {
      failed(err);
    }
  };
  const remove = async () => {
    const yes = await ask({
      title: t("catalog.deleteTitle"),
      message: t("catalog.deleteMessage", { name: opened.description }),
      confirmText: t("catalog.delete"),
      cancelText: t("common.cancel"),
      danger: true,
    });
    if (!yes) return;
    setSaving(true);
    try {
      await service.remove(id);
      done(t("catalog.deleted"));
    } catch (err) {
      failed(err);
    }
  };

  const title = editing ? w("editTitle") : w("newTitle");
  const blocked = editing && lock.status === "blocked";
  const loading = editing && (!opened || lock.status === "loading");
  if (blocked || loadError || loading) {
    return (
      <FormDialog title={title} onClose={close}>
        {blocked ? <LockedScreen holder={lock.holder} />
          : loadError ? <p role="alert">{loadError}</p>
          : <p className={styles.muted} aria-busy="true">{t("common.loading")}</p>}
      </FormDialog>
    );
  }

  const field = (name) => ({ id: `catalog-${name}`, value: values[name], onChange: change(name), "aria-required": true, ...form.field(name, `catalog-${name}`) });
  const readonly = editing && lock.status === "readonly";

  return (
    <FormDialog title={title} dirty={dirty} busy={saving} disabled={editing && lock.status !== "held"} onClose={close} onSubmit={submit}
      extra={editing && !readonly && (
        <button type="button" className={styles.danger} onClick={remove} disabled={saving}>
          <Icon name="trash" size={18} /><span>{t("catalog.delete")}</span>
        </button>
      )}>
      {readonly && <LockLostBanner reason={lock.reason} onRestore={lock.retry} />}
      {notice && (
        <div role="alert" className={styles.error}>
          <span>{notice.message}</span>
          {notice.stale && <button type="button" className={styles.secondary} onClick={() => { reset(); read(); }}>{t("catalog.reload")}</button>}
        </div>
      )}
      <ReadOnlyArea readonly={readonly} className={styles.fields}>
        <div className={styles.field}>
          <label htmlFor="catalog-description">{t("catalog.description")}<RequiredMark /></label>
          <input type="text" autoFocus autoComplete="off" placeholder={w("placeholder")} {...field("description")} />
          <FieldError id="catalog-description">{form.errors.description}</FieldError>
        </div>
        {money && <div className={styles.field}>
          <label htmlFor="catalog-unitPrice">{t("catalog.unitPrice")}<RequiredMark /></label>
          <div className={styles.money}>
            <span aria-hidden="true">₪</span>
            <input type="text" inputMode="decimal" dir="ltr" autoComplete="off" placeholder="0" {...field("unitPrice")} />
          </div>
          <FieldError id="catalog-unitPrice">{form.errors.unitPrice}</FieldError>
          <p className={styles.hint}>{t("catalog.priceHint")}</p>
        </div>}
      </ReadOnlyArea>
      {opened?.updatedAt && <p className={styles.hint}>{t("catalog.updated")}: {formatWhen(opened.updatedAt)}</p>}
    </FormDialog>
  );
}

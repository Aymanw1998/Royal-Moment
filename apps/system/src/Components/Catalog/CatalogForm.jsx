// A catalog item's form: new (/x/new) or edit (/x/:id/edit, under the item's
// edit lock). Description and unit price in shekels; saved in agorot.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext";
import { catalogApi } from "../../WebServer/services/catalog";
import useItemLock from "../../locks/useItemLock";
import LockedScreen from "../../locks/LockedScreen";
import LockLostBanner from "../../locks/LockLostBanner";
import ReadOnlyArea from "../../locks/ReadOnlyArea";
import useReloadOnUnblock from "../../locks/useReloadOnUnblock";
import { toast } from "../../ALERT/SystemToasts";
import { setUnsavedChanges } from "../../utils/unsavedChanges";
import { moneyInput, parseMoney } from "../../utils/money";
import { moneyShown } from "../../utils/moneyShown";
import RequiredMark from "../UI/RequiredMark";
import styles from "./Catalog.module.css";

const EMPTY = { description: "", unitPrice: "" };

export default function CatalogForm({ catalog, editing = false }) {
  const { t } = useI18n();
  const w = (key) => t(`catalog.${catalog.words}.${key}`);
  const { id } = useParams();
  const money = moneyShown(); // without it no price is asked or sent; the server keeps the stored one
  const navigate = useNavigate();
  const service = useMemo(() => catalogApi(catalog.api), [catalog.api]);
  const lock = useItemLock(editing ? `${catalog.lockKind}:${id}` : null);
  const [opened, setOpened] = useState(null);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const dirty = useRef(false);

  const markDirty = (value) => { dirty.current = value; setUnsavedChanges(value); };
  useEffect(() => { setUnsavedChanges(false); return () => setUnsavedChanges(null); }, []);

  const read = useCallback(async () => {
    try {
      const item = await service.get(id);
      setOpened(item);
      setValues({ description: item.description, unitPrice: moneyInput(item.unitPrice) });
      setErrors({});
      setNotice(null);
      markDirty(false);
    } catch (err) {
      setLoadError(err.message);
    }
  }, [service, id]);
  useEffect(() => { if (editing) read(); }, [editing, read]);
  // Another tab saved while this one waited: start from what it saved.
  useReloadOnUnblock(lock.status, read);

  const change = (name) => (e) => {
    setValues((v) => ({ ...v, [name]: e.target.value }));
    setErrors((errs) => ({ ...errs, [name]: "" }));
    markDirty(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    const description = values.description.replace(/\s+/g, " ").trim();
    const unitPrice = parseMoney(values.unitPrice);
    const found = {};
    if (!description) found.description = t("catalog.requiredDescription");
    if (money && unitPrice === null) found.unitPrice = t("catalog.invalidPrice");
    setErrors(found);
    if (Object.keys(found).length) return;
    const input = money ? { description, unitPrice } : { description };
    setSaving(true);
    setNotice(null);
    try {
      const saved = editing
        ? await service.update(id, { ...input, baseVersion: opened?.updatedAt })
        : await service.create(input);
      markDirty(false);
      toast.success(t("catalog.saved"));
      navigate(`${catalog.path}/${saved.id}`, { replace: true });
    } catch (err) {
      setSaving(false);
      if (err.field === "description" || err.field === "unitPrice") setErrors({ [err.field]: err.message });
      else setNotice({ message: err.message, stale: err.code === "STALE" });
    }
  };

  const cancel = () => navigate(editing ? `${catalog.path}/${id}` : catalog.path);

  if (editing && lock.status === "blocked") return <div className={styles.page}><div className={styles.card}><LockedScreen holder={lock.holder} /></div></div>;
  if (loadError) return <div className={styles.page}><div className={styles.card} role="alert"><p>{loadError}</p></div></div>;
  if (editing && (!opened || lock.status === "loading")) return <div className={styles.page}><div className={styles.card} aria-busy="true"><p className={styles.muted}>{t("common.loading")}</p></div></div>;

  const field = (name) => ({
    id: `catalog-${name}`,
    name,
    value: values[name],
    onChange: change(name),
    "aria-invalid": errors[name] ? "true" : "false",
    "aria-describedby": errors[name] ? `catalog-${name}-error` : undefined,
  });

  return (
    <div className={styles.page}>
      <form className={`${styles.card} ${styles.form}`} onSubmit={submit} noValidate>
        <h1 className={styles.title}>{editing ? w("editTitle") : w("newTitle")}</h1>

        {editing && lock.status === "readonly" && <LockLostBanner reason={lock.reason} onRestore={lock.retry} />}

        {notice && (
          <div role="alert" className={styles.error}>
            <span>{notice.message}</span>
            {notice.stale && <button type="button" className={styles.secondary} onClick={read}>{t("catalog.reload")}</button>}
          </div>
        )}

        <ReadOnlyArea readonly={editing && lock.status === "readonly"} className={styles.fields}>
        <div className={styles.field}>
          <label htmlFor="catalog-description">{t("catalog.description")}<RequiredMark /></label>
          <input type="text" maxLength={200} autoComplete="off" placeholder={w("placeholder")} {...field("description")} />
          {errors.description && <p id="catalog-description-error" className={styles.fieldError}>{errors.description}</p>}
        </div>

        {money && <div className={styles.field}>
          <label htmlFor="catalog-unitPrice">{t("catalog.unitPrice")}<RequiredMark /></label>
          <div className={styles.money}>
            <span aria-hidden="true">₪</span>
            <input type="text" inputMode="decimal" dir="ltr" autoComplete="off" placeholder="0" {...field("unitPrice")} />
          </div>
          <p className={styles.hint}>{t("catalog.priceHint")}</p>
          {errors.unitPrice && <p id="catalog-unitPrice-error" className={styles.fieldError}>{errors.unitPrice}</p>}
        </div>}
        </ReadOnlyArea>

        <div className={styles.formActions}>
          <button type="submit" className={styles.primary} disabled={saving || (editing && lock.status !== "held")}><span>{saving ? t("catalog.saving") : t("catalog.save")}</span></button>
          <button type="button" className={styles.secondary} onClick={cancel}>{t("catalog.cancel")}</button>
        </div>
      </form>
    </div>
  );
}

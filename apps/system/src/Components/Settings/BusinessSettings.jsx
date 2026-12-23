// One part of the business settings (section): prices (the hall's base price
// and VAT), event types (their own page) or reminders. Each part saves only
// its own values; the server checks every value and its refusal is shown next
// to the field it names. onDirty(true|false) reports unsaved edits.
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/I18nContext";
import { getSettings, saveSettings } from "../../WebServer/services/settings";
import { moneyInput, parseMoney } from "../../utils/money";
import { priceError, textError } from "../../utils/fieldChecks";
import useFormErrors from "../../utils/useFormErrors";
import FieldError from "../UI/FieldError";
import RequiredMark from "../UI/RequiredMark";
import styles from "./SettingsForm.module.css";
import { SearchField, matches } from "../UI/ListTools";

const KEYS = {
  money: ["hallPrice", "vat"],
  eventTypes: ["eventTypes"],
  reminders: ["reminders"],
};
// The reminder choices, furthest first (the server keeps the same list).
export const REMINDER_DAYS = [30, 14, 7, 3, 1];
const fieldId = (field) => `settings-${field.replace(/\./g, "-")}`;
const pickKeys = (settings, keys) => Object.fromEntries(keys.map((k) => [k, settings[k]]));
const shownMoney = (part) => ({ ...part, vat: { ...part.vat }, hallPrice: moneyInput(part.hallPrice ?? 0) });

// What a part sends: prices with the VAT rate as a number and the hall's price in agorot.
function toPatch(section, draft) {
  if (section !== "money") return draft;
  const rate = String(draft.vat.rate).trim();
  return { hallPrice: parseMoney(draft.hallPrice), vat: { ...draft.vat, rate: rate === "" ? null : Number(rate) } };
}

const clean = (name) => String(name ?? "").replace(/\s+/g, " ").trim();
// An event type's name: required, up to 40 letters, and not in the list already (others).
const typeError = (name, others) => textError(name, "שם לסוג האירוע", { max: 40 }) || (others.some((o) => clean(o.name) === clean(name)) ? "סוג האירוע הזה כבר ברשימה" : "");
function findErrors(section, draft, newType) {
  if (!draft) return {};
  if (section === "money") {
    const rate = String(draft.vat.rate ?? "").trim();
    return { hallPrice: priceError(draft.hallPrice, "מחיר אולם"), rate: !rate ? "יש להזין שיעור מע״מ" : Number(rate) >= 0 && Number(rate) <= 100 ? "" : "שיעור המע״מ צריך להיות בין 0 ל-100" };
  }
  if (section !== "eventTypes") return {};
  const found = Object.fromEntries(draft.eventTypes.map((type, i) => [`type-${i}`, typeError(type.name, draft.eventTypes.filter((_, j) => j !== i))]));
  return { ...found, newType: clean(newType) ? typeError(newType, draft.eventTypes) : "" };
}

export default function BusinessSettings({ section, onDirty = () => {} }) {
  const { t } = useI18n();
  const keys = KEYS[section];
  const [draft, setDraft] = useState(null);
  const [typeQuery, setTypeQuery] = useState(""); // event types: a free search
  const [baseline, setBaseline] = useState("");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState(null);
  const [newType, setNewType] = useState("");
  const found = findErrors(section, draft, newType);
  const form = useFormErrors(found);
  const dirtyRef = useRef(onDirty);
  dirtyRef.current = onDirty;

  const show = (settings) => {
    const picked = pickKeys(settings, KEYS[section]);
    const part = section === "money" ? shownMoney(picked) : picked;
    setDraft(part);
    setBaseline(JSON.stringify(part));
  };

  useEffect(() => {
    let alive = true;
    getSettings()
      .then((settings) => alive && show(settings))
      .catch((err) => alive && setLoadError(err.message));
    return () => { alive = false; };
  }, [section]);

  const dirty = draft !== null && JSON.stringify(draft) !== baseline;
  useEffect(() => { dirtyRef.current(dirty); }, [dirty]);
  useEffect(() => () => dirtyRef.current(false), []);

  if (loadError) return <p role="alert" className={styles.alert}>{loadError}</p>;
  if (!draft) return <p>{t("common.loading")}</p>;

  const update = (change) => { setDraft((d) => ({ ...d, ...change })); setStatus(null); };
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (section === "eventTypes") setTypeQuery(""); // a wrong name may be hidden by the search
    if (!form.validate({ ...found, newType: "" })) return;
    setStatus("saving");
    try {
      show(await saveSettings(toPatch(section, draft)));
      setStatus("saved");
    } catch (err) {
      setStatus(null);
      if (!form.refuse(err, err.field === "vat.rate" ? "rate" : err.field)) setError(err.message);
    }
  };

  const addType = () => {
    if (!form.validate({ newType: found.newType })) return;
    update({ eventTypes: [...draft.eventTypes, { name: clean(newType) }] });
    setNewType("");
  };
  const dayLabel = (d) => t(`settings.business.reminders.day.${d}`);
  const days = draft.reminders?.daysBefore || [];

  return (
    <form onSubmit={submit} noValidate>
      {section === "money" && (
        <div className={styles.stack}>
          <div className={styles.field}>
            <label htmlFor={fieldId("hallPrice")}>{t("settings.business.money.hallPrice")}<RequiredMark /></label>
            <input id={fieldId("hallPrice")} aria-required {...form.field("hallPrice", fieldId("hallPrice"))} inputMode="decimal" dir="ltr"
              value={draft.hallPrice} onChange={(e) => { form.touch("hallPrice"); update({ hallPrice: e.target.value }); }} />
            <FieldError id={fieldId("hallPrice")}>{form.errors.hallPrice}</FieldError>
            <span className={styles.hint}>{t("settings.business.money.hallPriceHint")}</span>
          </div>
          <div className={styles.field}>
            <label htmlFor={fieldId("vat.rate")}>{t("settings.business.money.rate")}<RequiredMark /></label>
            <input id={fieldId("vat.rate")} aria-required {...form.field("rate", fieldId("vat.rate"))} type="number" min="0" max="100" step="0.01" dir="ltr"
              value={draft.vat.rate} onChange={(e) => { form.touch("rate"); update({ vat: { ...draft.vat, rate: e.target.value } }); }} />
            <FieldError id={fieldId("vat.rate")}>{form.errors.rate}</FieldError>
          </div>
          <label className={styles.check}>
            <input name="included" type="checkbox" checked={draft.vat.included}
              onChange={(e) => update({ vat: { ...draft.vat, included: e.target.checked } })} />
            {t("settings.business.money.included")}
          </label>
        </div>
      )}

      {section === "eventTypes" && (
        <div className={styles.field}>
          <SearchField label={t("common.search")} placeholder={t("settings.business.types.search")} value={typeQuery} onChange={setTypeQuery} />
          <ul className={styles.list}>
            {draft.eventTypes.map((type, i) => !matches(typeQuery, type.name) ? null : (
              <li key={type.id || `new-${i}`}><div className={styles.inlineRow}>
                <input id={fieldId(`type-${i}`)} {...form.field(`type-${i}`, fieldId(`type-${i}`))} aria-label={t("settings.business.types.name")} value={type.name} className={styles.grow}
                  onChange={(e) => { form.touch(`type-${i}`); update({ eventTypes: draft.eventTypes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) }); }} />
                <button type="button" className={`${styles.small} ${styles.danger}`}
                  onClick={() => update({ eventTypes: draft.eventTypes.filter((_, j) => j !== i) })}>
                  <span aria-hidden="true">✕</span><span className="sr-only">{t("settings.business.remove", { name: type.name })}</span>
                </button>
              </div>
              <FieldError id={fieldId(`type-${i}`)}>{form.errors[`type-${i}`]}</FieldError></li>
            ))}
          </ul>
          <div className={styles.addRow}>
            <input id={fieldId("newType")} {...form.field("newType", fieldId("newType"))} aria-label={t("settings.business.types.new")} placeholder={t("settings.business.types.new")}
              value={newType} onChange={(e) => { form.touch("newType"); setNewType(e.target.value); }} />
            <button type="button" className={styles.secondary} disabled={!newType.trim()}
              onClick={addType}>
              {t("settings.business.add")}
            </button>
          </div>
          <FieldError id={fieldId("newType")}>{form.errors.newType}</FieldError>
        </div>
      )}

      {section === "reminders" && (
        <fieldset className={styles.field}>
          <legend className={styles.hint}>{t("settings.business.reminders.intro")}</legend>
          <div className={styles.stack}>
            {REMINDER_DAYS.map((d) => (
              <label key={d} className={styles.check}>
                <input name={`day-${d}`} type="checkbox" checked={days.includes(d)}
                  onChange={(e) => update({ reminders: { daysBefore: REMINDER_DAYS.filter((x) => (x === d ? e.target.checked : days.includes(x))) } })} />
                {dayLabel(d)}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {error && <p role="alert" className={styles.alert}>{error}</p>}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={status === "saving" || !dirty}>
          {status === "saving" ? t("common.saving") : t("common.save")}
        </button>
        {status === "saved" && <span className={styles.notice} role="status">{t("common.saved")}</span>}
      </div>
    </form>
  );
}

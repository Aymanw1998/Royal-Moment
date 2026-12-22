// One part of the business settings (section): prices (the hall's base price
// and VAT), event types (their own page) or reminders. Each part saves only
// its own values; the server checks every value and its refusal is shown next
// to the field it names. onDirty(true|false) reports unsaved edits.
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/I18nContext";
import { getSettings, saveSettings } from "../../WebServer/services/settings";
import { moneyInput, parseMoney } from "../../utils/money";
import styles from "./SettingsForm.module.css";
import { SearchField, matches } from "../UI/ListTools";

const KEYS = {
  money: ["hallPrice", "vat"],
  eventTypes: ["eventTypes"],
  reminders: ["reminders"],
};
// The fields each part shows its own errors for; any other refusal is shown above the button.
const INLINE = {
  money: ["hallPrice", "vat.rate"],
  eventTypes: ["eventTypes"],
  reminders: ["reminders.daysBefore"],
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

export default function BusinessSettings({ section, onDirty = () => {} }) {
  const { t } = useI18n();
  const keys = KEYS[section];
  const [draft, setDraft] = useState(null);
  const [typeQuery, setTypeQuery] = useState(""); // event types: a free search
  const [baseline, setBaseline] = useState("");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState(null);
  const [status, setStatus] = useState(null);
  const [newType, setNewType] = useState("");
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
  const errorFor = (field) => (error?.field === field ? error.message : "");
  const inputProps = (field) => {
    const message = errorFor(field);
    return { id: fieldId(field), "aria-invalid": message ? true : undefined, "aria-describedby": message ? `${fieldId(field)}-error` : undefined };
  };
  const fieldError = (field) => errorFor(field) && <p id={`${fieldId(field)}-error`} className={styles.fieldError}>{errorFor(field)}</p>;

  const submit = async (event) => {
    event.preventDefault();
    if (section === "money" && parseMoney(draft.hallPrice) === null) {
      setError({ field: "hallPrice", message: t("settings.business.money.hallPriceInvalid") });
      return;
    }
    setStatus("saving");
    setError(null);
    try {
      show(await saveSettings(toPatch(section, draft)));
      setStatus("saved");
    } catch (err) {
      setError({ field: err.field, message: err.message });
      setStatus(null);
    }
  };

  const dayLabel = (d) => t(`settings.business.reminders.day.${d}`);
  const inline = Boolean(error?.field) && INLINE[section].some((p) => error.field === p || error.field.startsWith(`${p}.`));
  const days = draft.reminders?.daysBefore || [];

  return (
    <form onSubmit={submit} noValidate>
      {section === "money" && (
        <div className={styles.stack}>
          <div className={styles.field}>
            <label htmlFor={fieldId("hallPrice")}>{t("settings.business.money.hallPrice")}</label>
            <input {...inputProps("hallPrice")} name="hallPrice" inputMode="decimal" dir="ltr"
              value={draft.hallPrice} onChange={(e) => update({ hallPrice: e.target.value })} />
            <span className={styles.hint}>{t("settings.business.money.hallPriceHint")}</span>
            {fieldError("hallPrice")}
          </div>
          <div className={styles.field}>
            <label htmlFor={fieldId("vat.rate")}>{t("settings.business.money.rate")}</label>
            <input {...inputProps("vat.rate")} name="rate" type="number" min="0" max="100" step="0.01" dir="ltr"
              value={draft.vat.rate} onChange={(e) => update({ vat: { ...draft.vat, rate: e.target.value } })} />
            {fieldError("vat.rate")}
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
              <li key={type.id || `new-${i}`} className={styles.inlineRow}>
                <input name={`type-${i}`} aria-label={t("settings.business.types.name")} value={type.name} className={styles.grow}
                  onChange={(e) => update({ eventTypes: draft.eventTypes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                <button type="button" className={`${styles.small} ${styles.danger}`}
                  onClick={() => update({ eventTypes: draft.eventTypes.filter((_, j) => j !== i) })}>
                  <span aria-hidden="true">✕</span><span className="sr-only">{t("settings.business.remove", { name: type.name })}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className={styles.addRow}>
            <input name="newType" aria-label={t("settings.business.types.new")} placeholder={t("settings.business.types.new")}
              value={newType} onChange={(e) => setNewType(e.target.value)} />
            <button type="button" className={styles.secondary} disabled={!newType.trim()}
              onClick={() => { update({ eventTypes: [...draft.eventTypes, { name: newType.trim() }] }); setNewType(""); }}>
              {t("settings.business.add")}
            </button>
          </div>
          {fieldError("eventTypes")}
        </div>
      )}

      {section === "reminders" && (
        <fieldset className={styles.field} aria-describedby={errorFor("reminders.daysBefore") ? `${fieldId("reminders.daysBefore")}-error` : undefined}>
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
          {fieldError("reminders.daysBefore")}
        </fieldset>
      )}

      {error && !inline && (
        <p role="alert" className={styles.alert}>{error.message}</p>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={status === "saving" || !dirty}>
          {status === "saving" ? t("common.saving") : t("common.save")}
        </button>
        {status === "saved" && <span className={styles.notice} role="status">{t("common.saved")}</span>}
      </div>
    </form>
  );
}

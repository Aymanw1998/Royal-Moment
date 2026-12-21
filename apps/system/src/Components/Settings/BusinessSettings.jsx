// One tab of the business settings (section): business details, money (VAT
// and payment methods), event types, document texts or reminders. Each tab
// saves only its own part; the server checks every value and its refusal is
// shown next to the field it names. onDirty(true|false) reports unsaved edits.
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/I18nContext";
import { getSettings, saveSettings } from "../../WebServer/services/settings";
import styles from "./SettingsForm.module.css";
import { moneyInput, parseMoney } from "../../utils/money";

const KEYS = {
  business: ["business"],
  money: ["vat", "hallPrice", "paymentMethods"],
  eventTypes: ["eventTypes"],
  documentTexts: ["documentTexts"],
  reminders: ["reminders"],
};
// The fields each tab shows its own errors for; any other refusal is shown above the button.
const INLINE = {
  business: ["business"],
  money: ["vat.rate", "hallPrice", "paymentMethods"],
  eventTypes: ["eventTypes"],
  documentTexts: ["documentTexts"],
  reminders: ["reminders.daysBefore"],
};
const PAYMENT_METHODS = ["cash", "credit", "transfer", "check", "other"];
const BUSINESS_FIELDS = [
  { name: "name" }, { name: "address", wide: true }, { name: "phone", type: "tel", ltr: true },
  { name: "email", type: "email", ltr: true }, { name: "taxId", ltr: true, inputMode: "numeric" },
];
const TEXTS = ["dealTerms", "paymentTerms", "cancellationTerms", "fixedNotes"];
const fieldId = (field) => `settings-${field.replace(/\./g, "-")}`;
const pickKeys = (settings, keys) => Object.fromEntries(keys.map((k) => [k, settings[k]]));

// What a tab sends: its draft, with the VAT rate as a number and the hall's
// price in agorot (shown in shekels).
function toPatch(section, draft) {
  if (section !== "money") return draft;
  const rate = String(draft.vat.rate).trim();
  const hall = parseMoney(draft.hallPrice);
  return { ...draft, vat: { ...draft.vat, rate: rate === "" ? null : Number(rate) }, hallPrice: hall === null ? draft.hallPrice : hall };
}
const shownMoney = (part) => ({ ...part, hallPrice: moneyInput(part.hallPrice ?? 0) });

export default function BusinessSettings({ section, onDirty = () => {} }) {
  const { t } = useI18n();
  const keys = KEYS[section];
  const [draft, setDraft] = useState(null);
  const [baseline, setBaseline] = useState("");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState(null);
  const [status, setStatus] = useState(null);
  const [newType, setNewType] = useState("");
  const [newDay, setNewDay] = useState("");
  const dirtyRef = useRef(onDirty);
  dirtyRef.current = onDirty;

  useEffect(() => {
    let alive = true;
    getSettings()
      .then((settings) => {
        if (!alive) return;
        const picked = pickKeys(settings, KEYS[section]);
        const part = section === "money" ? shownMoney(picked) : picked;
        setDraft(part);
        setBaseline(JSON.stringify(part));
      })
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
      const saved = pickKeys(await saveSettings(toPatch(section, draft)), keys);
      const shown = section === "money" ? shownMoney({ ...saved, vat: { ...saved.vat } }) : saved;
      setDraft(shown);
      setBaseline(JSON.stringify(shown));
      setStatus("saved");
    } catch (err) {
      setError({ field: err.field, message: err.message });
      setStatus(null);
    }
  };

  const dayLabel = (d) => (d === 1 ? t("settings.business.reminders.oneDay") : t("settings.business.reminders.days", { count: d }));
  const inline = Boolean(error?.field) && INLINE[section].some((p) => error.field === p || error.field.startsWith(`${p}.`));

  return (
    <form onSubmit={submit} noValidate>
      {section === "business" && (
        <div className={styles.fields}>
          {BUSINESS_FIELDS.map((f) => (
            <div key={f.name} className={`${styles.field} ${f.wide ? styles.wide : ""}`}>
              <label htmlFor={fieldId(`business.${f.name}`)}>{t(`settings.business.details.${f.name}`)}</label>
              <input {...inputProps(`business.${f.name}`)} name={f.name} type={f.type || "text"} dir={f.ltr ? "ltr" : undefined}
                inputMode={f.inputMode} value={draft.business[f.name]}
                onChange={(e) => update({ business: { ...draft.business, [f.name]: e.target.value } })} />
              {fieldError(`business.${f.name}`)}
            </div>
          ))}
        </div>
      )}

      {section === "money" && (
        <div className={styles.fields}>
          <div className={styles.field}>
            <label htmlFor={fieldId("vat.rate")}>{t("settings.business.money.rate")}</label>
            <input {...inputProps("vat.rate")} name="rate" type="number" min="0" max="100" step="0.01" dir="ltr"
              value={draft.vat.rate} onChange={(e) => update({ vat: { ...draft.vat, rate: e.target.value } })} />
            {fieldError("vat.rate")}
          </div>
          <div className={styles.field}>
            <label htmlFor={fieldId("hallPrice")}>{t("settings.business.money.hallPrice")}</label>
            <input {...inputProps("hallPrice")} name="hallPrice" inputMode="decimal" dir="ltr"
              value={draft.hallPrice} onChange={(e) => update({ hallPrice: e.target.value })} />
            <span className={styles.hint}>{t("settings.business.money.hallPriceHint")}</span>
            {fieldError("hallPrice")}
          </div>
          <div className={styles.field}>
            <span className={styles.hint}>{t("settings.business.money.defaultPrices")}</span>
            <label className={styles.check}>
              <input name="included" type="checkbox" checked={draft.vat.included}
                onChange={(e) => update({ vat: { ...draft.vat, included: e.target.checked } })} />
              {t("settings.business.money.included")}
            </label>
          </div>
          <fieldset className={`${styles.field} ${styles.wide}`} aria-describedby={errorFor("paymentMethods") ? `${fieldId("paymentMethods")}-error` : undefined}>
            <legend className={styles.hint}>{t("settings.business.money.methods")}</legend>
            <div className={styles.rowActions}>
              {PAYMENT_METHODS.map((m) => (
                <label key={m} className={styles.check}>
                  <input name={`pay-${m}`} type="checkbox" checked={draft.paymentMethods.includes(m)}
                    onChange={(e) => update({ paymentMethods: PAYMENT_METHODS.filter((x) => (x === m ? e.target.checked : draft.paymentMethods.includes(x))) })} />
                  {t(`settings.business.money.method.${m}`)}
                </label>
              ))}
            </div>
            {fieldError("paymentMethods")}
          </fieldset>
        </div>
      )}

      {section === "eventTypes" && (
        <div className={styles.field}>
          <ul className={styles.list}>
            {draft.eventTypes.map((type, i) => (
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

      {section === "documentTexts" && (
        <div className={styles.fields}>
          {TEXTS.map((name) => (
            <div key={name} className={`${styles.field} ${styles.wide}`}>
              <label htmlFor={fieldId(`documentTexts.${name}`)}>{t(`settings.business.texts.${name}`)}</label>
              <textarea {...inputProps(`documentTexts.${name}`)} name={name} maxLength={4000} value={draft.documentTexts[name]}
                onChange={(e) => update({ documentTexts: { ...draft.documentTexts, [name]: e.target.value } })} />
              {fieldError(`documentTexts.${name}`)}
            </div>
          ))}
        </div>
      )}

      {section === "reminders" && (
        <div className={styles.field}>
          <span className={styles.hint}>{t("settings.business.reminders.intro")}</span>
          <div className={styles.rowActions}>
            {draft.reminders.daysBefore.map((d) => (
              <span key={d} className={styles.chip}>
                {dayLabel(d)}
                <button type="button" className={styles.chipButton}
                  onClick={() => update({ reminders: { daysBefore: draft.reminders.daysBefore.filter((x) => x !== d) } })}>
                  <span aria-hidden="true">✕</span><span className="sr-only">{t("settings.business.remove", { name: dayLabel(d) })}</span>
                </button>
              </span>
            ))}
          </div>
          <div className={styles.addRow}>
            <input name="newDay" type="number" min="1" max="60" dir="ltr" className={styles.dayInput}
              aria-label={t("settings.business.reminders.new")} value={newDay} onChange={(e) => setNewDay(e.target.value)} />
            <button type="button" className={styles.secondary} disabled={!newDay}
              onClick={() => {
                const day = Number(newDay);
                const days = [...new Set([...draft.reminders.daysBefore, day])].sort((a, b) => b - a);
                update({ reminders: { daysBefore: days } });
                setNewDay("");
              }}>
              {t("settings.business.add")}
            </button>
          </div>
          {fieldError("reminders.daysBefore")}
        </div>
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

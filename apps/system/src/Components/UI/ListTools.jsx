// The tools above a list, the same on every page: tabs (as in Tamheed: one
// group of buttons, the chosen one raised, a count on each) and a free search
// box that is always shown. The other filters go in FilterDialog («סינון»).
import { useRef } from "react";
import Icon from "./Icon";
import s from "./ListTools.module.css";

//   <ListTabs label="…" value={key} onChange={(key) => …} tabs={[{ key, label, count? }]} />
export function ListTabs({ label, tabs, value, onChange }) {
  const group = useRef(null);
  const move = (e) => {
    const at = tabs.findIndex((tab) => tab.key === value);
    // RTL: the left arrow goes to the next tab, the right one to the previous.
    const step = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
    const to = step ? (at + step + tabs.length) % tabs.length : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    onChange(tabs[to].key);
    group.current?.querySelectorAll('[role="tab"]')[to]?.focus();
  };
  return <div ref={group} role="tablist" aria-label={label} className={s.tabs} onKeyDown={move}>
    {tabs.map((tab) => {
      const chosen = tab.key === value;
      return <button key={tab.key} type="button" role="tab" aria-selected={chosen} tabIndex={chosen ? 0 : -1}
        className={`${s.tab} ${chosen ? s.chosen : ""}`} onClick={() => onChange(tab.key)}>
        <span>{tab.label}</span>{typeof tab.count === "number" && <span className={s.count}>{tab.count}</span>}
      </button>;
    })}
  </div>;
}

//   <SearchField label="חיפוש" placeholder="…" value={q} onChange={(text) => …} />
export function SearchField({ label, placeholder, value, onChange }) {
  return <label className={s.search}>
    <Icon name="search" size={18} />
    <input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
  </label>;
}

//   <SortField label="מיון" value={sort} onChange={(key) => …} options={{ key: "label" }} />
export function SortField({ label, value, options, onChange }) {
  return <label className={s.sort}><span>{label}</span>
    <select name="sort" value={value} onChange={(e) => onChange(e.target.value)}>
      {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select></label>;
}

// Search text compared loosely: case, spaces, dashes and Hebrew marks aside.
export const fold = (text) => String(text ?? "").toLowerCase().replace(/[\s\-–׳״'"]/g, "");
export const matches = (query, ...values) => !fold(query) || values.some((v) => fold(v).includes(fold(query)));

// The monthly calendar: Sunday on the right, Saturday on the left (RTL), the
// month's events in each day (time and name, coloured by status, then "+N"),
// today and the selected day marked. Clicking an event opens it; clicking a
// day selects it.
import { useI18n } from "../../i18n/I18nContext";
import home from "../../i18n/strings/home.he";
import { formatDateHe, monthGrid, monthTitle, shiftMonth } from "../../utils/dates";
import Icon from "../UI/Icon";
import styles from "./MonthCalendar.module.css";

const SHOWN_PER_DAY = 2;
const YEARS_AHEAD = 20;
const MONTHS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];

export default function MonthCalendar({ month, events = [], today, selected, onSelect, onMonthChange, onOpen, loading = false }) {
  const { t } = useI18n();
  const byDay = new Map();
  for (const event of events) {
    if (!byDay.has(event.date)) byDay.set(event.date, []);
    byDay.get(event.date).push(event);
  }
  const year = Number(month.slice(0, 4));
  const thisYear = Number(today.slice(0, 4));
  // From this year to 20 years ahead (and the shown year, when it is earlier).
  const years = [];
  for (let y = Math.min(year, thisYear); y <= Math.max(year, thisYear + YEARS_AHEAD); y += 1) years.push(y);
  const title = `${month.slice(5, 7)}/${month.slice(0, 4)}`;

  return (
    <section className={styles.calendar} aria-label={t("home.calendar.label")}>
      <header className={styles.top}>
        <h2 className="sr-only" aria-label={monthTitle(month)}>{title}</h2>
        <div className={styles.nav}>
          <button type="button" className={styles.arrow} aria-label={t("home.calendar.prev")} onClick={() => onMonthChange(shiftMonth(month, -1))}>
            <Icon name="chevron_right" size={22} strokeWidth={2.2} />
          </button>
          {/* The title itself is where the month and year are picked: MM/YYYY. */}
          <div className={styles.picker} dir="ltr">
            <select aria-label={t("home.calendar.month")} className={styles.year} value={month.slice(5, 7)}
              onChange={(e) => onMonthChange(`${month.slice(0, 4)}-${e.target.value}`)}>
              {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <span aria-hidden="true">/</span>
            <select aria-label={t("home.calendar.year")} className={styles.year} value={year}
              onChange={(e) => onMonthChange(`${e.target.value}${month.slice(4)}`)}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <button type="button" className={styles.arrow} aria-label={t("home.calendar.next")} onClick={() => onMonthChange(shiftMonth(month, 1))}>
            <Icon name="chevron_left" size={22} strokeWidth={2.2} />
          </button>
        </div>
        <div className={styles.tools}>
          <button type="button" className={styles.today} onClick={() => { onMonthChange(today.slice(0, 7)); onSelect(today); }}>
            {t("home.calendar.today")}
          </button>
        </div>
      </header>

      <div role="grid" className={`${styles.grid} ${loading ? styles.loading : ""}`} aria-label={monthTitle(month)} aria-busy={loading || undefined}>
        <div role="row" className={styles.row}>
          {home.calendar.weekdays.map((d) => <div key={d} role="columnheader" className={styles.head}>{d}</div>)}
        </div>
        {weeks(monthGrid(month)).map((week) => (
          <div role="row" key={week[0].date} className={styles.row}>
            {week.map(({ date, inMonth }) => {
              const dayEvents = byDay.get(date) || [];
              const hidden = dayEvents.length - SHOWN_PER_DAY;
              const classes = [styles.day, inMonth ? "" : styles.outside, date === today ? styles.isToday : "", date === selected ? styles.isSelected : ""].join(" ");
              return (
                <div key={date} role="gridcell" data-date={date} className={classes}
                  aria-current={date === today ? "date" : undefined} aria-selected={date === selected}>
                  <button type="button" className={styles.number} onClick={() => onSelect(date)}
                    aria-label={t("home.calendar.dayLabel", { date: formatDateHe(date), count: dayEvents.length })}>
                    {Number(date.slice(8))}
                  </button>
                  {dayEvents.slice(0, SHOWN_PER_DAY).map((event) => (
                    <button type="button" key={event.id} data-event={event.id} className={`${styles.event} ${styles[event.status] || ""}`}
                      title={`${event.startTime}–${event.endTime} ${event.customerName} · ${t(`home.status.${event.status}`)}`}
                      onClick={() => onOpen(event)}>
                      <span className={styles.eventTime}>{event.startTime}</span> <span className={styles.eventName}>{event.customerName}</span>
                    </button>
                  ))}
                  {hidden > 0 && (
                    <button type="button" className={styles.more} onClick={() => onSelect(date)}
                      aria-label={t("home.calendar.moreLabel", { count: hidden })}>
                      <span aria-hidden="true" dir="ltr">{t("home.calendar.more", { count: hidden })}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

function weeks(days) {
  const out = [];
  for (let i = 0; i < days.length; i += 7) out.push(days.slice(i, i + 7));
  return out;
}

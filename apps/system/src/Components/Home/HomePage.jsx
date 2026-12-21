// The home page: a greeting with today's date and "new booking", four summary
// cards, the monthly calendar, the selected day's events and the upcoming
// events. Re-read when a booking or payment changes anywhere (live updates).
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext";
import { getDashboard } from "../../WebServer/services/dashboard";
import useLiveRefresh from "../../locks/useLiveRefresh";
import { getStoredUserName } from "../../utils/session";
import { formatDateHe, formatShortDate, todayIL } from "../../utils/dates";
import { formatMoney } from "../../utils/money";
import Icon from "../UI/Icon";
import MonthCalendar from "./MonthCalendar";
import styles from "./HomePage.module.css";

const CARDS = [
  { key: "eventsThisMonth", icon: "calendar" },
  { key: "upcomingEvents", icon: "bell" },
  { key: "incomeThisMonth", icon: "report", money: true },
  { key: "openBalances", icon: "inbox", money: true },
];

function EventRow({ event, showDate = false }) {
  const { t } = useI18n();
  return (
    <Link to={`/bookings/${event.id}`} className={styles.eventRow}>
      <span className={styles.when}>
        {showDate && <span className={styles.date}>{formatShortDate(event.date)}</span>}
        <span className={styles.time}>{event.startTime}–{event.endTime}</span>
      </span>
      <span className={styles.what}>
        <span className={styles.name}>{event.customerName}</span>
        <span className={styles.meta}>
          {[event.eventType, event.guests ? t("home.day.guests", { count: event.guests }) : ""].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className={`${styles.status} ${styles[event.status] || ""}`}>{t(`home.status.${event.status}`)}</span>
    </Link>
  );
}

export default function HomePage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [month, setMonth] = useState(null);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const monthRef = useRef(null);
  monthRef.current = month;
  // Only the latest request may change the page: a slower, older answer
  // (a live refresh, a quick second click) is dropped.
  const requestRef = useRef(0);
  const shownRef = useRef(null);
  const name = getStoredUserName();

  const load = useCallback(async (wanted = monthRef.current, day = null) => {
    const request = ++requestRef.current;
    setLoading(true);
    try {
      const next = await getDashboard(wanted || undefined);
      if (request !== requestRef.current) return;
      const changedMonth = shownRef.current !== next.month;
      shownRef.current = next.month;
      setData(next);
      setError("");
      setMonth(next.month);
      // A new month selects a day in it: the one asked for, today, or the 1st.
      setSelected((current) => {
        if (day) return day;
        if (current && !changedMonth) return current;
        return next.today.startsWith(next.month) ? next.today : `${next.month}-01`;
      });
    } catch (err) {
      if (request !== requestRef.current) return;
      setError(err.message || t("home.error"));
      setMonth(shownRef.current); // keep showing the month whose events are on screen
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [t]);

  useEffect(() => { load(); }, [load]);
  useLiveRefresh(["booking", "payment"], () => load());

  const today = data?.today || todayIL();
  const dayEvents = data ? data.calendar.filter((e) => e.date === selected) : [];

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div>
          <h1 className={styles.hello}>{name ? t("home.greeting", { name }) : t("home.greetingNoName")}</h1>
          <p className={styles.today}>{formatDateHe(today)}</p>
        </div>
        <button type="button" className={styles.newBooking} onClick={() => navigate("/bookings/new")}>
          <Icon name="plus" size={18} />
          <span>{t("home.newBooking")}</span>
        </button>
      </section>

      {error && (
        <div role="alert" className={styles.error}>
          <span>{error}</span>
          <button type="button" className={styles.retry} onClick={() => { setError(""); load(); }}>{t("home.retry")}</button>
        </div>
      )}

      {!data && !error && <div className={styles.loading} aria-busy="true">{t("common.loading")}</div>}

      {data && (
        <>
          <section className={styles.cards}>
            {CARDS.map((card) => (
              <div key={card.key} data-card={card.key} className={styles.card}>
                <span className={styles.cardIcon} aria-hidden="true"><Icon name={card.icon} size={22} /></span>
                <span className={styles.cardLabel}>{t(`home.cards.${card.key}`)}</span>
                <span className={card.money ? `${styles.cardValue} price` : styles.cardValue}>
                  {card.money ? formatMoney(data.cards[card.key]) : data.cards[card.key]}
                </span>
              </div>
            ))}
          </section>

          <div className={styles.main}>
            <MonthCalendar
              month={month}
              events={data.calendar}
              today={today}
              selected={selected}
              loading={loading}
              onSelect={(day) => (day.slice(0, 7) === month ? setSelected(day) : load(day.slice(0, 7), day))}
              onMonthChange={(next) => { setMonth(next); load(next); }}
              onOpen={(event) => navigate(`/bookings/${event.id}`)}
            />

            <aside className={styles.side}>
              <section data-panel="day" className={styles.panel}>
                <h2 className={styles.panelTitle}>{t("home.day.title", { date: formatShortDate(selected || today) })}</h2>
                {dayEvents.length > 0
                  ? <div className={styles.list}>{dayEvents.map((e) => <EventRow key={e.id} event={e} />)}</div>
                  : (
                    <div className={styles.empty}>
                      <p>{t("home.day.empty")}</p>
                      <button type="button" className={styles.createOn} onClick={() => navigate(`/bookings/new?date=${selected || today}`)}>
                        {t("home.day.create")}
                      </button>
                    </div>
                  )}
              </section>

              <section data-panel="upcoming" className={styles.panel}>
                <h2 className={styles.panelTitle}>{t("home.upcoming.title")}</h2>
                {data.upcoming.length > 0
                  ? <div className={styles.list}>{data.upcoming.map((e) => <EventRow key={e.id} event={e} showDate />)}</div>
                  : <p className={styles.emptyText}>{t("home.upcoming.empty")}</p>}
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

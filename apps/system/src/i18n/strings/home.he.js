// The home page and its calendar.
const home = {
  day: {
    title: "אירועים ב-{date}",
    empty: "אין אירועים ביום זה",
    create: "יצירת אירוע בתאריך זה",
    back: "חזרה לאירועים הקרובים",
    guests: "{count} אורחים",
  },
  upcoming: { title: "אירועים קרובים", empty: "אין אירועים קרובים", all: "לכל האירועים" },
  error: "לא הצלחנו לטעון את דף הבית",
  retry: "נסו שוב",
  status: { draft: "טיוטה", pending: "ממתינה לאישור", approved: "מאושרת", completed: "הושלמה", cancelled: "בוטלה" },
  calendar: {
    label: "לוח שנה",
    prev: "החודש הקודם",
    next: "החודש הבא",
    today: "היום",
    month: "חודש",
    year: "שנה",
    more: "+{count}",
    moreLabel: "עוד {count} אירועים",
    dayLabel: "{date}, {count} אירועים",
    weekdays: ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"],
    months: ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"],
  },
};

export default home;

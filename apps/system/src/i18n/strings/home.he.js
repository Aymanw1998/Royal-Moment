// The home page and its calendar.
const home = {
  greeting: "שלום, {name}",
  greetingNoName: "שלום",
  newBooking: "יצירת הזמנה חדשה",
  cards: {
    eventsThisMonth: "אירועים החודש",
    upcomingEvents: "אירועים עתידיים",
    incomeThisMonth: "הכנסות החודש",
    openBalances: "יתרות לתשלום",
  },
  day: {
    title: "אירועים ב-{date}",
    empty: "אין אירועים ביום זה",
    create: "יצירת הזמנה בתאריך זה",
    guests: "{count} אורחים",
  },
  upcoming: { title: "אירועים קרובים", empty: "אין אירועים קרובים", all: "לכל ההזמנות" },
  error: "לא הצלחנו לטעון את דף הבית",
  retry: "נסו שוב",
  status: { draft: "טיוטה", pending: "ממתינה לאישור", approved: "מאושרת", completed: "הושלמה", cancelled: "בוטלה" },
  calendar: {
    label: "לוח שנה",
    prev: "החודש הקודם",
    next: "החודש הבא",
    today: "היום",
    year: "שנה",
    more: "+{count}",
    moreLabel: "עוד {count} אירועים",
    dayLabel: "{date}, {count} אירועים",
    weekdays: ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"],
    months: ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"],
  },
};

export default home;

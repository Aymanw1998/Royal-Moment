# ROYAL MOMENT שלב 1 – יסודות: תוכנית מימוש

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** משתמשים עם טלפון, התחברות בטלפון או ת.ז, ניהול משתמשים, הגדרות עסק, העדפות עיצוב שנשמרות בשרת, Design System חדש לפי תמונת העיצוב, לוגו, גופנים ו-Layout חדש.

**Architecture:** השרת מקבל שלושה מודולים חדשים בתבנית הקיימת (`Entities/<X>/X.model.js` + `X.route.js` עם `createXRouter({...})` לבדיקות): `User` (מורחב), `Users` (ניהול), `Settings` (מסמך אחד), ו-`me/preferences`. כל הוולידציה בשרת, בעברית. ב-client: `tokens.css` חדש, מודול `appearance` שמחיל ערכה, צבעים חופשיים, מצב כהה וגודל טקסט מהעדפות השרת (cache ב-localStorage נגד הבהוב), Layout חדש, ומסך הגדרות עם לשוניות.

**Tech Stack:** Node/Express, MongoDB דרך `Entities/api.js`, `node --test`; React 18 CRA, Jest. גופנים: `@fontsource/frank-ruhl-libre` (כותרות, סריפים) ו-`@fontsource/heebo` (גוף), גרסה 5.3.1, ארוזים ב-build.

**Spec:** `docs/superpowers/specs/2026-12-21-royal-moment-design.md` (סעיף 7, שלב 1; סעיפים 3, 5, 8).

## Global Constraints

- עברית בלבד בממשק, `lang="he" dir="rtl"`. אין תווים בערבית בקוד (הכיתוב חי רק בתוך `logo.png`).
- סודות רק ב-`server/config/.env`. שום דבר מהם לא מגיע ל-Frontend.
- לא מחליפים ספריות ולא משדרגים גרסאות. מותר להוסיף את שתי חבילות הגופנים (הספק מחייב גופנים ארוזים).
- כל נתיב חוץ מ-auth דורש `requireAuth` + משתמש פעיל (`protect`). כולם מנהלים.
- הודעות שגיאה בעברית, במבנה `{ ok:false, code, message }`.
- טלפון: ספרות בלבד, פורמט ישראלי `05XXXXXXXX` (10 ספרות). `+972 5X…` ו-`972…` מנורמלים ל-`05…`.
- ת.ז: אופציונלית, ייחודית אם קיימת, עוברת ספרת ביקורת (`validTz`).
- אסור לשנות את הלוגו. favicon נחתך ממנו (הכתר ו-RM).
- `bash tools/check-clean.sh` נשאר CLEAN אחרי כל משימה.

## Review Focus

1. **התחברות עם קלט מבולגן**: "050-123-4567", "+972501234567", ת.ז עם מקף או בלי אפסים מובילים, רווחים. מצופה: מזוהה נכון, או "פרטי ההתחברות שגויים". → בדיקות במשימה 1.
2. **המנהל הפעיל האחרון**: השבתה של עצמך, או של המנהל הפעיל האחרון (גם דרך עריכה עם `active:false`). מצופה: 409 עם הודעה בעברית. → בדיקות במשימה 2.
3. **טלפון כפול**: יצירה או עריכה לטלפון של משתמש אחר, כולל בצורה אחרת ("050-..." מול "050..."). מצופה: 409 "מספר הטלפון כבר רשום". → בדיקות במשימה 2.
4. **העדפות שבורות מהשרת או מה-cache** (ערכה לא קיימת, צבע "red", JSON פגום ב-localStorage): מצופה: ברירת המחדל "קרם וזהב", בלי קריסה. → בדיקות במשימות 3 ו-5.
5. **צבע חופשי שלא קריא**: צבע ראשי בהיר מאוד עם טקסט לבן. מצופה: אזהרת ניגודיות במסך, והשמירה עדיין מותרת. → בדיקה במשימה 5.

---

### Task 1: משתמשים עם טלפון, התחברות בטלפון או ת.ז, עדכון חי לפי מזהה משתמש

**Files:**
- Create: `server/utils/phone.js`, `server/test/phone.test.js`
- Modify: `server/Entities/User/User.model.js`, `server/Entities/User/Auth.controller.js`, `server/scripts/createAdminUser.js`, `server/middleware/loadActor.js`, `server/utils/actor.js`
- Modify (live לפי userId): `server/services/liveBus.js`, `server/Entities/Live/LiveEvent.model.js`, `server/Entities/Live/Live.route.js`, `server/services/liveHub.js` (אם הוא מחזיק tz)
- Test: `server/test/auth.test.js`, `server/test/create-admin.test.js`, בדיקות ה-live הקיימות

**Interfaces:**
- Produces: `normalizePhone(value) -> "05XXXXXXXX" | ""`; `classifyIdentifier(value) -> { phone } | { tz } | null`.
- Produces: `publicUser(user) -> { id, phone, tz, firstName, lastName, email, notify:{push,email}, preferences }`.
- Produces: `POST /api/auth/login { identifier, password }`.
- Produces: `USER_INDEXES`: `phone` unique; `tz` unique partial (`tz` is a non-empty string); `email` unique partial (non-empty).

- [ ] **Step 1:** בדיקות `phone.test.js`: `normalizePhone("050-123-4567") === "0501234567"`, `"+972 50 123 4567"`, `"972501234567"` → `"0501234567"`; `"0401234567"`, `"05012345"`, `""`, `null`, `{}` → `""`. `classifyIdentifier("0501234567")` → `{phone}`; `classifyIdentifier("12345678-2")` (ת.ז תקינה) → `{tz:"123456782"}`; ת.ז שנכשלת בספרת ביקורת → `null`.
- [ ] **Step 2:** בדיקות `auth.test.js`: login בטלפון בכל הצורות של Review Focus 1, login בת.ז, ת.ז לא קיימת / טלפון לא קיים / סיסמה שגויה → אותה הודעה 401; `identifier` חסר → 401; משתמש בלי ת.ז לא נתפס ב-login עם ת.ז ריקה. `me` מחזיר `phone`, `notify`, `preferences`.
- [ ] **Step 3:** להריץ, לראות כישלון. לממש. `login` קורא `req.body.identifier`. הספרות של טלפון נבדקות קודם (`05` + 10 ספרות), אחר כך ת.ז.
- [ ] **Step 4:** `createAdminUser`: שואל שם פרטי, שם משפחה, טלפון (חובה), ת.ז (לא חובה), אימייל (לא חובה), סיסמה פעמיים. בדיקות: טלפון לא תקין → הודעה; טלפון קיים → `EXISTS`; ת.ז ריקה נשמרת בלי שדה `tz`.
- [ ] **Step 5:** עדכון חי לפי userId: `LiveEvent.recipientId` במקום `recipientTz`, `publish(userId, …)`, `Live.route` מנוי לפי `req.actor.id`. `actor.js`/`locks`: `lockOwner` מחזיר `{ name, id }` ולא `{ name, tz }`; `LockedScreen` מציג שם בלבד. בדיקות ה-live וה-locks מתעדכנות ועוברות.
- [ ] **Step 6:** `npm test --prefix server` ירוק, check-clean CLEAN. Commit: `feat(server): users by phone, sign-in by phone or ID number, live events by user id`.

### Task 2: ניהול משתמשים (שרת)

**Files:**
- Create: `server/Entities/Users/Users.route.js`, `server/Entities/Users/Users.controller.js`, `server/test/users.test.js`
- Modify: `server/server.js` (mount `/api/users`), `server/test/server-boot.test.js`

**Interfaces:**
- Produces: `GET /api/users` → `{ ok, users: publicUser[] , ...active }` (ממוין לפי שם); `GET /api/users/:id`; `POST /api/users { firstName, lastName, phone, tz?, email?, password, active? }`; `PUT /api/users/:id { firstName?, lastName?, phone?, tz?, email?, active? }`; `PUT /api/users/:id/password { password }`.
- Shared validation: `validateUserInput(body, { partial }) -> { value } | { error:{code,message,field} }` (בתוך Users.controller).

- [ ] **Step 1:** בדיקות `users.test.js` (עם `memoryUsers`): יצירה תקינה (סיסמה ב-bcrypt, לא מוחזרת); שדות חובה חסרים → 400 עם `field`; טלפון לא תקין → 400; טלפון כפול גם בצורה אחרת → 409 `PHONE_TAKEN` "מספר הטלפון כבר רשום"; ת.ז כפולה → 409 `TZ_TAKEN`; אימייל כפול → 409 `EMAIL_TAKEN`; ת.ז לא תקינה → 400; שינוי טלפון עובד ומשנה את ההתחברות; השבתת עצמך → 409 `SELF_DEACTIVATE` "אי אפשר להשבית את המשתמש שלך"; השבתת המנהל הפעיל האחרון → 409 `LAST_ACTIVE` (גם דרך PUT עם `active:false`); השבתה מעלה `credentialVersion` ומוחקת `refreshHashes` (ההתחברויות שלו נגמרות); שינוי סיסמה ע"י מנהל → bcrypt חדש, `credentialVersion`+1, נעילה מתאפסת; סיסמה קצרה → 400; id לא תקין → 404. בלי התחברות → 401.
- [ ] **Step 2:** להריץ, לראות כישלון. לממש. כל שינוי שולח `notifyChange("user", id)`. טקסט חופשי (שמות) עובר `trim` ואורך מקסימלי 60.
- [ ] **Step 3:** ירוק, CLEAN. Commit: `feat(server): user management`.

### Task 3: העדפות משתמש והגדרות עסק (שרת)

**Files:**
- Create: `server/Entities/Settings/Settings.model.js`, `server/Entities/Settings/Settings.route.js`, `server/Entities/Me/Me.route.js`, `server/utils/preferences.js`, `server/test/preferences.test.js`, `server/test/settings.test.js`
- Modify: `server/server.js` (mount `/api/settings`, `/api/me`)

**Interfaces:**
- Produces: `normalizePreferences(input) -> { preset, primary, accent, mode, textSize }`. `preset ∈ ["cream-gold","emerald-gold","black-gold","custom"]` (ברירת מחדל `cream-gold`); `primary`/`accent`: `#rrggbb` או `""` (בשימוש רק ב-`custom`); `mode ∈ ["light","dark","auto"]` (ברירת מחדל `light`); `textSize ∈ ["normal","large","xlarge"]`. ערך לא חוקי מוחלף בברירת המחדל שלו.
- Produces: `GET/PUT /api/me/preferences`, `PUT /api/me/notify { push, email }` (email=true בלי כתובת → 400 `EMAIL_REQUIRED`).
- Produces: `DEFAULT_SETTINGS` ו-`GET/PUT /api/settings`: `business { name, address, phone, email, taxId }`, `vat { rate (0..100, ברירת מחדל 18), included (ברירת מחדל true) }`, `paymentMethods` (תת-קבוצה לא ריקה של `cash, credit, transfer, check, other`), `eventTypes [{ id, name }]` (ברירת מחדל 8 הסוגים מהספק; שם ייחודי, לא ריק; `id` יציב שהשרת נותן לסוג חדש), `documentTexts { dealTerms, paymentTerms, cancellationTerms, fixedNotes }` (עד 4000 תווים, עוברים `sanitize-html` בלי תגיות), `reminders { daysBefore: int[] }` (ברירת מחדל `[7,1]`, כל ערך 1..60, ייחודיים, ממוינים יורד).

- [ ] **Step 1:** בדיקות: `normalizePreferences` לכל ערך לא חוקי (Review Focus 4); PUT preferences שומר ומחזיר את הערך המנורמל; `me` אחרי זה מחזיר אותו. settings: GET על מסד ריק מחזיר `DEFAULT_SETTINGS`; PUT חלקי ממזג; vat 120 → 400; paymentMethods ריק → 400; שני סוגי אירוע באותו שם → 400; HTML בטקסט נמחק; reminders `[1,7,7,0]` → 400 על 0, ואחרת מנורמל `[7,1]`. בלי התחברות → 401.
- [ ] **Step 2:** להריץ, כישלון, לממש, ירוק. `notifyChange("settings", "business")` בשמירה.
- [ ] **Step 3:** CLEAN. Commit: `feat(server): business settings and per-user preferences`.

### Task 4: נכסים: לוגו, favicon וגופנים

**Files:**
- Create: `apps/system/src/images/logo.png` (העתק של המקור), `server/assets/logo.png` (העתק, למסמכים), `apps/system/public/favicon.png`, `apps/system/public/icons/icon-192.png`, `icon-512.png` (חיתוך של הכתר ו-RM, רקע שקוף), `tools/make-icons.js` (הסקריפט שחתך, עם puppeteer-core ו-Chrome המקומי; לא חלק מה-build).
- Modify: `apps/system/public/index.html`, `apps/system/public/manifest.json`, `apps/system/package.json` (שתי חבילות הגופנים), `apps/system/src/index.js` (import של משקלי הגופנים, subset hebrew+latin).

- [ ] **Step 1:** `tools/make-icons.js` מייצר את האייקונים מ-`logo.png` (חיתוך מלבן הכתר ו-RM, ריבוע שקוף). בדיקה: הקבצים קיימים, PNG, 192/512 פיקסלים (נבדק בסקריפט עצמו).
- [ ] **Step 2:** חבילות הגופנים מותקנות; `--font-heading: "Frank Ruhl Libre", serif`, `--font-body: "Heebo", system-ui, sans-serif`. ה-build עובר ומכיל קבצי woff2.
- [ ] **Step 3:** Commit: `feat(system): logo, icons and bundled Hebrew fonts`.

### Task 5: Design System והעדפות עיצוב (client)

**Files:**
- Replace: `apps/system/src/generated/tokens.css` → `apps/system/src/styles/tokens.css` (ופה ה-import ב-`index.js`).
- Create: `apps/system/src/appearance/presets.js`, `apps/system/src/appearance/color.js`, `apps/system/src/appearance/appearance.js`, ובדיקות `*.test.js` לכל אחד.
- Delete: `utils/theme.js`, `utils/textSize.js`, `Components/UI/ThemeSwitch.*` (מוחלפים).

**Interfaces:**
- `PRESETS`: `cream-gold` (רקע קרם `#f8f1e4`, משטח שנהב `#fffaf1`, זהב שמפניה `#c9a45c`, חום-שוקולד `#5a3a22`, טקסט חום כהה `#3b2a1e`), `emerald-gold`, `black-gold`. כל ערכה מגדירה `primary`, `accent`, `bg`, `surface`, `text`, ולמצב כהה `dark: {...}`.
- `color.js`: `hexToRgb`, `mix(a, b, t)`, `shades(hex) -> {50,100,200,300,400,500,600,700,800,900}`, `contrastRatio(a, b)`, `readableOn(hex) -> "#fff" | "#1b130c"`, `isHex(v)`.
- `appearance.js`: `normalizePreferences` (אותם כללים כמו בשרת), `applyAppearance(prefs)` (משתני CSS על `<html>`, `data-theme`, גודל טקסט), `cacheAppearance`/`readCachedAppearance` (localStorage `rm.appearance`, JSON פגום → ברירת מחדל), `contrastWarning(prefs) -> string | ""` ("הטקסט על הצבע הראשי לא קריא מספיק" כשניגודיות < 4.5).
- [ ] **Step 1:** בדיקות: `shades` מחזיר 10 גוונים, 500 = הצבע עצמו; `contrastRatio("#fff","#000") === 21`; `readableOn` לבן על חום, כהה על שנהב; `normalizePreferences` לכל ערך שבור; `readCachedAppearance` עם JSON פגום → ברירת מחדל; `applyAppearance` שם `--color-primary-500`, `data-theme="dark"` במצב כהה, ו-`font-size` לפי גודל טקסט; `contrastWarning` לצבע ראשי `#f5e9c9`. 
- [ ] **Step 2:** לממש. `index.js` מחיל מה-cache לפני הרינדור. אחרי התחברות/`me` ההעדפות מהשרת מוחלות ונשמרות ב-cache. כל הרכיבים הקיימים עוברים לשמות המשתנים החדשים (אין צבע קשיח בקוד חוץ מבערכות).
- [ ] **Step 3:** `npm test` ו-`npm run build` ירוקים. Commit: `feat(system): design system, colour presets, custom colours, dark mode and text size from the server`.

### Task 6: Layout וכניסה

**Files:**
- Modify: `Components/Layout/*`, `Components/Header/*`, `Components/Auth/LoginPage/*`, `Components/Auth/ForgotPassword/*`, `Components/Home/HomePage.jsx`, `WebServer/services/auth/fuctionsAuth.jsx`, `i18n/strings/*.he.js`
- Test: `LoginPage.test.js`, `fuctionsAuth.test.js`, `Layout.test.js` (חדש)

- [ ] **Step 1:** בדיקות: שדה אחד "טלפון או ת.ז" שנשלח כ-`identifier`; הלוגו במסך הכניסה; Layout: תפריט צד עם הלוגו, קישור פעיל מסומן `aria-current="page"`, שם המשתמש והתנתקות בתחתית, כפתור פתיחה/סגירה במסך צר; כותרת עם ברכה ותאריך DD/MM/YYYY ויום בשבוע בעברית.
- [ ] **Step 2:** לממש בעיצוב של התמונה: תפריט צד בהיר עם מסגרת זהב, פריט פעיל בגרדיאנט זהב, כרטיסים עם פינות מעוגלות וצל רך, כפתור ראשי חום-שוקולד. פעמון ההתראות נוסף בשלב 7 (אין כפתורי דמה).
- [ ] **Step 3:** ירוק, build. Commit: `feat(system): new layout and sign-in by phone or ID number`.

### Task 7: מסך ההגדרות

**Files:**
- Modify/Create: `Components/Settings/SettingsPage.jsx` (לשוניות: "עיצוב", "החשבון שלי", "משתמשים", "פרטי העסק", "כספים ותשלומים", "סוגי אירועים", "טקסטים למסמך", "תזכורות"), רכיבים בתיקייה `Components/Settings/`, `WebServer/services/settings.js`, `WebServer/services/users.js`, `i18n/strings/settings.he.js`
- Test: `SettingsPage.test.js`, `AppearanceSettings.test.js`, `UsersSettings.test.js`, `BusinessSettings.test.js`

- [ ] **Step 1:** בדיקות: עיצוב — בחירת ערכה מחילה מיד ושומרת בשרת; צבע חופשי עם אזהרת ניגודיות (Review Focus 5); מצב כהה; גודל טקסט. משתמשים — רשימה, יצירה (שגיאת שרת מוצגת ליד השדה), עריכה כולל טלפון, השבתה עם אישור, שינוי סיסמה; כפתור ההשבתה לא מוצג על המשתמש שלך. עסק — טעינה, שמירה, שגיאת ולידציה בעברית; הוספה/הסרה של סוג אירוע; ימי תזכורת.
- [ ] **Step 2:** לממש. כל טופס: כפתור שמירה מושבת בזמן שמירה, אזהרת יציאה עם שינויים (`useUnsavedChanges`), הודעת "נשמר".
- [ ] **Step 3:** ירוק, build, CLEAN. Commit: `feat(system): settings — appearance, my account, users, business`.

### Task 8: בדיקת הסיום של השלב

- [ ] **Step 1:** `npm test --prefix server && (cd apps/system && npm test && npm run build) && bash tools/check-clean.sh` → הכול עובר, CLEAN.
- [ ] **Step 2:** מקצה לקצה מול מסד מקומי: משתמש בדיקה דרך הפונקציה של `admin:create`; כניסה בטלפון ובת.ז; כל לשונית בהגדרות שומרת ונטענת מחדש אחרי רענון; ערכה ומצב כהה נשמרים אחרי התנתקות והתחברות; יצירת משתמש שני, השבתה שלו, וניסיון השבתה עצמית נחסם; console נקי. צילומי מסך של הכניסה, דף הבית וההגדרות. מחיקת משתמשי הבדיקה בסוף.
- [ ] **Step 3:** Commit: `chore: stage 1 foundations complete`.

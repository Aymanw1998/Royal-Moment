# ROYAL MOMENT – שלב 0 (ניקוי): תוכנית מימוש

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** להפוך את הקוד של תמהיד לאפליקציה ריקה ונקייה של ROYAL MOMENT: התחברות, Layout ריק והגדרות משתמש, בעברית, בלי שום שארית של תמהיד.

**Architecture:** מוחקים לפי **רשימת שמירה**: כל קובץ שלא מופיע ברשימה של המשימה נמחק, וכך לא צריך למנות 980 קבצים אחד-אחד. את מה שנשאר ותלוי בקוד שנמחק (הרשאות, rooms, IT) מחברים מחדש דרך שני מודולים קטנים חדשים (`utils/actor.js`, `middleware/loadActor.js`). מודול המשתמשים נכתב מחדש, קטן, כי `User.controller.js` (3,256 שורות) שזור ב-rooms, הרשאות, IT ואחסון. סקריפט `tools/check-clean.sh` הוא "הבדיקה הנכשלת" של השלב: הוא מריץ את שתי בדיקות הסיום של המסמך, ובסוף השלב הוא מחזיר אפס שורות.

**Tech Stack:** Node.js + Express, MongoDB דרך `Entities/api.js`, ‏`node --test`. ‏React 18 על CRA, Jest/RTL.

**Spec:** [`docs/superpowers/specs/2026-12-21-royal-moment-design.md`](../specs/2026-12-21-royal-moment-design.md), סעיף 7 "שלב 0" (וסעיפים 3, 5 ו-8 לאילוצים).

## Global Constraints

- JavaScript בלבד. בלי TypeScript, Vite או Next.js. נשארים על CRA ו-Express.
- לא מחליפים ספריות ולא משדרגים גרסאות. מותר רק **להסיר** תלות שאין לה יותר שימוש.
- `recharts` ו-`exceljs` (client), ‏`puppeteer-core`, `node-cron`, `web-push`, `nodemailer`, `express-mongo-sanitize`, `sanitize-html` (server) **נשארים** גם אם כרגע אין להם שימוש, כי המסמך מסתמך עליהם בשלבים 5–7.
- השרת על פורט 5001. ‏`DB_NAME` ברירת מחדל `royal_moment`.
- אזור זמן Asia/Jerusalem, תאריך DD/MM/YYYY, שעה בפורמט 24 שעות.
- סודות רק ב-`server/config/.env`. שום סוד לא מגיע ל-Frontend.
- כל טקסט למשתמש בעברית. הערות בקוד באנגלית. בלי תווים ערביים בשום קובץ (רק בתוך תמונת הלוגו).
- `lang="he" dir="rtl"`.
- הרשאות: אין. כל נתיב מוגן ב-`requireAuth` + `loadActor` (משתמש קיים ופעיל). כולם מנהלים.
- כל משימה מסתיימת כשכל הבדיקות שלה עוברות. בסוף השלב: השרת עולה, `npm test` בשרת וב-client עובר, `npm run build` של system עובר, ו-`tools/check-clean.sh` מחזיר 0 שורות.

## Review Focus

1. **שרת שעולה מול מסד ריק**: אין משתמשים, אין collections. מצופה: השרת עולה, `/api/health` עונה, והתחברות מחזירה "פרטי ההתחברות שגויים" (לא 500). → בדיקה במשימה 4 (`login: empty users collection → 401`).
2. **טוקן ישן של משתמש שהושבת או נמחק**: מצופה 401 `USER_NOT_FOUND` בכל נתיב מוגן, והמסך חוזר להתחברות. → בדיקה במשימה 3 (`loadActor rejects inactive user`).
3. **ערוץ עדכון חי (SSE) אחרי שנמחקו כל סוגי הרשומות**: מצופה שהחיבור נפתח ושאירוע `notifyChange` מגיע לכל משתמש פעיל, בלי לקרוס על סוג רשומה לא מוכר. → בדיקה במשימה 3 (`liveAudience: every active user receives`).
4. **סל מחזור ריק מסוגים**: `GET /api/trash` מחזיר רשימה ריקה, וה-job היומי לא קורס כשאין סוגים רשומים. → בדיקה במשימה 3 (`recycleBin with no kinds`).
5. **client עם `localStorage` ישן של תמהיד** (accessToken, theme, tour state): מצופה שהאפליקציה לא קורסת, ומי שאין לו session תקף מגיע למסך ההתחברות. → בדיקה במשימה 7 (`RequireAuth with stale token redirects to /login`).

---

### Task 1: סקריפט הניקיון ותיקוני תצורה

**Files:**
- Create: `tools/check-clean.sh`
- Modify: `.claude/launch.json`, `apps/system/package.json` (`name`, `proxy`), `server/package.json` (`name`)
- Rewrite (לא ב-git): `server/config/.env`, `apps/system/.env`
- Delete: `apps/system/dev-server.err.log`, `apps/system/dev-server.out.log`, `apps/system/rs-start.err.log`, `apps/system/rs-start.out.log`

**Interfaces:**
- Produces: `bash tools/check-clean.sh` → מדפיס כל שורה שנתפסה, ובסוף `CLEAN` ויציאה 0, או `NOT CLEAN: <n> lines` ויציאה 1.

- [ ] **Step 1: כתוב את `tools/check-clean.sh`**

הסקריפט רץ מתיקיית הפרויקט ומריץ את שתי הבדיקות מהמסמך, מילה במילה:
```bash
git grep -nIiE "tamheed|تمهيد|student|lesson|attendance|vehicle|sport|nasheed|guide|passkey|webauthn|anthropic|drive|isIT|\bit[A-Z_]|requireIt|/api/it\b" -- server apps/system
git grep -nIP "[\x{0600}-\x{06FF}]" -- server apps/system
```
עם `':!**/package-lock.json'` (‏`node_modules` ו-`build` לא ב-git, ו-`docs` לא בנתיב). חריגים מפורשים לפי המסמך ("מוסיפים חריג, לא מוחקים מילה"): מסננים החוצה שורות שהמילה היחידה שנתפסה בהן היא `createTransport` או `transport` (nodemailer). כל חריג נוסף נכתב במערך `ALLOWED` בראש הסקריפט עם הערה שמסבירה למה.

- [ ] **Step 2: הרץ ווודא שהוא נכשל**

Run: `bash tools/check-clean.sh`
Expected: `NOT CLEAN: <אלפי שורות>`, יציאה 1.

- [ ] **Step 3: תקן תצורה**

- `apps/system/package.json`: ‏`"name": "royal-moment-system"`, ‏`"proxy": "http://localhost:5001"`.
- `server/package.json`: ‏`"name": "royal-moment-server"`.
- `.claude/launch.json`: שתי תצורות בלבד, `server` (`npm --prefix server start`, port 5001) ו-`system` (`npm --prefix apps/system start`, port 3000). כל השאר נמחק.
- מחק את 4 קובצי הלוג.

- [ ] **Step 4: צור `.env` חדשים**

`server/config/.env`: רק המפתחות שנשארים (רשימה במשימה 5, Step 5). ‏`DB_NAME=royal_moment`, `PORT=5001`, `MONGO_URI` נשאר כמו שהוא (שרת ה-Mongo המקומי). ‏`JWT_ACCESS_SECRET` ו-`JWT_REFRESH_SECRET` **חדשים** (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`). ‏SMTP ו-VAPID נשארים ריקים, אלא אם המשתמש נותן ערכים. `apps/system/.env`: רק משתנים שה-client באמת קורא (`REACT_APP_*` שנשארים אחרי משימה 6). אף אחד מהם לא סוד. שני הקבצים מכוסים ב-`.gitignore` (`.env`), ולכן לא נכנסים ל-commit.

- [ ] **Step 5: Commit**

```bash
git add tools/check-clean.sh .claude/launch.json apps/system/package.json server/package.json
git commit -m "chore: check-clean script and Royal Moment names, ports and launch config"
```
(קובצי הלוג לא ב-git, ולכן המחיקה שלהם לא בקומיט.)

---

### Task 2: שרת – מחיקה לפי רשימת שמירה

**Files:** מוחקים מ-`server/` כל קובץ שנמצא ב-git ולא מופיע ברשימה הזו:

```
.gitignore  app.json  nodemon.json  package.json  package-lock.json  server.js
config/db.js  config/.env.example
Entities/api.js
Entities/User/User.model.js  Entities/User/Auth.route.js        (נכתבים מחדש במשימה 4)
Entities/Live/Live.route.js  Entities/Live/LiveEvent.model.js  Entities/Live/LiveTicket.model.js
Entities/Lock/Lock.model.js  Entities/Lock/Lock.route.js
Entities/Trash/Trash.controller.js  Entities/Trash/Trash.model.js  Entities/Trash/Trash.route.js
Entities/Push/Push.route.js  Entities/Push/PushSettings.model.js  Entities/Push/PushSubscription.model.js
middleware/authMiddleware.js  middleware/err.js  middleware/lockGuard.js  middleware/logger.js
middleware/objectIdParam.js  middleware/rateLimit.js
services/liveHub.js  services/liveBus.js  services/liveAudience.js  services/overlapCursor.js
services/locks.js  services/mailDelivery.js  services/recycleBin.js
services/renderReportPdf.js  services/reportPdfQueue.js  services/reportPdfWorker.js
shared/dateFormat.js
utils/compress.js  utils/ensureIndexes.js  utils/errorLog.js  utils/errorPublisher.js
utils/fatalShutdown.js  utils/israeliId.js  utils/jwt.js  utils/loginLockout.js  utils/otp.js
utils/push.js  utils/recentErrors.js  utils/refreshSessions.js  utils/reportRedact.js
utils/sendEmail.js  utils/singleRun.js
scripts/createAdminUser.js                                        (נכתב מחדש במשימה 4)
test/helpers/liveStubs.js  test/helpers/lockModel.js  test/helpers/memoryModel.js
test/helpers/recycleBinStub.js  test/helpers/actors.js
test/api-read-page.test.js  test/compress-cache.test.js  test/error-log.test.js
test/israeli-id.test.js  test/jwt.test.js  test/live-channel.test.js  test/live-hub.test.js
test/live-audience.test.js  test/lock-guard.test.js  test/locks.test.js  test/login-lockout.test.js
test/push.test.js  test/recycle-bin.test.js  test/refresh-sessions.test.js  test/single-run.test.js
```

נמחקים במפורש גם: כל `assets/` (גופני Amiri ו-`report-logo.png` של תמהיד), `images/` (הלוגו של תמהיד), `shared/permissions.json`, `routes/`, `Entities/User/{User.controller.js, User.route.js, User.passkey.js, SystemCode.auth.js, SystemLoginCode.model.js, passwordCrypto.js}`, `services/reportPdfHtml.js` (תבנית הדוח של תמהיד), וכל `services/alert*.js` ו-`Entities/Alert`.

**החלטה (מסמך סעיף 10, "Alert אם נחוץ"):** ‏`Alert` נמחק עכשיו. המנוע שלו (`alertEngine`, `alertJob`, `alertTemplates`, `alertAccess`, `recordAlerts`) בנוי כולו על אירועי תמהיד. שלב 7 יבנה collection קטן `notifications`.

**Interfaces:**
- Produces: עץ `server/` שמכיל רק את רשימת השמירה. הקבצים שנשארו עדיין מפנים לקוד שנמחק, ומשימות 3–5 מחברות אותם. בסוף המשימה הזו השרת **לא** עולה. זה צפוי, ולכן היא לא נבדקת לבד אלא נכנסת לקומיט אחד עם משימה 3.

- [ ] **Step 1: כתוב את רשימת השמירה ל-`tools/server-keep.txt` ומחק את כל השאר**

```bash
cd server
git ls-files | grep -vxF -f ../tools/server-keep.txt | xargs -d '\n' git rm -q
```

- [ ] **Step 2: ודא שנשארה רק הרשימה**

Run: `cd server && git ls-files | sort | diff - <(sort ../tools/server-keep.txt)`
Expected: אין פלט.

- [ ] **Step 3: מחק את `tools/server-keep.txt`** (לא נשאר בקוד. רשימת השמירה מתועדת בתוכנית הזו)

---

### Task 3: שרת – חיבור מחדש של התשתית שנשארה

**Files:**
- Create: `server/utils/actor.js`, `server/middleware/loadActor.js`
- Modify: `server/middleware/lockGuard.js`, `server/Entities/Lock/Lock.route.js`, `server/Entities/Live/Live.route.js`, `server/services/liveAudience.js`, `server/services/recycleBin.js`, `server/Entities/Trash/Trash.controller.js`, `server/Entities/Trash/Trash.route.js`, `server/Entities/Trash/Trash.model.js`, `server/Entities/Push/Push.route.js`, `server/utils/push.js`
- Test: `server/test/actor.test.js`, `server/test/load-actor.test.js`, ועדכון של `live-audience`, `live-channel`, `locks`, `lock-guard`, `recycle-bin`, `push`

**Interfaces:**
- Produces:
  - `utils/actor.js`: ‏`SYSTEM_ACTOR`, `SYSTEM_ACTOR_NAME = "המערכת"`, `actorRef(actor) → { id: string, name: string }`, `actorDisplayName(actor) → string` (`"<firstName> <lastName>"`), `lockOwner(actor) → string` (מזהה המשתמש). אותן חתימות כמו ב-`utils/permissions.js` הישן, בלי שום תלות בתפקידים.
  - `middleware/loadActor.js`: ‏`loadActor(req, res, next)`. קורא את `req.user.id` (מ-`requireAuth`), טוען משתמש דרך `UserModelDef.findById` (משימה 4) ושם ב-`req.actor = { id, tz, firstName, lastName, email, credentialVersion }`. משתמש חסר או `active !== true` → ‏401 `{ code: "USER_NOT_FOUND", message: "המשתמש לא נמצא" }`. ‏`iat` ישן מ-`passwordChangedAt`, או `cv` שונה מ-`credentialVersion` → ‏401 `{ code: "SESSION_ENDED" }`. ‏`protect = [requireAuth, loadActor]`.
  - `recycleBin`: רשימת סוגים ריקה (`KINDS = {}`) ופונקציה `registerTrashKind(kind, { label, restore, purge })` לשלבים הבאים. בלי סוגים, `list` מחזיר `[]` ו-`purgeExpired` מחזיר `0`.
  - `liveAudience.mayReceive(actor, event) → true` לכל משתמש פעיל (אין תפקידים).
  - Lock: ‏`POST /api/locks` מקבל `key` בתבנית `^[a-z][a-z-]*:[0-9a-f]{24}$`. בלי בדיקת הרשאה לסוג.
- Consumes: `UserModelDef.findById(id)` ממשימה 4. עד שמשימה 4 מוכנה, הבדיקות משתמשות ב-`test/helpers/memoryModel.js`.

- [ ] **Step 1: כתוב בדיקות נכשלות**

```js
// test/actor.test.js
test("actorRef uses id and full name", () => {
  assert.deepEqual(actorRef({ id: "a1", firstName: "דנה", lastName: "כהן" }), { id: "a1", name: "דנה כהן" });
});
test("lockOwner is the user id", () => assert.equal(lockOwner({ id: "a1" }), "a1"));

// test/load-actor.test.js  (createLoadActor({ users }) for injecting a memory model)
test("loadActor sets req.actor for an active user", ...);           // next() called, req.actor.id === "u1"
test("loadActor rejects inactive user", ...);                       // 401, code USER_NOT_FOUND
test("loadActor rejects missing user", ...);                        // 401, code USER_NOT_FOUND
test("loadActor rejects token older than credentialVersion", ...);  // req.user.cv=1, user.credentialVersion=2 → 401 SESSION_ENDED

// test/live-audience.test.js (replaces the file's content)
test("liveAudience: every active user receives", () => assert.equal(mayReceive({ id: "u1" }, { type: "booking", id: "x" }), true));

// test/recycle-bin.test.js (added)
test("recycleBin with no kinds lists nothing and purges nothing", async () => {
  assert.deepEqual(await bin.list(), []); assert.equal(await bin.purgeExpired(), 0);
});
```

- [ ] **Step 2: הרץ ווודא שהבדיקות נכשלות**

Run: `cd server && node --test test/actor.test.js test/load-actor.test.js test/live-audience.test.js test/recycle-bin.test.js`
Expected: FAIL (`Cannot find module '../utils/actor'` וכו').

- [ ] **Step 3: מממש את `utils/actor.js` ואת `middleware/loadActor.js`** לפי ה-Interfaces. ‏`loadActor.js` מייצא `createLoadActor({ users })` לבדיקות, ו-`loadActor` שמשתמש ב-`UserModelDef`.

- [ ] **Step 4: חבר מחדש את הקבצים שנשארו**

בכל אחד מקובצי ה-Modify: ‏`require("../utils/permissions")` → ‏`require("../utils/actor")`. ‏`loadActor` מ-`permissionMiddleware` → מ-`middleware/loadActor`. ‏`requirePermission(...)` ו-`can(...)` נמחקים (כולם מנהלים). כל `require` לקובץ שנמחק במשימה 2 נמחק עם הקוד שמשתמש בו: ב-`Live.route` ה-studentScope, ה-alerts ו-`canSeeAlertType`. ב-`Lock.route` הבדיקות לרכבים, נוכחות, דוחות ושיעורים. ב-`recycleBin` וב-`Trash.controller` ה-hooks של student, vehicle, user ו-nasheed, וגם `audit`. ב-`Push.route` וב-`utils/push.js` כל מה שקשור לספורט. טקסטים בערבית מוחלפים בעברית.

- [ ] **Step 5: עדכן את הבדיקות הקיימות** (`live-channel`, `locks`, `lock-guard`, `push`, `recycle-bin`): מוחקים מקרים של סוגי רשומות, תפקידים או ספורט שנמחקו, ומשאירים את המקרים של המנגנון עצמו. ‏`test/helpers/actors.js` מחזיר actor בצורה החדשה (`{ id, tz, firstName, lastName }`).

- [ ] **Step 6: הרץ את הבדיקות של המשימה**

Run: `cd server && node --test test/actor.test.js test/load-actor.test.js test/live-*.test.js test/lock*.test.js test/locks.test.js test/recycle-bin.test.js test/push.test.js`
Expected: PASS.

(הקומיט משותף עם משימה 4, כי `loadActor` תלוי במודל המשתמש.)

---

### Task 4: שרת – מודול משתמשים והתחברות חדש

**Files:**
- Rewrite: `server/Entities/User/User.model.js`, `server/Entities/User/Auth.route.js`, `server/scripts/createAdminUser.js`
- Create: `server/Entities/User/Auth.controller.js`
- Test: `server/test/auth.test.js`; עדכון `jwt`, `login-lockout`, `refresh-sessions`

**Interfaces:**
- Produces:
  - `User.model.js`: ‏`UserModelDef` על collection `users` (דרך `api.js`, ‏`dbName` מ-`process.env.DB_NAME`): ‏`findOne(filter)`, `findById(id)`, `create(data)`, `update(id, patch)`, `ensureUserIndexes()` (‏`tz` ייחודי). השדות בשלב הזה: `tz`, `firstName`, `lastName`, `email`, `password` (bcrypt, cost 10), `active` (boolean), `credentialVersion` (מספר), `passwordChangedAt`, `failedLoginCount`, `lockedAt`, `passwordReset` (`{ codeHash, expiresAt, attempts }`), ‏`refreshHashes`/`deviceTokens` (בצורה ש-`utils/refreshSessions.js` מצפה לה), `createdAt`, `updatedAt`. **שלב 1** מחליף את מזהה ההתחברות לטלפון או ת.ז ומוסיף את `phone`, `preferences` ו-`notify`. כאן נשארים עם `tz` כדי לא לבנות את שלב 1 פעמיים.
  - `Auth.controller.js` (מייצא `createAuthController({ users, mailer, now })` + ברירת מחדל): ‏`login`, `refresh`, `logout`, `me`, `forgotPassword`, `resetPassword`, `changePassword`.
  - `Auth.route.js` תחת `/api/auth`: ‏`POST /login`, `POST /refresh`, `POST /logout` (protect), `POST /me` (protect), `POST /forgot-password` ו-`POST /reset-password` (‏`rateLimit` של 8 ל-15 דקות, ‏`scope: "password-reset"`), `POST /change-password` (protect, ‏`rateLimit` של 10 ל-15 דקות).
  - תשובות: login מוצלח מחזיר `{ accessToken, accessExpMs, user: { id, tz, firstName, lastName, email } }` ושם cookie של refresh (`setRefreshCookie`). פרטים שגויים, משתמש לא קיים או לא פעיל: ‏401 `{ code: "BAD_CREDENTIALS", message: "פרטי ההתחברות שגויים" }`. נעילה: ‏423 `{ code: "LOCKED", message: LOCKED_MESSAGE }` (טקסט בעברית ב-`loginLockout.js`).
  - `scripts/createAdminUser.js` (`npm run admin:create`): שואל ב-readline: שם פרטי, שם משפחה, ת.ז (נבדקת ב-`isValidIsraeliId`), אימייל (אופציונלי) וסיסמה (לפחות 8 תווים, פעמיים). יוצר משתמש `active: true`. ‏ת.ז קיימת → הודעה ויציאה 1.
- Consumes: `utils/jwt.js`, `utils/refreshSessions.js`, `utils/loginLockout.js`, `utils/otp.js`, `utils/sendEmail.js` (`sendResetPasswordEmail(to, code)`, בעברית).

- [ ] **Step 1: כתוב את `test/auth.test.js` (נכשל)** עם `memoryModel` ו-mailer מזויף:

```js
test("login: empty users collection → 401 BAD_CREDENTIALS", ...);
test("login: right tz + password → 200 with accessToken and refresh cookie", ...);
test("login: wrong password → 401 with the same message as unknown user", ...); // body.message === "פרטי ההתחברות שגויים"
test("login: inactive user → 401 BAD_CREDENTIALS", ...);
test("login: 5 failures lock the account → 423 LOCKED, right password still refused", ...);
test("refresh: valid cookie → new accessToken; reused old cookie → 401", ...);
test("logout: ends this device's session; its refresh cookie no longer works", ...);
test("me: returns the actor without password or reset fields", ...);
test("forgot+reset: code sent by mailer resets password and bumps credentialVersion", ...);
test("forgot: unknown email answers 200 the same as a known one", ...);
test("reset: 5 wrong codes invalidate the code", ...);
test("changePassword: wrong current password → 400; right → 200 and old tokens end", ...);
```

- [ ] **Step 2: הרץ ווודא שהבדיקה נכשלת**

Run: `cd server && node --test test/auth.test.js`
Expected: FAIL (`Cannot find module '../Entities/User/Auth.controller'`).

- [ ] **Step 3: מממש את `User.model.js`, ‏`Auth.controller.js`, ‏`Auth.route.js`** לפי ה-Interfaces. ההתנהגות של נעילה, refresh rotation ואיפוס בקוד מועתקת מ-`User.controller.js` הישן (בהיסטוריית git, ‏`c26ed47`), בלי rooms, IT, חשבון מערכת, קוד כניסה ו-passkey.

- [ ] **Step 4: כתוב מחדש את `scripts/createAdminUser.js`** לפי ה-Interfaces, והוסף ל-`server/package.json`: ‏`"admin:create": "node scripts/createAdminUser.js"`.

- [ ] **Step 5: עדכן את `jwt`, `login-lockout`, `refresh-sessions`** (טקסטים בעברית, בלי `isSystem`), והרץ

Run: `cd server && node --test test/auth.test.js test/jwt.test.js test/login-lockout.test.js test/refresh-sessions.test.js test/load-actor.test.js`
Expected: PASS.

- [ ] **Step 6: Commit (משימות 2–4)**

```bash
git add -A server
git commit -m "refactor(server): drop everything Tamheed, keep the infrastructure, new small auth module"
```

---

### Task 5: שרת – server.js, מסד, מייל, PDF ותלויות

**Files:**
- Rewrite: `server/server.js`
- Modify: `server/config/db.js`, `server/utils/sendEmail.js`, `server/services/mailDelivery.js`, `server/services/reportPdfWorker.js`, `server/services/renderReportPdf.js`, `server/services/reportPdfQueue.js`, `server/config/.env.example`, `server/package.json`, `server/app.json`, `server/shared/dateFormat.js`
- Test: `server/test/server-boot.test.js`

**Interfaces:**
- Produces:
  - `server.js` מייצא `createApp()` (Express app בלי `listen`), ו-`start()` רץ רק כש-`require.main === module`. סדר ה-middleware נשאר כמו היום (logger, compress, CORS guard, ‏`SERVE_CLIENT`, ‏`express.json()`, cookieParser, helmet, mongoSanitize, xss, recentErrors). ‏`skipFor` נמחק ו-`xss()` רץ על הכול. ‏`cacheHeaders` (מ-`utils/sportHost.js`, שנמחק) עובר כפונקציה פנימית ב-`server.js`: ‏`index.html` ו-`service-worker.js` מקבלים `Cache-Control: no-cache`, וכל השאר נשאר כמו היום. נתיבים: `/api/auth`, `/api/live`, `/api/locks`, `/api/trash`, `/api/push`, `/api/health`. ה-jobs: רק `recycleBin.startRecycleBinJob()`. אינדקסים בהפעלה: Users, Locks, LiveTicket, LiveEvent, PushSubscriptions, ErrorLog.
  - `config/db.js`: ‏`dbName: process.env.DB_NAME || "royal_moment"`. ‏`utils/dbName.js` ו-`checkDbName` כבר נמחקו (משימה 2).
  - `reportPdfWorker`: מקבל `{ html }` מוכן ומחזיר PDF ‏A4. בלי `reportPdfHtml`. התבניות יגיעו בשלב 5.
  - `sendEmail.sendResetPasswordEmail(to, code)`: נושא "קוד לאיפוס סיסמה – ROYAL MOMENT", גוף בעברית, ‏`dir="rtl"`.
- Consumes: הכול ממשימות 3–4.

- [ ] **Step 1: כתוב את `test/server-boot.test.js` (נכשל)**

```js
test("GET /api/health → 200 { ok: true }", ...);                    // supertest-free: app.listen(0) + fetch
test("unknown /api route → 404", ...);
test("removed routes are gone", async () => {
  for (const p of ["/api/student", "/api/lesson", "/api/ai/chat", "/api/it/me", "/api/storage", "/api/sports", "/api/nasheed"])
    assert.equal((await fetch(base + p)).status, 404);
});
test("protected route without token → 401 NO_TOKEN", ...);           // POST /api/auth/me
```

- [ ] **Step 2: הרץ ווודא שהבדיקה נכשלת**

Run: `cd server && node --test test/server-boot.test.js`
Expected: FAIL.

- [ ] **Step 3: כתוב מחדש את `server.js` ועדכן את `db.js`, המייל וה-PDF** לפי ה-Interfaces.

- [ ] **Step 4: הרץ את כל בדיקות השרת**

Run: `cd server && npm test`
Expected: PASS, 0 failures.

- [ ] **Step 5: `.env.example` ו-`package.json`**

`.env.example` נשאר רק עם: `PORT`, `NODE_ENV`, `SERVE_CLIENT`, `ALLOWED_ORIGINS`, `CLIENT_URL`, `MONGO_URI`, `DB_NAME`, `DNS_SERVERS`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL_SEC`, `SMTP_SERVER`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, עם הערה באנגלית לכל אחד. ‏`package.json` scripts: ‏`test`, `start`, `start:prod`, `dev`, `admin:create`. תלויות להסרה, אם `git grep` לא מוצא להן `require` אחרי הניקוי: `@anthropic-ai/sdk`, `@simplewebauthn/server`, `googleapis`, `onnxruntime-node`, `qrcode`, `sharp`, `form-data`, `mime-types`, `multer`, `axios`, `moment`, devDependency `@faker-js/faker`. לכל תלות שנשארת יש `require` אחד לפחות, או שהיא ברשימת השמירה של Global Constraints. אחר כך `npm install` מעדכן את ה-lock.

Run: `cd server && for d in $(node -p "Object.keys(require('./package.json').dependencies).join(' ')"); do git grep -qE "require\(['\"]$d" -- . ':!package*.json' || echo "UNUSED $d"; done`
Expected: מודפסים רק `puppeteer-core`, `node-cron`, `web-push`, `nodemailer`, `sanitize-html`, אם בכלל (שמורים לפי Global Constraints). ‏`nodemon` נשאר כי `start` משתמש בו.

- [ ] **Step 6: השרת עולה מול המסד המקומי**

Run: `cd server && npm run start:prod` (ברקע), ואז `curl -s localhost:5001/api/health`
Expected: `{"ok":true,...}`, ובלוג `Server running in ... mode on port 5001`, בלי שגיאות. עוצרים את התהליך.

- [ ] **Step 7: Commit**

```bash
git add -A server
git commit -m "refactor(server): new server.js, royal_moment db, Hebrew mail, generic PDF worker, unused deps removed"
```

---

### Task 6: client – מחיקה לפי רשימת שמירה

**Files:** מוחקים מ-`apps/system/` כל קובץ שנמצא ב-git ולא ברשימה הזו:

```
.gitignore  .env.example  README.md  package.json  package-lock.json
public/index.html  public/manifest.json  public/robots.txt
src/index.js  src/index.css  src/App.jsx  src/setupTests.js  src/reportWebVitals.js
src/service-worker.js  src/serviceWorkerRegistration.js  src/serviceWorkerRegistration.test.js
src/generated/dateFormat.js  src/generated/tokens.css
src/i18n/I18nContext.jsx
src/locks/**                                         (כל התיקייה)
src/pwa/{autoUpdate,clearApiCache,entryUpdate,freshNavigation,installState,pushOptIn,shouldCache}.js (+ .test.js)
src/pwa/InstallApp.jsx  src/pwa/InstallApp.test.js
src/pwa/AppChrome.jsx  src/pwa/AppChrome.test.js  src/pwa/AppChrome.layout.test.js
src/ALERT/SystemToasts.jsx  src/ALERT/SystemToasts.module.css  src/ALERT/SystemToasts.test.js   (toasts כלליים)
src/Components/Routes/{Routes.jsx, RequireAuth.jsx, RequireAuth.test.js, PublicOnly.jsx}
src/Components/Auth/LoginPage/{LoginPage.jsx, LoginPage.module.css}
src/Components/Auth/ForgotPassword/{ForgotPassword.jsx, ForgotPassword.module.css}
src/Components/Header/{Header.jsx, Header.module.css, NavigationMenu.jsx, NavigationMenu.module.css}
src/Components/Profile/{ChangeOwnPassword.jsx, ChangeOwnPassword.test.js, PhoneNotifications.jsx, PhoneNotifications.test.js, Profile.module.css}
src/Components/Provides/{ConfirmContext.jsx, ConfirmContext.css, ConfirmContext.test.js, confirmBus.js}
src/Components/Global/AppErrorBoundary.jsx
src/Components/UI/{Button,EmptyState,Skeleton,StatusBadge,RecordPage,FilterDialog,ThemeSwitch,Icon,EyeIcon,RequiredMark,FormSection}.*  (‏jsx, ‏module.css וקובצי test שלהם)
src/WebServer/services/{api.jsx, api.test.js, traffic.js, traffic.test.js}
src/WebServer/services/auth/{fuctionsAuth.jsx, fuctionsAuth.test.js}
src/WebServer/services/live/{liveStream.js, liveStream.test.js}
src/WebServer/utils/{authNetwork,authTiming,logoutScheduler,accessScheduler,singleFlight}.js (+ .test.js)
src/utils/{israeliId,keyActivate,lazyPage,passwordChange,pendingSignOut,revealError,session,textSize,theme,unsavedChanges,useDialogFocus,useFormDraft,useSavedFlash}.js (+ .test.js)
```

נמחקים במפורש גם: `public/bootstrap.min.css`, `favicon.ico`, `logo192.png`, `logo512.png`, `public/icons/*` (אייקוני תמהיד, ה-favicon מהלוגו החדש נוצר בשלב 1), `src/images/*` (הלוגו של תמהיד), `src/logo.svg`, `src/App.css`, `src/generated/permissions.json`, ‏`guide/`, `journey/`, `tours/`, ‏`src/pwa/{attendanceQueue,queuedSave,QueueStatus}*`. ‏`AppChrome` מאבד את מה שקשור לתור הנוכחות ולמסכי קיר (`isWallDisplay`).

`scripts/` של generated: אם `src/generated/*` נוצר בסקריפט מ-`server/shared`, מסירים מהסקריפט את `permissions.json` ומשאירים את `dateFormat.js`.

**Interfaces:**
- Produces: עץ `apps/system/` רק עם רשימת השמירה. ה-client עדיין לא נבנה (imports שבורים), ומשימה 7 מתקנת. קומיט אחד עם משימה 7.

- [ ] **Step 1: מחק לפי הרשימה** (אותה שיטה כמו במשימה 2, עם `tools/system-keep.txt` זמני)

- [ ] **Step 2: ודא שנשארה רק הרשימה**

Run: `cd apps/system && git ls-files | sort | diff - <(sort ../../tools/system-keep.txt)`
Expected: אין פלט. אחר כך מוחקים את `tools/system-keep.txt`.

---

### Task 7: client – אפליקציה ריקה בעברית

**Files:**
- Rewrite: `src/i18n/I18nContext.jsx`, `src/Components/Routes/Routes.jsx`, `src/Components/Header/Header.jsx`, `src/Components/Header/NavigationMenu.jsx`, `src/App.jsx`, `public/index.html`, `public/manifest.json`
- Create: `src/i18n/strings/common.he.js`, `src/i18n/strings/auth.he.js`, `src/i18n/strings/settings.he.js`, `src/Components/Layout/Layout.jsx`, `src/Components/Layout/Layout.module.css`, `src/Components/Settings/SettingsPage.jsx`, `src/Components/Home/HomePage.jsx`
- Modify: כל קובץ שנשאר ובו טקסט בערבית, `import` שבור או שימוש ב-permissions, rooms, passkey או IT: `src/index.js` (בלי `ReportProblem`, `QueueStatus`, `DisplayPage` ו-`isWallDisplay`), `LoginPage.jsx`, `ForgotPassword.jsx`, `RequireAuth.jsx`, `PublicOnly.jsx`, `fuctionsAuth.jsx`, `api.jsx`, `locks/*`, `pwa/*`, `Components/UI/*`, `Provides/*`, `AppErrorBoundary.jsx`, `ChangeOwnPassword.jsx`, `PhoneNotifications.jsx`
- Test: `src/Components/Routes/RequireAuth.test.js`, `src/Components/Auth/LoginPage/LoginPage.test.js`, `src/Components/Settings/SettingsPage.test.js`, `src/i18n/I18nContext.test.js`, ועדכון כל קובץ test שנשאר

**Interfaces:**
- Produces:
  - `I18nContext`: ‏`I18nProvider`, ‏`useI18n() → { t(key: string, vars?: object) → string, lang: "he", dir: "rtl" }`. המפתחות בנויים כ-`"<area>.<key>"` (למשל `auth.login.title`), מתוך קובץ strings אחד לכל אזור (`strings/<area>.he.js`, ‏`export default { ... }`). מפתח חסר מחזיר את המפתח עצמו, ובפיתוח גם `console.warn`. ה-provider שם `document.documentElement.lang="he"` ו-`dir="rtl"`.
  - נתיבים: `/login` ו-`/forgot-password` (‏`PublicOnly`), ‏`/` (`HomePage`: כותרת "ברוכים הבאים ל-ROYAL MOMENT" ותו לא) ו-`/settings` (`SettingsPage`) בתוך `RequireAuth` + `Layout`. כל נתיב אחר → `/`.
  - `Layout`: תפריט צד מימין עם שני קישורים ("דף הבית", "הגדרות"), שם המשתמש וכפתור "התנתקות" בתחתית, כותרת עליונה עם ברכה ותאריך (DD/MM/YYYY מ-`generated/dateFormat.js`). בלי עיצוב יוקרתי, שהוא שלב 1. מבנה נקי ו-RTL.
  - `LoginPage`: שדה "תעודת זהות" + "סיסמה" (עם הצגה/הסתרה), "שכחתי סיסמה", הודעת שגיאה מהשרת. בלי הרשמה, passkey או קוד כניסה.
  - `SettingsPage`: שלושה חלקים: "שינוי סיסמה" (`ChangeOwnPassword`), "מראה" (`ThemeSwitch` כהה/בהיר, וגודל טקסט ב-3 רמות מ-`utils/textSize.js`, שניהם ב-localStorage, ובשלב 1 עוברים לשרת), "התראות לטלפון" (`PhoneNotifications`).
  - `public/index.html`: ‏`<html lang="he" dir="rtl">`, ‏`<title>ROYAL MOMENT</title>`. ‏`manifest.json`: ‏`name: "ROYAL MOMENT"`, `short_name: "ROYAL MOMENT"`, `lang: "he"`, `dir: "rtl"`, ‏`icons: []` (בשלב 1).

- [ ] **Step 1: כתוב בדיקות נכשלות**

```js
// I18nContext.test.js
test("t returns the Hebrew string and sets html lang/dir", ...);  // t("auth.login.submit") === "כניסה"; documentElement.dir === "rtl"
test("t returns the key for a missing string", ...);
// RequireAuth.test.js
test("RequireAuth with stale token redirects to /login", ...);    // localStorage.accessToken="old"; /auth/refresh → 401 → location /login
test("RequireAuth renders children for a valid session", ...);
// LoginPage.test.js
test("login posts tz and password and goes to /", ...);
test("login shows the server's Hebrew error", ...);               // "פרטי ההתחברות שגויים"
test("password visibility toggles", ...);
// SettingsPage.test.js
test("settings shows password, appearance and notifications sections", ...);
test("text size choice is saved and applied", ...);
```

- [ ] **Step 2: הרץ ווודא שהבדיקות נכשלות**

Run: `cd apps/system && CI=true npx react-scripts test --watchAll=false src/i18n src/Components/Routes src/Components/Auth src/Components/Settings`
Expected: FAIL.

- [ ] **Step 3: מממש את ה-Interfaces**, ומתקן כל קובץ ב-Modify: טקסטים דרך `t(...)` מקובצי ה-strings בעברית, ובלי `import` לקבצים שנמחקו. ‏`fuctionsAuth.jsx` שולח `{ tz, password }` ל-`/api/auth/login` ומשתמש רק בנתיבים של משימה 4.

- [ ] **Step 4: הסר תלויות client שאין להן שימוש**

מועמדות: `@dicebear/collection`, `@dicebear/core`, `@simplewebauthn/browser`, כל `@tiptap/*`, `marked`, `dompurify`, `html2canvas`, `jspdf`, `react-to-print`, `framer-motion`. ‏`recharts` ו-`exceljs` נשארות (Global Constraints). מוחקים גם את `transformIgnorePatterns` של `@dicebear` מ-`jest`.

Run: `cd apps/system && for d in $(node -p "Object.keys(require('./package.json').dependencies).join(' ')"); do git grep -qE "from ['\"]$d|require\(['\"]$d" -- src || echo "UNUSED $d"; done`
Expected: מודפסים רק `recharts`, `exceljs`, `react-scripts`, `web-vitals` (אם `reportWebVitals` משתמש בו, הוא לא יודפס), ו-`workbox-*` אם ה-service worker משתמש בהם (אז הם לא יודפסו). כל שם אחר שמודפס מוסר. אחר כך `npm install`.

- [ ] **Step 5: הרץ את כל בדיקות ה-client ואת ה-build**

Run: `cd apps/system && npm test && npm run build`
Expected: כל הבדיקות עוברות, ‏`Compiled successfully` (או רק אזהרות שאינן שגיאות).

- [ ] **Step 6: Commit (משימות 6–7)**

```bash
git add -A apps/system
git commit -m "refactor(system): empty Hebrew RTL app with login, layout and settings; Tamheed removed"
```

---

### Task 8: בדיקת הסיום של השלב

**Files:** תיקונים נקודתיים בכל קובץ שהבדיקה תופסת.

- [ ] **Step 1: הרץ את בדיקת הניקיון**

Run: `bash tools/check-clean.sh`
Expected: `CLEAN`, יציאה 0. כל שורה שנתפסה מתוקנת בקוד (טקסט לעברית, שם משתנה, הערה). חריג נוסף ל-`ALLOWED` רק למילה עסקית לגיטימית, עם הערה.

- [ ] **Step 2: בדיקה מקצה לקצה מול מסד מקומי**

1. `npm run admin:create --prefix server`: יוצר משתמש.
2. `preview_start` של `server` ו-`system`.
3. בדפדפן: `/` מעביר ל-`/login`. התחברות עם המשתמש מגיעה ל-`/` עם הברכה. `/settings` מציג שלושה חלקים, ושינוי סיסמה עובד. התנתקות חוזרת ל-`/login`. ב-console אין שגיאות.
4. צילום מסך של `/login` ושל `/settings`.

- [ ] **Step 3: כל הבדיקות וה-build פעם אחרונה**

Run: `npm test --prefix server && (cd apps/system && npm test && npm run build) && bash tools/check-clean.sh`
Expected: הכול עובר, `CLEAN`.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "chore: stage 0 cleanup complete (check-clean passes)"
```

// ROYAL MOMENT's server: the API under /api and, with SERVE_CLIENT=true, the
// built app (apps/system/build) on the same origin.
//   createApp()  the Express app, without listen() and without a database
//   start()      connects to MongoDB, creates the indexes, starts the jobs and
//                listens; runs only when this file is started (node server.js)
const http = require('http');
const path = require('path');
const express = require('express');
const dotenv = require('dotenv');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const helmet = require('helmet');
const mongoSanitize = require('express-mongo-sanitize');
const xss = require('xss-clean');
require('colors');

dotenv.config({ path: path.join(__dirname, 'config', '.env') });

const errorHandler = require('./middleware/err');
const { logger } = require('./middleware/logger');
const { recentErrors } = require('./utils/recentErrors');
const { errorPublisher } = require('./utils/errorPublisher');
const { compress } = require('./utils/compress');

// The app shell and the service worker are checked again on every load, so a
// deploy reaches the browser at once. The hashed files under static/ never
// change, so the browser keeps them for a year and does not ask again.
const ALWAYS_CHECK = new Set(['index.html', 'service-worker.js', 'manifest.json', 'asset-manifest.json']);
const cacheHeaders = (res, file) => {
  if (ALWAYS_CHECK.has(path.basename(file))) res.set('Cache-Control', 'no-cache');
  else if (file.includes(`${path.sep}static${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
};

// The client calls /api on its own origin (dev: CRA proxy, production: this
// server serves the built app), so same-origin requests need no configuration.
// ALLOWED_ORIGINS lists only extra cross-origin callers; by default the local
// dev server.
const allowedOrigins = () => new Set((process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
  .split(',').map((s) => s.trim()).filter(Boolean));

// Behind a proxy the original host is in X-Forwarded-Host, but a proxy that
// leaves Origin matching Host instead (as CRA's dev proxy does) is accepted too.
const isSameOrigin = (req, origin) => {
  try {
    const originHost = new URL(origin).host;
    return [req.get('x-forwarded-host'), req.get('host')].some((host) => host && host === originHost);
  } catch {
    return false;
  }
};

// HTML-escapes text in request bodies, except under /api/auth (nothing the
// auth routes receive is stored as text) and except passwords anywhere: they
// must reach bcrypt as typed, also when a manager sets a user's password.
const cleanText = xss();
const PASSWORD_KEYS = ["password", "newPassword", "currentPassword"];
// Routes whose text is stored as typed (a description with "<" stays "<"):
// React escapes everything it shows, and a PDF template must escape too.
const RAW_TEXT_ROUTES = /^\/api\/(food-items|tables|bookings)(\/|$)/i;
function cleanBody(req, res, next) {
  if (/^\/api\/auth(\/|$)/i.test(req.path || "")) return next();
  if (RAW_TEXT_ROUTES.test(req.path || "")) return next();
  const body = req.body && typeof req.body === "object" ? req.body : null;
  const kept = body ? PASSWORD_KEYS.filter((k) => typeof body[k] === "string").map((k) => [k, body[k]]) : [];
  return cleanText(req, res, (err) => {
    for (const [k, v] of kept) req.body[k] = v;
    next(err);
  });
}

// ALLOWED_HOSTS (comma separated): the system's own addresses. A request
// through any other one - another domain, the server's bare IP - is refused
// with 421 and nothing else. The server itself (127.0.0.1, localhost, ::1) is
// always let through. The Host header as received is used, never
// X-Forwarded-Host, which a caller could set. Empty = no check (development).
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const hostOf = (header) => String(header || '').trim().toLowerCase().replace(/^\[([^\]]*)\](:\d+)?$/, '$1').replace(/:\d+$/, '');
function knownHostsOnly() {
  const allowed = new Set(String(process.env.ALLOWED_HOSTS || '').split(',').map(hostOf).filter(Boolean));
  if (!allowed.size) return (req, res, next) => next();
  return (req, res, next) => {
    const host = hostOf(req.headers.host);
    if (allowed.has(host) || LOCAL_HOSTS.has(host)) return next();
    res.status(421).set('Connection', 'close').type('text/plain').send('Misdirected Request');
  };
}

const { checkSite, withoutMoney } = require('./middleware/moneySite');

function createApp() {
  const app = express();
  const origins = allowedOrigins();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // one proxy (nginx) in front
  app.use(knownHostsOnly());
  app.use(checkSite); // which of the system's addresses: req.hideMoney
  app.use(logger);
  app.use(compress());

  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (!origin || isSameOrigin(req, origin) || origins.has(origin)) return next();
    return res.status(403).json({ code: 'CORS_ORIGIN_DENIED', message: 'הבקשה נחסמה: מקור לא מורשה' });
  });
  const corsOptions = {
    origin: true, // the guard above already refused unknown origins
    credentials: true,
    exposedHeaders: ['X-Sign-Fields', 'X-Money'], // the document route says when its sign fields are missing
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  };
  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));

  // Mounted before helmet so the CRA bundle isn't subject to helmet's default CSP.
  if (process.env.SERVE_CLIENT === 'true') {
    const clientBuild = path.join(__dirname, '..', 'apps', 'system', 'build');
    app.use(express.static(clientBuild, { setHeaders: cacheHeaders }));
    app.get(/^\/(?!api(\/|$)).*/, (req, res, next) => {
      if (!req.accepts('html')) return next();
      res.set('Cache-Control', 'no-cache');
      return res.sendFile(path.join(clientBuild, 'index.html'));
    });
  }

  app.use(express.json());
  app.use(cookieParser());
  app.use(helmet({ frameguard: false, crossOriginResourcePolicy: false }));
  app.use(mongoSanitize()); // no $-operators from request bodies or queries
  app.use(cleanBody);
  app.use('/api', withoutMoney);
  // Names each request and keeps its error for two minutes.
  app.use('/api', recentErrors.middleware);
  if (process.env.NODE_ENV === 'development') app.use(morgan('dev'));

  app.get('/api/health', (req, res) => res.json({ ok: true, ts: Date.now() }));
  app.use('/api/auth', require('./Entities/Auth/auth.route'));
  app.use('/api/live', require('./Entities/Live/live.route'));
  app.use('/api/locks', require('./Entities/Lock/lock.route'));
  app.use('/api/trash', require('./Entities/Trash/trash.route'));
  app.use('/api/push', require('./Entities/Push/push.route'));
  app.use('/api/users', require('./Entities/Users/users.route'));
  app.use('/api/settings', require('./Entities/Settings/settings.route'));
  app.use('/api/dashboard', require('./Entities/Dashboard/dashboard.route'));
  const { foodItemsRouter, tablesRouter } = require('./Entities/Catalog/catalog.route');
  app.use('/api/food-items', foodItemsRouter);
  app.use('/api/bookings', require('./Entities/Bookings/bookings.route'));
  app.use('/api/tables', tablesRouter);
  app.use('/api/reports', require('./Entities/Reports/reports.route'));
  app.use('/api/logins', require('./Entities/Logins/logins.route'));
  app.use('/api/me', require('./Entities/Me/me.route'));
  app.use('/api/hall', require('./Entities/Halls/halls.route').hallRouter);
  app.use('/api/halls', require('./Entities/Halls/halls.route').hallsRouter);
  app.use('/api', (req, res) => res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'הכתובת לא נמצאה' }));

  // errorPublisher (logs server errors) runs before errorHandler, which sends
  // the response and does not call next(err).
  app.use(errorPublisher);
  app.use(errorHandler);
  return app;
}

// Each model creates its own indexes (the schemas never do: autoIndex is off). A failure is logged
// and the server goes on: the records still work without them.
const INDEXES = [
  ['Locks', () => require('./Entities/Lock/lock.model').ensureLockIndexes()],
  ['LiveTicket', () => require('./Entities/Live/live.model').ensureLiveTicketIndexes()],
  ['LiveEvent', () => require('./Entities/Live/live.model').ensureLiveEventIndexes()],
  ['PushSubscriptions', () => require('./Entities/Push/push.model').ensurePushSubscriptionIndexes()],
  ['FoodItems', () => require('./Entities/Catalog/catalog.model').FoodItemModel.ensureIndexes()],
  ['Tables', () => require('./Entities/Catalog/catalog.model').TableModel.ensureIndexes()],
  ['Logins', () => require('./Entities/Logins/login.model').ensureLoginIndexes()],
  ['ErrorLog', () => require('./utils/errorLog').ensureErrorLogIndexes()],
];

async function start() {
  const connectDB = require('./config/db');
  const { createFatalShutdown } = require('./utils/fatalShutdown');
  await connectDB();
  const { UserModelDef, ensureUserIndexes } = require('./Entities/Users/user.model');
  await ensureUserIndexes();
  // Phones stored the old way become +972... (once; then it does nothing).
  {
    const { changed, left } = await require('./services/migratePhones').migratePhones();
    if (changed) console.log(`Phones: ${changed} numbers changed to +972${left ? `; ${left} not valid, left as they were` : ''}`);
  }
  await require('./services/systemAdmin').bootstrapSystemAdmin(UserModelDef);
  // The data from before halls becomes the first hall's (once; then it does nothing).
  {
    const { migrateHalls, dropOldIndex } = require('./services/migrateHalls');
    await migrateHalls({
      halls: require('./Entities/Halls/hall.model').HallModelDef, users: UserModelDef,
      dropIndex: (collection, name) => dropOldIndex(collection, name),
      log: ({ created, stamped, users }) => {
        const moved = Object.values(stamped).reduce((a, b) => a + b, 0) + users;
        if (created || moved) console.log(`Halls: ${created ? 'the first hall was made; ' : ''}${moved} records moved into it`);
      },
    });
  }
  await require('./Entities/Bookings/booking.controller').prepareBookings();
  const httpServer = http.createServer(createApp());
  const PORT = process.env.PORT || 5001;
  await new Promise((resolve) => httpServer.listen(PORT, '0.0.0.0', resolve));
  console.log(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`.blue.bold);

  for (const [name, ensure] of INDEXES) {
    await ensure().catch((err) => console.error(`${name} index:`, err.message));
  }
  // Phone reminders before events, daily at 09:00 Israel time.
  await require('./services/hallAlerts').startReminderJob().catch((err) => console.error('Reminders:', err.message));
  // The recycle bin: what was deleted 30 days ago goes for good, daily.
  require('./services/recycleBin').startRecycleBinJob();

  // Ends the open live streams, drops every connection and exits; a hard
  // exit follows after 5 s even if closing hangs.
  const fatalShutdown = createFatalShutdown({
    server: httpServer,
    endStreams: () => require('./Entities/Live/live.route').endAllStreams(),
  });
  process.on('unhandledRejection', (err) => {
    console.error('Unhandled rejection:', err?.message);
    console.error(err?.stack);
    fatalShutdown();
  });
  process.on('uncaughtException', (err) => {
    console.error('Uncaught exception:', err.message);
    console.error(err.stack);
    process.exit(1);
  });
}

if (require.main === module) {
  start().catch((err) => {
    console.error('The server did not start:', err.message);
    process.exit(1);
  });
}

module.exports = { createApp, start, cacheHeaders, cleanBody };

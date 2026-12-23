// The API client. The API is always on the page's own origin: in development
// the CRA dev server proxies /api to the local server ("proxy" in
// package.json), in production the server serves the app and /api together.
import axios from 'axios';
import { noteMoney } from '../../utils/moneyShown';
import { singleFlight } from '../utils/singleFlight';
import { clearApiCache } from '../../pwa/clearApiCache';
import { dropDevicePush } from '../../pwa/pushOptIn';
import { getClientId } from '../../locks/clientId';
import { clearTraffic, wrapTraffic } from './traffic';
import { clearSignOutPending, finishPendingSignOut } from '../../utils/pendingSignOut';
import { forgetSessionUser } from '../../utils/session';
import { hallChoice } from '../../utils/hallChoice';

export const API_BASE_URL = '/api';
// The server's answers that the session is over: sign in again.
// HALL_INACTIVE: root deactivated the user's hall.
const SESSION_GONE = ['NO_TOKEN', 'TOKEN_INVALID', 'USER_NOT_FOUND', 'SESSION_ENDED', 'REFRESH_INVALID', 'HALL_INACTIVE'];

// Every refresh in the app goes through here, so overlapping callers share one
// request instead of racing the server's rotating refresh cookie. A sign-out
// still waiting for the server is finished first; while it cannot be, no
// session is brought back (utils/pendingSignOut.js).
const sendLogout = () => axios
  .post(`${API_BASE_URL}/auth/logout`, {}, { withCredentials: true, timeout: 15000 })
  .then((res) => res.status, (err) => err?.response?.status || 0);
export const refreshSession = singleFlight(async () => {
  if (!(await finishPendingSignOut(sendLogout))) {
    throw Object.assign(new Error('SIGN_OUT_PENDING'), { code: 'SIGN_OUT_PENDING' });
  }
  const res = await axios.post(`${API_BASE_URL}/auth/refresh`, null, { withCredentials: true, timeout: 15000 });
  return res.data;
});
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { finishPendingSignOut(sendLogout); });
}

// The access token lives in memory and in localStorage (for new tabs); the
// refresh token is an HttpOnly cookie the page never sees.
let accessToken = localStorage.getItem('accessToken') || null;

export function setAuthTokens(at, accessExpMs) {
  // Another user (or none): nothing kept for the previous token is reused.
  if ((at || null) !== accessToken) clearTraffic();
  accessToken = at || null;
  if (at) {
    // A new sign-in: an older sign-out that never reached the server is moot.
    clearSignOutPending();
    localStorage.setItem('accessToken', at);
  } else {
    localStorage.removeItem('accessToken');
  }
  if (accessExpMs) localStorage.setItem('accessTokenExp', String(accessExpMs));
  else localStorage.removeItem('accessTokenExp');
}

export function getAuthToken() {
  return accessToken;
}

const create = (withCredentials) => axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  withCredentials,
  timeout: 15000,
});
export const publicApi = create(false);
const api = create(true);

// The session is over: nothing of it stays on this device, and every tab
// goes to the sign-in page (LOGOUT_BROADCAST).
function hardResetToLogin() {
  try {
    clearApiCache();
    clearTraffic();
    dropDevicePush();
    accessToken = null;
    localStorage.setItem('LOGOUT_BROADCAST', String(Date.now()));
    localStorage.removeItem('accessToken');
    localStorage.removeItem('accessTokenExp');
    forgetSessionUser();
    sessionStorage.clear();
  } catch (_) {}
  window.location.assign('/login');
}

api.interceptors.request.use((config) => {
  config.headers = config.headers || {};
  // Names this browser tab as the owner of the locks it takes.
  config.headers['X-Client-Id'] = getClientId();
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  // The hall root works in (hall users have one hall; the server ignores it for them).
  if (hallChoice.get()) config.headers['X-Hall-Id'] = hallChoice.get();
  return config;
});

// Requests that met an expired token wait for the one refresh, then retry.
let isRefreshing = false;
let refreshWaitQueue = [];
const enqueueWaiter = (original) => new Promise((resolve, reject) => {
  refreshWaitQueue.push({ resolve: () => resolve(api.request(original)), reject });
});
function flushQueue(err) {
  const queue = [...refreshWaitQueue];
  refreshWaitQueue = [];
  queue.forEach((p) => (err ? p.reject(err) : p.resolve()));
}

api.interceptors.response.use(
  (res) => { noteMoney(res.headers); return res; },
  async (error) => {
    noteMoney(error?.response?.headers);
    const original = error?.config || {};
    const status = error?.response?.status;
    const code = error?.response?.data?.code || '';
    if (typeof original.url === 'string' && original.url.includes('/auth/refresh')) return Promise.reject(error);

    if (status === 401 && code === 'TOKEN_EXPIRED' && !original.__isRetry) {
      original.__isRetry = true;
      if (isRefreshing) return enqueueWaiter(original);
      isRefreshing = true;
      try {
        const data = await refreshSession();
        if (!data?.accessToken) throw new Error('No accessToken from refresh');
        setAuthTokens(data.accessToken, data.accessExpMs);
        try {
          window.dispatchEvent(new CustomEvent('ACCESS_TOKEN_REFRESHED', { detail: { accessToken: data.accessToken } }));
        } catch {}
        flushQueue(null);
        return api.request(original);
      } catch (e) {
        flushQueue(e);
        hardResetToLogin();
        return Promise.reject(e);
      } finally {
        isRefreshing = false;
      }
    }

    // The hall root chose is gone (removed or a restored database): forget it
    // and send the request again without it (the halls list still works).
    if (status === 404 && code === 'HALL_NOT_FOUND' && hallChoice.get() && !original.__hallRetry) {
      hallChoice.leave();
      original.__hallRetry = true;
      if (original.headers) delete original.headers['X-Hall-Id'];
      return api.request(original);
    }
    if (status === 401 && SESSION_GONE.includes(code)) hardResetToLogin();
    return Promise.reject(error);
  }
);

// Shared reads, a short memory and at most 4 requests at once (./traffic).
wrapTraffic(api);

// A sign-out in another tab signs this one out too.
window.addEventListener('storage', (e) => {
  if (e.key === 'LOGOUT_BROADCAST' && e.newValue && window.location.pathname !== '/login') window.location.assign('/login');
});

export default api;

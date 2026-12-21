// The signed-in part of the app. Checks the session (refreshing it from the
// HttpOnly cookie when the access token is missing or about to expire), then
// asks the server who is signed in. A refusal opens /login; no connection
// keeps someone already signed in on this device in the app (authNetwork).
import React, { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { refreshSession, setAuthTokens } from '../../WebServer/services/api';
import { scheduleAccessRefresh } from '../../WebServer/utils/accessScheduler';
import { getAccessExpiryMs } from '../../WebServer/utils/authTiming';
import { getMeChecked } from '../../WebServer/services/auth/fuctionsAuth';
import { isConnectionFailure, mayStayOffline } from '../../WebServer/utils/authNetwork';
import { rememberSessionUser, signedInHereBefore } from '../../utils/session';

const SKEW_MS = 60_000;

export default function RequireAuth() {
  const location = useLocation();
  const [state, setState] = useState('checking'); // checking | in | out
  // Checked again when the connection comes back.
  const [online, setOnline] = useState(0);
  useEffect(() => {
    const back = () => setOnline((n) => n + 1);
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      // Nobody signed in on this device: no session to bring back.
      if (!signedInHereBefore()) {
        if (alive) setState('out');
        return;
      }
      let token = localStorage.getItem('accessToken');
      const expMs = getAccessExpiryMs(token);
      if (!(token && expMs && Date.now() + SKEW_MS < expMs)) {
        try {
          const data = await refreshSession();
          token = data?.accessToken || null;
          if (token) {
            setAuthTokens(token, data.accessExpMs);
            scheduleAccessRefresh(token);
          }
        } catch (err) {
          if (isConnectionFailure(err) && mayStayOffline()) {
            if (alive) setState('in');
            return;
          }
          token = null;
        }
      }
      if (!alive) return;
      if (!token) {
        setState('out');
        return;
      }
      const { me, connectionFailed } = await getMeChecked();
      if (!alive) return;
      if (!me && connectionFailed && mayStayOffline()) {
        setState('in');
        return;
      }
      if (!me) {
        localStorage.removeItem('accessToken');
        setState('out');
        return;
      }
      rememberSessionUser(me);
      setState('in');
    })();
    return () => { alive = false; };
  }, [location.pathname, online]);

  if (state === 'checking') return null;
  if (state === 'out') return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

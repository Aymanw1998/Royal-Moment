// The sign-in pages: someone already signed in (a valid token, or a session
// the refresh cookie brings back) goes straight to the app.
import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { refreshSession, setAuthTokens } from '../../WebServer/services/api';
import { scheduleAccessRefresh } from '../../WebServer/utils/accessScheduler';
import { isTokenValid } from '../../WebServer/utils/authTiming';
import { signedInHereBefore } from '../../utils/session';

export default function PublicOnly() {
  const [state, setState] = useState('checking'); // checking | in | out

  useEffect(() => {
    let alive = true;
    (async () => {
      const token = localStorage.getItem('accessToken');
      if (isTokenValid(token)) {
        scheduleAccessRefresh(token);
        if (alive) setState('in');
        return;
      }
      if (!signedInHereBefore()) {
        if (alive) setState('out');
        return;
      }
      try {
        const data = await refreshSession();
        if (alive && data?.accessToken) {
          setAuthTokens(data.accessToken, data.accessExpMs);
          scheduleAccessRefresh(data.accessToken);
          setState('in');
          return;
        }
      } catch { /* not signed in: show the page */ }
      if (alive) setState('out');
    })();
    return () => { alive = false; };
  }, []);

  if (state === 'checking') return null;
  if (state === 'in') return <Navigate to="/" replace />;
  return <Outlet />;
}

// The app's pages. Sign-in pages for visitors; everything else for signed-in
// users, inside the layout. Any other address goes to the home page.
import { Navigate, Route, Routes } from 'react-router-dom';
import PublicOnly from './PublicOnly';
import RequireAuth from './RequireAuth';
import Layout from '../Layout/Layout';
import LoginPage from '../Auth/LoginPage/LoginPage';
import ForgotPassword from '../Auth/ForgotPassword/ForgotPassword';
import HomePage from '../Home/HomePage';
import SettingsPage from '../Settings/SettingsPage';

export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

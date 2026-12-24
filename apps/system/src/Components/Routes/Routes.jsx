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
import BookingsList from '../Bookings/BookingsList';
import BookingForm from '../Bookings/BookingForm';
import BookingView from '../Bookings/BookingView';
import BookingEditRoute from '../Bookings/BookingEditRoute';
import CatalogRoutes from '../Catalog/CatalogRoutes';
import EventTypesPage from '../EventTypes/EventTypesPage';
import UsersPage from '../Users/UsersPage';
import HallsPage from '../Halls/HallsPage';
import TrashPage from '../Trash/TrashPage';
import ReportsPage from '../Reports/ReportsPage';
import LoginsPage from '../Logins/LoginsPage';
import HallGate from './HallGate';

export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
         <Route element={<HallGate />}>
          <Route path="/halls" element={<HallsPage />} />
          <Route path="/logins" element={<LoginsPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/trash" element={<TrashPage />} />
          <Route path="/" element={<HomePage />} />
          <Route path="/bookings" element={<BookingsList />} />
          <Route path="/bookings/new" element={<BookingForm />} />
          <Route path="/bookings/:id" element={<BookingView />} />
          <Route path="/bookings/:id/edit" element={<BookingEditRoute />} />
          <Route path="/food-items/*" element={<CatalogRoutes kind="food-items" />} />
          <Route path="/tables/*" element={<CatalogRoutes kind="tables" />} />
          <Route path="/event-types" element={<EventTypesPage />} />
          <Route path="/users" element={<UsersPage />} />
          <Route path="/settings" element={<SettingsPage />} />
         </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

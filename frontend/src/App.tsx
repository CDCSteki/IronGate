import { Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { AppLayout } from './components/AppLayout';
import AdminPage from './pages/AdminPage';
import ForbiddenPage from './pages/ForbiddenPage';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import PlansPage from './pages/PlansPage';
import SubscriptionPage from './pages/SubscriptionPage';
import PaymentsPage from './pages/PaymentsPage';
import CheckinPage from './pages/CheckinPage';
import TerminalPage from './pages/TerminalPage';
import LockersPage from './pages/LockersPage';
import ClassesManagePage from './pages/ClassesManagePage';
import ClassesCalendarPage from './pages/ClassesCalendarPage';
import MyBookingsPage from './pages/MyBookingsPage';
import ClassAttendancePage from './pages/ClassAttendancePage';
import HelpdeskDashboardPage from './pages/HelpdeskDashboardPage';
import InstructorDashboardPage from './pages/InstructorDashboardPage';
import ManagerDashboardPage from './pages/ManagerDashboardPage';
import ProfilePage from './pages/ProfilePage';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/forbidden" element={<ForbiddenPage />} />
          <Route path="/lockers" element={<LockersPage />} />
          <Route element={<ProtectedRoute roles={['MEMBER']} />}>
            <Route path="/subscription" element={<SubscriptionPage />} />
            <Route path="/payments" element={<PaymentsPage />} />
            <Route path="/checkin" element={<CheckinPage />} />
            <Route path="/bookings" element={<MyBookingsPage />} />
          </Route>
          <Route element={<ProtectedRoute roles={['MEMBER', 'INSTRUCTOR', 'MANAGER', 'ADMIN']} />}>
            <Route path="/classes" element={<ClassesCalendarPage />} />
          </Route>
          <Route element={<ProtectedRoute roles={['INSTRUCTOR']} />}>
            <Route path="/instructor" element={<InstructorDashboardPage />} />
          </Route>
          <Route element={<ProtectedRoute roles={['INSTRUCTOR', 'MANAGER', 'ADMIN']} />}>
            <Route path="/classes/manage" element={<ClassesManagePage />} />
            <Route path="/classes/sessions/:id/attendance" element={<ClassAttendancePage />} />
          </Route>
          <Route element={<ProtectedRoute roles={['HELPDESK']} />}>
            <Route path="/helpdesk" element={<HelpdeskDashboardPage />} />
            <Route path="/terminal" element={<TerminalPage />} />
          </Route>
          <Route element={<ProtectedRoute roles={['MANAGER']} />}>
            <Route path="/manager" element={<ManagerDashboardPage />} />
          </Route>
          <Route element={<ProtectedRoute roles={['ADMIN']} />}>
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/admin/plans" element={<PlansPage />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}

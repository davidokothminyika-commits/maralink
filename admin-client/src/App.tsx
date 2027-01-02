import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import Layout from './Layout';
import LoginPage from './pages/LoginPage';
import TotpSetupPage from './pages/TotpSetupPage';
import AdminUsersPage from './pages/AdminUsersPage';
import CompaniesPage from './pages/CompaniesPage';
import DocumentsPage from './pages/DocumentsPage';
import LocationsPage from './pages/LocationsPage';
import RoutesPage from './pages/RoutesPage';
import FaresPage from './pages/FaresPage';
import ReconciliationPage from './pages/ReconciliationPage';
import VehiclesPage from './pages/VehiclesPage';
import TripsPage from './pages/TripsPage';
import StaffPage from './pages/StaffPage';
import NotFoundPage from './pages/NotFoundPage';

function RequireAuth({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-4 text-sm text-muted">Loading...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Navigate to="/admin/users" replace />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/totp/setup" element={<RequireAuth><TotpSetupPage /></RequireAuth>} />
            <Route path="/admin/users" element={<RequireAuth><AdminUsersPage /></RequireAuth>} />
            <Route path="/companies" element={<RequireAuth><CompaniesPage /></RequireAuth>} />
            <Route path="/documents" element={<RequireAuth><DocumentsPage /></RequireAuth>} />
            <Route path="/locations" element={<RequireAuth><LocationsPage /></RequireAuth>} />
            <Route path="/routes" element={<RequireAuth><RoutesPage /></RequireAuth>} />
            <Route path="/fares" element={<RequireAuth><FaresPage /></RequireAuth>} />
            <Route path="/vehicles" element={<RequireAuth><VehiclesPage /></RequireAuth>} />
            <Route path="/trips" element={<RequireAuth><TripsPage /></RequireAuth>} />
            <Route path="/staff" element={<RequireAuth><StaffPage /></RequireAuth>} />
            <Route path="/reconciliation" element={<RequireAuth><ReconciliationPage /></RequireAuth>} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

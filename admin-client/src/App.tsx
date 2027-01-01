import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './auth';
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

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Navigate to="/admin/users" replace />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/totp/setup" element={<TotpSetupPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/companies" element={<CompaniesPage />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/locations" element={<LocationsPage />} />
            <Route path="/routes" element={<RoutesPage />} />
            <Route path="/fares" element={<FaresPage />} />
            <Route path="/vehicles" element={<VehiclesPage />} />
            <Route path="/trips" element={<TripsPage />} />
            <Route path="/staff" element={<StaffPage />} />
            <Route path="/reconciliation" element={<ReconciliationPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

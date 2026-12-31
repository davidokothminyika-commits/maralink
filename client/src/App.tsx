import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { useLocale, t } from './i18n';
import { AuthProvider, useAuth } from './auth';
import Layout from './Layout';
import LoginPage from './pages/LoginPage';
import DevPage from './pages/DevPage';
import CompaniesPage from './pages/CompaniesPage';
import LocationsPage from './pages/LocationsPage';
import VehiclesPage from './pages/VehiclesPage';
import RoutesPage from './pages/RoutesPage';
import FaresPage from './pages/FaresPage';
import TripsPage from './pages/TripsPage';
import DocumentsPage from './pages/DocumentsPage';
import SearchPage from './pages/SearchPage';
import BookPage from './pages/BookPage';
import BookingsPage from './pages/BookingsPage';
import BookingDetailPage from './pages/BookingDetailPage';
import PaymentPage from './pages/PaymentPage';
import BoardingPage from './pages/BoardingPage';
import StaffPage from './pages/StaffPage';
import NotFoundPage from './pages/NotFoundPage';

function Home() {
  const { user } = useAuth();
  const { locale } = useLocale();
  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-semibold">Maralink</h1>
      <p className="text-muted">Welcome{user ? `, ${user.userId}` : ''}.</p>
      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[
          [t(locale, 'search.title'), '/search'],
          [t(locale, 'bookings.title'), '/bookings'],
          ['Companies', '/companies'],
          ['Locations', '/locations'],
          ['Vehicles', '/vehicles'],
          ['Routes', '/routes'],
          ['Fares', '/fares'],
          ['Trips', '/trips'],
          ['Documents', '/documents'],
          ['Boarding', '/boarding'],
          ['Staff', '/staff'],
          ['Dev Tools', '/dev'],
        ].map(([label, to]) => (
          <a key={to} href={to} className="rounded border p-3 text-center hover:bg-brand-soft">{label}</a>
        ))}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/book" element={<BookPage />} />
            <Route path="/bookings" element={<BookingsPage />} />
            <Route path="/bookings/:id" element={<BookingDetailPage />} />
          <Route path="/payment" element={<PaymentPage />} />
            <Route path="/companies" element={<CompaniesPage />} />
            <Route path="/locations" element={<LocationsPage />} />
            <Route path="/vehicles" element={<VehiclesPage />} />
            <Route path="/routes" element={<RoutesPage />} />
            <Route path="/fares" element={<FaresPage />} />
            <Route path="/trips" element={<TripsPage />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/boarding" element={<BoardingPage />} />
            <Route path="/staff" element={<StaffPage />} />
            <Route path="/dev" element={<DevPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
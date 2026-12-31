import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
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
import {
  canAccessPath,
  canRegisterCompany,
  canSeeBoarding,
  canSeeCompanyPage,
  canSeeDevTools,
  canSeeDocuments,
  canSeeFares,
  canSeeRoutes,
  canSeeStaff,
  canSeeTrips,
  canSeeVehicles,
  isUnapprovedOperator,
} from './access';

function Guard({ path, children }: { path: string; children: JSX.Element }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  // Use location pathname for param routes; callers pass the pattern.
  const effective = path.includes(':') ? location.pathname : path;
  if (loading) return <div className="p-4 text-sm text-muted">Loading...</div>;
  if (!canAccessPath(user, effective)) return <NotFoundPage />;
  return children;
}

function Home() {
  const { user, loading } = useAuth();
  const { locale } = useLocale();
  if (loading) return <div className="p-4 text-sm text-muted">Loading...</div>;
  if (!user) return <Navigate to="/search" replace />;

  const cards: Array<{ label: string; to: string; show: boolean; description?: string }> = [
    {
      label: t(locale, 'search.title'),
      to: '/search',
      show: true,
      description: 'Find and book trips',
    },
    {
      label: t(locale, 'bookings.title'),
      to: '/bookings',
      show: true,
      description: 'Your tickets and payments',
    },
    {
      label: isUnapprovedOperator(user) ? 'Onboarding & status' : 'Company',
      to: '/companies',
      show: canSeeCompanyPage(user),
      description: isUnapprovedOperator(user)
        ? 'Complete onboarding and see approval status'
        : 'Company details and offices',
    },
    {
      label: 'Documents',
      to: '/documents',
      show: canSeeDocuments(user),
      description: 'Compliance and onboarding documents',
    },
    {
      label: 'Vehicles',
      to: '/vehicles',
      show: canSeeVehicles(user),
      description: 'Fleet and seat layouts',
    },
    { label: 'Routes', to: '/routes', show: canSeeRoutes(user), description: 'Routes and stops' },
    {
      label: 'Fares',
      to: '/fares',
      show: canSeeFares(user),
      description: 'Fare proposals and status',
    },
    {
      label: 'Trips',
      to: '/trips',
      show: canSeeTrips(user),
      description: 'Schedules and departures',
    },
    {
      label: 'Staff',
      to: '/staff',
      show: canSeeStaff(user),
      description: 'Staff and trip assignments',
    },
    {
      label: 'Boarding',
      to: '/boarding',
      show: canSeeBoarding(user),
      description: 'Scan tickets and manage boarding',
    },
    {
      label: 'Dev Tools',
      to: '/dev',
      show: canSeeDevTools(),
      description: 'Local development helpers',
    },
  ];
  const visible = cards.filter((c) => c.show);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Maralink</h1>
        <p className="text-muted">
          {isUnapprovedOperator(user)
            ? 'Your company is not approved yet. Complete onboarding and check status here.'
            : user.company?.name
              ? `Signed in for ${user.company.name}.`
              : 'Welcome.'}
        </p>
      </div>
      <nav className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((card) => (
          <a key={card.to} href={card.to} className="rounded border p-4 hover:bg-brand-soft">
            <div className="font-medium">{card.label}</div>
            {card.description && <div className="mt-1 text-sm text-muted">{card.description}</div>}
          </a>
        ))}
      </nav>
      {canRegisterCompany(user) && (
        <p className="text-sm text-muted">
          Run a bus company?{' '}
          <a href="/companies" className="font-medium text-brand-strong underline">
            Register your bus company
          </a>
        </p>
      )}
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
            <Route
              path="/book"
              element={
                <Guard path="/book">
                  <BookPage />
                </Guard>
              }
            />
            <Route
              path="/bookings"
              element={
                <Guard path="/bookings">
                  <BookingsPage />
                </Guard>
              }
            />
            <Route
              path="/bookings/:id"
              element={
                <Guard path="/bookings/:id">
                  <BookingDetailPage />
                </Guard>
              }
            />
            <Route
              path="/payment"
              element={
                <Guard path="/payment">
                  <PaymentPage />
                </Guard>
              }
            />
            <Route
              path="/companies"
              element={
                <Guard path="/companies">
                  <CompaniesPage />
                </Guard>
              }
            />
            <Route
              path="/locations"
              element={
                <Guard path="/locations">
                  <LocationsPage />
                </Guard>
              }
            />
            <Route
              path="/vehicles"
              element={
                <Guard path="/vehicles">
                  <VehiclesPage />
                </Guard>
              }
            />
            <Route
              path="/routes"
              element={
                <Guard path="/routes">
                  <RoutesPage />
                </Guard>
              }
            />
            <Route
              path="/fares"
              element={
                <Guard path="/fares">
                  <FaresPage />
                </Guard>
              }
            />
            <Route
              path="/trips"
              element={
                <Guard path="/trips">
                  <TripsPage />
                </Guard>
              }
            />
            <Route
              path="/documents"
              element={
                <Guard path="/documents">
                  <DocumentsPage />
                </Guard>
              }
            />
            <Route
              path="/boarding"
              element={
                <Guard path="/boarding">
                  <BoardingPage />
                </Guard>
              }
            />
            <Route
              path="/staff"
              element={
                <Guard path="/staff">
                  <StaffPage />
                </Guard>
              }
            />
            <Route
              path="/dev"
              element={
                <Guard path="/dev">
                  <DevPage />
                </Guard>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './auth';
import { useLocale } from './i18n';

export default function Layout() {
  const { user, logout } = useAuth();
  const { locale, setLocale } = useLocale();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const showBottomNav = !pathname.startsWith('/book') && pathname !== '/search';
  return (
    <div className="min-h-screen bg-background">
      <header
        className="sticky top-0 z-10 border-b border-border bg-surface/95 backdrop-blur"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div
          className="mx-auto flex max-w-5xl items-center justify-between gap-4 py-3"
          style={{
            paddingLeft: 'max(1rem, env(safe-area-inset-left))',
            paddingRight: 'max(1rem, env(safe-area-inset-right))',
          }}
        >
          <div className="flex items-center gap-3">
            <Link to="/" className="font-semibold text-text">Maralink</Link>
            <Link to="/companies" className="text-sm font-medium text-brand-strong">Companies</Link>
            <Link to="/documents" className="text-sm font-medium text-brand-strong">Documents</Link>
            <Link to="/locations" className="text-sm font-medium text-brand-strong">Locations</Link>
            <Link to="/routes" className="text-sm font-medium text-brand-strong">Routes</Link>
            <Link to="/fares" className="text-sm font-medium text-brand-strong">Fares</Link>
            <Link to="/admin/users" className="text-sm font-medium text-brand-strong">Users</Link>
            {user && <Link to="/bookings" className="text-sm font-medium text-brand-strong">My bookings</Link>}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setLocale(locale === 'en' ? 'sw' : 'en')} className="rounded-pill border border-border px-3 py-1 text-sm">
              {locale === 'en' ? 'SW' : 'EN'}
            </button>
            {user ? <button onClick={() => { logout(); nav('/login'); }} className="rounded-pill bg-brand px-3 py-1 text-white">Logout</button> : <Link to="/login" className="rounded-pill bg-brand px-3 py-1 text-white">Login</Link>}
          </div>
        </div>
      </header>
      <main
        className="mx-auto max-w-5xl py-6"
        style={{
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
          paddingBottom: showBottomNav ? 'max(5.5rem, env(safe-area-inset-bottom))' : 'max(1.5rem, env(safe-area-inset-bottom))',
        }}
      >
        <Outlet />
      </main>
      {showBottomNav && (
        <nav aria-label="Mobile primary navigation" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 gap-1 border-t border-border bg-surface/95 px-2 py-2 backdrop-blur tablet:hidden" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
          <Link to="/" className="flex min-h-[44px] flex-col items-center justify-center rounded-medium text-caption text-muted hover:text-text">Home</Link>
          <Link to="/search" className="flex min-h-[44px] flex-col items-center justify-center rounded-medium text-caption text-muted hover:text-text">Search</Link>
          <Link to="/bookings" className="flex min-h-[44px] flex-col items-center justify-center rounded-medium text-caption text-muted hover:text-text">Bookings</Link>
          <Link to="/login" className="flex min-h-[44px] flex-col items-center justify-center rounded-medium text-caption text-muted hover:text-text">Profile</Link>
        </nav>
      )}
    </div>
  );
}
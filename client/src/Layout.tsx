import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from './auth';
import { useLocale } from './i18n';

export default function Layout() {
  const { user, logout } = useAuth();
  const { locale, setLocale } = useLocale();
  const nav = useNavigate();
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link to="/" className="font-semibold text-text">Maralink</Link>
            <Link to="/search" className="text-sm font-medium text-brand-strong">Find a bus</Link>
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
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
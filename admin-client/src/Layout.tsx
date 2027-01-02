import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from './auth';
import { useLocale } from './i18n';

export default function Layout() {
  const { user, logout } = useAuth();
  const { locale, setLocale } = useLocale();
  const nav = useNavigate();
  const role = user?.role;
  const perms = new Set<string>(user?.permissions ?? []);

  const links: Array<[string, string]> = [];
  if (role === 'ADMINISTRATOR' || perms.has('staff:read') || perms.has('user:read')) links.push(['Users', '/admin/users']);
  if (role === 'OPERATIONS' || perms.has('fleet:read')) links.push(['Vehicles', '/vehicles'], ['Trips', '/trips']);
  if (role === 'OPERATIONS' || perms.has('route:approve') || perms.has('route:propose')) links.push(['Routes', '/routes']);
  if (role === 'OPERATIONS' || perms.has('fare:approve') || perms.has('fare:propose')) links.push(['Fares', '/fares']);
  if (role === 'OPERATIONS' || perms.has('location:manage') || perms.has('stop:manage')) links.push(['Locations', '/locations']);
  if (role === 'ADMINISTRATOR' || perms.has('company_document:read')) links.push(['Documents', '/documents']);
  if (role === 'ADMINISTRATOR' || perms.has('staff:read')) links.push(['Staff', '/staff']);
  if (role === 'FINANCE' || perms.has('reconciliation:read')) links.push(['Reconciliation', '/reconciliation']);
  if (role === 'ADMINISTRATOR' || perms.has('system:read')) links.push(['Companies', '/companies']);

  // de-dupe by path
  const seen = new Set<string>();
  const navLinks = links.filter(([, to]) => (seen.has(to) ? false : (seen.add(to), true)));

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-surface/95 backdrop-blur" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3" style={{ paddingLeft: 'max(1rem, env(safe-area-inset-left))', paddingRight: 'max(1rem, env(safe-area-inset-right))' }}>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <Link to="/" className="font-semibold text-text">Maralink</Link>
            <nav aria-label="Admin navigation" className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {navLinks.map(([label, to]) => (
                <Link key={to} to={to} className="text-sm font-medium text-brand-strong">{label}</Link>
              ))}
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-xs text-muted">{role ?? ''}</span>
            <button onClick={() => setLocale(locale === 'en' ? 'sw' : 'en')} className="rounded-pill border border-border px-3 py-1 text-sm">{locale === 'en' ? 'SW' : 'EN'}</button>
            {user ? (
              <button onClick={() => { logout(); nav('/login'); }} className="rounded-pill bg-brand px-3 py-1 text-white">Logout</button>
            ) : (
              <Link to="/login" className="rounded-pill bg-brand px-3 py-1 text-white">Login</Link>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl py-6" style={{ paddingLeft: 'max(1rem, env(safe-area-inset-left))', paddingRight: 'max(1rem, env(safe-area-inset-right))', paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
        <Outlet />
      </main>
    </div>
  );
}

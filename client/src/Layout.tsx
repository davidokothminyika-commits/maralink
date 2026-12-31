import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from './auth';
import { useLocale } from './i18n';
import {
  canSeeBoarding,
  canSeeCompanyPage,
  canSeeDevTools,
  canSeeDocuments,
  canSeeFares,
  canSeeRoutes,
  canSeeStaff,
  canSeeTrips,
  canSeeVehicles,
  canUseWorkArea,
  defaultWorkspace,
  isBoardingOnlyWorker,
  isUnapprovedOperator,
  type Workspace,
} from './access';

const WORKSPACE_KEY = 'maralink.workspace';

function readWorkspace(): Workspace | null {
  const v = localStorage.getItem(WORKSPACE_KEY);
  return v === 'travel' || v === 'work' ? v : null;
}

function writeWorkspace(v: Workspace) {
  localStorage.setItem(WORKSPACE_KEY, v);
}

export function useWorkspace() {
  const { user } = useAuth();
  const [workspace, setWorkspaceState] = useState<Workspace>(
    () => readWorkspace() ?? defaultWorkspace(user),
  );

  useEffect(() => {
    const stored = readWorkspace();
    setWorkspaceState(stored ?? defaultWorkspace(user));
  }, [user?.userId, user?.role, user?.companyId, user?.company?.status]);

  useEffect(() => {
    if (workspace === 'work' && !canUseWorkArea(user)) {
      setWorkspaceState('travel');
      writeWorkspace('travel');
    }
  }, [workspace, user]);

  function setWorkspace(v: Workspace) {
    setWorkspaceState(v);
    writeWorkspace(v);
  }

  return { workspace, setWorkspace };
}

export default function Layout() {
  const { user, logout } = useAuth();
  const { locale, setLocale } = useLocale();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const { workspace, setWorkspace } = useWorkspace();

  const workLinks = useMemo(() => {
    const links: Array<{ to: string; label: string; show: boolean }> = [
      {
        to: '/companies',
        label: isUnapprovedOperator(user) ? 'Onboarding' : 'Company',
        show: canSeeCompanyPage(user),
      },
      {
        to: '/documents',
        label: 'Documents',
        show: canSeeDocuments(user) && !isBoardingOnlyWorker(user),
      },
      { to: '/vehicles', label: 'Vehicles', show: canSeeVehicles(user) },
      { to: '/routes', label: 'Routes', show: canSeeRoutes(user) },
      { to: '/fares', label: 'Fares', show: canSeeFares(user) },
      { to: '/trips', label: 'Trips', show: canSeeTrips(user) },
      { to: '/staff', label: 'Staff', show: canSeeStaff(user) },
      { to: '/boarding', label: 'Boarding', show: canSeeBoarding(user) },
      { to: '/dev', label: 'Dev tools', show: canSeeDevTools() },
    ];
    return links.filter((l) => l.show);
  }, [user]);

  const showWorkSwitch = !!user && canUseWorkArea(user);
  const activeWork = workspace === 'work' && showWorkSwitch;
  const showBottomNav = !pathname.startsWith('/book') && pathname !== '/search';

  function goWorkspace(next: Workspace) {
    setWorkspace(next);
    if (next === 'work') {
      if (isUnapprovedOperator(user)) nav('/companies');
      else if (canSeeBoarding(user) && workLinks.length > 0 && workLinks[0]?.to === '/boarding')
        nav('/boarding');
      else if (canSeeCompanyPage(user)) nav('/companies');
      else if (canSeeBoarding(user)) nav('/boarding');
      else nav('/');
    } else {
      nav('/search');
    }
  }

  const homeTo = user ? (activeWork ? (workLinks[0]?.to ?? '/') : '/search') : '/search';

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
            <Link to={homeTo} className="font-semibold text-text">
              Maralink
            </Link>
            {!activeWork && (
              <Link to="/search" className="text-sm font-medium text-brand-strong">
                Find a bus
              </Link>
            )}
            {user && !activeWork && (
              <Link to="/bookings" className="text-sm font-medium text-brand-strong">
                My bookings
              </Link>
            )}
            {activeWork &&
              workLinks.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  className={({ isActive }) =>
                    `text-sm font-medium ${isActive ? 'text-brand-strong' : 'text-muted hover:text-text'}`
                  }
                >
                  {l.label}
                </NavLink>
              ))}
          </div>
          <div className="flex items-center gap-2">
            {showWorkSwitch && (
              <div
                className="flex rounded-pill border border-border p-0.5 text-sm"
                aria-label="Workspace switch"
              >
                <button
                  type="button"
                  onClick={() => goWorkspace('travel')}
                  className={`rounded-pill px-3 py-1 ${!activeWork ? 'bg-brand text-white' : 'text-muted'}`}
                >
                  Travel
                </button>
                <button
                  type="button"
                  onClick={() => goWorkspace('work')}
                  className={`rounded-pill px-3 py-1 ${activeWork ? 'bg-brand text-white' : 'text-muted'}`}
                >
                  Work
                </button>
              </div>
            )}
            <select
              className="rounded-pill border border-border bg-surface px-2 py-1 text-sm"
              value={locale}
              onChange={(e) => setLocale(e.target.value as 'en' | 'sw')}
              aria-label="Language"
            >
              <option value="en">EN</option>
              <option value="sw">SW</option>
            </select>
            {user ? (
              <button
                className="text-sm text-muted hover:text-text"
                onClick={() => {
                  logout();
                  nav('/login', { replace: true });
                }}
              >
                Logout
              </button>
            ) : (
              <Link className="text-sm text-muted hover:text-text" to="/login">
                Login
              </Link>
            )}
          </div>
        </div>
      </header>
      <main
        className="mx-auto max-w-5xl py-6"
        style={{
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
          paddingBottom: showBottomNav
            ? 'calc(5rem + env(safe-area-inset-bottom))'
            : 'calc(1.5rem + env(safe-area-inset-bottom))',
        }}
      >
        <Outlet />
      </main>

      {showBottomNav ? (
        <nav
          className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/95 backdrop-blur"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          aria-label="Primary"
        >
          <div
            className="mx-auto flex max-w-5xl items-center justify-around py-2"
            style={{
              paddingLeft: 'max(1rem, env(safe-area-inset-left))',
              paddingRight: 'max(1rem, env(safe-area-inset-right))',
            }}
          >
            <Link
              to={activeWork ? (workLinks[0]?.to ?? '/') : '/'}
              className="px-3 py-2 text-sm font-medium text-muted hover:text-text"
            >
              Home
            </Link>
            <Link
              to="/search"
              className="rounded-pill bg-brand px-4 py-2 text-sm font-semibold text-white"
            >
              Search
            </Link>
            {user ? (
              <Link
                to="/bookings"
                className="px-3 py-2 text-sm font-medium text-muted hover:text-text"
              >
                Bookings
              </Link>
            ) : (
              <Link
                to="/login"
                className="px-3 py-2 text-sm font-medium text-muted hover:text-text"
              >
                Login
              </Link>
            )}
          </div>
        </nav>
      ) : null}
    </div>
  );
}

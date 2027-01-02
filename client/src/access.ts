export type AppUser = {
  userId?: string;
  id?: string;
  phone?: string | null;
  role?: string;
  permissions?: string[];
  companyId?: string | null;
  company?: {
    id: string;
    name?: string;
    status?: string;
    isMaralink?: boolean;
  } | null;
};

export type Workspace = 'travel' | 'work';

export function hasPermission(user: AppUser | null | undefined, permission: string): boolean {
  return !!user?.permissions?.includes(permission);
}

export function hasAnyPermission(user: AppUser | null | undefined, permissions: string[]): boolean {
  return permissions.some((p) => hasPermission(user, p));
}

export function isCompanyApproved(user: AppUser | null | undefined): boolean {
  return user?.company?.status === 'APPROVED';
}

export function hasCompany(user: AppUser | null | undefined): boolean {
  return !!user?.companyId || !!user?.company?.id;
}

export function isUnapprovedOperator(user: AppUser | null | undefined): boolean {
  // Company exists but is not approved (DRAFT/SUBMITTED/SUSPENDED/REJECTED) => onboarding/status only for work area.
  if (!hasCompany(user)) return false;
  if (isCompanyApproved(user)) return false;
  if (user?.company?.isMaralink) return false;
  return hasAnyPermission(user, [
    'operator:read',
    'operator:write',
    'company_document:read',
    'company_document:write',
    'boarding:scan',
    'boarding:manifest:read',
  ]);
}

export function canUseWorkArea(user: AppUser | null | undefined): boolean {
  if (!user) return false;
  return hasAnyPermission(user, [
    'operator:read',
    'operator:write',
    'company_document:read',
    'fleet:read',
    'fleet:write',
    'route:propose',
    'fare:propose',
    'trip:manage',
    'staff:read',
    'staff:write',
    'boarding:scan',
    'boarding:manifest:read',
  ]);
}

export function isBoardingOnlyWorker(user: AppUser | null | undefined): boolean {
  // Boarding staff: boarding + travel, no company/staff/fleet/route/fare/trip management.
  return (
    hasPermission(user, 'boarding:scan') &&
    !hasPermission(user, 'operator:write') &&
    !hasPermission(user, 'fleet:write') &&
    !hasPermission(user, 'route:propose') &&
    !hasPermission(user, 'fare:propose') &&
    !hasPermission(user, 'trip:manage') &&
    !hasPermission(user, 'staff:write')
  );
}

export function defaultWorkspace(user: AppUser | null | undefined): Workspace {
  if (!user) return 'travel';
  if (isUnapprovedOperator(user)) return 'work'; // land on onboarding/status
  if (isBoardingOnlyWorker(user)) return 'work';
  // Operator/staff with work permissions default to work on login; they can switch to travel.
  if (canUseWorkArea(user)) return 'work';
  return 'travel';
}

export function homePathForUser(user: AppUser | null | undefined): string {
  if (!user) return '/search';
  if (isUnapprovedOperator(user)) return '/companies';
  if (isBoardingOnlyWorker(user)) return '/boarding';
  if (hasPermission(user, 'boarding:scan') && !canSeeCompanyPage(user) && !canUseWorkArea(user))
    return '/boarding';
  if (canUseWorkArea(user) && !isBoardingOnlyWorker(user)) return '/companies';
  return '/search';
}

export function canRegisterCompany(user: AppUser | null | undefined): boolean {
  // Passenger (no operator/company role) gets a small link to register a bus company.
  if (!user) return false;
  if (hasCompany(user)) return false;
  // Only plain users (no work permissions) see the register-company CTA.
  if (canUseWorkArea(user)) return false;
  return true;
}

export function canSeeCompanyPage(user: AppUser | null | undefined): boolean {
  if (!user) return false;
  if (canRegisterCompany(user)) return true; // show onboarding entry point
  if (isBoardingOnlyWorker(user)) return false;
  if (isUnapprovedOperator(user))
    return hasAnyPermission(user, [
      'operator:read',
      'operator:write',
      'company_document:read',
      'company_document:write',
    ]);
  return hasAnyPermission(user, ['operator:read', 'operator:write']);
}

export function canSeeDocuments(user: AppUser | null | undefined): boolean {
  return hasPermission(user, 'company_document:read');
}

export function canSeeVehicles(user: AppUser | null | undefined): boolean {
  return !isUnapprovedOperator(user) && hasAnyPermission(user, ['fleet:read', 'fleet:write']);
}

export function canSeeRoutes(user: AppUser | null | undefined): boolean {
  return !isUnapprovedOperator(user) && hasAnyPermission(user, ['route:propose', 'route:approve']);
}

export function canSeeFares(user: AppUser | null | undefined): boolean {
  return !isUnapprovedOperator(user) && hasAnyPermission(user, ['fare:propose', 'fare:approve']);
}

export function canSeeTrips(user: AppUser | null | undefined): boolean {
  return !isUnapprovedOperator(user) && hasPermission(user, 'trip:manage');
}

export function canSeeStaff(user: AppUser | null | undefined): boolean {
  // S4: ADMINISTRATOR manages staff; OPERATIONS manages trip assignments (shown on staff page).
  return !isUnapprovedOperator(user) && hasAnyPermission(user, ['staff:read', 'staff:write', 'trip:assign']);
}

export function canSeeBoarding(user: AppUser | null | undefined): boolean {
  return (
    !isUnapprovedOperator(user) &&
    hasAnyPermission(user, ['boarding:scan', 'boarding:manifest:read'])
  );
}

export function canSeeDevTools(): boolean {
  return import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEV_TOOLS === 'true';
}

export function canAccessPath(user: AppUser | null | undefined, path: string): boolean {
  // Public
  if (path === '/login') return true;
  if (path === '/search') return true;
  if (path === '/') return !!user; // home/dashboard is for authenticated users; guests use /search
  if (path === '/dev') return canSeeDevTools();

  // Travel (authenticated passenger features) - allowed even for unapproved operators.
  if (path === '/book' || path === '/payment') return !!user;
  if (path === '/bookings' || path.startsWith('/bookings/')) return !!user;

  // Work / onboarding
  if (path === '/companies') {
    if (!user) return false;
    if (isUnapprovedOperator(user)) return true;
    return canSeeCompanyPage(user) || canRegisterCompany(user);
  }
  if (path === '/documents') return !!user && canSeeDocuments(user);
  if (path === '/vehicles') return !!user && canSeeVehicles(user);
  if (path === '/routes') return !!user && canSeeRoutes(user);
  if (path === '/fares') return !!user && canSeeFares(user);
  if (path === '/trips') return !!user && canSeeTrips(user);
  if (path === '/staff') return !!user && canSeeStaff(user);
  if (path === '/boarding') return !!user && canSeeBoarding(user);

  return false;
}

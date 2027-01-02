import type { PrismaClient } from '@prisma/client';

/**
 * Idempotent seed for system roles and permissions.
 *
 * This is called once at startup (when authorized) to ensure the system has
 * the baseline roles and permissions it needs. It is safe to call repeatedly;
 * existing records are not modified.
 *
 * Roles and permissions are the authorization backbone. Protected operations
 * check for specific permissions, not role names. This makes it possible to
 * change role composition later without rewriting authorization checks.
 *
 * IMPORTANT: Permission names are part of the authorization contract. Once a
 * permission is used in production code, it should not be renamed or removed
 * without a reviewed migration plan. This seed also removes stale permissions
 * from system roles so existing databases stay aligned with the approved role
 * contract.
 */

export const SYSTEM_ROLES_AND_PERMISSIONS = [
  // Base role for authenticated passengers.
  {
    name: 'USER',
    label: 'User',
    system: true,
    permissions: [],
  },
  // Administrator: staff and settings administration (merged ADMINISTRATOR + ADMIN).
  {
    name: 'ADMINISTRATOR',
    label: 'Administrator',
    system: true,
    permissions: [
      'staff:read',
      'staff:write',
      'user:read',
      'user:write',
      'system:read',
      'system:write',
      'company_document:read',
      'company_document:write',
    ],
  },
  // Operations: buses, routes, trips, fares, locations/stops, manifests.
  {
    name: 'OPERATIONS',
    label: 'Operations',
    system: true,
    permissions: [
      'fleet:read',
      'fleet:write',
      'route:propose',
      'route:approve',
      'fare:propose',
      'fare:approve',
      'trip:manage',
      'trip:assign',
      'location:manage',
      'stop:manage',
      'boarding:manifest:issue',
      'boarding:manifest:handover',
      'boarding:manifest:read',
      'boarding:conflict:resolve',
      'trip:read',
    ],
  },
  // Finance: payments, reconciliation, refunds. No fare/route/fleet edit permissions.
  {
    name: 'FINANCE',
    label: 'Finance',
    system: true,
    permissions: [
      'payment:read',
      'payment:write',
      'refund:request',
      'refund:approve',
      'reconciliation:read',
    ],
  },
  // Boarding: scanning, ticket verification, manifest reading only.
  {
    name: 'BOARDING',
    label: 'Boarding',
    system: true,
    permissions: [
      'boarding:scan',
      'ticket:verify',
      'boarding:manifest:read',
    ],
  },
] as const;

// Legacy role names mapped during explicit migration command only.
// OPERATOR_STAFF is intentionally NOT auto-mapped (manual assignment required).
export const LEGACY_ROLE_MAP: Record<string, string | null> = {
  MARALINK_ADMIN: 'ADMINISTRATOR',
  ADMIN: 'ADMINISTRATOR',
  OPERATOR_ADMIN: 'OPERATIONS',
  BOARDING_STAFF: 'BOARDING',
  OPERATOR_STAFF: null,
};

export type LegacyRoleMigrationRow = {
  userId: string;
  phone: string | null;
  fromRole: string;
  toRole: string | null;
  action: 'MAP' | 'NO_ROLE_ASSIGNMENT_NEEDED';
  active: boolean;
  companyId: string | null;
};

/**
 * S4 role migration (explicit command only; NOT run at startup).
 * - MARALINK_ADMIN/ADMIN -> ADMINISTRATOR
 * - OPERATOR_ADMIN -> OPERATIONS
 * - BOARDING_STAFF -> BOARDING
 * - OPERATOR_STAFF -> NO automatic mapping (give no staff role; list for manual assignment)
 */
export async function migrateLegacyRoleNames(
  prisma: PrismaClient,
  opts: { apply: boolean },
): Promise<{ dryRun: boolean; rows: LegacyRoleMigrationRow[]; applied: number }> {
  const mapping: Record<string, string | null> = {
    MARALINK_ADMIN: 'ADMINISTRATOR',
    ADMIN: 'ADMINISTRATOR',
    OPERATOR_ADMIN: 'OPERATIONS',
    BOARDING_STAFF: 'BOARDING',
    OPERATOR_STAFF: null,
  };

  const rows: LegacyRoleMigrationRow[] = [];
  let applied = 0;

  for (const [fromName, toName] of Object.entries(mapping)) {
    const fromRole = await prisma.role.findUnique({ where: { name: fromName } });
    if (!fromRole) continue;
    const assignments = await prisma.staffAssignment.findMany({
      where: { roleId: fromRole.id },
      include: { user: { select: { phone: true } } },
    });

    for (const a of assignments) {
      const row: LegacyRoleMigrationRow = {
        userId: a.userId,
        phone: a.user.phone ?? null,
        fromRole: fromName,
        toRole: toName,
        action: toName ? 'MAP' : 'NO_ROLE_ASSIGNMENT_NEEDED',
        active: a.active,
        companyId: a.companyId ?? null,
      };
      rows.push(row);

      if (!opts.apply) continue;

      if (!toName) {
        // OPERATOR_STAFF: remove legacy staff assignment (no automatic Boarding mapping).
        await prisma.staffAssignment.delete({ where: { id: a.id } }).catch(() => undefined);
        await prisma.session.updateMany({ where: { userId: a.userId, role: fromName }, data: { role: 'USER' } });
        applied += 1;
        continue;
      }

      const toRole = await prisma.role.findUnique({ where: { name: toName } });
      if (!toRole) continue;
      const existing = await prisma.staffAssignment.findFirst({
        where: { userId: a.userId, companyId: a.companyId, roleId: toRole.id, officeId: a.officeId },
      });
      if (existing) {
        await prisma.staffAssignment.update({
          where: { id: existing.id },
          data: { active: existing.active || a.active },
        });
        await prisma.staffAssignment.delete({ where: { id: a.id } }).catch(() => undefined);
      } else {
        await prisma.staffAssignment.update({ where: { id: a.id }, data: { roleId: toRole.id } });
      }
      await prisma.session.updateMany({ where: { role: fromName }, data: { role: toName } });
      applied += 1;
    }
  }

  return { dryRun: !opts.apply, rows, applied };
}

export async function seedRolesAndPermissions(prisma: PrismaClient): Promise<void> {
  // Fetch all existing permissions so we can look up by name.
  const existingPermissions = await prisma.permission.findMany({
    select: { name: true, id: true },
  });
  const permissionMap = new Map(existingPermissions.map((p) => [p.name, p.id]));

  for (const roleDef of SYSTEM_ROLES_AND_PERMISSIONS) {
    const role = await prisma.role.upsert({
      where: { name: roleDef.name },
      update: {},
      create: {
        name: roleDef.name,
        label: roleDef.label,
        system: roleDef.system,
      },
    });

    const existingRolePermissions = await prisma.rolePermission.findMany({
      where: { roleId: role.id },
      select: { permissionId: true, permission: { select: { name: true } } },
    });
    const rolePermissionIds = new Set(existingRolePermissions.map((rp) => rp.permissionId));
    const desiredNames = new Set<string>(roleDef.permissions);

    // Add missing permissions for this role.
    for (const permissionName of roleDef.permissions) {
      let permissionId = permissionMap.get(permissionName);

      if (!permissionId) {
        // Permission does not exist yet; create it.
        const permission = await prisma.permission.create({
          data: { name: permissionName },
        });
        permissionId = permission.id;
        permissionMap.set(permissionName, permissionId);
      }

      if (!rolePermissionIds.has(permissionId)) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId } },
          update: {},
          create: { roleId: role.id, permissionId },
        });
      }
    }

    // Remove permissions no longer in the system definition for this system role.
    // This keeps existing databases aligned with the approved role contract.
    const stale = existingRolePermissions.filter((rp) => !desiredNames.has(rp.permission.name));
    if (stale.length > 0) {
      await prisma.rolePermission.deleteMany({
        where: {
          roleId: role.id,
          permissionId: { in: stale.map((rp) => rp.permissionId) },
        },
      });
    }
  }
}



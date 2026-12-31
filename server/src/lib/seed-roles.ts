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
  // User role: base role for authenticated passengers/staff.
  {
    name: 'USER',
    label: 'User',
    system: true,
    permissions: [],
  },
  // Operator administrator: manages an operator's own company, staff, fleet,
  // routes, fares, and trips (within their operator scope).
  {
    name: 'OPERATOR_ADMIN',
    label: 'Operator Administrator',
    system: true,
    permissions: [
      'operator:read',
      'operator:write',
      'staff:read',
      'staff:write',
      'fleet:read',
      'fleet:write',
      'route:propose',
      'fare:propose',
      'trip:manage',
      'boarding:scan',
      'boarding:manifest:issue',
      'boarding:handover',
      'boarding:conflict:resolve',
      'ticket:verify',
      'trip:assign',
      'company_document:read',
      'company_document:write',
    ],
  },
  // Boarding staff: scans/boards tickets for assigned trips.
  {
    name: 'BOARDING_STAFF',
    label: 'Boarding Staff',
    system: true,
    permissions: ['operator:read', 'boarding:scan', 'boarding:manifest:read', 'ticket:verify'],
  },
  // Operator staff: performs day-to-day operator operations such as boarding
  // and ticket verification within their operator scope.
  {
    name: 'OPERATOR_STAFF',
    label: 'Operator Staff',
    system: true,
    permissions: ['operator:read', 'boarding:verify', 'ticket:verify'],
  },
  // Maralink system administrator: approves operators, routes, fares, and
  // performs platform-wide administrative actions.
  {
    name: 'MARALINK_ADMIN',
    label: 'Maralink Administrator',
    system: true,
    permissions: [
      'system:read',
      'system:write',
      'operator:read',
      'operator:approve',
      'fleet:read',
      'route:approve',
      'fare:approve',
      'user:read',
      'user:write',
      'location:manage',
      'stop:manage',
      'boarding:read',
      'company_document:read',
    ],
  },
] as const;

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

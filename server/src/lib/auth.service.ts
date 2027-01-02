import { prisma } from './prisma';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import { signAccessToken, verifyAccessToken } from './token';
import { createSessionService } from './session-service';
import type { SessionRecord, SessionService } from './session-service';

/**
 * Authentication service.
 *
 * Issues short-lived access tokens and persistent refresh tokens backed by the
 * session/refresh-token database tables. Refresh tokens are hashed, rotated on
 * use, and the whole family is revoked if a reused token is detected.
 *
 * Access token contents are a configuration decision. We issue a minimal payload
 * sufficient for authorization and audit, and we do not put sensitive data or OTPs
 * inside tokens.
 */

export interface CreateAccessTokenInput {
  userId: string;
  role: string;
  companyId?: string;
  officeId?: string;
  tripId?: string;
  /** Short-lived lifetime expression accepted by jose (for example "15m"). */
  lifetime: string;
  secret: Buffer;
}

export interface IssuedAuthCredentials {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  expiresAt: Date;
}

export interface LoginInput {
  userId: string;
  phone: string;
  code: string;
  requestId?: string;
  companyId?: string;
  officeId?: string;
}

export interface LoginResult {
  credentials: IssuedAuthCredentials;
  user: SessionRecord;
  role: string;
  /** Permissions granted through the role, for convenience in authorization checks. */
  permissions: string[];
}

export interface RoleGrant {
  role: string;
  permissions: string[];
}

/**
 * Resolve the role and permission set to issue for a session.
 *
 * We read the role directly from the session record as created by the login flow,
 * but we also allow resolving permissions from the Role/Permission tables here so
 * authorization logic can check permissions without hardcoding role names.
 */
export async function resolveRoleAndPermissions(roleName: string): Promise<RoleGrant> {
  const role = await prisma.role.findUnique({
    where: { name: roleName },
    include: {
      permissions: {
        include: {
          permission: true,
        },
      },
    },
  });

  if (!role) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Role not found', 404);
  }

  return {
    role: role.name,
    permissions: role.permissions.map((rp) => rp.permission.name),
  };
}

export async function resolvePermissionsForRole(roleName: string): Promise<ReadonlyArray<string>> {
  const { permissions } = await resolveRoleAndPermissions(roleName);
  return permissions;
}

export function hasPermission(permissions: readonly string[], permission: string): boolean {
  return permissions.includes(permission);
}

export interface AuthService {
  /**
   * Issue credentials for a verified phone.
   *
   * This creates a session row, issues an access token and a refresh token, and
   * returns the session record plus credentials. The refresh token value is returned
   * once and must be stored by the client; we store only its hash.
   */
  issueCredentialsForPhone(
    input: LoginInput,
    roleGrant: RoleGrant,
    secret: Buffer,
    options?: { isAdmin?: boolean; accessTokenLifetime?: string; totpVerifiedAt?: Date },
  ): Promise<IssuedAuthCredentials>;

  /**
   * Verify an access token and return the session/role/permission context.
   */
  verifyAccessToken(token: string, secret: Buffer): Promise<SessionContext | null>;

  /**
   * Refresh credentials using a valid refresh token.
   */
  refresh(token: string, secret: Buffer): Promise<IssuedAuthCredentials | null>;

  /**
   * Build a role grant from a session record.
   */
  buildRoleGrant(session: SessionRecord): Promise<RoleGrant>;
}

export interface SessionContext {
  userId: string;
  sessionId: string;
  role: string;
  companyId?: string;
  officeId?: string;
  tripId?: string;
  revoked: boolean;
  isAdmin: boolean;
  totpVerifiedAt?: Date;
  permissions: readonly string[];
}

export function createAuthService(
  sessionService: SessionService = createSessionService(),
): AuthService {
  return {
    async issueCredentialsForPhone(input, roleGrant, secret, options = {}) {
      const session = await sessionService.createSession(
        input.userId,
        roleGrant.role,
        input.companyId,
        input.officeId,
        undefined,
        options.isAdmin ?? false,
        options.totpVerifiedAt,
      );

      const credentials = await sessionService.rotateRefreshToken(session.id, secret);

      const accessToken = await signAccessToken(
        {
          sub: input.userId,
          sid: session.id,
          role: roleGrant.role,
          companyId: session.companyId,
          officeId: session.officeId,
          tripId: session.tripId,
        },
        secret,
        options.accessTokenLifetime ?? '15m',
      );

      return {
        accessToken,
        refreshToken: credentials.tokenValue,
        sessionId: session.id,
        expiresAt: credentials.expiresAt,
      };
    },

    async verifyAccessToken(token, secret) {
      const payload = await verifyAccessToken(token, secret);
      if (!payload) {
        return null;
      }

      const sessionId = payload.sid ?? payload.sub;
      const session = await sessionService.findSession(sessionId);
      if (!session) {
        return null;
      }

      const permissions = await sessionService.getPermissionsForRole(session.role);

      return {
        userId: session.userId,
        sessionId: session.id,
        role: session.role,
        companyId: session.companyId,
        officeId: session.officeId,
        tripId: session.tripId,
        revoked: session.revoked,
        isAdmin: session.isAdmin,
        permissions,
      };
    },

    async refresh(refreshTokenValue, secret) {
      const session = await sessionService.findSessionByRefreshToken(refreshTokenValue, secret);
      if (!session) {
        return null;
      }

      const credentials = await sessionService.rotateRefreshToken(session.id, secret);

      const accessToken = await signAccessToken(
        {
          sub: session.userId,
          sid: session.id,
          role: session.role,
          companyId: session.companyId,
          officeId: session.officeId,
          tripId: session.tripId,
        },
        secret,
        session.isAdmin ? '5m' : '15m',
      );

      return {
        accessToken,
        refreshToken: credentials.tokenValue,
        sessionId: session.id,
        expiresAt: credentials.expiresAt,
      };
    },

    async buildRoleGrant(session) {
      const roleGrant = await resolveRoleAndPermissions(session.role);
      return roleGrant;
    },
  };
}

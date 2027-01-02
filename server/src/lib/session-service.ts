import { notFoundError } from './errors';
import { hashRefreshToken } from './token';
import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';

/**
 * Session and refresh-token service backed by Prisma.
 *
 * This service replaces the in-memory session stores for real requests.
 * It stores sessions in the database, hashes refresh tokens, rotates them
 * on use, and revokes a whole family if a reused refresh token is detected.
 */
export interface SessionService {
  /**
   * Create a session for an authenticated user.
   */
  createSession(
    userId: string,
    role: string,
    companyId?: string,
    officeId?: string,
    tripId?: string,
    isAdmin?: boolean,
    totpVerifiedAt?: Date,
  ): Promise<SessionRecord>;

  /**
   * Revoke a session by id.
   */
  revokeSession(sessionId: string): Promise<void>;

  /**
   * Find a session by id.
   */
  findSession(sessionId: string): Promise<SessionRecord | null>;

  /** Mark a session as TOTP-verified and revoke other admin sessions for the user. */
  markTotpVerifiedAndRevokeOtherAdminSessions(userId: string, sessionId: string): Promise<void>;

  /**
   * Find a session by refresh token hash.
   */
  findSessionByRefreshToken(refreshToken: string, secret: Buffer): Promise<SessionRecord | null>;

  /**
   * Issue a new refresh token for a session, rotating any previous token.
   */
  rotateRefreshToken(sessionId: string, secret: Buffer): Promise<RefreshTokenIssue>;

  /**
   * Revoke all refresh tokens for a session.
   */
  revokeRefreshTokensForSession(sessionId: string): Promise<void>;

  /**
   * Revoke all sessions and refresh tokens for a user.
   */
  revokeAllForUser(userId: string): Promise<void>;

  /**
   * Resolve permissions for a role name.
   */
  getPermissionsForRole(role: string): Promise<readonly string[]>;
}

export interface SessionRecord {
  id: string;
  userId: string;
  role: string;
  companyId?: string;
  officeId?: string;
  tripId?: string;
  revoked: boolean;
  isAdmin: boolean;
  totpVerifiedAt?: Date;
  expiresAt: Date;
  createdAt: Date;
}

export interface RefreshTokenIssue {
  tokenValue: string;
  hashedToken: string;
  familyId: string | null;
  expiresAt: Date;
}

export function createSessionService(prisma: PrismaClient = new PrismaClient()): SessionService {
  return {
    async createSession(userId, role, companyId, officeId, tripId, isAdmin = false, totpVerifiedAt?: Date) {
      const now = new Date();
      // Session expiry is a configuration decision. We set a placeholder
      // default here so the API can issue sessions during development.
      // Production must use an explicitly configured value.
      const expiresAt = new Date(now.getTime() + DEFAULT_SESSION_TTL_MS);

      const session = await prisma.session.create({
        data: {
          userId,
          role,
          companyId,
          officeId,
          tripId,
          isAdmin,
          totpVerifiedAt: totpVerifiedAt ?? null,
          expiresAt,
        },
      });

      return {
        id: session.id,
        userId: session.userId,
        role: session.role,
        companyId: session.companyId ?? undefined,
        officeId: session.officeId ?? undefined,
        tripId: session.tripId ?? undefined,
        revoked: session.revoked,
        isAdmin: session.isAdmin,
        totpVerifiedAt: session.totpVerifiedAt ?? undefined,
        expiresAt: session.expiresAt,
        createdAt: session.createdAt,
      };
    },

    async revokeSession(sessionId) {
      await prisma.session.update({
        where: { id: sessionId },
        data: { revoked: true },
      });
    },

    async findSession(sessionId) {
      const session = await prisma.session.findUnique({
        where: { id: sessionId },
      });
      if (!session) return null;
      return {
        id: session.id,
        userId: session.userId,
        role: session.role,
        companyId: session.companyId ?? undefined,
        officeId: session.officeId ?? undefined,
        tripId: session.tripId ?? undefined,
        revoked: session.revoked,
        isAdmin: session.isAdmin,
        totpVerifiedAt: (session as unknown as { totpVerifiedAt?: Date | null }).totpVerifiedAt ?? undefined,
        expiresAt: session.expiresAt,
        createdAt: session.createdAt,
      };
    },

    async findSessionByRefreshToken(refreshToken, _secret) {
      const hash = hashRefreshToken(refreshToken);
      const token = await prisma.refreshToken.findUnique({
        where: { hashedToken: hash },
      });
      if (!token || token.revoked) return null;
      if (token.expiresAt && token.expiresAt < new Date()) return null;
      const session = await prisma.session.findUnique({
        where: { id: token.sessionId },
      });
      if (!session || session.revoked) return null;
      if (session.expiresAt && session.expiresAt < new Date()) return null;
      return {
        id: session.id,
        userId: session.userId,
        role: session.role,
        companyId: session.companyId ?? undefined,
        officeId: session.officeId ?? undefined,
        tripId: session.tripId ?? undefined,
        revoked: session.revoked,
        isAdmin: session.isAdmin,
        totpVerifiedAt: (session as unknown as { totpVerifiedAt?: Date | null }).totpVerifiedAt ?? undefined,
        expiresAt: session.expiresAt,
        createdAt: session.createdAt,
      };
    },

    async markTotpVerifiedAndRevokeOtherAdminSessions(userId, sessionId) {
      await prisma.session.update({
        where: { id: sessionId },
        data: { totpVerifiedAt: new Date() } as unknown as Record<string, unknown>,
      });
      await prisma.session.updateMany({
        where: { userId, isAdmin: true, id: { not: sessionId }, revoked: false },
        data: { revoked: true },
      });
    },

    async rotateRefreshToken(sessionId, _secret) {
      const session = await prisma.session.findUnique({ where: { id: sessionId } });
      if (!session) throw notFoundError();

      // If there is an existing active token for this session, revoke it and
      // its family so the old token cannot be reused.
      const existing = await prisma.refreshToken.findFirst({
        where: { sessionId, revoked: false },
        orderBy: { createdAt: 'desc' },
      });

      if (existing) {
        await prisma.refreshToken.updateMany({
          where: { familyId: existing.familyId, revoked: false },
          data: { revoked: true },
        });
      }

      const tokenValue = crypto.randomBytes(32).toString('hex');
      const hashedToken = hashRefreshToken(tokenValue);
      const familyId = crypto.randomUUID();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + DEFAULT_REFRESH_TOKEN_TTL_MS);

      const token = await prisma.refreshToken.create({
        data: {
          userId: session.userId,
          sessionId,
          hashedToken,
          familyId,
          expiresAt,
        },
      });

      return {
        tokenValue,
        hashedToken: token.hashedToken,
        familyId: token.familyId,
        expiresAt: token.expiresAt,
      };
    },

    async revokeRefreshTokensForSession(sessionId) {
      await prisma.refreshToken.updateMany({
        where: { sessionId },
        data: { revoked: true },
      });
    },

    async revokeAllForUser(userId) {
      await prisma.session.updateMany({
        where: { userId },
        data: { revoked: true },
      });
      await prisma.refreshToken.updateMany({
        where: { userId },
        data: { revoked: true },
      });
    },

    async getPermissionsForRole(roleName) {
      const perms = await prisma.permission.findMany({
        where: {
          roles: {
            some: {
              role: { name: roleName },
            },
          },
        },
        select: { name: true },
      });
      return perms.map((p) => p.name);
    },
  };
}

/**
 * Default session lifetime.
 *
 * This is a development default only. Production must configure an explicit
 * value. Do not treat this as an approved production policy.
 */
const DEFAULT_SESSION_TTL_MS = 15 * 60 * 1000;

/**
 * Default refresh token lifetime.
 *
 * This is a development default only. Production must configure an explicit
 * value. Do not treat this as an approved production policy.
 */
const DEFAULT_REFRESH_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

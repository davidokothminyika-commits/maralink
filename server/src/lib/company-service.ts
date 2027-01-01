import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';
import { assertNotSelfOrCompanyStaff } from './separation-of-duties';

/**
 * Company and office management service.
 *
 * Covers:
 * - Company CRUD with tenant isolation.
 * - Self-propose/submit flow for company owners.
 * - Admin review state machine (MARALINK_ADMIN only).
 * - Booking office CRUD scoped to the company.
 *
 * Tenant isolation rules:
 * - OPERATOR_ADMIN can only manage their own company and its offices.
 * - MARALINK_ADMIN can manage all companies and approve/reject them.
 * - Unauthenticated or unauthorized requests are rejected.
 */

export interface CompanyServiceDeps {
  prisma: PrismaClient;
}

export function createCompanyService(deps: CompanyServiceDeps) {
  return {
    /**
     * Create a new company in DRAFT state.
     *
     * The authenticated user becomes the company's operator administrator
     * (staff assignment with OPERATOR_ADMIN role). Only one draft company
     * per user is allowed.
     */
    async createCompany(
      ctx: SessionContext,
      input: { name: string; legalName?: string; contactEmail?: string; contactPhone?: string },
    ) {
      // Single-company configuration: company creation is disabled.
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        'Company creation is disabled in single-company mode',
        403,
      );
      // Operator records are created only from the operator side.
      if (ctx.role !== 'USER' && ctx.role !== 'OPERATOR_ADMIN') {
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Only operator users can create companies', 403);
      }

      // Separation of duties: a platform admin account cannot also be operator staff.
      const adminAssignment = await deps.prisma.staffAssignment.findFirst({
        where: { userId: ctx.userId, active: true, role: { name: 'MARALINK_ADMIN' } },
        select: { id: true },
      });
      if (adminAssignment) {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          'A platform admin account cannot also be operator staff',
          403,
        );
      }

      // An operator administrator can only have one draft company.
      const existingDraft = await deps.prisma.company.findFirst({
        where: {
          status: 'DRAFT',
          staffAssignments: {
            some: {
              userId: ctx.userId,
              role: { name: 'OPERATOR_ADMIN' },
            },
          },
        },
      });

      if (existingDraft) {
        throw new AppError(ERROR_CODES.CONFLICT, 'You already have a draft company', 409);
      }

      // Create the company.
      const company = await deps.prisma.company.create({
        data: {
          name: input.name,
          legalName: input.legalName,
          contactEmail: input.contactEmail,
          contactPhone: input.contactPhone,
          status: 'DRAFT',
          isMaralink: false,
          createdByUserId: ctx.userId,
          staffAssignments: {
            create: {
              userId: ctx.userId,
              roleId: (
                await deps.prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } })
              ).id,
            },
          },
        },
        include: { staffAssignments: { include: { role: true } } },
      });

      // The creator now owns a company. Reflect that in the current session so
      // the user can continue onboarding without logging out and back in.
      await deps.prisma.session.update({
        where: { id: ctx.sessionId },
        data: { role: 'OPERATOR_ADMIN', companyId: company.id },
      });

      return company;
    },

    /**
     * Submit a draft company for review.
     *
     * Transitions the company from DRAFT to SUBMITTED. Only the company's
     * operator administrator can submit.
     */
    async submitCompany(ctx: SessionContext, companyId: string) {
      const company = await this.getCompanyForUpdate(ctx, companyId);

      if (company.status !== 'DRAFT') {
        throw new AppError(ERROR_CODES.INVALID_STATE, 'Only draft companies can be submitted', 422);
      }

      // Only the company's operator administrator can submit.
      const isOwner = company.staffAssignments.some(
        (sa) => sa.userId === ctx.userId && sa.role?.name === 'OPERATOR_ADMIN',
      );
      if (!isOwner) {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          'Only the company administrator can submit this company',
          403,
        );
      }

      return deps.prisma.company.update({
        where: { id: companyId },
        data: { status: 'SUBMITTED', submittedByUserId: ctx.userId, submittedAt: new Date() },
      });
    },

    /**
     * List companies visible to the authenticated principal.
     *
     * - OPERATOR_ADMIN sees their own company.
     * - MARALINK_ADMIN sees all companies.
     */
    async listCompanies(_ctx: SessionContext) {
      // Single-company configuration: only the Maralink company is visible.
      // Other companies remain in the database as hidden historical data.
      return deps.prisma.company.findMany({
        where: { isMaralink: true },
        orderBy: { createdAt: 'desc' },
      });
    },

    /**
     * Get a company by ID, with tenant isolation.
     */
    async getCompany(ctx: SessionContext, companyId: string) {
      const company = await deps.prisma.company.findUnique({
        where: { id: companyId },
        include: { staffAssignments: { include: { role: true } }, offices: true },
      });

      if (!company) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
      }

      // Single-company configuration: other companies are hidden historical
      // data and must not be accessible.
      if (!company.isMaralink) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
      }

      // Tenant isolation: OPERATOR_ADMIN can only see their own company.
      if (ctx.role === 'OPERATOR_ADMIN') {
        const isOwner = company.staffAssignments.some(
          (sa) => sa.userId === ctx.userId && sa.role?.name === 'OPERATOR_ADMIN',
        );
        if (!isOwner) {
          throw new AppError(ERROR_CODES.FORBIDDEN, 'You do not have access to this company', 403);
        }
      }

      return company;
    },

    /**
     * Update a company's details.
     *
     * Only the company's operator administrator can update (except for
     * Maralink administrative actions, which use separate endpoints).
     */
    async updateCompany(
      ctx: SessionContext,
      companyId: string,
      input: { name?: string; legalName?: string; contactEmail?: string; contactPhone?: string },
    ) {
      const company = await this.getCompanyForUpdate(ctx, companyId);

      if (company.status !== 'DRAFT' && company.status !== 'SUBMITTED') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Company details can only be updated while in DRAFT or SUBMITTED state',
          422,
        );
      }

      // Only the company's operator administrator can update.
      const isOwner = company.staffAssignments.some(
        (sa) => sa.userId === ctx.userId && sa.role?.name === 'OPERATOR_ADMIN',
      );
      if (!isOwner) {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          'Only the company administrator can update this company',
          403,
        );
      }

      return deps.prisma.company.update({
        where: { id: companyId },
        data: input,
      });
    },

    /**
     * Admin review: move a company to UNDER_REVIEW.
     *
     * Only MARALINK_ADMIN can perform this action.
     */
    async startReview(ctx: SessionContext, companyId: string) {
      this.assertMaralinkAdmin(ctx);

      const company = await deps.prisma.company.findUnique({
        where: { id: companyId },
      });

      if (!company) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
      }

      if (company.status !== 'SUBMITTED') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only submitted companies can be put under review',
          422,
        );
      }

      await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
        companyId: company.id,
        createdByUserId: company.createdByUserId,
        submittedByUserId: company.submittedByUserId,
        actionLabel: 'review',
      });

      const updated = await deps.prisma.company.update({
        where: { id: companyId },
        data: { status: 'UNDER_REVIEW', reviewedByUserId: ctx.userId, reviewedAt: new Date() },
      });
      await deps.prisma.auditLog.create({
        data: {
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'company_review_start',
          category: 'company',
          resourceType: 'Company',
          resourceId: companyId,
          companyId,
          summary: `Started review of company ${companyId}`,
        },
      });
      return updated;
    },

    /**
     * Admin review: approve a company.
     *
     * Only MARALINK_ADMIN can perform this action.
     */
    async approveCompany(ctx: SessionContext, companyId: string, reason?: string) {
      this.assertMaralinkAdmin(ctx);

      const company = await deps.prisma.company.findUnique({
        where: { id: companyId },
      });

      if (!company) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
      }

      if (company.status !== 'UNDER_REVIEW') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only companies under review can be approved',
          422,
        );
      }

      await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
        companyId: company.id,
        createdByUserId: company.createdByUserId,
        submittedByUserId: company.submittedByUserId,
        actionLabel: 'approve',
      });

      const updated = await deps.prisma.company.update({
        where: { id: companyId },
        data: {
          status: 'APPROVED',
          reviewedByUserId: ctx.userId,
          reviewedAt: new Date(),
          decisionReason: reason ?? null,
        },
      });
      await deps.prisma.auditLog.create({
        data: {
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'company_approve',
          category: 'company',
          resourceType: 'Company',
          resourceId: companyId,
          companyId,
          summary: `Approved company ${companyId}`,
        },
      });
      return updated;
    },

    /**
     * Admin review: reject a company.
     *
     * Only MARALINK_ADMIN can perform this action.
     */
    async rejectCompany(ctx: SessionContext, companyId: string, reason?: string) {
      this.assertMaralinkAdmin(ctx);

      const company = await deps.prisma.company.findUnique({
        where: { id: companyId },
      });

      if (!company) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
      }

      if (company.status !== 'UNDER_REVIEW') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only companies under review can be rejected',
          422,
        );
      }

      await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
        companyId: company.id,
        createdByUserId: company.createdByUserId,
        submittedByUserId: company.submittedByUserId,
        actionLabel: 'reject',
      });

      const updated = await deps.prisma.company.update({
        where: { id: companyId },
        data: {
          status: 'REJECTED',
          reviewedByUserId: ctx.userId,
          reviewedAt: new Date(),
          decisionReason: reason ?? null,
        },
      });
      await deps.prisma.auditLog.create({
        data: {
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'company_reject',
          category: 'company',
          resourceType: 'Company',
          resourceId: companyId,
          companyId,
          summary: `Rejected company ${companyId}`,
        },
      });
      return updated;
    },

    /**
     * Create a booking office for a company.
     *
     * Only the company's operator administrator can create offices.
     */
    async createOffice(
      ctx: SessionContext,
      companyId: string,
      input: { name: string; location?: string; contactPhone?: string; contactEmail?: string },
    ) {
      const company = await this.getCompanyForUpdate(ctx, companyId);

      // Only the company's operator administrator can create offices.
      const isOwner = company.staffAssignments.some(
        (sa) => sa.userId === ctx.userId && sa.role?.name === 'OPERATOR_ADMIN',
      );
      if (!isOwner) {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          'Only the company administrator can create offices for this company',
          403,
        );
      }

      if (company.status !== 'APPROVED') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Offices can only be created for approved companies',
          422,
        );
      }

      return deps.prisma.bookingOffice.create({
        data: {
          companyId,
          name: input.name,
          location: input.location,
          contactPhone: input.contactPhone,
          contactEmail: input.contactEmail,
        },
      });
    },

    /**
     * List booking offices for a company.
     *
     * Tenant isolation: OPERATOR_ADMIN sees only their company's offices.
     * MARALINK_ADMIN sees all offices (or can be scoped to a company).
     */
    async listOffices(ctx: SessionContext, companyId: string) {
      const company = await this.getCompanyForUpdate(ctx, companyId);

      // Tenant isolation.
      if (ctx.role === 'OPERATOR_ADMIN') {
        const isOwner = company.staffAssignments.some(
          (sa) => sa.userId === ctx.userId && sa.role?.name === 'OPERATOR_ADMIN',
        );
        if (!isOwner) {
          throw new AppError(ERROR_CODES.FORBIDDEN, 'You do not have access to this company', 403);
        }
      }

      return deps.prisma.bookingOffice.findMany({
        where: { companyId },
        orderBy: { createdAt: 'desc' },
      });
    },

    /**
     * Update a booking office.
     *
     * Only the company's operator administrator can update offices.
     */
    async updateOffice(
      ctx: SessionContext,
      companyId: string,
      officeId: string,
      input: {
        name?: string;
        location?: string;
        contactPhone?: string;
        contactEmail?: string;
        active?: boolean;
      },
    ) {
      const company = await this.getCompanyForUpdate(ctx, companyId);

      // Only the company's operator administrator can update offices.
      const isOwner = company.staffAssignments.some(
        (sa) => sa.userId === ctx.userId && sa.role?.name === 'OPERATOR_ADMIN',
      );
      if (!isOwner) {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          'Only the company administrator can update offices for this company',
          403,
        );
      }

      const office = await deps.prisma.bookingOffice.findUnique({
        where: { id: officeId },
      });

      if (!office || office.companyId !== companyId) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Office not found', 404);
      }

      return deps.prisma.bookingOffice.update({
        where: { id: officeId },
        data: input,
      });
    },

    /**
     * Delete a booking office.
     *
     * Only the company's operator administrator can delete offices.
     */
    async deleteOffice(ctx: SessionContext, companyId: string, officeId: string) {
      const company = await this.getCompanyForUpdate(ctx, companyId);

      // Only the company's operator administrator can delete offices.
      const isOwner = company.staffAssignments.some(
        (sa) => sa.userId === ctx.userId && sa.role?.name === 'OPERATOR_ADMIN',
      );
      if (!isOwner) {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          'Only the company administrator can delete offices for this company',
          403,
        );
      }

      const office = await deps.prisma.bookingOffice.findUnique({
        where: { id: officeId },
      });

      if (!office || office.companyId !== companyId) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Office not found', 404);
      }

      await deps.prisma.bookingOffice.delete({ where: { id: officeId } });
      return { deleted: true };
    },

    /**
     * Internal helper: get a company with tenant isolation for update scenarios.
     */
    async getCompanyForUpdate(ctx: SessionContext, companyId: string) {
      const company = await deps.prisma.company.findUnique({
        where: { id: companyId },
        include: { staffAssignments: { include: { role: true } } },
      });

      if (!company) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
      }

      // Tenant isolation: non-admin users can only access their own company.
      if (ctx.role !== 'MARALINK_ADMIN') {
        const isOwner = company.staffAssignments.some((sa) => sa.userId === ctx.userId);
        if (!isOwner) {
          throw new AppError(ERROR_CODES.FORBIDDEN, 'You do not have access to this company', 403);
        }
      }

      return company;
    },

    /**
     * Assert that the principal is a Maralink administrator.
     */
    assertMaralinkAdmin(ctx: SessionContext) {
      if (ctx.role !== 'MARALINK_ADMIN') {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          'Only Maralink administrators can perform this action',
          403,
        );
      }
    },
  };
}

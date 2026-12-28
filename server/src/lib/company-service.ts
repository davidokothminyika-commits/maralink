import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';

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
      if (ctx.role !== 'USER' && ctx.role !== 'OPERATOR_ADMIN' && ctx.role !== 'MARALINK_ADMIN') {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          'Only operator administrators or Maralink administrators can create companies',
          403,
        );
      }

      // An operator administrator can only have one draft company.
      if (ctx.role === 'OPERATOR_ADMIN' || ctx.role === 'USER') {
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
          throw new AppError(
            ERROR_CODES.CONFLICT,
            'You already have a draft company',
            409,
          );
        }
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
          staffAssignments: {
            create: {
              userId: ctx.userId,
              roleId: (await deps.prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } })).id,
            },
          },
        },
        include: { staffAssignments: { include: { role: true } } },
      });

      // The creator now owns a company. Reflect that in the current session so
      // the user can continue onboarding without logging out and back in.
      if (ctx.role === 'USER' || ctx.role === 'OPERATOR_ADMIN') {
        await deps.prisma.session.update({
          where: { id: ctx.sessionId },
          data: { role: 'OPERATOR_ADMIN', companyId: company.id },
        });
      }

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
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only draft companies can be submitted',
          422,
        );
      }

      return deps.prisma.company.update({
        where: { id: companyId },
        data: { status: 'SUBMITTED' },
      });
    },

    /**
     * List companies visible to the authenticated principal.
     *
     * - OPERATOR_ADMIN sees their own company.
     * - MARALINK_ADMIN sees all companies.
     */
    async listCompanies(ctx: SessionContext) {
      if (ctx.role === 'MARALINK_ADMIN') {
        return deps.prisma.company.findMany({
          orderBy: { createdAt: 'desc' },
        });
      }

      if (ctx.role === 'OPERATOR_ADMIN') {
        return deps.prisma.company.findMany({
          where: {
            staffAssignments: {
              some: {
                userId: ctx.userId,
                role: { name: 'OPERATOR_ADMIN' },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        });
      }

      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        'You do not have permission to list companies',
        403,
      );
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
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          'Company not found',
          404,
        );
      }

      // Tenant isolation: OPERATOR_ADMIN can only see their own company.
      if (ctx.role === 'OPERATOR_ADMIN') {
        const isOwner = company.staffAssignments.some(
          (sa) => sa.userId === ctx.userId && sa.role?.name === 'OPERATOR_ADMIN',
        );
        if (!isOwner) {
          throw new AppError(
            ERROR_CODES.FORBIDDEN,
            'You do not have access to this company',
            403,
          );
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
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          'Company not found',
          404,
        );
      }

      if (company.status !== 'SUBMITTED') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only submitted companies can be put under review',
          422,
        );
      }

      return deps.prisma.company.update({
        where: { id: companyId },
        data: { status: 'UNDER_REVIEW' },
      });
    },

    /**
     * Admin review: approve a company.
     *
     * Only MARALINK_ADMIN can perform this action.
     */
    async approveCompany(ctx: SessionContext, companyId: string) {
      this.assertMaralinkAdmin(ctx);

      const company = await deps.prisma.company.findUnique({
        where: { id: companyId },
      });

      if (!company) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          'Company not found',
          404,
        );
      }

      if (company.status !== 'UNDER_REVIEW') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only companies under review can be approved',
          422,
        );
      }

      return deps.prisma.company.update({
        where: { id: companyId },
        data: { status: 'APPROVED' },
      });
    },

    /**
     * Admin review: reject a company.
     *
     * Only MARALINK_ADMIN can perform this action.
     */
    async rejectCompany(ctx: SessionContext, companyId: string, _reason?: string) {
      this.assertMaralinkAdmin(ctx);

      const company = await deps.prisma.company.findUnique({
        where: { id: companyId },
      });

      if (!company) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          'Company not found',
          404,
        );
      }

      if (company.status !== 'UNDER_REVIEW') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only companies under review can be rejected',
          422,
        );
      }

      return deps.prisma.company.update({
        where: { id: companyId },
        data: { status: 'REJECTED' },
      });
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
          throw new AppError(
            ERROR_CODES.FORBIDDEN,
            'You do not have access to this company',
            403,
          );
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
      input: { name?: string; location?: string; contactPhone?: string; contactEmail?: string; active?: boolean },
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
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          'Office not found',
          404,
        );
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
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          'Office not found',
          404,
        );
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
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          'Company not found',
          404,
        );
      }

      // Tenant isolation: non-admin users can only access their own company.
      if (ctx.role !== 'MARALINK_ADMIN') {
        const isOwner = company.staffAssignments.some(
          (sa) => sa.userId === ctx.userId,
        );
        if (!isOwner) {
          throw new AppError(
            ERROR_CODES.FORBIDDEN,
            'You do not have access to this company',
            403,
          );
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

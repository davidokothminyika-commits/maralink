import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';
import { assertNotSelfOrCompanyStaff } from './separation-of-duties';

/**
 * Company document management service.
 *
 * Covers:
 * - Uploading documents for a company (operator admin).
 * - Listing documents for a company (with tenant isolation).
 * - Reviewing documents (Maralink admin).
 * - Audit events for sensitive document actions.
 */

export interface CompanyDocumentServiceDeps {
  prisma: PrismaClient;
}

export function createCompanyDocumentService(deps: CompanyDocumentServiceDeps) {
  return {
    /**
     * Upload a document for a company.
     *
     * Only the company's operator administrator can upload documents.
     * The document is created in PENDING state.
     */
    async uploadDocument(
      ctx: SessionContext,
      companyId: string,
      input: { type: string; reference?: string; notes?: string },
    ) {
      const company = await this.getCompanyForUpdate(ctx, companyId);

      // Only the company's operator administrator can upload documents.
      const isOwner = company.staffAssignments.some(
        (sa) => sa.userId === ctx.userId && sa.role?.name === 'OPERATOR_ADMIN',
      );
      if (!isOwner) {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          'Only the company administrator can upload documents for this company',
          403,
        );
      }

      if (company.status !== 'APPROVED') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Documents can only be uploaded for approved companies',
          422,
        );
      }

      return deps.prisma.companyDocument.create({
        data: {
          companyId,
          type: input.type,
          reference: input.reference,
          notes: input.notes,
          status: 'PENDING',
          uploadedByUserId: ctx.userId,
        },
      });
    },

    /**
     * List documents for a company.
     *
     * Tenant isolation: OPERATOR_ADMIN sees only their company's documents.
     * MARALINK_ADMIN sees all documents (or can be scoped to a company).
     */
    async listDocuments(ctx: SessionContext, companyId: string) {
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

      return deps.prisma.companyDocument.findMany({
        where: { companyId },
        orderBy: { createdAt: 'desc' },
        include: { company: true },
      });
    },

    async listAllDocuments(ctx: SessionContext) {
      this.assertMaralinkAdmin(ctx);
      return deps.prisma.companyDocument.findMany({ orderBy: { createdAt: 'desc' }, include: { company: true } });
    },

    /**
     * Get a document by ID.
     */
    async getDocument(ctx: SessionContext, companyId: string, documentId: string) {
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

      const document = await deps.prisma.companyDocument.findUnique({
        where: { id: documentId },
      });

      if (!document || document.companyId !== companyId) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          'Document not found',
          404,
        );
      }

      return document;
    },

    /**
     * Move a document to UNDER_REVIEW.
     *
     * Only MARALINK_ADMIN can perform this action.
     */
    async startDocumentReview(ctx: SessionContext, companyId: string, documentId: string) {
      this.assertMaralinkAdmin(ctx);

      const document = await deps.prisma.companyDocument.findUnique({
        where: { id: documentId },
      });

      if (!document || document.companyId !== companyId) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          'Document not found',
          404,
        );
      }

      if (document.status !== 'PENDING') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only pending documents can be moved to review',
          422,
        );
      }

      await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
        companyId,
        forbiddenActorIds: [document.uploadedByUserId],
        actionLabel: 'review',
      });

      const updated = await deps.prisma.companyDocument.update({
        where: { id: documentId },
        data: { status: 'UNDER_REVIEW', reviewedBy: ctx.userId, reviewedAt: new Date() },
      });

      await this.recordAuditEvent({
        actorUserId: ctx.userId,
        actorRole: ctx.role,
        action: 'document_review_start',
        category: 'company_document',
        resourceType: 'CompanyDocument',
        resourceId: documentId,
        companyId,
        summary: `Started review of document ${documentId} for company ${companyId}`,
      });

      return updated;
    },

    /**
     * Verify (approve) a document.
     *
     * Only MARALINK_ADMIN can perform this action.
     */
    async verifyDocument(
      ctx: SessionContext,
      companyId: string,
      documentId: string,
      notes?: string,
    ) {
      this.assertMaralinkAdmin(ctx);

      const document = await deps.prisma.companyDocument.findUnique({
        where: { id: documentId },
      });

      if (!document || document.companyId !== companyId) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          'Document not found',
          404,
        );
      }

      if (document.status !== 'UNDER_REVIEW') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only documents under review can be verified',
          422,
        );
      }

      await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
        companyId,
        forbiddenActorIds: [document.uploadedByUserId],
        actionLabel: 'approve',
      });

      const updated = await deps.prisma.companyDocument.update({
        where: { id: documentId },
        data: {
          status: 'VERIFIED',
          reviewedBy: ctx.userId,
          reviewedAt: new Date(),
          notes: notes ?? document.notes,
        },
      });

      await this.recordAuditEvent({
        actorUserId: ctx.userId,
        actorRole: ctx.role,
        action: 'document_verify',
        category: 'company_document',
        resourceType: 'CompanyDocument',
        resourceId: documentId,
        companyId,
        summary: `Verified document ${documentId} for company ${companyId}`,
      });

      return updated;
    },

    /**
     * Reject a document.
     *
     * Only MARALINK_ADMIN can perform this action.
     */
    async rejectDocument(
      ctx: SessionContext,
      companyId: string,
      documentId: string,
      notes?: string,
    ) {
      this.assertMaralinkAdmin(ctx);

      const document = await deps.prisma.companyDocument.findUnique({
        where: { id: documentId },
      });

      if (!document || document.companyId !== companyId) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          'Document not found',
          404,
        );
      }

      if (document.status !== 'UNDER_REVIEW') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only documents under review can be rejected',
          422,
        );
      }

      await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
        companyId,
        forbiddenActorIds: [document.uploadedByUserId],
        actionLabel: 'reject',
      });

      const updated = await deps.prisma.companyDocument.update({
        where: { id: documentId },
        data: {
          status: 'REJECTED',
          reviewedBy: ctx.userId,
          reviewedAt: new Date(),
          notes: notes ?? document.notes,
        },
      });

      await this.recordAuditEvent({
        actorUserId: ctx.userId,
        actorRole: ctx.role,
        action: 'document_reject',
        category: 'company_document',
        resourceType: 'CompanyDocument',
        resourceId: documentId,
        companyId,
        summary: `Rejected document ${documentId} for company ${companyId}`,
      });

      return updated;
    },

    /**
     * Record an audit event for a sensitive action.
     */
    async recordAuditEvent(input: {
      actorUserId?: string;
      actorRole?: string;
      action: string;
      category: string;
      resourceType?: string;
      resourceId?: string;
      companyId?: string;
      officeId?: string;
      summary?: string;
      requestId?: string;
    }) {
      await deps.prisma.auditLog.create({
        data: input,
      });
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

      // Tenant isolation: OPERATOR_ADMIN can only access their own company.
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

import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { requirePermission } from '../../middleware/authorization';
import { createCompanyDocumentService } from '../../lib/company-document-service';
import type { PrismaClient } from '@prisma/client';

/**
 * Company document management routes.
 *
 * Slice 5: CompanyDocument flow, review/approve/reject, audit events.
 *
 * Endpoints:
 * - POST   /companies/:id/documents        Upload a document (operator admin)
 * - GET    /companies/:id/documents        List documents for a company
 * - GET    /companies/:id/documents/:docId Get a document
 * - POST   /companies/:id/documents/:docId/review  Start review (admin)
 * - POST   /companies/:id/documents/:docId/verify   Verify (admin)
 * - POST   /companies/:id/documents/:docId/reject   Reject (admin)
 */

export interface CompanyDocumentsRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

const uploadDocumentSchema = z.object({
  type: z.string().min(1, 'Document type is required').max(128),
  reference: z.string().max(512).optional(),
  notes: z.string().max(1024).optional(),
});

const reviewDocumentSchema = z
  .object({
    notes: z.string().max(1024).optional(),
    reason: z.string().max(1024).optional(),
  })
  .optional();

export function createCompanyDocumentsRouter(deps: CompanyDocumentsRouterDeps) {
  const router = Router();
  const documentService = createCompanyDocumentService({ prisma: deps.prisma });
  const authMiddleware = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  /**
   * Upload a document for a company.
   */
  router.post(
    '/:id/documents',
    authMiddleware,
    requirePermission('company_document:write'),
    validate({ body: uploadDocumentSchema }),
    async (req, res, next) => {
      try {
        const companyId = req.params.id;
        if (!companyId) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        }
        const body = req.validated.body as z.infer<typeof uploadDocumentSchema>;
        const document = await documentService.uploadDocument(req.auth!, companyId, body);
        return res.status(201).json({ data: document });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * List documents for a company.
   */
  router.get(
    '/:id/documents',
    authMiddleware,
    requirePermission('company_document:read'),
    async (req, res, next) => {
      try {
        const companyId = req.params.id;
        if (!companyId) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        }
        const documents = await documentService.listDocuments(req.auth!, companyId);
        return res.json({ data: documents });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * Get a document by ID.
   */
  router.get(
    '/:id/documents/:docId',
    authMiddleware,
    requirePermission('company_document:read'),
    async (req, res, next) => {
      try {
        const companyId = req.params.id;
        const documentId = req.params.docId;
        if (!companyId || !documentId) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Document not found', 404));
        }
        const document = await documentService.getDocument(req.auth!, companyId, documentId);
        return res.json({ data: document });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * Start review of a document.
   */
  router.post(
    '/:id/documents/:docId/review',
    authMiddleware,
    requirePermission('company_document:write'),
    async (req, res, next) => {
      try {
        const companyId = req.params.id;
        const documentId = req.params.docId;
        if (!companyId || !documentId) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Document not found', 404));
        }
        const body = (req.body ?? {}) as { reason?: string };
        const document = await documentService.startDocumentReview(
          req.auth!,
          companyId,
          documentId,
          body.reason,
        );
        return res.json({ data: document });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * Verify (approve) a document.
   */
  router.post(
    '/:id/documents/:docId/verify',
    authMiddleware,
    requirePermission('company_document:write'),
    validate({ body: reviewDocumentSchema }),
    async (req, res, next) => {
      try {
        const companyId = req.params.id;
        const documentId = req.params.docId;
        if (!companyId || !documentId) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Document not found', 404));
        }
        const body = req.validated.body as { notes?: string; reason?: string } | undefined;
        const document = await documentService.verifyDocument(
          req.auth!,
          companyId,
          documentId,
          body?.notes,
          body?.reason,
        );
        return res.json({ data: document });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * Reject a document.
   */
  router.post(
    '/:id/documents/:docId/reject',
    authMiddleware,
    requirePermission('company_document:write'),
    validate({ body: reviewDocumentSchema }),
    async (req, res, next) => {
      try {
        const companyId = req.params.id;
        const documentId = req.params.docId;
        if (!companyId || !documentId) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Document not found', 404));
        }
        const body = req.validated.body as { notes?: string; reason?: string } | undefined;
        const document = await documentService.rejectDocument(
          req.auth!,
          companyId,
          documentId,
          body?.notes,
          body?.reason,
        );
        return res.json({ data: document });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}

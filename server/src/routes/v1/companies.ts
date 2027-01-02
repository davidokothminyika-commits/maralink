import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES, normalizeKenyanPhone } from '@maralink/shared';
import { getPhoneConfig } from '../../lib/phone-config';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { requirePermission, requireAnyPermission } from '../../middleware/authorization';
import { createCompanyService } from '../../lib/company-service';
import type { PrismaClient } from '@prisma/client';
/**
 * Company and office management routes.
 *
 * Slice 4: Company + BookingOffice CRUD with tenant isolation.
 *
 * Endpoints:
 * - POST   /companies              Create a draft company (OPERATIONS or ADMINISTRATOR)
 * - GET    /companies              List companies visible to the principal
 * - GET    /companies/:id          Get a company by ID
 * - PATCH  /companies/:id          Update company details (operator admin)
 * - POST   /companies/:id/submit   Submit a draft company for review
 * - POST   /companies/:id/review   Move to UNDER_REVIEW (ADMINISTRATOR)
 * - POST   /companies/:id/approve  Approve a company (ADMINISTRATOR)
 * - POST   /companies/:id/reject   Reject a company (ADMINISTRATOR)
 * - POST   /companies/:id/offices  Create a booking office
 * - GET    /companies/:id/offices  List booking offices
 * - PATCH  /companies/:id/offices/:officeId  Update a booking office
 * - DELETE /companies/:id/offices/:officeId  Delete a booking office
 *
 * Tenant isolation:
 * - OPERATIONS can only manage their own company and its offices.
 * - ADMINISTRATOR can manage all companies and approve/reject them.
 */

export interface CompaniesRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

const optionalKenyanPhoneSchema = z
  .string()
  .trim()
  .max(32)
  .optional()
  .transform((value, ctx) => {
    if (!value) return undefined;
    const config = getPhoneConfig();
    const { e164 } = normalizeKenyanPhone(value, config);
    if (!e164) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Enter a valid Kenyan phone number (${config.minLocalDigits}-${config.maxLocalDigits} digits after +254, starting with 7 or 1)`,
      });
      return z.NEVER;
    }
    return e164;
  });

const createCompanySchema = z.object({
  name: z.string().min(1, 'Company name is required').max(256),
  legalName: z.string().max(256).optional(),
  contactEmail: z.string().email('Invalid email').max(256).optional(),
  contactPhone: optionalKenyanPhoneSchema,
});

const updateCompanySchema = z.object({
  name: z.string().min(1, 'Company name is required').max(256).optional(),
  legalName: z.string().max(256).optional(),
  contactEmail: z.string().email('Invalid email').max(256).optional(),
  contactPhone: optionalKenyanPhoneSchema,
});

const decisionSchema = z.object({
  reason: z.string().max(1024).optional(),
});

const createOfficeSchema = z.object({
  name: z.string().min(1, 'Office name is required').max(256),
  location: z.string().max(512).optional(),
  contactPhone: optionalKenyanPhoneSchema,
  contactEmail: z.string().email('Invalid email').max(256).optional(),
});

const updateOfficeSchema = z.object({
  name: z.string().min(1, 'Office name is required').max(256).optional(),
  location: z.string().max(512).optional(),
  contactPhone: optionalKenyanPhoneSchema,
  contactEmail: z.string().email('Invalid email').max(256).optional(),
  active: z.boolean().optional(),
});

export function createCompaniesRouter(deps: CompaniesRouterDeps) {
  const router = Router();
  const companyService = createCompanyService({ prisma: deps.prisma });
  const authMiddleware = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  /**
   * Create a draft company.
   *
   * The authenticated operator administrator becomes the company's admin.
   * Only one draft company per operator administrator is allowed.
   */
  router.post(
    '/',
    authMiddleware,
    validate({ body: createCompanySchema }),
    async (req, res, next) => {
      try {
        const body = req.validated.body as z.infer<typeof createCompanySchema>;
        const company = await companyService.createCompany(req.auth!, body);
        return res.status(201).json({ data: company });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * List companies visible to the authenticated principal.
   */
  router.get('/', authMiddleware, requireAnyPermission('system:read','staff:read','fleet:read','company_document:read'), async (req, res, next) => {
    try {
      const companies = await companyService.listCompanies(req.auth!);
      return res.json({ data: companies });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Get a company by ID.
   */
  router.get('/:id', authMiddleware, requireAnyPermission('system:read','staff:read','fleet:read','company_document:read'), async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) {
        return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
      }
      const company = await companyService.getCompany(req.auth!, id);
      return res.json({ data: company });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Update company details.
   *
   * Only the company's operator administrator can update.
   * Updates are allowed while the company is in DRAFT or SUBMITTED state.
   */
  router.patch(
    '/:id',
    authMiddleware,
    requireAnyPermission('system:write','staff:write'),
    validate({ body: updateCompanySchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        }
        const body = req.validated.body as z.infer<typeof updateCompanySchema>;
        const company = await companyService.updateCompany(req.auth!, id, body);
        return res.json({ data: company });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * Submit a draft company for review.
   *
   * Transitions the company from DRAFT to SUBMITTED.
   */
  router.post('/:id/submit', authMiddleware, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) {
        return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
      }
      const company = await companyService.submitCompany(req.auth!, id);
      return res.json({ data: company });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Admin: move a company to UNDER_REVIEW.
   */
  router.post(
    '/:id/review',
    authMiddleware,
    requirePermission('system:write'),
    validate({ body: decisionSchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        }
        const body = (req.validated?.body ?? {}) as { reason?: string } | undefined;
        const company = await companyService.startReview(req.auth!, id, body?.reason);
        return res.json({ data: company });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * Admin: approve a company.
   */
  router.post(
    '/:id/approve',
    authMiddleware,
    requirePermission('system:write'),
    validate({ body: decisionSchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        }
        const body = (req.validated?.body ?? {}) as { reason?: string } | undefined;
        const company = await companyService.approveCompany(req.auth!, id, body?.reason);
        return res.json({ data: company });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * Admin: reject a company.
   */
  router.post(
    '/:id/reject',
    authMiddleware,
    requirePermission('system:write'),
    validate({ body: decisionSchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        }
        const body = (req.validated?.body ?? {}) as { reason?: string } | undefined;
        const company = await companyService.rejectCompany(req.auth!, id, body?.reason);
        return res.json({ data: company });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * Create a booking office for a company.
   */
  router.post(
    '/:id/offices',
    authMiddleware,
    requireAnyPermission('system:write','staff:write'),
    validate({ body: createOfficeSchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        }
        const body = req.validated.body as z.infer<typeof createOfficeSchema>;
        const office = await companyService.createOffice(req.auth!, id, body);
        return res.status(201).json({ data: office });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * List booking offices for a company.
   */
  router.get(
    '/:id/offices',
    authMiddleware,
    requireAnyPermission('system:read','staff:read','fleet:read','company_document:read'),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        }
        const offices = await companyService.listOffices(req.auth!, id);
        return res.json({ data: offices });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * Update a booking office.
   */
  router.patch(
    '/:id/offices/:officeId',
    authMiddleware,
    requireAnyPermission('system:write','staff:write'),
    validate({ body: updateOfficeSchema }),
    async (req, res, next) => {
      try {
        const companyId = req.params.id;
        const officeId = req.params.officeId;
        if (!companyId || !officeId) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Office not found', 404));
        }
        const body = req.validated.body as z.infer<typeof updateOfficeSchema>;
        const office = await companyService.updateOffice(req.auth!, companyId, officeId, body);
        return res.json({ data: office });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * Delete a booking office.
   */
  router.delete(
    '/:id/offices/:officeId',
    authMiddleware,
    requireAnyPermission('system:write','staff:write'),
    async (req, res, next) => {
      try {
        const companyId = req.params.id;
        const officeId = req.params.officeId;
        if (!companyId || !officeId) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Office not found', 404));
        }
        await companyService.deleteOffice(req.auth!, companyId, officeId);
        return res.status(204).send();
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}



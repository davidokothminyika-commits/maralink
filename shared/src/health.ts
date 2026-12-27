import { z } from 'zod';

export const healthResponseSchema = z.object({
  data: z.object({
    status: z.literal('ok'),
    service: z.literal('maralink-api'),
    version: z.string(),
    timestamp: z.string().datetime(),
  }),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const readinessResponseSchema = z.object({
  data: z.object({
    status: z.literal('ready'),
    database: z.literal('ok'),
    timestamp: z.string().datetime(),
  }),
});
export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;

export const healthQuerySchema = z.object({
  verbose: z.enum(['true', 'false']).optional(),
});

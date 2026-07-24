import { z } from "zod";

export const QueryUnitSchema = z.object({
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  take: z.coerce.number().int().min(1).max(500).default(20).optional(),
});
export type QueryUnitDTO = z.input<typeof QueryUnitSchema>;

export const ResponseUnitSchema = z.object({
  id: z.number().int().positive(),
  slug: z.string(),
  name: z.string(),
});
export type ResponseUnitDTO = z.infer<typeof ResponseUnitSchema>;

export const RequestUnitParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});
export type RequestUnitParamDTO = z.infer<typeof RequestUnitParamSchema>;

export const RequestUnitSchema = z.object({
  name: z.string().trim().min(1).max(100),
  slug: z.string().trim().min(1).max(50).regex(/^[a-z0-9-]+$/),
});
export type RequestUnitDTO = z.input<typeof RequestUnitSchema>;

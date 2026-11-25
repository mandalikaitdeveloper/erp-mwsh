import { z } from "zod";
import { zQueryNumber, withListWindow } from "../../lib/boundary.js";

export const QueryUnitSchema = withListWindow(z.object({
  search: z.string().trim().max(100).optional(),
  sortBy: z.enum(["name", "slug", "id"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20).optional(),
}));
export type QueryUnitDTO = z.infer<typeof QueryUnitSchema>;

export const ResponseUnitSchema = z.object({
  id: z.number().int().positive(),
  slug: z.string(),
  name: z.string(),
});
export type ResponseUnitDTO = z.infer<typeof ResponseUnitSchema>;

export const RequestUnitParamSchema = z.object({
  id: zQueryNumber.pipe(z.number().int().positive()),
});
export type RequestUnitParamDTO = z.infer<typeof RequestUnitParamSchema>;

export const RequestUnitBulkDeleteSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(500),
});
export type RequestUnitBulkDeleteDTO = z.infer<typeof RequestUnitBulkDeleteSchema>;

export const RequestUnitSchema = z.object({
  name: z.string().trim().min(1).max(100),
});
export type RequestUnitDTO = z.input<typeof RequestUnitSchema>;

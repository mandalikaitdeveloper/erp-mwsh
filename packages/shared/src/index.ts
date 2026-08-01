import { z } from "zod";

/** UUID path param, e.g. GET /resource/:id */
export const idParamSchema = z.object({
  id: z.guid(),
});
export type IdParam = z.infer<typeof idParamSchema>;

/** Standard pagination query with coercion + defaults. */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export * from "./enums.js";
export * from "./http.js";
export * from "./types.js";
export * from "./forecast/settings/index.js";

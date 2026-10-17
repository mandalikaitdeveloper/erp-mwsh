import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { IntegrationCatalogCursorSchema, integrationCodeList } from "../catalog/catalog.schema.js";
import { ResponseIntegrationOutletSchema } from "../catalog/outlet/outlet.schema.js";

// Default take tanpa fg_codes. Dengan fg_codes, endpoint tidak memakai paging (spec U7).
export const INTEGRATION_OUTLET_STOCK_DEFAULT_TAKE = 100;

export const ParamIntegrationOutletStockSchema = z.object({
  code: z.string().trim().min(1, "code outlet wajib diisi").max(50, "code outlet maksimal 50 karakter"),
}).strict();
export type ParamIntegrationOutletStockDTO = z.infer<typeof ParamIntegrationOutletStockSchema>;

export const QueryIntegrationOutletStockSchema = z.object({
  fg_codes: integrationCodeList("fg_codes").optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).optional(),
  cursor: IntegrationCatalogCursorSchema.optional(),
}).strict().superRefine((query, ctx) => {
  if (query.cursor && query.cursor.mode !== "full") {
    ctx.addIssue({ code: "custom", path: ["cursor"], message: "cursor tidak valid untuk endpoint stok" });
  }
  if (query.fg_codes && query.take !== undefined) {
    ctx.addIssue({ code: "custom", path: ["take"], message: "take tidak boleh dipakai bersama fg_codes" });
  }
  if (query.fg_codes && query.cursor) {
    ctx.addIssue({ code: "custom", path: ["cursor"], message: "cursor tidak boleh dipakai bersama fg_codes" });
  }
});
export type QueryIntegrationOutletStockDTO = z.infer<typeof QueryIntegrationOutletStockSchema>;

// Identitas outlet di respons stok: subset katalog outlet, tanpa id (spec §6.2).
export const ResponseIntegrationOutletStockOutletSchema = ResponseIntegrationOutletSchema.pick({
  slug: true, code: true, name: true, type: true,
}).strict();
export type ResponseIntegrationOutletStockOutletDTO = z.infer<typeof ResponseIntegrationOutletStockOutletSchema>;

export const ResponseIntegrationOutletStockItemSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  qty: z.number().int(),
  // null = ERP tidak punya baris as-of untuk FG ini di outlet ini (hanya terjadi dengan fg_codes).
  updated_at: zDate.nullable(),
}).strict();
export type ResponseIntegrationOutletStockItemDTO = z.infer<typeof ResponseIntegrationOutletStockItemSchema>;

export const ResponseIntegrationOutletStockSchema = z.object({
  outlet: ResponseIntegrationOutletStockOutletSchema,
  items: z.array(ResponseIntegrationOutletStockItemSchema),
  last_updated_at: zDate.nullable(),
  next_cursor: z.string().nullable(),
  server_time: zDate,
}).strict();
export type ResponseIntegrationOutletStockDTO = z.infer<typeof ResponseIntegrationOutletStockSchema>;

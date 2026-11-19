import { z } from "zod";
import { zQueryNumber } from "../../../lib/boundary.js";
import { FG_STATUS, GENDER } from "../../../enums.js";
import { ResponseFGSchema } from "../../../inventory/fg/fg.schema.js";

// Subset publik DTO FG yang sudah ada (spec D9) — tanpa id, updated_by, forecast_*.
export const ResponseIntegrationFGSchema = ResponseFGSchema.pick({
  slug: true, code: true, name: true, gender: true, status: true, size: true, category: true, unit: true,
  description: true, is_others: true, created_at: true, updated_at: true, deleted_at: true,
}).strict();
export type ResponseIntegrationFGDTO = z.infer<typeof ResponseIntegrationFGSchema>;

// Page and filter option reads (DRP list parity). They coexist with the cursor feed above, which stays unchanged.
const INT32_MAX = 2147483647;
export const INTEGRATION_FG_PAGE_MAX_TAKE = 500;
export const INTEGRATION_FG_FILTER_OPTIONS_MAX = 500;

const rejectUnknownKey = (issue: { code: string }): string | undefined =>
  issue.code === "unrecognized_keys" ? "Parameter tidak dikenal" : undefined;

const positiveInt32 = (message: string) =>
  z.number({ message }).int(message).positive(message).max(INT32_MAX, message);

// Strict: `cursor` and `trash` belong to other reads and are rejected here.
export const QueryIntegrationFGPageSchema = z.strictObject({
  page: zQueryNumber
    .pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1").max(INT32_MAX, "Halaman terlalu besar"))
    .default(1),
  take: zQueryNumber
    .pipe(z.number().int("Jumlah data harus bilangan bulat")
      .min(1, "Jumlah data minimal 1").max(INTEGRATION_FG_PAGE_MAX_TAKE, `Jumlah data maksimal ${INTEGRATION_FG_PAGE_MAX_TAKE}`))
    .default(25),
  search: z.string({ message: "Pencarian wajib berupa teks" }).trim()
    .max(100, "Pencarian maksimal 100 karakter")
    .transform((value) => (value === "" ? undefined : value))
    .optional(),
  category_slug: z.string({ message: "Kategori tidak valid" }).trim()
    .min(1, "Kategori tidak valid").max(100, "Kategori maksimal 100 karakter").optional(),
  size: zQueryNumber.pipe(positiveInt32("Ukuran harus bilangan bulat positif")).optional(),
  status: z.enum(FG_STATUS, { message: "Status tidak valid" }).optional(),
  gender: z.enum(GENDER, { message: "Gender tidak valid" }).optional(),
}, { error: rejectUnknownKey }).superRefine((query, ctx) => {
  if ((query.page - 1) * query.take > INT32_MAX) {
    ctx.addIssue({ code: "custom", path: ["page"], message: "Halaman melebihi batas data" });
  }
});
export type QueryIntegrationFGPageDTO = z.infer<typeof QueryIntegrationFGPageSchema>;

// Live rows only: the page read never returns trash, so deleted_at is always null.
export const ResponseIntegrationFGPageRowSchema = ResponseIntegrationFGSchema.pick({
  slug: true, code: true, name: true, size: true, unit: true, gender: true, is_others: true, status: true, category: true,
}).extend({ deleted_at: z.null() }).strict();
export type ResponseIntegrationFGPageRowDTO = z.infer<typeof ResponseIntegrationFGPageRowSchema>;

export const ResponseIntegrationFGPageSchema = z.object({
  items: z.array(ResponseIntegrationFGPageRowSchema).max(INTEGRATION_FG_PAGE_MAX_TAKE),
  total: z.number().int().min(0).max(INT32_MAX),
  page: z.number().int().min(1).max(INT32_MAX),
  take: z.number().int().min(1).max(INTEGRATION_FG_PAGE_MAX_TAKE),
}).strict().superRefine((data, ctx) => {
  if (data.items.length > data.take) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "items must not exceed take" });
  }
  if (data.items.length > data.total) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "items must not exceed total" });
  }
});
export type ResponseIntegrationFGPageDTO = z.infer<typeof ResponseIntegrationFGPageSchema>;

// Bounds follow finish_good_categories (slug and name VarChar(100)) and the size query domain.
export const ResponseIntegrationFGFilterOptionsSchema = z.object({
  categories: z.array(z.object({
    slug: z.string().min(1).max(100),
    name: z.string().min(1).max(100),
  }).strict()).max(INTEGRATION_FG_FILTER_OPTIONS_MAX),
  sizes: z.array(z.number().int().positive().max(INT32_MAX)).max(INTEGRATION_FG_FILTER_OPTIONS_MAX),
}).strict();
export type ResponseIntegrationFGFilterOptionsDTO = z.infer<typeof ResponseIntegrationFGFilterOptionsSchema>;

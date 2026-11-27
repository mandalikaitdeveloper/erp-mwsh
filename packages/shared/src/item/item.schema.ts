import { z } from "zod";
import { GENDER, ITEM_STATUS, ITEM_TYPE } from "../enums.js";
import { withListWindow, zDate, zQueryNumber } from "../lib/boundary.js";
import { startsWithSpreadsheetFormula } from "../lib/spreadsheet-formula.js";
import { createReportRequestSchema, ResponseTableReportSchema } from "../report/report.schema.js";

export const ITEM_SKU_MAX_LENGTH = 100;
export const ITEM_BULK_STATUS_MAX_IDS = 500;
export const ITEM_VIEW = ["main", "discontinue", "trash"] as const;
export const ITEM_SORT_KEYS = ["sku", "name", "status", "updated_at", "created_at"] as const;
// N7, BR6: the report keys split by type. Order = the import column order (BR11).
export const ITEM_FG_REPORT_COLUMN_KEYS = [
  "sku", "name", "category", "unit", "status", "size", "gender", "description",
] as const;
export const ITEM_RM_REPORT_COLUMN_KEYS = [
  "sku", "name", "category", "unit", "status", "min_stock", "is_others", "description",
] as const;

// BR4: required, at most 100 characters, trimmed, no spreadsheet formula prefix.
// The guard runs before and after the trim: trim alone would hide a leading tab or CR.
const SKU_FORMULA_MESSAGE = "SKU tidak boleh diawali ', =, +, -, @, tab, atau CR";
export const ItemSkuSchema = z.string()
  .refine((value) => !startsWithSpreadsheetFormula(value), SKU_FORMULA_MESSAGE)
  .trim()
  .min(1, "SKU wajib diisi")
  .max(ITEM_SKU_MAX_LENGTH, `SKU tidak boleh lebih dari ${ITEM_SKU_MAX_LENGTH} karakter`)
  .refine((value) => !startsWithSpreadsheetFormula(value), SKU_FORMULA_MESSAGE);

export type ItemSkuDTO = z.infer<typeof ItemSkuSchema>;

const itemName =z.string().trim().min(1, "Nama item wajib diisi").max(255, "Nama item tidak boleh lebih dari 255 karakter");
const itemCategoryName = z.string().trim().min(1, "Kategori wajib diisi").max(100, "Kategori tidak boleh lebih dari 100 karakter");
const itemUnitName = z.string().trim().min(1, "Unit wajib diisi").max(100);
const itemStatus = z.enum(ITEM_STATUS);
const itemDescription = z.string().trim().max(2000).nullable().optional();
const itemVersion = z.number().int().min(1);

// Fields every item holds (BR5). The type comes from the path, never from the body (BR1).
const commonFields = {
  sku: ItemSkuSchema,
  name: itemName,
  category: itemCategoryName,
  unit: itemUnitName,
  status: itemStatus.default("ACTIVE"),
  description: itemDescription,
};

// BR6: an FG item holds a size and a gender; an RM item holds a min stock and the Others flag.
// `.strict()` refuses a field of the other type (AC2).
const fgFields = {
  size: z.number().int().positive("Ukuran harus lebih dari 0"),
  gender: z.enum(GENDER),
};
const rmFields = {
  min_stock: z.number().min(0, "Stok minimum tidak boleh negatif").nullable().optional(),
  is_others: z.boolean().default(false),
};

export const RequestCreateFgItemSchema = z.object({ ...commonFields, ...fgFields }).strict();
export type RequestCreateFgItemDTO = z.input<typeof RequestCreateFgItemSchema>;

export const RequestCreateRmItemSchema = z.object({ ...commonFields, ...rmFields }).strict();
export type RequestCreateRmItemDTO = z.input<typeof RequestCreateRmItemSchema>;

// D12: the edit carries the version it read.
export const RequestUpdateFgItemSchema = RequestCreateFgItemSchema.extend({ version: itemVersion });
export type RequestUpdateFgItemDTO = z.input<typeof RequestUpdateFgItemSchema>;

export const RequestUpdateRmItemSchema = RequestCreateRmItemSchema.extend({ version: itemVersion });
export type RequestUpdateRmItemDTO = z.input<typeof RequestUpdateRmItemSchema>;

export const ResponseItemSchema = z.object({
  id: z.guid(),
  sku: z.string(),
  type: z.enum(ITEM_TYPE),
  name: z.string(),
  category: z.object({ id: z.number().int(), slug: z.string(), name: z.string() }),
  unit: z.string(),
  status: itemStatus,
  description: z.string().nullable(),
  size: z.number().nullable(),
  gender: z.enum(GENDER).nullable(),
  min_stock: z.number().nullable(),
  is_others: z.boolean().nullable(),
  version: z.number().int(),
  updated_by: z.string().nullable(),
  created_at: zDate,
  updated_at: zDate,
  deleted_at: zDate.nullable(),
});
export type ResponseItemDTO = z.infer<typeof ResponseItemSchema>;

export const QueryItemSchema = withListWindow(z.object({
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25),
  view: z.enum(ITEM_VIEW).default("main"),
  search: z.string().trim().optional(),
  category_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  status: itemStatus.optional(),
  sortBy: z.enum(ITEM_SORT_KEYS).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}), { defaultTake: 25 });
export type QueryItemDTO = z.input<typeof QueryItemSchema>;

export const ParamItemSchema = z.object({ id: z.guid() });
export type ParamItemDTO = z.infer<typeof ParamItemSchema>;

export const BulkStatusItemSchema = z.object({
  ids: z.array(z.guid()).min(1).max(ITEM_BULK_STATUS_MAX_IDS)
    .refine((values) => new Set(values).size === values.length, "ID item harus unik"),
  status: itemStatus,
}).strict();
export type BulkStatusItemDTO = z.input<typeof BulkStatusItemSchema>;

// Plan 1 N7: the response data of `DELETE /trash` and `PATCH /status` is the number of items changed.
// `DELETE /:id` and `PATCH /:id/restore` answer with `ResponseItemSchema`.
const itemChangedCount = z.object({ count: z.number().int().min(0) });

export const ResponseCleanTrashItemSchema = itemChangedCount;
export type ResponseCleanTrashItemDTO = z.infer<typeof ResponseCleanTrashItemSchema>;

export const ResponseBulkStatusItemSchema = itemChangedCount;
export type ResponseBulkStatusItemDTO = z.infer<typeof ResponseBulkStatusItemSchema>;

const itemReportQuery = z.object({
  view: QueryItemSchema.shape.view,
  search: QueryItemSchema.shape.search,
  category_id: QueryItemSchema.shape.category_id,
  status: QueryItemSchema.shape.status,
  sortBy: QueryItemSchema.shape.sortBy,
  sortOrder: QueryItemSchema.shape.sortOrder,
}).strict();

const createItemReportResponseSchema = (keys: readonly [string, ...string[]]) => {
  const allowed = z.enum(keys);
  return ResponseTableReportSchema.superRefine((report, context) => {
    report.columns.forEach((column, index) => {
      if (!allowed.safeParse(column.key).success) {
        context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown item report column" });
      }
    });
  });
};

export const RequestReportFgItemSchema = createReportRequestSchema(z.guid(), itemReportQuery, z.enum(ITEM_FG_REPORT_COLUMN_KEYS));
export type RequestReportFgItemDTO = z.input<typeof RequestReportFgItemSchema>;
export const RequestReportRmItemSchema = createReportRequestSchema(z.guid(), itemReportQuery, z.enum(ITEM_RM_REPORT_COLUMN_KEYS));
export type RequestReportRmItemDTO = z.input<typeof RequestReportRmItemSchema>;

export const ResponseReportFgItemSchema = createItemReportResponseSchema(ITEM_FG_REPORT_COLUMN_KEYS);
export type ResponseReportFgItemDTO = z.infer<typeof ResponseReportFgItemSchema>;
export const ResponseReportRmItemSchema = createItemReportResponseSchema(ITEM_RM_REPORT_COLUMN_KEYS);
export type ResponseReportRmItemDTO = z.infer<typeof ResponseReportRmItemSchema>;

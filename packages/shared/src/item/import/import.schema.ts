import { z } from "zod";
import { GENDER, ITEM_STATUS } from "../../enums.js";
import { sanitizeNumber } from "../../lib/sanitize-number.js";
import { ItemSkuSchema } from "../item.schema.js";

// One column set per type for the template, the import, and the export (BR11).
export const ITEM_CSV_COLUMNS = {
  FG: ["SKU", "NAME", "CATEGORY", "UNIT", "STATUS", "SIZE", "GENDER", "OTHERS", "DESCRIPTION"],
  RM: ["SKU", "NAME", "CATEGORY", "UNIT", "STATUS", "MIN STOCK", "OTHERS", "DESCRIPTION"],
} as const;

// Reversible marker for a text cell that a spreadsheet would run as a formula (BR11, AB4). The export
// writes it, the import row schemas remove it. A plain `'` prefix would not round-trip.
export const ITEM_CSV_TEXT_MARKER = "'ERP-TEXT:";

export const encodeItemCsvText = (value: string): string =>
  /^\s*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) || value.startsWith(ITEM_CSV_TEXT_MARKER)
    ? ITEM_CSV_TEXT_MARKER + value
    : value;

export const decodeItemCsvText = (value: string): string =>
  value.startsWith(ITEM_CSV_TEXT_MARKER) ? value.slice(ITEM_CSV_TEXT_MARKER.length) : value;

const csvText = z.string().transform(decodeItemCsvText).pipe(z.string().trim());

export const ITEM_IMPORT_MAX_ROWS = 10_000;
export const ITEM_IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const ITEM_IMPORT_MAX_STATUS_ERRORS = 100;

const upperEnum = <T extends readonly [string, ...string[]]>(values: T, blank?: T[number]) =>
  z.preprocess((value) => {
    if (typeof value !== "string") return value;
    const normalized = value.trim().toUpperCase();
    return normalized === "" ? blank : normalized;
  }, z.enum(values));

const importBool = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toUpperCase();
  if (normalized === "") return false;
  if (normalized === "TRUE") return true;
  if (normalized === "FALSE") return false;
  return value;
}, z.boolean());

const commonColumns = {
  SKU: ItemSkuSchema,
  NAME: csvText.pipe(z.string().min(1, "NAME wajib diisi").max(255)),
  CATEGORY: csvText.pipe(z.string().min(1, "CATEGORY wajib diisi").max(100)),
  UNIT: z.string().trim().min(1, "UNIT wajib diisi").max(100),
  STATUS: upperEnum(ITEM_STATUS, "ACTIVE"),
  OTHERS: importBool,
  DESCRIPTION: csvText.pipe(z.string().max(2000)).optional().transform((value) => (value === "" ? undefined : value)),
};

// `.strict()` refuses a column of the other type (BR6).
export const ItemImportFgRowSchema = z.object({
  ...commonColumns,
  SIZE: z.preprocess(sanitizeNumber, z.number({ error: "SIZE wajib diisi" }).int().positive()),
  GENDER: upperEnum(GENDER),
}).strict();
export type ItemImportFgRowDTO = z.input<typeof ItemImportFgRowSchema>;

export const ItemImportRmRowSchema = z.object({
  ...commonColumns,
  "MIN STOCK": z.preprocess((value) => sanitizeNumber(value) ?? null, z.number().min(0).nullable()),
}).strict();
export type ItemImportRmRowDTO = z.input<typeof ItemImportRmRowSchema>;

export const ITEM_IMPORT_ROW_RESULT = ["create", "update", "restore", "error"] as const;

export const ItemImportPreviewRowSchema = z.object({
  row: z.number().int().min(1),
  sku: z.string(),
  result: z.enum(ITEM_IMPORT_ROW_RESULT),
  errors: z.array(z.string()),
});
export type ItemImportPreviewRowDTO = z.infer<typeof ItemImportPreviewRowSchema>;

export const ItemImportPreviewResponseSchema = z.object({
  import_id: z.guid(),
  total: z.number().int().min(0),
  create: z.number().int().min(0),
  update: z.number().int().min(0),
  restore: z.number().int().min(0),
  invalid: z.number().int().min(0),
  rows: z.array(ItemImportPreviewRowSchema),
});
export type ItemImportPreviewResponseDTO = z.infer<typeof ItemImportPreviewResponseSchema>;

export const ParamItemImportSchema = z.object({ import_id: z.guid("Import ID tidak valid") });
export type ParamItemImportDTO = z.infer<typeof ParamItemImportSchema>;

// BR23: `update` (default) creates, updates, and restores; `skip` creates new SKUs only.
export const ITEM_IMPORT_MODE = ["update", "skip"] as const;

export const RequestExecuteItemImportSchema = z.object({
  import_id: z.guid("Import ID tidak valid"),
  mode: z.enum(ITEM_IMPORT_MODE).default("update"),
}).strict();
export type RequestExecuteItemImportDTO = z.input<typeof RequestExecuteItemImportSchema>;

export const ITEM_IMPORT_STATE = ["queued", "running", "completed", "failed"] as const;

export const ItemImportStatusSchema = z.object({
  import_id: z.guid(),
  state: z.enum(ITEM_IMPORT_STATE),
  total: z.number().int().min(0),
  processed: z.number().int().min(0),
  created: z.number().int().min(0),
  updated: z.number().int().min(0),
  restored: z.number().int().min(0),
  failed: z.number().int().min(0),
  errors: z.array(z.object({ row: z.number().int().min(1), sku: z.string(), message: z.string() }))
    .max(ITEM_IMPORT_MAX_STATUS_ERRORS),
  failed_reason: z.string().nullable(),
});
export type ItemImportStatusDTO = z.infer<typeof ItemImportStatusSchema>;

import { z } from "zod";
import { GENDER, ITEM_STATUS, SupplierCurrency } from "../../enums.js";
import { sanitizeNumber } from "../../lib/sanitize-number.js";
import { UnitPriceSchema } from "../../lib/unit-price.js";
import { ItemSkuSchema } from "../item.schema.js";
import { ItemSupplierLeadTimeSchema, ItemSupplierMinBuySchema } from "../item-supplier.schema.js";

// One column set per type for the template, the import, and the export (BR11).
export const ITEM_CSV_COLUMNS = {
  FG: [
    "SKU", "NAME", "CATEGORY", "UNIT", "STATUS", "SIZE", "GENDER", "OTHERS",
    "PLAN PURCHASE", "SPECIAL TEST REQUIRED", "SUPPLIER", "SUPPLIER NAME", "PRICE", "CURRENCY", "MOQ", "LEAD TIME",
    // S8 BR12: optional forecast columns. `FORECAST LEAD TIME` is not `LEAD TIME` (the supplier lead time).
    "FORECAST GROUP", "Z VALUE", "FORECAST LEAD TIME", "SAFETY",
  ],
  RM: [
    "SKU", "NAME", "CATEGORY", "UNIT", "STATUS", "MIN STOCK", "OTHERS", "SPECIAL TEST REQUIRED",
    "SUPPLIER", "SUPPLIER NAME", "PRICE", "CURRENCY", "MOQ", "LEAD TIME",
  ],
} as const;

// BR7: an old file may still hold these headers. The import accepts them and never reads their cells.
export const ITEM_CSV_IGNORED_COLUMNS = ["DESCRIPTION"] as const;

// BR5: SKU, NAME, CATEGORY, and UNIT, plus the columns that have no default (FG: SIZE and GENDER).
export const ITEM_CSV_REQUIRED_COLUMNS = {
  FG: ["SKU", "NAME", "CATEGORY", "UNIT", "SIZE", "GENDER"],
  RM: ["SKU", "NAME", "CATEGORY", "UNIT"],
} as const;

// Reversible marker for a text cell that a spreadsheet would run as a formula (BR11, AB4). The export
// writes it, the import row schemas remove it. A plain `'` prefix would not round-trip.
export const ITEM_CSV_TEXT_MARKER = "'ERP-TEXT:";

export const encodeItemCsvText = (value: string): string =>
  /^\s*[=+\-@＝＋－＠]/.test(value) || /^[\t\r\n]/.test(value) || value.startsWith(ITEM_CSV_TEXT_MARKER)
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
};

// S2B purchase columns (BR1). Every one is optional: a blank cell gives no value, so a slice 1 file imports as before.
const DECIMAL_POINT_MESSAGE = "Gunakan titik untuk desimal, tanpa pemisah ribuan";
const DECIMAL_TEXT = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const WHOLE_TEXT = /^\d+$/;

const blankToUndefined = (value: string): string | undefined => (value === "" ? undefined : value);

// A number cell. `rule` returns the number, or the row error message. The comma refusal of PRICE and MOQ runs
// here, before any text cleaning: `sanitizeNumber` would drop a comma and read "1,580" as 1580 (BR5, user Q10).
const csvNumber = (rule: (text: string) => number | string, numberSchema: z.ZodType<number, number>) =>
  z.union([z.string(), z.number()]).optional().transform((value, context) => {
    if (value === undefined) return undefined;
    if (typeof value === "number") return value;
    const text = value.trim();
    if (text === "") return undefined;
    const result = rule(text);
    if (typeof result === "string") {
      context.addIssue({ code: "custom", message: result });
      return z.NEVER;
    }
    return result;
  }).pipe(numberSchema.optional());

const decimalPointNumber = (label: string) => (text: string): number | string => {
  if (text.includes(",")) return DECIMAL_POINT_MESSAGE;
  return DECIMAL_TEXT.test(text) ? Number(text) : `${label} harus berupa angka`;
};
const wholeNumber = (label: string) => (text: string): number | string =>
  WHOLE_TEXT.test(text) ? Number(text) : `${label} harus bilangan bulat`;

// Supplier code rule of the supplier master (`supplier.schema.ts`): at most 15 characters of letters, digits, and "-".
const SUPPLIER_CODE_MESSAGE = "SUPPLIER tidak valid";
const supplierCode = z.string().refine((value) => value.length <= 15 && /^[A-Za-z0-9-]+$/.test(value), SUPPLIER_CODE_MESSAGE);

const purchaseColumns = {
  SUPPLIER: csvText.transform(blankToUndefined).pipe(supplierCode.optional()).optional(),
  // Information only: the import ignores it (BR3).
  "SUPPLIER NAME": csvText.pipe(z.string().max(100, "SUPPLIER NAME tidak boleh lebih dari 100 karakter"))
    .transform(blankToUndefined).optional(),
  PRICE: csvNumber(decimalPointNumber("PRICE"), UnitPriceSchema),
  CURRENCY: z.preprocess((value) => {
    if (typeof value !== "string") return value;
    const normalized = value.trim().toUpperCase();
    return normalized === "" ? undefined : normalized;
  }, z.enum(SupplierCurrency, { error: "CURRENCY tidak dikenal" }).optional()).optional(),
  MOQ: csvNumber(decimalPointNumber("MOQ"), ItemSupplierMinBuySchema),
  "LEAD TIME": csvNumber(wholeNumber("LEAD TIME"), ItemSupplierLeadTimeSchema),
};

type PurchaseCells = {
  SUPPLIER?: string | undefined;
  PRICE?: number | undefined;
  CURRENCY?: string | undefined;
  MOQ?: number | undefined;
  "LEAD TIME"?: number | undefined;
};

// BR5: with SUPPLIER the price is required; without SUPPLIER no other purchase column may hold a value.
const purchaseCellsRule = (row: PurchaseCells, context: z.core.$RefinementCtx): void => {
  if (row.SUPPLIER !== undefined) {
    if (row.PRICE === undefined) context.addIssue({ code: "custom", path: ["PRICE"], message: "PRICE wajib diisi" });
    return;
  }
  const filled = (["PRICE", "CURRENCY", "MOQ", "LEAD TIME"] as const).find((column) => row[column] !== undefined);
  if (filled) context.addIssue({ code: "custom", path: [filled], message: "Kolom pembelian butuh SUPPLIER" });
};

// BR7: `TRUE` or `FALSE` without case. Blank gives no value: the worker keeps the stored setting on update.
const planPurchaseColumn = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toUpperCase();
  if (normalized === "") return undefined;
  if (normalized === "TRUE") return true;
  if (normalized === "FALSE") return false;
  return value;
}, z.boolean({ error: "PLAN PURCHASE harus TRUE atau FALSE" }).optional()).optional();

// qc special-test-required BR4: `Ya` or `Tidak` without case, as the export writes it. Blank gives no value: the worker
// keeps the stored flag on update. The FG rule (`Ya` needs plan_purchase after the row) needs the stored row: the worker checks it.
const specialTestRequiredColumn = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toUpperCase();
  if (normalized === "") return undefined;
  if (normalized === "YA") return true;
  if (normalized === "TIDAK") return false;
  return value;
}, z.boolean({ error: "SPECIAL TEST REQUIRED harus Ya atau Tidak" }).optional()).optional();

// S8 BR12: FG only. Every column is optional; a blank cell gives no value. The ranges are the old FG ranges
// (z value above 0, lead time whole from 0, safety 0 to 200). `FORECAST GROUP` holds the group name; the worker finds the group.
const forecastColumns = {
  "FORECAST GROUP": csvText.transform(blankToUndefined).pipe(z.string().max(100, "FORECAST GROUP tidak boleh lebih dari 100 karakter").optional()).optional(),
  "Z VALUE": csvNumber(decimalPointNumber("Z VALUE"), z.number().positive("Z VALUE harus lebih dari 0")),
  "FORECAST LEAD TIME": csvNumber(wholeNumber("FORECAST LEAD TIME"), z.number().int().min(0, "FORECAST LEAD TIME tidak boleh negatif")),
  SAFETY: csvNumber(decimalPointNumber("SAFETY"), z.number().min(0, "SAFETY tidak boleh negatif").max(200, "SAFETY maksimal 200")),
};

// `.strict()` refuses a column of the other type (BR6, AC2): an RM file with `PLAN PURCHASE` is refused.
export const ItemImportFgRowSchema = z.object({
  ...commonColumns,
  SIZE: z.preprocess(sanitizeNumber, z.number({ error: "SIZE wajib diisi" }).int().positive()),
  GENDER: upperEnum(GENDER),
  "PLAN PURCHASE": planPurchaseColumn,
  "SPECIAL TEST REQUIRED": specialTestRequiredColumn,
  ...purchaseColumns,
  ...forecastColumns,
}).strict().superRefine(purchaseCellsRule);
export type ItemImportFgRowDTO = z.input<typeof ItemImportFgRowSchema>;

export const ItemImportRmRowSchema = z.object({
  ...commonColumns,
  "MIN STOCK": z.preprocess((value, ctx) => sanitizeNumber(value, ctx) ?? null, z.number().min(0).nullable()),
  "SPECIAL TEST REQUIRED": specialTestRequiredColumn,
  ...purchaseColumns,
}).strict().superRefine(purchaseCellsRule);
export type ItemImportRmRowDTO = z.input<typeof ItemImportRmRowSchema>;

export const ITEM_IMPORT_ROW_RESULT = ["create", "update", "restore", "error"] as const;

export const ItemImportPreviewRowSchema = z.object({
  row: z.number().int().min(1),
  sku: z.string(),
  // S2B: the supplier code of the row. Optional and nullable so a parser of the old shape still passes (H06, L212).
  supplier_code: z.string().nullable().optional(),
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

import { z } from "zod";
import { zQueryNumber } from "../../../lib/boundary.js";
import { sanitizeNumber } from "../../../lib/sanitize-number.js";
import { ItemSkuSchema } from "../../item.schema.js";
import {
  ITEM_ISSUANCE_YEAR_MAX, ITEM_ISSUANCE_YEAR_MIN, ItemIssuanceFgQtySchema, ItemIssuanceRmQtySchema,
} from "../issuance.schema.js";

// Item issuance import contract (api.md → CSV and import format; BR8, BR9). Preview, execute in the
// worker, status. The key column is `SKU` only: `CODE` and `BARCODE` are refused.

export const ITEM_ISSUANCE_IMPORT_HEADERS = { sku: "SKU", qty: "QTY" } as const;
export const ITEM_ISSUANCE_IMPORT_MODE = ["single", "multi"] as const;
export const ITEM_ISSUANCE_IMPORT_ROW_RESULT = ["write", "unchanged", "locked", "error"] as const;
export const ITEM_ISSUANCE_IMPORT_STATE = ["queued", "running", "completed", "failed"] as const;
// BR3: the worker rejected an RM job because the RM Issuance mode is inactive. The worker and the web share this list.
export const ITEM_ISSUANCE_IMPORT_FAILED_CODE = ["RM_ISSUANCE_DISABLED"] as const;
export const ITEM_ISSUANCE_IMPORT_MAX_BYTES = 10 * 1024 * 1024;
export const ITEM_ISSUANCE_IMPORT_MAX_ROWS = 5_000;
export const ITEM_ISSUANCE_IMPORT_MAX_ENTRIES = 50_000;
export const ITEM_ISSUANCE_IMPORT_MAX_WARNINGS = 100;

// One leading apostrophe is a spreadsheet text marker: it is removed, as the current import does.
const removeTextMarker = (value: unknown) => (typeof value === "string" && value.startsWith("'") ? value.slice(1) : value);

export const ItemIssuanceImportSkuSchema = z.preprocess(removeTextMarker, ItemSkuSchema);
export const ItemIssuanceImportFgQtySchema = z.preprocess(sanitizeNumber, ItemIssuanceFgQtySchema);
export const ItemIssuanceImportRmQtySchema = z.preprocess(sanitizeNumber, ItemIssuanceRmQtySchema);
export type ItemIssuanceImportSkuDTO = z.infer<typeof ItemIssuanceImportSkuSchema>;
export type ItemIssuanceImportFgQtyDTO = z.infer<typeof ItemIssuanceImportFgQtySchema>;
export type ItemIssuanceImportRmQtyDTO = z.infer<typeof ItemIssuanceImportRmQtySchema>;

// Single mode: one row = one SKU and one quantity. Multi mode parses `SKU` and each channel cell with the cell schemas.
export const ItemIssuanceImportFgRowSchema = z.object({
  [ITEM_ISSUANCE_IMPORT_HEADERS.sku]: ItemIssuanceImportSkuSchema,
  [ITEM_ISSUANCE_IMPORT_HEADERS.qty]: ItemIssuanceImportFgQtySchema,
}).strict();
export type ItemIssuanceImportFgRowDTO = z.input<typeof ItemIssuanceImportFgRowSchema>;

export const ItemIssuanceImportRmRowSchema = z.object({
  [ITEM_ISSUANCE_IMPORT_HEADERS.sku]: ItemIssuanceImportSkuSchema,
  [ITEM_ISSUANCE_IMPORT_HEADERS.qty]: ItemIssuanceImportRmQtySchema,
}).strict();
export type ItemIssuanceImportRmRowDTO = z.input<typeof ItemIssuanceImportRmRowSchema>;

export type ItemIssuanceImportHeaderCheck =
  | { mode: (typeof ITEM_ISSUANCE_IMPORT_MODE)[number]; channel_codes: string[] }
  | { errors: string[] };

/**
 * Checks the header row (BR8). Headers are trimmed and compared in upper case. Single: exactly SKU and QTY.
 * Multi: SKU plus one or more channel codes, no QTY (`ALL` is a channel like any other). The whole file is
 * refused on `CODE`, `BARCODE`, an empty or duplicate header, or QTY mixed with channels. Whether a channel
 * exists or is active is a master data check: the service does it with `channel_codes` (BR6, BR19).
 */
export function checkItemIssuanceImportHeaders(headers: readonly string[]): ItemIssuanceImportHeaderCheck {
  const errors: string[] = [];
  const normalized = headers.map((header) => header.trim().toUpperCase());
  if (normalized.length === 0) errors.push("Header CSV kosong");
  if (normalized.some((header) => header === "")) errors.push("Header CSV tidak boleh kosong");
  const duplicates = [...new Set(normalized.filter((header, index) => header !== "" && normalized.indexOf(header) !== index))];
  for (const header of duplicates) errors.push(`Header ${header} duplikat`);
  for (const refused of ["CODE", "BARCODE"]) {
    if (normalized.includes(refused)) errors.push(`Header ${refused} tidak dipakai; gunakan SKU`);
  }
  const hasSku = normalized.includes(ITEM_ISSUANCE_IMPORT_HEADERS.sku);
  if (!hasSku) errors.push("Header SKU wajib ada");
  const others = normalized.filter((header) => header !== "" && header !== ITEM_ISSUANCE_IMPORT_HEADERS.sku && header !== "CODE" && header !== "BARCODE");
  const hasQty = others.includes(ITEM_ISSUANCE_IMPORT_HEADERS.qty);
  const channels = others.filter((header) => header !== ITEM_ISSUANCE_IMPORT_HEADERS.qty);
  if (hasQty && channels.length > 0) errors.push("Header QTY tidak boleh dipakai bersama kolom channel");
  if (hasSku && !hasQty && channels.length === 0 && errors.length === 0) errors.push("Header QTY atau minimal satu kolom channel wajib ada");
  if (errors.length > 0) return { errors };
  return hasQty ? { mode: "single", channel_codes: [] } : { mode: "multi", channel_codes: channels };
}

const channelCode = z.string().trim().min(1).max(40);
const period = {
  year: zQueryNumber.pipe(z.number().int().min(ITEM_ISSUANCE_YEAR_MIN).max(ITEM_ISSUANCE_YEAR_MAX)),
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
};

// Form fields next to the multipart `file`. Single mode sends `channel_code`; multi mode does not (the service answers 400).
export const RequestPreviewItemIssuanceImportSchema = z.object({
  ...period,
  channel_code: channelCode.optional(),
}).strict();
export type RequestPreviewItemIssuanceImportDTO = z.input<typeof RequestPreviewItemIssuanceImportSchema>;

// BR13: the template download. `single` gives `SKU,QTY`; `multi` gives `SKU` and every active channel code.
export const QueryItemIssuanceImportTemplateSchema = z.object({ mode: z.enum(ITEM_ISSUANCE_IMPORT_MODE) }).strict();
export type QueryItemIssuanceImportTemplateDTO = z.infer<typeof QueryItemIssuanceImportTemplateSchema>;

export const ResponseItemIssuanceImportPreviewRowSchema = z.object({
  source_row: z.number().int().min(2),
  sku: z.string(),
  channel_code: z.string(),
  qty: z.number().finite().nullable(),
  result: z.enum(ITEM_ISSUANCE_IMPORT_ROW_RESULT),
  errors: z.array(z.string()),
}).strict();
export type ResponseItemIssuanceImportPreviewRowDTO = z.infer<typeof ResponseItemIssuanceImportPreviewRowSchema>;

const count = z.number().int().min(0);

export const ResponseItemIssuanceImportPreviewSchema = z.object({
  import_id: z.guid(),
  mode: z.enum(ITEM_ISSUANCE_IMPORT_MODE),
  year: z.number().int().min(ITEM_ISSUANCE_YEAR_MIN).max(ITEM_ISSUANCE_YEAR_MAX),
  month: z.number().int().min(1).max(12),
  channel_code: channelCode.nullable(),
  channels: z.array(z.object({ code: channelCode, name: z.string().min(1) }).strict()),
  total: count.max(ITEM_ISSUANCE_IMPORT_MAX_ENTRIES),
  write: count,
  unchanged: count,
  locked: count,
  invalid: count,
  source_rows: count.max(ITEM_ISSUANCE_IMPORT_MAX_ROWS),
  empty_cells: count,
  rows: z.array(ResponseItemIssuanceImportPreviewRowSchema).max(ITEM_ISSUANCE_IMPORT_MAX_ENTRIES),
}).strict().superRefine((data, ctx) => {
  const per = (result: string) => data.rows.filter((row) => row.result === result).length;
  if (data.total !== data.rows.length || data.write !== per("write") || data.unchanged !== per("unchanged")
    || data.locked !== per("locked") || data.invalid !== per("error")) {
    ctx.addIssue({ code: "custom", path: ["total"], message: "Jumlah entry preview tidak konsisten" });
  }
  data.rows.forEach((row, index) => {
    if ((row.result === "error") !== (row.errors.length > 0)) {
      ctx.addIssue({ code: "custom", path: ["rows", index, "errors"], message: "Baris eror harus punya pesan; baris lain tidak" });
    }
  });
  if (data.mode === "single" && (data.channel_code === null || data.channels.length > 0)) {
    ctx.addIssue({ code: "custom", path: ["channel_code"], message: "Mode single butuh satu channel" });
  }
  if (data.mode === "multi" && (data.channel_code !== null || data.channels.length === 0)) {
    ctx.addIssue({ code: "custom", path: ["channels"], message: "Mode multi butuh daftar channel dan tanpa channel tunggal" });
  }
});
export type ResponseItemIssuanceImportPreviewDTO = z.infer<typeof ResponseItemIssuanceImportPreviewSchema>;

export const ParamItemIssuanceImportSchema = z.object({ import_id: z.guid("Import ID tidak valid") });
export type ParamItemIssuanceImportDTO = z.infer<typeof ParamItemIssuanceImportSchema>;

// Period and channel come from the stored preview, so the body holds only the id.
export const RequestExecuteItemIssuanceImportSchema = z.object({ import_id: z.guid("Import ID tidak valid") }).strict();
export type RequestExecuteItemIssuanceImportDTO = z.input<typeof RequestExecuteItemIssuanceImportSchema>;

export const ResponseEnqueueItemIssuanceImportSchema = z.object({
  import_id: z.guid(),
  jobId: z.string(),
  state: z.literal("queued"),
}).strict();
export type ResponseEnqueueItemIssuanceImportDTO = z.infer<typeof ResponseEnqueueItemIssuanceImportSchema>;

export const ResponseItemIssuanceImportStatusSchema = z.object({
  import_id: z.guid(),
  state: z.enum(ITEM_ISSUANCE_IMPORT_STATE),
  total: count,
  processed: count,
  written: count,
  unchanged: count,
  skipped_locked: count,
  failed: count,
  warnings: z.array(z.object({
    row: z.number().int().min(1),
    sku: z.string(),
    channel_code: z.string(),
    message: z.string(),
  }).strict()).max(ITEM_ISSUANCE_IMPORT_MAX_WARNINGS),
  failed_reason: z.string().nullable(),
  // A status stored before the release has no field: it reads as null. The DTO is the input type, so a writer may omit the field.
  failed_code: z.enum(ITEM_ISSUANCE_IMPORT_FAILED_CODE).nullable().default(null),
}).strict();
export type ResponseItemIssuanceImportStatusDTO = z.input<typeof ResponseItemIssuanceImportStatusSchema>;

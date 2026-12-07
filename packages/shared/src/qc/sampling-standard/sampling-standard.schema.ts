import { z } from "zod";
import { withListWindow, zDate, zListTake, zQueryNumber } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import { zPaginated } from "../../lib/paginated.js";
import { QCInspectionLevel, QCInspectionLevelEnumSchema, QCSamplingStandardStatusEnumSchema } from "../../enums.js";
import { StockBusinessDateSchema, StockSlugSchema } from "../../inventory/stock-condition/stock-condition.schema.js";
import { QCIdempotencyKeySchema, QCVersionSchema } from "../incoming/incoming.schema.js";

// QC sampling standard: versions of the AQL matrix (docs/modules/qc/sampling-standard/api.md).

// ─── Request bounds (api.md → Request bounds, S06, S22) ──────────────────────
export const QC_SAMPLING_MAX_RANGES = 50;
export const QC_SAMPLING_MAX_LOT = 1_000_000_000;
export const QC_SAMPLING_MAX_SAMPLE_SIZE = 1_000_000;
export const QC_SAMPLING_MAX_AQL = 1_000;
// data.md → Column decisions: the ISO 2859-1 steps need at most three decimals.
export const QC_SAMPLING_AQL_DECIMALS = 3;
export const QC_SAMPLING_MAX_FULL_INSPECTION_LIMIT = 1_000_000;
export const QC_SAMPLING_TEXT_MAX = { document_code: 50, revision: 20, basis: 200, notes: 1_000 } as const;

const lotBoundSchema = (label: string) => z.number()
  .int(`${label} harus bilangan bulat`)
  .min(1, `${label} minimal 1`)
  .max(QC_SAMPLING_MAX_LOT, `${label} maksimal 1.000.000.000`);

// An empty value is "", never null; the key is required (data.md → Column decisions). PostgreSQL text cannot hold
// U+0000, so the boundary refuses it with a field issue instead of a 500 at the write (QA Q5).
const textSchema = (max: number, message: string) => z.string()
  .max(max, message)
  .refine((value) => !value.includes("\u0000"), "Teks tidak boleh berisi karakter NUL");

// ─── Request: draft save (PUT) ───────────────────────────────────────────────
// n unit and Ac of one level. Re is not sent: the server returns Re = Ac + 1 (BR1).
export const QCSamplingCellInputSchema = z.strictObject({
  level: QCInspectionLevelEnumSchema,
  sample_size: z.number()
    .int("n harus bilangan bulat")
    .min(1, "n minimal 1")
    .max(QC_SAMPLING_MAX_SAMPLE_SIZE, "n maksimal 1.000.000"),
  ac: z.number().int("Ac harus bilangan bulat").min(0, "Ac minimal 0"),
});
export type QCSamplingCellInputDTO = z.input<typeof QCSamplingCellInputSchema>;

// One lot range with exactly one cell per level. lot_max null is the open last range ("dan seterusnya").
export const QCSamplingRangeInputSchema = z.strictObject({
  lot_min: lotBoundSchema("Lot dari"),
  lot_max: lotBoundSchema("Lot sampai").nullable(),
  cells: z.array(QCSamplingCellInputSchema)
    .length(QCInspectionLevel.length, "Setiap rentang wajib punya 7 sel, satu per level"),
});
export type QCSamplingRangeInputDTO = z.input<typeof QCSamplingRangeInputSchema>;

// Unrefined save body (L397): the web form extends it (FF02), then applies validateQCSamplingStandardSave.
// The server owns status, version_number, and the actors; the strict object rejects them.
export const RequestQCSamplingStandardSaveBaseSchema = z.strictObject({
  document_code: textSchema(QC_SAMPLING_TEXT_MAX.document_code, "Kode Dokumen maksimal 50 karakter"),
  revision: textSchema(QC_SAMPLING_TEXT_MAX.revision, "Revisi maksimal 20 karakter"),
  basis: textSchema(QC_SAMPLING_TEXT_MAX.basis, "Dasar Standar maksimal 200 karakter"),
  aql: z.number()
    .gt(0, "Nilai AQL harus lebih dari 0")
    .max(QC_SAMPLING_MAX_AQL, "Nilai AQL maksimal 1.000")
    .refine(hasMaxDecimals(QC_SAMPLING_AQL_DECIMALS), "Nilai AQL maksimal 3 angka desimal"),
  default_level: QCInspectionLevelEnumSchema,
  full_inspection_limit: z.number()
    .int("Batas Inspeksi Penuh harus bilangan bulat")
    .min(0, "Batas Inspeksi Penuh minimal 0")
    .max(QC_SAMPLING_MAX_FULL_INSPECTION_LIMIT, "Batas Inspeksi Penuh maksimal 1.000.000"),
  effective_from: StockBusinessDateSchema,
  notes: textSchema(QC_SAMPLING_TEXT_MAX.notes, "Catatan maksimal 1.000 karakter"),
  ranges: z.array(QCSamplingRangeInputSchema)
    .min(1, "Minimal 1 rentang lot")
    .max(QC_SAMPLING_MAX_RANGES, "Maksimal 50 rentang lot"),
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
});
export type RequestQCSamplingStandardSaveBaseDTO = z.input<typeof RequestQCSamplingStandardSaveBaseSchema>;

type QCSamplingStandardSaveRules = {
  ranges: ReadonlyArray<{
    lot_min: number;
    lot_max: number | null;
    cells: ReadonlyArray<{ level: string; sample_size: number; ac: number }>;
  }>;
};

// Cross-field rules of a draft save (BR5, AB9). A gap, an overlap, and the open last range are publish rules.
export function validateQCSamplingStandardSave(value: QCSamplingStandardSaveRules, ctx: z.RefinementCtx): void {
  const lotMins = new Set<number>();
  value.ranges.forEach((range, rangeIndex) => {
    if (lotMins.has(range.lot_min)) {
      ctx.addIssue({ code: "custom", path: ["ranges", rangeIndex, "lot_min"], message: "Lot dari tidak boleh sama dengan rentang lain" });
    }
    lotMins.add(range.lot_min);
    if (range.lot_max !== null && range.lot_max < range.lot_min) {
      ctx.addIssue({ code: "custom", path: ["ranges", rangeIndex, "lot_max"], message: "Lot sampai tidak boleh lebih kecil dari lot dari" });
    }
    const levels = new Set<string>();
    range.cells.forEach((cell, cellIndex) => {
      if (levels.has(cell.level)) {
        ctx.addIssue({ code: "custom", path: ["ranges", rangeIndex, "cells", cellIndex, "level"], message: "Level tidak boleh duplikat dalam satu rentang" });
      }
      levels.add(cell.level);
      if (cell.ac >= cell.sample_size) {
        ctx.addIssue({ code: "custom", path: ["ranges", rangeIndex, "cells", cellIndex, "ac"], message: "Ac harus lebih kecil dari n" });
      }
    });
  });
}

// PUT /api/app/qc/sampling-standard/:slug replaces the whole draft: every key is required.
export const RequestQCSamplingStandardSaveSchema = RequestQCSamplingStandardSaveBaseSchema.superRefine(validateQCSamplingStandardSave);
export type RequestQCSamplingStandardSaveDTO = z.input<typeof RequestQCSamplingStandardSaveSchema>;

// ─── Request: create, publish, delete ────────────────────────────────────────
// POST /api/app/qc/sampling-standard: the server copies the active version or the built-in template (BR3, BR15).
export const RequestQCSamplingStandardCreateSchema = z.strictObject({
  idempotency_key: QCIdempotencyKeySchema,
});
export type RequestQCSamplingStandardCreateDTO = z.input<typeof RequestQCSamplingStandardCreateSchema>;

// POST /api/app/qc/sampling-standard/:slug/publish publishes the stored draft.
export const RequestQCSamplingStandardPublishSchema = z.strictObject({
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
});
export type RequestQCSamplingStandardPublishDTO = z.input<typeof RequestQCSamplingStandardPublishSchema>;

// DELETE /api/app/qc/sampling-standard/:slug carries its write fields in the URL query. An unknown key is refused (QA Q17).
export const QueryQCSamplingStandardDeleteSchema = z.strictObject({
  expected_version: zQueryNumber.pipe(QCVersionSchema),
  idempotency_key: QCIdempotencyKeySchema,
});
export type QueryQCSamplingStandardDeleteDTO = z.infer<typeof QueryQCSamplingStandardDeleteSchema>;

// ─── Query / Param ───────────────────────────────────────────────────────────
// Fixed order: the draft first, then published versions by number, newest first. No sortBy (D05).
export const QueryQCSamplingStandardSchema = withListWindow(z.object({
  status: QCSamplingStandardStatusEnumSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zListTake,
}));
export type QueryQCSamplingStandardDTO = z.infer<typeof QueryQCSamplingStandardSchema>;

export const ParamQCSamplingStandardSchema = z.object({
  slug: StockSlugSchema,
});
export type ParamQCSamplingStandardDTO = z.infer<typeof ParamQCSamplingStandardSchema>;

// ─── Response ────────────────────────────────────────────────────────────────
// re = ac + 1, sent by the server (BR1).
export const ResponseQCSamplingCellSchema = z.object({
  level: QCInspectionLevelEnumSchema,
  sample_size: z.number().int().positive(),
  ac: z.number().int().nonnegative(),
  re: z.number().int().positive(),
});
export type ResponseQCSamplingCellDTO = z.infer<typeof ResponseQCSamplingCellSchema>;

export const ResponseQCSamplingRangeSchema = z.object({
  lot_min: z.number().int().positive(),
  lot_max: z.number().int().positive().nullable(),
  cells: z.array(ResponseQCSamplingCellSchema),
});
export type ResponseQCSamplingRangeDTO = z.infer<typeof ResponseQCSamplingRangeSchema>;

// The version fields of a list row and of the detail (api.md → Version response).
export const ResponseQCSamplingStandardListItemSchema = z.object({
  slug: z.string(),
  status: QCSamplingStandardStatusEnumSchema,
  // Null on a draft; set at publish.
  version_number: z.number().int().positive().nullable(),
  // Computed by the server (BR6); a draft is never active.
  is_active: z.boolean(),
  document_code: z.string(),
  revision: z.string(),
  basis: z.string(),
  aql: z.number().positive(),
  default_level: QCInspectionLevelEnumSchema,
  full_inspection_limit: z.number().int().nonnegative(),
  effective_from: StockBusinessDateSchema,
  notes: z.string(),
  // Row version for expected_version (D12).
  version: QCVersionSchema,
  // Actor fields are the account email of the actor at the write.
  created_by: z.string(),
  created_at: zDate,
  published_by: z.string().nullable(),
  published_at: zDate.nullable(),
});
export type ResponseQCSamplingStandardListItemDTO = z.infer<typeof ResponseQCSamplingStandardListItemSchema>;

// The detail adds the matrix. A write answer is the detail plus replayed.
export const ResponseQCSamplingStandardSchema = ResponseQCSamplingStandardListItemSchema.extend({
  ranges: z.array(ResponseQCSamplingRangeSchema),
  // Mutation responses: true when an idempotent replay returns the first result.
  replayed: z.boolean().optional(),
});
export type ResponseQCSamplingStandardDTO = z.infer<typeof ResponseQCSamplingStandardSchema>;

// The list endpoint returns PaginatedResponse<ResponseQCSamplingStandardListItemDTO, QueryQCSamplingStandardDTO>.
export const ResponseQCSamplingStandardListSchema = zPaginated(ResponseQCSamplingStandardListItemSchema, QueryQCSamplingStandardSchema);
export type ResponseQCSamplingStandardListDTO = z.infer<typeof ResponseQCSamplingStandardListSchema>;

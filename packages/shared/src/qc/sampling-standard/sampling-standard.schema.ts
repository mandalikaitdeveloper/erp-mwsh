import { z } from "zod";
import { withListWindow, zDate, zListTake, zQueryNumber } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import { zPaginated } from "../../lib/paginated.js";
import { QCInspectionLevel, QCInspectionLevelEnumSchema, QCSamplingStandardStatusEnumSchema } from "../../enums.js";
import { StockBusinessDateSchema, StockSlugSchema } from "../../inventory/stock-condition/stock-condition.schema.js";
import { QCIdempotencyKeySchema, QCVersionSchema, refuseNulCharacter } from "../incoming/incoming.schema.js";

// QC sampling standard: named versions of the AQL matrix (docs/modules/qc/sampling-standard/api.md, changed by
// docs/modules/qc/sampling-standard-simplify/api.md).

// ─── Request bounds (api.md → Request bounds, S06, S22) ──────────────────────
export const QC_SAMPLING_MAX_RANGES = 50;
export const QC_SAMPLING_MAX_LOT = 1_000_000_000;
export const QC_SAMPLING_MAX_SAMPLE_SIZE = 1_000_000;
// The old free AQL rule, kept for the legacy request shapes (BR20). data.md → Column decisions: three decimals.
export const QC_SAMPLING_MAX_AQL = 1_000;
export const QC_SAMPLING_AQL_DECIMALS = 3;
export const QC_SAMPLING_MAX_FULL_INSPECTION_LIMIT = 1_000_000;
export const QC_SAMPLING_TEXT_MAX = { document_code: 50, revision: 20, basis: 200, notes: 1_000 } as const;
export const QC_SAMPLING_NAME_MAX = 100;
// BR3: the AQL values of a new version, in ISO 2859-1 Table II-A order. The database repeats them
// (qc_sampling_standards_iso_check).
export const QC_SAMPLING_AQL_VALUES = [0.65, 1, 1.5, 2.5, 4, 6.5] as const;

export const QCSamplingAqlSchema = z.literal(QC_SAMPLING_AQL_VALUES, {
  error: "Nilai AQL harus 0,65 · 1,0 · 1,5 · 2,5 · 4,0 · 6,5",
});
export type QCSamplingAqlDTO = z.infer<typeof QCSamplingAqlSchema>;

const lotBoundSchema = (label: string) => z.number()
  .int(`${label} harus bilangan bulat`)
  .min(1, `${label} minimal 1`)
  .max(QC_SAMPLING_MAX_LOT, `${label} maksimal 1.000.000.000`);

// An empty value is "", never null; the key is required (data.md → Column decisions). PostgreSQL text cannot hold
// U+0000, so the boundary refuses it with a field issue instead of a 500 at the write (QA Q5).
const textSchema = (max: number, message: string) => refuseNulCharacter(z.string().max(max, message));

// BR1, BR2: the version name, required and at most 100 characters after the trim. The database keeps it unique
// without case and outer spaces (qc_sampling_standards_name_key) and refuses a blank name.
export const QCSamplingStandardNameSchema = refuseNulCharacter(z.string()
  .trim()
  .min(1, "Nama versi wajib diisi")
  .max(QC_SAMPLING_NAME_MAX, "Nama versi maksimal 100 karakter"));
export type QCSamplingStandardNameDTO = z.infer<typeof QCSamplingStandardNameSchema>;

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

// The fields that the new and the legacy save body share.
const saveFields = {
  document_code: textSchema(QC_SAMPLING_TEXT_MAX.document_code, "Kode Dokumen maksimal 50 karakter"),
  revision: textSchema(QC_SAMPLING_TEXT_MAX.revision, "Revisi maksimal 20 karakter"),
  basis: textSchema(QC_SAMPLING_TEXT_MAX.basis, "Dasar Standar maksimal 200 karakter"),
  default_level: QCInspectionLevelEnumSchema,
  full_inspection_limit: z.number()
    .int("Batas Inspeksi Penuh harus bilangan bulat")
    .min(0, "Batas Inspeksi Penuh minimal 0")
    .max(QC_SAMPLING_MAX_FULL_INSPECTION_LIMIT, "Batas Inspeksi Penuh maksimal 1.000.000"),
  notes: textSchema(QC_SAMPLING_TEXT_MAX.notes, "Catatan maksimal 1.000 karakter"),
  ranges: z.array(QCSamplingRangeInputSchema)
    .min(1, "Minimal 1 rentang lot")
    .max(QC_SAMPLING_MAX_RANGES, "Maksimal 50 rentang lot"),
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
};

// Unrefined save body (L397): the web form extends it (FF02), then applies validateQCSamplingStandardSave.
// The server owns status, version_number, the default mark, iso_based, effective_from, and the actors; the strict
// object rejects them. The service also requires the 15 ISO ranges (BR4, BR19).
export const RequestQCSamplingStandardSaveBaseSchema = z.strictObject({
  name: QCSamplingStandardNameSchema,
  aql: QCSamplingAqlSchema,
  ...saveFields,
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

// ─── Request: create, publish, delete, default, archive, restore ─────────────
// POST /api/app/qc/sampling-standard: the server fills the ISO matrix of the AQL value (BR4).
export const RequestQCSamplingStandardCreateSchema = z.strictObject({
  name: QCSamplingStandardNameSchema,
  aql: QCSamplingAqlSchema,
  default_level: QCInspectionLevelEnumSchema,
  idempotency_key: QCIdempotencyKeySchema,
});
export type RequestQCSamplingStandardCreateDTO = z.input<typeof RequestQCSamplingStandardCreateSchema>;

// The fields of one status or default transition: the row version (D12) and the key of the write (S11).
const transitionFields = {
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
};

// POST /api/app/qc/sampling-standard/:slug/publish publishes the stored draft.
export const RequestQCSamplingStandardPublishSchema = z.strictObject(transitionFields);
export type RequestQCSamplingStandardPublishDTO = z.input<typeof RequestQCSamplingStandardPublishSchema>;

// POST /api/app/qc/sampling-standard/:slug/set-default moves the default to this PUBLISHED version (BR9).
export const RequestQCSamplingStandardSetDefaultSchema = z.strictObject(transitionFields);
export type RequestQCSamplingStandardSetDefaultDTO = z.input<typeof RequestQCSamplingStandardSetDefaultSchema>;

// POST /api/app/qc/sampling-standard/:slug/set-special-default moves the mark "Default Uji Khusus" to this PUBLISHED
// version (special-test BR6). The body is the one of set-default.
export const RequestQCSamplingStandardSetSpecialDefaultSchema = z.strictObject(transitionFields);
export type RequestQCSamplingStandardSetSpecialDefaultDTO = z.input<typeof RequestQCSamplingStandardSetSpecialDefaultSchema>;

// POST /api/app/qc/sampling-standard/:slug/archive: PUBLISHED → ARCHIVED, never the default (BR10).
export const RequestQCSamplingStandardArchiveSchema = z.strictObject(transitionFields);
export type RequestQCSamplingStandardArchiveDTO = z.input<typeof RequestQCSamplingStandardArchiveSchema>;

// POST /api/app/qc/sampling-standard/:slug/restore: ARCHIVED → PUBLISHED (BR10).
export const RequestQCSamplingStandardRestoreSchema = z.strictObject(transitionFields);
export type RequestQCSamplingStandardRestoreDTO = z.input<typeof RequestQCSamplingStandardRestoreSchema>;

// ─── Request: legacy shapes (api.md → Old request shape, BR20) ───────────────
// The create and save bodies from before this change. A route accepts each as its second schema, so a resend from
// an old page reaches the replay read: a result_version 1 event answers IDEMPOTENCY_REPLAY_UNAVAILABLE, any other
// case VALIDATION_ERROR. A legacy shape never writes. The strict objects keep the two shapes apart.
export const RequestQCSamplingStandardCreateLegacySchema = z.strictObject({
  idempotency_key: QCIdempotencyKeySchema,
});
export type RequestQCSamplingStandardCreateLegacyDTO = z.input<typeof RequestQCSamplingStandardCreateLegacySchema>;

export const RequestQCSamplingStandardSaveLegacySchema = z.strictObject({
  ...saveFields,
  aql: z.number()
    .gt(0, "Nilai AQL harus lebih dari 0")
    .max(QC_SAMPLING_MAX_AQL, "Nilai AQL maksimal 1.000")
    .refine(hasMaxDecimals(QC_SAMPLING_AQL_DECIMALS), "Nilai AQL maksimal 3 angka desimal"),
  effective_from: StockBusinessDateSchema,
});
export type RequestQCSamplingStandardSaveLegacyDTO = z.input<typeof RequestQCSamplingStandardSaveLegacySchema>;

// DELETE /api/app/qc/sampling-standard/:slug carries its write fields in the URL query. An unknown key is refused (QA Q17).
export const QueryQCSamplingStandardDeleteSchema = z.strictObject({
  expected_version: zQueryNumber.pipe(QCVersionSchema),
  idempotency_key: QCIdempotencyKeySchema,
});
export type QueryQCSamplingStandardDeleteDTO = z.infer<typeof QueryQCSamplingStandardDeleteSchema>;

// ─── Query / Param ───────────────────────────────────────────────────────────
// Fixed order: the draft, the default, published versions by number newest first, then archived. No sortBy (D05).
// search: part of the name, case ignored; the exact name (case and outer spaces ignored) comes first, so every
// version is reachable inside the list window.
export const QueryQCSamplingStandardSchema = withListWindow(z.object({
  status: QCSamplingStandardStatusEnumSchema.optional(),
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zListTake,
}));
export type QueryQCSamplingStandardDTO = z.infer<typeof QueryQCSamplingStandardSchema>;

// GET /api/app/qc/sampling-standard/iso-matrix?aql: the ISO matrix of one AQL value, for the edit form (BR6).
export const QueryQCSamplingStandardIsoMatrixSchema = z.object({
  aql: zQueryNumber.pipe(QCSamplingAqlSchema),
});
export type QueryQCSamplingStandardIsoMatrixDTO = z.infer<typeof QueryQCSamplingStandardIsoMatrixSchema>;

export const ParamQCSamplingStandardSchema = z.object({
  slug: StockSlugSchema,
});
export type ParamQCSamplingStandardDTO = z.infer<typeof ParamQCSamplingStandardSchema>;

// ─── Response ────────────────────────────────────────────────────────────────
// One cell of an ISO matrix: n unit, Ac, and re = ac + 1, sent by the server (BR1).
const isoCellFields = {
  level: QCInspectionLevelEnumSchema,
  sample_size: z.number().int().positive(),
  ac: z.number().int().nonnegative(),
  re: z.number().int().positive(),
};

// A cell of a version. The server compares it with the ISO cell of the version's AQL value (BR5). On a legacy
// version (iso_based false, BR19) the three ISO fields are null.
export const ResponseQCSamplingCellSchema = z.object({
  ...isoCellFields,
  iso_sample_size: z.number().int().positive().nullable(),
  iso_ac: z.number().int().nonnegative().nullable(),
  // "Dikoreksi": n unit or Ac differs from the ISO cell.
  is_corrected: z.boolean().nullable(),
});
export type ResponseQCSamplingCellDTO = z.infer<typeof ResponseQCSamplingCellSchema>;

export const ResponseQCSamplingRangeSchema = z.object({
  lot_min: z.number().int().positive(),
  lot_max: z.number().int().positive().nullable(),
  cells: z.array(ResponseQCSamplingCellSchema),
});
export type ResponseQCSamplingRangeDTO = z.infer<typeof ResponseQCSamplingRangeSchema>;

// GET iso-matrix: the 15 ISO ranges and their cells for one AQL value (BR4). Pure: no version is read.
export const ResponseQCSamplingIsoMatrixSchema = z.object({
  aql: QCSamplingAqlSchema,
  ranges: z.array(z.object({
    lot_min: z.number().int().positive(),
    lot_max: z.number().int().positive().nullable(),
    cells: z.array(z.object(isoCellFields)),
  })),
});
export type ResponseQCSamplingIsoMatrixDTO = z.infer<typeof ResponseQCSamplingIsoMatrixSchema>;

// The version fields of a list row and of the detail (api.md → Version response).
export const ResponseQCSamplingStandardListItemSchema = z.object({
  slug: z.string(),
  name: z.string(),
  status: QCSamplingStandardStatusEnumSchema,
  // At most one version, always PUBLISHED (BR9).
  is_default: z.boolean(),
  // Additive (special-test BR6): the mark "Default Uji Khusus", on at most one PUBLISHED version. Absent in an answer stored
  // before that change (H06).
  is_special_default: z.boolean().optional(),
  // False on a version from before this change: its matrix has no ISO comparison (BR19).
  iso_based: z.boolean(),
  // Null on a draft; set at publish.
  version_number: z.number().int().positive().nullable(),
  document_code: z.string(),
  revision: z.string(),
  basis: z.string(),
  // A legacy version may hold a value outside the six of BR3 (BR19).
  aql: z.number().positive(),
  default_level: QCInspectionLevelEnumSchema,
  full_inspection_limit: z.number().int().nonnegative(),
  // History only: the creation date of a new version; no logic reads it (BR11, BR17).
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
  // Additive (special-test BR6): the slug of the version with the mark "Default Uji Khusus", read in the same snapshot; null
  // when no version holds it.
  special_default_slug: z.string().nullable().optional(),
  // Mutation responses: true when an idempotent replay returns the first result.
  replayed: z.boolean().optional(),
});
export type ResponseQCSamplingStandardDTO = z.infer<typeof ResponseQCSamplingStandardSchema>;

// The list endpoint returns PaginatedResponse<ResponseQCSamplingStandardListItemDTO, QueryQCSamplingStandardDTO>.
export const ResponseQCSamplingStandardListSchema = zPaginated(ResponseQCSamplingStandardListItemSchema, QueryQCSamplingStandardSchema);
export type ResponseQCSamplingStandardListDTO = z.infer<typeof ResponseQCSamplingStandardListSchema>;

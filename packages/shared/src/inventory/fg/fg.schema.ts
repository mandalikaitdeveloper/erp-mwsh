import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";
import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { FG_STATUS, GENDER } from "../../enums.js";
import { RequestForecastGroupAssignmentSchema, ResponseForecastGroupMembershipSchema } from "../../forecast/settings/group.schema.js";

export const FG_CODE_SCHEMA = z.string()
  .min(1, "CODE wajib diisi")
  .max(100, "Maksimal 100 karakter")
  .refine((v) => !/^['=+\-@\t\r]/.test(v), "CODE tidak boleh diawali ', =, +, -, @, tab, atau CR");

const queryBool = z.preprocess(
  (v) => (typeof v === "string" ? v === "true" : v),
  z.boolean(),
);

// FG paired RM link (docs/modules/inventory/fg/README.md P1–P15): link an existing RM, or create the RM from the FG.
export const RequestFGPairedRmSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("EXISTING"),
    rm_slug: z.string().trim().min(1, "Pilih RM").max(255, "Slug RM tidak valid"),
  }).strict(),
  z.object({ mode: z.literal("NEW") }).strict(),
]);
export type RequestFGPairedRmDTO = z.input<typeof RequestFGPairedRmSchema>;

export const RequestFGSchema = z.object({
  forecast_group: RequestForecastGroupAssignmentSchema.nullable().optional(),
  code: FG_CODE_SCHEMA,
  name: z.string({ message: "Nama FG wajib berupa teks" })
    .trim()
    .min(1, "Nama FG wajib diisi")
    .max(100, "Nama FG maksimal 100 karakter"),
  size: z.number({ message: "Ukuran wajib berupa angka" }).int("Ukuran harus bilangan bulat").min(1, "Ukuran minimal 1"),
  gender: z.enum(GENDER, { message: "Gender tidak valid" }).default("UNISEX"),
  status: z.enum(FG_STATUS, { message: "Status tidak valid" }).default("ACTIVE"),
  category: z.string({ message: "Kategori wajib berupa teks" }).trim().nullable().optional(),
  unit: z.string({ message: "Satuan wajib berupa teks" }).trim().nullable().optional(),
  description: z.string({ message: "Deskripsi wajib berupa teks" }).optional(),
  is_others: z.boolean({ message: "Penanda others wajib berupa boolean" }).optional().transform((value) => value ?? false),
  // Create only (README PC1–PC3): the FG update route omits it, the builder refuses it.
  paired_rm: RequestFGPairedRmSchema.optional(),
  z_value: z.number({ message: "Z value wajib berupa angka" }).positive("Z value harus lebih dari 0").nullable().optional(),
  lead_time: z.number({ message: "Lead time wajib berupa angka" }).int("Lead time harus bilangan bulat").min(0, "Lead time tidak boleh negatif").nullable().optional(),
  distribution_percentage: z.number({ message: "Persentase distribusi wajib berupa angka" }).min(0, "Persentase distribusi tidak boleh negatif").max(200, "Persentase distribusi maksimal 200").nullable().optional(),
  safety_percentage: z.number({ message: "Persentase safety wajib berupa angka" }).min(0, "Persentase safety tidak boleh negatif").max(200, "Persentase safety maksimal 200").nullable().optional(),
  // Paired FG stock setting (README F1). No default here: an omitted value on edit keeps the stored value; create writes false.
  count_fg_stock_in_rm_planning: z.boolean({ message: "Pengaturan stok FG di RM wajib berupa boolean" }).optional(),
});
export type RequestFGDTO = z.input<typeof RequestFGSchema>;

// The RM paired to an FG (`raw_materials.paired_fg_id`). It moves to trash and back with its FG.
const pairedRmSchema = z.object({
  slug: z.string(),
  barcode: z.string().nullable(),
  name: z.string(),
});

export const ResponseFGSchema = z.object({
  code: z.string(),
  slug: z.string(),
  name: z.string(),
  forecast_group: ResponseForecastGroupMembershipSchema.nullable(),
  gender: z.enum(GENDER),
  status: z.enum(FG_STATUS),
  size: z.number().nullable(),
  category: z.string().nullable(),
  unit: z.string().nullable(),
  description: z.string().nullable(),
  is_others: z.boolean(),
  updated_by: z.string().nullable(),
  created_at: zDate,
  updated_at: zDate,
  deleted_at: zDate.nullable(),
  forecast_param: z.object({
    z_value: z.number(),
    lead_time: z.number(),
    distribution_percentage: z.number(),
    safety_percentage: z.number(),
  }).nullable(),
  paired_rm: pairedRmSchema.extend({ is_deleted: z.boolean() }).nullable(),
  // Additive (README F1, H06): optional until the FG response mapper returns it.
  count_fg_stock_in_rm_planning: z.boolean().optional(),
});
export type ResponseFGDTO = z.infer<typeof ResponseFGSchema>;

// `paired_rm` is the RM that this delete moved to trash; null when the FG has no live paired RM.
export const ResponseFGDeleteSchema = z.object({
  slug: z.string(),
  paired_rm: pairedRmSchema.nullable(),
  // Additive (README TD4): the RM whose pair this delete released, kept live; absent from older servers.
  released_rm: pairedRmSchema.nullable().optional(),
});
export type ResponseFGDeleteDTO = z.infer<typeof ResponseFGDeleteSchema>;

export const FG_PAIRED_RM_IN_USE = "FG_PAIRED_RM_IN_USE";
export const FG_PAIRED_RM_IN_USE_MAX_CODES = 20;

// `fg_codes` holds the first sorted codes of the other live FG whose recipe uses the RM; `total` counts all of them.
export const FGPairedRmInUseDetailsSchema = z.object({
  rm_slug: z.string(),
  fg_codes: z.array(z.string().max(100)).min(1).max(FG_PAIRED_RM_IN_USE_MAX_CODES),
  total: z.number().int().min(1),
}).strict().refine((details) => details.total >= details.fg_codes.length, {
  path: ["total"],
  message: "total must count every listed FG code",
});
export type FGPairedRmInUseDetailsDTO = z.infer<typeof FGPairedRmInUseDetailsSchema>;


export const FG_ALREADY_PAIRED = "FG_ALREADY_PAIRED";
export const RM_ALREADY_PAIRED = "RM_ALREADY_PAIRED";
export const RM_BARCODE_TAKEN = "RM_BARCODE_TAKEN";
export const PAIR_UNIT_MISMATCH = "PAIR_UNIT_MISMATCH";
// FG edit, RM edit, both imports, and the RM Others bulk action refuse a change that breaks a pair (P11, P12).
export const PAIR_UNIT_LOCKED = "PAIR_UNIT_LOCKED";

// Sent with RM_BARCODE_TAKEN only to a caller with inventory:rm:read (H04).
export const RMBarcodeTakenDetailsSchema = z.object({
  rm_slug: z.string(),
  rm_name: z.string(),
  is_deleted: z.boolean(),
}).strict();
export type RMBarcodeTakenDetailsDTO = z.infer<typeof RMBarcodeTakenDetailsSchema>;

// FG delete option (README TD1): false keeps the paired RM live and releases the pair. Default true keeps T1.
export const QueryFGDeleteSchema = z.object({
  // zQueryBool, not the lenient local queryBool: a typo must not release the pair.
  trash_paired_rm: zQueryBool.default(true),
});
export type QueryFGDeleteDTO = z.infer<typeof QueryFGDeleteSchema>;

// Unrefined fields: derive `.pick`, `.omit`, or `.partial` from this object (ADR 0013).
export const QueryFGFieldsSchema = z.object({
  category_slug: z.string({ message: "Kategori tidak valid" }).trim()
    .min(1, "Kategori tidak valid").max(100, "Kategori maksimal 100 karakter").optional(),
  size: zQueryNumber.pipe(z.number()
    .int("Ukuran wajib bilangan bulat").positive("Ukuran harus lebih besar dari 0")).optional(),
  category_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  size_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  unit_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  gender: z.enum(GENDER).optional(),
  status: z.enum(FG_STATUS).optional(),
  // Hides one status when `status` is not set (the FG list hides DISCONTINUE by default).
  exclude_status: z.enum(FG_STATUS).optional(),
  is_others: queryBool.optional(),
  trash: queryBool.default(false).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25).optional(),
  search: z.string().optional(),
  sortBy: z.enum(["code", "name", "created_at", "updated_at"]).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
  visibleColumns: z.string().optional(),
});
export type QueryFGFieldsDTO = z.infer<typeof QueryFGFieldsSchema>;
export const QueryFGSchema = withListWindow(QueryFGFieldsSchema);
export type QueryFGDTO = z.infer<typeof QueryFGSchema>;

export const ParamFGSchema = z.object({
  slug: z.string().min(1),
});
export type ParamFGDTO = z.infer<typeof ParamFGSchema>;

export const RequestFGBulkForecastSchema = z.object({
  slugs: z.array(z.string().trim().min(1, "Slug FG tidak valid")).min(1).max(500),
  is_others: z.boolean(),
}).strict();
export type RequestFGBulkForecastDTO = z.input<typeof RequestFGBulkForecastSchema>;

export const FG_BULK_STATUS_MAX_SELECTION = 500;
export const FG_BULK_STATUS_BLOCKED = "FG_BULK_STATUS_BLOCKED";

const bulkStatusSlug = z.string()
  .min(1, "Slug FG wajib diisi")
  .max(150, "Slug FG maksimal 150 karakter")
  .refine((slug) => slug.trim().length > 0 && !slug.includes("\0"), "Slug FG tidak valid");

export const RequestFGBulkStatusSchema = z.object({
  slugs: z.array(bulkStatusSlug)
    .min(1, "Pilih minimal satu produk")
    .max(FG_BULK_STATUS_MAX_SELECTION, `Maksimal ${FG_BULK_STATUS_MAX_SELECTION} produk per perubahan`),
  status: z.enum(FG_STATUS, { message: "Pilih status yang valid" }),
}).strict();
export type RequestFGBulkStatusDTO = z.input<typeof RequestFGBulkStatusSchema>;

export const ResponseFGBulkStatusSchema = z.object({
  changed_count: z.number().int().min(0).max(FG_BULK_STATUS_MAX_SELECTION),
}).strict();
export type ResponseFGBulkStatusDTO = z.infer<typeof ResponseFGBulkStatusSchema>;

export const FGBulkStatusBlockedDetailsSchema = z.object({
  blocked: z.array(z.discriminatedUnion("reason", [
    z.object({ slug: bulkStatusSlug, code: z.null(), reason: z.literal("UNAVAILABLE") }),
    z.object({ slug: bulkStatusSlug, code: z.string().max(100), reason: z.literal("PRODEV_OPEN_MEMBER") }),
  ])).min(1).max(FG_BULK_STATUS_MAX_SELECTION),
}).strict();
export type FGBulkStatusBlockedDetailsDTO = z.infer<typeof FGBulkStatusBlockedDetailsSchema>;

export const ExportColumnSchema = z.object({
  key: z.string(),
  label: z.string(),
});
export type ExportColumnDTO = z.infer<typeof ExportColumnSchema>;

export const ExportRowSchema = z.record(z.string(), z.union([z.string(), z.number()]));
export type ExportRowDTO = z.infer<typeof ExportRowSchema>;

export const ResponseFGExportRowsSchema = z.object({
  columns: z.array(ExportColumnSchema),
  rows: z.array(ExportRowSchema),
});
export type ResponseFGExportRowsDTO = z.infer<typeof ResponseFGExportRowsSchema>;

// Purge result: FGs owning a FINALIZED forecast are kept in trash and counted
// in `skipped_count` so finalized periods cannot lose their rows to a purge.
export const ResponseFGCleanSchema = z.object({
  count: z.number().int().nonnegative(),
  skipped_count: z.number().int().nonnegative(),
});
export type ResponseFGCleanDTO = z.infer<typeof ResponseFGCleanSchema>;

// FG import schema imports FG_CODE_SCHEMA; a runtime header import here would form a cycle.
export const FG_REPORT_COLUMN_KEYS = ["slug", "code", "safety", "name", "category", "gender", "size", "uom", "distribution", "others", "zValue", "leadTime", "status", "updatedBy"] as const;
const fgReportColumns = z.enum(FG_REPORT_COLUMN_KEYS);
const fgReportQuery = z.object({
  category_slug: QueryFGSchema.shape.category_slug,
  size: z.number().and(QueryFGSchema.shape.size).optional(),
  category_id: z.number().and(QueryFGSchema.shape.category_id).optional(),
  size_id: z.number().and(QueryFGSchema.shape.size_id).optional(),
  unit_id: z.number().and(QueryFGSchema.shape.unit_id).optional(),
  gender: QueryFGSchema.shape.gender,
  status: QueryFGSchema.shape.status,
  exclude_status: QueryFGSchema.shape.exclude_status,
  is_others: z.boolean().and(QueryFGSchema.shape.is_others).optional(),
  trash: z.boolean().and(QueryFGSchema.shape.trash).optional(),
  search: QueryFGSchema.shape.search,
  sortBy: QueryFGSchema.shape.sortBy,
  sortOrder: QueryFGSchema.shape.sortOrder,
}).strict();

export const RequestFGReportSchema = createReportRequestSchema(
  z.string().trim().min(1), fgReportQuery, fgReportColumns,
);
export type RequestFGReportDTO = z.input<typeof RequestFGReportSchema>;

export const ResponseFGReportSchema = ResponseTableReportSchema.superRefine((report, context) => {
  report.columns.forEach((column, index) => {
    if (!fgReportColumns.safeParse(column.key).success) {
      context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown FG report column" });
    }
  });
});
export type ResponseFGReportDTO = z.infer<typeof ResponseFGReportSchema>;

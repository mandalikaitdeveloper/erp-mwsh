import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { OUTLET_UPLOAD_KIND } from "../../enums.js";

/**
 * Shared limits for the Outlet Sales/BARDAT JSON upload feature. The backend
 * boundary, the frontend UX guard and the tests all read these constants so the
 * 10 MiB / 50.000 row contract cannot drift between layers.
 */
export const OUTLET_UPLOAD_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const OUTLET_UPLOAD_MAX_ROWS = 50_000;
export const OUTLET_UPLOAD_PREVIEW_TTL_SECONDS = 1800;

const REVISION_PATTERN = /^[0-9a-f]{64}$/;

export const OutletUploadKindSchema = z.enum(OUTLET_UPLOAD_KIND, { error: "Jenis upload tidak valid" });
export type OutletUploadKindDTO = z.infer<typeof OutletUploadKindSchema>;

// ─── File row ─────────────────────────────────────────────────────────────
const isValidCalendarDate = (year: number, month: number, day: number): boolean => {
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return (
        parsed.getUTCFullYear() === year &&
        parsed.getUTCMonth() === month - 1 &&
        parsed.getUTCDate() === day
    );
};

const uploadCode = (max: number, label: string) =>
    z.string().trim().min(1, `${label} wajib diisi`).max(max, `${label} maksimal ${max} karakter`);

const uploadDate = z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus format YYYY-MM-DD")
    .superRefine((value, ctx) => {
        const parts = value.split("-").map(Number);
        const year = parts[0]!;
        const month = parts[1]!;
        const day = parts[2]!;
        if (year < 2000 || year > 2100) {
            ctx.addIssue({ code: "custom", message: "Tahun harus antara 2000 dan 2100" });
            return;
        }
        if (!isValidCalendarDate(year, month, day)) {
            ctx.addIssue({ code: "custom", message: "Tanggal tidak valid" });
        }
    });

const uploadQuantity = z.number().finite("Quantity harus angka finite").min(0, "Quantity tidak boleh negatif");

/** One active-file row. Plain object strips legacy extras; quantity is strict finite >= 0. */
export const OutletUploadRowSchema = z.object({
    outlet_code: uploadCode(50, "Kode outlet"),
    product_code: uploadCode(100, "Kode produk"),
    date: uploadDate,
    quantity: uploadQuantity,
});
export type OutletUploadRowDTO = z.infer<typeof OutletUploadRowSchema>;

// ─── Request / Param / Query ───────────────────────────────────────────────
export const RequestOutletUploadSchema = z.object({
    upload_id: z.string().guid("Upload ID tidak valid"),
}).strict();
export type RequestOutletUploadDTO = z.input<typeof RequestOutletUploadSchema>;

export const ParamOutletUploadSchema = z.object({
    upload_id: z.string().guid("Upload ID tidak valid"),
});
export type ParamOutletUploadDTO = z.infer<typeof ParamOutletUploadSchema>;

export const QueryOutletUploadSchema = withListWindow(z.object({
    page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
    take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25),
}));
export type QueryOutletUploadDTO = z.infer<typeof QueryOutletUploadSchema>;

// ─── Preview summary ───────────────────────────────────────────────────────
export const OutletUploadSummarySchema = z.object({
    total_rows: z.number().int().nonnegative(),
    valid_rows: z.number().int().nonnegative(),
    invalid_rows: z.number().int().nonnegative(),
    stored_rows: z.number().int().nonnegative(),
    outlet_count: z.number().int().nonnegative(),
    product_count: z.number().int().nonnegative(),
    total_quantity: z.number().finite().nonnegative(),
}).superRefine((summary, ctx) => {
    if (summary.total_rows !== summary.valid_rows + summary.invalid_rows) {
        ctx.addIssue({ code: "custom", path: ["total_rows"], message: "Total row tidak konsisten dengan valid/invalid" });
    }
    if (summary.stored_rows > summary.valid_rows) {
        ctx.addIssue({ code: "custom", path: ["stored_rows"], message: "Stored row melebihi row valid" });
    }
    if (summary.outlet_count > summary.stored_rows || summary.product_count > summary.stored_rows) {
        ctx.addIssue({ code: "custom", path: ["outlet_count"], message: "Jumlah outlet/produk melebihi stored row" });
    }
});
export type OutletUploadSummaryDTO = z.infer<typeof OutletUploadSummarySchema>;

// ─── Preview ───────────────────────────────────────────────────────────────
export const ResponseOutletUploadPreviewSchema = z.object({
    upload_id: z.string().guid(),
    kind: OutletUploadKindSchema,
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
    expires_at: zDate,
    original_filename: z.string(),
    replaces_existing: z.boolean(),
    current_revision: z.string().regex(REVISION_PATTERN, "Revision tidak valid").nullable(),
    summary: OutletUploadSummarySchema,
});
export type ResponseOutletUploadPreviewDTO = z.infer<typeof ResponseOutletUploadPreviewSchema>;

// ─── Invalid row report ────────────────────────────────────────────────────
export const ResponseOutletUploadInvalidSchema = z.object({
    row_number: z.number().int().min(1),
    outlet_code: z.string().optional(),
    product_code: z.string().optional(),
    date: z.string().optional(),
    reasons: z.array(z.string().min(1)).min(1),
});
export type ResponseOutletUploadInvalidDTO = z.infer<typeof ResponseOutletUploadInvalidSchema>;

// ─── GET preview composite (preview + paginated invalid) ───────────────────
export const ResponseOutletUploadDetailSchema = z.object({
    preview: ResponseOutletUploadPreviewSchema,
    invalid: z.object({
        items: z.array(ResponseOutletUploadInvalidSchema),
        total: z.number().int().nonnegative(),
        page: z.number().int().min(1),
        take: z.number().int().min(1),
        query: QueryOutletUploadSchema,
    }),
}).superRefine((detail, ctx) => {
    if (detail.invalid.total !== detail.preview.summary.invalid_rows) {
        ctx.addIssue({ code: "custom", path: ["invalid", "total"], message: "Total invalid tidak sesuai preview" });
    }
    if (detail.invalid.total < detail.invalid.items.length) {
        ctx.addIssue({ code: "custom", path: ["invalid", "items"], message: "Jumlah item invalid melebihi total" });
    }
});
export type ResponseOutletUploadDetailDTO = z.infer<typeof ResponseOutletUploadDetailSchema>;

// ─── Execute result ────────────────────────────────────────────────────────
export const ResponseOutletUploadSchema = z.object({
    upload_id: z.string().guid(),
    kind: OutletUploadKindSchema,
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
    stored_rows: z.number().int().nonnegative(),
    invalid_rows: z.number().int().nonnegative(),
    replaced: z.boolean(),
    revision: z.string().regex(REVISION_PATTERN, "Revision tidak valid"),
    saved_at: zDate,
});
export type ResponseOutletUploadDTO = z.infer<typeof ResponseOutletUploadSchema>;

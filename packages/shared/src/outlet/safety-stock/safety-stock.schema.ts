import { z } from "zod";
import { zQueryBool, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { ITEM_STATUS } from "../../enums.js";
import { OutletUploadRowSchema } from "../upload/upload.schema.js";

export const SAFETY_STOCK_Z_BY_LEVEL: Readonly<Record<number, number>> = {
    80: 0.8416212335729143,
    85: 1.0364333894937898,
    90: 1.2815515655446004,
    95: 1.6448536269514722,
    97.5: 1.959963984540054,
    98: 2.0537489106318225,
    99: 2.3263478740408408,
    99.5: 2.5758293035489004,
    99.9: 3.090232306167813,
};
export const SAFETY_STOCK_SERVICE_LEVELS = [80, 85, 90, 95, 97.5, 98, 99, 99.5, 99.9] as const;
export const SAFETY_STOCK_DEFAULT_STATUS = ["ACTIVE"] as const;
export const SAFETY_STOCK_DETAIL_SORT_KEYS = ["product_code", "outlet_code", "total_sales", "weekly_average", "standard_deviation", "safety_stock", "buffer_weeks"] as const;
export const SAFETY_STOCK_SUMMARY_SORT_KEYS = ["product_code", "total_sales", "safety_stock", "sales_to_stock_ratio", "buffer_percentage"] as const;
export const SAFETY_STOCK_SORT_KEYS = [
    "product_code", "outlet_code", "total_sales", "weekly_average", "standard_deviation",
    "safety_stock", "buffer_weeks", "sales_to_stock_ratio", "buffer_percentage",
] as const;

const itemStatus = z.enum(ITEM_STATUS);
const dateOnly =OutletUploadRowSchema.shape.date;
const code = (max: number, label: string) => z.string().trim().min(1, `${label} wajib diisi`).max(max, `${label} maksimal ${max} karakter`);
const finiteNonNegative = z.number().finite().nonnegative();
const optionalFilter = (max: number, label: string) => z.string().trim().max(max, `${label} maksimal ${max} karakter`).transform((value) => value || undefined).optional();
const serviceLevel = z.number().refine((value) => (SAFETY_STOCK_SERVICE_LEVELS as readonly number[]).includes(value), "Target layanan tidak tersedia");
const month = zQueryNumber.pipe(z.number().int("Bulan harus bilangan bulat").min(1, "Bulan harus antara 1 dan 12").max(12, "Bulan harus antara 1 dan 12"));
const year = zQueryNumber.pipe(z.number().int("Tahun harus bilangan bulat").min(2000, "Tahun harus antara 2000 dan 2100").max(2100, "Tahun harus antara 2000 dan 2100"));
const page = zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1"));
const take = zQueryNumber.pipe(z.number().int("Jumlah per halaman harus bilangan bulat").min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100"));

// Lists arrive as comma-separated URL strings; each item is validated strictly, never coerced.
const statusList = z.string().trim().transform((value) => value.split(",").map((item) => item.trim()))
    .pipe(z.array(z.enum(ITEM_STATUS, { error: "Status item tidak valid" }), { error: "Status item tidak valid" }).min(1, "Pilih minimal satu status").max(3)
        .refine((items) => new Set(items).size === items.length, "Status item tidak boleh duplikat"));
const categoryList = z.string().trim().transform((value) => value.split(",").map((item) => item.trim()))
    .pipe(z.array(z.string().min(1, "Kategori wajib diisi").max(100)).min(1).max(50)
        .refine((items) => new Set(items).size === items.length, "Kategori tidak boleh duplikat"));

export const QueryOutletSafetyStockSchema = withListWindow(z.object({
    month,
    year,
    service_level: zQueryNumber.pipe(serviceLevel).default(80),
    status: z.string().optional().pipe(statusList.optional()).transform((value) => value ?? [...SAFETY_STOCK_DEFAULT_STATUS]),
    category_slug: z.string().optional().pipe(categoryList.optional()),
    include_others: zQueryBool.default(true),
    outlet_code: optionalFilter(50, "Kode outlet"),
    product_code: optionalFilter(100, "Kode produk"),
    search: optionalFilter(100, "Pencarian"),
    page: page.default(1),
    take: take.default(50),
    sortBy: z.enum(SAFETY_STOCK_SORT_KEYS, { error: "Kolom urut tidak valid" }).optional(),
    order: z.enum(["asc", "desc"], { error: "Arah urut tidak valid" }).default("asc"),
}));
export type QueryOutletSafetyStockDTO = z.infer<typeof QueryOutletSafetyStockSchema>;

// Echo of the validated query. Response parsing must not re-run URL-string parsing on it.
// Unrefined fields: derive `.pick`, `.omit`, or `.partial` from this object (ADR 0013).
export const QueryOutletSafetyStockEchoFieldsSchema = z.object({
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
    service_level: serviceLevel,
    status: z.array(itemStatus).min(1).max(3),
    category_slug: z.array(z.string().min(1).max(100)).min(1).max(50).optional(),
    include_others: z.boolean(),
    outlet_code: code(50, "Kode outlet").optional(),
    product_code: code(100, "Kode produk").optional(),
    search: code(100, "Pencarian").optional(),
    page: z.number().int().min(1),
    take: z.number().int().min(1).max(100),
    sortBy: z.enum(SAFETY_STOCK_SORT_KEYS).optional(),
    order: z.enum(["asc", "desc"]),
});
export type QueryOutletSafetyStockEchoFieldsDTO = z.infer<typeof QueryOutletSafetyStockEchoFieldsSchema>;
export const QueryOutletSafetyStockEchoSchema = withListWindow(QueryOutletSafetyStockEchoFieldsSchema);
export type QueryOutletSafetyStockEchoDTO = z.infer<typeof QueryOutletSafetyStockEchoSchema>;

export const OutletSafetyStockWeekSchema = z.object({
    start: dateOnly,
    end: dateOnly,
    incomplete: z.boolean(),
});
export type OutletSafetyStockWeekDTO = z.infer<typeof OutletSafetyStockWeekSchema>;

export const OutletSafetyStockRevisionSchema = z.object({
    period: z.string().regex(/^\d{4}-\d{2}$/, "Periode revision tidak valid"),
    revision: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
});
export type OutletSafetyStockRevisionDTO = z.infer<typeof OutletSafetyStockRevisionSchema>;

export const OutletSafetyStockReconciliationSchema = z.object({
    calendar_month_sales: z.number().finite(),
    counted_week_sales: z.number().finite(),
    delta: z.number().finite(),
});
export type OutletSafetyStockReconciliationDTO = z.infer<typeof OutletSafetyStockReconciliationSchema>;

export const OutletSafetyStockDetailRowSchema = z.object({
    outlet_code: code(50, "Kode outlet"),
    outlet_name: z.string().nullable(),
    product_code: code(100, "Kode produk"),
    product_name: z.string().nullable(),
    product_status: itemStatus,
    weeks: z.array(finiteNonNegative).min(4).max(5),
    total_sales: finiteNonNegative,
    weekly_average: finiteNonNegative,
    standard_deviation: finiteNonNegative,
    safety_stock: z.number().int().nonnegative(),
    buffer_weeks: finiteNonNegative.nullable(),
    insufficient_history: z.boolean(),
});
export type OutletSafetyStockDetailRowDTO = z.infer<typeof OutletSafetyStockDetailRowSchema>;

export const OutletSafetyStockSummaryRowSchema = z.object({
    product_code: code(100, "Kode produk"),
    product_name: z.string().nullable(),
    product_status: itemStatus,
    total_sales: finiteNonNegative,
    safety_stock: z.number().int().nonnegative(),
    outlet_count: z.number().int().nonnegative(),
    sales_to_stock_ratio: finiteNonNegative.nullable(),
    buffer_percentage: finiteNonNegative.nullable(),
});
export type OutletSafetyStockSummaryRowDTO = z.infer<typeof OutletSafetyStockSummaryRowSchema>;

const periodStamp = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

// Cross-field rules shared by both responses. Weeks define the row width; a missing selected
// period must be empty, and a present one must carry a revision so the data can be audited.
type CommonFields = {
    month: number; year: number; has_data: boolean; weeks: OutletSafetyStockWeekDTO[]; revisions: OutletSafetyStockRevisionDTO[];
    total: number; take: number; reconciliation: OutletSafetyStockReconciliationDTO;
};
// rowWeekLengths is empty for summary rows, which carry no weekly breakdown.
const checkCommon = (data: CommonFields, rowCount: number, rowWeekLengths: number[], ctx: z.RefinementCtx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (data.weeks.length !== 4 && data.weeks.length !== 5) fail("Jumlah minggu harus 4 atau 5");
    if (rowWeekLengths.some((length) => length !== data.weeks.length)) fail("Panjang minggu baris tidak sesuai jumlah minggu");
    if (rowCount > data.take || rowCount > data.total) fail("Jumlah baris tidak sesuai pagination");
    const selected = periodStamp(data.year, data.month);
    if (data.has_data) {
        const entry = data.revisions.find((item) => item.period === selected);
        if (!entry || entry.revision === null) fail("Revision periode terpilih wajib ada saat data tersedia");
    } else {
        if (rowCount || data.total) fail("Periode tanpa file tidak boleh memiliki baris");
        if (data.revisions.some((item) => item.revision !== null)) fail("Periode tanpa file tidak boleh memiliki revision");
    }
    if (Math.abs(data.reconciliation.delta - (data.reconciliation.counted_week_sales - data.reconciliation.calendar_month_sales)) > 1e-6) {
        fail("Rekonsiliasi delta tidak sesuai selisih");
    }
};

export const ResponseOutletSafetyStockSchema = z.object({
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
    service_level: serviceLevel,
    z_value: z.number().finite().positive(),
    weeks: z.array(OutletSafetyStockWeekSchema).min(4).max(5),
    revisions: z.array(OutletSafetyStockRevisionSchema),
    has_data: z.boolean(),
    data: z.array(OutletSafetyStockDetailRowSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().min(1),
    take: z.number().int().min(1).max(100),
    reconciliation: OutletSafetyStockReconciliationSchema,
    excluded_unknown_products: z.number().int().nonnegative(),
    excluded_unknown_outlets: z.number().int().nonnegative(),
    query: QueryOutletSafetyStockEchoSchema,
}).superRefine((data, ctx) => {
    checkCommon(data, data.data.length, data.data.map((row) => row.weeks.length), ctx);
    const keys = new Set(data.data.map((row) => `${row.outlet_code}|${row.product_code}`));
    if (keys.size !== data.data.length) ctx.addIssue({ code: "custom", message: "Pasangan outlet dan FG duplikat" });
});
export type ResponseOutletSafetyStockDTO = z.infer<typeof ResponseOutletSafetyStockSchema>;

export const ResponseOutletSafetyStockSummarySchema = z.object({
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
    service_level: serviceLevel,
    z_value: z.number().finite().positive(),
    weeks: z.array(OutletSafetyStockWeekSchema).min(4).max(5),
    revisions: z.array(OutletSafetyStockRevisionSchema),
    has_data: z.boolean(),
    data: z.array(OutletSafetyStockSummaryRowSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().min(1),
    take: z.number().int().min(1).max(100),
    reconciliation: OutletSafetyStockReconciliationSchema,
    excluded_unknown_products: z.number().int().nonnegative(),
    query: QueryOutletSafetyStockEchoSchema,
}).superRefine((data, ctx) => {
    checkCommon(data, data.data.length, [], ctx);
    const keys = new Set(data.data.map((row) => row.product_code));
    if (keys.size !== data.data.length) ctx.addIssue({ code: "custom", message: "FG duplikat" });
});
export type ResponseOutletSafetyStockSummaryDTO = z.infer<typeof ResponseOutletSafetyStockSummarySchema>;

import { z } from "zod";
import { zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { OutletUploadKindSchema, OutletUploadRowSchema } from "../upload/upload.schema.js";

const optionalFilter = (max: number, label: string) => z.string().trim().max(max, `${label} maksimal ${max} karakter`).transform((value) => value || undefined).optional();
const quantity = z.number().finite("Quantity harus finite").nonnegative("Quantity tidak boleh negatif");
const stamp = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

export const QueryOutletViewSchema = withListWindow(z.object({
    month: zQueryNumber.pipe(z.number().int("Bulan harus bilangan bulat").min(1, "Bulan harus antara 1 dan 12").max(12, "Bulan harus antara 1 dan 12")),
    year: zQueryNumber.pipe(z.number().int("Tahun harus bilangan bulat").min(2000, "Tahun harus antara 2000 dan 2100").max(2100, "Tahun harus antara 2000 dan 2100")),
    page: zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1").max(Number.MAX_SAFE_INTEGER, "Halaman terlalu besar")).default(1),
    take: zQueryNumber.pipe(z.number().int("Jumlah per halaman harus bilangan bulat").min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25),
    date: OutletUploadRowSchema.shape.date.optional(),
    search: optionalFilter(100, "Pencarian"),
    outlet_code: optionalFilter(50, "Kode outlet"),
    product_code: optionalFilter(100, "Kode produk"),
}).superRefine((query, ctx) => {
    if (query.date && query.date.slice(0, 7) !== stamp(query.year, query.month)) {
        ctx.addIssue({ code: "custom", path: ["date"], message: "Tanggal harus sesuai bulan dan tahun yang dipilih" });
    }
}));
export type QueryOutletViewDTO = z.infer<typeof QueryOutletViewSchema>;

export const OutletViewColumnSchema = z.object({
    key: z.string().min(1),
    outlet_code: OutletUploadRowSchema.shape.outlet_code,
    outlet_name: z.string().nullable(),
    date: OutletUploadRowSchema.shape.date,
});
export type OutletViewColumnDTO = z.infer<typeof OutletViewColumnSchema>;

export const OutletViewRowSchema = z.object({
    product_code: OutletUploadRowSchema.shape.product_code,
    product_name: z.string().nullable(),
    values: z.record(z.string(), quantity),
});
export type OutletViewRowDTO = z.infer<typeof OutletViewRowSchema>;

export const OutletViewOptionSchema = z.object({ code: z.string().min(1).max(100), name: z.string().nullable() });
export type OutletViewOptionDTO = z.infer<typeof OutletViewOptionSchema>;

export const ResponseOutletViewSchema = z.object({
    kind: OutletUploadKindSchema,
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
    has_data: z.boolean(),
    revision: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
    columns: z.array(OutletViewColumnSchema),
    rows: z.array(OutletViewRowSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().min(1).max(100),
    query: QueryOutletViewSchema,
    page_column_totals: z.record(z.string(), quantity),
    filtered_total_quantity: quantity,
    outlet_options: z.array(OutletViewOptionSchema),
    product_options: z.array(OutletViewOptionSchema),
}).superRefine((data, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (data.has_data !== (data.revision !== null)) fail("Status file dan revision tidak konsisten");
    if (data.month !== data.query.month || data.year !== data.query.year || data.page !== data.query.page || data.take !== data.query.take) fail("Periode atau pagination tidak sesuai query");
    if (data.rows.length > data.take || data.rows.length > data.total) fail("Jumlah FG tidak sesuai pagination");
    if (!data.has_data && (data.total || data.columns.length || data.rows.length || data.filtered_total_quantity || data.outlet_options.length || data.product_options.length)) fail("Periode tanpa file harus kosong");
    const columns = new Set(data.columns.map((column) => column.key));
    if (columns.size !== data.columns.length) fail("Kolom duplikat");
    if (new Set(data.rows.map((row) => row.product_code)).size !== data.rows.length) fail("FG duplikat");
    for (const column of data.columns) {
        if (column.key !== JSON.stringify([column.outlet_code, column.date]) || column.date.slice(0, 7) !== stamp(data.year, data.month)) fail("Key kolom atau tanggal tidak sesuai periode");
    }
    for (const row of data.rows) {
        if (Object.keys(row.values).some((key) => !columns.has(key))) fail("Nilai mengacu kolom tidak tersedia");
    }
    const totalKeys = Object.keys(data.page_column_totals);
    if (totalKeys.length !== columns.size || totalKeys.some((key) => !columns.has(key))) fail("Total kolom tidak lengkap");
    for (const key of columns) {
        const sum = data.rows.reduce((total, row) => total + (row.values[key] ?? 0), 0);
        if (!Number.isFinite(sum) || sum !== data.page_column_totals[key]) fail("Total halaman tidak sesuai nilai FG");
    }
    for (const options of [data.outlet_options, data.product_options]) {
        if (new Set(options.map((option) => option.code)).size !== options.length) fail("Pilihan filter duplikat");
    }
});
export type ResponseOutletViewDTO = z.infer<typeof ResponseOutletViewSchema>;

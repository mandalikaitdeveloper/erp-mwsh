import { z } from "zod";
import { SupplierSource } from "@/shared/types";

// 1:1 mirror of api-erp-mandalika `inventory/rm/rm.schema.ts` (origin/staging
// 489b4d0). The mandalika Raw Material is **slug-based** (the BE never exposes a
// numeric id). It embeds suppliers by `supplier_slug` (sourced from the
// top-level `features/suppliers` master) OR inline-creates one via a `supplier`
// object. Unit + category are free-text strings the BE get-or-creates; the
// read-only `/master/unit` and `/master/rm-category` selectors only power the
// filter dropdowns.
//
// Source of truth is the route/controller/service, NOT any FE-integration doc.
// RM has an export endpoint (GET /inventory/rm/export → CSV) and a sheet-sync
// module (features/inventory/rm/sheet); there is still NO bulk endpoint.

// Currency mirrors the BE Supplier enum (IDR|USD|CNY|EUR — no JPY).
export const SUPPLIER_CURRENCY_VALUES = ["IDR", "USD", "CNY", "EUR"] as const;
export const SupplierCurrencySchema = z.enum(SUPPLIER_CURRENCY_VALUES);
export type SupplierCurrencyDTO = z.infer<typeof SupplierCurrencySchema>;

export const SupplierSourceSchema = z.enum(SupplierSource);
export type SupplierSourceDTO = z.infer<typeof SupplierSourceSchema>;

// ─── Request: inline supplier ref (used only when creating a brand-new supplier
// from inside the RM form; existing suppliers are referenced by slug) ──────────
export const SupplierRefSchema = z.object({
    name: z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
    country: z.string().trim().min(1, "Negara supplier wajib diisi").max(100),
    source: SupplierSourceSchema.default("LOCAL").optional(),
    currency: SupplierCurrencySchema.default("IDR").optional(),
    addresses: z.string().trim().nullable().optional(),
    phone: z.string().trim().max(20).nullable().optional(),
});
export type SupplierRefDTO = z.input<typeof SupplierRefSchema>;

export const RequestSupplierMaterialSchema = z
    .object({
        supplier_slug: z.string().trim().min(1).optional(),
        supplier: SupplierRefSchema.optional(),
        unit_price: z.coerce.number().min(0),
        min_buy: z.coerce.number().min(0).nullable().optional(),
        lead_time: z.coerce.number().int().positive().nullable().optional(),
        is_preferred: z.boolean().default(false),
    })
    .refine((v) => v.supplier_slug != null || v.supplier != null, {
        message: "Pilih supplier existing atau isi data supplier baru",
    });
export type RequestSupplierMaterialDTO = z.input<typeof RequestSupplierMaterialSchema>;

export const RequestRMSchema = z.object({
    barcode: z
        .string({ error: "Barcode tidak valid" })
        .trim()
        .max(50, "Barcode tidak boleh lebih dari 50 karakter")
        .nullable()
        .optional(),
    name: z
        .string({ error: "Nama material tidak boleh kosong" })
        .trim()
        .min(1, "Nama material wajib diisi")
        .max(255, "Nama material tidak boleh lebih dari 255 karakter"),
    min_stock: z.coerce.number().min(0).nullable().optional(),
    unit: z.string().trim().min(1, "Unit tidak boleh kosong"),
    raw_mat_category: z.string().trim().optional(),
    suppliers: z.array(RequestSupplierMaterialSchema).optional(),
});
// z.input so react-hook-form sees pre-default field types (json body).
export type RequestRMDTO = z.input<typeof RequestRMSchema>;

// ─── Response ──────────────────────────────────────────────────────
export const ResponseSupplierMaterialSchema = z.object({
    supplier_slug: z.string(),
    supplier_name: z.string(),
    supplier_country: z.string().nullable(),
    supplier_source: SupplierSourceSchema,
    supplier_currency: SupplierCurrencySchema,
    unit_price: z.number(),
    min_buy: z.number().nullable(),
    lead_time: z.number().nullable(),
    is_preferred: z.boolean(),
});
export type ResponseSupplierMaterialDTO = z.infer<typeof ResponseSupplierMaterialSchema>;

export const ResponseRMSchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    min_stock: z.number().nullable(),
    unit: z.string().nullable(),
    raw_mat_category: z.object({ slug: z.string(), name: z.string() }).nullable(),
    suppliers: z.array(ResponseSupplierMaterialSchema).default([]),
    updated_by: z.string().nullable(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date().nullable(),
    deleted_at: z.coerce.date().nullable(),
});
export type ResponseRMDTO = z.infer<typeof ResponseRMSchema>;

// ─── Query ─────────────────────────────────────────────────────────
const queryBool = z.preprocess(
    (v) => (typeof v === "string" ? v === "true" : v),
    z.boolean(),
);

export const RM_SORT_KEYS = ["barcode", "name", "updated_at", "created_at", "category"] as const;

export const QueryRMSchema = z.object({
    category_slug: z.string().trim().optional(),
    unit_slug: z.string().trim().optional(),
    supplier_slug: z.string().trim().optional(),
    trash: queryBool.default(false).optional(),
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z.enum(RM_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    // Export-only: comma-separated subset of RM_EXPORT_COLUMN_KEYS. The BE keeps
    // header order from its own catalog and ignores unknown keys; omit to export
    // all columns.
    visibleColumns: z.string().trim().optional(),
});
// z.infer (not z.input): coerced fields type as `unknown` under z.input, which
// breaks apiFetch searchParams + the URL table-state typing.
export type QueryRMDTO = z.infer<typeof QueryRMSchema>;

// ─── Export column catalog ─────────────────────────────────────────
// Mirror of the BE RM_EXPORT_ALL_HEADERS map (import.schema.ts, order-sensitive:
// RM_IMPORT_HEADERS then the display-only currency/priceIdr/updatedBy). Keys feed
// the `visibleColumns` export param; labels drive the FE column-picker.
export const RM_EXPORT_COLUMN_KEYS = [
    "slug",
    "barcode",
    "name",
    "category",
    "unit",
    "moq",
    "minStock",
    "leadTime",
    "supplier",
    "price",
    "currency",
    "priceIdr",
    "updatedBy",
] as const;
export type RMExportColumnKey = (typeof RM_EXPORT_COLUMN_KEYS)[number];

export const RM_EXPORT_COLUMN_LABELS: Record<RMExportColumnKey, string> = {
    slug: "SLUG",
    barcode: "BARCODE",
    name: "MATERIAL NAME",
    category: "CATEGORY",
    unit: "UOM",
    moq: "MOQ",
    minStock: "MIN STOCK",
    leadTime: "LEAD TIME",
    supplier: "SUPPLIER",
    price: "PRICE",
    currency: "CURRENCY",
    priceIdr: "PRICE IDR",
    updatedBy: "UPDATED BY",
};

// ─── Param ─────────────────────────────────────────────────────────
export const ParamRMSchema = z.object({
    slug: z.string().trim().min(1, "Slug raw material tidak valid"),
});
export type ParamRMDTO = z.input<typeof ParamRMSchema>;

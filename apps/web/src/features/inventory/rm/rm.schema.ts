import { z } from "zod";
import { SupplierSource } from "@erp/shared";

import {
    RM_SORT_KEYS,
    RequestSupplierMaterialSchema,
    type RequestSupplierMaterialDTO,
    ParamRMSchema,
    type ParamRMDTO,
} from "@erp/shared/inventory/rm/rm.schema";

export { RM_SORT_KEYS, RequestSupplierMaterialSchema, type RequestSupplierMaterialDTO, ParamRMSchema, type ParamRMDTO };

export const SUPPLIER_CURRENCY_VALUES = ["IDR", "USD", "CNY", "EUR"] as const;
export const SupplierCurrencySchema = z.enum(SUPPLIER_CURRENCY_VALUES);
export type SupplierCurrencyDTO = z.infer<typeof SupplierCurrencySchema>;

export const SupplierSourceSchema = z.enum(SupplierSource);
export type SupplierSourceDTO = z.infer<typeof SupplierSourceSchema>;

export const SupplierRefSchema = z.object({
    name: z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
    country: z.string().trim().min(1, "Negara supplier wajib diisi").max(100),
    source: SupplierSourceSchema.default("LOCAL").optional(),
    currency: SupplierCurrencySchema.default("IDR").optional(),
    addresses: z.string().trim().nullable().optional(),
    phone: z.string().trim().max(20).nullable().optional(),
});
export type SupplierRefDTO = z.input<typeof SupplierRefSchema>;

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
export type RequestRMDTO = z.input<typeof RequestRMSchema>;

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

const queryBool = z.preprocess(
    (v) => (typeof v === "string" ? v === "true" : v),
    z.boolean(),
);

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
    visibleColumns: z.string().trim().optional(),
});
export type QueryRMDTO = z.infer<typeof QueryRMSchema>;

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

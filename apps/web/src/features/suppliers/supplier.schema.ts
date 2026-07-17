import { z } from "zod";
import { SupplierSource } from "@erp/shared";

import {
    SUPPLIER_SORT_KEYS,
    ParamSupplierSchema,
    type ParamSupplierDTO,
    ExportColumnSchema,
    type ExportColumnDTO,
    ExportRowSchema,
    type ExportRowDTO,
    ResponseSupplierExportRowsSchema,
    type ResponseSupplierExportRowsDTO,
} from "@erp/shared/suppliers/supplier.schema";

export {
    SUPPLIER_SORT_KEYS,
    ParamSupplierSchema,
    type ParamSupplierDTO,
    ExportColumnSchema,
    type ExportColumnDTO,
    ExportRowSchema,
    type ExportRowDTO,
    ResponseSupplierExportRowsSchema,
    type ResponseSupplierExportRowsDTO,
};

export const SUPPLIER_SOURCE_VALUES = SupplierSource;
export const SUPPLIER_CURRENCY_VALUES = ["IDR", "USD", "CNY", "EUR"] as const;

export const SupplierSourceSchema = z.enum(SUPPLIER_SOURCE_VALUES);
export type SupplierSourceDTO = z.infer<typeof SupplierSourceSchema>;

export const SupplierCurrencySchema = z.enum(SUPPLIER_CURRENCY_VALUES);
export type SupplierCurrencyDTO = z.infer<typeof SupplierCurrencySchema>;

const emptyToNull = (v: unknown) =>
    typeof v === "string" && v.trim() === "" ? null : v;

export const RequestSupplierSchema = z.object({
    code: z.preprocess(
        (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
        z
            .string()
            .trim()
            .max(15, "Kode tidak boleh lebih dari 15 karakter")
            .regex(/^[A-Za-z0-9-]+$/, "Kode hanya boleh huruf, angka, dan tanda hubung")
            .optional(),
    ),
    name: z
        .string()
        .trim()
        .min(1, "Nama supplier wajib diisi")
        .max(100, "Nama supplier tidak boleh lebih dari 100 karakter"),
    addresses: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
    country: z.preprocess(
        emptyToNull,
        z.string().trim().max(100, "Nama negara terlalu panjang").nullable().optional(),
    ),
    phone: z.preprocess(
        emptyToNull,
        z.string().trim().max(20, "Nomor telepon terlalu panjang").nullable().optional(),
    ),
    source: SupplierSourceSchema.default("LOCAL").optional(),
    currency: SupplierCurrencySchema.default("IDR").optional(),
});
export type RequestSupplierDTO = z.input<typeof RequestSupplierSchema>;

export const ResponseSupplierSchema = z.object({
    code: z.string(),
    name: z.string(),
    slug: z.string(),
    addresses: z.string().nullable(),
    country: z.string().nullable(),
    phone: z.string().nullable(),
    source: SupplierSourceSchema,
    currency: SupplierCurrencySchema,
    updated_by: z.string().nullable(),
    deleted_at: z.coerce.date().nullable(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
});
export type ResponseSupplierDTO = z.infer<typeof ResponseSupplierSchema>;

const queryBool = z.preprocess(
    (v) => (typeof v === "string" ? v === "true" : v),
    z.boolean(),
);

export const QuerySupplierSchema = z.object({
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z.enum(SUPPLIER_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    trash: queryBool.default(false).optional(),
    visibleColumns: z.string().trim().optional(),
});
export type QuerySupplierDTO = z.infer<typeof QuerySupplierSchema>;

export const SUPPLIER_EXPORT_COLUMN_KEYS = [
    "slug",
    "code",
    "name",
    "country",
    "phone",
    "currency",
    "source",
    "addresses",
    "updated_by",
    "created_at",
    "updated_at",
] as const;
export type SupplierExportColumnKey = (typeof SUPPLIER_EXPORT_COLUMN_KEYS)[number];

export const SUPPLIER_EXPORT_COLUMN_LABELS: Record<SupplierExportColumnKey, string> = {
    slug: "SLUG",
    code: "CODE",
    name: "NAME",
    country: "COUNTRY",
    phone: "PHONE",
    currency: "CURRENCY",
    source: "SOURCE",
    addresses: "ADDRESS",
    updated_by: "UPDATED BY",
    created_at: "CREATED AT",
    updated_at: "UPDATED AT",
};

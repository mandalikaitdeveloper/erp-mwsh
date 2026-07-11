import { z } from "zod";
import { SupplierSource } from "@/shared/types";

// 1:1 mirror of api-erp-mandalika `suppliers/supplier.schema.ts` (origin/staging
// 489b4d0). The mandalika Supplier is a lean master CRUD identified by `slug`
// (the BE never exposes a numeric `id`). It is a top-level resource at
// `/api/app/suppliers`; the RM module embeds suppliers by `supplier_slug`, so the
// material↔supplier price relation lives on the RM side, not here.
//
// ⚠️ This is the realigned master. The old api-erp supplier module (integer id,
// embedded supplier_materials price pivots, currency snapshots,
// `needs_currency_review`) still lives at `features/inventory/rm/supplier/` where
// the not-yet-migrated RM core consumes it; it will be removed when RM migrates.
//
// Source of truth is the route/controller/service, NOT the FE-integration doc:
// the doc's clean path (`/clean`) and bulk/restore return shapes are stale — see
// supplier.service.ts. Currency dropped `JPY` (BE enum is IDR|USD|CNY|EUR only).

// Source reuses the shared domain constant (single source of truth). Currency
// has no shared counterpart, so it stays local.
export const SUPPLIER_SOURCE_VALUES = SupplierSource;
export const SUPPLIER_CURRENCY_VALUES = ["IDR", "USD", "CNY", "EUR"] as const;

export const SupplierSourceSchema = z.enum(SUPPLIER_SOURCE_VALUES);
export type SupplierSourceDTO = z.infer<typeof SupplierSourceSchema>;

export const SupplierCurrencySchema = z.enum(SUPPLIER_CURRENCY_VALUES);
export type SupplierCurrencyDTO = z.infer<typeof SupplierCurrencySchema>;

// ─── Request (create; update = .partial() on the wire) ─────────────
// Blank free-text optionals → null so an untouched field never persists "".
const emptyToNull = (v: unknown) =>
    typeof v === "string" && v.trim() === "" ? null : v;

export const RequestSupplierSchema = z.object({
    // Optional on the wire: the BE auto-generates a code (immutable slug) when
    // omitted. A blank form field → undefined (auto-generate); when provided it
    // must be ≤15 chars, letters/digits/hyphens only.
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
// z.input so react-hook-form sees pre-default field types (json body).
export type RequestSupplierDTO = z.input<typeof RequestSupplierSchema>;

// ─── Response ──────────────────────────────────────────────────────
export const ResponseSupplierSchema = z.object({
    // Auto-generated, human-readable identifier. RM Import references suppliers
    // by this code (not the slug).
    code: z.string(),
    name: z.string(),
    slug: z.string(),
    addresses: z.string().nullable(),
    country: z.string().nullable(),
    phone: z.string().nullable(),
    source: SupplierSourceSchema,
    currency: SupplierCurrencySchema,
    updated_by: z.string().nullable(),
    deleted_at: z.coerce.date().nullable(), // BE ISO string → FE coerces to Date
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
});
export type ResponseSupplierDTO = z.infer<typeof ResponseSupplierSchema>;

// ─── Query ─────────────────────────────────────────────────────────
// Boolean query params arrive as `"true"/"false"` strings from the URL → coerce.
const queryBool = z.preprocess(
    (v) => (typeof v === "string" ? v === "true" : v),
    z.boolean(),
);

export const SUPPLIER_SORT_KEYS = ["name", "country", "updated_at", "created_at"] as const;

export const QuerySupplierSchema = z.object({
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z.enum(SUPPLIER_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    // BE viewing-trash flag (rows with deleted_at set).
    trash: queryBool.default(false).optional(),
});
// z.infer (not z.input): coerced fields type as `unknown` under z.input, which
// breaks apiFetch searchParams + the URL table-state typing.
export type QuerySupplierDTO = z.infer<typeof QuerySupplierSchema>;

// ─── Param / Bulk ──────────────────────────────────────────────────
export const ParamSupplierSchema = z.object({
    slug: z.string().trim().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierDTO = z.input<typeof ParamSupplierSchema>;

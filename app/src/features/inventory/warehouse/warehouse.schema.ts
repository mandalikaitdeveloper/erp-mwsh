import { z } from "zod";
import { WAREHOUSE_TYPE, OUTLET_TYPE, type WarehouseTypeDTO } from "@/shared/types";

// 1:1 mirror of api-erp-mandalika `warehouse/warehouse.schema.ts` (origin/staging
// 190c124). Warehouse (Gudang) is a lean master CRUD identified by `slug` (the BE
// never exposes a numeric `id`), mounted top-level at `/api/app/warehouse` and
// gated on the dedicated `warehouse:*` permission group.
//
// Source of truth is the route/controller/service, NOT the FE-integration doc
// ([[mandalika-contract-doc-stale]]). Notable shape vs the old api-erp warehouse:
// no `code`, `type` is now a NON-EMPTY ARRAY (a warehouse can serve FG, RM, or
// both), plus optional `address` + geo `latitude`/`longitude`. Trash lifecycle
// follows the RM route (DELETE /clean, PATCH /restore/:slug) — not supplier's.

// Human-readable labels for the two warehouse types (BE enum values are opaque).
export const WAREHOUSE_TYPE_LABELS: Record<WarehouseTypeDTO, string> = {
    FINISH_GOODS: "Finished Goods",
    RAW_MATERIAL: "Raw Material",
};

// Blank/whitespace free-text → null so an untouched optional field never
// persists "" (and, for the number coords, is not coerced to 0 by `z.coerce`).
const emptyToNull = (v: unknown) =>
    typeof v === "string" && v.trim() === "" ? null : v;

// ─── Request (create; update = .partial() on the wire) ─────────────
export const RequestWarehouseSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, "Nama gudang minimal 2 karakter")
        .max(100, "Nama gudang maksimal 100 karakter"),
    // BE: z.array(z.enum(WarehouseType)).min(1). Multi-select FG/RM.
    type: z
        .array(z.enum(WAREHOUSE_TYPE))
        .min(1, "Minimal 1 tipe gudang (FG/RM)"),
    address: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
    // Geo coords are optional. `.nullable()` short-circuits on null BEFORE
    // `z.coerce.number()` runs, so a blank field stays null (never coerced to 0).
    latitude: z.preprocess(
        emptyToNull,
        z.coerce
            .number()
            .min(-90, "Latitude harus antara -90 dan 90")
            .max(90, "Latitude harus antara -90 dan 90")
            .nullable()
            .optional(),
    ),
    longitude: z.preprocess(
        emptyToNull,
        z.coerce
            .number()
            .min(-180, "Longitude harus antara -180 dan 180")
            .max(180, "Longitude harus antara -180 dan 180")
            .nullable()
            .optional(),
    ),
});
// z.input so react-hook-form sees pre-default field types (json body).
export type RequestWarehouseDTO = z.input<typeof RequestWarehouseSchema>;

// ─── Response ──────────────────────────────────────────────────────
// An outlet this warehouse supplies (mandalika 496581e, outlet-crud release).
// `priority` is the outlet's supply ordering (1 = primary).
export const WarehouseSuppliedOutletSchema = z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    type: z.enum(OUTLET_TYPE),
    priority: z.number(),
    deleted_at: z.coerce.date().nullable(),
});
export type WarehouseSuppliedOutletDTO = z.infer<typeof WarehouseSuppliedOutletSchema>;

export const ResponseWarehouseSchema = z.object({
    slug: z.string(),
    name: z.string(),
    type: z.array(z.enum(WAREHOUSE_TYPE)),
    address: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
    // Supplied outlets, sorted asc by name. OPTIONAL because the BE `list`
    // endpoint omits this field (service returns Omit<…,"outlets">); only
    // detail / create / update include it.
    outlets: z.array(WarehouseSuppliedOutletSchema).optional(),
});
export type ResponseWarehouseDTO = z.infer<typeof ResponseWarehouseSchema>;

// ─── Query ─────────────────────────────────────────────────────────
// Boolean query params arrive as `"true"/"false"` strings from the URL → coerce.
const queryBool = z.preprocess(
    (v) => (typeof v === "string" ? v === "true" : v),
    z.boolean(),
);

// BE orderBy supports name | created_at | updated_at only.
export const WAREHOUSE_SORT_KEYS = ["name", "created_at", "updated_at"] as const;

export const QueryWarehouseSchema = z.object({
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(25).optional(),
    search: z.string().trim().optional(),
    // BE filters `type: { has }` — a single-value membership filter, not an array.
    type: z.enum(WAREHOUSE_TYPE).optional(),
    sortBy: z.enum(WAREHOUSE_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    // BE viewing-trash flag (rows with deleted_at set).
    trash: queryBool.default(false).optional(),
});
// z.infer (not z.input): coerced fields type as `unknown` under z.input, which
// breaks apiFetch searchParams + the URL table-state typing.
export type QueryWarehouseDTO = z.infer<typeof QueryWarehouseSchema>;

// ─── Param ─────────────────────────────────────────────────────────
export const ParamWarehouseSchema = z.object({
    slug: z.string().trim().min(1, "Slug gudang tidak valid"),
});
export type ParamWarehouseDTO = z.input<typeof ParamWarehouseSchema>;

import { z } from "zod";
import { OUTLET_TYPE, type OutletTypeDTO } from "@/shared/types";

// 1:1 mirror of api-erp-mandalika `outlet/outlet.schema.ts` (origin/staging
// 496581e). Outlet is a slug-identified master CRUD mounted top-level at
// `/api/app/outlet`, gated on the dedicated `outlet:*` permission group.
//
// Source of truth is the route/controller/service, NOT the FE-integration doc
// ([[mandalika-contract-doc-stale]]). Shape vs the old api-erp outlet: slug
// identity (no numeric id), `code` is now OPTIONAL (auto-generated `OUT-XXX`
// server-side when blank), and the mandatory supply route moved from
// `supply_warehouse_ids: number[]` → `supply_warehouse_slugs: string[]`.
// There is NO outlet import endpoint in mandalika — the stale FE import wizard
// was dropped. Trash lifecycle mirrors warehouse/RM (DELETE /clean, PATCH
// /restore/:slug).

export const OUTLET_TYPE_LABELS: Record<OutletTypeDTO, string> = {
    RETAIL: "Retail",
    ONLINE: "Online",
    POPUP: "Pop-up",
};

// Blank/whitespace free-text → null so an untouched optional field never
// persists "" (and, for the number coords, is not coerced to 0 by `z.coerce`).
const emptyToNull = (v: unknown) =>
    typeof v === "string" && v.trim() === "" ? null : v;

// ─── Supply route (outlet ← warehouse, ordered by priority) ────────
// BE returns supplies sorted asc by priority; priority = input order (1-based).
export const OutletSupplySchema = z.object({
    warehouse_slug: z.string(),
    name: z.string(),
    priority: z.number(),
});
export type OutletSupplyDTO = z.infer<typeof OutletSupplySchema>;

// ─── Request (create; update = .partial() on the wire) ─────────────
export const RequestOutletSchema = z.object({
    // Blank → null → BE auto-generates `OUT-<INITIALS>`; slug is never regenerated.
    code: z.preprocess(
        emptyToNull,
        z
            .string()
            .trim()
            .max(50, "Kode outlet maksimal 50 karakter")
            .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi")
            .nullable()
            .optional(),
    ),
    name: z
        .string()
        .trim()
        .min(2, "Nama outlet minimal 2 karakter")
        .max(100, "Nama outlet maksimal 100 karakter"),
    type: z.enum(OUTLET_TYPE).default("RETAIL"),
    phone: z.preprocess(
        emptyToNull,
        z.string().trim().max(20, "Nomor telepon maksimal 20 karakter").nullable().optional(),
    ),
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
    // MANDATORY supply route. Array ORDER determines priority (index + 1).
    // The BE additionally validates each slug exists, is not soft-deleted, and
    // is a FINISH_GOODS warehouse — surfacing a 400 naming the offenders.
    supply_warehouse_slugs: z
        .array(z.string().trim().min(1))
        .min(1, "Outlet harus di-supply oleh minimal 1 warehouse FG")
        .max(20, "Maksimal 20 warehouse pemasok per outlet")
        .refine((a) => new Set(a).size === a.length, "Warehouse pemasok tidak boleh duplikat"),
});
export type RequestOutletDTO = z.input<typeof RequestOutletSchema>;

// ─── Response ──────────────────────────────────────────────────────
export const ResponseOutletSchema = z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    type: z.enum(OUTLET_TYPE),
    phone: z.string().nullable(),
    address: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
    supplies: z.array(OutletSupplySchema),
});
export type ResponseOutletDTO = z.infer<typeof ResponseOutletSchema>;

// ─── Query ─────────────────────────────────────────────────────────
// Boolean query params arrive as `"true"/"false"` strings from the URL → coerce.
const queryBool = z.preprocess(
    (v) => (typeof v === "string" ? v === "true" : v),
    z.boolean(),
);

// BE orderBy supports code | name | type | created_at | updated_at.
export const OUTLET_SORT_KEYS = ["code", "name", "type", "created_at", "updated_at"] as const;

export const QueryOutletSchema = z.object({
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(25).optional(),
    // BE searches name OR code (case-insensitive).
    search: z.string().trim().optional(),
    type: z.enum(OUTLET_TYPE).optional(),
    sortBy: z.enum(OUTLET_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    trash: queryBool.default(false).optional(),
});
// z.infer (not z.input): coerced fields type as `unknown` under z.input, which
// breaks apiFetch searchParams + the URL table-state typing.
export type QueryOutletDTO = z.infer<typeof QueryOutletSchema>;

// ─── Param ─────────────────────────────────────────────────────────
export const ParamOutletSchema = z.object({
    slug: z.string().trim().min(1, "Slug outlet tidak valid"),
});
export type ParamOutletDTO = z.input<typeof ParamOutletSchema>;

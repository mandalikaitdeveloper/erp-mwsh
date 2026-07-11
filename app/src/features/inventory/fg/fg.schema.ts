import { z } from "zod";
import { GENDER, FG_STATUS } from "@/shared/types";

// 1:1 mirror of api-erp-mandalika `inventory/fg/fg.schema.ts` (origin/staging
// d94278e). The mandalika FG model is a flat master CRUD: `category`/`unit` are
// free-text strings the BE upserts via getOrCreate, `size` is a bare number (ML
// value). Lifecycle is a `status` enum (PENDING/ACTIVE/FAVOURITE) — there is no
// separate favourite flag. The planning fields (z_value/lead_time/distribution/
// safety) are sent FLAT in the request but returned NESTED under `forecast_param`
// (null when the caller lacks `inventory:fg-forecast:read`). The FG identifier on
// the wire is the `slug` (the BE no longer returns a numeric `id`).

// ─── Request (create; update = .partial() at consumer) ─────────────
const emptyToNull = (v: unknown) =>
    typeof v === "string" && v.trim() === "" ? null : v;

export const RequestFGSchema = z.object({
    code: z
        .string()
        .trim()
        .max(100, "Kode produk tidak boleh lebih dari 100 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi"),
    name: z
        .string()
        .trim()
        .min(5, "Nama produk minimal 5 karakter")
        .max(100, "Nama produk tidak boleh melebihi 100 karakter"),
    size: z.coerce
        .number({ error: "Ukuran tidak boleh kosong" })
        .int()
        .min(1, "Ukuran minimal 1"),
    gender: z.enum(GENDER).default("UNISEX").optional(),
    status: z.enum(FG_STATUS).default("ACTIVE").optional(),
    // Blank free-text inputs → null, so the BE getOrCreate never mints an empty
    // category/unit record from an untouched field.
    category: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
    unit: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
    // BE request mirror is `z.string().optional()` (non-nullable). The response
    // CAN be null (see ResponseFGSchema), so the edit form coalesces null→"" on
    // reset before it reaches this schema — never send null or the BE 422s.
    description: z.string().trim().optional(),
    z_value: z.coerce.number().default(1.65).optional(),
    lead_time: z.coerce
        .number()
        .int()
        .min(0, "Lead time minimal 0 hari")
        .default(14)
        .optional(),
    distribution_percentage: z.coerce.number().min(0).max(100).default(0).optional(),
    safety_percentage: z.coerce.number().min(0).max(100).default(0).optional(),
});
// z.input so react-hook-form sees the pre-coercion field types (json body — the
// coerced fields serialise fine; QueryFGDTO below uses z.infer for searchParams).
export type RequestFGDTO = z.input<typeof RequestFGSchema>;

// ─── Forecast params (nested in the response; gated by fg-forecast:read) ──
export const ForecastParamSchema = z.object({
    z_value: z.number(),
    lead_time: z.number(),
    distribution_percentage: z.number(),
    safety_percentage: z.number(),
});
export type ForecastParamDTO = z.infer<typeof ForecastParamSchema>;

// ─── Response (flat fields; FE formats display) ────────────────────
export const ResponseFGSchema = z.object({
    code: z.string(),
    slug: z.string(),
    name: z.string(),
    gender: z.enum(GENDER),
    status: z.enum(FG_STATUS),
    size: z.number().nullable(), // ML value — UI renders "${size} ML"
    category: z.string().nullable(),
    unit: z.string().nullable(),
    description: z.string().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.coerce.date(), // BE ISO string → FE coerces to Date
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
    // Null when the account lacks `inventory:fg-forecast:read` (BE strips it).
    forecast_param: ForecastParamSchema.nullable(),
});
export type ResponseFGDTO = z.infer<typeof ResponseFGSchema>;

// ─── Query ─────────────────────────────────────────────────────────
// Boolean query params arrive as `"true"/"false"` strings from the URL → coerce.
const queryBool = z
    .preprocess((v) => (typeof v === "string" ? v === "true" : v), z.boolean());

export const QueryFGSchema = z.object({
    // Lookup filters mirror the BE (a8374d9): after the Unit/FgCategory/
    // FinishGoodSize PKs moved to Int autoincrement, the BE query coerces these
    // to numbers (`z.coerce.number()`). The FG filter UI currently only exposes
    // gender + status, so these stay unwired — kept as a faithful mirror so a
    // future id-based filter sends the correct (numeric) type.
    category_id: z.coerce.number().int().positive().optional(),
    size_id: z.coerce.number().int().positive().optional(),
    unit_id: z.coerce.number().int().positive().optional(),
    gender: z.enum(GENDER).optional(),
    status: z.enum(FG_STATUS).optional(),
    // BE viewing-trash flag (rows with deleted_at set).
    trash: queryBool.default(false).optional(),
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z
        .enum(["code", "name", "created_at", "updated_at"])
        .default("updated_at")
        .optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    // Comma-separated export column allowlist (export only).
    visibleColumns: z.string().optional(),
});
export type QueryFGDTO = z.infer<typeof QueryFGSchema>;

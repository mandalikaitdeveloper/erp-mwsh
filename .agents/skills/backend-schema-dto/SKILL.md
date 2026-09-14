---
name: backend-schema-dto
description: Use when creating or modifying Zod validation schemas and DTOs in `[feature].schema.ts` for ERP Flamboyan — Request/Response/Query/Param schemas, type exports as DTOs, static type contract between layers. Second layer of backend-dev-flow, after database, before service.
---

# Backend — Zod Schema & DTO

Static type contract layer. Schema = single source of truth for request/response shapes used by service, controller, and frontend.

**Location (source):** `packages/shared/src/<path>/[feature].schema.ts` (`<path>` mirrors the BE module tree, minus `application/`).
**BE module file** `apps/api/src/modules/application/[feature]/[feature].schema.ts` re-exports the contract:
```ts
export * from "@erp/shared/<path>/[feature].schema";
// + BE-internal schemas here (service/worker payloads that never cross the wire)
```
The frontend imports the same `@erp/shared/<path>/[feature].schema` directly — no mirror.

## Iron Law: Base Schema Only in Schema File

**Schema file exports base schemas only.** No `RequestCreate*`, `RequestUpdate*`, or derived variants.
No `.partial()`, `.pick()`, `.omit()`, `.merge()` on shared schemas inside the schema file — ever.

All utilities (`.partial()`, `.pick()`, `.omit()`) are applied at the **consumer layer** (routes, controller, service) — never in the schema file.

```ts
// ❌ FORBIDDEN — never export variants from schema file
export const RequestCreateUserSchema = RequestUserSchema;
export const RequestUpdateUserSchema = RequestUserSchema.partial();

// ❌ FORBIDDEN — never named DTO export for a derivative
export type RequestUpdateUserDTO = Partial<RequestUserDTO>;

// ✅ REQUIRED — base schema + DTO pair only
export const RequestUserSchema = z.object({ ... });
export type RequestUserDTO = z.input<typeof RequestUserSchema>;

// ✅ REQUIRED — consumer inlines the derivative in function signature
export const update = (id: string, body: Partial<Omit<RequestUserDTO, "status">>, ...): Promise<ResponseUserDTO> =>
    apiFetch(`/${id}`, { method: "PATCH", json: body });
```

## Export Contract (4 pairs — conditional on CRUD)

| Export | Type helper | Notes |
|--------|-------------|-------|
| `Request[Feature]Schema` + `Request[Feature]DTO` | `z.input<>` | All possible request body fields |
| `Response[Feature]Schema` + `Response[Feature]DTO` | `z.infer<>` | Single schema for detail AND list items |
| `Query[Feature]Schema` + `Query[Feature]DTO` | `z.infer<>` | Validated GET list/search values |
| `Param[Feature]Schema` + `Param[Feature]DTO` | `z.infer<>` | Validated route params like `/:id` |

Use `z.input<>` only for JSON Request DTOs. Use validated output (`z.infer<>`) for Query,
Param, and Response DTOs.

**Read-only modules** (GET-only master data, e.g. `master/rm-category`, `master/size`) only export
Query + Response pairs. Do NOT export dead Request or Param schemas that no route validates.

**Import/Sheet-sync sub-modules** follow their own patterns (Request + Param + Response, no Query).

**Enums:** import canonical arrays from `@erp/shared/enums` (value-matched to Prisma). Never redefine inline;
never `import { X } from "@prisma/client"` — that would leak Prisma into `@erp/shared` and the frontend.
Example: `import { SupplierSource } from "@erp/shared/enums"; source: z.enum(SupplierSource)`.

## Strict Schemas — NO `z.coerce()` (HARD BAN)

**`z.coerce.*` is FORBIDDEN across all production TS/TSX.** R009 (backend/shared) and F007
(frontend) machine-gate the ban.
`z.coerce.number()` / `z.coerce.boolean()` / `z.coerce.date()` silently convert values, which
hides type bugs, makes invalid input look valid, and breaks the strict contract between BE and FE.
The contract schema must declare the **exact** runtime type it expects; coercion/normalization
happens at the **boundary that owns the conversion**, never inside the schema.

Replacement by schema kind:

| Schema | Was | Required instead |
|--------|-----|------------------|
| **Request (JSON body)** | `z.coerce.number()` | `z.number()` — the FE form converts strings→numbers *before* `apiFetch` (e.g. `valueAsNumber`, `Number()`), so the wire payload is already a number. |
| **Query / Param (URL strings)** | `z.coerce.number()` | Shared `zQueryNumber.pipe(z.number()...)`; use `zQueryBool` for URL booleans. These boundary helpers validate conversion. |
| **Response date** | `z.coerce.date()` | Shared `zDate`, which accepts a native `Date` or a validated ISO date/date-time wire string and outputs `Date`. |

```ts
// ❌ FORBIDDEN — silent coercion, hides bugs
page: z.coerce.number().int().min(1).default(1),
created_at: z.coerce.date(),
id: z.coerce.number().int().positive(),

// ✅ REQUIRED — shared, validated boundary helpers
page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
id:   zQueryNumber.pipe(z.number().int().positive()),
created_at: zDate,
```

**Rule of thumb:** URL query/param conversion belongs in shared `zQueryNumber` / `zQueryBool`,
followed by `.pipe(<strict schema>)`. For JSON bodies, the producer (FE form/caller) sends the
already-correct type, so schemas stay strict (`z.number()`, `z.boolean()`).

## Complete Example

```ts
import { z } from "zod";
import { STATUS } from "../enums.js";
import { zDate, zQueryNumber } from "../lib/boundary.js";

export const RequestUserSchema = z.object({
    name:        z.string().min(1),
    email:       z.string().email(),
    role_id:     z.number().int().positive(),
    is_active:   z.boolean().optional(),
    status:      z.enum(STATUS),
});
export type RequestUserDTO = z.input<typeof RequestUserSchema>;

export const ResponseUserSchema = z.object({
    id:         z.number(),
    name:       z.string(),
    email:      z.string(),
    is_active:  z.boolean(),
    status:     z.enum(STATUS),
    created_at: zDate,
});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;

export const QueryUserSchema = z.object({
    search: z.string().optional(),
    page:   zQueryNumber.pipe(z.number().int().min(1)).default(1),
    take:   zQueryNumber.pipe(z.number().int().min(1).max(100)).default(20),
});
export type QueryUserDTO = z.infer<typeof QueryUserSchema>;

export const ParamUserSchema = z.object({
    id: zQueryNumber.pipe(z.number().int().positive()),
});
export type ParamUserDTO = z.infer<typeof ParamUserSchema>;
```

## Rules

- **Paginated list response = `PaginatedResponse<ResponseFeatureDTO, QueryFeatureDTO>`** at consumer (import from `@erp/shared`). No `ResponseListFeatureSchema` or per-feature pagination wrapper — the generic `PaginatedResponse<T, Q>` is the single source. BE service returns `PaginatedResponse<ResponseUserDTO, QueryUserDTO>`; FE service declares `Promise<PaginatedResponse<ResponseUserDTO, QueryUserDTO>>`.
- **Non-paginated option/lookup response = an array of the shared item DTO.** If an endpoint intentionally returns a projection (for example, position selector fields), define one shared `Response[Feature]OptionSchema` + `Response[Feature]OptionDTO` for that wire item, then return `Response[Feature]OptionDTO[]` directly from service/controller and parse that array in FE query/service/component consumers. Do not create `Response[Feature]OptionListSchema`, `Response[Feature]OptionListDTO`, `{ items: ... }` wrappers, or re-use the full `Response[Feature]DTO` when it would expose unrelated fields.
- **No named derivative DTO exports.** Update/create variants like `Partial<Omit<RequestUserDTO, "status">>` live inline in the function signature (BE service, FE service, route handler). Never export them as named types from schema or service files.
- **Param schemas are route-validated only.** The route uses `validate("param", ParamUserSchema)`. Neither BE service nor FE service imports ParamDTO — they use raw `string`/`number` for ID params.
- Frontend imports the same schema from `@erp/shared` — one source, no mirror to drift (see `frontend-schema-dto`)
- Validate in route via `validate("json", RequestUserSchema)` — don't duplicate in controller/service
- Linter R005 enforces: every exported `XSchema` must have matching `XDTO`

## Red Flags — STOP

- `z.object({...})` similar to another schema in same file → consumer should `.partial()`/`.pick()`
- Named export `RequestCreate*` or `RequestUpdate*` in schema file → delete, move to consumer
- Exported `type RequestUpdateXDTO = Partial<RequestXDTO>` anywhere (schema OR service file) → inline the `Partial<>` in function param
- Manual `interface { field: string }` DTO → derive it from its schema
- Exported schema without DTO → add DTO export
- `USER_STATUS` / inline array → use canonical enum from `@erp/shared/enums`
- `z.input<>` for Query or Param DTO → use validated output via `z.infer<>`
- `ResponseListFeatureSchema` → delete, use `PaginatedResponse` at consumer
- `z.coerce.*` (`.number()` / `.boolean()` / `.date()` / any) in production TS/TSX → hard failure under R009/F007
- Raw `transform(Number)` for Query/Param → use shared `zQueryNumber`; do not duplicate boundary logic
- String-only response date transform → use shared `zDate` so native `Date` and validated ISO wire values share one output contract

## Cross-References

- `backend-dev-flow` — end-to-end orchestrator
- `backend-database` — Prisma model (previous layer)
- `backend-service` — consumes `RequestFeatureDTO` / `Partial<RequestFeatureDTO>`
- `backend-controller-routes` — `validate("json", RequestFeatureSchema.partial())` inline in route; `validate("param", ParamFeatureSchema)` on every `/:id` route
- `frontend-schema-dto` — frontend imports this schema directly from `@erp/shared`

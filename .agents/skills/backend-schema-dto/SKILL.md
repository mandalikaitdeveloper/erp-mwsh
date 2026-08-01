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
| `Query[Feature]Schema` + `Query[Feature]DTO` | `z.input<>` | GET list/search query params |
| `Param[Feature]Schema` + `Param[Feature]DTO` | `z.input<>` | Route params like `/:id` |

Use `z.input<>` for Request/Query/Param (pre-transform values). Use `z.infer<>` for Response.

**Read-only modules** (GET-only master data, e.g. `master/rm-category`, `master/size`) only export
Query + Response pairs. Do NOT export dead Request or Param schemas that no route validates.

**Import/Sheet-sync sub-modules** follow their own patterns (Request + Param + Response, no Query).

**Enums:** import canonical arrays from `@erp/shared/enums` (value-matched to Prisma). Never redefine inline;
never `import { X } from "@prisma/client"` — that would leak Prisma into `@erp/shared` and the frontend.
Example: `import { SupplierSource } from "@erp/shared/enums"; source: z.enum(SupplierSource)`.

## Complete Example

```ts
import { z } from "zod";
import { STATUS } from "../enums.js";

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
    created_at: z.coerce.date(),
});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;

export const QueryUserSchema = z.object({
    search: z.string().optional(),
    page:   z.coerce.number().int().min(1).default(1).optional(),
    take:   z.coerce.number().int().min(1).max(100).default(20).optional(),
});
export type QueryUserDTO = z.input<typeof QueryUserSchema>;

export const ParamUserSchema = z.object({
    id: z.coerce.number().int().positive(),
});
export type ParamUserDTO = z.input<typeof ParamUserSchema>;
```

## Rules

- **List response = `PaginatedResponse<ResponseFeatureDTO, QueryFeatureDTO>`** at consumer (import from `@erp/shared`). No `ResponseListFeatureSchema` or per-feature pagination wrapper — the generic `PaginatedResponse<T, Q>` is the single source. BE service returns `PaginatedResponse<ResponseUserDTO, QueryUserDTO>`; FE service declares `Promise<PaginatedResponse<ResponseUserDTO, QueryUserDTO>>`.
- **No named derivative DTO exports.** Update/create variants like `Partial<Omit<RequestUserDTO, "status">>` live inline in the function signature (BE service, FE service, route handler). Never export them as named types from schema or service files.
- **Param schemas are route-validated only.** The route uses `validate("param", ParamUserSchema)`. Neither BE service nor FE service imports ParamDTO — they use raw `string`/`number` for ID params.
- Frontend imports the same schema from `@erp/shared` — one source, no mirror to drift (see `frontend-schema-dto`)
- Validate in route via `validate("json", RequestUserSchema)` — don't duplicate in controller/service
- Linter R005 enforces: every exported `XSchema` must have matching `XDTO`

## Red Flags — STOP

- `z.object({...})` similar to another schema in same file → consumer should `.partial()`/`.pick()`
- Named export `RequestCreate*` or `RequestUpdate*` in schema file → delete, move to consumer
- Exported `type RequestUpdateXDTO = Partial<RequestXDTO>` anywhere (schema OR service file) → inline the `Partial<>` in function param
- Manual `interface { field: string }` DTO → use `z.input<>`
- Exported schema without DTO → add DTO export
- `USER_STATUS` / inline array → use canonical enum from `@erp/shared/enums`
- `z.infer<>` for Query DTO → use `z.input<>`
- `ResponseListFeatureSchema` → delete, use `PaginatedResponse` at consumer

## Cross-References

- `backend-dev-flow` — end-to-end orchestrator
- `backend-database` — Prisma model (previous layer)
- `backend-service` — consumes `RequestFeatureDTO` / `Partial<RequestFeatureDTO>`
- `backend-controller-routes` — `validate("json", RequestFeatureSchema.partial())` inline in route; `validate("param", ParamFeatureSchema)` on every `/:id` route
- `frontend-schema-dto` — frontend imports this schema directly from `@erp/shared`

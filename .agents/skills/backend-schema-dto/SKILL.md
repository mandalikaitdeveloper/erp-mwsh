---
name: backend-schema-dto
description: Use when creating or modifying Zod validation schemas and DTOs in `[feature].schema.ts` for ERP Mandalika — Request/Response/Query/Param schemas, type exports as DTOs, static type contract between layers. Second layer of backend-dev-flow, after database, before service.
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

All utilities (`.partial()`, `.pick()`, `.omit()`) are applied at the **consumer layer** (routes, controller, service) — never in the schema file.

```ts
// ❌ FORBIDDEN — never export variants from schema file
export const RequestCreateUserSchema = RequestUserSchema;
export const RequestUpdateUserSchema = RequestUserSchema.partial();

// ✅ REQUIRED — base schema + DTO pair only
export const RequestUserSchema = z.object({ ... });
export type RequestUserDTO = z.input<typeof RequestUserSchema>;
// Consumer calls .partial() / .pick() themselves
```

## Export Contract (exactly 4 pairs)

| Export | Type helper | Notes |
|--------|-------------|-------|
| `Request[Feature]Schema` + `Request[Feature]DTO` | `z.input<>` | All possible request body fields |
| `Response[Feature]Schema` + `Response[Feature]DTO` | `z.infer<>` | Single schema for detail AND list |
| `Query[Feature]Schema` + `Query[Feature]DTO` | `z.input<>` | GET list/search query params |
| `Param[Feature]Schema` + `Param[Feature]DTO` | `z.input<>` | Route params like `/:id` |

Use `z.input<>` for Request/Query/Param (pre-transform values). Use `z.infer<>` for Response.

**Enums:** import canonical arrays from `@erp/shared/enums` (value-matched to Prisma). Never redefine inline; never `import { X } from "@prisma/client"` — that would leak Prisma into `@erp/shared` and the frontend. Example: `import { SupplierSource } from "@erp/shared/enums"; source: z.enum(SupplierSource)`.

## Complete Example

```ts
import { z } from "zod";

export const RequestUserSchema = z.object({
    name:        z.string().min(1),
    email:       z.string().email(),
    role_id:     z.number().int().positive(),
    is_active:   z.boolean().optional(),
});
export type RequestUserDTO = z.input<typeof RequestUserSchema>;

export const ResponseUserSchema = z.object({
    id:         z.number(),
    name:       z.string(),
    email:      z.string(),
    is_active:  z.boolean(),
    created_at: z.coerce.date(),
});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;

export const QueryUserSchema = z.object({
    search: z.string().optional(),
    page:   z.coerce.number().int().min(1).default(1),
    limit:  z.coerce.number().int().min(1).max(100).default(20),
});
export type QueryUserDTO = z.input<typeof QueryUserSchema>;

export const ParamUserSchema = z.object({
    id: z.coerce.number().int().positive(),
});
export type ParamUserDTO = z.input<typeof ParamUserSchema>;
```

## Rules

- List type = `Array<ResponseFeatureDTO>` at consumer — no `ResponseListFeatureSchema`
- Frontend imports the same schema from `@erp/shared` — one source, no mirror to drift (see `frontend-schema-dto`)
- Validate in route via `validate("json", RequestUserSchema)` — don't duplicate in controller/service
- Linter R005 enforces: every exported `XSchema` must have matching `XDTO`

## Red Flags — STOP

- `z.object({...})` similar to another schema in same file → consumer should `.partial()`/`.pick()`
- Named export `RequestCreate*` or `RequestUpdate*` in schema file → delete, move to consumer
- Manual `interface { field: string }` DTO → use `z.input<>`
- Exported schema without DTO → add DTO export

## Cross-References

- `backend-dev-flow` — end-to-end orchestrator
- `backend-database` — Prisma model (previous layer)
- `backend-service` — consumes `RequestFeatureDTO` / `Partial<RequestFeatureDTO>`
- `backend-controller-routes` — `validate("json", RequestFeatureSchema.partial())` inline in route
- `frontend-schema-dto` — frontend imports this schema directly from `@erp/shared`

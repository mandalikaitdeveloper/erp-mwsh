---
name: frontend-schema-dto
description: Use when creating or modifying Zod schemas and DTOs in the frontend feature folder of ERP Mandalika (TanStack Start) — [feature].schema.ts must mirror backend Zod schema 1:1, with z.input/z.infer exports, STATUS from @/shared/types, z.coerce.date(). First layer of the data/server layer in frontend-dev-flow.
---

# Frontend — Zod Schema & DTO (Data Layer)

First data/server layer. Frontend schema is a **1:1 mirror of the backend Zod schema** — single source of truth consumed by service and hooks.

**Location:** `app/src/features/[module]/[module].schema.ts`
Sub-module: `app/src/features/[module]/[sub]/[sub].schema.ts` (leaf-prefix)

## Step 1 — Schema & DTO

Before writing frontend schema, read `api/src/modules/application/[module]/[sub]/[sub].schema.ts`. Field names, enum values, optional/required, and defaults MUST match exactly. Any diff = runtime bug.

```ts
import z from "zod";
import { STATUS } from "@/shared/types";

export const Request[Feature]Schema = z.object({
    name: z.string().min(3).max(100),
    status: z.enum(STATUS).default("PENDING").optional(),
});

export const Response[Feature]Schema = Request[Feature]Schema.extend({
    id: z.number(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});

export const Query[Feature]Schema = z.object({
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    search: z.string().optional(),
    status: z.enum(STATUS).optional(),
    sortBy: z.enum(["name", "created_at", "updated_at"]).default("created_at"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type Request[Feature]DTO = z.input<typeof Request[Feature]Schema>;
export type Response[Feature]DTO = z.infer<typeof Response[Feature]Schema>;
export type Query[Feature]DTO = z.infer<typeof Query[Feature]Schema>;
```

## Rules

- `z.input<>` for Request DTOs; `z.infer<>` for Response and Query DTOs.
- `STATUS` from `@/shared/types` — never re-define locally.
- `z.coerce.date()` for all date fields from the API.
- Field names, enum values, optional/required, defaults must match backend schema exactly.
- `Query[Feature]Schema` also used for `validateSearch` in route → type-safe URL state (see `frontend-query-hooks` TableState).

## Cross-References

- `frontend-dev-flow` — orchestrator + directory/naming (leaf-prefix)
- `frontend-service` — consumes DTOs for method signatures and return types
- `frontend-query-hooks` — `Query[Feature]Schema` used in `validateSearch` + queryOptions
- `backend-schema-dto` — source schema to mirror (end-to-end contract)

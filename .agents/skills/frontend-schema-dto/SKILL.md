---
name: frontend-schema-dto
description: Use when a frontend feature (TanStack Start, ERP Mandalika) needs request/response/query DTOs — the contract now lives in `@erp/shared`, imported directly (no local mirror). Covers importing shared schemas, deriving DTOs, enums from `@erp/shared`, and the optional local `.extend()` for form-only fields. Data-layer entry of frontend-dev-flow.
---

# Frontend — Zod Schema & DTO (Data Layer)

The BE↔FE contract is a **single source** in `@erp/shared`. The frontend **imports it directly** — there is no hand-copied mirror file and no drift.

**Import location:** `@erp/shared/<path>/[feature].schema` (`<path>` mirrors the BE module tree, e.g. `master/unit/unit.schema`). Enums from `@erp/shared`.

## Step 1 — Import the contract

```ts
import {
    RequestUnitSchema,
    type RequestUnitDTO,
    ResponseUnitSchema,
    type ResponseUnitDTO,
    QueryUnitSchema,
    type QueryUnitDTO,
} from "@erp/shared/master/unit/unit.schema";
import { STATUS } from "@erp/shared";
```

**Rules:**
- **Do NOT re-declare the schema.** Import `Request/Response/Query/Param[Feature]Schema` + `[Feature]DTO` from `@erp/shared`. The shared file already exports both halves (R005).
- **Enums from `@erp/shared`** — never `@/shared/types`, never a local copy.
- DTO helpers come from the shared file: `z.input<>` for Request/Query/Param, `z.infer<>` for Response. Response dates are `z.coerce.date()` (shared handles it).
- Use `Query[Feature]Schema` in `validateSearch` for type-safe URL state (see `frontend-query-hooks`).

## Step 2 — FE-only fields (only when needed)

If a form needs a field that is NOT part of the wire contract (e.g. `confirm_password`), create `apps/web/src/features/<module>/[feature].schema.ts` containing ONLY the extension:

```ts
import { RequestUnitSchema } from "@erp/shared/master/unit/unit.schema";
import { z } from "zod";

// Form-only superset — never sent verbatim to the API.
export const RequestUnitFormSchema = RequestUnitSchema.extend({
    confirm: z.string(),
});
export type RequestUnitFormDTO = z.input<typeof RequestUnitFormSchema>;
```

No FE-only field → no file. Do not create a local file just to re-export the shared schema.

## Transition (until SP4)

Existing FE modules still carry a hand-copied local mirror schema. **Leave them** — do not migrate mid-unrelated-task. Full FE migration (delete mirrors, repoint imports, reorg paths to match BE) is tracked as SP4.

## Red Flags — STOP

- Re-declaring `Request/Response[Feature]Schema` in a feature file → import from `@erp/shared` instead.
- `import { STATUS } from "@/shared/types"` → use `@erp/shared`.
- `z.string().datetime()` for a date field → the shared Response uses `z.coerce.date()`.
- Creating a local `[feature].schema.ts` that only re-exports the shared one → delete it, import directly.

## Cross-References

- `frontend-dev-flow` — orchestrator + directory/naming.
- `frontend-service` — consumes the imported DTOs (next layer).
- `frontend-query-hooks` — `Query[Feature]Schema` in `validateSearch` + queryOptions.
- `backend-schema-dto` — where the shared schema is authored (the contract source).
- `frontend-ui-design` — components consume `Response[Feature]DTO`.

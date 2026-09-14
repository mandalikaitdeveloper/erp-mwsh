---
name: frontend-schema-dto
description: Use when a frontend feature (TanStack Start, ERP Flamboyan) needs request/response/query DTOs — the contract now lives in `@erp/shared`, imported directly (no local mirror). Covers importing shared schemas, deriving DTOs, enums from `@erp/shared`, and the optional local `.extend()` for form-only fields. Data-layer entry of frontend-dev-flow.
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
import { STATUS, type PaginatedResponse } from "@erp/shared";
```

**Rules:**
- **Do NOT re-declare the schema.** Import `Request/Response/Query/Param[Feature]Schema` + `[Feature]DTO` from `@erp/shared`. The shared file already exports both halves (R005).
- **Enums from `@erp/shared`** — never `@/shared/types`, never a local copy.
- **Paginated list response = `PaginatedResponse<ResponseFeatureDTO, QueryFeatureDTO>`** from `@erp/shared`. Never define a local pagination wrapper — the generic is the single source. Available via `import type { PaginatedResponse } from "@erp/shared"`.
- **Non-paginated option/lookup response = `Response[Feature]OptionDTO[]` from `@erp/shared`.** For a deliberate projection (for example, position selector fields), import the shared `Response[Feature]OptionSchema`/`Response[Feature]OptionDTO`, parse `Response[Feature]OptionSchema.array()` at the service/query boundary, and pass the array to components. Never add a local `Response[Feature]OptionListSchema`, `Response[Feature]OptionListDTO`, `{ items: ... }` wrapper, or use the full response DTO merely to avoid defining the minimal shared projection.
- DTO helpers come from the shared file: Request JSON DTO = `z.input<>`; Query, Param, and Response DTOs = validated output via `z.infer<>`.
- Request JSON numbers/booleans are strict `z.number()` / `z.boolean()`; forms convert values before `apiFetch`.
- URL numeric/boolean conversion stays in shared `zQueryNumber` / `zQueryBool`. Response dates use shared `zDate`, which accepts native `Date` or a validated ISO date/date-time wire string and outputs `Date`.
- Use `Query[Feature]Schema` in `validateSearch` for type-safe URL state (see `frontend-query-hooks`).
- **Param schemas stay in shared only.** The FE service layer uses raw `string` / `number` for ID params — never imports `ParamFeatureDTO` or `ParamFeatureSchema`. Only the BE route validates params.
- If the FE query needs extra fields beyond the shared `Query[Feature]Schema` (e.g. `sortBy`, `sortOrder`), `.merge()` a local sort schema — this is the ONE exception to the no-derivative rule, because TanStack Router `validateSearch` needs the full URL state. Keep the sort/UI fields in `Query[Feature]Schema` at FE level; never push them up to shared.

## Step 2 — FE-only fields (only when needed)

If a form needs a field that is NOT part of the wire contract (e.g. `confirm_password`, stricter FE-side validation), create `apps/web/src/features/<module>/[feature].schema.ts` containing ONLY the extension:

```ts
import { RequestUnitSchema } from "@erp/shared/master/unit/unit.schema";
import { z } from "zod";

// Form-only superset — never sent verbatim to the API.
// The service file imports RequestUnitDTO from shared for the actual API call.
export const RequestUnitFormSchema = RequestUnitSchema.extend({
    confirm: z.string(),
    slug: z.string().regex(/^[a-z0-9-]+$/, "Slug may contain only lowercase letters, numbers, and hyphens (-)"),
});
export type RequestUnitFormDTO = z.input<typeof RequestUnitFormSchema>;
```

**FE-only extension rules:**
- Only `Request[Feature]Schema` may be extended — never `Response[Feature]Schema` or `Param[Feature]Schema`.
- The `.extend()` adds fields that exist ONLY in the form (stricter regex, confirm password). Do NOT use `ResponseSchema.extend()` to "add missing fields" — fix the shared schema instead.
- The form component uses the extended schema for `zodResolver`; the service layer imports `RequestDTO` from shared for the actual API call. Two different DTOs for two different layers.
- No FE-only field → no file. Do not create a local file just to re-export the shared schema.

## Step 3 — Consumer layer (never in schema file)

Derivative types (`Partial<RequestDTO>`, `Omit<RequestDTO, "status">`) live **inline in the function signature** — never as named exports in schema or service files:

```ts
// ❌ FORBIDDEN — named derivative export anywhere
export type RequestUpdateUserDTO = Partial<RequestUserDTO>;

// ❌ FORBIDDEN — .partial()/.omit() on shared schema in FE schema file
export const RequestUpdateSchema = RequestSchema.pick({ name: true }).partial();

// ✅ REQUIRED — inline in service function signature
export const update = (
    id: string,
    body: Partial<Omit<RequestUserDTO, "status">>,
): Promise<ResponseUserDTO> =>
    apiFetch(`/users/${id}`, { method: "PATCH", json: body });
```

## Red Flags — STOP

- Re-declaring `Request/Response[Feature]Schema` in a feature file → import from `@erp/shared` instead.
- `import { STATUS } from "@/shared/types"` → use `@erp/shared`.
- `z.coerce.*` anywhere in production TS/TSX → hard failure under F007/R009; convert form values before `apiFetch` and use the existing shared boundary helpers.
- `z.input<>` for a Query or Param DTO → shared contract must expose validated output via `z.infer<>`.
- Raw `transform(Number)` for URL values → use shared `zQueryNumber`; response date transform → use shared `zDate`.
- Creating a local `[feature].schema.ts` that only re-exports the shared one → delete it, import directly.
- `.extend()` on `Response[Feature]Schema` → fix the shared schema, never patch response shapes locally.
- `.partial()` / `.pick()` / `.omit()` on shared schema inside a `.schema.ts` file → move to consumer (dialog/hook/service function signature).
- Named `export type RequestUpdateXDTO` in schema or service file → inline `Partial<Omit<...>>` in function param.
- Re-exporting `ParamFeatureSchema` or `ParamFeatureDTO` → FE never consumes param schemas; delete the re-export.
- Local `ResponseXListSchema` or pagination wrapper → use `PaginatedResponse<T, Q>` from `@erp/shared`; for non-paginated options, use the shared item schema array directly.

## Cross-References

- `frontend-dev-flow` — orchestrator + directory/naming.
- `frontend-service` — consumes the imported DTOs (next layer).
- `frontend-query-hooks` — `Query[Feature]Schema` in `validateSearch` + queryOptions.
- `backend-schema-dto` — where the shared schema is authored (the contract source).
- `frontend-ui-design` — components consume `Response[Feature]DTO`.

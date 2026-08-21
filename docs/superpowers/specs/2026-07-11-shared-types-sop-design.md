# Shared-Types SOP (SP1) — Design Spec

- **Date:** 2026-07-11
- **Status:** Approved (brainstorm), pending implementation plan
- **Sub-project:** SP1 of 4 (SP2 skills update · SP3 BE↔FE parity gate · SP4 FE cleanup). SP1 is foundational — SP2/SP3/SP4 derive from it.
- **Scope:** Replace the hand-mirrored BE→FE zod-schema duplication with a single source in `@erp/shared`, and migrate all BE-backed modules to it.

---

## 1. Goal

Kill the manual 1:1 schema mirror between backend and frontend. Make `@erp/shared` the single source of truth for the BE↔FE contract (request/response/query/param zod schemas + enums + HTTP envelope), consumed by both sides. Eliminate schema drift (`Diff = bug runtime`) by construction.

## 2. Non-Goals

- Migrating FE transport from `apiFetch` to Hono RPC (`hc<AppType>`). Transport stays `apiFetch`; the RPC client remains dormant. Separate future decision.
- Rewriting the `backend-schema-dto` / `frontend-schema-dto` / `*-dev-flow` skills — that is **SP2** (this spec defines the rules SP2 encodes).
- Building the BE↔FE module-parity gate — that is **SP3**.
- Deleting premature FE-only modules — that is **SP4**.
- Migrating FE-only modules with no BE counterpart (see §5 scope).

## 3. Current State (facts)

- **BE contract** (`backend-schema-dto`): per feature, 4 schema pairs in `apps/api/src/modules/application/[module]/[feature].schema.ts` — `Request`/`Query`/`Param` via `z.input<>`, `Response` via `z.infer<>`. Response already uses **string dates** (`z.string().datetime()`) because Hono serializes to JSON. R005 linter enforces `XSchema`↔`XDTO` pairing. Base-schema-only iron law (consumers apply `.partial()`/`.pick()`).
- **FE mirror** (`frontend-schema-dto`): each backend schema is **hand-copied** into `apps/web/src/features/[module]/[feature].schema.ts` ("mirror 1:1", "Diff = bug runtime"), using `z.infer` DTOs and importing enums (`STATUS`, `ROLE`, `MOVEMENT_TYPE`, …) from FE-local `apps/web/src/shared/types.ts`.
- **`@erp/shared`** currently holds only generic `idParamSchema`/`paginationQuerySchema`; **not used for DTOs**. Both `apps/api` and `apps/web` already declare `@erp/shared: workspace:*` (no cycle: api→shared, web→shared).
- **FE transport**: `apiFetch` (`@/lib/api`), not RPC. Services import DTOs from the local mirror.
- Enums are duplicated: Prisma enums (BE DB) + hand-maintained const arrays in FE `@/shared/types`.

## 4. Target Model

### 4.1 `@erp/shared` layout (mirrors the BE module tree)

```
packages/shared/src/
  http.ts                        # ApiSuccessResponse<T>, error/Errors envelope (moved from FE @/shared/types)
  enums.ts                       # STATUS, FG_STATUS, ROLE, GENDER, ISSUANCE_TYPE, SupplierSource,
                                 #   TRANSFER_STATUS, TRANSFER_LOCATION_TYPE, MOVEMENT_TYPE ... (canonical)
  index.ts                       # re-exports http + enums (the "." barrel) + existing generic schemas
  master/unit/unit.schema.ts     # Request/Query/Param/Response + DTOs   <- SINGLE SOURCE
  inventory/fg/fg.schema.ts
  suppliers/fragrance/fragrance.schema.ts
  ...                            # one path per BE-backed feature
```

### 4.2 Exports (`packages/shared/package.json`)

```jsonc
"exports": {
  ".":   "./src/index.ts",       // common: enums, http, generic
  "./*": "./src/*.ts"            // module schemas: @erp/shared/master/unit/unit.schema
}
```

Consumption examples:

```ts
import { STATUS } from "@erp/shared";
import {
  RequestUnitSchema,
  type RequestUnitDTO,
} from "@erp/shared/master/unit/unit.schema";
```

### 4.3 Consumption

- **BE** `apps/api/src/modules/application/master/unit/unit.schema.ts`:
  ```ts
  export * from "@erp/shared/master/unit/unit.schema";
  // + BE-internal (service-only) schemas here, if any
  ```
  Route `validate("json", RequestUnitSchema)`, R005, and arch "schema-in-module" all still hold (the module file still exists and re-exports the pair).
- **FE** `apps/web/src/features/master/unit/unit.schema.ts` → **deleted**. FE imports DTOs/schemas from `@erp/shared/master/unit/unit.schema`; enum imports move from `@/shared/types` → `@erp/shared`.
- Transport unchanged (`apiFetch`); DTOs now sourced from `@erp/shared`.

## 5. Authoring Rules (the SOP)

Per feature — **exactly 4 pairs**, authored in `@erp/shared`:

| Export                                 | Type helper | Shape                                      |
| -------------------------------------- | ----------- | ------------------------------------------ |
| `Request[F]Schema` + `Request[F]DTO`   | `z.input<>` | all writable body fields                   |
| `Query[F]Schema` + `Query[F]DTO`       | `z.input<>` | list/search params (`z.coerce` + defaults) |
| `Param[F]Schema` + `Param[F]DTO`       | `z.input<>` | route params (`/:id`, `/:slug`)            |
| `Response[F]Schema` + `Response[F]DTO` | `z.infer<>` | **wire (serialized) shape**                |

1. **Response dates use `z.date()`.** Works both sides by construction: BE returns `Date` → Hono serializes to ISO string → FE parses the same schema → `z.date()` coerces string back to `Date`. (Correction to an earlier draft that said string dates — actual BE code already uses `z.date()`.) Decimals as the BE-serialized primitive (number/string).
2. **Base schema only.** No `RequestCreate*`/`RequestUpdate*` variants in the file — consumers apply `.partial()`/`.pick()`/`.omit()` at their layer (BE route, FE form).
3. **Enums are canonical const-arrays in `@erp/shared/enums`, value-matched to Prisma.** The enum **source of truth is the Prisma schema** (the DB), not the FE hand-list (which is incomplete — e.g. missing `SupplierCurrency`). `@erp/shared/enums.ts` re-declares each as a `const [...] as const` array whose values exactly match the Prisma enum. **6 of 28 BE schemas** currently `import { X } from "@prisma/client"` and do `z.enum(PrismaEnum)`; migrating them **rewrites** those to `z.enum(SHARED_ENUM)` so `@erp/shared` stays zod-only (no Prisma import leaks to FE). Enum↔Prisma value parity is (re)checked by SP3. Never `import from "@prisma/client"` into shared.
4. **`@erp/shared` is zod-only.** No Prisma, no Hono, no framework/runtime imports (existing package constraint, preserved).
5. **FE-only needs extend locally.** Form-only fields not in the contract → FE does `SharedRequestSchema.extend({...})` in the feature; the shared schema stays the pure contract.
6. **BE-internal schemas stay in the BE module file** (service-only validation that never crosses the wire) — not shared.
7. **R005 pairing preserved.** Every `XSchema` has a matching `XDTO`; the BE re-export surfaces both.
8. **Drift reconciliation during migration:** where the current FE mirror diverged from BE, **BE contract wins** (it is the source). Any deliberate FE extension moves to rule 5 and is noted in the feature.

## 6. Migration Scope & Order

**Scope: BE-backed modules only** (the contract set, ~19). FE-only modules with no BE counterpart (`bom, finance, forecasts, manufacturing-v2, purchase, recipes, consolidation, recomendation-v2`, `inventory/{monitoring,period,transaction}`, `master/account`) are **untouched here** — deleted in SP4. Migrating their schemas would be wasted work.

**Order (per-module tasks, parallel-safe within a phase):**

1. **Scaffold shared:** create `enums.ts` — the union of the FE-local enum const-arrays **plus** every Prisma enum used by BE schemas (`FGStatus`, `GENDER`, `OutletType`, `SupplierCurrency`, `SupplierSource`, `WarehouseType`), each authored as a `const [...] as const` whose values match the Prisma schema (audit `apps/api/prisma/schema.prisma`). Add `http.ts` (envelope), the `"./*"` wildcard export, keep zod-only. Verify `@erp/shared` typecheck + existing tests.
2. **Per BE-backed feature** (parallel batches):
   a. Author `@erp/shared/[path]/[f].schema.ts` from the **BE schema as source** (reconcile FE drift → BE wins; move deliberate FE extensions to local `.extend()`).
   b. Switch BE `[f].schema.ts` to `export * from "@erp/shared/[path]/[f].schema"` (+ retain BE-internal schemas).
   c. Delete FE `[f].schema.ts`; repoint FE feature imports to `@erp/shared/[path]/[f].schema`; repoint enum imports to `@erp/shared`.
   d. Verify: BE typecheck, FE typecheck, existing feature tests.
3. **Retire FE-local enums:** once all FE imports migrated, delete `apps/web/src/shared/types.ts` enum block (or leave a one-line `export * from "@erp/shared"` shim). Keep FE-local non-contract helpers (`permissions.ts`, `hooks.ts`, `store.ts`) as-is.

## 7. Gate / Verification

- `turbo run typecheck` (topo: shared → api → web) green.
- `turbo run check` green — backend `check:conventions` (incl. **R005**) + `check:arch` unchanged and passing; web/shared tsc.
- Existing BE (`bun test`) and FE (`vitest`) suites green.
- **No changes to `check:conventions`/`check:arch`** required — the re-export model keeps the BE module schema file present, so R005 pairing and arch "schema-in-module" still pass. (The BE↔FE parity check is SP3, not here.)

## 8. Cross-SP Handoff

SP1 changes the **convention** only. It names what the other sub-projects must pick up:

- **SP2 (skills):** rewrite `backend-schema-dto`, `frontend-schema-dto`, `backend-dev-flow`, `frontend-dev-flow`, `frontend-service`, `module-documentation` to encode §4–§5 (single source in `@erp/shared`, re-export on BE, import on FE, enums from shared, wire-shape response). Remove "mirror 1:1" language.
- **SP3 (gate):** BE↔FE module parity check (no orphan FE feature without a BE module) + optional enum↔Prisma parity check.
- **SP4 (cleanup):** delete the premature FE-only modules listed in §6.

## 9. Risks

| Risk                                                                                                                                                                    | Mitigation                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web consumes `@erp/shared` **source** (runtime schemas needed for `zodResolver`), so web's stricter tsconfig lints shared source (same bleed class as the api decouple) | Author shared strict-clean (simple zod); shared's own strict typecheck runs first in the graph. If bleed appears, shared emits a `dist` (js+d.ts) like `apps/api`. Default: source. |
| FE mirror diverged from BE (hidden drift) surfaces during migration                                                                                                     | Rule 8: BE contract wins; capture deliberate FE-only fields via local `.extend()`; per-module tests catch behavior changes.                                                         |
| Enum move breaks FE imports (`@/shared/types` → `@erp/shared`)                                                                                                          | Per-module repoint + optional one-line re-export shim during transition; final typecheck sweep.                                                                                     |
| Full migration is large (~19 modules)                                                                                                                                   | Per-module, independently-testable tasks; parallel batches; each module is a self-contained migration unit.                                                                         |
| Wildcard `"./*"` export resolution under bundler (web) + nodenext (api)                                                                                                 | Verify on the pilot module (`master/unit`) before mass migration.                                                                                                                   |

## 10. SOP Compliance

This spec modifies `apps/api/src/modules/**/[feature].schema.ts` (schema files become re-exports), so the backend design-time SOP applies. Most rules are N/A because SP1 touches only schema files — no service/controller/route/mutation changes.

| Rule (ID)                                         | Applies? | How the design satisfies it                                                                                                                                                                                                                                                                        |
| ------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                   | **Yes**  | The 4 pairs (`Request`/`Query`/`Param`/`Response` + `DTO`) are authored in `@erp/shared` and surfaced on the BE via `export *`; base-schema-only iron law preserved (no `Create*`/`Update*` variants; consumers apply `.partial()`/`.pick()`). R005 pairing still satisfied through the re-export. |
| Mutation handler `logActivity` (R002)             | No       | No controller/handler changes.                                                                                                                                                                                                                                                                     |
| ≥2 mutations → `$transaction` (R003)              | No       | No service/mutation changes.                                                                                                                                                                                                                                                                       |
| Single mutation try/catch → prisma-errors (R007)  | No       | No service changes.                                                                                                                                                                                                                                                                                |
| `ApiResponse.sendSuccess` not raw `c.json` (R004) | No       | No controller changes.                                                                                                                                                                                                                                                                             |
| Route `export default` Hono instance (R006)       | No       | No route file changes.                                                                                                                                                                                                                                                                             |
| Raw SQL safety (backend-service §B)               | No       | No raw SQL.                                                                                                                                                                                                                                                                                        |
| Type safety (backend-type-safety)                 | **Yes**  | DTOs via `z.input`/`z.infer` only; no manual `interface` DTOs; `@erp/shared` stays zod-only (no Prisma/Hono types leak).                                                                                                                                                                           |
| Testing (backend-testing)                         | **Yes**  | Existing per-module service/route tests must stay green after each module's re-export switch; no test deletions.                                                                                                                                                                                   |

**Plan Global Constraints (carry into SP1 plan):** R005 preserved via re-export; `@erp/shared` zod-only (no Prisma/Hono); Response = wire shape (string dates); base-schema-only; `turbo run check` (conventions+arch) unchanged and green; migration limited to BE-backed modules.

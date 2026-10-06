# Recipes BOM Forecast Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` or `executing-plans` after execution-mode selection. Steps use checkboxes for tracking. Load `.agents/prompt-execution.md` before implementation; inherit the approved spec and selected mode without restarting design.

**Goal:** Add Forecast calculations to Recipes list/expand and a material allocation detail matching the approved legacy BOM flow.

**Architecture:** Reuse the canonical Forecast read projection, then multiply and aggregate BOM requirements with decimal arithmetic. Shared Zod contracts precede parallel BE/FE consumers. Material detail is a read-only submodule under Recipes, with stock and supplier metadata governed by the approved spec.

**Tech Stack:** Bun 1.3.14, Hono, Prisma/PostgreSQL, `@erp/shared` Zod, TanStack Start/Query, React, Vitest.

---

## Execution Context

- Execution mode: `FULL EXECUTION` — selected 2026-10-06 10:49 WIB
- Executor: `Inline` — selected 2026-10-06 10:49 WIB; user choice overrides parallel dispatch preference
- Plan approval: approved through execution selection
- Workspace choice: existing folder/branch; no new worktree, explicitly selected by user
- Spec: `docs/superpowers/specs/2026-10-06-recipe-bom-forecast-design.md`, approved 2026-10-06 10:42 WIB
- Branch: `feature/recipe-bom-forecast`
- Base/PR target: `main`
- Initial spec commit: `c839ed67`
- Workspace: `/Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan`
- Initial unrelated change: `bun.lock`; preserve and exclude from feature commits
- Database prerequisite: inspected model coverage; runtime/index evidence collected in Task 1
- Shared-contract handoff: record Task 2 commit before consumer dispatch
- Browser: not authorized for this scope; ask the required opt-in at Task 11
- Test-resource owner: `/root` during final BE runner; release/restore tracked in final verification report

## Global Constraints

The approved spec is the business contract. Its full SOP Compliance tables apply
to every task: R001–R009, D1, L1–L3, N1/N2, B1, C1/C2/S1, F001–F007, FS1,
FL1–FL3 and FN1; F003 remains advisory. Load exact layer skills before code.

- No new Forecast/stock writes, production bookings, Open PO deductions, or BOM exports.
- No changes to the existing Forecast stock-allocation formula.
- Safety comes from anchor Forecast; no historical-average recomputation.
- All ingredient lines contribute, including repeated RM; no unit-mixing grand total.
- Decimal arithmetic until the wire boundary; maximum six decimals only in display.
- Missing Forecast and Safety remain distinct from stored zero.
- Four history months, exactly 1–12 requested Forecast months, default four.
- Snapshot RM stock once per location at/before anchor; deduct after RM aggregation.
- Shared strict schemas only; use validated URL helpers, Indonesian messages,
  concrete DTOs, parameterized SQL, and functional services.
- Read-only material route uses recipe-read permission; supplier/price also require
  inventory-RM-read. Validate non-system roles; FE guards do not replace BE checks.
- No per-FG queries; pass the same transaction client to every response-building read.
- UI uses semantic tokens, existing components, keyboard controls and contained overflow.
- Follow `docs/conventions/testing-policy.md`; do not run broad suites repeatedly.
- One owner per test DB/Redis pair; backup and restore test data; never target dev
  through Prisma CLI fallback. No application checks during this plan-authoring phase.
- FULL mode still pauses after the security and code-review findings as required
  by the repo workflow. STEP mode also pauses before each layer. Reviews are not self-approval.

## File and ownership map

All paths below are relative to the workspace. New files are explicitly marked.

| Owner | Files | Responsibility |
| --- | --- | --- |
| Contract | `packages/shared/src/forecast/recipe/recipe.schema.ts` | Optional list calculation and period query fields |
| Contract | New `packages/shared/src/forecast/recipe/materials/materials.schema.ts` | RM detail response/query/param |
| BE | New `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts` | Typed batched projection reads |
| BE | New `apps/api/src/modules/application/forecast/recipe/recipe-bom.utils.ts` | Decimal conversion and aggregation |
| BE | `apps/api/src/modules/application/forecast/recipe/recipe.service.ts` | Enriched paged list in coherent read transaction |
| BE | New `apps/api/src/modules/application/forecast/recipe/materials/materials.{schema,service,controller,route}.ts` | RM detail read pipeline |
| BE | `apps/api/src/modules/application/forecast/recipe/recipe.route.ts` | Register material subroute before dynamic FG route |
| FE | `apps/web/src/features/forecast/recipe/recipe.{service,queries}.ts`, `recipe-search.ts`, `use.recipe.ts` | Transport, period state, cache and list binding |
| FE | New `apps/web/src/features/forecast/recipe/materials/materials.{service,queries}.ts`, `use.materials.ts` | Detail consumer mirroring BE submodule |
| FE | Existing recipe components and new material components | List calculations, expand links, detail summary/table |
| FE | New `apps/web/src/app/(application)/forecast/recipe/materials/$rm_slug.tsx` | Guard, typed search, loader and error boundary |
| Integration | New `apps/web/src/lib/recipe-bom-cache.ts`, existing mutation hooks and sidebar navigation | Shared invalidation and Forecast horizon handoff |
| Controller | Spec, plan, module docs, UIT, CHANGELOG, Postman, review evidence | Documentation, acceptance and verification ledger |

Do not give two workers the same file. Contract files serialize. BE owns API
source/tests; FE owns Recipes source/tests. Integration owns cross-module hooks
after FE finishes. Each owner reports commit, files, commands/results and active
processes. Commit only named owned files; never use `git add .`.

## Dependencies

```mermaid
flowchart TD
    T1[1 Context, baseline, database] --> T2[2 Shared contract and commit]
    T2 --> T3[3 Decimal math]
    T3 --> T4[4 Batched Forecast projection]
    T4 --> T5[5 List and material service]
    T5 --> T6[6 HTTP and RBAC]
    T2 --> T7[7 FE transport and period state]
    T7 --> T8[8 List and expanded ingredients]
    T7 --> T9[9 Material detail]
    T8 --> T10[10 Invalidation and navigation]
    T9 --> T10
    T6 --> T11[11 Integration, docs, optional browser]
    T10 --> T11
    T11 --> T12[12 Security, review, final gates]
```

Tasks 3–6 and 7–9 can run in parallel after Task 2. FE uses approved contract
fixtures and does not wait for a live API. Within FE, Tasks 8 and 9 may run
concurrently only with disjoint ownership. The controller serializes commits
and heavy verification. Task 12 gates release; it does not authorize deployment.

### Task 1: Execution preflight, baseline and database evidence

**REQUIRED SKILL:** `feature-context-load`, `backend-database`, `backend-testing`, `verification-before-completion`

**Owner:** Controller. **Dependencies:** approved plan and selected execution mode.
**Files:** read `apps/api/prisma/schema.prisma`, Forecast internal files, recipe service/tests,
`apps/api/src/modules/application/inventory/rm/rm.route.ts`,
`apps/web/src/features/master/unit/unit.queries.ts`; update this plan's evidence ledger.
The optional reference-features and gotchas documents are absent in this checkout.
Use existing Recipes as the primary neighbor and the named RM/unit files for
route/query conventions; do not block on or fabricate missing documents.

- [x] Read execution prompt and inherited approvals. Check branch/status and Bun version.
- [x] Resolve worktree preference at execution setup; retain unrelated `bun.lock`.
- [x] Load current relevant skills and references; do not assume prior turn context survives.
- [x] Record safe test DB/Redis identity without secrets, backup artifact locations,
  exclusive owner, command and process ID before any dependent suite starts.
- [x] Inspect `FGRecipeItem` indexes on `rm_id`/`fg_id`, Forecast/Safety FG-period keys,
  RMStock period/location keys, FGIssuance and FGStock. Record no model change if adequate.
- [x] Use read-only EXPLAIN on representative RM usage and latest-stock reads below;
  a tiny fixture may legitimately choose a sequential scan. Assess index coverage,
  cardinality and plans with representative data before adding any migration.

```sql
EXPLAIN SELECT ri.fg_id FROM fg_recipe_items ri WHERE ri.rm_id = 'bom-plan-fixture';
EXPLAIN SELECT DISTINCT ON (rm_id, location_id) rm_id, location_id, qty
FROM rm_stocks
WHERE rm_id = 'bom-plan-fixture' AND period_month <= DATE '2026-10-01'
ORDER BY rm_id, location_id, period_month DESC;
```

- [ ] Establish focused existing baseline. From `apps/api`, use host access and
  verified `.env.test`: `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/recipe/ src/test/forecast/forecast.mapper.test.ts src/test/forecast/forecast.stock-allocation.test.ts`.
- [ ] From `apps/web`: `bun run test -- src/test/forecast/recipe/`.
- [ ] From `packages/shared`: `bun test src/forecast/recipe/`.
- [ ] Record exits/counts; investigate baseline failures before edits. Release test
  slot and restore backup after dependent runners exit. If no schema change is
  needed, record evidence; do not run migrations merely to satisfy a gate.

**Verification:** all baseline commands exit 0; database decision and test isolation
recorded. No consumer implementation until this and Task 2 pass.

### Task 2: Lock the shared calculation contract

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`, `module-documentation`

**Owner:** Contract. **Dependencies:** Task 1.
**Files:** modify `packages/shared/src/forecast/recipe/recipe.schema.ts` and
`recipe.schema.test.ts`; create `packages/shared/src/forecast/recipe/materials/materials.schema.ts`
and `materials.schema.test.ts`.

- [x] Add failing tests for URL bounds, cross-year range, optional calculation on
  old mutation responses, missing vs zero, and restricted commercial metadata.

```ts
test("BOM query accepts exact horizon and rejects invalid bounds", () => {
  expect(QueryFGRecipeBOMSchema.parse({ start_month: "12", start_year: "2026", horizon: "1" }))
    .toEqual({ start_month: 12, start_year: 2026, horizon: 1 });
  expect(QueryFGRecipeBOMSchema.safeParse({ start_month: "12", start_year: "2100", horizon: "2" }).success)
    .toBe(false);
  expect(QueryFGRecipeBOMSchema.safeParse({ start_month: "10", start_year: "2026", horizon: "0" }).success)
    .toBe(false);
});
```

- [ ] Run `bun test src/forecast/recipe/` from shared and record RED.
- [x] Define these public names and fields in `recipe.schema.ts`; all exported schemas
  receive matching `z.infer` DTOs. Query BOM has required numeric output fields,
  strict URL conversion, and the existing `isForecastPeriodRangeValid` refinement.

```ts
export const QueryFGRecipeBOMSchema = z.object({
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
  start_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)),
  horizon: zQueryNumber.pipe(z.number().int().min(1).max(12)),
}).refine(v => isForecastPeriodRangeValid(v.start_year, v.start_month, v.horizon), {
  message: FORECAST_PERIOD_RANGE_ERROR,
});
export type QueryFGRecipeBOMDTO = z.infer<typeof QueryFGRecipeBOMSchema>;

const period = z.object({ month: z.number().int().min(1).max(12), year: z.number().int() });
const value = z.discriminatedUnion("available", [
  z.object({ available: z.literal(true), value: z.number().finite() }),
  z.object({ available: z.literal(false), value: z.null() }),
]);
const monthly = z.object({ month: period.shape.month, year: period.shape.year, amount: value });
export const ResponseFGRecipeBOMSchema = z.object({
  period: QueryFGRecipeBOMSchema,
  eligible: z.boolean(),
  history: z.array(monthly).length(4),
  forecast: z.array(monthly).min(1).max(12),
  safety_stock: value,
  ingredients: z.array(z.object({
    line_index: z.number().int().nonnegative(),
    rm_slug: z.string(),
    valid: z.boolean(),
    monthly: z.array(monthly).min(1).max(12),
    safety_stock: value,
  })),
});
export type ResponseFGRecipeBOMDTO = z.infer<typeof ResponseFGRecipeBOMSchema>;
```

- [x] Add `calculation: ResponseFGRecipeBOMSchema.optional()` to recipe response.
  Add optional `start_month`, `start_year`, `horizon` fields to recipe list query
  using BOM query fields; preserve composition mutation/detail compatibility.
  Validate resolved range in read services as well; no clock in shared schema.
- [x] In `materials.schema.ts`, import the BOM schema. Reuse its field schemas
  at definition time, without exporting named derivative DTOs. Define:

```ts
// Fields for ResponseRecipeMaterialSchema; each amount uses the shared
// forecast/safety amount schema from ResponseFGRecipeBOMSchema.shape.
// Public exports: QueryRecipeMaterialSchema/DTO, ParamRecipeMaterialSchema/DTO,
// ResponseRecipeMaterialSchema/DTO. No Request schema for GET-only service.
type MaterialContractFields = {
  material: { slug: string; barcode: string | null; name: string; unit: string | null };
  period: QueryFGRecipeBOMDTO;
  commercial_access: boolean;
  commercial?: { supplier: string | null; category: string | null; source: string | null; price: number | null };
  stock: number;
  total_requirement: number;
  stock_gap: number;
  complete: boolean;
  affected_fg_count: number;
  allocations: Array<{
    fg_slug: string; fg_code: string; fg_name: string;
    history: ResponseFGRecipeBOMDTO["history"];
    monthly: ResponseFGRecipeBOMDTO["forecast"];
    safety_stock: ResponseFGRecipeBOMDTO["safety_stock"];
  }>;
  totals: {
    history: Array<{ month: number; year: number; value: number; complete: boolean }>;
    monthly: Array<{ month: number; year: number; value: number; complete: boolean }>;
    safety_stock: { value: number; complete: boolean };
  };
};
```

This type block documents the exact wire fields, not a production DTO to copy.
Author strict Zod for that structure; infer the DTO. Reject `commercial` when
`commercial_access=false`; require it when true (null price is allowed). Query
uses required BOM period fields; param is nonempty trimmed `rm_slug`, max 255.
No limit of 500 on total material usages: it must include every eligible FG.

- [x] Assert horizon length/period alignment, history count, finite sums, restricted
  field omission, null missing amount, and unchanged import/export payload parsing.
- [x] Run shared `bun test src/forecast/recipe/` and `bun run check` → GREEN.
- [x] Update contract tables in API docs as planned behavior, not implemented endpoints.
- [x] Commit named shared files/docs: `feat(shared): define recipe BOM read contracts`.
  Record SHA and database evidence; allow BE/FE dispatch only now.

### Task 3: Decimal conversion and aggregation primitives

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Owner:** BE. **Dependencies:** Task 2.
**Files:** create `apps/api/src/modules/application/forecast/recipe/recipe-bom.utils.ts`
and `apps/api/src/test/forecast/recipe/recipe-bom.utils.test.ts`.

- [x] Write failing tests for 100 × 0.125 × 2 = 25, flag false = 12.5,
  null size fallback 1, explicit size 0, repeated lines 0.1 + 0.2, sub-unit demand,
  missing amount propagation, zero availability, unsafe/non-finite serialization,
  and raw aggregation before display rounding.

```ts
test("retains fractional BOM demand", () => {
  expect(convertBomAmount({ available: true, value: 100 }, "0.125", true, 2))
    .toEqual({ available: true, value: 25 });
  expect(convertBomAmount({ available: true, value: 1 }, "0.000001", false, null))
    .toEqual({ available: true, value: 0.000001 });
  expect(convertBomAmount({ available: false, value: null }, "0.125", true, 2))
    .toEqual({ available: false, value: null });
});
```

- [ ] Observe RED with API `NODE_ENV=test bun test --serial src/test/forecast/recipe/recipe-bom.utils.test.ts` under the test slot.
- [x] Implement the conversion using `Prisma.Decimal`; retain a decimal-returning
  internal variant for aggregation so numbers are not repeatedly serialized.

```ts
const multiplier = (useSize: boolean, size: number | null): number => useSize ? (size ?? 1) : 1;
const decimalProduct = (value: number, quantity: string, useSize: boolean, size: number | null): Prisma.Decimal =>
  new Prisma.Decimal(value).mul(quantity).mul(multiplier(useSize, size));
```

- [x] Define `convertBomAmount` with amount type
  `ResponseFGRecipeBOMDTO["safety_stock"]`; return missing unchanged. Finite check
  and a safe integer-magnitude check precede conversion to number; reject overflow
  with `BadRequestError("Hasil perhitungan BOM melebihi batas angka yang didukung")`.
  Do not silently truncate. Ordinary floating representation is a wire limitation;
  compare decimal sums before conversion, not repeated JS addition.
- [x] Implement aggregation keyed by FG ID and period, summing raw decimal line
  products; completeness is all contributing amounts available. Keep known sums
  in totals even if incomplete; incomplete per-FG amount is null. Count distinct FG.
- [x] Rerun focused tests → GREEN; commit `feat(bom): add precise material calculations`.

### Task 4: Batched canonical Forecast projection for BOM

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Owner:** BE. **Dependencies:** Task 3.
**Files:** create `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`
and `apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts`; read existing
`forecast/internal/forecast.{mapper.utils,stock.shared,types.shared,period.utils,db.shared}.ts`.

- [x] Create scoped real-DB fixtures with prefix `BOM-FC-`; cover General/Others,
  ACTIVE/FAVOURITE/ineligible, MODEL/PERCENTAGE, DRAFT/FINALIZED, missing month,
  missing Safety, stock surplus and later stock changes.
- [x] For a fixed anchor, compare BOM projected months to `getForecast` with
  matching `is_others` and search. Compare safety to its anchor `safety_stock`.
  Use direct canonical projection as additional math evidence, not sole integration evidence.
- [ ] Observe RED using `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/recipe/recipe-bom.shared.test.ts`.
- [x] Implement `loadBomProjection(db, fgIds, period)` accepting `ForecastReadDb`.
  Fetch eligible FG using `FG_SELECT` and status constant, then batch Forecast,
  Safety, stock and issuance reads. Period creation uses `shiftMonth`.

```ts
const months = Array.from({ length: period.horizon }, (_, i) =>
  shiftMonth(period.start_year, period.start_month, i));
const historyPeriods = Array.from({ length: 4 }, (_, i) =>
  shiftMonth(period.start_year, period.start_month, i - 4));
// Batch groupBy issuance by fg_id/year/month, then buildSalesHistoryMap.
// Pass each FG's grouped rows to existing buildForecastResponse;
// do not reproduce allocateStock in BOM.
const projected = buildForecastResponse(fg, months, forecastRows, safetyMap, history, stock);
const forecast = projected.monthly_data.map(m => ({
  month: m.month, year: m.year,
  amount: m.status === null
    ? { available: false as const, value: null }
    : { available: true as const, value: m.final_forecast ?? 0 },
}));
```

- [x] Keep period presence from actual rows; never treat mapper fallback zero as
  proof of persisted Forecast or Safety. Return a typed Map keyed by FG ID with
  `calculation`, FG size and source presence needed for conversion.
- [x] Empty FG input makes no database calls. Four history periods are explicit
  and do not alter global Forecast settings. Preserve current issuance grouping.
- [x] Assert batch query count does not grow with 1 versus 20 FG. Verify the helper
  uses the passed transaction client exclusively. Rerun focused + mapper/stock
  regression tests → GREEN; commit `feat(bom): reuse batched forecast projection`.

### Task 5: Enriched recipe list and RM detail service

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Owner:** BE. **Dependencies:** Task 4.
**Files:** modify `apps/api/src/modules/application/forecast/recipe/recipe.service.ts`;
create `apps/api/src/modules/application/forecast/recipe/materials/materials.service.ts`
and `materials.schema.ts`; create `apps/api/src/test/forecast/recipe/recipe-bom.service.test.ts`
and `materials.service.test.ts`.

- [x] Add real-DB RED tests for page-limited list enrichment and all-FG detail,
  duplicate lines, deleted RM, null barcode, multiple locations/historical/future
  stock, no usages, preferred supplier ordering, missing data and no writes.
- [x] In list, resolve optional anchor once; default current UTC month and four.
  Keep `GetPagination`, ordering and existing filters. Wrap count/page/ingredients
  and projection reads in `prisma.$transaction` with `RepeatableRead`.
- [x] Enrich only ordered paged FG with recipe items. `without_recipe` performs
  no Forecast/Safety/stock/issuance reads. Invalid material lines carry `valid=false`
  and missing calculations. Existing mutation/detail functions remain unchanged.
- [x] Add read-only `detail(rmSlug, query)` in material service; validate RM exists
  and is not deleted, otherwise `NotFoundError("RM tidak ditemukan")`. Batch all
  eligible usages; convert every line, aggregate one allocation row per FG.
- [x] Use the following typed parameterized stock read inside the same transaction:

```sql
SELECT COALESCE(SUM(latest.qty), 0) AS qty FROM (
  SELECT DISTINCT ON (location_id) qty
  FROM rm_stocks
  WHERE rm_id = $1 AND period_month <= $2
  ORDER BY location_id, period_month DESC
) AS latest;
```

Use tagged `$queryRaw` bindings for `$1/$2`, not raw string replacement. Match
inventory stock's location behavior; preserve signed stock values. Supplier metadata
uses preferred rows ordered by ID, with missing price null. Return internal metadata
for the controller to gate; service never receives HTTP context or permission objects.

- [x] Build `totals` from exact decimal allocation accumulators. An incomplete
  FG/month hides its row value but its known line contributions remain in the
  marked-incomplete total. `stock_gap` uses known total and is labeled incomplete
  in UI when coverage is incomplete. Empty usages are complete with zero demand.
- [x] Test known total 90, stock 15, gap -75; two lines from one FG produce count 1.
  Test repeated reads do not alter `updated_at`, Forecast or inventory rows.
- [x] Run API `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/recipe/` → GREEN.
  Commit `feat(bom): expose recipe and material requirement reads`.

### Task 6: Validated HTTP routing and commercial-field permissions

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Owner:** BE. **Dependencies:** Task 5.
**Files:** new `apps/api/src/modules/application/forecast/recipe/materials/materials.controller.ts`
and `materials.route.ts`; modify `recipe.route.ts`; new
`apps/api/src/test/forecast/recipe/materials.routes.test.ts`.

- [x] Add RED route tests: no token 401, non-system no recipe permission 403,
  recipe-read success 200, inventory-RM-read controls commercial metadata,
  bad period 422, missing/deleted RM 404; parse real JSON response with shared schema.
- [x] Implement handler with `getValidated`, `materialsService.detail`, and
  `sendSuccess(c, response, 200)`. Omit commercial fields before serialization:

```ts
const canReadCommercial = hasPerm(c, "inventory:rm:read");
const { commercial, ...publicData } = data;
return sendSuccess(c, canReadCommercial
  ? { ...publicData, commercial_access: true, commercial }
  : { ...publicData, commercial_access: false }, 200);
```

- [x] Material router GET `/:rm_slug` explicitly applies
  `requirePerm("forecast:recipe:read")`, param and query validators. Default-export
  Hono instance. Mount `recipeRoute.route("/materials", materialsRoute)` before
  `recipeRoute.get("/:fg_slug", ...)`. GET does not write activity logs.
- [x] Preserve existing `/lookup/materials`, import/export and FG routes; regression
  route tests assert no collision with the new path.
- [x] Run material route + existing recipe route tests → GREEN; API `bun run check`
  and `NODE_OPTIONS=--max-old-space-size=4096 bun run typecheck`.
- [x] Commit `feat(bom): add guarded material detail endpoint` and send BE handoff.


### Task 7: Frontend transport, periods and query state

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`

**Owner:** FE. **Dependencies:** Task 2; no BE endpoint dependency.
**Files:** existing recipe service/queries/search/hooks and list route; new material
service/queries/hook from file map. Tests: existing recipe service/queries/search
tests; new `apps/web/src/test/forecast/recipe/materials/materials.service.test.ts`
and `materials.queries.test.ts`.

- [x] Add RED tests asserting all period fields reach API, slug is encoded, malformed
  responses fail shared parsing, periods separate cache entries, back-state survives
  tabs/search and the missing tab avoids calculation requests.
- [x] Resolve missing anchor/horizon on entry and replace URL once with concrete
  values. Loader and hook use those same values. Keep `recipeTableQuery` tab state
  and add period forwarding; do not compute a fresh Date inside render.
- [x] Extend list transport `toParams` with numeric period fields. Material transport:

```ts
export const detail = async (rmSlug: string, params: QueryRecipeMaterialDTO): Promise<ResponseRecipeMaterialDTO> =>
  ResponseRecipeMaterialSchema.parse(await apiFetch<unknown>(
    `/forecast/recipe/materials/${encodeURIComponent(rmSlug)}`,
    { searchParams: params },
  ));
```

- [x] Define single factory `materialQueries.detail(rmSlug, params)` with key
  `["forecast.recipe.bom", "material", rmSlug, params]`, transport above, and
  `refetchOnWindowFocus: true`. `useRecipeMaterial` consumes it; use `skipToken`
  for absent slug, never expose a refetch that calls an empty slug.
- [x] Keep recipe list key `['forecast.recipes', params]` for compatibility; params
  now include resolved period. Loader and hooks share the existing factory.
- [x] Run `bun run test -- src/test/forecast/recipe/` from web → GREEN. Commit
  `feat(web): wire recipe BOM queries and period state`.

### Task 8: Calculated list and expanded ingredients

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Owner:** FE-list. **Dependencies:** Task 7.
**Files:** modify `apps/web/src/features/forecast/recipe/components/recipe-table.tsx`,
`recipe-material-details.tsx`, `table/columns.tsx`, `index.tsx`; new
`components/recipe-bom-columns.tsx` and `components/bom-amount.tsx`.

- [x] Add reusable amount renderer; business values come from API, not UI arithmetic.

```tsx
const quantity = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 6 });
export function BomAmount({ amount }: { amount: ResponseFGRecipeBOMDTO["safety_stock"] }) {
  return amount.available
    ? <span className="tabular-nums">{quantity.format(amount.value)}</span>
    : <span className="text-muted-foreground">Belum ada Forecast</span>;
}
```

Use a separate missing label for Safety, ineligible FG, and invalid materials;
do not call every unavailable amount missing Forecast. Keep zero visible.

- [x] Generate four history columns and exactly horizon forecast columns with
  stable `history:year-month`/`forecast:year-month` IDs. Safety is one anchor column.
  Append only on populated-recipe table; preserve editable metadata and controls.
- [x] Expand preserves recipe item order. Match calculation ingredients by
  `line_index`, not only RM slug (duplicates are legal). Render monthly amounts
  and Safety; link each valid RM to the detail route using slug and concrete period.
  Pass validated original list search state in navigation state/typed search for return.
- [x] Contain table overflow, provide accessible expand labels, semantic borders and
  badges. Split components before exceeding 400 lines; no unrelated table rewrite.
- [x] Run existing columns, recipe component and export regressions:
  `bun run test -- src/test/forecast/recipe/components/ src/test/forecast/recipe/recipe-print.test.ts src/test/forecast/recipe/use.recipe-export.test.tsx`.
- [x] Record presentation verification pending optional browser Task 11, then commit
  `feat(web): display forecast requirements in Recipes`.

### Task 9: Material detail route, summary and allocations

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`

**Owner:** FE-detail. **Dependencies:** Task 7; Task 8 only for shared amount component
if reused, otherwise schedule after Task 8 to avoid duplicate creation.
**Files:** new route from file map; new
`apps/web/src/features/forecast/recipe/materials/components/index.tsx`,
`material-summary.tsx`, `material-allocations.tsx`; new behavioral test
`apps/web/src/test/forecast/recipe/materials/materials-detail.test.tsx`.

- [x] Route uses `requirePermission(..., PERMISSIONS.forecastRecipe.read)`, shared
  query validation, concrete loaderDeps, and `ensureQueryData(materialQueries.detail(...))`.
  Use typed `Route.useParams()` and pending/error components; no ad hoc component fetch.
- [x] Implement summary using response fields: stock, requirement, gap, distinct FG
  count. Show `Data Forecast belum lengkap` whenever `complete=false`, regardless
  of gap sign. Complete totals use `stock_gap >= 0` for sufficiency. Handle zero
  demand without dividing by zero. Commercial card requires `commercial_access`.

```tsx
const stockLabel = !data.complete
  ? "Data Forecast belum lengkap"
  : data.stock_gap >= 0 ? "Stok Mencukupi" : "Stok Tidak Cukup";
const progress = data.total_requirement > 0
  ? Math.max(0, Math.min(100, data.stock / data.total_requirement * 100))
  : 100;
```

- [x] Allocation table maps every backend FG allocation; footer uses backend
  `totals`, never sums rounded DOM values. Show all returned periods, Safety,
  missing statuses and incomplete known totals with explicit labels.
- [x] Back navigation restores typed list state; direct entry falls back to Recipes
  with same anchor/horizon. No arbitrary external return URL.
- [x] Test behavioral risks: incomplete total never says sufficient, commercial
  fields absent without access, zero demand does not yield invalid progress, and
  duplicate source lines render one aggregate FG row. Layout requires no snapshot TDD.
- [x] Run material tests and `bun run check` → GREEN; let normal router generation
  update `apps/web/src/routeTree.gen.ts`, never hand-edit generated types. Commit
  `feat(web): add BOM material allocation detail`.

### Task 10: Cross-module invalidation and Forecast horizon handoff

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Owner:** Integration. **Dependencies:** Tasks 8–9; exclusive writer for these files.
**Files:** new `apps/web/src/lib/recipe-bom-cache.ts` and
`apps/web/src/test/forecast/recipe/recipe-bom-cache.test.ts`; modify recipe mutation
hooks, recipe import hook, `features/forecast/use.forecast.ts`,
`features/forecast/others/use.others.ts`, `features/inventory/fg/stock/use.stock.ts`,
`features/inventory/rm/stock/use.stock.ts`, `components/layout/sidebar-nav.tsx`
(all paths in this sentence are under `apps/web/src/`); also modify
`apps/web/src/features/inventory/fg/stock/import/use.import.ts`,
`apps/web/src/features/inventory/rm/stock/import/use.import.ts`,
`apps/web/src/features/inventory/fg/stock/import/components/index.tsx`, and
`apps/web/src/features/inventory/rm/stock/import/components/index.tsx`.

- [x] Add failing cache tests: seed recipe list and material keys in QueryClient;
  invoke helper, assert both invalidated while unrelated keys stay fresh.
- [x] Implement helper, importing no feature modules into `lib`:

```ts
import type { QueryClient } from "@tanstack/react-query";
export const invalidateRecipeBom = async (client: QueryClient): Promise<void> => {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["forecast.recipes"], type: "all" }),
    client.invalidateQueries({ queryKey: ["forecast.recipe.bom"], type: "all" }),
  ]);
};
```

- [x] Call helper on successful recipe save/delete, terminal recipe import (including
  partial failed imports), Forecast mutation/reset/finalize and completed run,
  and FG/RM stock adjustment. Retain existing invalidations. Test these call paths
  in existing hook tests; add focused stock hook tests where absent.
- [x] Extend `invalidateFGStock` and `invalidateRMStock` in the two stock import
  hooks to await the existing stock invalidation plus `invalidateRecipeBom(qc)`.
  Their import page completion effects invoke these functions. Cover terminal
  failures with applied chunks as well as completion; avoid duplicate invalidations
  on every poll. Run existing stock import component tests under
  `apps/web/src/test/inventory/fg/stock/import/components.test.tsx` and
  `apps/web/src/test/inventory/rm/stock/import/components.test.tsx`.
- [x] Scope sidebar link handoff to Recipes when current route is General Forecast
  or Others: copy valid `horizon`; set BOM anchor to current UTC month (legacy).
  Other navigation keeps existing semantics. Recipes → material preserves its
  explicit anchor, horizon, and list state. Add regression to
  `apps/web/src/test/layout/sidebar-nav.test.tsx` for horizons 1/4/12 and invalid input.
- [x] Run cache + recipe hooks + Forecast/Others hooks + sidebar/import regressions;
  commit `fix(web): refresh BOM reads after source changes`.

### Task 11: Integration proof, documentation and browser decision

**REQUIRED SKILL:** `module-documentation`, `backend-testing`, `frontend-testing`, `verification-before-completion`

**Owner:** Controller. **Dependencies:** Tasks 6 and 10.
**Files:** update `apps/api/docs/application/forecast/recipe/README.md`,
`frontend-integration.md`, `docs/testing/forecast-recipe-fe-uit.md`,
`apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `CHANGELOG.md`, this
plan's checkboxes; create
`docs/superpowers/reviews/2026-10-06-recipe-bom-forecast-verification.md`.

- [x] Validate actual serialized responses against shared schemas, including
  restricted metadata, as-of stock, Forecast parity and incomplete totals.
- [x] Update docs with implemented endpoints/query/auth/response/error catalog,
  actual Zod source and new route. Mark plan tasks done only with evidence; this
  plan is task tracking for the feature. No env/script changes are expected.
- [x] Upsert local Postman Recipes list period params and material detail request;
  preserve all unrelated collection folders. Run API `bun run postman:validate`.
  Do not publish collection to cloud.
- [x] Ask exactly: `Perlu menjalankan verifikasi browser (webapp-testing) untuk scope ini? (yes/no)`.
  If no, record skipped; do not reuse approvals from previous features. If yes,
  load `webapp-testing`, prepare the complete matrix before servers/browser.
- [x] Matrix: read-only non-system recipe reader, authorized commercial reader,
  denied actor; list/expand/material/back/reload; 1/4/12 horizons and year rollover;
  duplicate lines, missing Forecast/Safety, zero demand, incomplete demand,
  404/error/retry; desktop and mobile, keyboard/focus, table-only overflow.
  Use dedicated approved fixtures; ask before any dev DB writes. Capture URL,
  request params/status, rendered numbers and console errors per case.
- [ ] Example acceptance fixture: FG A Forecast 100, qty 0.125 with size 2 → 25;
  FG B Forecast 40, qty 0.5 without size → 20; RM stock 15 → total 45, gap -30.
  Add a repeated 0.125 line to A → A 50, total 70, gap -55, affected count still 2.
- [x] Document browser coverage separately from automated tests and business approval.
  Commit `docs(bom): document calculations and verification` after evidence exists.

### Task 12: Security, code review and final quality gates

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `verification-before-completion`, `finishing-a-development-branch`

**Owner:** Controller/reviewers. **Dependencies:** Task 11.
**Files:** feature diff and new evidence
`docs/superpowers/reviews/2026-10-06-recipe-bom-forecast-backend-security-evidence.md`
and `2026-10-06-recipe-bom-forecast-frontend-security-evidence.md` in that directory.

- [x] Run track security reviews and report findings. Pause for required user
  go-ahead before applying review fixes or advancing, including FULL mode.
- [x] Run spec-compliance then quality review for each track and integrated branch;
  record base/head SHA. Apply `receiving-code-review` to findings; pause at required
  quality-review gate. Re-test affected behavior after fixes.
- [x] Once stable, verify the following sequential heavyweight gates; scoped fresh BE/shared gates and retained unchanged FE evidence are recorded in the final report. Prefix commands
  with their correct working directory via tool workdir, not accidental root execution.

| Directory | Command | Evidence |
| --- | --- | --- |
| root | `bun run check:workflow` | 0 workflow errors |
| root | `bun run check:parity` | 0 parity errors |
| shared | `bun run gate` | Conventions, typecheck and all shared tests pass |
| API | `NODE_OPTIONS=--max-old-space-size=4096 bun run gate` | Conventions, architecture, typecheck pass |
| API | `bun run test` | Full isolated backend suite pass; slot/backup/restore recorded |
| web | `bun run gate` | Conventions, architecture, typecheck and logic pass |
| web | `bun run test:ui` | Existing UI suite pass |
| root | `bunx turbo run build --concurrency=1` | API/web build exit 0 |
| root | `bun run check:security` | Evidence gate and scans pass |
| API | `bun run postman:validate` | Collection valid |
| root | `git diff --check` | No whitespace errors |

- [x] Root tooling tests/typecheck are required if touched tooling/config needs them;
  migration suite runs only if an index/model migration was introduced. Record N/A
  otherwise. Do not claim root gate includes backend tests.
- [x] Verify initial `bun.lock` was included only by the user's explicit commit-all instruction (`20cd110a`); no credentials or unowned files staged,
  and docs reflect actual behavior. Commit coherent final changes with hooks enabled.
- [ ] Complete approved delivery through feature branch/PR to main, report local
  gates, optional browser, remote CI, and merge separately. Do not merge or deploy
  from plan approval alone. Finish-branch delivery choice belongs at execution end.

## Verification ledger

Audit resumed 2026-10-06 12:00 WIB. Implementation checkboxes checked above are
verified from committed source/tests, not reconstructed from an old `Not started`
ledger. Historical RED/pre-implementation baseline checkboxes remain unchecked:
raw logs were not retained in the committed handoff. This is an evidence limitation,
not an instruction to recreate completed implementation or fabricate RED results.

| Phase | Owner | Content/environment | Command | Result/evidence |
| --- | --- | --- | --- | --- |
| Planning | Controller | Approved FULL/Inline, existing branch | Spec/plan commits | `c839ed67`, `9de41af1` |
| Database | BE closure | Existing model/indexes, no migration | Read-only EXPLAIN | Latest RM stock uses composite index; tiny recipe table chooses sequential scan |
| Shared handoff | Prior BE executor | Canonical contract | Shared tests | Commit `711da8f9`; 40 tests reported in BE security evidence |
| BE implementation | Prior BE executor | Tasks 3–6 | Scoped tests | `79b0bcbf`, `adfcf647`, `dc40df17`, `70174de0`; 118 tests reported |
| HTTP integration/docs | Prior BE executor + closure | Serialized response and docs/Postman | Material route parse test | `bf0bebfe`, `20970c67`; schema/routing docs synchronized during closure |
| FE implementation | Inline FE | Tasks 7–10 | Logic/UI/build + timer regression | `20cd110a`; 877 logic, 817 UI, 8 post-fix tests, build passed |
| Browser | User decision | Same feature | UIT matrix | Skipped: explicit no; business acceptance unverified |
| Reviews | Inline executors | BE/FE security and quality | Committed review reports | No blocking BE findings; 3 optional suggestions deferred; FE timer fixed |
| Final BE gates | `/root` | Isolated test DB/Redis, backup/restore | Full backend suite and package gates | Full BE 2,647 + crypto 15 passed; shared gate 489 passed; API gate/build passed; resources restored/released |

See `docs/superpowers/reviews/2026-10-06-recipe-bom-forecast-verification.md`
for the final scope audit, fresh results, retained baseline evidence and delivery boundaries.

## Plan self-review and approval boundary

Coverage: spec acceptance 1/6 → Tasks 7–10; 2/7 → Tasks 2/4/5; 3–5 → Tasks 3/5;
8 → Task 5; 9 → Tasks 4/6; 10 → Task 10; 11 → Tasks 1/11/12; 12 → Task 11.
No application code changed during planning. All code tasks name layer skills,
owner, files, dependencies and verification; shared contracts precede parallel consumers.
Execution mode and executor were selected by user as recorded in Execution Context.

## Approved focused review remediation — 2026-10-06

User approved all four concrete findings in `2026-10-06-recipe-bom-forecast-deep-review.md`, with systematic-debugging. Existing FULL EXECUTION / Inline / current checkout remains in force. Native supplier currency was the approved recommendation; no conversion rule added.

- [x] Preserve native supplier price/currency in shared contract, BE response and FE formatting.
- [x] Refresh active recipe list and material BOM on focus with scoped cache policy.
- [x] Invalidate BOM/Forecast caches on failed/completed terminal transitions, including retry/job changes.
- [x] Read RM metadata, deletion state, supplier and calculations in one RepeatableRead snapshot.
- [x] Final remediation quality/security checks, build and review evidence closure.

Browser remains skipped per user decision. Prior full-suite evidence for unchanged scopes is retained; only affected regressions and required gates are rerun. No unrelated refactor, schema migration, env, lockfile or deployment work.

## User-requested legacy BOM visual alignment — 2026-10-06

- [x] Read actual legacy ERP BOM detail component and compare with supplied KTP-PEL screenshot.
- [x] Align material identity/supplier header, horizon/date range, inventory summary metrics/callout and allocation panel. Preserve canonical Forecast values, incomplete states, native currency and commercial authorization.
- [x] Close scoped FE verification and design checklist evidence.

Presentation-only FE scope; browser remains skipped under the existing user decision. No new BE/contract or calculation changes.


## Superseding legacy parity correction — user approved 14:09 WIB

Mode FULL EXECUTION, Inline, current checkout. Source and rules: spec §12. Prior completed gates remain historical; new calculation changes require affected fresh checks.

- [x] Shared period normalization / schema tests (backend-schema-dto).
- [x] Legacy net allocation, rounding, size and Safety helpers with RED/GREEN (backend-service/backend-testing).
- [x] Batched BOM projection, ACTIVE eligibility and exact-period stock (backend-service).
- [x] Grouped product/material/Sales/Forecast/Safety list and expand UI (frontend-ui-design/frontend-dev-flow).
- [x] Service/route/shared/FE regressions; final checks/build, reviews and documentation.

Test resource owner remains /root; each DB runner backs up and restores isolated flamboyan_test / Redis DB1, with no overlapping lease. No legacy/dev DB mutation. Missing production booking model remains an explicit parity limitation.

Fresh closure: Recipes BE 131/13, final material/route/math 34/3 (overlap), latest math 14/1; shared 490/32; FE logic 75/14 and UI 26/6. API conventions 0 issues, architecture 21/7, typecheck/build exit 0. FE conventions 0 issues, architecture 9/4, typecheck/build exit 0. Security gate PASS and working-tree scan 79 files with zero findings/evidence errors. Workflow/parity/Postman JSON/diff checks PASS. No browser or identical-row KTP-PEL comparison; booking model gap remains. Unchanged full-suite baseline is historical, not a fresh full CI run.

## CI frozen-install correction — 2026-10-06

- [x] Reproduce GitHub Actions frozen-lockfile failure with Bun 1.3.14 locally.
- [x] Identify floating React Query/devtools `latest` resolving 5.104.1 against tested 5.104.0 lock entries.
- [x] Pin both manifests to 5.104.0 and synchronize only workspace lock metadata; no resolved package version changes.
- [x] Validate full `bunx bun@1.3.14 install --frozen-lockfile` (exit 0).

Original CI run 37430501752 failed all jobs at dependency installation before application tests. Replacement run is tracked on PR #64 after push. No test threshold/gate bypass or dependency upgrade.

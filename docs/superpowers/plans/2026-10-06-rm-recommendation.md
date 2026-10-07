# Forecast RM Recommendation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend Forecast RM planning with legacy-compatible FG BOM demand, supplier groups, overrides, bulk horizon, visibility and matching reports while preserving the independent RM engine.

**Architecture:** Reuse Recipes projection/conversion for the active FG source and retain the existing independent engine for nonactive mode. Add a separate planning overlay and persistence for overrides/visibility; keep Work Order/Purchase and Open PO workflows intact. Database and shared contracts complete before parallel backend/frontend consumers.

**Tech Stack:** Bun 1.3.14, Hono, Prisma 7/PostgreSQL, Redis/BullMQ, Zod 4, React 19, TanStack Start/Query/Table, Bun test and Vitest.

---

## Execution Context

- Execution mode: `1 = FULL EXECUTION` (chosen by user 2026-10-06).
- Executor: OpenCode owns database, shared contract and BE; Codex owns FE. User assigned these roles on 2026-10-06; do not substitute Codex for the BE executor.
- Plan approval: user approved on 2026-10-06 after second review.
- Start authorization: user authorized BE-scope execution in FULL mode on 2026-10-06. FE track still waits for an explicit start instruction and the committed shared-contract handoff.
- Working directory: `/Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan`
- Branch: `feature/rm-recommendation`; base and PR target: `main`.
- Spec: `docs/superpowers/specs/2026-10-06-rm-recommendation-design.md`.
- Initial design commit: `dccbe7cc`; the spec's second-review corrections accompany this plan.
- Worktree preference is resolved at execution handoff, before implementation writes.
- This plan authorizes no production/development reset or Postman cloud publication.

## Review conclusions and global constraints

User-approved business decisions are covered by the spec. The second review found missing SOP matrices and implementation ambiguities, now documented: active sorting cannot rely on RM runs; monthly planning overrides do not replace engine adjustments; two-month reads must not change PIC horizon; finalize has existing row-level semantics; Others/direct issuance remains compatible.

This is one connected planning feature, not a replacement purchasing subsystem. Tester, Discontinue, MOQ/LT editing, new Open PO behavior and auto-created Work Orders are excluded.

Use the complete backend/frontend SOP Compliance matrices in the spec as mandatory constraints. In particular: canonical shared schemas; four base pairs and derived picks; strict JSON/no coercion; typed transactions and SQL; no N+1; mutation logging; standard responses; functional services; approved file suffixes/layer direction; frontend mutation generics and names; no cross-feature services; small components. The plan tasks below own enforcement and evidence for every matrix row.

Run policy: `docs/conventions/testing-policy.md` before generic TDD. Backend/shared/FE logic require RED → GREEN. Presentation uses visual evidence and existing tests. One controller leases the PostgreSQL/Redis test pair, records owner/command/process, waits for exit, cleans fixtures, and restores prior state after all dependent runners. Serialize heavy gates. Host-access tests use explicitly validated test targets; never rely on NODE_ENV alone for Prisma migration children. No dependency or lockfile changes are expected.

### Commands and test contexts

Commands below run from repository root unless a task says `apps/api`, `apps/web`, or `packages/shared`. `bun --cwd <directory> run <script>` selects package scripts. For scoped tests use the command from the stated package directory, not a root Bun test invocation (API preload must load).

```bash
bun --version
git status --short
bun run check:workflow
```

Expected: pinned Bun 1.3.14, inspected working tree, workflow zero errors. If Bun differs, resolve the approved runtime before test/install work; preserve lockfile.

## Ownership, file map and dependencies

| Owner | Files and responsibility |
| --- | --- |
| Coordinator | This plan, spec, evidence, branch/checkpoint/test leases; no delegated file duplication |
| Database owner | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261006090000_rm_recommendation_planning/migration.sql`, `apps/api/src/test/migration/rm-recommendation.test.ts`, test cleanup |
| Shared owner | `packages/shared/src/forecast/rm/rm-forecast.schema.ts`, its test, new `rm-planning.schema.ts` and test; API schema re-exports |
| BE owner | `apps/api/src/modules/application/forecast/rm/` service/controller/routes; new `internal/rm-planning.*.shared.ts` helpers; scoped API tests |
| FE owner | `apps/web/src/features/forecast/rm/` services/queries/hooks/components/report; affected cache helpers and route; scoped FE tests |
| Integration owner | Cross-layer verification, documentation, security evidence and CI handoff |

Dependency graph: Task 0 → 1 → 2 → fork. BE: 3 → 4 → 5 → 6 → 7. FE: 8 → 9 → 10 → 11. Both tracks join at 12 → 13 → 14. FE starts from the committed shared contract; it does not wait for HTTP implementation. Same-file edits serialize. Task 2 owns all schema changes; reopen shared gate if contracts change later.

### OpenCode / Codex handoff

- OpenCode owns Tasks 1–7, API baseline in Task 0, database/shared tests and backend review/documentation. OpenCode is the exclusive database/shared-contract writer and the initial PostgreSQL/Redis test owner.
- Codex owns Tasks 8–11, FE baseline in Task 0, frontend tests and frontend review/documentation. Codex does not edit API, Prisma or shared contract files concurrently with OpenCode.
- Tasks 12–14 are coordinated after both track reports. OpenCode supplies BE evidence; Codex supplies FE evidence. Root plan, spec, CHANGELOG and shared documentation edits serialize; each executor reports changes rather than staging another executor's files.
- Before Codex starts FE, OpenCode hands off: database migration/generation verification, shared-contract commit hash, changed contract paths, exact exported DTOs/endpoints, passing schema tests, unresolved issues, and active test process/lease status. FE can then proceed against that contract while OpenCode builds services/routes.
- Execution mode remains PENDING until the user chooses it. Role assignment or plan approval does not choose mode or authorize immediate implementation.
- Shared working folder: never switch branches, reset, clean or stage all changes while the other executor is active. Worktree choice remains for execution setup; any independent checkout must contain the prerequisite contract commit and preserve ignored environment files.

Prompt to give OpenCode:

```text
You own database, shared contract and backend for Forecast RM Recommendation.
Read AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, docs/ai-development-flow.md,
docs/product-context.md and .agents/prompt-execution.md.
Spec: docs/superpowers/specs/2026-10-06-rm-recommendation-design.md
Plan: docs/superpowers/plans/2026-10-06-rm-recommendation.md
Use the approved plan; do not restart brainstorming or redesign agreed formulas.
Codex owns frontend. Do not implement frontend tasks.
Before implementation, resolve PENDING execution mode and start authorization
with the user; do not infer either from this handoff.
Complete database gate then tested shared-contract commit (Tasks 1–2).
Send the user the contract hash, migration/generation/test evidence, exact DTOs,
endpoints and resource-lease status so they can hand off to Codex.
Then continue BE Tasks 3–7 under the approved mode.
Preserve independent RM nonactive behavior; active source follows legacy Recipes.
Own the test DB/Redis exclusively; do not overlap another executor's runners.
Stage only your intended files and coordinate root/shared documents explicitly.
```

New internal BE files use `.shared.ts` for database helpers and `.utils.ts` for pure logic. The table/report shares effective values from backend; no duplicated frontend financial calculation.

## Contract decisions

Extend existing response with an optional `planning` object for backward-compatible fixtures/consumers. Production `/forecast/rm` list/detail fills it for regular RM. Existing Others callers keep their existing mapper and no new projection behavior. New UI handles absent planning as unavailable rather than inventing values.

`ResponseRmPlanningDTO` contains source (`FG_BOM`/`RM_ENGINE`), group (`FFO`/`FP_IMPORT`/`FP_LOCAL` or null), supplier validity, `work_order_id`, `hidden_at`, effective horizon, monthly source/override/effective values, source Safety, total need, two-month total, recommendation. Each month has month/year and `locked` derived from existing RM lifecycle status. The source monthly value in nonactive mode is existing `final_forecast`; legacy engine columns remain intact. Active planning is taken only from Recipes helpers. Top-level existing planning summary fields are aligned with this overlay for regular RM so existing Work Order/Purchase consumers see the same recommendation; engine persistence is untouched.

| Method/path, relative to `/api/app/forecast/rm` | Contract | Permission / result |
| --- | --- | --- |
| GET `/` | Existing query + `group`, `visibility`; filters before pagination | read / existing paginated response |
| GET `/:rm_slug` | Existing params/period + planning object | read / existing response |
| PATCH `/planning/horizon` | `{rm_slugs, total_need_horizon}` | adjust / `{count}` |
| PUT `/planning/override` | `{rm_slug,month,year,quantity}` | adjust / `{message}` |
| DELETE `/planning/override/:rm_slug` | param + `{month,year}` query | adjust / `{message}` |
| PATCH `/planning/visibility` | `{rm_slugs,month,year,hidden}` | adjust / `{count}` |
| GET `/export` | Existing query + `export_mode=table`, `export_columns`, `selected_rm_slugs` | read / CSV; absent mode retains old format |
| GET `/planning/report` | Same filtered table export query | read / `ResponseForecastRmDTO[]` in standard envelope |

`group` is optional: absent means All. `visibility` is `VISIBLE|HIDDEN|ALL`; absent backend value means ALL to preserve existing callers, Forecast RM page explicitly defaults to VISIBLE. Lists contain 1–500 unique slugs, each length 1–150; duplicate slugs are validation errors. Export selection/columns use comma-separated URL values normalized by shared validators; cap raw lengths and element counts. A selection must belong to the current filtered scope; reject stale/invalid selection rather than exporting unrelated rows. Table export cap: 50,000 RM rows; old row-per-month cap remains unchanged. Reaching a cap fails explicitly; no partial report.

Errors: 400 malformed/empty/duplicate selection or invalid export column; 401 unauthenticated; 403 missing permission; 404 RM/Work Order missing or deleted; 409 finalized override or concurrency conflict. No new permission keys. Actor comes from authenticated context, never request JSON. New update schemas use `.partial()` only where partial update semantics are needed; these command payloads use strict required picks.

### Task 0: Confirm baseline and execution setup

**REQUIRED SKILL:** `feature-context-load`, `backend-dev-flow`, `frontend-dev-flow`, `backend-testing`, `frontend-testing`, `verification-before-completion`.

**Owner/dependency:** Coordinator; approved plan, mode and executor required before implementation.
**Files:** Read `.agents/prompt-execution.md`, `docs/conventions/testing-policy.md`, existing RM test files; record evidence in `docs/superpowers/reviews/2026-10-06-rm-recommendation-verification.md`.

- [ ] Record execution mode/executor and worktree decision; inspect dirty state and environment without printing secrets.
- [ ] Lease test DB/Redis. Validate targets with existing `apps/api/src/test/test-environment.ts`; backup according to backend-testing before shared-resource runners.
- [ ] From `apps/api`, run `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/rm/` once. Expected all baseline tests pass; record exact count and current commit.
- [ ] From `apps/web`, run `bun run test:logic src/test/forecast/rm/`; from `packages/shared`, run `bun test src/forecast/rm/`. Expected pass. Failed baseline is investigated before edits.
- [ ] Record settings snapshots used by fixtures, especially `fg_forecast_active`; every test restores its previous value instead of relying on a global default.

### Task 1: Add planning persistence and migration

**REQUIRED SKILL:** `backend-database`, `backend-testing`, `backend-type-safety`.

**Owner/dependency:** Database owner; Task 0. No consumer writes before completion.
**Files:** Modify `apps/api/prisma/schema.prisma`, `apps/api/src/test/setup.ts`; create migration and migration test at paths in ownership map.

- [ ] Add a migration test that verifies override uniqueness and Work Order defaults using existing migration-test harness. Core assertion after creating one override is:

```ts
await expect(prisma.rMNeedOverride.create({ data: {
  rm_id: rm.id, month: 12, year: 2026, quantity: 0, created_by: actor,
} })).rejects.toMatchObject({ code: "P2002" });
expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } })).hidden_at).toBeNull();
```

The first override and `rm`, `wo`, `actor` are local fixtures created in that migration test using current required model fields; use a unique `RM-PLAN-MIG-` prefix and clean allocations before Work Orders. Test transaction rollback leaves no overrides from an aborted transaction.
- [ ] Run from `apps/api`: `NODE_ENV=test bun test --serial src/test/migration/rm-recommendation.test.ts`; expect missing model/column failure before migration.
- [ ] Add this model and inverse `need_overrides RMNeedOverride[]` on `RawMaterial`:

```prisma
model RMNeedOverride {
  id         Int      @id @default(autoincrement())
  rm_id      String   @db.VarChar(36)
  month      Int      @db.SmallInt
  year       Int      @db.SmallInt
  quantity   Decimal  @db.Decimal(18, 2)
  created_by String   @db.VarChar(100)
  updated_by String?  @db.VarChar(100)
  created_at DateTime @default(now())
  updated_at DateTime @updatedAt
  rm RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Cascade)
  @@unique([rm_id, month, year])
  @@index([year, month])
  @@map("rm_need_overrides")
}
```

Add `hidden_at DateTime?` and `@@index([year, month, hidden_at, rm_id])` to `RMWorkOrder`. Generate additive migration; include SQL checks `month BETWEEN 1 AND 12`, `year BETWEEN 2000 AND 2100`, `quantity >= 0`. No data conversion or deletion. Global test reset calls `prisma.rMNeedOverride.deleteMany()` before rawMaterial deletion.
- [ ] Run Prisma validate/generate. Apply migration only with explicitly supplied validated test DATABASE_URL, then rerun migration test. Inspect resulting columns/indexes and unchanged Work Order quantities. Test-target preparation follows backend-database; never fall back to development database.
- [ ] Commit coherent database gate; record migration/generation evidence and commit hash before Task 2.

### Task 2: Lock shared planning contract

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`.

**Owner/dependency:** Shared owner; Task 1. Own all shared changes until committed.
**Files:** Create `packages/shared/src/forecast/rm/rm-planning.schema.ts`, `rm-planning.schema.test.ts`, `rm-forecast.numeric.ts`; modify `rm-forecast.schema.ts` and `.test.ts` there; modify API `rm-forecast.schema.ts` re-exports.

- [ ] Write schema tests first using actual exports below:

```ts
expect(RequestRmPlanningSchema.pick({ rm_slug: true, month: true, year: true, quantity: true })
  .required().parse({ rm_slug: "oil", month: 12, year: 2026, quantity: 0 }).quantity).toBe(0);
expect(RequestRmPlanningSchema.safeParse({ quantity: "1" }).success).toBe(false);
expect(RequestRmPlanningSchema.safeParse({ rm_slugs: ["oil", "oil"] }).success).toBe(false);
expect(QueryRmPlanningSchema.parse({ month: "12", year: "2026" }).month).toBe(12);
expect(QueryRmPlanningSchema.safeParse({ group: "IMPORT" }).success).toBe(false);
```

- [ ] Run from `packages/shared`: `bun test src/forecast/rm/rm-planning.schema.test.ts`; expect missing export failure.
- [ ] Author base four pairs. Use these exact public field names and domains:

```ts
export const RmPlanningGroupSchema = z.enum(["FFO", "FP_IMPORT", "FP_LOCAL"]);
export const RmPlanningVisibilitySchema = z.enum(["VISIBLE", "HIDDEN", "ALL"]);
const slug = z.string().trim().min(1, "RM wajib diisi").max(150);
const slugs = z.array(slug).min(1, "Pilih minimal satu RM").max(500)
  .refine(values => new Set(values).size === values.length, "Pilihan RM tidak boleh duplikat");
export const RequestRmPlanningSchema = z.object({
  rm_slug: slug.optional(), rm_slugs: slugs.optional(),
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  quantity: Decimal18x2Schema.optional(),
  total_need_horizon: z.number().int().min(1).max(12).optional(),
  hidden: z.boolean().optional(),
});
export type RequestRmPlanningDTO = z.input<typeof RequestRmPlanningSchema>;
export const ParamRmPlanningSchema = z.object({ rm_slug: slug });
export type ParamRmPlanningDTO = z.infer<typeof ParamRmPlanningSchema>;
```

Move existing private Decimal18x2Schema unchanged from rm-forecast.schema.ts to rm-forecast.numeric.ts and export it; both schemas import it. This avoids a schema import cycle. Import zDate/zQueryNumber from `../../lib/boundary.js`. Query DTO uses z.infer. Extend existing RM query with the planning query fields using `.extend(QueryRmPlanningSchema.shape)`; add `planning: ResponseRmPlanningSchema.optional()` to existing response.

```ts
export const RmPlanningColumnSchema = z.enum([
  "rm_code", "rm_name", "lead_time", "moq", "sales-history", "forecast-values",
  "mape", "total_forecast", "safety_stock", "total_demand", "need_produce",
  "recipe_safety_stock_avg", "add_ss_ratio", "total_need", "recommendation",
  "workorder", "current_stock", "net_stock", "current_stock_open_po",
  "open_po_monthly", "total_po", "supplier_group", "source", "total_need_two_months",
]);
const exportColumns = z.string().max(2000).refine(value => {
  const columns = value.split(",");
  return columns.length > 0 && new Set(columns).size === columns.length
    && columns.every(column => RmPlanningColumnSchema.safeParse(column).success);
}, "Kolom export tidak valid");
const selectedSlugs = z.string().max(75500).refine(value =>
  slugs.safeParse(value.split(",")).success, "Pilihan RM tidak valid");
export const QueryRmPlanningSchema = z.object({
  group: RmPlanningGroupSchema.optional(), visibility: RmPlanningVisibilitySchema.optional(),
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  export_mode: z.literal("table").optional(),
  export_columns: exportColumns.optional(), selected_rm_slugs: selectedSlugs.optional(),
});
export type QueryRmPlanningDTO = z.infer<typeof QueryRmPlanningSchema>;
```

Export strings remain validated strings on the wire; consumers split only after parsing. Detail/list use only applicable picks so export fields never affect mutations. Backend export requires table mode for custom columns/selection; old export format remains unchanged.

```ts
export const ResponseRmPlanningSchema = z.object({
  source: z.enum(["FG_BOM", "RM_ENGINE"]),
  group: RmPlanningGroupSchema.nullable(), supplier_priority_valid: z.boolean(),
  work_order_id: z.number().int().positive().nullable(), hidden_at: zDate.nullable(),
  effective_horizon: z.number().int().min(1).max(12),
  monthly: z.array(z.object({
    month: z.number().int().min(1).max(12), year: z.number().int().min(2000).max(2100),
    source_need: z.number().finite(), override_need: z.number().nonnegative().nullable(),
    effective_need: z.number().finite(), locked: z.boolean(),
  })).min(1).max(12),
  safety_stock: z.number().finite(), total_need: z.number().finite(),
  total_need_two_months: z.number().finite(), recommendation_quantity: z.number().nonnegative(),
});
export type ResponseRmPlanningDTO = z.infer<typeof ResponseRmPlanningSchema>;
```

Keep engine source values finite without introducing a new nonnegative clamp in nonactive mode. Quantity overrides remain nonnegative. Internal comparison may fetch two months while response monthly array follows displayed horizon.
- [ ] Test every existing column ID above plus new planning columns. Group columns expand into month-specific report columns in order. Action/selection columns are never exported. CSV and PDF share the exact column ID contract.
- [ ] Run `bun test src/forecast/rm/` and `bun run check` from shared; preserve old response parsing tests. Verify API schema file only re-exports. Commit contract, record exact exports and hash; no placeholder DTO names at consumer handoff.

### Task 3: Build pure planning overlay and supplier resolver

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Owner/dependency:** BE; Task 2. FE Task 8 may run concurrently.
**Files:** Create `apps/api/src/modules/application/forecast/rm/internal/rm-planning.utils.ts`; create `apps/api/src/test/forecast/rm/rm-planning.utils.test.ts`.

- [ ] Write pure regression cases: source `[40,60]`, override first `0`, horizon 1 → Total Need 0, two-month 60; Safety 10, RM stock 20, Open PO 5 → recommendation 0. Without override horizon 2 → recommendation 85.

```ts
expect(calculatePlanning([40, 60], [0, null], 1, 10, 20, 5)).toEqual({
  effective: [0, 60], totalNeed: 0, twoMonths: 60, recommendation: 0,
});
expect(resolvePlanningGroup([{ is_fragrance: true, source: "IMPORT" }])).toBe("FFO");
expect(resolvePlanningGroup([])).toBeNull();
expect(resolvePlanningGroup([
  { is_fragrance: false, source: "LOCAL" }, { is_fragrance: false, source: "IMPORT" },
])).toBeNull();
```

- [ ] Run from API: `NODE_ENV=test bun test --serial src/test/forecast/rm/rm-planning.utils.test.ts`; capture RED.
- [ ] Implement helpers (explicit return types), using Prisma.Decimal for sums:

```ts
export function calculatePlanning(
  source: number[], overrides: Array<number | null>, horizon: number,
  safety: number, stock: number, openPo: number,
): { effective: number[]; totalNeed: number; twoMonths: number; recommendation: number } {
  const effective = source.map((value, index) => overrides[index] ?? value);
  const sum = (values: number[]): Prisma.Decimal => values.reduce(
    (total, value) => total.add(value), new Prisma.Decimal(0));
  const total = sum(effective.slice(0, horizon));
  return { effective, totalNeed: total.toNumber(),
    twoMonths: sum(effective.slice(0, 2)).toNumber(),
    recommendation: Prisma.Decimal.max(0, total.add(safety).sub(stock).sub(openPo)).toNumber() };
}
export function resolvePlanningGroup(
  preferred: Array<{ is_fragrance: boolean; source: "LOCAL" | "IMPORT" }>,
): "FFO" | "FP_IMPORT" | "FP_LOCAL" | null {
  if (preferred.length !== 1) return null;
  const supplier = preferred[0];
  if (!supplier) return null;
  return supplier.is_fragrance ? "FFO" : supplier.source === "IMPORT" ? "FP_IMPORT" : "FP_LOCAL";
}
```

- [ ] GREEN with fractional inputs, all three groups, duplicate preference, horizon 1/12 and zero override; commit helper and tests.

### Task 4: Add FG source projection and mode-safe reads

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Owner/dependency:** BE; Task 3.
**Files:** Create `internal/rm-planning.source.shared.ts`, `internal/rm-planning.read.shared.ts`; modify `internal/rm-forecast.db.shared.ts`, `rm-forecast.read.shared.ts`, `rm-forecast.mapper.utils.ts`; tests `rm-planning.source.test.ts`, `rm-planning.read.test.ts` in existing API RM test directory.

- [ ] Seed dedicated ACTIVE FG/BOM/stock/Forecast fixtures; assert list/detail work when no RMForecast exists. Check FG `[100,100]`, stock 150, recipe 2 → material `[0,100]`; actual FG `[60,90,120]`, safety 10% → FG safety 9 and RM safety 18. Add size enabled/disabled/zero, repeated RM, decimal line floors and deleted/inactive FG.
- [ ] RED: existing active read uses RM rows rather than the FG fixture; expected demand/Safety mismatch.
- [ ] Implement `loadRmPlanningSource(db, rmIds, period)` with batched `fGRecipeItem.findMany` including `fg_id,rm_id,quantity,use_size_calc`; collect unique FG IDs, call existing `loadBomProjection`, group recipe lines by FG/RM, call existing `convertFgAllocation`, then sum its Decimal monthly/Safety values per RM. Reuse `createBomTotals`/`accumulateBomAllocation` where appropriate. Do not recompute FG allocation or Safety in RM code.

```ts
const projectionByFg = await loadBomProjection(db, [...new Set(lines.map(line => line.fg_id))], {
  start_month: period.month, start_year: period.year, horizon: Math.max(period.horizon, 2),
});
// For each grouped FG/RM pair, using its full set of recipe lines:
const allocation = convertFgAllocation(group.lines, entry.projection, entry.size);
accumulateBomAllocation(totals, group.fg_id, allocation);
```

The grouping entries are locally typed `{fg_id:string;rm_id:string;lines:BomLine[]}`; `entry` comes from projectionByFg and missing entries are skipped exactly as Recipes eligibility requires. Read helpers accept `ForecastRmReadDb & ForecastReadDb` capabilities; do not import another service.
- [ ] Integrate list/detail through a repeatable-read service transaction so source settings, FG inputs, overrides and RM stock are consistent. Nonactive/`is_others=true` retain existing mapper/engine source. Regular RM fetches comparison input for `max(display horizon,2)` but calls effective PIC horizon logic with the original display horizon.
- [ ] Add `planning` object, override map keyed `rm_id|year|month`, and existing RM status-derived locks. Align top-level `total_need`, `effective_safety_stock`, `net_stock`, `available_stock`, `recommendation_quantity` with effective planning values; preserve original nonactive monthly engine fields. Active monthly display uses planning source/effective values, not stale RM rows. Preserve Work Order data unchanged.
- [ ] GREEN tests plus existing `rm-forecast.mapper.test.ts`, `rm-forecast.read.shared.test.ts`, `rm-forecast.run.shared.test.ts`, `rm-forecast.mutation.shared.test.ts`, `rm-forecast.reset.shared.test.ts`. Explicitly set mode in old engine fixtures. Record old-source values before/after overlay with no overrides. Commit source/read unit.

### Task 5: Supplier/visibility filtering and authoritative sorting

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Owner/dependency:** BE; Task 4.
**Files:** Create `internal/rm-planning.scope.shared.ts`; modify `rm-planning.read.shared.ts`, `rm-forecast.read.shared.ts`; test `rm-planning.scope.test.ts`.

- [ ] RED fixtures: one preferred fragrance, import, local, zero preferred, two preferred; hidden/nonhidden Work Orders in December and January. Request page size 1 and assert correct total across pages, not page-local filtering.
- [ ] Resolve scope using parameterized SQL: preferred supplier lateral/group subquery counts valid preferred rows; classification only if count=1. Hidden predicate uses selected Work Order month/year. All filters and selected IDs precede count and pagination. Use CASE-whitelisted sort direction/columns and stable RM id tie-breaker.

```sql
CASE WHEN COUNT(*) = 1 THEN
  CASE WHEN BOOL_OR(s.is_fragrance) THEN 'FFO'
       WHEN MIN(s.source::text) = 'IMPORT' THEN 'FP_IMPORT'
       ELSE 'FP_LOCAL' END
ELSE NULL END
```

The subquery scopes `sm.is_preferred = true AND s.deleted_at IS NULL`, groups by raw_material_id, and is left joined so invalid/missing suppliers remain in All. Visible means no matching WO or hidden_at IS NULL; Hidden requires hidden_at IS NOT NULL. Backend absent visibility remains All.
- [ ] Active `need_produce` sorting uses the active source's anchor net RM requirement, matching what the active column displays, rather than persisted RMForecast. Build matching source in bounded batches before global sorting/pagination; retain only sort keys until final page hydration. Do not take first N then sort. Code sort uses database pagination. Status continues to mean existing RM lifecycle status; null source rows appear with no status filter and are excluded by explicit DRAFT/ADJUSTED/FINALIZED filters.
- [ ] Verify December hide does not hide January, invalid supplier never leaks into a group, each sort gives full count, and raw query count grows by bounded batches rather than RM count. Run `NODE_ENV=test bun test --serial src/test/forecast/rm/rm-planning.scope.test.ts` from API; inspect EXPLAIN against new visibility index. Commit.

### Task 6: Planning mutations with finalized guard

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Owner/dependency:** BE; Task 5.
**Files:** Create `internal/rm-planning.mutation.shared.ts`; modify `rm-forecast.service.ts` as service facade; tests `rm-planning.mutation.test.ts`. Existing `rm-forecast.mutation.shared.ts` changes only if required for shared lock ordering.

- [ ] RED tests: atomic bulk horizon containing nonexistent RM changes nothing; duplicate request fails validation; override 0 persists separately; reset deletes only override; finalized create/update/reset fail; hide missing Work Order changes nothing; hidden approved WO retains all quantities/allocations.
- [ ] Implement functional `setPlanningHorizon`, `savePlanningOverride`, `resetPlanningOverride`, `setPlanningVisibility` with typed request picks from shared. Use one transaction each, lock selected raw_material rows ordered by id, validate count, then use `createMany(skipDuplicates)` + `updateMany` for horizon (no awaited upsert loop). Scope regular nondeleted RM; Others mutation attempts return 400 because this feature's planning actions are on the regular RM screen.
- [ ] Override transaction locks an existing RMForecast row with the current `FOR UPDATE` pattern before checking FINALIZED. Then upsert/delete override by composite key. For an absent forecast row, acquire the RM row lock first and use a serializable transaction to cover concurrent insert/finalize; map serialization failure to ConflictError. Deterministic order: RM row, then RMForecast. Verify compatibility with existing finalize lock ordering; do not create synthetic forecasts merely to acquire a lock.

```ts
const existing = await tx.rMForecast.findUnique({ where: { rm_id_month_year: { rm_id, month, year } } });
if (existing?.status === "FINALIZED") throw new ConflictError("Periode sudah di-finalize");
await tx.rMNeedOverride.upsert({
  where: { rm_id_month_year: { rm_id, month, year } },
  create: { rm_id, month, year, quantity: new Prisma.Decimal(quantity), created_by: actorEmail },
  update: { quantity: new Prisma.Decimal(quantity), updated_by: actorEmail },
});
```

This block follows locks inside the transaction, never a check-before-transaction. Reset uses deleteMany after the same guard and is idempotent. Preserve overrides across engine runs/resets and source changes.
- [ ] Visibility uses `updateMany` only after all selected Work Orders are locked and validated for the exact period. Set `hidden_at` to now/null and audit actor; never change status, quantity or allocation. Horizon preference changes do not depend on finalized monthly state.
- [ ] Run race tests with controlled transaction barriers (not timing sleeps): override versus finalize on existing row; serializable conflict on absent-row concurrent writer; duplicate writes resolve without partial data. Map P2002/P2025/P2034 via narrowed project helpers and ConflictError as applicable. GREEN scoped suite; commit.

### Task 7: Routes, reports, backend review

**REQUIRED SKILL:** `backend-controller-routes`, `backend-service`, `backend-export-csv`, `backend-type-safety`, `backend-testing`, `rbac-permissions`, `backend-security-review`, `backend-code-review`.

**Owner/dependency:** BE; Task 6.
**Files:** Modify `rm-forecast.controller.ts`, `rm-forecast.route.ts`, `rm-forecast.service.ts`; create `internal/rm-planning.report.shared.ts`; extend `rm-forecast.routes.test.ts`, create `rm-planning.report.test.ts`.

- [ ] Add route tests for every contract row using existing non-system read/adjust actors. Assert 401/403, required body fields, zero override, invalid group, finalized 409, stale selection 400, missing RM/WO 404. RED before wiring.
- [ ] Wire static routes before `/:rm_slug`. Example exact route middleware:

```ts
rmForecastRoute.patch("/planning/horizon", requirePerm("forecast:rm:adjust"),
  validate("json", RequestRmPlanningSchema.pick({ rm_slugs: true, total_need_horizon: true }).required()),
  planningHorizonHandler);
rmForecastRoute.put("/planning/override", requirePerm("forecast:rm:adjust"),
  validate("json", RequestRmPlanningSchema.pick({ rm_slug: true, month: true, year: true, quantity: true }).required()),
  planningOverrideHandler);
rmForecastRoute.delete("/planning/override/:rm_slug", requirePerm("forecast:rm:adjust"),
  validate("param", ParamRmPlanningSchema),
  validate("query", QueryRmPlanningSchema.pick({ month: true, year: true }).required()),
  planningOverrideResetHandler);
rmForecastRoute.patch("/planning/visibility", requirePerm("forecast:rm:adjust"),
  validate("json", RequestRmPlanningSchema.pick({ rm_slugs: true, month: true, year: true, hidden: true }).required()),
  planningVisibilityHandler);
rmForecastRoute.get("/planning/report", requirePerm("forecast:rm:read"),
  validate("query", QueryForecastRmSchema), planningReportHandler);
```

Named handlers obtain validated DTO picks and authenticated actor, call corresponding service facade, await logActivity for every mutation, return sendSuccess 200. Report returns standard array envelope. Preserve all existing route registrations and permissions.
- [ ] Report helper shares scope/projection code with list, reads a consistent bounded dataset, honors selected IDs and columns, and returns complete rows. Validate selection against filters before exporting. Test two pages with only second-page selection and hidden-state filter. Deterministic column expansion follows shared enum; do not accept SQL identifiers from CSV input.
- [ ] Add table CSV path selected by export_mode. Build UTF-8 BOM/CRLF with existing CSV response and correct escaping/formula-injection protection for untrusted text; numeric cells remain numbers. Test commas, quotes, newlines and spreadsheet formula prefixes. Old export request without mode retains its existing behavior.
- [ ] Run from API: `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/rm/`; then `bun run check` and heap-bounded `bun run typecheck`. Perform backend security/code review; record findings/evidence. Follow mode's fixed review checkpoints before fixes/next layer. Commit stable backend unit.

### Task 8: Frontend transport and query contract

**REQUIRED SKILL:** `feature-context-load`, `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`.

**Owner/dependency:** FE; Task 2 only, independent of BE implementation.
**Files:** Modify `apps/web/src/features/forecast/rm/rm.service.ts`, `rm.queries.ts`; create `planning.service.ts`; modify `apps/web/src/test/forecast/rm/rm.service.test.ts`, `rm.queries.test.ts`; create `planning.service.test.ts`.

- [ ] RED transport tests using mocked apiFetch: exact paths/methods/body, DELETE URL encoding, group/visibility/export params retained, report response parsed, 403 propagated. Shared schema owns value validation; do not duplicate its entire suite in FE.
- [ ] Add typed service exports `setHorizon`, `saveOverride`, `resetOverride`, `setVisibility`, `report` in planning.service.ts. Example:

```ts
export const saveOverride = (
  body: Required<Pick<RequestRmPlanningDTO, "rm_slug" | "month" | "year" | "quantity">>,
): Promise<ResponseForecastRmMutationDTO> =>
  apiFetch<ResponseForecastRmMutationDTO>("/forecast/rm/planning/override", {
    method: "PUT", json: body,
  }).then(value => ResponseForecastRmMutationSchema.parse(value));
```

Use BASE `/forecast/rm`, matching current rm.service; apiFetch owns the API prefix. Count operations parse ResponseForecastRmCountSchema. Report parses ResponseForecastRmSchema.array(); use SSR-safe apiFetch/apiFetchBlob, no window in services.
- [ ] Query keys include full validated period/group/visibility/filter state. Add report query factory only if consumed by useQuery; user-triggered report can be mutation with explicit typed result. Preserve run polling terminal logic and Open PO keys.
- [ ] Run from web: `bun run test:logic src/test/forecast/rm/planning.service.test.ts src/test/forecast/rm/rm.service.test.ts src/test/forecast/rm/rm.queries.test.ts`; GREEN without live backend. Commit.

### Task 9: URL, selection, mutations and cache behavior

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`.

**Owner/dependency:** FE; Task 8.
**Files:** Modify `use.rm.ts`; create `use.planning.ts`, `planning-state.ts`; modify `apps/web/src/lib/recipe-bom-cache.ts`; extend `apps/web/src/test/forecast/rm/use.rm.test.tsx`; create `planning-state.test.ts`, `use.planning.test.tsx`.

- [ ] RED hook tests: group/visibility retained in URL/request; changing period/group/visibility/search resets page and row selection; reload preserves filters; empty selections disable mutations; override 0 sends number zero; mode toggle refreshes RM data; failure does not emit success notification.
- [ ] Implement useActionRmPlanningHorizon/useFormRmPlanningOverride/useActionRmPlanningReset/useActionRmPlanningVisibility with explicit `<ResponseDTO,ApiClientError,RequestDTO>` generics. On success invalidate regular RM list/detail/workorders; quantity-changing planning operations also invalidate existing Purchase candidate keys. Visibility alone does not change Purchase coverage. Preserve Others invalidation where existing shared consumers require it.

```ts
const resetSelectionKey = JSON.stringify({
  month: query.start_month, year: query.start_year, group: query.group,
  visibility: query.visibility, search: query.search, page: query.page,
});
```

Use this stable scope identity in selection effect; selection keys are rm_slug, never row index. Defaults page visibility to VISIBLE while preserving explicit ALL. Numeric form conversion precedes shared parsing. URL mutations keep unrelated valid query fields and reset page to 1 for filter changes.
- [ ] Extend existing `invalidateRecipeBom` helper to also invalidate RM non-run queries, since FG Forecast/issuance/stock/recipe changes already route through that helper. Retain existing keys; test failed/partially successful import invalidation behavior. Existing `apps/web/src/features/inventory/rm/use.rm.ts` and `apps/web/src/features/forecast/settings/use.settings.ts` already invalidate Forecast data; verify their existing behavior with `src/test/inventory/rm/use.rm.test.tsx` and `src/test/forecast/settings/use.settings.test.tsx` instead of duplicating invalidations.

```ts
await client.invalidateQueries({
  predicate: query => query.queryKey[0] === "forecast-rm" && query.queryKey[1] !== "run",
  type: "all",
});
```

- [ ] GREEN from web: `bun run test:logic src/test/forecast/rm/ src/test/forecast/recipe/recipe-bom-cache.test.ts src/test/inventory/rm/use.rm.test.tsx src/test/forecast/settings/use.settings.test.tsx`. Commit scoped FE logic; do not rerun full suites yet.

### Task 10: Planning controls and table presentation

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`, `frontend-testing`, `component-refactoring`.

**Owner/dependency:** FE; Task 9.
**Files:** Modify `components/index.tsx`, `columns.tsx`, `planning-columns.tsx`; create `components/planning-toolbar.tsx`, `need-override-dialog.tsx`, `bulk-horizon-dialog.tsx`; modify existing `components/finalize-dialog.tsx`; existing component tests under `apps/web/src/test/forecast/rm/components/`.

- [ ] Read docs/DESIGN.md, styles.css and frontend-ui-design. Use existing Dialog/Can/Button/Table patterns. Extract only touched toolbar/report/selection responsibilities to keep components ≤400 lines.
- [ ] Bind group selector (Semua/FFO/FP Import/FP Local), visibility selector, selected-count bulk horizon/hide buttons, source label, invalid supplier label and two-month benchmark. Disable hide when selection includes no existing Work Orders; submit only explicitly selected eligible WO rows, make eligible count visible. No auto-created WO.
- [ ] Render planning.monthly effective amounts with source tooltip and override badge; preserve nonactive engine adjustment controls. New override dialog uses planning source/current override and shared strict validation. Reset appears only with override; locked months disable write/reset.

```tsx
<Can perm={PERMISSIONS.forecastRm.adjust}>
  <Button type="button" disabled={month.locked || pending} onClick={openOverride}>
    {formatQty(month.effective_need)}
    {month.override_need !== null && <span>Override</span>}
  </Button>
</Can>
```

Read-only users still see the amount outside the permission-gated edit control. Dialog conversion rejects blank input rather than `Number("")` becoming zero. Keep error dialog open on mutation failure. Finalize count 0 displays “Tidak ada periode RM yang dapat difinalize”; do not claim all FG-derived values are locked.
- [ ] Preserve WorkOrderDialog/OpenPoDialog and existing fields; active display labels clearly identify FG source. Active Safety uses planning.safety_stock and its legacy actual-sales formula hint, not the independent engine's MAE/Z-value hint or ratio editor. Existing nonactive ratio controls and formulas remain unchanged. No new edit MOQ/LT or Tester/Discontinue controls.
- [ ] Run existing affected UI tests from web using `bun run test:ui src/test/forecast/rm/components/`; adjust intentional labels/fixtures only. Record visual checks for desktop/mobile, keyboard, dialog focus, loading/error/empty. Browser tooling requires its normal skill authorization, not assumed from planning approval. Commit presentation.

### Task 11: Matching CSV and PDF table reports

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`.

**Owner/dependency:** FE; Tasks 8–10.
**Files:** Create `apps/web/src/features/forecast/rm/planning-report.ts`, `use.planning-report.ts`; modify `components/index.tsx`; create tests `apps/web/src/test/forecast/rm/planning-report.test.ts`, `use.planning-report.test.tsx`.

- [ ] RED tests: ordered visible columns map exactly; no selection exports all filtered rows; selected slug list is explicit; current page data is never used as all-data report; two-month/Safety/override values read from backend; dynamic monthly columns honor selected horizon.
- [ ] Implement report request builder using shared QueryForecastRmSchema and column whitelist, preserving query period/group/visibility/search/sort. Set `export_mode: "table"`, serialize unique selected slugs and ordered visible column IDs. Exclude selection/actions.

```ts
const exportQuery = QueryForecastRmSchema.parse({
  ...query, page: undefined, take: undefined, export_mode: "table",
  export_columns: orderedVisibleColumns.join(","),
  selected_rm_slugs: selectedSlugs.length ? selectedSlugs.join(",") : undefined,
});
```

- [ ] CSV uses server blob; PDF fetches `/planning/report` before rendering. Open print window on user click before async fetch, handle blocked popup and close/report failures. Escape all text; use current printer identity conventions and period/mode header. Import shared report primitives where available, not another feature service. Render each value from response; never recompute demand/Safety/stock netting in print code.
- [ ] Include `po_months` in table-report requests so dynamic Open PO columns match the screen; it controls report presentation only. Keep current Open PO aggregation/query window unchanged. Engine-only columns hidden by active-mode UI must also be omitted from its exports.
- [ ] GREEN tests including malicious RM name escaping, empty data, rejection, cap error and more than one page. Keep older printForecastRm helper for other consumers if referenced; only RM page switches to new report. Commit.

### Task 12: Integrate contract, source refresh and regression matrix

**REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `backend-type-safety`, `frontend-type-safety`, `rbac-permissions`, `webapp-testing` when authorized.

**Owner/dependency:** Integration owner; BE Task 7 and FE Task 11 complete; test lease exclusive.
**Files:** Existing scoped tests plus `docs/testing/forecast-rm-recommendation-fe-uit.md` and verification report.

- [ ] Exercise real API with dedicated fixtures, frontend origin when browser authorized, and record URL/request/rendered result for FFO/Import/Local, hidden view, override 0/reset, bulk horizon, Work Order unchanged and exports across pages.
- [ ] Test source transitions: active → nonactive → active, changed FG stock/Forecast/BOM/Safety percentage/supplier priority. Planning override survives switching; source changes remain visible below override. Existing engine adjustment/ratio/run/reset/finalize semantics remain unchanged in nonactive mode.
- [ ] From API run `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/rm/ src/test/forecast/recipe/ src/test/purchase/po/candidates/`; existing Others read/adjustment cases live within RM shared tests. From web run `bun run test:logic src/test/forecast/rm/ src/test/forecast/others/ src/test/forecast/recipe/recipe-bom-cache.test.ts`. Record count and commit. No shared-resource overlap.
- [ ] Verify all spec acceptance items 1–12 in evidence. Record unavailable visual/runtime proof explicitly; do not label API-only success as browser success. Commit any integration-only repairs with their affected regressions.

### Task 13: Documentation, security and code review

**REQUIRED SKILL:** `module-documentation`, `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`.

**Owner/dependency:** Integration owner; Task 12.
**Files:** Update `apps/api/docs/application/forecast/rm/README.md`, `apps/api/docs/application/forecast/rm/frontend-integration.md`, `CHANGELOG.md`, plan checkboxes; create `docs/architecture/rm-recommendation.md`, plus `docs/superpowers/reviews/2026-10-06-rm-recommendation-be-security-evidence.md` and `docs/superpowers/reviews/2026-10-06-rm-recommendation-fe-security-evidence.md`.

- [ ] Document methods/body/query/response/errors from contract table, active/nonactive sources, exact Safety and flooring, overrides versus engine edits, visibility semantics, export examples and finalized limitations. Plan checkboxes serve task tracking; update any existing feature backlog found during feature-context-load without creating a duplicate backlog.
- [ ] Update repository Postman collection at `apps/api/docs/postman/erp-flamboyan.postman_collection.json` if required by module-documentation and run `bun run postman:validate` from API; no cloud push. No new env/script means README/env-example edits are N/A.
- [ ] Review SQL whitelists, cross-row authorization, finalized races, transaction boundaries, no partial bulk writes, CSV formula injection, PDF escaping, hidden Purchase invariance, source consistency, bounded export and errors.
- [ ] Present findings at fixed security/code review checkpoints per approved mode; apply only authorized clear fixes and rerun affected checks. Whole-branch review reads actual diff and evidence, not just this plan. Commit docs/evidence after closure.

### Task 14: Required final gates and delivery

**REQUIRED SKILL:** `verification-before-completion`, `finishing-a-development-branch`.

**Owner/dependency:** Coordinator; Task 13 closed.
**Files:** Verification report and this plan.

- [ ] With exclusive test lease, run API `bun run test`; shared `bun run gate`; web `bun run test:logic` and `bun run test:ui`. Record fresh full results once on stable implementation. Run migration suite separately on authorized isolated target.
- [ ] Serialize `bun --cwd apps/api run check`, `NODE_OPTIONS=--max-old-space-size=4096 bun --cwd apps/api run typecheck`, `bun --cwd apps/api run build`, `bun --cwd apps/web run check`, `bun --cwd apps/web run build`; then root `bun run check:workflow`, `bun run check:parity`, `bun run check:security`, `git diff --check`.
- [ ] Confirm all runners exited; release lease and restore saved test state under backend-testing procedure. Report test scope/results and any browser limitation separately.
- [ ] Commit intended files with hooks enabled. Delivery follows requested scope: normal git push of feature branch and PR to main when authorized; inspect remote CI separately from local hook success. Never claim merged/green CI without live evidence.

## Spec coverage / self-review

| Spec requirement | Tasks |
| --- | --- |
| Mode isolation, legacy Recipes formula, shared RM aggregation, stock once | 3,4,12 |
| Supplier priority and invalid state | 3,5,9,10 |
| Horizon, comparison 2 months, bulk atomicity | 1,2,3,4,6,9,10 |
| Separate override, zero/reset, locks/races | 1,2,3,6,9,10,12 |
| WO visibility, selected period, Purchase unchanged | 1,5,6,9,10,12 |
| URL/filter/count/pagination/sorting/selection | 2,5,8,9,10,12 |
| Matching full-dataset CSV/PDF | 2,7,8,11,12 |
| Existing Work Order/Open PO/Others preserved | 4,6,7,10,12 |
| Database → shared → parallel consumers | 1 → 2 → 3–7 / 8–11 |
| Skills, SOP, auth, security, docs, gates | All tasks; 7,10,13,14 |

Self-review before commit: validate exact existing paths; scan placeholder phrases; verify DTO/function names and source-mode boundaries; ensure every code task has owner/dependency/required skills and test evidence. Execution mode remains PENDING until user choice; executor ownership is assigned above. No implementation is performed by authoring this plan.

# Forecast FG Percentage Parameter Columns Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan inline, task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Show persisted %EDAR, %ACUAN and %SAFETY after Nama FG in active percentage mode.

**Architecture:** Existing FG parameter model → tested canonical shared response → existing service select/mapper → small percentage-column factory wired into the Forecast list. No new query, endpoint or migration.

**Tech Stack:** Bun, Prisma, Hono, Zod, React, TanStack Table, Vitest.

## Execution Context

- Execution mode: `FULL EXECUTION` (user selected 1)
- Executor: `Codex inline in the current workspace`
- Branch/workspace: `feature/forecast-percentages`, current workspace.
- Approved design: `docs/superpowers/specs/2026-10-05-forecast-fg-parameter-columns-design.md`; user agreed and requested execution.
- Preserve pending seeder and Growth UI changes; no checkout/reset/push/PR.
- Shared-contract prerequisite follows documented no-migration decision.
- Owner: inline executor; no parallel agent dispatch planned.

## Global Constraints

Read the design before code. Shared schemas remain canonical (R005/F005),
strict numbers without coercion (R009/F007), Prisma/shared DTO types without
casts (R001/F001). No mutation, auth, RBAC, raw SQL or domain calculation change.
Apply testing policy: RED/GREEN for contract and mapper/service; keep existing
  UI tests and gates. Semantic UI tokens and tabular numbers only. Keep columns
file within 400 lines using the neighboring factory. Preserve user preference
to skip browser checks and clearly distinguish rendered-test evidence from
browser evidence. Restore/reconcile test seed after modifying integration tests.

## Baseline Evidence

- Shared Forecast contract: 47 pass, 0 fail.
- Web columns/list component suites: 36 pass, 0 fail.
- API and web TypeScript checks: exit 0.
- Database inspected: all three parameter fields already exist; no migration.

### TASK 1: Canonical response contract and database prerequisite

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-testing`, `backend-type-safety`

Files: `packages/shared/src/forecast/forecast.schema.ts` and `.test.ts`.
Verification (packages/shared): `bun test src/forecast/forecast.schema.test.ts`; `bun run check`.

- [x] Record no-model/no-migration prerequisite from FinishGoodForecastParam.
- [x] Add tests demonstrating new fields are preserved and required; Acuan can
  be null, zero and decimal values are valid; strings, NaN/Infinity, negative
  values and 1000 are invalid. Observe RED before implementation.
- [x] Extend the existing response with the following fields (no new DTO):

```ts
distribution_percentage: z.number().finite().min(0).max(999.99),
reference_distribution_percentage: z.number().finite().min(0).max(999.99).nullable(),
```

- [x] Update existing strict response test fixtures with `distribution_percentage: 0`
  and `reference_distribution_percentage: null`. Verify GREEN/check and record
  the tested contract handoff before consumer implementation.

### TASK 2: Read projection and list/detail response evidence

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

Files: `apps/api/src/modules/application/forecast/internal/forecast.types.shared.ts`,
`forecast.mapper.utils.ts`, new `apps/api/src/test/forecast/forecast.mapper.test.ts`,
existing `apps/api/src/test/forecast/forecast.service.test.ts`.

Verification (apps/api):
`ARCH_ONLY=1 bun test --serial src/test/forecast/forecast.mapper.test.ts`;
`bun test --serial src/test/forecast/forecast.service.test.ts --test-name-pattern 'persisted FG.*percentage'`;
`bun run typecheck`.

- [x] Add typed mapper cases for 60.25 EDAR, 50.5 Acuan and 25 Safety, explicit
  zeros, null Acuan and absent parameter rows. Observe missing fields RED.
- [x] Add `reference_distribution_percentage: true` beside the existing
  distribution selection in `FG_SELECT`.
- [x] Map without multiplying already stored percentage points:

```ts
distribution_percentage: Number(fg.forecast_param?.distribution_percentage ?? 0),
reference_distribution_percentage:
    fg.forecast_param?.reference_distribution_percentage == null
        ? null
        : Number(fg.forecast_param.reference_distribution_percentage),
```

- [x] Extend the existing persisted FG safety percentage service test to write
  EDAR/Acuan too, assert list/detail values and parse both responses through
  `ResponseForecastSchema`. Add a null-Acuan counterpart; verify GREEN.
- [x] Repair typed forecast-response fixtures in affected tests only; keep
  existing calculation assertions intact. No route or controller change.

### TASK 3: Percentage columns and presentation wiring

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-schema-dto`, `frontend-testing`

Files: new `apps/web/src/features/forecast/components/forecast-percentage-columns.tsx`,
existing `components/columns.tsx`, `components/index.tsx` and affected Forecast
test fixtures, especially `src/test/forecast/components/{columns,index}.test.tsx`.

Verification (apps/web): `bun run test src/test/forecast/`;
`bun run test src/test/arch/palette.arch.test.ts`; `bun run check`.

- [x] Create `getPercentageColumns(): ColumnDef<ResponseForecastDTO>[]` with
  ids `distribution_percentage`, `reference_distribution_percentage`,
  `safety_percentage` and headers `%EDAR`, `%ACUAN`, `%SAFETY`. Numeric cells use:

```tsx
<span className="font-mono text-sm font-bold tabular-nums text-foreground">
    {value === null ? "—" : `${new Intl.NumberFormat("id-ID", {
        maximumFractionDigits: 2,
    }).format(value)}%`}
</span>
```

- [x] Accept `showPercentages = false` in `getForecastColumns`. Build a typed
  columns array, spread the new factory immediately after `fg_name`, then return:

```ts
return showPercentages
    ? columns.filter((column) => column.id !== "add_ss_ratio")
    : columns;
```

- [x] In ForecastList pass `showPercentages: showGrowth`, reusing the existing
  active/PERCENTAGE setting predicate. No query/hook/service change.
- [x] Update strict DTO fixtures and existing component checks for column order,
  decimal/zero/null values, MODE/inactive absence, and Safety from the FG value
  even if system/manual ratios differ. Keep existing MODEL editing tests intact.
- [x] Verify rendered checks, palette, conventions, architecture and TypeScript;
  record browser skipped per prior user preference.
- [x] Apply user-approved compact Forecast presentation in
  `forecast-month-cell.tsx`: month and Growth `leading-3`, outer `gap-0.5`,
  forecast value box `h-7`. Inspect DataTable for its supported cell styling
  option and use table-scoped vertical padding `py-1.5` only on Forecast FG.
  Keep Growth below month, tooltip/popover behavior and focus targets intact.

### TASK 4: Reviews, quality gates and restore local verification data

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`

Evidence file: `docs/superpowers/reviews/2026-10-05-forecast-fg-parameter-columns-security-evidence.md`.
Verification: shared/API/web gates; API/web builds; `git diff --check`;
working-tree security evidence scanner; final test-fixture reconciliation.

- [x] Review persisted decimal conversion, null handling, mode visibility,
  absence of extra queries and protection of unrelated changes. Record actual
  findings and re-review after any repair. Follow explicit user mode/checkpoints.
- [x] Run `bun run gate` in packages/shared and apps/api; `bun run gate` and
  relevant Forecast UI suites in apps/web. Run `bun run build` in API/web.
- [x] After all DB-modifying tests, restore test using the existing guarded
  `/private/tmp/erp-local-db-sync.ts test db seed` helper and reconcile via
  `/private/tmp/erp-verify-two-family-seed.ts test`; if preload left unrelated
  test fixture masters/groups, use the previously authorized exact local reset
  before reseeding. Do not reset dev for this UI feature.
- [x] Verify both local targets read-only and API health; preserve production
  source read-only boundary. Report exact tests/checks and browser limitation.
- [x] Update task checkboxes and completion evidence; leave unrelated changes
  untouched. Report commit status explicitly; do not push or create a PR.

## Self-Review

All accepted UI conditions map to Task 3; correct persisted values, explicit
zero/null and strict responses map to Tasks 1–2. No model/migration/endpoints are
needed. Task 4 records quality and preserves user's local seed verification
state. User selected FULL EXECUTION (1). Implementation and scoped verification are complete.

## Execution Evidence

User steering: focus FE; backend production support limited to one select field
and two response mappings. Schema/service/query/routes already existed. No
new endpoint, migration, auth change or dev reset. Inline executor used the
existing workspace and a read-only independent reviewer. Tested shared contract
was handed off in the working tree; no commit or parallel consumer dispatch.

Shared gate: 426 tests pass. Forecast frontend: 538 tests pass. Full frontend
logic: 806 tests pass. Full frontend UI: 774 tests pass. Web check: conventions,
9 architecture/palette tests and TypeScript pass. API conventions and 21
architecture tests pass; an intermediate test TypeScript error was fixed and
the fresh TypeScript check passed. Both production builds exit 0. Mapper tests:
4 pass. Real service percentage/null tests: 2 pass, 118 filtered out. Local
read-only dev service reconciliation checks all 24 FG values against stored
parameters; serialized list/detail parse. Browser skipped per prior preference.

After integration tests, test db seed completed and full fixture reconciliation
passed: 24 FG, 57 RM, 24 recipes/136 items, 14 suppliers, 493 FG stocks, 790 RM
stocks, 1034 issuances, 24 Growth months, 2 groups/18 members, all74 migrations.
No test ran after final reseed. See the security evidence report for full counts
and UI verification limitations. Seed/Growth pending changes remain preserved.

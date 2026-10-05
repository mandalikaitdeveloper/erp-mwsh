# Forecast Need Produce and Remaining-Stock Allocation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` (inline) or
> `subagent-driven-development` to implement this plan task-by-task. Steps use
> checkbox syntax. The plan is intentionally compact: it fixes the contract,
> file ownership, key code and verification; executors write the remaining
> code from the named neighbors.

**Goal:** Apply the legacy Need Produce + remaining-stock allocation as one
general formula for FG MODEL, PERCENTAGE and Others, and show surplus/durability.

**Architecture:** DB keeps gross `final_forecast` → pure allocation helper →
read projection (list/detail/CSV) with a latest-snapshot stock loader → shared
response fields → FE Need Prod. cell/print. Run and mutations persist gross plus
M1 `need_produce` from the same helper.

**Tech Stack:** Bun, Prisma 7, Hono, Zod (`@erp/shared`), React 19, TanStack Table, Vitest.

**Spec:** `docs/superpowers/specs/2026-10-05-forecast-need-produce-stock-allocation-design.md`

## Execution Context

- Execution mode: `FULL EXECUTION` (user selected 1)
- Executor: `Inline executor (opencode, current session)`
- Branch/workspace: `feature/forecast-percentages`, current workspace.
- Start FE tasks only after the concurrent Codex FE work on
  `features/forecast/components/*` and its tests is finished or committed.
- Preserve unrelated pending seed, Growth UI and parameter-column changes; no
  checkout/reset/push/PR.

## Global Constraints

- Shared schema canonical (R005/F005); strict finite numbers, no `z.coerce`
  (R009/F007); Prisma/shared types, no casts (R001/F001).
- Only `internal/*.shared.ts` touches the db handle passed in (D1); helper is pure.
- Raw SQL via `Prisma.sql` / `Prisma.join` with typed rows.
- No migration, index, route, permission or logActivity change.
- RED → GREEN for shared contract, helper, loader and service; presentation
  checked visually (browser skipped per user preference unless requested).
- After DB-modifying tests restore the test seed:
  `bun /private/tmp/erp-local-db-sync.ts test db seed` then
  `bun /private/tmp/erp-verify-two-family-seed.ts test`. Never reset dev.

## Dependency order

Task 1 (contract) → fork: BE Tasks 2–6 ‖ FE Task 7 → Task 8 (reviews/gates).

## File map

| File | Responsibility |
| --- | --- |
| `packages/shared/src/forecast/forecast.schema.ts` (+ test) | New response fields |
| `apps/api/.../forecast/internal/forecast.stock-allocation.utils.ts` (new) | Pure `allocateStock` |
| `apps/api/.../forecast/internal/forecast.stock.shared.ts` (new) | `loadOpeningFgStock` latest ≤ M1 |
| `apps/api/.../forecast/internal/forecast.mapper.utils.ts` | Projection in `buildForecastResponse` |
| `apps/api/.../forecast/internal/forecast.read.shared.ts` | Use loader; pass stock |
| `apps/api/.../forecast/forecast.percentage.engine.ts` | Persist gross, need via helper |
| `apps/api/.../forecast/internal/forecast.run.shared.ts` | Loader + MODEL/PCT need |
| `apps/api/.../forecast/internal/forecast.mutation.shared.ts` | Loader + need recompute, Others w/o reserve |
| `apps/api/.../forecast/forecast.service.ts` | CSV columns |
| `apps/web/src/features/forecast/components/forecast-need-produce-cell.tsx` (new) | Need Prod. cell |
| `apps/web/src/features/forecast/components/columns.tsx`, `others/components/columns.tsx`, `forecast-print.ts`, `forecast-month-cell.tsx` | Wiring |
| `apps/web/src/features/forecast/components/need-produce.ts` | Delete (replaced by API value) |

---

### Task 1: Shared response contract

**Files:** Modify `packages/shared/src/forecast/forecast.schema.ts`, `forecast.schema.test.ts`
**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`
**Verification (packages/shared):** `bun test src/forecast/forecast.schema.test.ts` → all pass; `bun run check` → 0 error

- [ ] RED: tests that `gross_forecast` (monthly), `stock_surplus`, `stock_covered_until`
  are required; gross nullable; covered nullable; reject `"1"`, `NaN`, `Infinity`,
  negatives, month 0/13.
- [ ] GREEN: add to schemas:

```ts
// forecastMonthlyDataSchema
gross_forecast: z.number().finite().nonnegative().nullable(),
// ResponseForecastSchema
stock_surplus: z.number().finite().nonnegative(),
stock_covered_until: z.object({ month: z.number().int().min(1).max(12), year: z.number().int() }).nullable(),
```

- [ ] Update every existing strict response fixture (`gross_forecast: null`,
  `stock_surplus: 0`, `stock_covered_until: null`). Run gate; record the contract
  handoff (FE Task 7 may start).

### Task 2: Pure allocation helper

**Files:** Create `apps/api/src/modules/application/forecast/internal/forecast.stock-allocation.utils.ts`; Test `apps/api/src/test/forecast/forecast.stock-allocation.test.ts`
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`
**Verification (apps/api):** `ARCH_ONLY=1 bun test --serial src/test/forecast/forecast.stock-allocation.test.ts` → all pass

- [ ] RED: table test with every spec acceptance example (1500/[500,300,200,500] →
  need 0, surplus 1000, covered M3, final [0,0,0,500]; 300 → [200,300,200,500];
  10336 → [4709.12, 7447.33]; 2000 → [0,1400,1200]; 0 stock; 8649 → surplus 1446,
  covered null) plus negative stock, zero gross, horizon 1, full coverage.
- [ ] GREEN:

```ts
export type StockPeriod = { month: number; year: number };
export type StockAllocation = {
    final: number[]; needProduce: number; surplus: number; coveredUntil: StockPeriod | null;
};

export const allocateStock = (grossInput: number[], openingStock: number, periods: StockPeriod[]): StockAllocation => {
    const gross = grossInput.map((value) => Math.max(0, value));
    const stock = Math.max(0, openingStock);
    const first = gross[0] ?? 0;
    const needProduce = Math.max(0, first - stock);
    let remaining = Math.max(0, stock - first);
    const final = gross.map((value, index) => {
        if (index === 0 && needProduce > 0) return needProduce;
        const allocated = Math.min(remaining, value);
        remaining -= allocated;
        return value - allocated;
    });
    const surplus = needProduce > 0 ? 0 : stock - first;
    let left = surplus;
    let coveredUntil: StockPeriod | null = null;
    for (let index = 0; index < gross.length; index++) {
        if (left < gross[index]!) break;
        left -= gross[index]!;
        coveredUntil = periods[index] ?? null;
    }
    return { final, needProduce, surplus, coveredUntil };
};
```

### Task 3: Opening stock loader (latest snapshot ≤ M1)

**Files:** Create `.../forecast/internal/forecast.stock.shared.ts`; Modify `internal/forecast.db.shared.ts` (add `$queryRaw` where needed); Test `apps/api/src/test/forecast/forecast.stock.shared.test.ts`
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`
**Verification:** `bun test --serial src/test/forecast/forecast.stock.shared.test.ts` → pass

- [ ] RED integration: two locations with snapshots in M-2 and M-1 only → sum of
  each location's latest; later-than-M1 rows ignored; no rows → absent (0).
- [ ] GREEN:

```ts
export const loadOpeningFgStock = async (
    db: Pick<PrismaClient, "$queryRaw">, fgIds: string[], month: number, year: number,
): Promise<Map<string, number>> => {
    if (fgIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ fg_id: string; qty: number }>>`
        SELECT latest.fg_id, SUM(latest.qty)::float8 AS qty
        FROM (
            SELECT DISTINCT ON (s.fg_id, s.location_id) s.fg_id, s.qty
            FROM "fg_stocks" AS s
            WHERE s.fg_id IN (${Prisma.join(fgIds)})
              AND s.period_month <= ${monthDate(year, month)}
            ORDER BY s.fg_id, s.location_id, s.period_month DESC
        ) AS latest
        GROUP BY latest.fg_id`;
    return new Map(rows.map((row) => [row.fg_id, Math.max(0, Number(row.qty))]));
};
```

### Task 4: Read projection (list, detail, Others)

**Files:** Modify `internal/forecast.mapper.utils.ts`, `internal/forecast.read.shared.ts`; Tests `src/test/forecast/forecast.mapper.test.ts`, `forecast.service.test.ts`
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`
**Verification:** mapper `ARCH_ONLY=1 bun test --serial src/test/forecast/forecast.mapper.test.ts`; service `bun test --serial src/test/forecast/forecast.service.test.ts --test-name-pattern 'allocation|surplus|stock snapshot'`; `bun run typecheck`

- [ ] RED mapper: rows with final_forecast gross [500,300,200,500] + stock 1500 →
  monthly `gross_forecast` [500,300,200,500], `final_forecast` [0,0,0,500],
  `need_produce` 0, `stock_surplus` 1000, `stock_covered_until` M3; need>0 case;
  total_forecast/total_demand from allocated values; parse with `ResponseForecastSchema`.
- [ ] GREEN: in `buildForecastResponse` build `gross[]` from the existing per-month
  `finalFc` (persisted final or preview), call `allocateStock(gross, currentStock,
  monthsWindow)`, emit `gross_forecast = gross[i]`, `final_forecast = final[i]`,
  `need_produce = needProduce`, `stock_surplus`, `stock_covered_until`; totals use `final`.
- [ ] Replace the two `fGStock.groupBy` exact-M1 reads in `forecast.read.shared.ts`
  with `loadOpeningFgStock` (list once per page, detail once).
- [ ] RED/GREEN service: list + detail for MODEL, PERCENTAGE-like rows and an Others
  FG return the allocated series and parse; stock taken from an M-1 snapshot.

### Task 5: Run and mutations persist gross + M1 Need Produce

**Files:** Modify `forecast.percentage.engine.ts`, `internal/forecast.run.shared.ts`, `internal/forecast.mutation.shared.ts`; Tests `forecast.percentage.engine.test.ts`, `forecast.run.shared.test.ts`, `forecast.service.test.ts`, `forecast.percentage.service.test.ts`
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`
**Verification:** `ARCH_ONLY=1 bun test --serial src/test/forecast/forecast.percentage.engine.test.ts`; `bun test --serial src/test/forecast/` → 0 fail; `bun run typecheck`

- [ ] RED engine: PERCENTAGE rows now have `final_forecast === base_forecast` (gross),
  M1 `need_produce = max(0, gross M1 − opening)`, others 0; safety rows averaged over
  `allocateStock(...).final`. Update old `allocateOpeningStock` assertions to the legacy results.
- [ ] GREEN engine: remove `allocateOpeningStock`; per member
  `const allocation = allocateStock(series, member.opening_stock, periods.slice(0, horizon))`;
  `final_forecast: gross`; `need_produce: i === 0 ? allocation.needProduce : 0`;
  safety tail from `allocation.final`.
- [ ] GREEN run: replace exact-M1 stock reads (`run.shared.ts` ~717, ~980) with
  `loadOpeningFgStock`. MODEL path: keep `resolveFinalForecast`; compute M1
  `need_produce` from `allocateStock(fgGrossSeries, current_stock, periods)` grouped per FG
  (PERCENTAGE branch: add `percentage_need_produce?: number` to `BatchRow` beside
  `percentage_final_forecast`, map it from the engine row's `need_produce` where
  `percentage_final_forecast: row.final_forecast` is set (~line 822), then use
  `needProduce = r.percentage_need_produce ?? 0`).
- [ ] GREEN mutations: replace the 4 `fGStock.aggregate` reads with the loader (anchor
  = first writable period). After writing the edited row, recompute M1 `need_produce`
  via `allocateStock` over the FG's non-finalized series and update Forecast +
  FGSafetyStock mirror inside the same transaction. Others: drop `safetyReserve`
  from Need Produce (reserve still stored in FGSafetyStock).
- [ ] Update affected expectations (Others need without reserve; stock from earlier
  snapshot). Keep calculation assertions unrelated to need intact.

### Task 6: CSV export

**Files:** Modify `forecast.service.ts` (`exportCsv`); Test `forecast.service.test.ts` / `forecast.routes.test.ts` CSV cases
**REQUIRED SKILL:** `backend-export-csv`, `backend-service`, `backend-testing`
**Verification:** `bun test --serial src/test/forecast/forecast.routes.test.ts --test-name-pattern 'csv|export'` → pass

- [ ] RED: header ends with `GROSS_FORECAST`, `KETERANGAN_PRODUKSI`; stock 1500
  case yields `FINAL_FORECAST` 0,0,0,500, `NEED_PRODUCE` 0 and
  `STOK CUKUP - SISA 1.000 (s/d Mar'26)`; need>0 yields `PERLU PRODUKSI`.
- [ ] GREEN: use `row.need_produce`, `month.gross_forecast`, label from
  `stock_surplus` / `stock_covered_until` (Indonesian short months).

### Task 7: Frontend Need Prod. display

**Files:** Create `apps/web/src/features/forecast/components/forecast-need-produce-cell.tsx`; Modify `components/columns.tsx`, `others/components/columns.tsx`, `components/forecast-print.ts`, `components/forecast-month-cell.tsx`; Delete `components/need-produce.ts`; Tests `src/test/forecast/components/{columns,index,forecast-print}.test.*`, `src/test/forecast/others/components/*`
**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-schema-dto`, `frontend-testing`
**Verification (apps/web):** `bun run test src/test/forecast/` → 0 fail; `bun run test src/test/arch/palette.arch.test.ts`; `bun run check`

- [ ] Fixtures: add the three shared fields to every forecast DTO fixture.
- [ ] RED (logic, print): `forecast-print` renders `Produksi n` when need>0 and
  `Sisa n s/d <Bln> <YYYY>` otherwise; KPI sums `need_produce`.
- [ ] Cell: `need_produce > 0` → `border-warning/25 bg-warning/10 text-warning` number;
  else `border-success/25 bg-success/10 text-success` `✓ <stock_surplus>` plus
  `s/d <Bln> <YYYY>` when `stock_covered_until`. `font-mono tabular-nums`, semantic tokens only.
- [ ] Header `Produce <M1>` with FormulaHint: formula
  `Produce = Maks(0, Forecast M1 sebelum stok − Stock SO)`, description = legacy text.
- [ ] Wire the cell in FG and Others columns; remove `forecastNeedProduce` and
  Others inline `final − stock`. Month tooltip shows `gross_forecast` as
  "Forecast sebelum stok". Keep `columns.tsx` ≤ 400 lines.
- [ ] Update existing column/list/Others tests to the new rendering; record visual
  check (browser skipped per preference).

### Task 8: Reviews, gates, seed restore

**Files:** Evidence `docs/superpowers/reviews/2026-10-05-forecast-need-produce-stock-allocation-security-evidence.md`
**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`
**Verification:** `bun run gate` in packages/shared, apps/api, apps/web; `bun run build` in apps/api and apps/web; `git diff --check`; seed verify → `verified: true`

- [ ] Security review (fixed gate, pause): raw SQL parameterized, no new route/permission,
  no data exposure. Code review (fixed gate, pause): R001/R005/R009/D1, F003/F005.
- [ ] Full gates and builds; restore and verify test seed; verify dev read-only
  counts and API `/health`.
- [ ] Record evidence, rollout note (re-run Forecast for open periods), update
  checkboxes. Report commit status; no push/PR.

## Self-Review

- Spec coverage: formula + examples → T2; stock source → T3; projection, totals,
  Others → T4; gross persistence, need, safety source, mutations, Others reserve → T5;
  CSV → T6; contract → T1; UI, print, tooltip → T7; rollout, gates → T8.
- Types: `allocateStock`, `StockAllocation`, `loadOpeningFgStock` names consistent across tasks.
- Every task names skills, files and a verification command. Execution mode is
  `FULL EXECUTION`, as recorded in Execution Context.

## Authorized review remediation — 2026-10-05

User approved all review fixes and flexible Forecast General print. Inherit
FULL EXECUTION, current branch/workspace; executor is Codex inline. Preserve
other pending changes. No commit/push requested.

### Remediation 1: Percentage historical compatibility

**REQUIRED SKILL:** `systematic-debugging`, `backend-service`, `backend-type-safety`, `backend-testing`
**Verification:** mapper regression RED/GREEN, focused service/route tests.

Use Percentage `base_forecast` as gross for both old net and new gross rows;
it is the engine's canonical gross source and Percentage manual edits are
blocked. MODEL continues to use persisted final including adjustments.
Test DRAFT/FINALIZED historical rows, new rows, and mixed windows. No DB rewrite.

### Remediation 2: Others cells and gross tooltip

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`
**Verification:** permission-branch regression and Forecast component tests.

Others cells show allocated final; edit dialog retains base input. General
tooltip shows gross explicitly, including MODEL ratios, and describes legacy
surplus allocation. Production-needed badge uses warning as approved.

### Remediation 3: General print and CSV consistency

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `backend-export-csv`, `backend-service`, `backend-testing`
**Verification:** print regression RED/GREEN; CSV parsed service/route tests.

General print follows active/inactive setting and labels actual row models.
User follow-ups replace the initial split-table layout with a single compact
Legacy-style table and explicitly request Legacy background/text colors,
overriding the default grayscale rule. Print follows visible table columns in
rendered order (including pins), with configurable safety-window highlighting.
Projected need/surplus, A4 landscape, repeating headers and signatures remain.
Missing values remain dashes. The default CSV includes model,
gross and allocated final; report-only export has no matching import contract.
Cap exported monthly rows before rendering, preserve UTF-8 BOM/CRLF/escaping.
Selected-column CSV uses the same shared report projection as print, one row
per FG, preserving group order and expanding history/forecast month columns.
`export_columns` is optional, bounded, allowlisted and unique; omitted retains
the existing detailed export for current consumers. No database changes.

### Follow-up: visible column reporting (FULL, same branch and executor)

**REQUIRED SKILLS:** `frontend-ui-design`, `frontend-type-safety`,
`frontend-service`, `frontend-testing`, `backend-schema-dto`,
`backend-service`, `backend-type-safety`, `backend-export-csv`,
`backend-testing`, backend/frontend security and code review,
`verification-before-completion`.
**Verification:** failing print/CSV selection regressions, shared validation,
real-DB service/routes, table pin/order/hide interactions, package gates,
frontend logic/UI suites and builds. Browser skipped per explicit user no.
**Files:** shared `forecast-report.ts` and forecast schema/tests; API forecast
service/tests and routes tests; web DataTable notification, Forecast list,
service, print and their tests. User authorized commit all and PR to main.

### Remediation 4: Verification and evidence

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`
**Verification:** package gates, FE UI, focused BE real-service tests, builds,
diff check, test-seed restoration/verification. Browser skipped unless requested.

Verification follow-up (same skills): full Forecast suite exposed stale seed
expectations (37/41 vs current 4/4 and removed Atomizer code) and RM fixture
pagination assumptions after the seed tests populate the database. Refresh
the seed assertions and scope RM fixture list reads by their barcode prefix;
retain all business assertions. Verify the same full suite without exclusions.

### Remediation completion evidence

- [x] Historical Percentage, MODEL overrides and mixed-window regressions.
- [x] Others permission-branch display and gross tooltip.
- [x] General adaptive print, model/status, long horizon, inactive mode.
- [x] CSV model/escaping/legacy allocation and monthly-row limit regressions.
- [x] Full Forecast BE suite: 674 pass, 0 fail.
- [x] Shared/API/web gates; FE logic 827 pass, UI 787 pass; both builds.
- [x] Security/quality re-review and diff whitespace check.
- [x] Test seed restore/verification (2 groups, 24 FG, 57 RM); dev untouched.
- [x] Browser skipped per explicit user no. No commit/push requested.

Evidence: `docs/superpowers/reviews/2026-10-05-forecast-stock-allocation-code-review.md`,
Authorized remediation closure.

### Follow-up: remove FG print summary cards (2026-10-05)

- [x] Remove FG count and Total Selisih M1 cards from default and selected-column
  Forecast FG print/PDF output, including the empty KPI wrapper.
- [x] Update existing print assertions and relevant changelog/UI verification docs.

### Follow-up: personalize FG print preparer (2026-10-05)

- [x] Trace BOM's existing authenticated-user identity wiring and Forecast's
  hardcoded preparer, then reproduce the mismatch with failing tests.
- [x] Pass the same name, position/role and division mapping from Forecast FG
  to default and selected-column print output, escaping identity text.
- [x] Update changelog and UI verification checklist.
- [x] Fresh web verification: focused Forecast/BOM 48 pass; logic 835 pass;
  UI 788 pass; conventions 0 errors/0 warnings; architecture 9 pass;
  typecheck and production build exit 0. Browser skipped, not requested.

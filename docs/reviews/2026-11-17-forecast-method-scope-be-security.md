# Forecast Method Scope Backend Security Review

Scope: apps/api (modules/application/forecast: forecast.service.ts, rm/rm-forecast.service.ts, internal/forecast.mapper.utils.ts, internal/forecast.read.shared.ts, recipe/recipe-bom.shared.ts). Commits 4a47eb707, 6a8249cdb, 06c4edfbc, c28df0400. Routes reviewed: 0 added, 0 changed. Every existing route keeps its `requirePerm` and its 401 and 403 tests.
Skill: backend-security-review
Findings: No high or medium finding. Two low findings are open:
- L1 (S03, H04): `safety_stock_summary` of an FG Others row still returns the stored `safety_stock_quantity` and ratio. `safety_percentage` still returns the stored % Safety. The API spec zeroes only `safety_stock`, `safety_stock_outlet`, `safety_stock_warehouse`, and `safety_addition`, so this matches the spec. A client that reads the raw response can still see the stored value. Proposed fix: in `buildForecastResponse`, return `safety_stock_summary: null` when `isOthers` is true. That is an API spec change. ARC decides.
- L2 (T11): Abuse case AB2 (a direct call to `PATCH /forecast/others/safety-percentage` while the action is hidden) has a read-side test only (`forecast.safety-addition.test.ts`, AC8: stored % Safety 20, every read is 0). It has no route test that calls the PATCH and then reads. Proposed fix: add one route test in `src/test/forecast/forecast.routes.test.ts` that patches the value and reads the Others list.
Remediation: None applied in this launch (checkpoint). Proposed fixes are in L1 and L2.
Re-review: Checked by hand on the committed diff; `bun run check:security` is not run here because O7 runs it. Details:
- Authorization (S01): no route added; the label and column changes sit behind the existing `forecast:read` and `forecast:rm:read` keys. A user cannot name a column to read more than before: the Others safety columns return 0, and Toko and Gudang return 0 unless the M1 row is PERCENTAGE.
- SQL (D04, D09): the sort query adds `"fg"."is_others"` and `"f"."model_used"::text` as constants in a tagged template. No interpolation, no `$queryRawUnsafe`. No new `await` in a loop; the 1,000-row batch loop is unchanged and bounded by `NEED_PRODUCE_SORT_MAX_ROWS`.
- Integrity (S10, D13): the change is read-time only. No write path, no stored row changes. `forecast.safety-addition.test.ts` asserts the stored rows stay the same, and the stored Others % Safety stays 20 after the read (D1).
- Input (H02, S18): no request schema change. The report column ids still pass `isForecastReportColumnId`. Cell values are numbers or the existing escaped CSV text. An old request for `safety_percentage` on Others now gets the number 0.
- Data exposure (H04): the response shape is unchanged (H06). `safety_stock_warehouse_percentage` is 0 when no addition applies.
- Resource limits (S22): the export cap and the sort cap are unchanged. No new query per row.
- Org scope (S09): none added.
- Tests: 74 pass in the three T9 files; 40 pass in T7; 33 pass in T8; 1,571 tests across `src/test/forecast` and `src/test/reports` pass after one test update (anchor group AC4e, commit c28df0400). `bun run --cwd apps/api gate` exit 0. `bun run check:parity` exit 0.
Status: PASS

# Review — forecast sales analytics — CODE fe r2

Reviewed commit: 2a9c36640 (delta `ed7925eff..2a9c36640`)
Reviewer: AGY CLI 1.5.7, model gemini-4-hydrogen-high, effort high, `--mode plan --sandbox`
Verdict: APPROVED (0 findings)
Verification by the orchestrator before the round: `test:logic src/test/forecast/sales-analytics` 82 pass; `test:ui src/test/forecast/sales-analytics` 22 pass on 2a9c36640.
Note: commit 747eb3c28 alone has a broken test import (the print renderer moved); the tree is green from 5786c2499.

## Reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] Every accepted finding from round 1 across slices a–d (a F1–F2, b F1–F7, c F1–F3, and d F1–F4) is fixed in commit `2a9c36640`, and the delta `ed7925eff..2a9c36640` introduces no new defect.

Findings:
None.

Coverage:
- Round 1 findings verified fixed:
  - **a F1** (`FD04`): `apps/web/src/features/forecast/sales-analytics/sales-analytics.queries.ts:9,18,25` adds `STALE_TIME = 30_000` to `list` and `summary`, while `apps/web/src/app/(application)/forecast/sales-analytics.tsx:18-19` retains `staleTime: "static"` for loader prefetch; tested in `apps/web/src/test/forecast/sales-analytics/sales-analytics.queries.test.ts:73-76`.
  - **a F2** (`-`): `apps/web/src/features/forecast/sales-analytics/use.sales-analytics-table-state.ts:73-85` calls `setSearchInput("")` before `patch(...)` inside `resetFilters`, preventing pending debounced commits (`apps/web/src/shared/hooks.ts:20-51`); tested in `apps/web/src/test/forecast/sales-analytics/use.sales-analytics-table-state.test.tsx:182-194`.
  - **b F1** (`DS-G02`): `apps/web/src/features/forecast/sales-analytics/components/columns.tsx:64` sets `enableHiding: false` on the `product` column; tested in `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-columns.test.tsx:102-110`.
  - **b F2** (`FA04`): `apps/web/src/features/forecast/sales-analytics/sales-analytics-print.ts:1-29` moved out of `components/` to the feature root and imports only `@erp/shared`, `@/lib/utils/print-report`, and `./sales-analytics-format`; `apps/web/src/features/forecast/sales-analytics/use.sales-analytics-report.ts:13` imports `./sales-analytics-print` with no cycle; `apps/web/src/test/forecast/sales-analytics/sales-analytics-print.test.ts:3` updated its import.
  - **b F3** (`DS-B02`): `apps/web/src/features/forecast/sales-analytics/components/toolbar.tsx:10` and `apps/web/src/features/forecast/sales-analytics/components/index.tsx:64` pass `selectedReports={<SelectedReportAction ... />}` into `ListReportToolbar` (`apps/web/src/components/ui/table/list-report-toolbar.tsx:83-88`), populating the `"Baris Terpilih"` popover group; tested in `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-page.test.tsx:133-144`.
  - **b F4** (`DS-G03`): `apps/web/src/features/forecast/sales-analytics/components/columns.tsx:35,93` adds `w-full` to period and `total_quantity` header wrappers.
  - **b F5** (`-`): `apps/web/src/features/forecast/sales-analytics/components/columns.tsx:34,65,91` sets `enableSorting: false` on `periodColumns`, `product`, and `total_quantity`.
  - **b F6** (`FU04`): `apps/web/src/features/forecast/sales-analytics/components/index.tsx:110-111` and `apps/web/src/features/forecast/sales-analytics/components/filter-row.tsx:79-89` render a `role="alert"` channel error state with `"Channel gagal dimuat."` and a `"Coba lagi"` retry button; tested in `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-page.test.tsx:157-164`.
  - **b F7** (`FT06`): `apps/web/src/features/forecast/sales-analytics/components/empty-states.tsx:5-8` and `apps/web/src/features/forecast/sales-analytics/components/mom-indicator.tsx:8-11` define `interface Props`.
  - **c F1** (`FQ01`, `FQ07`): `apps/web/src/test/forecast/sales-analytics/sales-analytics.service.test.ts:79,117-128` includes `channel_codes: "SHOPEE,TOKPED"` in `REPORT_QUERY` and asserts it stays a comma string in both CSV and print request payloads.
  - **c F2** (`FQ01`): `apps/web/src/test/forecast/sales-analytics/use.sales-analytics-report.test.tsx:174-187` passes `preparedBy` to `printPdf(...)`, asserts the full `salesAnalyticsService.report` payload (`scope`, `query`, `selected_ids`), and asserts all three arguments to `printTableReportInHost`.
  - **c F3** (`FQ01`): `apps/web/src/test/forecast/sales-analytics/use.sales-analytics-table-state.test.tsx:67-70` asserts `hasActiveFilter` is `true` when period params are set.
  - **d F1** (`frontend-security-review` / `owasp.md`): `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md:34-51` contains the full 17-row `### Coverage (owasp.md)` block matching `.agents/skills/backend-dev-flow/references/rules/owasp.md:57-76` with `found`, `not found`, and `n/a` labels.
  - **d F2** (`frontend-security-review`): `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md:5,9,14,32` consistently labels Findings 1–3 as `LOW` and Finding 4 as `INFO` (`Accepted, INFO`), with `### 🟡 Should fix` set to `None`.
  - **d F3** (`FQ01`, `AC6`): `apps/web/src/test/forecast/sales-analytics/sales-analytics-format.test.ts:89-96` asserts the 24-month inclusive span (`2024-07` to `2026-06`) is kept and the 25-month span (`2024-06` to `2026-06`) is reset.
  - **d F4** (`FS01`, `FQ02`): `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-page.test.tsx:146-155` selects a row when `permissions: []` and asserts `"CSV Terpilih"`, `"Export hasil filter"`, and `"Print hasil filter"` are absent.
- Files actually read: `/tmp/forecast-sales-analytics/code-fe-r2.delta.diff` (1–559), `docs/reviews/2026-11-18-forecast-sales-analytics-code-fe-r1.md` (1–277), `apps/web/src/components/ui/table/list-report-toolbar.tsx` (1–132), `apps/web/src/features/forecast/sales-analytics/components/{toolbar.tsx,report-actions.tsx,columns.tsx,filter-row.tsx,index.tsx,empty-states.tsx,mom-indicator.tsx}`, `apps/web/src/features/forecast/sales-analytics/{sales-analytics-print.ts,use.sales-analytics-report.ts,sales-analytics.queries.ts,use.sales-analytics-table-state.ts}`, `apps/web/src/app/(application)/forecast/sales-analytics.tsx`, `apps/web/src/shared/hooks.ts`, `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md`, `apps/web/src/test/forecast/sales-analytics/components/{sales-analytics-columns.test.tsx,sales-analytics-page.test.tsx}`, `apps/web/src/test/forecast/sales-analytics/{sales-analytics-format.test.ts,sales-analytics.queries.test.ts,sales-analytics.service.test.ts,use.sales-analytics-report.test.tsx,use.sales-analytics-table-state.test.tsx,sales-analytics-print.test.ts}`, `docs/modules/forecast/sales-analytics/ui.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`, and `docs/conventions/frontend-architecture-tests.md`.

Limitations:
- Per the tool rule, no shell commands were executed: Vitest suites (`test:logic`, `test:ui`), TypeScript typecheck, convention/archunit gates, `verify-greps.ts`, and `check:security` were not run directly in this review (their recorded results on `5786c2499` in `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md:16` were read only).
- `apps/web/src/features/forecast/sales-analytics/components/index.tsx:151-183` (below line 150) and unchanged files outside the delta were not re-read in full.
- Backend endpoints (`requirePerm`, `rateLimiter`) live on the separate `be` track worktree and remain unverified end-to-end here.
```

The CODE review loop of track fe is closed at r2. Track fe is ready for O7.

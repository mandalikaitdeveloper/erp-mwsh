# Review — forecast sales analytics — CODE fe r1

Reviewed commit: ed7925eff (`feature/forecast-sales-analytics-fe`, diff from contract SHA 203b64b76)
Reviewer: AGY CLI 1.5.7, model gemini-4-hydrogen-high, effort high, `--mode plan --sandbox`; four slices (a data/routing, b components, c helpers + logic tests, d remaining tests + evidence)
Builder: claude sonnet 5.5 worker; orchestrator claude-opus-5-5
Verdict: REVISE (a: 1 medium, 1 low; b: 3 medium, 4 low; c: APPROVED, 3 low; d: 1 medium, 3 low)

## Slice a — reviewer reply

```text
Verdict: REVISE
Summary: [Certain] The data layer, URL state, route guard, and sidebar wiring match the contract and `api.md` cleanly, including the `summary` query key without `search`/`sort_*`/`page`/`take`. One medium defect (`staleTime: 30_000` omitted in `sales-analytics.queries.ts`, leaving the 15-minute global default) and one low reset race in `use.sales-analytics-table-state.ts` require a fix.

Findings:
- id: F1
  severity: medium
  rule: FD04
  path: /Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics-fe/apps/web/src/features/forecast/sales-analytics/sales-analytics.queries.ts:11-22
  evidence: `docs/modules/forecast/sales-analytics/ui.md:86` records `staleTime: 30 s` for the Sales Analytics list. `salesAnalyticsQueries.list` and `salesAnalyticsQueries.summary` omit `staleTime`, so they inherit the 15-minute global default in `apps/web/src/lib/query.ts:15`. Because FG issuance edits in `inventory/issuance` invalidate `ISSUANCE_QUERY_ROOT` (`apps/web/src/features/inventory/issuance/fg/use.issuance.ts:42`) rather than `SALES_ANALYTICS_KEY`, navigating back to `/forecast/sales-analytics` within 15 minutes serves stale quantities and MoM.
  fix: Add `staleTime: 30_000` to `salesAnalyticsQueries.list` and `salesAnalyticsQueries.summary` (while keeping `staleTime: "static"` in the route loader's initial prefetch call).

- id: F2
  severity: low
  rule: "-"
  path: /Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics-fe/apps/web/src/features/forecast/sales-analytics/use.sales-analytics-table-state.ts:73-82
  evidence: `resetFilters` calls `patch({ search: undefined, ..., page: 1 })` without calling `setSearchInput("")`. If another filter is active and a user types in the search input and clicks Reset before the 500 ms debounce commits, `urlValue` in `useDebouncedUrlInput` (`apps/web/src/shared/hooks.ts:31`) remains `""` (`urlValue === observedUrl.current`), so `input` is not cleared and `commitSearch` writes the typed `search` parameter into the URL 500 ms later. Neighbor `apps/web/src/features/inventory/issuance/fg/use.issuance.ts:173` calls `setSearchInput("")` in `resetFilters`.
  fix: Call `setSearchInput("")` before `patch(...)` inside `resetFilters`.

Coverage:
- Slice diff `/tmp/forecast-sales-analytics/code-fe-r1-a.diff` (lines 1-400) and all 9 slice files (`sales-analytics.service.ts`, `sales-analytics.queries.ts`, `use.sales-analytics.ts`, `sales-analytics-state.ts`, `sales-analytics-search.schema.ts`, `use.sales-analytics-table-state.ts`, `use.sales-analytics-report.ts`, `sales-analytics.tsx`, `sidebar.config.ts`) checked against `docs/modules/forecast/sales-analytics/README.md`, `ui.md`, `api.md`, `docs/plans/2026-11-16-forecast-sales-analytics.md` (T12-T16), `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts`, `frontend-dev-flow/references/rules.md`, `frontend-code-review/SKILL.md`, `frontend-security-review/SKILL.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, and `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md` (accepted dispositions not re-raised).
- OWASP coverage (`owasp.md`):
  - Idempotency: n/a (read-only screen and read-only report POSTs; no mutation or `idempotency_key` in contract).
  - Race conditions: n/a (browser client; single-flight `busy` ref in `useActionTableReport` guards concurrent report requests; no DB writes).
  - N+1: not found (checked `sales-analytics.service.ts`, `sales-analytics.queries.ts`, `sales-analytics.tsx`: loader prefetches `list` and `summary` via `Promise.all`, `channels` fetches once, and `summary` key excludes `search`, `sort_*`, `page`, `take`; no per-row API loop).
  - A01 Access control / API1 / API5 / API7: not found in slice (checked `sales-analytics.tsx` `beforeLoad` `requirePermission(context.store, PERMISSIONS.forecast.read)` and `sidebar.config.ts` `perm: PERMISSIONS.forecast.read`; no user-supplied URL fetch or `next` redirect; tenant isolation n/a per S09).
  - A02 Misconfiguration / API8: n/a (no server config, CORS, or security header files touched; global web CSP gap noted in FS08).
  - A03 Supply chain: n/a (no dependency or `package.json` changes).
  - A04 Cryptography: n/a (uses existing `apiFetch` memory access token and httpOnly refresh cookie unchanged).
  - A05 Injection: not found in slice (no `dangerouslySetInnerHTML`, no SQL, no HTML rendering in slice a).
  - A06 Insecure design / API6: not found in slice (read-only endpoints; report request sends filter query and `selected_ids` slugs only; no client totals/authority sent).
  - A07 Authentication / API2: n/a (uses existing `(application)` shell guard and `apiFetch` auth bridge).
  - A08 Data integrity: n/a (no state-changing mutations or inbound callbacks).
  - A09 Logging and alerting: n/a (no `console.*` calls in slice; backend activity log is in BE track).
  - A10 Exceptional conditions: not found (service lets `ApiClientError` throw; loader catches prefetch errors per `ui.md:115` so list and summary render independent error states without stack traces; `useActionTableReport` surfaces `error.message` via `errorAtom`).
  - API3 Object properties: not found (all DTOs imported from `@erp/shared`; `buildSalesAnalyticsReportRequest` and service validate request/print-response against shared schemas; no client-owned status/owner/totals).
  - API4 Resource consumption: not found in slice (`validateSearch` enforces `take` 1-100 and ≤24-month period via shared schema; search debounces 500 ms via `useDebouncedUrlInput`; `useActionTableReport` keeps single-flight guard).
  - API9 Inventory: n/a (backend route inventory and Postman collection are in BE/ARC tracks).
  - API10 Third-party APIs: n/a (no third-party API calls in slice).

Limitations:
- Shell commands, tests, typecheck, and convention/security scripts were not run per the tool rule.
- UI components (`features/forecast/sales-analytics/components/*`, `sales-analytics-print.ts`, `<Can>` gating, DS-F02/DS-B02/DS-G01..G06/DS-W05 rendering) and Vitest test files for T12-T15 are outside slice a and were not inspected.
- Backend `requirePerm(forecast:read)`, `rateLimiter` (S15), and real integration behavior live on the separate `be` track and could not be verified in this worktree.
```

## Slice b — reviewer reply

```text
Verdict: REVISE
Summary: The slice implements the `ui.md` floorplan order, total cards, two empty states, Indonesian copy, semantic tokens, shadcn primitives, `<Can>` gating, and `escapeHtml` print rendering within the 400-line limit. Three medium findings require fixes before approval: the identifier column `product` can be hidden (`DS-G02`), `use.sales-analytics-report.ts` imports `components/sales-analytics-print.ts` in reverse layer order (`FA04`), and omitting `selectedReports` leaves an empty `"Baris Terpilih (N)"` section in the `Ekspor` popover (`DS-B02`).

Findings:
- id: F1
  severity: medium
  rule: DS-G02
  path: /Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics-fe/apps/web/src/features/forecast/sales-analytics/components/columns.tsx:59-82
  evidence: The `product` identifier column omits `enableHiding: false`. In `apps/web/src/components/ui/table/column-settings.tsx:58,92`, `column.getCanHide()` defaults to `true`, allowing users to uncheck "Produk" and hide the first data column (which also removes `fg_code`, `fg_name`, `category_name`, `fg_size`, and `unit_name` from `visibleColumnIds` sent to CSV/print reports). `DS-G02` states: "The identifier MUST be the first data column, in bold, after the selection column when the table has one. The user cannot hide it."
  fix: Add `enableHiding: false` to the `product` column definition in `columns.tsx`.
- id: F2
  severity: medium
  rule: FA04
  path: /Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics-fe/apps/web/src/features/forecast/sales-analytics/components/index.tsx:14
  evidence: `components/index.tsx:14` imports `useActionSalesAnalyticsReport` from `../use.sales-analytics-report`, while `apps/web/src/features/forecast/sales-analytics/use.sales-analytics-report.ts:13` imports `renderSalesAnalyticsReport` from `./components/sales-analytics-print`. This creates a lower-to-upper layer import (`use.<feature>.ts` -> `components/`) and a cycle between the hook and `components/`, violating `FA04`.
  fix: Pass `renderSalesAnalyticsReport` from `components/index.tsx` as an argument to `useActionSalesAnalyticsReport`, or move `sales-analytics-print.ts` to the feature root alongside `sales-analytics-format.ts`.
- id: F3
  severity: medium
  rule: DS-B02
  path: /Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics-fe/apps/web/src/features/forecast/sales-analytics/components/toolbar.tsx:19-27
  evidence: `SalesAnalyticsToolbar` (and `index.tsx:60-75`) passes `selectedCount` and `selectedActions` (`SelectedReportAction`) to `ListReportToolbar`, but omits `selectedReports`. In `apps/web/src/components/ui/table/list-report-toolbar.tsx:83-88`, whenever `selectedCount > 0`, the `"Ekspor"` popover renders `<div role="group" aria-label="Baris Terpilih">` with `"Baris Terpilih (N)"` and a bottom border above `{selectedReports}` (`undefined`), showing an empty group inside the export menu.
  fix: Pass `selectedReports` (e.g., `<SelectedReportAction ... />`) into `SalesAnalyticsToolbar` / `ListReportToolbar` so the selected scope inside the `"Ekspor"` popover is populated, or guard the group in `ListReportToolbar`.
- id: F4
  severity: low
  rule: DS-G03
  path: /Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics-fe/apps/web/src/features/forecast/sales-analytics/components/columns.tsx:34,88
  evidence: Period headers render `<div className="text-right text-[9px] font-bold uppercase">{label}</div>` (`columns.tsx:34`) and `total_quantity` renders `<div className="flex justify-end">` (`columns.tsx:88`). In `apps/web/src/components/ui/table/data-table-grid.tsx:236-249`, `columnDef.header` sits inside `<div className="flex flex-1 items-center gap-1">`, so without `w-full` those divs shrink to content width and stay left-aligned rather than aligning right above the numeric cells (`DS-G03`: "A header aligns like its cells").
  fix: Add `w-full` (`className="w-full text-right ..."` on line 34 and `className="flex w-full justify-end"` on line 88).
- id: F5
  severity: low
  rule: -
  path: /Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics-fe/apps/web/src/features/forecast/sales-analytics/components/columns.tsx:29-95
  evidence: `periodColumns` (and `product` / `total_quantity`, which delegate clicks to `SortableHeader`) do not set `enableSorting: false` (unlike neighbor `apps/web/src/features/inventory/issuance/fg/components/table/columns.tsx:54`). Because `DataTable` receives no `onSortingChange` prop (`index.tsx:128-145`), `DataTableGrid` (`data-table-grid.tsx:241-244`) sees `header.column.getCanSort() === true` and applies `cursor-pointer select-none` to non-sortable month headers.
  fix: Set `enableSorting: false` on `periodColumns` (and on `product` / `total_quantity` where `SortableHeader` handles sorting).
- id: F6
  severity: low
  rule: FU04
  path: /Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics-fe/apps/web/src/features/forecast/sales-analytics/components/index.tsx:31,107-109
  evidence: `useSalesAnalyticsChannels()` exposes `isError` and `refetch`, but `index.tsx` only passes `channels={channels.data ?? []}` and `channelsLoading={channels.isLoading}` to `FilterRow`. If `/api/app/forecast/sales-analytics/channels` fails, the Channel filter silently shows `"Semua channel"` with no options and no error or retry state (`FU04`, `FD03`).
  fix: Pass `channelsError={channels.isError}` and a retry callback into `FilterRow` / `ChannelFilter` to surface an error message and retry trigger when channel options fail to load.
- id: F7
  severity: low
  rule: FT06
  path: /Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics-fe/apps/web/src/features/forecast/sales-analytics/components/empty-states.tsx:6
  evidence: `SalesAnalyticsEmpty` (`empty-states.tsx:6`) and `MomIndicator` (`apps/web/src/features/forecast/sales-analytics/components/mom-indicator.tsx:9`) use inline object literal prop types instead of a named `Props` type or interface (`FT06`: "MUST type props with a named `Props` type or interface in the component file").
  fix: Define `interface Props` in both `empty-states.tsx` and `mom-indicator.tsx`.

Coverage:
- Diff and slice files checked in full:
  - `/tmp/forecast-sales-analytics/code-fe-r1-b.diff` (lines 1-652)
  - `apps/web/src/features/forecast/sales-analytics/components/channel-filter.tsx` (1-47)
  - `apps/web/src/features/forecast/sales-analytics/components/columns.tsx` (1-96)
  - `apps/web/src/features/forecast/sales-analytics/components/empty-states.tsx` (1-20)
  - `apps/web/src/features/forecast/sales-analytics/components/filter-row.tsx` (1-84)
  - `apps/web/src/features/forecast/sales-analytics/components/index.tsx` (1-181)
  - `apps/web/src/features/forecast/sales-analytics/components/mom-indicator.tsx` (1-22)
  - `apps/web/src/features/forecast/sales-analytics/components/report-actions.tsx` (1-34)
  - `apps/web/src/features/forecast/sales-analytics/components/sales-analytics-print.ts` (1-29)
  - `apps/web/src/features/forecast/sales-analytics/components/toolbar.tsx` (1-28)
  - `apps/web/src/features/forecast/sales-analytics/components/total-cards.tsx` (1-51)
- Specs, contract, rules, neighbors, and supporting files checked:
  - `docs/modules/forecast/sales-analytics/{ui.md,README.md,api.md}`, `docs/plans/2026-11-16-forecast-sales-analytics.md` (T12-T16), `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts`, `packages/shared/src/lib/period-month.ts`, `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md`
  - `AGENTS.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/frontend-security-review/SKILL.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, `docs/conventions/frontend-architecture-tests.md`
  - Supporting feature/shared files & tests: `sales-analytics.labels.ts`, `sales-analytics-format.ts`, `sales-analytics-search.schema.ts`, `sales-analytics-state.ts`, `use.sales-analytics.ts`, `use.sales-analytics-table-state.ts`, `use.sales-analytics-report.ts`, `sales-analytics-columns.test.tsx`, `sales-analytics-page.test.tsx`, `use.sales-analytics-report.test.tsx`, `list-report-toolbar.tsx`, `multi.select.tsx`, `month-picker.tsx`, `print-report.ts`, `data.tsx`, `data-table-grid.tsx`, `column-settings.tsx`, `sortable.tsx`, `alert.tsx`, `use-table-report-actions.ts`, `use-table-report-selection.ts`
  - Neighbors: `apps/web/src/features/inventory/issuance/fg/components/index.tsx`, `apps/web/src/features/inventory/issuance/fg/components/table/columns.tsx`, `apps/web/src/features/inventory/issuance/fg/use.issuance.ts`, `apps/web/src/features/inventory/fg/components/index.tsx`, `apps/web/src/features/inventory/fg/components/fg-toolbar.tsx`, `apps/web/src/features/forecast/discontinue/components/index.tsx`, `apps/web/src/features/forecast/discontinue/components/material-tab.tsx`
- Requirements checked: floorplan order (`DS-F02`), toolbar (`DS-B02`), total cards, columns (`DS-G02`, `DS-G03`, `DS-T02`, `FU09`), MoM `"—"` (`BR7`, `AC9`, `DS-A05`), empty/loading/error states (`DS-G06`, `DS-W05`, `FU04`), Indonesian text (`FU08`, `DS-W02`), tokens only (`FU02`, `DS-C01..C08`), shadcn only (`FU01`, `DS-N01..N05`), a11y (`FU05`, `DS-A02..A05`), print escaping (`FS03`), 400-line limit (`FA08`), contract parity (`FT02`, `FD01`), server-owned calculations (`FD09`), permission UI (`FS01`), N+1 (`FD06`).
- OWASP coverage (`owasp.md` — web app slice `b` of 4):
  - Idempotency: n/a (read-only screen and read/report endpoints; no `idempotency_key` mutation in this slice; single-flight guard via `busy` ref in `useActionTableReport`).
  - Race conditions: n/a (backend/DB invariant; this slice has read-only queries and report triggers).
  - N+1: not found (checked `index.tsx:29-31` and `columns.tsx:36`; only three top-level page queries are invoked, no API call per row or in a loop; exact call assertions belong to slice `a` service tests).
  - A01 Access control / API1 / API5 / API7: not found in slice `b` (`report-actions.tsx:15,28` wraps CSV/Print controls with `<Can perm={PERMISSIONS.forecast.read}>`; no outbound user-supplied URL fetch or redirect handling in this slice; route guard, sidebar `perm:`, and backend `requirePerm` are outside slice `b`, with BE verification noted after merge).
  - A02 Misconfiguration / API8: n/a for this slice (CORS, headers, and body limits are backend/app-shell concerns; known gap: `apps/web` sets no CSP/security headers per `FS08`).
  - A03 Supply chain: n/a (no dependency or lockfile change in this slice).
  - A04 Cryptography: n/a (no token, cookie, secret, or Web Storage access in this slice).
  - A05 Injection: not found (checked all 10 files: no `dangerouslySetInnerHTML`, `eval`, or `new Function`; `sales-analytics-print.ts:22` delegates HTML rendering to `renderCanonicalPrintHtml` in `print-report.ts:36-64`, which passes `title`, `subtitle`, column labels, cell values, and `preparedBy` through `escapeHtml`).
  - A06 Insecure design / API6: not found in slice `b` (browser computes no quantity, MoM, or row total in requests; `grandTotal` in `columns.tsx:27` is display-only and already accepted in Disposition #1; `SELECTED` sends `fg_slug` identifiers only).
  - A07 Authentication / API2: n/a (no login, refresh, or session handling in this slice).
  - A08 Data integrity: not found (read-only UI; CSV download comes from backend `Blob`, not client `exportToCSV`).
  - A09 Logging and alerting: not found (no `console.*` calls or secret logging in the 10 slice files; activity logs are backend).
  - A10 Exceptional conditions: not found (`total-cards.tsx:22-29` and `index.tsx:167-177` render generic Indonesian error `Alert` messages with retry buttons and no stack traces).
  - API3 Object properties: not found (no client-sent owner, status, role, or computed totals; `ResponseSalesAnalyticsReportSchema.parse(input)` validates print payloads in `sales-analytics-print.ts:19`).
  - API4 Resource consumption: n/a for FE slice `b` (backend enforces 24-month cap, 50,000-row report cap, 16 MiB body limit, and 30/min rate limit).
  - API9 Inventory: n/a (backend/OpenAPI/Postman inventory is outside this FE UI slice).
  - API10 Third-party APIs: n/a (no third-party API consumption in this slice).

Limitations:
- Read-only file review only: no shell commands, Vitest suites (`test:logic`, `test:ui`), typecheck, convention/arch checks, `verify-greps.ts`, or browser visual verification were executed in this review.
- Slice `a` route/guard/service/query files (`sales-analytics.tsx`, `sales-analytics.service.ts`, `sales-analytics.queries.ts`, `sidebar.config.ts`) and the `be` track routes (`requirePerm`, `rateLimiter`) were outside the reviewed diff/slice and not directly verified end-to-end.
- Did not inspect `apps/web/src/test/forecast/sales-analytics/components/sales-analytics.fixtures.ts` or any separate print unit test file outside the named slice files.
```

## Slice c — reviewer reply

```text
Verdict: APPROVED
Summary: The formatting helpers, label mappings, and eight logic/routing/sidebar test files in slice c align with `ui.md`, the locked `@erp/shared` contract, `FD08`, `FU07`, `FQ01`, `FQ03`, `FQ04`, and `FQ07`, with no high or medium findings. Three low-severity test-coverage gaps remain where assertions do not guard specific branches (`channel_codes` preservation in service report calls, full `printPdf` arguments, and `hasActiveFilter` for a period filter).

Findings:
- id: F1
  severity: low
  rule: FQ01, FQ07
  path: apps/web/src/test/forecast/sales-analytics/sales-analytics.service.test.ts:78-114
  evidence: `sales-analytics.service.ts:27-30` defines `checked(body)` specifically to keep `query.channel_codes` as a comma-separated string on the wire instead of the string array produced by `RequestSalesAnalyticsReportSchema.parse(body)`. However, `REPORT_QUERY` (`sales-analytics.service.test.ts:78`) omits `channel_codes`, so neither `exportReportCsv` (`:97`) nor `report` (`:108`) asserts that `channel_codes` remains a string in `apiFetchBlobMock`/`apiFetchMock` calls; replacing `checked(body)` with `RequestSalesAnalyticsReportSchema.parse(body)` would still pass this test file.
  fix: Include `channel_codes: "SHOPEE,TOKPED"` in `REPORT_QUERY` (or in a dedicated report transport test case) and assert it stays `"SHOPEE,TOKPED"` in the mocked JSON payload.
- id: F2
  severity: low
  rule: FQ01
  path: apps/web/src/test/forecast/sales-analytics/use.sales-analytics-report.test.tsx:158-179
  evidence: Unlike the `exportCsv` test (`:141-156`), the `printPdf` test (`:173-178`) asserts only `body.scope === "SELECTED"` and `hostMocks.printTableReportInHost` called once. It does not assert `query`, `selected_ids`, `preparedBy` (second argument to `printTableReportInHost`), or `renderSalesAnalyticsReport` (third argument to `printTableReportInHost`).
  fix: Pass `preparedBy` in `printPdf(...)`, assert the full `salesAnalyticsService.report` request payload (`scope`, `query`, `selected_ids`), and assert the `preparedBy` and `renderSalesAnalyticsReport` arguments passed to `printTableReportInHost`.
- id: F3
  severity: low
  rule: FQ01
  path: apps/web/src/test/forecast/sales-analytics/use.sales-analytics-table-state.test.tsx:60-71
  evidence: The test `"flags a filter as active for search, period, or channels, but not for the tab"` checks `tab`, `search`, and `channel_codes`, but omits a case with `start_year`/`start_month`/`end_year`/`end_month` set (`start !== undefined || end !== undefined` in `use.sales-analytics-table-state.ts:66`).
  fix: Add an assertion with a period set in `searchState` verifying `hasActiveFilter` is `true`.

Coverage:
- Diff and slice files read in full: `/tmp/forecast-sales-analytics/code-fe-r1-c.diff`, `sales-analytics-format.ts`, `sales-analytics.labels.ts`, `sales-analytics.service.test.ts`, `sales-analytics.queries.test.ts`, `use.sales-analytics.test.tsx`, `use.sales-analytics-table-state.test.tsx`, `use.sales-analytics-report.test.tsx`, `sales-analytics-search.test.ts`, `route-guard.test.ts`, `sidebar.test.ts`.
- Context, contract, and implementation files read: `README.md`, `ui.md`, `api.md`, plan `2026-11-16-forecast-sales-analytics.md` (T1–T23, N1–N7, Ownership, Execution Context), `sales-analytics.schema.ts`, `period-month.ts`, `2026-11-16-forecast-sales-analytics-frontend-security.md`, `AGENTS.md`, `frontend-dev-flow/references/rules.md`, `frontend-code-review/SKILL.md`, `frontend-security-review/SKILL.md`, `owasp.md`, `DESIGN.md`, `testing-policy.md`, `vitest.logic.config.ts`, `lib/utils/index.ts`, `shared/hooks.ts`, `hooks/use-table-report-actions.ts`, `lib/utils/print-host.ts`, `components/ui/form/month-picker.tsx`, `sidebar.config.ts`, `app/(application)/forecast/sales-analytics.tsx`, `sales-analytics.service.ts`, `sales-analytics.queries.ts`, `use.sales-analytics.ts`, `sales-analytics-search.schema.ts`, `sales-analytics-state.ts`, `use.sales-analytics-table-state.ts`, `use.sales-analytics-report.ts`, `sales-analytics-format.test.ts`, `components/{index,columns,filter-row,total-cards,mom-indicator,sales-analytics-print}.ts(x)`, `components/sales-analytics-{columns,page}.test.tsx`, and neighbors `discontinue.service.ts`, `discontinue.service.test.ts`, `inventory/issuance/fg/components/index.tsx`, `inventory/issuance/fg/components/table/columns.tsx`.
- Requirements verified: `sales-analytics-format.ts` uses `@/lib/utils` (`formatNumber`, `formatQuantity`), `Intl.NumberFormat("id-ID")` for 1-decimal MoM %, and `@erp/shared/lib/period-month` (`periodMonthDiff`) without computing quantities, MoM, or totals (BR5, BR7, FD08); `sales-analytics.labels.ts` derives enum maps from `@erp/shared` (`FU07`), uses semantic color tokens (`FU02`, `DS-C01`), and matches `ui.md` Indonesian copy (`FU08`, `DS-G06`, `DS-W05`); logic tests reside in `apps/web/src/test/forecast/sales-analytics/` (`FQ01`), mock only the immediate lower boundary (`FQ03`), test route guard and sidebar `forecast:read` gating (`FS01`, `FQ04`), and assert exact `apiFetch`/`apiFetchBlob` calls (`FQ07`).
- OWASP coverage (`owasp.md`, web scope):
  - Idempotency (`FS10`): n/a — read-only module, no stock/money/document POST with `idempotency_key` (accepted in security review).
  - Race conditions: n/a — no browser-owned write invariant in this read-only slice; report single-flight is handled in `useActionTableReport`.
  - N+1 (`FD06`, `FQ07`): not found — `sales-analytics.service.test.ts` asserts single exact `apiFetch`/`apiFetchBlob` calls per operation; `sales-analytics.queries.test.ts` ensures summary key excludes `search`, `sort_*`, `page`, `take`.
  - A01 Access control / API1 / API5 / API7 (`FS01`, `FS04`): not found in FE slice — `route-guard.test.ts` and `sidebar.test.ts` verify `PERMISSIONS.forecast.read` UI gating; no `next` redirect or outbound URL fetch added; backend `requirePerm` and `rateLimiter` are verify-after-merge per accepted disposition 2.
  - A02 Misconfiguration / API8 (`FS07`, `FS08`): n/a — slice adds no transport config, cookie handling, or headers (known repo-wide CSP gap noted in `owasp.md`).
  - A03 Supply chain (`G15`): n/a — no dependency or `package.json` change in this slice.
  - A04 Cryptography (`FS02`): not found — no token, cookie, or Web Storage access in slice files.
  - A05 Injection (`FS03`): not found — no `dangerouslySetInnerHTML`, `eval`, or raw HTML rendering in slice files (print HTML escaping covered in accepted disposition 4).
  - A06 Insecure design / API6: not found — slice computes no quantities, MoM, or totals; `resolvePeriodChange` only constrains client picker range to `1..24` months matching `BR5`.
  - A07 Authentication / API2 (`FS02`): n/a — no auth/login/refresh code in slice.
  - A08 Data integrity: n/a — read-only FE helpers and tests.
  - A09 Logging and alerting: n/a — no logging added in slice.
  - A10 Exceptional conditions (`FS06`): not found — `sales-analytics.service.test.ts` verifies errors bubble without swallowing; `use.sales-analytics-report.test.tsx` verifies error message flows to `errorAtom` without stack traces.
  - API3 Object properties (`FS09`): not found — no owner, role, status, or computed totals sent to the API; `sales-analytics-search.test.ts` verifies strict query parsing rejects unknown params.
  - API4 Resource consumption: not found — `sales-analytics-search.test.ts` verifies 24-month cap and `take <= 100` enforcement in `parseSalesAnalyticsSearch`.
  - API9 Inventory / API10 Third-party APIs: n/a — backend/API scope, no third-party client calls in this slice.

Limitations:
- Tests, typecheck, convention checks (`F001`–`F008`, `FS1`), archunit checks, and `verify-greps.ts` were not executed because shell commands are prohibited in this review.
- Backend routes (`requirePerm`, `rateLimiter`, server query behavior) are absent in this frontend worktree and remain verify-after-merge per accepted disposition 2.
```

## Slice d — reviewer reply

```text
Verdict: REVISE
Summary: The slice d tests (format, print, columns, page UI, fixtures, and the `sidebar.permissions.test.ts` caller fix) match the UI spec, locked contract, and frontend testing rules without mocking primitives or duplicating schemas. However, the security evidence file drops the required 17-row `owasp.md` coverage report block (`### Coverage (owasp.md)`), leaving one medium finding open.

Findings:
- id: F1
  severity: medium
  rule: frontend-security-review / owasp.md
  path: docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md:34-45
  evidence: The `### Coverage` section uses 11 ad-hoc bullets instead of the mandatory `### Coverage (owasp.md)` block required by `frontend-security-review/SKILL.md:169-174` and `owasp.md:3-7,53-76` ("Never drop a row"). It omits `Race conditions` as its own row, `A02 Misconfiguration / API8`, `A04 Cryptography`, `A06 Insecure design / API6`, `A07 Authentication / API2`, `A08 Data integrity`, `A09 Logging and alerting`, `API4 Resource consumption`, `API9 Inventory`, and `API10 Third-party APIs`, and omits the required `found | not found | n/a` status labels.
  fix: Replace lines 34-45 with the full 17-row `### Coverage (owasp.md)` block from `.agents/skills/backend-dev-flow/references/rules/owasp.md`, filling every row as `found`, `not found`, or `n/a` (with reason, and reporting double-submit/single-flight under `Idempotency` and `Race conditions`, and HTTP N+1 under `N+1`).
- id: F2
  severity: low
  rule: frontend-security-review
  path: docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md:9,14,31-32
  evidence: Line 9 tags Finding 4 as `INFO` while line 14 refers to it as `Accepted risk, low`, and lines 31-32 place Findings 1-3 (all tagged `LOW` on lines 6-8) under `### 🟡 Should fix` while line 5 states `none high or medium`.
  fix: Align the severity labels between the `Findings:` summary, `Remediation:`, and report sections (e.g., list `LOW`/`INFO` findings consistently rather than under `Should fix` if none are medium).
- id: F3
  severity: low
  rule: FQ01 / AC6
  path: apps/web/src/test/forecast/sales-analytics/sales-analytics-format.test.ts:66-103
  evidence: `resolvePeriodChange` tests spans of 3, 9, and 30 months (`2024-01` to `2026-06` and `2026-01` to `2028-06`), but does not test the exact 24-month inclusive boundary (BR5/AC6, e.g., 24 months kept vs 25 months reset).
  fix: Add boundary assertions in `resolvePeriodChange` for an exact 24-month span (kept) and a 25-month span (reset).
- id: F4
  severity: low
  rule: FS01 / FQ02
  path: apps/web/src/test/forecast/sales-analytics/components/sales-analytics-page.test.tsx:133-140
  evidence: `"hides the report actions from a user without forecast:read"` checks that `"Export hasil filter"` and `"Print hasil filter"` are absent when `permissions: []`, but does not select a row to verify that `"CSV Terpilih"` (`SelectedReportAction` in `report-actions.tsx:28`) is also hidden.
  fix: Select a row in that test (or add an assertion) and verify `screen.queryByRole("button", { name: "CSV Terpilih" })` is `null` when `permissions: []`.

Coverage:
- Diff and slice files read in full: `/tmp/forecast-sales-analytics/code-fe-r1-d.diff`, `apps/web/src/test/forecast/sales-analytics/sales-analytics-format.test.ts`, `apps/web/src/test/forecast/sales-analytics/sales-analytics-print.test.ts`, `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-columns.test.tsx`, `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-page.test.tsx`, `apps/web/src/test/forecast/sales-analytics/components/sales-analytics.fixtures.ts`, `apps/web/src/test/layout/sidebar.permissions.test.ts`, `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md`.
- Supporting specs and source files checked: `docs/modules/forecast/sales-analytics/{ui.md,README.md,api.md}`, `docs/plans/2026-11-16-forecast-sales-analytics.md`, `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts`, `AGENTS.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/frontend-security-review/SKILL.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`, `scripts/check-security-quality.ts`, `apps/web/src/features/forecast/sales-analytics/{sales-analytics-format.ts,sales-analytics.labels.ts,sales-analytics.service.ts,use.sales-analytics-table-state.ts,use.sales-analytics-report.ts}`, `apps/web/src/features/forecast/sales-analytics/components/{index.tsx,columns.tsx,sales-analytics-print.ts,filter-row.tsx,total-cards.tsx,empty-states.tsx,toolbar.tsx,report-actions.tsx,channel-filter.tsx,mom-indicator.tsx}`, `apps/web/src/app/(application)/forecast/sales-analytics.tsx`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/hooks/{use-table-report-actions.ts,use-table-report-selection.ts}`, `apps/web/src/lib/utils/print-report.ts`, `apps/web/src/test/forecast/sales-analytics/{route-guard.test.ts,use.sales-analytics-report.test.tsx}`, and neighbors `apps/web/src/features/forecast/discontinue/components/index.tsx` and `apps/web/src/features/inventory/issuance/fg/components/index.tsx`.
- Evidence accuracy checks: `test:ui` count in `Re-review:` (2 files, 20 tests = 8 in `sales-analytics-columns.test.tsx` + 12 in `sales-analytics-page.test.tsx`) matches; 5 entry points match `components/index.tsx`, `sales-analytics.service.ts`, `sidebar.config.ts`, and `api.md`; `useActionTableReport` `busy` ref single-flight guard matches `use-table-report-actions.ts:20-35`; `route-guard.test.ts` matches `allow, no user loaded, redirect`; `check:security` required labels (`Scope:`, `Findings:`, `Remediation:`, `Re-review:`, `Status: PASS`, `frontend-security-review`) match `scripts/check-security-quality.ts:250-279`.
- `owasp.md` check (web app / slice d):
  - Idempotency (`FS10`): n/a — read-only module; no `idempotency_key` mutation.
  - Race conditions: n/a — no browser write transaction; `useActionTableReport` guards concurrent report clicks with `busy.current`.
  - N+1 (`FD06`, `FQ07`): not found in slice d UI/tests — page calls list, summary, and channels at page level only; service call assertions live in `sales-analytics.service.test.ts` (outside slice d).
  - A01 Access control / API1 / API5 / API7 (`FS01`, `FS04`): not found in frontend UI/tests — route guard (`route-guard.test.ts`), `<Can>` on report buttons, and sidebar `perm:` (`sidebar.permissions.test.ts`) use `PERMISSIONS.forecast.read`; no `next` redirect or user-supplied URL fetch. Backend `requirePerm` deferred to post-merge check.
  - A02 Misconfiguration / API8 (`FS07`, `FS08`): n/a in slice d — transport/CORS/headers untouched (`apps/web` sets no CSP today per `owasp.md`).
  - A03 Supply chain (`S08`, `G15`): n/a — no dependency or lockfile changes.
  - A04 Cryptography (`FS02`): n/a — no token/cookie/Web Storage handling in slice d.
  - A05 Injection (`FS03`): not found — `sales-analytics-print.ts` delegates to `renderCanonicalPrintHtml`, which escapes `title`, `subtitle`, `columns`, `rows`, and `preparedBy` via `escapeHtml` (`sales-analytics-print.test.ts:46-53`).
  - A06 Insecure design / API6: n/a on frontend — rate limit (30/min) and 50,000-row cap are backend controls (verify after merge).
  - A07 Authentication / API2 (`FS02`): n/a — no auth flow touched.
  - A08 Data integrity: n/a — read-only screen.
  - A09 Logging and alerting (`FS06`): n/a — activity logs are backend-only; no token/body logging in inspected files.
  - A10 Exceptional conditions (`FS06`): not found — `SalesAnalyticsPage` and `TotalCards` render Indonesian error alerts with retry; no stack trace rendered.
  - API3 Object properties (`FS09`): not found — requests send filter query, column keys, and `fg_slug` `selected_ids` only (`grandTotal` in `columns.tsx` is display-only, accepted disposition #1).
  - API4 Resource consumption (`S18`, `D10`): n/a on frontend — backend enforces caps; UI `MonthPicker` caps at `latestClosedPeriod()` and `resolvePeriodChange` caps span at 24 months.
  - API9 Inventory (`S24`): n/a — backend/OpenAPI/Postman inventory outside FE track.
  - API10 Third-party APIs (`S23`, `C04`): n/a — no third-party API calls.

Limitations:
- By review instructions, no shell commands, tests, typecheck, conventions/arch checks, `verify-greps.ts`, or `check:security` were executed in this session; test counts and command outputs in `2026-11-16-forecast-sales-analytics-frontend-security.md` (`Re-review:` on `2aa1cd2fa`) could not be independently re-run or verified against commit `ed7925eff` via `git`.
- Files from earlier FE slices (`sales-analytics.service.test.ts`, `sales-analytics.queries.test.ts`, `use.sales-analytics.test.tsx`, `use.sales-analytics-table-state.test.tsx`, `sales-analytics-search.test.ts`, `sidebar.test.ts`, `routeTree.gen.ts`) and the `be` track were not part of this slice's target diff.
```

## Dispositions

All findings accepted; the fix dispatch applies them.

- a F1 (medium, FD04): `staleTime: 30_000` on the list and summary query options (ui.md list mode table).
- a F2 (low): `resetFilters` clears the debounced search input first, as `inventory/issuance/fg/use.issuance.ts:173`.
- b F1 (medium, DS-G02): the Produk identifier column cannot be hidden.
- b F2 (medium, FA04): move the print renderer out of `components/` (or inject it) so the hook does not import a component file.
- b F3 (medium, DS-B02): fill `selectedReports` in the Ekspor popover, so the "Baris Terpilih" group is never empty.
- b F4–F7 (low): right-aligned numeric headers; `enableSorting: false` on non-sortable columns; channel options error and retry state; named `Props`.
- c F1–F3 (low): assert `channel_codes` stays a string on the wire; full `printPdf` arguments; `hasActiveFilter` for a period.
- d F1 (medium): the frontend security evidence gets the full 17-row `### Coverage (owasp.md)` block.
- d F2–F4 (low): consistent severity labels in the evidence; the 24/25-month boundary in `resolvePeriodChange`; "CSV Terpilih" hidden without `forecast:read`.

Candidate lessons: a hook that imports from its feature's `components/` folder creates a layer cycle the gate did not catch; the security evidence must keep the full owasp.md block even when the worker writes it under a continuation.

# Review — forecast sales analytics — QA final r1

Reviewed commit: 0c37b60db
Reviewer: AGY CLI 1.5.7, model gemini-4-hydrogen-high, effort high, `--mode plan --sandbox`
Verdict: REVISE (0 high, 1 medium, 2 low)

## Reviewer reply

```text
Verdict: REVISE
Summary: Security evidence files pass with zero open high or medium findings, the Result line and finding statuses conform to `docs/qa/README.md`, and no credentials or tokens appear in the report [Certain]. One medium gap blocks approval: the Black box table covers only the search-empty state and omits the required loading and error states of `/forecast/sales-analytics` (plus two low traceability gaps in white-box test citations and black-box print/UI permission rows) [Certain].

Findings:
- id: F1
  severity: medium
  rule: docs/qa/README.md (Black box testing — States)
  path: docs/qa/2026-11-18-forecast-sales-analytics.md:39-41
  evidence: Only `BB23` ("Tidak ada FG yang cocok", "Reset filter") covers a screen state. `ui.md:113-117` defines `Loading` (`TableSkeleton`; card skeletons), `Empty, no FG in the tab` ("Belum ada FG di kategori ini"), and `Load failed (list or summary)` ("Data Sales Analytics gagal dimuat. Silakan muat ulang." with retry), none of which appear in `## Black box`.
  fix: Add black-box cases verifying the loading skeleton state, the list/summary/channel error state with retry, and the empty-tab state ("Belum ada FG di kategori ini") on `/forecast/sales-analytics`.
- id: F2
  severity: low
  rule: docs/qa/README.md (White box testing — Test coverage per BR and AC)
  path: docs/qa/2026-11-18-forecast-sales-analytics.md:62-64
  evidence: `WB12` (`sales-analytics.report.test.ts; sales-analytics.route-guard.test.ts`), `WB13` (`sales-analytics.routes.test.ts, sales-analytics.report.test.ts (401/403)`), and `WB14` (`sales-analytics-columns.test.tsx`) list file names without specific test titles. `WB14` also lists `total-cards.tsx`, which is not rendered in `sales-analytics-columns.test.tsx` and is instead tested in `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-page.test.tsx:68` (`"shows a total card per month from the summary, below the filter row (AC11)"`).
  fix: Add the exact test titles to `WB12`, `WB13`, and `WB14`, and add `sales-analytics-page.test.tsx` → `"shows a total card per month from the summary, below the filter row (AC11)"` for `total-cards.tsx` in `WB14`.
- id: F3
  severity: low
  rule: docs/qa/README.md (Black box testing — Permissions per role / traceability)
  path: docs/qa/2026-11-18-forecast-sales-analytics.md:36,39,81
  evidence: `BB18` covers 403/401 on the five API endpoints, while no black-box case checks `/forecast/sales-analytics` in the browser without `forecast:read` (403 page) or without a session (redirect to login). In addition, no black-box row exercises `POST /report/print` (200), yet finding `Q2` cites `Found in: BB21` ("Print numbers the TOTAL ALL row like a data row"), where `BB21` only loads `/forecast/sales-analytics`.
  fix: Add a black-box case for `POST /report/print` (200) and update `Q2` (`Found in`) to that row; add a black-box case for `/forecast/sales-analytics` route-guard behavior (403 without permission, redirect without session).

Coverage: Checked `docs/qa/2026-11-18-forecast-sales-analytics.md` (lines 1-90) against `docs/qa/README.md`, `docs/modules/forecast/sales-analytics/README.md` (BR1-BR13, AC1-AC18, AB1-AB5), `docs/modules/forecast/sales-analytics/ui.md`, both security evidence files (`docs/reviews/2026-11-16-forecast-sales-analytics-backend-security.md` and `...-frontend-security.md`), all four backend source files under `apps/api/src/modules/application/forecast/sales-analytics/`, all four backend test files under `apps/api/src/test/forecast/sales-analytics/`, frontend components (`columns.tsx`, `total-cards.tsx`, `index.tsx`) and route (`apps/web/src/app/(application)/forecast/sales-analytics.tsx`), frontend component tests (`sales-analytics-columns.test.tsx`, `sales-analytics-page.test.tsx`), and `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts` + `.schema.test.ts` (lines 1-150).
Limitations: File-view-only constraint prevented running `git show 0c37b60db`, executing test suites or Playwright, viewing `/tmp/forecast-sales-analytics/qa/` screenshots/scripts, or listing directory contents via shell. Could not read lines 151-270 of `sales-analytics.schema.ts` or lines 151-317 of `sales-analytics.schema.test.ts` (not needed for BR1-BR13 white-box verification).
```

## Dispositions

- F1 (medium) — accepted. BB26 loading (CDP latency), BB27 error with retry (route fulfill 500), BB28 empty tab (route fulfill with zero items) added. BB26 shows a full-page route skeleton: new finding Q4 (low).
- F2 (low) — accepted. WB12–WB14 name the exact test titles; `total-cards.tsx` cites `sales-analytics-page.test.tsx`.
- F3 (low) — accepted. BB24 (no session → login redirect), BB25 (no `forecast:read` → "Tidak punya akses"), BB29 (print 200); Q2 found in BB29.

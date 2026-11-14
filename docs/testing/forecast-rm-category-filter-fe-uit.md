# Forecast RM Category Filter FE UIT

Status: run | 2026-11-14: 4 Pass after one fix (C-01 failed first, fixed by L163). The user approved the run on 2026-11-14.
FE source of the controls in this document: branch `feature/wo-bulk-approve-selection`, commit `e820543b`.
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

The Vitest suites cover each case with mocked services (`rm-category-filter.test.tsx`, `index.test.tsx`,
`use.rm.test.tsx`, `rm.service.test.ts`, `use.planning-report.test.tsx`). This document is the browser run on real data.

## Scope and environment

- FE route: `/forecast/rm` (Master RM and the Rekomendasi groups).
- FE: Vite dev server on port 3001. API: `bun src/server.ts` on port 3000.
- Database: a disposable test database with its own test slot; never the development or production database.
- API contract: [api.md](../modules/forecast/rm-category-filter/api.md). UI: [ui.md](../modules/forecast/rm-category-filter/ui.md).

## Actors and permissions

Use a non-system account. A system position passes every permission check.

| Actor | Permission keys | Use |
| --- | --- | --- |
| B1 planner | `forecast:rm:read`, `forecast:rm:adjust` | C-01–C-04 |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| G1 | RM categories "Botol", "Kemasan", "Label"; RM in each and one RM without a category, used by an ACTIVE FG recipe | Seed SQL on the test database |

## Case matrix

| ID | AC | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- | --- |
| C-01 | AC4 | B1 | On Master RM open "Kategori RM", tick "Botol" and "Kemasan" | The trigger says "2 kategori"; the URL holds `category_slugs=botol,kemasan` and page 1; the list shows only those RM | Pass (2026-11-14, after fix). First run: Fail — a quick second tick kept only the second category (L163). After the fix: "Main Bottle" + "Shrink" → "2 kategori", `category_slugs=main-bottle,shrink`, page 1, 9 of 9 RM of those categories |
| C-02 | AC4 | B1 | Keep the filter and switch to a Rekomendasi group, then click "Reset" | The filter stays on the group; "Reset" clears it and the URL loses `category_slugs` | Pass (2026-11-14): "FP Import" kept "2 kategori" and the URL value; "Reset" → "Semua kategori", no `category_slugs` |
| C-03 | AC5 | B1 | With the filter on, run "CSV Semua", "Print Semua", and open "Bulk horizon" | The CSV, the print, and the material picker hold only RM of the chosen categories | Pass (2026-11-14): CSV 9 rows, print tab `print-host.html`, "Bulk horizon" lists 9 RM; all of the two categories |
| C-04 | AC4 | B1 | Tick 2 rows, then change the category filter | The selection toolbar disappears: the filter change clears the selection | Pass (2026-11-14): "2 RM dipilih" → no toolbar after removing "Shrink" |

## Network proof

C-01 `GET /api/app/forecast/rm?...&category_slugs=botol,kemasan`; C-03 `POST /api/app/forecast/rm/report/csv`
with `query.category_slugs`, `GET /api/app/forecast/rm/planning/report?...&category_slugs=...`.

Run 2026-11-14: `GET /api/app/forecast/rm?…&category_slugs=main-bottle%2Cshrink`; `POST /api/app/forecast/rm/report/csv` and
`/report/print` with `query.category_slugs: "main-bottle,shrink"`; `GET /api/app/forecast/rm/planning/report?…&category_slugs=main-bottle%2Cshrink`.

## Viewports

Desktop 1440 px and mobile 390 px. No horizontal page scroll.

Run 2026-11-14: Master RM and FP Import at 390 px have `scrollWidth` 390.

## Run setup (2026-11-14)

Disposable local database `flamboyan_wo_bulk` (migrate deploy and seed), Redis DB 5, API, worker, and web on :3000/:3001.
FG and RM forecast runs from 10/2026 (the seed issuance ends 09/2026). The seed has no RM without a category, so
G1 used the seed categories: "Main Bottle" (6 RM) and "Shrink" (3 RM). Master RM shows only with
`fg_forecast_active = false`; the run set it on the disposable database. Account B1: `uit-forecast@uit.local`
(non-system Staff role with `forecast:rm:read`, `forecast:rm:adjust`). Playwright 1.61, headless Chromium.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
| 2026-11-14 | Claude Opus 5.5 (Playwright, headless Chromium) | `ca28bf31` + C-01 fix (working tree) | 4 Pass (C-01 after the L163 fix) |

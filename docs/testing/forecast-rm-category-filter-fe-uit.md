# Forecast RM Category Filter FE UIT

Status: not run | 0 Pass, 0 Fail, 4 Not run on 2026-11-13. The browser run waits for the user's yes.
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
| C-01 | AC4 | B1 | On Master RM open "Kategori RM", tick "Botol" and "Kemasan" | The trigger says "2 kategori"; the URL holds `category_slugs=botol,kemasan` and page 1; the list shows only those RM | Not run |
| C-02 | AC4 | B1 | Keep the filter and switch to a Rekomendasi group, then click "Reset" | The filter stays on the group; "Reset" clears it and the URL loses `category_slugs` | Not run |
| C-03 | AC5 | B1 | With the filter on, run "CSV Semua", "Print Semua", and open "Bulk horizon" | The CSV, the print, and the material picker hold only RM of the chosen categories | Not run |
| C-04 | AC4 | B1 | Tick 2 rows, then change the category filter | The selection toolbar disappears: the filter change clears the selection | Not run |

## Network proof

C-01 `GET /api/app/forecast/rm?...&category_slugs=botol,kemasan`; C-03 `POST /api/app/forecast/rm/report/csv`
with `query.category_slugs`, `GET /api/app/forecast/rm/planning/report?...&category_slugs=...`.

## Viewports

Desktop 1440 px and mobile 390 px. No horizontal page scroll.

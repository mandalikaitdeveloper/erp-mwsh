# QA: bound list page offset

Date: 2026-11-25 · Branch: `bugfix/bound-list-page-offset` · Plan: [2026-11-25-bound-list-page-offset](../plans/2026-11-25-bound-list-page-offset.md)
Modules: none (platform change; requirements in the plan → `## Discovery`; design [ADR 0013](../architecture/0013-list-offset-window.md))
Head commit: `05100b7fe` · Team mode: solo · QA holder: Mikael Aditya N
Result: PENDING (user black box sign-off; solo only) · Sign-off: pending

## Environment

- API: `localhost:3010` (worktree `bugfix/bound-list-page-offset` at `05100b7fe`, started for this run and stopped after it) · Web: component tests (Vitest UI project); no browser run · Database: `flamboyan_blpo` (track development database, seeded 2026-11-25; never the production database)
- Accounts per role: the seeded `developer` account (system role) through a locally issued access token; no password was used or recorded. Integration cases run through the route tests (no integration key on the track database).
- Tools: curl, `bun test` (API and shared), Vitest 4 (web logic and UI). Raw output: `/tmp/bound-list-page-offset/qa-bb.txt`.

Live browser QA was not run. The track database has no list above 10,000 rows, so the capped state (AC11, AC13, AC14) cannot show in a browser without fake data. The component and query tests below render and call the real code.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB0 | AC0 | boundary | `GET /api/app/warehouse/transfer?page=1&take=500` | 200 | 200 | PASS | qa-bb.txt BB0 |
| BB1 | AC1 | boundary | `?page=500&take=20` (window 10,000) | 200 | 200 | PASS | qa-bb.txt BB1 |
| BB2 | AC2 | negative | `?page=501&take=20` (window 10,020) | 422, path `page`, "Halaman melebihi batas data" | 422 `VALIDATION_ERROR` `["page"]` same message | PASS | qa-bb.txt BB2 |
| BB3 | AC3 | boundary | `?page=20&take=500`, then `?page=21&take=500` | 200, then 422 | 200, then 422 `["page"]` | PASS | qa-bb.txt BB3a, BB3b |
| BB4 | AC4 | negative | `?page=99999999&take=100` | 422 before SQL | 422 `["page"]`; `validate` runs before the handler | PASS | qa-bb.txt BB4 |
| BB5 | AC5 | main | no `page`, no `take` | 200 with defaults page 1, take 20 | 200, `page: 1`, `take: 20` | PASS | qa-bb.txt BB5 |
| BB6 | AC6 | negative | `?page=0` | 422 "Halaman minimal 1" | 422 `["page"]` "Halaman minimal 1" | PASS | qa-bb.txt BB6 |
| BB7 | AC7 | main | gate test over every exported schema with `page` and `take` | every one uses `withListWindow` | `list-window.gate.test.ts` 6 pass | PASS | O7 shared gate, 1942 pass |
| BB8 | AC8 | main + auth | `?page=501&take=20` with a token; without a token | 422 `VALIDATION_ERROR` `["page"]`; 401 | 422 as BB2; 401 | PASS | qa-bb.txt BB2, BB8-401; `transfer.routes.test.ts` (AC8, AB1) |
| BB9 | AC9 | main | `GET /api/app/suppliers/export?page=999999&take=1` (`.omit` drops page); `GET /api/app/suppliers?page=10001&take=1` and `page=10000&take=1` | 200 CSV; 422; 200 | 200 `text/csv`; 422; 200 | PASS | qa-bb.txt BB9, BB9e, BB9f; `supplier.routes.test.ts`, `fragrance.routes.test.ts`, `forecast.routes.test.ts` (AC9) |
| BB9b | AC9 (400 route) | boundary | `GET /api/app/forecast/rm/workorders?page=401`, then `page=400` | the route's own status 400 `VALIDATION_ERROR` `["page"]`; 200 | 400 `["page"]` "Halaman melebihi batas data"; 200 | PASS | qa-bb.txt BB9a, BB9b; ADR 0013 decision 3 |
| BB10 | AC10 | boundary | integration `GET /api/integration/v1/forecast-groups?page=101&take=100`, then `page=100&take=100` | 422, then 200 | 422, then 200 | PASS | `forecast-group.routes.test.ts` → "the window bound itself is accepted …", "the 422 for a window above the bound names page" |
| BB11 | AC11 | main | `DataTablePagination` total 25,000, take 20; click "Halaman terakhir" | "1 / 500", page 500, BR7 text visible | as expected | PASS | `data-table-pagination.test.tsx` (AC11), test:ui 2828 pass |
| BB12 | AC12 | negative | total 180, take 20 | "1 / 9", no info text | as expected | PASS | `data-table-pagination.test.tsx` (AC12) |
| BB13 | AC13 | boundary | PO feed and lines feed, take 25, total 12,000: next after page 399, after page 400 | 400, then none | 400, then `undefined` | PASS | `po.queries.test.ts` (AC13) |
| BB14 | AC14 | boundary | stock opname items and channel list, take 100, total 10,050: next after page 99, after page 100 | 100, then none | 100, then `undefined` | PASS | `stock-opname.queries.test.ts`, `channel.queries.test.ts` (AC14) |
| BB15 | AC15 | main | read the plan's Rollout note | development value `0` and the `ALTER ROLE` action | both present | PASS | plan → `## Rollout note` |
| BB16 | AB2 | negative | `?page=1e9`; `?page=9007199254740993` | 422 on `page`, no overflow | 422 (format union issue); 422 `["page"]` "Too big" | PASS | qa-bb.txt AB2a, AB2b |
| BB17 | AB3 | negative | `?page=10001&take=1` | 422 (the window, not page alone) | 422 `["page"]` | PASS | qa-bb.txt AB3 |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `packages/shared/src/lib/boundary.ts:86-89` | `(page ?? 1) × (take ?? defaultTake) > 10000` true and false | `boundary.test.ts` → AC0, AC1/AC2, AC3, AB3 cases | PASS | |
| WB2 | BR1 (optional take) | `boundary.ts:101`; `defaultTake` 25 forecast lists and RM work orders, 20 RM note history | service default used when `take` is missing | `list-window.gate.test.ts` → "a schema with an optional take and no default rejects a deep page"; `rm-forecast.schema.test.ts` (F1) | PASS | N2 corrected to 20 for RM note history |
| WB3 | BR2 | `transfer.schema.ts:252`; route `validate` order | defaults and old messages unchanged inside the window | `transfer.schema.test.ts:220`; BB5, BB6 | PASS | |
| WB4 | BR3 | `boundary.ts:75-131`; `list-window.gate.test.ts` | one helper; gate selects by shape `page` + `take` | `list-window.gate.test.ts` → "every schema with page and take uses withListWindow" | PASS | gate widened after security F2 |
| WB5 | BR4 | `apps/api/src/lib/validator.ts:10` | 422 default; a route that passes 400 keeps 400 | `transfer.routes.test.ts` (422); `rm-forecast.routes.test.ts` (400) | PASS | ADR 0013 decision 3 |
| WB6 | BR5 | `data-table-pagination.tsx:32`, `data.tsx:178`; `nextListPage` in `po.queries.ts`, `channel.queries.ts`, `stock-opname.queries.ts` | page count capped; next page stops at the window and at the end of data | `data-table-pagination.test.tsx`; the three `*.queries.test.ts` files | PASS | no local copy of the math (FT02) |
| WB7 | BR7 | `data-table-pagination.tsx:131-135` | muted text only when capped; number from `MAX_LIST_WINDOW` through `formatNumber` | `data-table-pagination.test.tsx` (AC11 visible, AC12 absent) | PASS | |
| WB8 | BR6 (records only, no code path) | `docs/plans/2026-11-25-bound-list-page-offset.md:303-309` (Rollout note); `apps/api/src/config/` unchanged | the note states the development value `0` and `ALTER ROLE <api role> SET statement_timeout`; no connection code change | no automated test: BR6 asks for a record, not behavior. Evidence: the note text (BB15) and `git diff --stat d3109b3f4..05100b7fe -- apps/api/src/config` prints nothing | PASS | document check; the server action belongs to the user (Rollout note) |
| WB9 | AC9, BR3 (derived schemas) | `forecast.route.ts:129,161,176`; `rm-forecast.route.ts:134,155,262`; `supplier.route.ts:77,85`; `fragrance.route.ts:67,74`; `fg.route.ts:100` (all under `apps/api/src/modules/application/`); `role.schema.ts:57`, `account.schema.ts:39`, `division.schema.ts:56` (`packages/shared/src/rbac/`); `apps/web/src/features/purchase/po/po-list.schema.ts:10`; `apps/web/src/features/outlet/safety-stock/safety-stock-preferences.ts:7` | `.pick/.omit/.partial` only on `Query<Name>FieldsSchema`; the refined schema would throw | `forecast.routes.test.ts` → "the routes derived with .pick still load …"; `supplier.routes.test.ts`, `fragrance.routes.test.ts` → "200 — the route derived with .omit still loads …"; `list-window.gate.test.ts` → "a fields schema keeps `.pick`, `.omit`, and `.partial` working"; `po-list-search.test.ts`; `preferences.test.ts` | PASS | whole-branch review grep: none on a refined schema |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-25-bound-list-page-offset-be-security.md` | 0 (F1 medium, F2 low fixed in `9f3ee89c5`) | PASS |
| fe | `docs/reviews/2026-11-25-bound-list-page-offset-fe-security.md` | 0 | PASS |

`check:security` on `d3109b3f4..HEAD`: PASS (119 changed files, 2 security scopes).

CODE review (another model family): `codex:gpt-6-luna` medium. Track fe round 1 APPROVED
(`docs/reviews/2026-11-25-bound-list-page-offset-code-fe-r1.md`), track be round 1 APPROVED
(`…-code-be-r1.md`), whole branch round 1 APPROVED (`…-code-branch-r1.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | be security F1 | `ForecastRmWorkOrderQuerySchema` had no list window (name lacked `Query`) | BE | fixed in `9f3ee89c5` |
| Q2 | low | be security F2 | gate selected schemas by name | BE | fixed in `9f3ee89c5` |
| Q3 | medium | O7 full API suite | 2 sales-analytics service tests parsed pages above the window | BE | fixed in `f070e52d5` (lesson L287) |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (QA holder, agent run), 2026-11-25. Black box sign-off (solo mode): pending user.

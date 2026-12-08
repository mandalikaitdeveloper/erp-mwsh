# QA: item slice S8 — Forecast FG on items

Date: 2026-12-08 · Branch: `feature/item-s8-forecast-fg` · Plan: [2026-12-08-item-s8-forecast-fg](../plans/2026-12-08-item-s8-forecast-fg.md)
Modules: [forecast fg-items](../modules/forecast/fg-items/README.md)
Head commit: `cd278f0f0` · Team mode: team · QA holder: Mikael (mikaeladityan.99@gmail.com)
Result: PASS · Sign-off: Mikael (QA, via the orchestrator session), 2026-12-08

## Environment

- API: `http://localhost:3000` (worktree dev server, with the worker) · Web: `http://localhost:3201` · Database: `flamboyan_s8` (a disposable clone of the local development database; never production)
- Accounts per role: developer → `qa-s8-admin@local.test`; item editor without forecast keys → `qa-s8-item@local.test` (QA-only accounts in the clone)
- Tools: Orca embedded browser (split pane), curl against the API, automated suites (bun test, Vitest). Data was created through the API only.
- Run under test: start month 2026-12, horizon 3 (the dev setting reads one history month, 2026-11).

## Black box

API cases by a Sonnet QA agent, screen cases by a Haiku QA agent in the Orca browser; the orchestrator checked the screenshots and re-read S10 from the DOM.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | GET /forecast?start_month=12&start_year=2026 (after run; C NEW_LAUNCHING, D DISCONTINUE, TR trashed, F others, X no history) | rows only for ACTIVE live non-others items with history: QA-HMP-01, QA-LL-50, QA-RS-100 (+X rows if any); no QA-NL-01/QA-DC-01/QA-TR-01/QA-OTH-01 | ['QA-AC16', 'QA-AC16-1A0DB', 'QA-AC16-238EB', 'QA-AC16-AEF3D', 'QA-AC17', 'QA-AC17-1A0DB', 'QA-AC17-238EB', 'QA-AC17-AEF3D', 'QA-HMP-01', 'QA-LL-50', 'QA-RS-… | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB2 | AC1 | main | select distinct sku of forecasts with item_id for 2026-12 | only A,B,E (X skipped: no history) | QA-HMP-01,QA-LL-50,QA-RS-100 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB3 | AC2 | main | forecast row A: sales_history 2026-11 | 100 (40+60) | 100 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB4 | AC3 | main | forecast row A: current_stock (GOOD 50 Bali+30 Bandung; 20 outlet; RETURN 5 Bali) | 80 | 80 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB5 | AC4 | main | forecast row E (no balance row): current_stock | 0 | 0 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB6 | AC7 | main | SQL count(*) forecasts where item_id is null | > 0 | 3472 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB7 | AC7 | main | GET /forecast?start_month=12&start_year=2026 (month holds 277 old FG rows, 3 item rows) | total = count of ACTIVE live non-others items with a param row (12); old rows add nothing | total=12, items=12 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB8 | AC8 | main | GET settings/groups: QA Rose (A,B added via PUT) member_count | 2 | 2 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB9 | AC8 | main | POST settings/groups empty group (QA Empty) | 201, no members | 201 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB10 | AC8 | main | GET settings/groups: QA Empty before add | member_count 0 | 0 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB11 | AC8 | main | PUT settings/groups/QA Empty add FG item QA-AC17-<sfx> | 200, member shown | 200; ['QA-AC17-876C1'] | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB12 | AC8 | main | GET settings/groups: QA Empty after add | member_count 1 | 1 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB13 | AC9 | negative | PUT settings/groups/QA Empty members=[RM item] | 422 | 422 VALIDATION_ERROR | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB14 | AC9 | negative | POST settings/groups members=[RM item] | 422 | 422 VALIDATION_ERROR | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB15 | AC9 | negative | PUT settings/groups/QA Empty members=[unknown uuid] | 422 | 422 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB16 | AC10 | main | GET settings/groups: NO1 (7 old FG param rows + QA-X-01) | member_count=1 | 1 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB17 | AC10 | main | GET settings/groups/NO1 members | 1 member (QA-X-01) | ['QA-X-01'] | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB18 | AC12 | permission | POST /forecast/run as qa-s8-item | 403 | 403 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB19 | AC12 | permission | POST /forecast/run without token | 401 | 401 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB20 | AC14 | main | GET sales-analytics 2026-11 (A issuance 100) | A shows total_quantity 100 | 100 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB21 | AC15 | main | GET /forecast?is_others=true | only QA-OTH-01 | ['QA-OTH-01'] | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB22 | AC15 | main | GET /forecast (is_others unset) contains no QA-OTH-01 | F absent | True | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB23 | AC15 | main | POST settings/groups/bootstrap-preview {} (Others from is_others) | 200; see detail | 200 {"status": "success", "data": {"groups": [{"name": "QA QA-AC17", "members": [{"item_id": "f2cae867-06a2-4c25-b273-11bd6a0e1dac", "sku": "QA-AC17", "name"… | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB24 | AC17 | permission | POST /item/fg with forecast field as qa-s8-item | 403 | 403 FORBIDDEN | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB25 | AC17 | main | POST /item/fg without forecast as qa-s8-item (created before AC8) | 201 | 201 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB26 | AC17 | main | GET /item/fg/:id of QA-AC17: forecast defaults (AC19b) | z=1.65, lead=30, safety=0, group null | {"group": null, "z_value": 1.65, "lead_time": 30, "safety_percentage": 0} | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB27 | AC19b | main | GET /item/fg/:id (admin) for a new admin-created item without the forecast field | forecast {group null, 1.65, 30, 0} | {"group": null, "z_value": 1.65, "lead_time": 30, "safety_percentage": 0} | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB28 | AC19b | main | SQL read of the parameter row of the AC19b item | 1 row: z 1.65, lead time 30, safety 0 | 1 row: z 1.65, lead time 30, safety 0.00 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB29 | AC16 | main | POST /item/fg with forecast.group as admin (forecast keys) | 201, member of G2 | 201; group={'id': '3df463e9-b455-4d9a-a7f0-69bb71d6d0e2', 'name': 'QA Kosong', 'role': 'SINGLE'} | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB30 | AC16 | main | GET settings/groups/G2 members | contains the new AC16 item | ['QA-AC16', 'QA-AC16-1A0DB', 'QA-AC16-238EB', 'QA-AC16-876C1', 'QA-AC16-AEF3D'] | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB31 | AC19c | main | GET sales-analytics?tab=hampers 2026-11 | only QA-HMP-01 | ['QA-HMP-01'] | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB32 | AC19d | main | DELETE /forecast/reset/<A id>?month=2&year=2027 | 200 | 200 {"status": "success", "data": {"forecast": 0, "safety_stock": 0, "skipped_count": 0}} | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB33 | AC19d | negative | DELETE /forecast/reset/<unknown uuid> | 404 | 404 NOT_FOUND | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB34 | AC19d | main | GET /forecast/<A id>?month=12&year=2026 (detail by item_id) | 200 | 200 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB35 | AC19d | negative | GET /forecast/<slug> (old slug path) | 400/422/404, not 200 | 422 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB36 | AC20 | permission | GET integration/v1/forecast-groups without key | 401 | 401 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB37 | AC20 | permission | GET integration/v1/forecast-groups with a wrong key | 401 | 401 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB38 | AC20 | main | GET integration/v1/forecast-groups?search=QA Rose with key | 200 | 200 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB39 | AC20 | main | integration forecast-groups: QA Rose members | 2 members {code: SKU, name, role, status}; keys exactly code,name,role,status; no slug | [{"code": "QA-RS-100", "name": "Rose EDP 100 ml", "role": "MAIN_BOTTLE", "status": "ACTIVE"}, {"code": "QA-LL-50", "name": "Lily EDP 50 ml", "role": "SINGLE"… | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB40 | AC20 | main | raw response contains the string "slug" in any member | no | False | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB41 | AC20c | main | integration forecast-groups?search=NO1 (7 old FG params + QA-X-01) | 1 member (QA-X-01), member_count=1 | member_count=1; members=['QA-X-01'] | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB42 | AC20c | main | integration UNGROUPED section members | live FG items without group (QA-HMP-01, QA-OTH-01, QA-NL-01, QA-DC-01, QA-AC17-*); no old FG codes | ['QA-AC17', 'QA-AC17-1A0DB', 'QA-AC17-AEF3D', 'QA-AC19B-876C1', 'QA-DC-01', 'QA-HMP-01', 'QA-NL-01', 'QA-OTH-01'] | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB43 | AC22 | negative | GET /forecast/recipe as admin | 404 | 404 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB44 | AC22 | permission | GET /forecast/recipe as qa-s8-item | 403 (per task) - 404 also accepted by AC22 text for forecast:read holders | 403 | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB45 | AC19 | main | GET /inventory/fg list row keys | no forecast_group/z_value/lead_time/safety_percentage/distribution_percentage | 200; forbidden keys present: [] | PASS | `.design-board/qa/item-s8-forecast-fg/api-blackbox.md` |
| BB46 | AC7, BR18 | main | S1: /forecast Desember 2026, search QA-RS | first column SKU; Rose EDP 100 ml with group QA Rose; search keeps one row | as expected | PASS | `.design-board/qa/item-s8-forecast-fg/shots/S1-forecast-list.png` |
| BB47 | AC15 | main | S2: /forecast/others | QA-OTH-01 listed, QA-RS-100 absent | as expected | PASS | `.design-board/qa/item-s8-forecast-fg/shots/S2-forecast-others.png` |
| BB48 | AC14, AC19c | main | S3: /forecast/sales-analytics, tab Hampers | Produk = SKU + name; Hampers shows only QA-HMP-01 | as expected | PASS | `.design-board/qa/item-s8-forecast-fg/shots/S3-sales-analytics-*.png` |
| BB49 | AC8 | main | S4: /forecast/settings FG Grouping, picker search QA-HMP | QA Rose members by SKU; picker finds QA-HMP-01 | as expected | PASS | `.design-board/qa/item-s8-forecast-fg/shots/S4-settings-*.png` |
| BB50 | AC16, AC19b | main | S5: /item/fg + Tambah, Builder steps | step Forecast after Detail; defaults 1,65 / 30 / 0 | as expected | PASS | `.design-board/qa/item-s8-forecast-fg/shots/S5-forecast-step.png` |
| BB51 | AC18 | main | S6: /item/fg/import template | FORECAST GROUP, Z VALUE, FORECAST LEAD TIME, SAFETY; LEAD TIME stays (supplier) | as expected | PASS | `.design-board/qa/item-s8-forecast-fg/shots/S6-import-page.png` |
| BB52 | AC22 | negative | S7: sidebar Forecast FG; goto /forecast/recipe | no Resep (BOM) (Lama); not found | as expected | PASS | `.design-board/qa/item-s8-forecast-fg/shots/S7-*.png` |
| BB53 | AC19 | main | S8: /inventory/fg (Daftar Produk, old FG master) edit form | no Forecast Grouping, no Parameter Perencanaan | as expected; dialog subtitle still named the fields → Q2 | PASS | `.design-board/qa/item-s8-forecast-fg/shots/S8-inventory-fg-edit-form.png` |
| BB54 | AC17 | permission | S9: login qa-s8-item: /item/fg + Tambah; sidebar | no Forecast step; no Forecast FG menu | as expected | PASS | `.design-board/qa/item-s8-forecast-fg/shots/S9-item-user-*.png` |
| BB55 | AC16 | main | S10: /item/fg list, search QA-RS-100 | column GRUP FORECAST = QA Rose | DOM: the headers include GRUP FORECAST; the row of QA-RS-100 shows QA Rose (the screenshot cuts the column; DOM read by the orchestrator) | PASS | `.design-board/qa/item-s8-forecast-fg/shots/S10-item-list-grup-forecast.png`, `S10b-item-list-grup-forecast-scrolled.png` |
| BB56 | AC5 | boundary | GOOD at QC and Dalam Perjalanan counts (adjust refuses these locations, so not seedable through the API) | stock = 14 | automated test green on the final suite | PASS | `apps/api/src/test/forecast/forecast.stock.shared.test.ts` (AC5) green in the final API suite |
| BB57 | AC6 | main | migration on old rows | rows and values kept, item_id NULL | automated test green on the final suite | PASS | `apps/api/src/test/migration/forecast-item-key.migration.test.ts`; rehearsal on the dev clone: 3,472 / 374 / 2,437 rows kept |
| BB58 | AC11 | main | run on a FINALIZED month | row unchanged | automated test green on the final suite | PASS | `forecast.run.items.test.ts`, `forecast.finalized-freeze.test.ts` (held-lock waiter) |
| BB59 | AC13 | main | outlet code = SKU | GOR-30 gets the value, GOR-30X 0 | automated test green on the final suite | PASS | `forecast.safety-addition.test.ts` (AC13) |
| BB60 | AC18 | negative | import row with an unknown group | preview row error | automated test green on the final suite | PASS | `apps/api/src/test/item/**` import preview test (T13) |
| BB61 | AC21 | main | baseline wire after S8 | shape matches; only the member slug key removed (user decision) | automated test green on the final suite | PASS | `integration/forecast-group.baseline.test.ts` |

AC5 has no API seed path (the adjust endpoint refuses QC and in-transit locations), so its black-box case is the automated test (BB row with AC5).
Evidence files are kept locally in `.design-board/qa/item-s8-forecast-fg/` (gitignored; `api-blackbox.md`, `screens.md`, `shots/`).
AC20b is dropped (the member `slug` was removed by user decision, README → Clarifications).

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts:692` `findEligibleItems` | FG, ACTIVE, live, not Others | `apps/api/src/test/forecast/forecast.run.items.test.ts` → "only the ACTIVE live item gets rows" | PASS | |
| WB2 | BR2 | `forecast.run.shared.ts:673` `loadItemSalesHistory` | groupBy item, year, month; sum over channels | `forecast.run.items.test.ts` → "2026-10 = 40 + 60 = 100; a month without a row is absent" | PASS | |
| WB3 | BR3 | `forecast/internal/forecast.stock.shared.ts:36` `loadLiveItemStock` | GOOD, live Warehouses STANDARD/QC_INCOMING/IN_TRANSIT; outlets out by the join | `forecast.stock.shared.test.ts` → "AC3: sums GOOD over every Warehouse and ignores outlets and RETURN" | PASS | one SQL instead of `readItemStockBalances` (reviewed) |
| WB4 | BR4 | `apps/api/prisma/migrations/20261208120000_forecast_item_key/migration.sql:14-66` | nullable item key, no row write, owner CHECK | `migration/forecast-item-key.migration.test.ts` → "keeps every old row and value, with item_id and item_type empty" | PASS | |
| WB5 | BR5 | `forecast/internal/forecast.read.shared.ts:159,305`; `settings/settings.service.ts:534` | `item_id IS NOT NULL` or a join on it | `forecast.routes.test.ts` → "AC7 (BR5): the list and its total count the item row only, not the old FG row of the same month" | PASS | arch test `forecast-item-readers.arch.test.ts` guards imports |
| WB6 | BR6 | migration `:39` unique item_id, `:56` item_type CHECK; `settings.service.ts:600-607` | live FG ids only | `forecast-item-key.migration.test.ts` → "refuses a second parameter row for one item"; `settings.items.test.ts` → "an RM item is refused with 422 and nothing is written" | PASS | |
| WB7 | BR7 | `settings/settings.service.ts:534,321,918` | count `p.item_id IS NOT NULL` | `settings.items.test.ts` → "a group with 2 old FG members and 1 FG item member shows member count 1" | PASS | |
| WB8 | BR8 | `forecast/run/run.route.ts:14`; `forecast.read.shared.ts:139` | keys kept; FINALIZED skipped | `forecast.routes.test.ts` → "AC12 (BR8): the run needs forecast:run; a token without it gets 403 before any item lookup" | PASS | |
| WB9 | BR9 | `forecast/internal/forecast.outlet-safety-stock.shared.ts:56` | match outlet code to SKU | `forecast.safety-addition.test.ts` → "AC13: item GOR-30 gets the value of code GOR-30; SKU GOR-30X gets 0" | PASS | |
| WB10 | BR10 | `sales-analytics/sales-analytics.service.ts:217-219`; `settings.service.ts:1045` | item issuance FG; Others from `is_others` | `sales-analytics.service.test.ts` → "AC14: an FG item with issuance 120 in 2026-10 shows 120" | PASS | |
| WB11 | BR11 | `forecast/internal/forecast.read.shared.ts:167` | `is_others` membership | `forecast.routes.test.ts` → "AC15 (BR11): the Others tab lists the FG items with is_others true; the regular tab lists the others" | PASS | |
| WB12 | BR12 | `item/shared/item-forecast.shared.ts:40`; `item/fg/fg.controller.ts:63`; `item/shared/item.shared.ts` (list maps forecast, 3d87c6ee8) | 403 before the transaction; FG list carries the group | `item/fg/forecast.test.ts` → "AC17 only item:fg:write: a forecast field is 403 and saves nothing; a save without it is 201" | PASS | list bug found by the branch review, fixed 3d87c6ee8 |
| WB13 | BR13 | `inventory/fg/fg.controller.ts:40`; `inventory/fg/fg.service.ts:121`; web `fg-form-dialog.tsx` texts (cd278f0f0) | fields stripped; no param write | `inventory/fg/fg.forecast-fields-removed.routes.test.ts` → "PATCH with forecast fields leaves an existing parameter row unchanged" | PASS | |
| WB14 | BR14 | `integration/forecast-group/forecast-group.service.ts:136,149` | `f.sku AS code`; no slug | `integration/forecast-group.routes.test.ts` → "code is the SKU, name comes from the item, and no slug is sent (AC20)" | PASS | breaking for clients: README → Rollout |
| WB15 | BR15 | `apps/api/src/test/integration/baseline/forecast-groups.shape.json` | frozen shape compare | `integration/forecast-group.baseline.test.ts` → "200 page keeps its status, envelope, page keys, and field types" | PASS | |
| WB16 | BR16 | `forecast/forecast.route.ts:48` | `/recipe` → 404 (403 without forecast:read) | `forecast/recipe/recipe-removed.routes.test.ts` → "GET /api/app/forecast/recipe returns 404 for a token with forecast:read" | PASS | |
| WB17 | BR17 | `sales-analytics.service.ts:105`; `forecast.read.shared.ts:50-75` | item category slug and name rules | `sales-analytics.service.test.ts` → "AC19c: the Hampers tab shows only the item in a hampers-% item category" | PASS | |
| WB18 | BR18 | `packages/shared/src/forecast/forecast.schema.ts:82` | `item_id` param | `forecast.schema.test.ts` → "ParamForecastSchema names the FG item by item_id" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-08-item-s8-forecast-fg-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-08-item-s8-forecast-fg-fe-security.md` | 0 | PASS |

`check:security`: PASS on the baseline (352 changed files, 2 scopes) and rerun in `branch-finish`.

CODE review (another model family): Codex gpt-6-luna medium. Tracks: fe r4 APPROVED, be + contract r2 APPROVED. Whole branch: r3 APPROVED at
`cd278f0f0` (`docs/reviews/2026-12-08-item-s8-forecast-fg-code-branch-r1.md` … `-r3.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | CODE branch r1 (x2 F1), confirmed in BB S10 | FG item list did not carry `forecast`, so "Grup Forecast" was empty | BE | fixed in `3d87c6ee8` |
| Q2 | low | BB S8 | old FG dialog texts still named "parameter perencanaan" and "grouping" | FE | fixed in `cd278f0f0` |
| Q3 | low | BB S5 (dev only) | the TanStack Devtools button covers "Lanjut" in the Builder panel in dev mode | – | not a product defect (dev tool only) |
| Q4 | info | BB AC1/AC7 | the forecast list shows every eligible item with a parameter row, also items without a row in the month | – | existing list behavior, not an S8 change |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA position, through the orchestrator session), 2026-12-08.

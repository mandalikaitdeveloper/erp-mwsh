# QA: item stock S7g (daily sales import per outlet)

Date: 2026-12-06 · Branch: `feature/item-stock-outlet-sales` · Plan: [2026-12-06-item-stock-s7g-outlet-sales](../plans/2026-12-06-item-stock-s7g-outlet-sales.md)
Modules: [item stock](../modules/warehouse/item-stock/README.md), [transfer](../modules/warehouse/transfer/README.md)
Head commit: `5f99a3e11` (HEAD at launch). One code commit came after it: `f605c181e` (fe-fix2, the cancel refusal text, Q3), verified by its UI test and CODE fe r3 APPROVED; every other later commit is docs or a merge (QA final review r1 F1) · Team mode: team · QA holder: Mikael
Result: PASS (black box 96 rows: 93 PASS, 1 superseded (BB70), 1 covered by the S7f report (BB87), 1 N/A (BB90); browser 13 rows: 12 PASS, 1 FAIL at run (UI8) resolved by `f605c181e` with UI test evidence (Q3); white box 10 rows: 10 PASS; findings Q1 and Q2 resolved by the AC change `a58700440`, Q3 resolved by the fix `f605c181e`, all low) · Sign-off: Mikael (QA), 2026-12-06

Scope: plan T21 (black box), T22 (white box and security evidence), T23 (self-review). T24 is the orchestrator's sign-off. Black box AC164–AC176 and AB39–AB43, with the A38 and A43 rules. White box BR81 and BR88–BR96. Browser rows for the `ui.md` S7g delta.

Decisions after the orchestrator review (`a58700440`): Q1 and Q2 are resolved by the AC change. AB40-3 is covered by the S7f report. AB42-3 is N/A. QA re-evaluated BB15 and BB79 from the saved evidence. QA set BB70 (AC171-0b) to superseded.

<!-- Head commit: the last code commit that QA tested. The report commit is always a later commit (L384). -->

## Environment

- API: `http://localhost:3130` (`NODE_ENV=development`, rate limiter on, L190) · Worker: `apps/api/src/worker.ts` with the same env · Web: `http://localhost:3131` (scratch Vite config `.design-board/qa/item-stock-s7g/vite.qa.config.ts`, root `apps/web`, both `/api` proxies to 3130, `VITE_API_URL` empty)
- Database: `flamboyan_s7g_qa` (disposable). Dropped, migrated to HEAD, and seeded before the final run. Redis: port 6380, index 5 (flushed before the run). The other databases and the ports 3000 and 3001 were not used.
- Sheet sync: `FG_SHEET_SYNC_ENABLED` and `RM_SHEET_SYNC_ENABLED` set to `false` for the QA process (both were `true` in `apps/api/.env`).
- Date shift: real today is 2026-12-06 (Asia/Jakarta). The AC text uses 2026-12-07 as today, so every AC date shifts by −1 day: 2026-12-05 → 2026-12-04, 2026-12-06 → 2026-12-05, 2026-12-08 → 2026-12-07.
- Accounts per role (no password in this report): developer seed account for setup only (`apps/api/prisma/seed.ts`). QA roles created through the RBAC role API and the users API:
  - outlet reader: `outlet:item-stock:read` only (`qa-s7g-reader`)
  - sales admin: read + `outlet:item-stock:sales-import` (`qa-s7g-sales-1`, plus one account per black box group, `qa-s7g-<group>`)
  - second sales admin (foreign owner, AC174): read + import (`qa-s7g-sales-2`)
  - outlet adjuster: read + `outlet:item-stock:write` (`qa-s7g-adjuster`)
  - outlet transfer user: read + `outlet:item-stock:transfer` (`qa-s7g-transfer`)
- Tools: Bun scripts in `.design-board/qa/item-stock-s7g/scripts/` (`setup.ts`, `bb.ts`, `reset.sh`, probes), read-only `psql` (SELECT only), `redis-cli`, Orca browser in a split pane with two isolated profiles (reader, sales admin).
- Data mapping (AC name → QA record, L447, seeded per AC group through product APIs): `OTL-TP` → `QA164-TP` (AC164, AC172, AC176), `QA166-TP` (AC166), `QA167-TP` (AC167 and the AC173 import), `QA168-TP` (AC168), `QA169-TP` (AC169), `QA170-TP` (AC170), `QA171-TP` (AC171, AB39), `QA174-TP` (AC174, integration), `QA175-TP` (AC175 and browser rows), `QA40-TP` (AB40, AB42), `QA43-TP` (AB43). `OTL-GC` → `QA164-GC`, `QA166-GC`, `QA168-GC`, `QA169-GC`, `QA170-GC`. Items `GOR-30` and `ABC-10` (FG) and `GB-2` (RM) created through the item API. Warehouse for `outlet_warehouses`: `gfg-bdg`. Balances seeded with `POST /api/app/warehouse/item-stock/outlet/adjust` (IN). The RETURN of AC173 is the import of AC167 (`QA167-TP`), with a Retur draft through `POST /api/app/warehouse/transfer`. The integration client `qa_s7g_pos` manages `QA174-TP` and `QA176-TP`.
- Cases with one-owner or one-session limits: AC171 ran with two owners (allowed by the Environment). See Findings Q2 (resolved).
- Evidence: `.design-board/qa/item-stock-s7g/` (gitignored): `raw/assertions-bb-all.json` (94 rows, run 4), `raw/assertions.json` (5 assertions for BB95 and BB96, run 5), `raw/assertions-setup.json` (52 setup checks), `raw/assertions-browser.json` (13 rows), `raw/*.json` response excerpts, `logs/` (API, worker, web, runs), `screenshots/` (14 files).
- Limitation: the QA database had no `fg_stocks` rows for any outlet (see AC176-1b). The AC176 old-row check therefore compares the whole `fg_stocks` table (md5 of 493 rows), not outlet rows.
- Incident (environment, not a product defect): in the first browser session the QA web process sent browser and server requests to `http://localhost:3000`, the user's dev API. The cause is the default origin in `apps/web/src/lib/ssr.ts` (`http://localhost:3000` when `API_URL` or `VITE_API_URL` is unset). The effects: about three failed login attempts for the QA reader account (`Invalid credentials`) and some page loads. QA made no create or post calls to that server. The user should check that server's login-failure records for the QA reader account. The QA web server was restarted with `VITE_API_URL=""` and `API_URL=http://localhost:3130`. The later browser checks reached 3130 (confirmed in the QA API log).
- Run 5 (AC174 rows BB95 and BB96): the API and the worker were started again on the same database and Redis index, with the same environment as above, and stopped after the run. Logs: `logs/api-3.log`, `logs/worker-3.log`. Script: `scripts/ac174-extra.ts`.
- Orchestrator note: the orchestrator spec for this QA run omitted `API_URL` and `VITE_API_URL`, which caused this incident (L053, folded into `frontend-testing`); the orchestrator records it.
- Worker note: the first QA worker ran for about one minute with the sheet sync enabled (before the restart with sync off). Its log showed only queue registrations; that log was overwritten by the restart.

## Black box

Each row is one Expected clause (L379). Steps are per AC group. Type: keyword rule on the clause text (main, negative, boundary, permission, race). All rows come from `raw/assertions-bb-all.json`, run 4 (clean database), except BB95 and BB96: they come from `raw/assertions.json`, run 5 (API only, same database after run 4). Earlier runs were discarded: they reused state from earlier runs and hit the login rate limit.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC164 | main | Setup OTL-TP GOOD 10 and OTL-GC GOOD 5 (QA164). Preview, execute, read balances, card, activity. | {"status": 200, "valid": 2, "error": 0} | {"status": 200, "valid": 2, "error": 0} | PASS | raw/ac164-preview.json, raw/ac164-status.json, raw/ac164-card-tp.json, raw/ac176-list.json; `AC164-1` |
| BB2 | AC164 | main | Setup OTL-TP GOOD 10 and OTL-GC GOOD 5 (QA164). Preview, execute, read balances, card, activity. | 202 | 202 | PASS | raw/ac164-preview.json, raw/ac164-status.json, raw/ac164-card-tp.json, raw/ac176-list.json; `AC164-2` |
| BB3 | AC164 | main | Setup OTL-TP GOOD 10 and OTL-GC GOOD 5 (QA164). Preview, execute, read balances, card, activity. | DONE | DONE | PASS | raw/ac164-preview.json, raw/ac164-status.json, raw/ac164-card-tp.json, raw/ac176-list.json; `AC164-2b` |
| BB4 | AC164 | main | Setup OTL-TP GOOD 10 and OTL-GC GOOD 5 (QA164). Preview, execute, read balances, card, activity. | 7 | 7 | PASS | raw/ac164-preview.json, raw/ac164-status.json, raw/ac164-card-tp.json, raw/ac176-list.json; `AC164-3` |
| BB5 | AC164 | main | Setup OTL-TP GOOD 10 and OTL-GC GOOD 5 (QA164). Preview, execute, read balances, card, activity. | 3 | 3 | PASS | raw/ac164-preview.json, raw/ac164-status.json, raw/ac164-card-tp.json, raw/ac176-list.json; `AC164-4` |
| BB6 | AC164 | main | Setup OTL-TP GOOD 10 and OTL-GC GOOD 5 (QA164). Preview, execute, read balances, card, activity. | {"count": 2, "groups": 1} | {"count": 2, "groups": 1} | PASS | raw/ac164-preview.json, raw/ac164-status.json, raw/ac164-card-tp.json, raw/ac176-list.json; `AC164-5` |
| BB7 | AC164 | main | Setup OTL-TP GOOD 10 and OTL-GC GOOD 5 (QA164). Preview, execute, read balances, card, activity. | 2026-12-06 | 2026-12-06 | PASS | raw/ac164-preview.json, raw/ac164-status.json, raw/ac164-card-tp.json, raw/ac176-list.json; `AC164-6` |
| BB8 | AC164 | main | Setup OTL-TP GOOD 10 and OTL-GC GOOD 5 (QA164). Preview, execute, read balances, card, activity. | {"rows": 1, "out_qty": 3, "in_qty": 0, "sales_date": "2026-12-04"} | {"rows": 1, "out_qty": 3, "in_qty": 0, "sales_date": "2026-12-04"} | PASS | raw/ac164-preview.json, raw/ac164-status.json, raw/ac164-card-tp.json, raw/ac176-list.json; `AC164-7` |
| BB9 | AC176 | negative | Snapshot fg_stocks, JSON storage, safety stock before the import. Read Riwayat. Old upload with quantity -1. | 493\|6b5a42a5186749154b02c726241a9209 | 493\|6b5a42a5186749154b02c726241a9209 | PASS | raw/ac176-list.json, raw/ac176-old-upload.json; `AC176-1` |
| BB10 | AC176 | boundary | Snapshot fg_stocks, JSON storage, safety stock before the import. Read Riwayat. Old upload with quantity -1. | 0 | 0 | PASS | raw/ac176-list.json, raw/ac176-old-upload.json; `AC176-1b` |
| BB11 | AC176 | negative | Snapshot fg_stocks, JSON storage, safety stock before the import. Read Riwayat. Old upload with quantity -1. | 53080fb2981c42d9f9847d5a1d2361a9ef1836fe305c9ecee0e88f433b5f5f79 files=2 | 53080fb2981c42d9f9847d5a1d2361a9ef1836fe305c9ecee0e88f433b5f5f79 files=2 | PASS | raw/ac176-list.json, raw/ac176-old-upload.json; `AC176-2` |
| BB12 | AC176 | main | Snapshot fg_stocks, JSON storage, safety stock before the import. Read Riwayat. Old upload with quantity -1. | {"status":"success","data":{"month":12,"year":2026,"service_level":80,"z_value":0.8416212335729143,"weeks":[{"start":"2026-11-30","end":"... | {"status":"success","data":{"month":12,"year":2026,"service_level":80,"z_value":0.8416212335729143,"weeks":[{"start":"2026-11-30","end":"... | PASS | raw/ac176-list.json, raw/ac176-old-upload.json; `AC176-3` |
| BB13 | AC176 | main | Snapshot fg_stocks, JSON storage, safety stock before the import. Read Riwayat. Old upload with quantity -1. | {"sales_date": "2026-12-04", "outlet_count": 2, "line_count": 2, "sales_qty": 5, "customer_return_qty": 0, "status": "POSTED", "created_b... | {"sales_date": "2026-12-04", "outlet_count": 2, "line_count": 2, "sales_qty": 5, "customer_return_qty": 0, "status": "POSTED", "created_b... | PASS | raw/ac176-list.json, raw/ac176-old-upload.json; `AC176-4` |
| BB14 | AC176 | negative | Snapshot fg_stocks, JSON storage, safety stock before the import. Read Riwayat. Old upload with quantity -1. | 4xx | 4xx | PASS | raw/ac176-list.json, raw/ac176-old-upload.json; `AC176-5` |
| BB15 | AC164 | main | Setup OTL-TP GOOD 10 and OTL-GC GOOD 5 (QA164). Preview, execute, read balances, card, activity. | 3 (AC174 at `a58700440`: preview, execute, posting) | 3 | PASS (re-evaluated, Q1) | raw/ac164-preview.json, raw/ac164-status.json, raw/ac164-card-tp.json, raw/ac176-list.json; `AC164-8` |
| BB16 | AC172 | main | Cancel the AC164 import with a reason; cancel again; post a new file for the same date. | {"status": 200, "state": "CANCELLED"} | {"status": 200, "state": "CANCELLED"} | PASS | raw/assertions-bb-all.json; `AC172-1` |
| BB17 | AC172 | main | Cancel the AC164 import with a reason; cancel again; post a new file for the same date. | 10 | 10 | PASS | raw/assertions-bb-all.json; `AC172-2` |
| BB18 | AC172 | main | Cancel the AC164 import with a reason; cancel again; post a new file for the same date. | 5 | 5 | PASS | raw/assertions-bb-all.json; `AC172-3` |
| BB19 | AC172 | main | Cancel the AC164 import with a reason; cancel again; post a new file for the same date. | 2 | 2 | PASS | raw/assertions-bb-all.json; `AC172-4` |
| BB20 | AC172 | main | Cancel the AC164 import with a reason; cancel again; post a new file for the same date. | CANCELLED | CANCELLED | PASS | raw/assertions-bb-all.json; `AC172-5` |
| BB21 | AC172 | negative | Cancel the AC164 import with a reason; cancel again; post a new file for the same date. | {"status": 409, "code": "SALES_IMPORT_CANCELLED"} | {"status": 409, "code": "SALES_IMPORT_CANCELLED"} | PASS | raw/assertions-bb-all.json; `AC172-6` |
| BB22 | AC172 | main | Cancel the AC164 import with a reason; cancel again; post a new file for the same date. | DONE | DONE | PASS | raw/assertions-bb-all.json; `AC172-7` |
| BB23 | AC172 | main | Cancel the AC164 import with a reason; cancel again; post a new file for the same date. | 9 | 9 | PASS | raw/assertions-bb-all.json; `AC172-8` |
| BB24 | AC165 | negative | Preview a future date, a semicolon header, a header without QTY, and today. | {"status": 400, "code": "STOCK_DATE_INVALID"} | {"status": 400, "code": "STOCK_DATE_INVALID"} | PASS | raw/ac165-noqty.json; `AC165-1` |
| BB25 | AC165 | negative | Preview a future date, a semicolon header, a header without QTY, and today. | 2 | 2 | PASS | raw/ac165-noqty.json; `AC165-2` |
| BB26 | AC165 | boundary | Preview a future date, a semicolon header, a header without QTY, and today. | 200 | 200 | PASS | raw/ac165-noqty.json; `AC165-B` |
| BB27 | AC165 | main | Preview a future date, a semicolon header, a header without QTY, and today. | {"status": 200, "valid": 1} | {"status": 200, "valid": 1} | PASS | raw/ac165-noqty.json; `AC165-3` |
| BB28 | AC165 | negative | Preview a future date, a semicolon header, a header without QTY, and today. | {"status": 400, "names": "QTY"} | {"status": 400, "names": "QTY"} | PASS | raw/ac165-noqty.json; `AC165-4` |
| BB29 | A38 | main | GET the template. | OUTLET,SKU,QTY | OUTLET,SKU,QTY | PASS | raw/assertions-bb-all.json; `A38-1` |
| BB30 | AC166 | negative | Preview 5 error rows; then a zero row with a valid row; then only a zero row. Execute each. | 5 | 5 | PASS | raw/assertions-bb-all.json; `AC166-1` |
| BB31 | AC166 | negative | Preview 5 error rows; then a zero row with a valid row; then only a zero row. Execute each. | {"status": 400, "code": "SALES_IMPORT_HAS_ERRORS"} | {"status": 400, "code": "SALES_IMPORT_HAS_ERRORS"} | PASS | raw/assertions-bb-all.json; `AC166-2` |
| BB32 | AC166 | negative | Preview 5 error rows; then a zero row with a valid row; then only a zero row. Execute each. | [10, 5] | [10, 5] | PASS | raw/assertions-bb-all.json; `AC166-3` |
| BB33 | AC166 | boundary | Preview 5 error rows; then a zero row with a valid row; then only a zero row. Execute each. | {"error": 0, "valid": 1, "skipped": 1} | {"error": 0, "valid": 1, "skipped": 1} | PASS | raw/assertions-bb-all.json; `AC166-4` |
| BB34 | AC166 | main | Preview 5 error rows; then a zero row with a valid row; then only a zero row. Execute each. | {"state": "DONE", "gc": 4} | {"state": "DONE", "gc": 4} | PASS | raw/assertions-bb-all.json; `AC166-5` |
| BB35 | AC166 | boundary | Preview 5 error rows; then a zero row with a valid row; then only a zero row. Execute each. | 1 | 1 | PASS | raw/assertions-bb-all.json; `AC166-6` |
| BB36 | AC166 | boundary | Preview 5 error rows; then a zero row with a valid row; then only a zero row. Execute each. | 10 | 10 | PASS | raw/assertions-bb-all.json; `AC166-7` |
| BB37 | AC166 | boundary | Preview 5 error rows; then a zero row with a valid row; then only a zero row. Execute each. | {"valid": 0, "skipped": 1} | {"valid": 0, "skipped": 1} | PASS | raw/assertions-bb-all.json; `AC166-8` |
| BB38 | AC166 | boundary | Preview 5 error rows; then a zero row with a valid row; then only a zero row. Execute each. | {"status": 400, "code": "SALES_IMPORT_EMPTY"} | {"status": 400, "code": "SALES_IMPORT_EMPTY"} | PASS | raw/assertions-bb-all.json; `AC166-9` |
| BB39 | AC166 | boundary | Preview 5 error rows; then a zero row with a valid row; then only a zero row. Execute each. | 0 | 0 | PASS | raw/assertions-bb-all.json; `AC166-10` |
| BB40 | AC167 | main | Preview and execute rows -2 (GOR-30) and 4 (ABC-10) at QA167-TP; read balances and card. | DONE | DONE | PASS | raw/ac167-preview.json, raw/ac167-card-return.json; `AC167-1` |
| BB41 | AC167 | main | Preview and execute rows -2 (GOR-30) and 4 (ABC-10) at QA167-TP; read balances and card. | 10 | 10 | PASS | raw/ac167-preview.json, raw/ac167-card-return.json; `AC167-2` |
| BB42 | AC167 | main | Preview and execute rows -2 (GOR-30) and 4 (ABC-10) at QA167-TP; read balances and card. | 2 | 2 | PASS | raw/ac167-preview.json, raw/ac167-card-return.json; `AC167-3` |
| BB43 | AC167 | main | Preview and execute rows -2 (GOR-30) and 4 (ABC-10) at QA167-TP; read balances and card. | 0 | 0 | PASS | raw/ac167-preview.json, raw/ac167-card-return.json; `AC167-4` |
| BB44 | AC167 | main | Preview and execute rows -2 (GOR-30) and 4 (ABC-10) at QA167-TP; read balances and card. | {"in_qty": 2, "sales_date": "2026-12-04"} | {"in_qty": 2, "sales_date": "2026-12-04"} | PASS | raw/ac167-preview.json, raw/ac167-card-return.json; `AC167-5` |
| BB45 | AC173 | main | Retur draft from QA167-TP reserving RETURN 2; cancel the AC167 import; cancel with empty reason. | 201 | 201 | PASS | raw/ac173-draft.json, raw/ac173-cancel-refused.json; `AC173-0` |
| BB46 | AC173 | main | Retur draft from QA167-TP reserving RETURN 2; cancel the AC167 import; cancel with empty reason. | {"qty": 2, "reserved": 2} | {"qty": 2, "reserved": 2} | PASS | raw/ac173-draft.json, raw/ac173-cancel-refused.json; `AC173-0b` |
| BB47 | AC173 | negative | Retur draft from QA167-TP reserving RETURN 2; cancel the AC167 import; cancel with empty reason. | {"status": 400, "code": "STOCK_INSUFFICIENT"} | {"status": 400, "code": "STOCK_INSUFFICIENT"} | PASS | raw/ac173-draft.json, raw/ac173-cancel-refused.json; `AC173-1` |
| BB48 | AC173 | negative | Retur draft from QA167-TP reserving RETURN 2; cancel the AC167 import; cancel with empty reason. | [10, 2] | [10, 2] | PASS | raw/ac173-draft.json, raw/ac173-cancel-refused.json; `AC173-2` |
| BB49 | AC173 | negative | Retur draft from QA167-TP reserving RETURN 2; cancel the AC167 import; cancel with empty reason. | POSTED | POSTED | PASS | raw/ac173-draft.json, raw/ac173-cancel-refused.json; `AC173-2b` |
| BB50 | AC173 | boundary | Retur draft from QA167-TP reserving RETURN 2; cancel the AC167 import; cancel with empty reason. | 422 | 422 | PASS | raw/ac173-draft.json, raw/ac173-cancel-refused.json; `AC173-3` |
| BB51 | AC173 | negative | Retur draft from QA167-TP reserving RETURN 2; cancel the AC167 import; cancel with empty reason. | 422 | 422 | PASS | raw/ac173-draft.json, raw/ac173-cancel-refused.json; `AC173-3b` |
| BB52 | AC168 | main | Preview a row above GOOD on hand (QA168-TP); execute; read balances. | {"result": "ERROR", "good_qty": 2} | {"result": "ERROR", "good_qty": 2} | PASS | raw/assertions-bb-all.json; `AC168-1` |
| BB53 | AC168 | negative | Preview a row above GOOD on hand (QA168-TP); execute; read balances. | {"status": 400, "code": "SALES_IMPORT_HAS_ERRORS"} | {"status": 400, "code": "SALES_IMPORT_HAS_ERRORS"} | PASS | raw/assertions-bb-all.json; `AC168-2` |
| BB54 | AC168 | negative | Preview a row above GOOD on hand (QA168-TP); execute; read balances. | [2, 5] | [2, 5] | PASS | raw/assertions-bb-all.json; `AC168-3` |
| BB55 | AC169 | negative | Preview passes; adjust OUT 3 at QA169-TP; execute; read status and balances. | 0 | 0 | PASS | raw/ac169-preview.json, raw/ac169-status.json; `AC169-0` |
| BB56 | AC169 | main | Preview passes; adjust OUT 3 at QA169-TP; execute; read status and balances. | true | true | PASS | raw/ac169-preview.json, raw/ac169-status.json; `AC169-0b` |
| BB57 | AC169 | negative | Preview passes; adjust OUT 3 at QA169-TP; execute; read status and balances. | FAILED | FAILED | PASS | raw/ac169-preview.json, raw/ac169-status.json; `AC169-1` |
| BB58 | AC169 | negative | Preview passes; adjust OUT 3 at QA169-TP; execute; read status and balances. | true | true | PASS | raw/ac169-preview.json, raw/ac169-status.json; `AC169-2` |
| BB59 | AC169 | negative | Preview passes; adjust OUT 3 at QA169-TP; execute; read status and balances. | 2 | 2 | PASS | raw/ac169-preview.json, raw/ac169-status.json; `AC169-3` |
| BB60 | AC169 | negative | Preview passes; adjust OUT 3 at QA169-TP; execute; read status and balances. | 5 | 5 | PASS | raw/ac169-preview.json, raw/ac169-status.json; `AC169-4` |
| BB61 | AC170 | main | Post a file at 2026-12-04 (AC 12-05) for OTL-TP; refuse a second file with OTL-TP; post GC-only and next-day files. | DONE | DONE | PASS | raw/assertions-bb-all.json; `AC170-0` |
| BB62 | AC170 | negative | Post a file at 2026-12-04 (AC 12-05) for OTL-TP; refuse a second file with OTL-TP; post GC-only and next-day files. | {"tpRow": "ERROR", "execute": 400} | {"tpRow": "ERROR", "execute": 400} | PASS | raw/assertions-bb-all.json; `AC170-1` |
| BB63 | AC170 | negative | Post a file at 2026-12-04 (AC 12-05) for OTL-TP; refuse a second file with OTL-TP; post GC-only and next-day files. | DONE | DONE | PASS | raw/assertions-bb-all.json; `AC170-2` |
| BB64 | AC170 | main | Post a file at 2026-12-04 (AC 12-05) for OTL-TP; refuse a second file with OTL-TP; post GC-only and next-day files. | DONE | DONE | PASS | raw/assertions-bb-all.json; `AC170-3` |
| BB65 | AC170 | main | Post a file at 2026-12-04 (AC 12-05) for OTL-TP; refuse a second file with OTL-TP; post GC-only and next-day files. | [8, 4] | [8, 4] | PASS | raw/assertions-bb-all.json; `AC170-4` |
| BB66 | AC171 | race | Two owners preview QA171-TP at one date; execute at once. One owner re-previews to test AC171-0b. | true | true | PASS | raw/ac171-states.json; `AC171-0` |
| BB67 | AC171 | race | Two owners preview QA171-TP at one date; execute at once. One owner re-previews to test AC171-0b. | ["DONE", "FAILED"] | ["DONE", "FAILED"] | PASS | raw/ac171-states.json; `AC171-1` |
| BB68 | AC171 | race | Two owners preview QA171-TP at one date; execute at once. One owner re-previews to test AC171-0b. | SALES_IMPORT_DUPLICATE | SALES_IMPORT_DUPLICATE | PASS | raw/ac171-states.json; `AC171-2` |
| BB69 | AC171 | race | Two owners preview QA171-TP at one date; execute at once. One owner re-previews to test AC171-0b. | 7 | 7 | PASS | raw/ac171-states.json; `AC171-3` |
| BB70 | AC171 | race | Two owners preview QA171-TP at one date; execute at once. One owner re-previews to test AC171-0b. | 200 (AC171 at `a58700440`: two users) | 404 (one user; the second preview replaces the first) | SUPERSEDED (AC171-0b, Q2) | raw/ac171-states.json; `AC171-0b` |
| BB71 | AB39 | race | One import executed twice in parallel and once more. | {"codes": [202, 202, 202], "movements": 1, "state": "DONE"} | {"codes": [202, 202, 202], "movements": 1, "state": "DONE"} | PASS | raw/assertions-bb-all.json; `AB39-1` |
| BB72 | AB39 | race | One import executed twice in parallel and once more. | 6 | 6 | PASS | raw/assertions-bb-all.json; `AB39-2` |
| BB73 | AC174 | permission | Calls without token, with the read-only account, with another owner's id; activity counts; integration client on QA174-TP. | [401, 401, 401, 401, 401, 401, 401, 401, 401] | [401, 401, 401, 401, 401, 401, 401, 401, 401] | PASS | raw/ac174-integration.json; `AC174-1` |
| BB74 | AC174 | permission | Calls without token, with the read-only account, with another owner's id; activity counts; integration client on QA174-TP. | [403, 403, 403, 403] | [403, 403, 403, 403] | PASS | raw/ac174-integration.json; `AC174-2` |
| BB75 | AC174 | permission | Calls without token, with the read-only account, with another owner's id; activity counts; integration client on QA174-TP. | 404 | 404 | PASS | raw/ac174-integration.json; `AC174-3` |
| BB76 | AC174 | permission | Calls without token, with the read-only account, with another owner's id; activity counts; integration client on QA174-TP. | 404 | 404 | PASS | raw/ac174-integration.json; `AC174-3b` |
| BB77 | AC174 | permission | Calls without token, with the read-only account, with another owner's id; activity counts; integration client on QA174-TP. | 404 | 404 | PASS | raw/ac174-integration.json; `AC174-3c` |
| BB78 | AC174 | main | Calls without token, with the read-only account, with another owner's id; activity counts; integration client on QA174-TP. | 1 | 1 | PASS | raw/ac174-integration.json; `AC174-4` |
| BB79 | AC174 | main | Calls without token, with the read-only account, with another owner's id; activity counts; integration client on QA174-TP. | 2 (AC174 at `a58700440`: execute plus posting) | 2 | PASS (re-evaluated, Q1) | raw/ac174-integration.json; `AC174-5` |
| BB80 | AC174 | main | Calls without token, with the read-only account, with another owner's id; activity counts; integration client on QA174-TP. | 1 | 1 | PASS | raw/ac174-integration.json; `AC174-6` |
| BB81 | AC174 | main | Calls without token, with the read-only account, with another owner's id; activity counts; integration client on QA174-TP. | 201 | 201 | PASS | raw/ac174-integration.json; `AC174-7` |
| BB82 | AC174 | main | Calls without token, with the read-only account, with another owner's id; activity counts; integration client on QA174-TP. | {"state": "DONE", "good": 8} | {"state": "DONE", "good": 8} | PASS | raw/ac174-integration.json; `AC174-8` |
| BB83 | AC175 | boundary | Twelve preview requests from one account. | {"limitedFrom": 11} | {"limitedFrom": 11} | PASS | raw/ac175-codes.json; `AC175-1` |
| BB84 | AC175 | boundary | Twelve preview requests from one account. | text | text | PASS | raw/ac175-codes.json; `AC175-2` |
| BB85 | AB40 | negative | Import a negative row at QA40-TP; read balances and the history. | {"state": "DONE", "good": 10, "ret": 2} | {"state": "DONE", "good": 10, "ret": 2} | PASS | raw/assertions-bb-all.json; `AB40-1` |
| BB86 | AB40 | main | Import a negative row at QA40-TP; read balances and the history. | {"created_by": "qa-s7g-ab40@qa.local", "sales_date": "2026-12-04"} | {"created_by": "qa-s7g-ab40@qa.local", "sales_date": "2026-12-04"} | PASS | raw/assertions-bb-all.json; `AB40-2` |
| BB87 | AB40 | main | Import a negative row at QA40-TP; read balances and the history. | covered by the S7f report (BR78) | covered by `docs/qa/2026-12-05-item-stock-s7f.md`, rows BB-AB35-1, BB-AB35-2, BB-AC150; no S7g change | COVERED | docs/qa/2026-12-05-item-stock-s7f.md; `AB40-3` |
| BB88 | AB42 | negative | Preview cells that start with =, +, and -. | {"result": "ERROR", "sku": "=HYPERLINK(\"http://x\")"} | {"result": "ERROR", "sku": "=HYPERLINK(\"http://x\")"} | PASS | raw/probe-171-165-42.json (probe), raw/assertions-bb-all.json; `AB42-1` |
| BB89 | AB42 | negative | Preview cells that start with =, +, and -. | {"qty": -1, "outlet_text": "+QA40-TP"} | {"qty": -1, "outlet_text": "+QA40-TP"} | PASS | raw/probe-171-165-42.json (probe), raw/assertions-bb-all.json; `AB42-2` |
| BB90 | AB42 | negative | Preview cells that start with =, +, and -. | CSV output of the error list (N/A) | no CSV output in S7g; the only CSV is the header-only template (A38) | N/A | raw/probe-171-165-42.json (probe), raw/assertions-bb-all.json; `AB42-3` |
| BB91 | AB43 | boundary | Preview a 5 MiB + 1 byte file; 10,000 rows; 10,001 rows; one rate burst. | 413 | 413 | PASS | raw/ab43-10001.json; `AB43-1` |
| BB92 | AB43 | boundary | Preview a 5 MiB + 1 byte file; 10,000 rows; 10,001 rows; one rate burst. | {"status": 200, "error": 10000} | {"status": 200, "error": 10000} | PASS | raw/ab43-10001.json; `AB43-2` |
| BB93 | AB43 | boundary | Preview a 5 MiB + 1 byte file; 10,000 rows; 10,001 rows; one rate burst. | {"status": 413, "code": "PAYLOAD_TOO_LARGE"} | {"status": 413, "code": "PAYLOAD_TOO_LARGE"} | PASS | raw/ab43-10001.json; `AB43-3` |
| BB94 | AB43 | boundary | Preview a 5 MiB + 1 byte file; 10,000 rows; 10,001 rows; one rate burst. | covered by AC175 | covered by AC175 | PASS (AC175-1) | see AC175-1 |
| BB95 | AC174 | main | Run 5 (API only). Preview QA174-TP GOR-30 1 for 2026-12-05 (QA174-TP has a posted import on 2026-12-04, AC170). Execute and wait for DONE. Count the owner's activity rows, execute the same `import_id` again, count again, read status. | 202 with state DONE; 0 activity rows added | 202 with state DONE; 0 activity rows added | PASS | raw/ac174-repeat-execute.json, raw/assertions.json; `AC174-R1-1`, `AC174-R1-2` |
| BB96 | AC174 | negative | Run 5 (API only). AC169 recipe at QA169-TP GOR-30: preview 1 at GOOD 1, adjust OUT 1 with the adjuster account, execute, wait for FAILED. Count the owner's activity rows from after the preview. | FAILED; only the execute row (`Queued item stock sales import <id>`); 0 `Posted` rows | FAILED (`STOCK_INSUFFICIENT`); only `Queued item stock sales import a2e5b93d-8dc7-4d07-bff9-ae12480a481a`; 0 `Posted` rows | PASS | raw/ac174-failed-activity.json, raw/assertions.json; `AC174-R2-1`, `AC174-R2-2`, `AC174-R2-3` |

Notes on the black box rows:

1. AB43-4 has no separate assertion. It states that the same preview limit applies; AC175-1 proves it. The 91 PASS count includes AB43-4 as a cross-reference, so 90 rows are PASS by their own assertion.
2. AB40-3 is COVERED, not run in this pass. It needs the Retur send, Warehouse receipt, and LOSS resolution (BR78). The S7f QA report tests this chain (rows BB-AB35-1, BB-AB35-2, BB-AC150). S7g changed no transfer API or service file. The only S7g file under the outlet transfer tab is `apps/web/src/features/warehouse/item-stock/outlet/components/outlet-transfer-tab.tsx` (shared FilterSelect refactor, `0695512a3`). The web `test:ui` run in the baseline (4,581 pass) and the CODE fe review r1 and r2 (APPROVED) cover that file. AB42-3 is N/A. S7g writes no CSV except the header-only template (A38). The screen was not checked for a CSV download, so the ADR 0024 escaping rests on the service test (the AB42 cell rows above are PASS).
7. AC174 (`a58700440`) also says a repeated execute adds no activity row, and a FAILED import has only the execute row. Rows BB95 and BB96 check both clauses (run 5, API only, `scripts/ac174-extra.ts`). The AB39 section checks movements and state only.
8. BB79 (AC174-5) reads the activity count right after the execute answer and before `waitDone`. The worker row was already in the count, so the value is 2. A slower worker would show 1 in this read. The PASS on BB79 rests on this read. A later run that waits for DONE before the read would be more exact.
3. AC176-1b passes only because the QA database has no outlet rows in `fg_stocks`. See the Limitation in the Environment.
4. AC174 and the 401 rows use the 9 S7g endpoints. Preview and execute are checked with the owner, the reader, and a foreign owner.
5. AB43-3: the row limit answers 413 `PAYLOAD_TOO_LARGE`, the S7d code (`import-messages.shared.ts`: "Maksimal 5 MB dan 10.000 baris"). The plan draft wrote 400; the product matches S7d and `api.md` (file rules → S7d codes). Recorded as PASS on the product contract.
6. A43 (0 valid rows): AC166-8 to AC166-10 (preview 0 valid, execute 400 `SALES_IMPORT_EMPTY`, no import).
9. BB95 first ran with sales date 2026-12-04. The preview answered `ERROR` for that date: `Outlet ini sudah diimpor untuk tanggal 2026-12-04` (AC170). The final run uses 2026-12-05. The refused attempt wrote no import and is not a row. In BB95, the worker added one `Posted` row before the first count (`raw/ac174-repeat-execute.json`).

## Browser (Orca browser, `ui.md` S7g delta)

Screenshots are in `.design-board/qa/item-stock-s7g/screenshots/` (the folder is gitignored). Each row checks the screen named in the table.

| ID | AC | Check | Result | Evidence |
|---|---|---|---|---|
| UI1 | AC165, A40 | tab Impor Penjualan lists imports; reader sees no primary Impor Penjualan action | PASS | screenshots/01-reader-tab-rows.png, 03-admin-tab-primary.png |
| UI2 | AC176 | empty state of the list shows 'Tidak ada impor yang cocok. Ubah filter.' | PASS | screenshots/02-empty-state.png |
| UI3 | AC165 | wizard step 1 refuses a sales date after today with the field message | PASS | screenshots/04-wizard-step1-future-date.png |
| UI4 | AC166, AC168 | step 2 shows the error Alert (5 rows), the Hanya error switch, and Jalankan Import disabled | PASS | screenshots/05-step2-error-rows.png |
| UI5 | A43 | step 2 warns when no row posts (all QTY 0) | PASS | screenshots/06-step2-zero-valid-warning.png |
| UI6 | AC164 | step 4 text 'Impor ... diposting: 1 baris, 1 outlet.' and link Lihat Impor | PASS | screenshots/07-step4-success.png |
| UI7 | AC164, AC176 | import page shows lines (paged) and the action Batalkan Impor for the admin | PASS | screenshots/08-import-page-lines-cancel-button.png |
| UI8 | AC173 | cancel dialog needs a reason; the refusal Alert shows the exact ui.md text 'Tidak bisa dibatalkan: Penyimpanan Return di outlet sudah dipakai (Sisa: {n}).' | FAIL at run, fixed f605c181e, re-verified by UI test | screenshots/09-cancel-refused-return.png (old server text, kept as evidence of the old text); Q3 |
| UI9 | AC172 | cancelled import shows status DIBATALKAN with the reason, no cancel action | PASS | screenshots/10-cancelled-import-status.png (text is upper case by CSS) |
| UI10 | AC164 | Kartu Stok row shows Penjualan outlet with the sales date reference and a link to the import | PASS | screenshots/11-kartu-stok-sales-reference.png |
| UI11 | AC167 | Kartu Stok RETURN row shows Retur pelanggan outlet with the sales date reference | PASS | screenshots/12-kartu-stok-return-sales-reference.png |
| UI12 | AC169 | step 4 failure text after a stock change between preview and execute (reproduced in the browser) | PASS | screenshots/13-step4-failure-text.png |
| UI13 | AC175 | the screen shows the S7d rate-limit wording after a 429 (text 'Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi.') | PASS | screenshots/14-ac175-rate-limit-429-wording.png; browser check by document text after the 429 upload |

Browser notes: the UI text in the cancelled import status is upper case (`DIBATALKAN`) by CSS. The AC173 refusal text in screenshot 09 is the old server text (Q3). The fixed text was checked by the UI test, not by a new browser run. The AC169 failure text comes from the live UI. The AC175 check is the S7d text after a real 429 burst from the browser session (wording: `apps/web/src/components/import/import-messages.ts:2`). The UI check for AB43 and AB42 was not run in the browser; the API rows cover them.

## White box

Rows from the BR rows (`docs/modules/warehouse/item-stock/README.md`) and the changed functions. Code locations are in `apps/api/src/modules/application/warehouse/item-stock/outlet-sales/` unless the row says otherwise. White box rows were checked by reading the code and the test titles. QA did not re-run the test suite in this pass; the test evidence is the BE and FE self-review record and the baseline below.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR81 | `apps/api/src/modules/application/warehouse/item-stock/outlet/outlet.service.ts:222` (`adjust`) | IN and OUT adjust, reason required | `apps/api/src/test/warehouse/item-stock/outlet/outlet.adjust.test.ts` (S7f) | PASS | Unchanged by S7g; the adjust stays for single corrections. |
| WB2 | BR88 | `outlet-sales.service.ts:199` (5 MiB before parse), `:202` (date after today, `STOCK_DATE_INVALID`), `:132` (more than 10,000 data rows, 413) | size, date, row cap | `outlet-sales.preview.test.ts` → "a date after today in Asia/Jakarta is refused with STOCK_DATE_INVALID…"; "a file over 5 MiB answers 413 before it is parsed; more than 10,000 data rows answer 413"; `outlet-sales.routes.test.ts` → "AB43: 413 for a file of 5 MiB plus 1 byte…" | PASS | Date and limits are the S7g rules (BR88, A41). |
| WB3 | BR89 | `outlet-sales.service.ts:161` (error row), `:168` (`pairCount > 1`, every such row is an error), `:170` (QTY 0 is SKIPPED), `:171` (VALID); texts in `outlet-sales-preview.shared.ts:23-29`; QTY rule `:90-96` | unknown outlet, Trash, unknown or non-FG SKU, duplicate pair, QTY not whole, zero | `outlet-sales.preview.test.ts` → "five error rows…", "an outlet and an item in Trash…", "QTY that is not whole is an error…"; `outlet-sales.execute.test.ts` → "AC166: a preview with an error row answers 400 SALES_IMPORT_HAS_ERRORS…" | PASS | |
| WB4 | BR90 | `outlet-sales-post.shared.ts:89-102` (RETURN IN for `CUSTOMER_RETURN`, GOOD OUT for `SALE`, one posting group and `sales_import_id`); kind in `outlet-sales-preview.shared.ts:100` | negative QTY → RETURN, positive → GOOD | `outlet-sales.worker.test.ts` → "AC164: posts GOOD OUT per row in one posting group at the posting time…"; "AB40, AC167: a negative QTY posts RETURN IN for the absolute value…" | PASS | |
| WB5 | BR91 | `outlet-sales.service.ts:252-257` (preview: GOOD on hand, shortage row is ERROR); execute re-checks under lock via `apps/api/src/lib/item-stock-ledger.ts:288` (`qty_after >= reserved_after`) | shortage in preview; shortage at execute | `outlet-sales.execute.test.ts` → "AC168: a shortage row is an error…"; `s7g.races.test.ts` → "stock that a posting takes while the execute waits on the item lock: the execute fails whole with STOCK_INSUFFICIENT…" | PASS | AC169 is proven by the race test and by the browser row UI12. |
| WB6 | BR92 | `outlet-sales.service.ts:240` (preview: active import of the outlet and date → ERROR); `queue/outlet-sales.worker.ts:53-67` (P2002 on the partial unique index → `SALES_IMPORT_DUPLICATE`); `outlet-sales.service.ts:462` (cancel frees the outlet rows) | one active import per outlet and date; parallel executes | `s7g.races.test.ts` → "two previews with OTL-TP rows execute at the same time: exactly one posts…"; "L381: with the item lock held, both posts wait…"; "two files of one sales date with other outlets only both post (BR92)" | PASS | Q2 concerns the single-owner case of AC171, not BR92. |
| WB7 | BR93 | `outlet-sales.service.ts:413` (header `FOR UPDATE`), `:420` (CANCELLED → 409), `:447` (`updateMany` guard on `version` and `status`), `:457` (`cancel_request_hash`) | cancel once, second cancel, RETURN refusal, empty reason | `outlet-sales.cancel.test.ts` → "AC172: GOOD returns to 10 and 5…"; "AC172: a second cancel is refused with 409…"; "AC173: a RETURN reserved by a Retur draft refuses the whole cancel…"; "AC173: an empty or blank reason answers 422" | PASS | |
| WB8 | BR94 | `outlet-sales.route.ts:78-101` (`requirePerm(key)` first on each route, `readKey` on history, `limitImport` 10 per minute shared, `limitStatus` 120, `limitReads` 60); `outlet-sales.controller.ts:23` (`ownerOf` from the token); `outlet-sales-preview.shared.ts:125` (read by owner, foreign → 404) | keys, owner scope, rate limits | `outlet-sales.routes.test.ts` → "a 403 and a 401 write no activity log row and store no preview"; `outlet-sales.execute.test.ts` → "S05: another user, an unknown id, and an expired preview answer 404…" | PASS | Q1 (activity count) is a separate item. |
| WB9 | BR95 | No change: `git diff 0cdc15964..HEAD -- apps/api/src/modules/application/outlet/` is empty. The old upload and readers are not in the S7g diff. | old upload untouched | `outlet-sales.isolation.test.ts` → "old fg_stocks rows, old sales JSON files, and the outlet safety stock…"; "the import creates no old sales file…"; "the old upload preview counts a quantity -1 row as invalid…" | PASS | |
| WB10 | BR96 | `outlet-sales-read.shared.ts:17` (list select), `:47` (filters), `:73` (detail), `:107` (lines); `outlet/outlet.service.ts:194-196` (card `sales_import` on each movement) | list fields, detail, card reference | `outlet-sales.list.test.ts` → "AC176: the row shows the sales date, 2 outlets, 2 rows, sales 5…"; "a cancelled import lists as CANCELLED"; `outlet.card.test.ts` (S7g card field) | PASS | UI rows UI9 to UI11 show the same data. |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-06-item-stock-s7g-be-security.md` (`Status: PASS`) | 0 (F1 low, F2 low, F3 low: all fixed) | PASS |
| fe | `docs/reviews/2026-12-06-item-stock-s7g-fe-security.md` (`Status: PASS`) | 0 (finding 1 low, fixed in `75d70f418`; findings 2 and 3 info, rejected with evidence) | PASS |

Checked against the last `check:security` run in `/tmp/item-stock-outlet-sales/baseline/security.txt`: `security-quality: PASS (109 changed files, 2 security scope(s))` for `--base 6323be41d0ed241039561737477b24a71aeb2cb6`. Both evidence files exist and say PASS. This QA pass did not run `check:security` again.

CODE review (another model family): not checked by this QA pass. The orchestrator holds the CODE review record.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | AC174-5 (also AC164-8) | An accepted execute adds two activity rows: `Queued` (written by the execute request) and `Posted` (written by the worker when the import posts). AC174 says each accepted execute adds one row. Reproduction: run `bb.ts`, read `logging_activities` for the actor. The preview adds one row and the cancel adds one row, as AC174 says. | ARC (decide the AC wording or the log rule), BE (if the log rule changes) | resolved: AC changed (a58700440) |
| Q2 | low | AC171-0b | A second preview of one owner replaces the first (`docs/modules/warehouse/item-stock/data.md` S22: one live preview per owner). After that, the first `import_id` answers 404 on reload and on execute. AC171 asks that two previews of one user both execute. The race itself was proven with two owners (AC171-0, -1, -2, -3 PASS). Reproduction: `probe.ts` (two previews, one session). | SA (AC wording), ARC (if the rule changes) | resolved: AC changed (a58700440) |
| Q3 | low | UI8 (AC173, screenshot 09) | The cancel dialog showed the server text for a refused cancel: `Tersedia RETURN di outlet ini 0. Jumlah 2 melebihi stok yang tersedia.` The ui.md text is `Tidak bisa dibatalkan: Penyimpanan Return di outlet sudah dipakai (Sisa: {n}).` Root cause: the cancel dialog had no error mapping for STOCK_INSUFFICIENT. Row UI8 was marked PASS because it checked only that a refusal appears. Evidence: `apps/web/src/test/warehouse/item-stock/outlet-sales/outlet-sales-detail.test.tsx` (new cases for the exact text, lines 187 and 196); `bun run --cwd apps/web test:ui src/test/warehouse/item-stock/outlet-sales` 59 pass (fe-fix2 report). | FE (cancel dialog error mapping) | resolved: fixed `f605c181e`; screenshot 09 kept as evidence of the old text |

No high or medium finding is open. Q1, Q2, and Q3 are low findings. Q1 and Q2 were on the AC text, and the orchestrator changed the AC text (`a58700440`). Q3 was a missing error mapping in the cancel dialog, fixed in `f605c181e`. QA re-evaluated the affected rows from the saved evidence, and the result is PASS. QA did not change product code. Note 7: both AC174 clauses now have rows, BB95 and BB96 (run 5).

## Self-review (T23)

- Every AC164 to AC176 has black box rows (rows per group: AC164 9, AC165 5, AC166 10, AC167 5, AC168 3, AC169 6, AC170 5, AC171 5, AC172 8, AC173 7, AC174 12, AC175 2, AC176 6, AB39 2, AB40 3, AB42 3, AB43 4, A38 1). AC175 has rows in the black box table (API 429) and in the browser table (UI13, screen wording).
- AB39, AB40, AB42, AB43 have rows. AB41 (cancel once, with a reason, activity, "Dibatalkan") is covered by AC172-1, AC172-5, AC172-6, AC173-3, and AC174-6; no separate AB41 row was written.
- A38 (template) has row A38-1. A39 (cancel reason, once) is covered by AC172 and AC173 rows. A40 (screens) is covered by the browser rows UI1 to UI13. A41 (limits) by AB43 rows. A42 (all or nothing) by AC166-3 and AC169-3. A43 (0 valid rows) by AC166-8 to AC166-10.
- Every browser Message row compares the exact `ui.md` text. The first browser run passed UI8 on the presence of a refusal only. Q3 records this miss.
- Every BR81 and BR88 to BR96 has a white box row WB1 to WB10.
- Every finding has a status: Q1 and Q2 are resolved by the AC change (`a58700440`), and Q3 is resolved by the fix `f605c181e`. No finding is open.
- Not done by QA: the ledger row `self-review QA` (the plan is not edited in this run, as the constraints say). The orchestrator writes that row. The CODE review record and the orchestrator's sign-off (T24) are also outside this report.

## Sign-off

- [x] Every BB and WB row is PASS, N/A with reason, or superseded or covered with evidence. (BB70 superseded, BB87 covered by the S7f report, BB90 N/A.)
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence. (Checked: the evidence folder has no password, token, or cookie; the scratch script `lib.ts` holds the QA password constant and stays outside this report.)

QA sign-off: Mikael (QA), 2026-12-06. QA final review: r1 APPROVED at `e848f6e8f` with one low note (the tested head; recorded in the header) (`docs/reviews/2026-12-06-item-stock-s7g-qa-final-r1.md`). The user confirms at the end stop. Black box sign-off (solo mode): not applicable.

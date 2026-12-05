# QA: item stock S7f (item stock in outlets)

Date: 2026-12-06 · Branch: `feature/item-stock-outlet` · Plan: [2026-12-05-item-stock-s7f-outlet](../plans/2026-12-05-item-stock-s7f-outlet.md)
Modules: [item stock](../modules/warehouse/item-stock/README.md), [transfer](../modules/warehouse/transfer/README.md)
Head commit: `eadee1188` (last code commit at launch; later commits are docs only) · Team mode: team · QA holder: Mikael
Result: FAIL (run incomplete: 12 black box rows NOT RUN, all browser rows NOT RUN; no product defect found) · Sign-off: pending QA final review

Scope: plan T27 (black box), T28 (white box), and T29 (self-review). T30 is the orchestrator's sign-off. Black box AC144–AC163 and AB35–AB38. White box BR1, BR69, BR76–BR87.

Notes on the run (not findings):
1. The first run failed four harness rows: the cancel call needed `expected_version`, the error code is at the top level of the body, and one AC input was reused from a probe. The harness was fixed. The QA database was rebuilt (drop, `prisma migrate deploy`, seed) and the whole sequence ran again from clean state.
2. The clean run had one missing seed (AC153 input GOOD 5). It was added, and the final run is the one reported here.
3. AC156 and AC157 adjusts run with the outlet adjuster account. AC145, AC158, and the seed rows run with the seeded developer account.
4. The browser was not opened in this pass. No screenshot exists. See Finding Q1.

## Environment

- API: `http://localhost:3120` (QA API, `NODE_ENV=development`, so the rate limiter applies) with the BullMQ worker. Web: not started (port 3121 was not used in this pass).
- Database: `flamboyan_s7f_qa` (disposable QA database, never production). Redis: port 6380, index 8 (flushed before the run). The development, test, and s7f dev and test databases were not touched.
- Accounts per role: the seeded developer account (system, superadmin) runs setup and Gudang steps. QA role accounts, created through the RBAC and user endpoints: `qa-s7f-reader` (`outlet:item-stock:read`), `qa-s7f-adjuster` (read, write), `qa-s7f-condition` (read, return), `qa-s7f-transfer` (read, transfer). Passwords are kept outside the repository and are not in this report.
- No Gudang user without scope exists in this pass. AC161 is NOT RUN.
- Data map. Each AC input has its own QA record (L447):

| AC name | QA record | Note |
|---|---|---|
| `gfg-sby` | `gfg-sby` (Pusat SBY, seeded) | supplies `qa-otl-tp` and `qa-otl-gc` |
| `gfg-jkt` | `gfg-bdg` (Bandung, seeded) | the QA database has no `gfg-jkt`; `gfg-bdg` does not supply `OTL-TP` |
| `OTL-TP` | `qa-otl-tp` (code `OTL-TP`, RETAIL, primary `gfg-sby`) | |
| `OTL-GC` | `qa-otl-gc` (code `OTL-GC`, RETAIL, primary `gfg-sby`) | AC144 uses it, because `OTL-TP` already holds item stock from other rows |
| extra | `qa-otl-jkt` (primary `gfg-bdg`) | not supplied by `gfg-sby` |
| extra | `qa-otl-tr` | soft-deleted in BB-AC145-4 (Trash) |
| `GOR-30` | one FG item per AC input, `QA7F-GOR30A` to `QA7F-GOR30N` | N: AC146; B: AC148; D: AC149; E: AC151; F: AC152; C: AC153 and AC160; G: AC154; H: AC155; I: AC156; J: AC157; K: AC159; L: AB35; M: AB38 |
| `RM-ALC` | `QA7F-RM-ALC` (RM item) | |

- Tools: Bun scripts with HTTP calls to the QA API (`scripts/lib.ts`, `setup.ts`, `cases.ts`, `run-all.sh`). One saved assertion per Expected clause (L379). `psql` read-only for the activity-row count and the movement reason check.
- Code under test: the QA API ran from this worktree at `eadee1188`.
- Evidence: `.design-board/qa/item-stock-s7f/` (gitignored): `scripts/`, `raw/assertions.json`, `raw/summary.json`, `raw/calls.jsonl` (scrubbed), `raw/ids.json`, `raw/setup-log.json`, `raw/api.log`, `raw/worker.log`. Screenshots: none. `screenshots/` is empty.

## Black box

Method: 45 saved assertions, one per Expected clause group. Result: 33 PASS, 0 FAIL, 12 NOT RUN. Types: main 19, negative 19, permission 4, race 3. Every PASS row checks the HTTP status and the balances or the stored rows from the API, or from `psql` for the activity count and the movement reason.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB-AC144-1 | AC144 | main | GET outlet item stock for OTL-GC (no item stock; stand-in for OTL-TP) | 0 FG rows | rows=0 | PASS | raw/assertions.json (BB-AC144-1) |
| BB-AC144-2 | AC144 | main | Old screen Stok Outlet numbers unchanged | old numbers unchanged | not run: needs the old outlet stock screen (browser) | NOT RUN | none |
| BB-AC145-1 | AC145 | negative | RM item RM-ALC adjust IN 2 at OTL-GC | refused, no balance | 400 STOCK_CONDITION_INVALID | PASS | raw/assertions.json (BB-AC145-1) |
| BB-AC145-2 | AC145 | negative | REJECT posting for GOR-30 (FG) at OTL-GC through the outlet adjust body | refused (422/400), no balance | 422 VALIDATION_ERROR | PASS | raw/assertions.json (BB-AC145-2) |
| BB-AC145-3 | AC145 | negative | After both refusals: no OTL-GC balance | no row | row=none | PASS | raw/assertions.json (BB-AC145-3) |
| BB-AC145-4 | AC145 | negative | OTL-TR soft-deleted (Trash), adjust IN 2 there | adjust refused | delete 200; adjust 400 STOCK_LOCATION_INVALID | PASS | raw/assertions.json (BB-AC145-4) |
| BB-AC146-1 | AC146 | main | Draft gfg-sby to OTL-TP, 10 GOOD (supplied outlet) | 201 | 201 | PASS | raw/assertions.json (BB-AC146-1) |
| BB-AC146-2 | AC146 | main | gfg-sby GOOD 20, Dipesan 0 before; Dipesan 10 and Tersedia 10 after the draft | Dipesan 10, Tersedia 10 | before 20/0; after dipesan 10, tersedia 10 | PASS | raw/assertions.json (BB-AC146-2) |
| BB-AC148-1 | AC148 | negative | Draft gfg-bdg (does not supply OTL-TP) to OTL-TP | refused | 400 STOCK_TRANSFER_ROUTE_INVALID | PASS | raw/assertions.json (BB-AC148-1) |
| BB-AC148-2 | AC148 | negative | Draft gfg-sby to OTL-TP with a RETURN line | refused | 400 STOCK_CONDITION_INVALID | PASS | raw/assertions.json (BB-AC148-2) |
| BB-AC147 | AC147 | main | Send 10, outlet receives 9, loss 1 approved; GOOD, Dalam Perjalanan, Kartu Stok | gfg-sby GOOD 10; OTL-TP GOOD 9; Dalam Perjalanan 0; one receipt of 9 | NOT RUN: the send chain (request-send, approval, outlet receipt, loss resolution) needs a second actor per step and was not run in this pass | NOT RUN | none |
| BB-AC150 | AC150 | main | Return draft 3 received 2, difference 1 returned; RETURN and Dipesan | gfg-sby RETURN +2; OTL-TP RETURN 2; Dipesan 0 | NOT RUN: the Warehouse receipt and difference step needs the S7c1 receipt chain, not run in this pass | NOT RUN | none |
| BB-AC149-1 | AC149 | main | Move GOOD 4 to RETURN at OTL-TP, then return draft 3 to gfg-sby | 201; RETURN Dipesan 3; Sisa 1 | move 201; draft 201; reserved 3, available 1 | PASS | raw/assertions.json (BB-AC149-1) |
| BB-AC149-2 | AC149 | negative | Second return draft of 2 (Sisa 1): refused whole | refused; Dipesan still 3 | 400 STOCK_INSUFFICIENT; reserved 3 | PASS | raw/assertions.json (BB-AC149-2) |
| BB-AC151-1 | AC151 | negative | Return draft from OTL-TP with a GOOD line (GOOD 5) | refused; GOOD stays 5 | 400 STOCK_CONDITION_INVALID; good 5 | PASS | raw/assertions.json (BB-AC151-1) |
| BB-AC152-1 | AC152 | negative | Draft OTL-TP to OTL-GC (outlet to outlet) | refused | 400 STOCK_TRANSFER_ROUTE_INVALID | PASS | raw/assertions.json (BB-AC152-1) |
| BB-AC152-2 | AC152 | negative | Return draft OTL-TP to gfg-bdg (does not supply OTL-TP) | refused | 400 STOCK_TRANSFER_ROUTE_INVALID | PASS | raw/assertions.json (BB-AC152-2) |
| BB-AC153-1 | AC153 | main | GOOD 5 to RETURN 2, reason Kemasan penyok | 201; GOOD 3, RETURN 2, POSTED | 201; status POSTED; good 3, return 2 | PASS | raw/assertions.json (BB-AC153-1) |
| BB-AC154-1 | AC154 | negative | Move 4 from GOOD 3 at OTL-TP | refused; no balance change | 400 STOCK_INSUFFICIENT; good 3 | PASS | raw/assertions.json (BB-AC154-1) |
| BB-AC154-2 | AC154 | negative | Move to REJECT at OTL-TP (no REJECT move exists) | refused | 422 VALIDATION_ERROR | PASS | raw/assertions.json (BB-AC154-2) |
| BB-AC155-1 | AC155 | negative | Reverse the move of 2 while Dipesan 1 (Sisa 1 < 2) | refused (400 STOCK_INSUFFICIENT) | draft 201; reverse 400 STOCK_INSUFFICIENT | PASS | raw/assertions.json (BB-AC155-1) |
| BB-AC155-2 | AC155 | main | Cancel the draft (Dipesan 0), then reverse: GOOD rises by 2, RETURN falls by 2 | GOOD 5, RETURN 0 | cancel 200; reverse 201; good 5, return 0 | PASS | raw/assertions.json (BB-AC155-2) |
| BB-AC155-3 | AC155 | negative | Second reversal of the same document | refused (409) | 409 STOCK_DOCUMENT_REVERSED | PASS | raw/assertions.json (BB-AC155-3) |
| BB-AC156-1 | AC156 | main | Adjust OUT 4 with reason Penjualan 4 Des (GOOD 9) | 201; GOOD 5; adjust with reason in Kartu Stok | 201; good 5; movement rows with reason 1 | PASS | raw/assertions.json (BB-AC156-1) |
| BB-AC156-2 | AC156 | main | Kartu Stok of OTL-TP for GOR-30 shows the adjust with its reason (UI card check) | reason shown in Kartu Stok | reason stored in item_stock_movements (DB check above); Kartu Stok screen not run | NOT RUN | none |
| BB-AC157-1 | AC157 | negative | Adjust OUT 6 with GOOD 5 | refused whole; GOOD stays 5 | 400 STOCK_INSUFFICIENT; good 5 | PASS | raw/assertions.json (BB-AC157-1) |
| BB-AC159-1 | AC159 | main | OTL-TP GOR-30 GOOD 3, RETURN 2, Dipesan 1: row values | GOOD 3, RETURN 2, Dipesan 1 | 201; good 3, return 2, reserved 1 | PASS | raw/assertions.json (BB-AC159-1) |
| BB-AC159-2 | AC159 | main | CSV of the outlet item stock has the same numbers | same numbers in the CSV row | 200; row: QA OTL-TP,QA7F-GOR30K,QA S7f GOR30K,3,2,1,1,5 | PASS | raw/assertions.json (BB-AC159-2) |
| BB-AC159-3 | AC159 | main | Integration client manages OTL-TP: row still shown and adjust posts | row shown; adjust posts | NOT RUN: no integration client created in this pass | NOT RUN | none |
| BB-AC158-1 | AC158 | permission | Create Terima Retur Outlet with the superadmin (outlet return key) | refused (409 STOCK_OUTLET_RETURN_RETIRED) | 409 STOCK_OUTLET_RETURN_RETIRED | PASS | raw/assertions.json (BB-AC158-1) |
| BB-AC158-2 | AC158 | main | Create action absent on the outlet return list screen | no create action | NOT RUN: UI check not run in this pass | NOT RUN | none |
| BB-AC158-3 | AC158 | main | S7e receipt of 5 RETURN at gfg-sby: reversal still posts | reversal 201 | NOT RUN: no S7e receipt exists in this QA database and the create route is retired | NOT RUN | none |
| BB-AC160-1 | AC160 | permission | Reader (read only) calls adjust, condition, reverse, return transfer | 403 for each | adjust 403, condition 403, reverse 403, transfer 403 | PASS | raw/assertions.json (BB-AC160-1) |
| BB-AC160-2 | AC160 | permission | No token calls the outlet adjust | 401 | 401 | PASS | raw/assertions.json (BB-AC160-2) |
| BB-AC160-3 | AC160 | main | One accepted outlet write adds one activity log row | +1 row | 201; rows 64 -> 65 | PASS | raw/assertions.json (BB-AC160-3) |
| BB-AC161 | AC161 | permission | Warehouse user without the gfg-sby scope creates or receives an outlet transfer | refused as in S7c1 | NOT RUN: the scope key of a Warehouse user was not set up in this pass | NOT RUN | none |
| BB-AC162 | AC162 | negative | Active opname at gfg-sby: outlet transfer send or return receipt refused; adjust at OTL-TP posts | refused; adjust posts | NOT RUN: no opname was started in this pass | NOT RUN | none |
| BB-AC163 | AC163 | main | Integration stock document for OTL-TP posts only to fg_stocks | only fg_stocks changes | NOT RUN: no integration client or stock document in this pass | NOT RUN | none |
| BB-AB35-1 | AB35 | negative | Outlet moves GOOD to RETURN with a reason; activity row per move | reason kept; +1 activity row | 201; reason stored; rows 67 -> 68 | PASS | raw/assertions.json (BB-AB35-1) |
| BB-AB35-2 | AB35 | main | Warehouse counts the receipt and records a loss for the difference | loss recorded | NOT RUN: needs the Warehouse receipt and loss chain (not run in this pass) | NOT RUN | none |
| BB-AB36-1 | AB36 | negative | Gudang that does not supply OTL-TP sends to it (same request as BB-AC148-1) | refused | 400 STOCK_TRANSFER_ROUTE_INVALID | PASS | raw/assertions.json (BB-AB36-1) |
| BB-AB36-2 | AB36 | negative | New Terima Retur Outlet creates outlet stock (same request as BB-AC158-1) | refused | 409 STOCK_OUTLET_RETURN_RETIRED | PASS | raw/assertions.json (BB-AB36-2) |
| BB-AB37-1 | AB37 | race | Replayed or parallel receipt of one transfer at an outlet | one receipt | NOT RUN: needs a sent transfer (send chain not run) | NOT RUN | none |
| BB-AB38-1 | AB38 | race | Two parallel return drafts of 3 on RETURN 4 at OTL-TP | one 201, one refused | 201 / 400 STOCK_INSUFFICIENT | PASS | raw/assertions.json (BB-AB38-1) |
| BB-AB38-2 | AB38 | race | After the race: Dipesan 3, Sisa 1, never below 0 | reserved 3, available 1 | reserved 3, available 1 | PASS | raw/assertions.json (BB-AB38-2) |

NOT RUN rows and why:
- AC147, AC150, AB35 (the Warehouse side), AB37: the Send and receipt chain needs a second actor per approval step, and was not run.
- AC144 (old screen), AC156 (Kartu Stok screen), AC158 (create action hidden, S7e reversal), and every browser row: no browser was used in this pass.
- AC159 (integration client row and adjust), AC163: no integration client was created.
- AC161: no Gudang user without the source scope was created.
- AC162: no opname was started at `gfg-sby`.
- The UI states that `ui.md` names (loading, error, empty) were not run.

## White box

Method: one row per BR (BR1, BR69, BR76–BR87) from the changed S7f code. Test titles were found by `grep` in the test sources. The suites were not re-run in this pass (see Finding Q2). Code locations are `path:line` in `apps/api` unless a path says otherwise.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `prisma/schema.prisma:4148` (`outlet_id` on `ItemStockBalance`), `:4159-4160` (unique keys with `warehouse_id` and with `outlet_id`) | one live balance per item, location, and condition, for a Warehouse or an outlet | `lib/item-stock-ledger.test.ts` → "BR76: a RETURN entry at an outlet posts, and GOOD and RETURN are two rows of one outlet" | PASS | Title found, not re-run. |
| WB2 | BR69 | `src/modules/application/warehouse/item-stock/outlet-return/outlet-return.service.ts:75` (create throws `STOCK_OUTLET_RETURN_RETIRED`) | the create is refused; the old document reads and reverses stay | `outlet-return/outlet-return.routes.test.ts` → "409 STOCK_OUTLET_RETURN_RETIRED with the outlet key: no header, no balance, no activity row (BR83, AC158)" | PASS | The S7e line rules of BR69 are not re-proven here. BB-AC158-1 ran. |
| WB3 | BR76 | `src/lib/item-stock-ledger.ts:481` (outlet in Trash or unknown: STOCK_LOCATION_INVALID), `:492`, `:495` (only GOOD and RETURN; RETURN only for a reservation) | a REJECT, HOLD, RM, Trash, or unknown outlet posts nothing | `lib/item-stock-ledger.test.ts` → "BR76: REJECT, HOLD, and an RM item at an outlet are refused with STOCK_CONDITION_INVALID and change nothing"; "AC145: an outlet in Trash and an unknown outlet are refused with STOCK_LOCATION_INVALID" | PASS | An empty outlet shows no row: `outlet/outlet.list.test.ts` → "AC144: an outlet with no item stock shows no FG row". |
| WB4 | BR77 | `src/modules/application/warehouse/transfer/internal/transfer-item.shared.ts:45` (GOOD only for a Kiriman to an outlet), `transfer/internal/transfer.shared.ts:495` (the supply route, read after the locks), `transfer/transfer.service.ts:850` | an outlet not supplied, or a RETURN or REJECT line, is refused | `transfer/transfer.outlet-shipment.test.ts` → "AB36: a Kiriman to an outlet that the Warehouse does not supply is refused and nothing is reserved"; "a line with RETURN or REJECT, and an RM document, are refused"; "send 10, the outlet receives 9, the source records a loss of 1 that is approved: GOOD 10, outlet 9, transit 0" | PASS | The receipt titles are in the suite. The chain was NOT RUN in QA (BB-AC147). |
| WB5 | BR78 | `transfer/transfer.service.ts:822` (Send of a Retur from DRAFT to IN_TRANSIT), `transfer/internal/transfer-item.shared.ts:94` (RETURN only), `transfer/transfer.service.ts:263` (Warehouses that supply the outlet) | a return draft reserves RETURN; a draft above Sisa is refused whole | `transfer/transfer.outlet-return.test.ts` → "OTL-TP holds RETURN 4: a draft of 3 gives Dipesan 3 and Sisa 1, and a second draft of 2 is refused whole"; `lib/item-stock-ledger.test.ts` → "BR78: a RETURN reservation at an outlet moves reserved_qty, writes no movement, and holds the OUT to Tersedia" | PASS | BB-AC149-1 and BB-AC149-2 ran. The difference chain (AC150) was NOT RUN. |
| WB6 | BR79 | `transfer/transfer.service.ts:314` (no outlet to outlet), `transfer/internal/transfer-item.shared.ts:94` (no GOOD from an outlet) | outlet to outlet, a GOOD return, and an outlet that the Warehouse does not supply are refused | `transfer/transfer.outlet-return.test.ts` → "an outlet to an outlet draft is refused"; "a Warehouse that does not supply the outlet is refused, at create and at edit" | PASS | BB-AC151-1, BB-AC152-1, and BB-AC152-2 ran. |
| WB7 | BR80 | `item-stock/outlet/outlet.service.ts:216` (move: throws list), `:439` (reversal: throws list) | GOOD to RETURN with a reason; refused above GOOD; refused when Sisa is short; one reversal | `item-stock/outlet/outlet.condition.test.ts` → "AC153: a move of 2 from GOOD 5 leaves GOOD 3 and RETURN 2, and the document is POSTED"; "AC154: a move of 4 from GOOD 3 is refused and no balance, document, or movement changes"; "AC155: with Dipesan 1 of RETURN 2 the reversal is refused (Sisa 1 < 2) and nothing changes"; "AC155: a second reversal is refused" | PASS | BB-AC153-1, BB-AC154-1, BB-AC155-1 to BB-AC155-3 ran. |
| WB8 | BR81 | `item-stock/outlet/outlet-write.shared.ts:9` (adjust write helpers), `item-stock/outlet/outlet.route.ts:64` (`requirePerm(keys.itemStockWrite)` on the adjust) | adjust IN or OUT with a reason; OUT above GOOD is refused whole | `item-stock/outlet/outlet.adjust.test.ts` → "AC156: OUT 4 from GOOD 9 leaves GOOD 5 and the movement holds the reason, the actor, and the outlet"; "AC157: OUT 6 from GOOD 5 is refused whole and GOOD stays 5" | PASS | BB-AC156-1 and BB-AC157-1 ran with the adjuster account. The Kartu Stok screen was NOT RUN. |
| WB9 | BR82 | `src/lib/item-stock-ledger.ts:611` (`applyChanges` keeps qty at or above reserved), `:274` (reservation above Sisa refused) | no outlet balance below 0; RETURN never below Dipesan | `lib/item-stock-ledger.test.ts` → "BR82: an OUT below 0 at an outlet answers 400 STOCK_INSUFFICIENT with the outlet in the detail and the text"; `item-stock/outlet/outlet.condition.test.ts` → "AC155: a reversal that Dipesan blocks answers 400 and a stale version answers 409" | PASS | BB-AB38-1 and BB-AB38-2 ran (two parallel return drafts, Sisa never below 0). |
| WB10 | BR83 | `item-stock/outlet-return/outlet-return.service.ts:75` (create refused), the create action hidden in the UI (not checked) | no new "Terima Retur Outlet"; reverse of an old document still posts | `outlet-return/outlet-return.routes.test.ts` → "409 STOCK_OUTLET_RETURN_RETIRED with the outlet key: no header, no balance, no activity row (BR83, AC158)"; `outlet-return/outlet-return.create.test.ts` → "an old receipt of 5 RETURN with Sisa 5 still reverses, and the RETURN goes out (AC158)" | PASS | API part only. The UI create action is NOT RUN (Q1). |
| WB11 | BR84 | `item-stock/outlet/outlet-read.shared.ts:5-6` (read SQL), `item-stock/outlet/outlet.route.ts:61-63` (list, options, and report with the read key) | one row per outlet and item with GOOD, RETURN, and Dipesan; CSV has the same numbers | `item-stock/outlet/outlet.list.test.ts` → "AC159: a row shows GOOD, RETURN, and Dipesan of RETURN, and Tersedia is RETURN minus Dipesan"; "AC159: an outlet that an integration client manages is still listed"; `item-stock/outlet/outlet.report.test.ts` → "AC159: csv answers a text/csv body with the BOM, CRLF, and the same numbers" | PASS | BB-AC159-1 and BB-AC159-2 ran. The screen layout is NOT RUN (Q1). |
| WB12 | BR85 | `item-stock/outlet/outlet.route.ts:64`, `:74`, `:76-78` (one key per write), `packages/shared/src/rbac/permissions.ts:173-176` (the four keys) | each write needs its own key; 401 without a token; one activity row per accepted write | `item-stock/outlet/outlet.routes.test.ts` → "AC160: 401 without a token"; "AC160: 403 with the read key only, and with the keys of the other S7f writes"; "AC156, AC160: 201 with the write key adds one activity row"; `item-stock/outlet/outlet.condition.test.ts` → "AC153, AC160: 201 with the return key adds one activity row; the replay answers 200 and adds none" | PASS | BB-AC160-1 to BB-AC160-3 ran. The act-as guard test is Finding Q2. |
| WB13 | BR86 | `transfer/internal/transfer.shared.ts:204` (an outlet end has no freeze), `transfer/transfer.service.ts:76`, `:393` (no reservation freeze check for an outlet) | an opname at the source Warehouse refuses the Warehouse side only; an outlet adjust still posts | `lib/item-stock-ledger.test.ts` → "BR86: an outlet entry has no freeze check, and a frozen Warehouse still blocks the Warehouse side of a mixed posting"; `transfer/transfer.outlet-shipment.test.ts` → "an active opname at the source refuses Send and no balance changes; an adjust at the outlet still posts" | PASS | Not run in QA: no opname (BB-AC162 NOT RUN). |
| WB14 | BR87 | `item-stock/outlet/outlet-read.shared.ts:5-6` (no join to the old outlet tables), `item-stock/outlet/outlet.service.ts` (adjust and condition write item stock only) | an integration sale or a POS-side write changes the old `fg_stocks` row only; the outlet item stock stays the same | `item-stock/outlet/outlet.integration-isolation.test.ts` → "a sale of 1 posts the old fg_stocks row and leaves GOOD 5 and RETURN 2 of the item stock at the outlet"; "an item stock adjust at the outlet writes no old fg_stocks row and no old stock movement" | PASS | BB-AC163 NOT RUN (no integration document in QA). |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-05-item-stock-s7f-be-security.md` (`Status: PASS` at line 8) | 0 | PASS |
| fe | `docs/reviews/2026-12-05-item-stock-s7f-fe-security.md` (`Status: PASS` at line 42) | 0 | PASS |

Check against the last `check:security` run: `/tmp/item-stock-outlet/baseline/security.txt` prints `security-quality: PASS (169 changed files, 2 security scope(s))`. Both evidence files say `Status: PASS`, so the scan and the files agree. The scan was taken at launch, not in this pass. It is not re-run here.

CODE review (another model family): not part of T27–T29. Pending for T30.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | Black box and UI | The run is incomplete. 12 black box rows are NOT RUN: the Send and receipt chain (AC147, AC150, AB35, AB37), the Gudang user without scope (AC161), the opname freeze (AC162), the integration client (AC159, AC163), and the S7e receipt (AC158). No browser row ran, so there are no screenshots for Daftar, the tab Transfer, the Retur form, the outlet transfer page, the Gudang "Outlet" group, the S7e Retur Outlet list, the sidebar entry, or the loading, error, and empty states. | QA | open (run the remaining rows and the browser rows in the next QA pass) |
| Q2 | medium | Baseline `api-test` (launch) | At launch, the API suite had 11632 pass and 1 fail: `forbidActAs is on exactly the routes of BR7 and BR8, by method and path` (`apps/api/src/test/middleware/forbid-act-as.routes.test.ts`). The last commit `eadee1188` adds one line to that test ("s7f outlet receipt on the guarded transfer routes"). QA did not re-run the suite, because the suite uses `flamboyan_test`, which this pass must not touch. | BE | fixed in `eadee1188` by the commit stat; not re-verified in QA. Needs a green `bun run --cwd apps/api test` in `backend-verify` |

No product defect was found in the rows that ran. No BB row FAILED.

## Sign-off

- [ ] Every BB and WB row is PASS. (12 BB rows are NOT RUN, so this box stays open.)
- [ ] No high or medium finding is open. (Q1 is open. Q2 needs a green suite run.)
- [x] No password, token, cookie, or reset link appears in the evidence. (Checked by `grep` of `raw/` and this report. The QA role passwords are in a 0600 file outside the repository.)

QA sign-off: pending QA final review.

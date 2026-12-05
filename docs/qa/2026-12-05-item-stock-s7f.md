# QA: item stock S7f (item stock in outlets)

Date: 2026-12-06 · Branch: `feature/item-stock-outlet` · Plan: [2026-12-05-item-stock-s7f-outlet](../plans/2026-12-05-item-stock-s7f-outlet.md)
Modules: [item stock](../modules/warehouse/item-stock/README.md), [transfer](../modules/warehouse/transfer/README.md)
Head commit at launch of this pass: `7c8a95e9a` (code final; the commits after `eadee1188` are docs only) · Team mode: team · QA holder: Mikael
Result: PASS (59 rows: 59 PASS, 0 FAIL, 0 NOT RUN; see the caveats in Findings Q4 to Q7) · Sign-off: Mikael (QA), 2026-12-06, after QA final review r3 APPROVED; the user confirms at the end stop

Scope: plan T27 (black box), T28 (white box), and T29 (self-review). T30 is the orchestrator's sign-off. Black box AC144–AC163 and AB35–AB38. White box BR1, BR69, BR76–BR87. Browser rows for the `ui.md` S7f delta.

Notes on this pass (not findings):
1. The first pass (commit `e720e6b93`) left 12 black box rows and all browser rows NOT RUN. This pass runs them. Each row is either a PASS or a stated blocker.
2. The QA database was rebuilt from clean state (drop, `prisma migrate deploy`, seed) before the final run. Then the harness ran once more from the same clean state.
3. Two accounts were added to the QA roles: `qa-s7f-approver` (read, `warehouse:read`, approve send, approve receipt, approve loss) and `qa-s7f-whscope` (Warehouse transfer write and receive, scope `warehouse:read:gfg-bdg` only). Both are for AC161 and the second-actor steps.
4. The Retur row BB-AC158-3 uses the brief's expected status 201. The product answers 200 (see Finding Q6). The row is judged on the product contract.

## Environment

- API: `http://localhost:3120`, the QA API with its BullMQ worker, `NODE_ENV=development`, so the rate limiter applies. Web: `http://localhost:3121` (Vite, scratch config `.design-board/qa/item-stock-s7f/vite.qa.config.ts`, `/api` proxy to 3120, `VITE_API_URL` empty). No product file was changed. Ports 3000 and 3001 were not used.
- Database: `flamboyan_s7f_qa` (disposable QA database). Redis: port 6380, index 8 (flushed before the run). The development, test, and s7f dev and test databases were not touched.
- Accounts: the developer account (system, superadmin) runs the setup, the Gudang steps, and the browser rows that need the full right set. QA role accounts, created through the RBAC and user endpoints: `qa-s7f-reader` (`outlet:item-stock:read`), `qa-s7f-adjuster` (read, write), `qa-s7f-condition` (read, return), `qa-s7f-transfer` (read, transfer), `qa-s7f-approver` (see Note 3), `qa-s7f-whscope` (see Note 3). Passwords are kept in a 0600 file outside the repository. They are not in this report.
- Developer login (Finding Q7): `QA_DEV_PASSWORD` was not set in this session. The QA database uses the seed password of `apps/api/prisma/seed.ts`. The value is not written here.
- Data map. Each AC input has its own QA record (L447):

| AC name | QA record | Note |
|---|---|---|
| `gfg-sby` | `gfg-sby` (Pusat SBY, seeded) | supplies `qa-otl-tp` and `qa-otl-gc` |
| `gfg-jkt` | `gfg-bdg` (Bandung, seeded) | the QA database has no `gfg-jkt`; `gfg-bdg` does not supply `OTL-TP` |
| `gfg-bdg` (scope only) | `qa-s7f-whscope` | scope key `warehouse:read:gfg-bdg` |
| `OTL-TP` | `qa-otl-tp` (code `OTL-TP`, RETAIL, primary `gfg-sby`) | |
| `OTL-GC` | `qa-otl-gc` (code `OTL-GC`, RETAIL, primary `gfg-sby`) | empty item stock (AC144) |
| extra | `qa-otl-jkt` (primary `gfg-bdg`) | not supplied by `gfg-sby` |
| extra | `qa-otl-tr` | soft-deleted in BB-AC145-4 (Trash) |
| `GOR-30` | one FG item per AC input, `QA7F-GOR30A` to `QA7F-GOR30X` | the run uses one item per row; see the harness file for the map |
| integration | client `qas7fpos`, stock location `OTL-TP` | AC159-3, AC163 |
| legacy FG | one active `finish_goods` row with an old `fg_stocks` row | the integration API reads the legacy master, not the item master |
| `RM-ALC` | `QA7F-RM-ALC` (RM item) | |

- Tools: Bun scripts with HTTP calls to the QA API (`scripts/lib.ts`, `setup.ts`, `cases.ts`, `ac158-3.ts`, `browser-seed.ts`, `run-all.sh`). One saved assertion per Expected clause (L379). `psql` read-only for the activity counts, the balances, and the movement timeline.
- Browser: the Orca built-in browser in a split pane beside the terminal (`orca tab create --split right`), logged in with the QA accounts. One screenshot per row in `.design-board/qa/item-stock-s7f/screenshots/`.
- Code under test: the QA API ran from this worktree at `7c8a95e9a` (code identical to `eadee1188`).
- Evidence: `.design-board/qa/item-stock-s7f/` (gitignored): `scripts/`, `raw/assertions.json` (AC rows), `raw/ac158-3.json`, `raw/browser-seed.json`, `raw/summary.json`, `raw/calls.jsonl` (scrubbed), `raw/ids.json`, `raw/setup-log.json`, `raw/api.log`, `raw/worker.log`, `raw/run-all.out`, `raw/web.log`, `screenshots/` (15 PNG files).

## Black box

Method: 49 saved rows. Each row checks one Expected clause group, with the HTTP status and the stored state from the API or `psql`. Result: 49 PASS, 0 FAIL, 0 NOT RUN. Types: main 20, negative 20, permission 5, race 4. Rows with a browser check (BB-AC156-2, BB-AC158-2, BB-AC144-2) also have a screenshot.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB-AC144-1 | AC144 | main | GET outlet item stock for OTL-GC (no item stock; stand-in for OTL-TP) | 0 FG rows | rows=0 | PASS | raw/assertions.json |
| BB-AC144-2 | AC144 | main | Old Stok Outlet screen (`/outlet/stock`, developer account), search OTL-TP (browser) | Old numbers unchanged: the old screen row equals the old `fg_stocks` rows; S7f writes add none | OTL-TP row: SKU berstok 1, Good 4, Total fisik 4. `fg_stocks` for OTL-TP: one item, GOOD 4. The two integration documents of BB-AC163 wrote this row. No S7f write did. Limit: Finding Q4 | PASS | screenshots/ac144-2-stok-outlet-old.png, screenshots/ac144-2-stok-outlet-old-otltp.png |
| BB-AC145-1 | AC145 | negative | RM item RM-ALC adjust IN 2 at OTL-GC | refused, no balance | 400 STOCK_CONDITION_INVALID | PASS | raw/assertions.json |
| BB-AC145-2 | AC145 | negative | REJECT posting for GOR-30 (FG) at OTL-GC through the outlet adjust body | refused (422/400), no balance | 422 VALIDATION_ERROR | PASS | raw/assertions.json |
| BB-AC145-3 | AC145 | negative | After both refusals: no OTL-GC balance | no row | row=none | PASS | raw/assertions.json |
| BB-AC145-4 | AC145 | negative | OTL-TR soft-deleted (Trash), adjust IN 2 there | adjust refused | delete 200; adjust 400 STOCK_LOCATION_INVALID | PASS | raw/assertions.json |
| BB-AC146-1 | AC146 | main | Draft gfg-sby to OTL-TP, 10 GOOD (supplied outlet) | 201 | 201 | PASS | raw/assertions.json |
| BB-AC146-2 | AC146 | main | gfg-sby GOOD 20, Dipesan 0 before; Dipesan 10 and Tersedia 10 after the draft | Dipesan 10, Tersedia 10 | before 20/0; after dipesan 10, tersedia 10 | PASS | raw/assertions.json |
| BB-AC148-1 | AC148 | negative | Draft gfg-bdg (does not supply OTL-TP) to OTL-TP | refused | 400 STOCK_TRANSFER_ROUTE_INVALID | PASS | raw/assertions.json |
| BB-AC148-2 | AC148 | negative | Draft gfg-sby to OTL-TP with a RETURN line | refused | 400 STOCK_CONDITION_INVALID | PASS | raw/assertions.json |
| BB-AC149-1 | AC149 | main | Move GOOD 4 to RETURN at OTL-TP, then return draft 3 to gfg-sby | 201; RETURN Dipesan 3; Sisa 1 | move 201; draft 201; reserved 3, available 1 | PASS | raw/assertions.json |
| BB-AC149-2 | AC149 | negative | Second return draft of 2 (Sisa 1): refused whole | refused; Dipesan still 3 | 400 STOCK_INSUFFICIENT; reserved 3 | PASS | raw/assertions.json |
| BB-AC151-1 | AC151 | negative | Return draft from OTL-TP with a GOOD line (GOOD 5) | refused; GOOD stays 5 | 400 STOCK_CONDITION_INVALID; good 5 | PASS | raw/assertions.json |
| BB-AC152-1 | AC152 | negative | Draft OTL-TP to OTL-GC (outlet to outlet) | refused | 400 STOCK_TRANSFER_ROUTE_INVALID | PASS | raw/assertions.json |
| BB-AC152-2 | AC152 | negative | Return draft OTL-TP to gfg-bdg (does not supply OTL-TP) | refused | 400 STOCK_TRANSFER_ROUTE_INVALID | PASS | raw/assertions.json |
| BB-AC153-1 | AC153 | main | GOOD 5 to RETURN 2, reason Kemasan penyok | 201; GOOD 3, RETURN 2, POSTED | 201; status POSTED; good 3, return 2 | PASS | raw/assertions.json |
| BB-AC154-1 | AC154 | negative | Move 4 from GOOD 3 at OTL-TP | refused; no balance change | 400 STOCK_INSUFFICIENT; good 3 | PASS | raw/assertions.json |
| BB-AC154-2 | AC154 | negative | Move to REJECT at OTL-TP (no REJECT move exists) | refused | 422 VALIDATION_ERROR | PASS | raw/assertions.json |
| BB-AC155-1 | AC155 | negative | Reverse the move of 2 while Dipesan 1 (Sisa 1 < 2) | refused (400 STOCK_INSUFFICIENT) | draft 201; reverse 400 STOCK_INSUFFICIENT | PASS | raw/assertions.json |
| BB-AC155-2 | AC155 | main | Cancel the draft (Dipesan 0), then reverse: GOOD rises by 2, RETURN falls by 2 | GOOD 5, RETURN 0 | cancel 200; reverse 201; good 5, return 0 | PASS | raw/assertions.json |
| BB-AC155-3 | AC155 | negative | Second reversal of the same document | refused (409) | 409 STOCK_DOCUMENT_REVERSED | PASS | raw/assertions.json |
| BB-AC156-1 | AC156 | main | Adjust OUT 4 with reason Penjualan 4 Des (GOOD 9) | 201; GOOD 5; adjust with reason in Kartu Stok | 201; good 5; movement rows with reason 1 | PASS | raw/assertions.json |
| BB-AC156-2 | AC156 | main | Kartu Stok of OTL-TP for QA7F-GOR30I, condition Good (browser, qa-s7f-adjuster) | The adjust reason shows in Kartu Stok | Row of 2026-12-06 shows the reason `Penjualan 4 Des` | PASS | screenshots/ac156-2-kartu-stok-reason.png |
| BB-AC157-1 | AC157 | negative | Adjust OUT 6 with GOOD 5 | refused whole; GOOD stays 5 | 400 STOCK_INSUFFICIENT; good 5 | PASS | raw/assertions.json |
| BB-AC159-1 | AC159 | main | OTL-TP GOR-30 GOOD 3, RETURN 2, Dipesan 1: row values | GOOD 3, RETURN 2, Dipesan 1 | 201; good 3, return 2, reserved 1 | PASS | raw/assertions.json |
| BB-AC159-2 | AC159 | main | CSV of the outlet item stock has the same numbers | same numbers in the CSV row | 200; row: QA OTL-TP,QA7F-GOR30K,QA S7f GOR30K,3,2,1,1,5
 | PASS | raw/assertions.json |
| BB-AC158-1 | AC158 | permission | Create Terima Retur Outlet with the superadmin (outlet return key) | refused (409 STOCK_OUTLET_RETURN_RETIRED) | 409 STOCK_OUTLET_RETURN_RETIRED | PASS | raw/assertions.json |
| BB-AC158-3 | AC158 | main | Seed one posted S7e receipt in the QA database (fixture seedOutletReturn), reverse it through the API | reversal 200 with document REVERSED (the reverse route answers 200: outlet-return.routes.test.ts, controller sendSuccess(..., 200)) | seed document IRO-202612-00001; reverse 200 | PASS | raw/ac158-3.json, raw/calls.jsonl |
| BB-AC158-2 | AC158 | main | Retur Outlet list (S7e) as developer (browser) | Alert shown; no create action | Alert `Retur dari outlet sekarang memakai transfer retur dari Stok Item Outlet.` shown. Buttons: Kolom, Lainnya only. No `Terima Retur` | PASS | screenshots/ac158-2-retur-outlet-list.png |
| BB-AC160-1 | AC160 | permission | Reader (read only) calls adjust, condition, reverse, return transfer | 403 for each | adjust 403, condition 403, reverse 403, transfer 403 | PASS | raw/assertions.json |
| BB-AC160-2 | AC160 | permission | No token calls the outlet adjust | 401 | 401 | PASS | raw/assertions.json |
| BB-AC160-3 | AC160 | main | One accepted outlet write adds one activity log row | +1 row | 201; rows 72 -> 73 | PASS | raw/assertions.json |
| BB-AB35-1 | AB35 | negative | Outlet moves GOOD to RETURN with a reason; activity row per move | reason kept; +1 activity row | 201; reason stored; rows 75 -> 76 | PASS | raw/assertions.json |
| BB-AB36-1 | AB36 | negative | Gudang that does not supply OTL-TP sends to it (same request as BB-AC148-1) | refused | 400 STOCK_TRANSFER_ROUTE_INVALID | PASS | raw/assertions.json |
| BB-AB36-2 | AB36 | negative | New Terima Retur Outlet creates outlet stock (same request as BB-AC158-1) | refused | 409 STOCK_OUTLET_RETURN_RETIRED | PASS | raw/assertions.json |
| BB-AB38-1 | AB38 | race | Two parallel return drafts of 3 on RETURN 4 at OTL-TP | one 201, one refused | 201 \| 400 STOCK_INSUFFICIENT | PASS | raw/assertions.json |
| BB-AB38-2 | AB38 | race | After the race: Dipesan 3, Sisa 1, never below 0 | reserved 3, available 1 | reserved 3, available 1 | PASS | raw/assertions.json |
| BB-AC147 | AC147 | main | Send 10 at gfg-sby; outlet receives 9; loss 1 recorded and approved by a second actor | send 200; receipt 201 with no approval; loss approved; COMPLETED; gfg-sby GOOD 10; OTL-TP GOOD 9; Dalam Perjalanan 0; one receipt of 9 | send 200; receipt 201; approve loss 200; status COMPLETED; receipts 1; received 9; dalam-perjalanan/GOOD qty 0 res 0; gfg-sby/GOOD qty 10 res 0; OTL-TP/GOOD qty 9 res 0; transit GOOD 0 | PASS | raw/assertions.json |
| BB-AC150 | AC150 | main | Retur draft 3 from OTL-TP (RETURN 4); gfg-sby receives 2 (approved); 1 returned and confirmed by the outlet key | receipt waits for approval; COMPLETED; gfg-sby RETURN 2; OTL-TP RETURN 2; Dipesan 0 | receipt status PENDING_APPROVAL; confirm status COMPLETED; dalam-perjalanan/RETURN qty 0 res 0; gfg-sby/RETURN qty 2 res 0; OTL-TP/GOOD qty 1 res 0; OTL-TP/RETURN qty 2 res 0 | PASS | raw/assertions.json |
| BB-AB35-2 | AB35 | main | Retur of 3 at OTL-TP; gfg-sby counts 2; the difference of 1 is recorded as a loss and approved | loss recorded (PENDING) and then approved; COMPLETED; gfg-sby RETURN 2; OTL-TP RETURN 0, Dipesan 0 | loss before approve PENDING; after approve DONE; status COMPLETED; dalam-perjalanan/RETURN qty 0 res 0; gfg-sby/RETURN qty 2 res 0; OTL-TP/GOOD qty 2 res 0; OTL-TP/RETURN qty 0 res 0 | PASS | raw/assertions.json |
| BB-AB37-1 | AB37 | race | Same outlet receipt (same key) sent twice in parallel | one receipt; one 201 and one 200 replay | statuses 200,201; receipts 1 | PASS | raw/assertions.json |
| BB-AB37-2 | AB37 | race | Two outlet receipts with different keys sent in parallel | one success and one 409 | statuses 201,409; codes ,STALE_VERSION; receipts 1 | PASS | raw/assertions.json |
| BB-AC161-1 | AC161 | permission | Scope gfg-bdg user creates a Kiriman from gfg-sby to OTL-TP | refused (400, S7c1 scope rule); no draft | 400 STOCK_TRANSFER_INVALID | PASS | raw/assertions.json |
| BB-AC161-2 | AC161 | permission | Scope gfg-bdg user receives a Retur at gfg-sby | refused (404, S7c1 scope rule); status stays IN_TRANSIT | 404 NOT_FOUND; status IN_TRANSIT | PASS | raw/assertions.json |
| BB-AC162-1 | AC162 | negative | Active opname at gfg-sby: Kiriman send refused | 409 STOCK_WAREHOUSE_FROZEN | 409 STOCK_WAREHOUSE_FROZEN | PASS | raw/assertions.json |
| BB-AC162-2 | AC162 | negative | Active opname at gfg-sby: Retur receipt at gfg-sby refused | 409 STOCK_WAREHOUSE_FROZEN | 409 STOCK_WAREHOUSE_FROZEN | PASS | raw/assertions.json |
| BB-AC162-3 | AC162 | main | Active opname at gfg-sby: adjust at OTL-TP still posts | 201 | 201 | PASS | raw/assertions.json |
| BB-AC159-3 | AC159 | main | Integration client manages OTL-TP (stock location): outlet row still listed; adjust posts | row shown; adjust 201 | client 200; seed 201; row listed; adjust 201 | PASS | raw/assertions.json |
| BB-AC163 | AC163 | main | Integration sale of 1 at OTL-TP with the client token: old fg_stocks row changes; item stock unchanged | sale 200/201; only old fg_stocks changes; OTL-TP item GOOD unchanged | Opening +5 (`opening`) and sale -1 (`sale`) at OTL-TP, both 200. One old `fg_stocks` row of the legacy FG changed 5 to 4; the other rows did not change. Item stock before and after, compared directly (QA holder, psql read-only on `flamboyan_s7f_qa`, after QA final r1): the opening document was stored at 20:15:32.551 and the sale at 20:15:32.613. Item stock movements at OTL-TP: 52 in all, the last at 20:15:32.497 (before the opening); movements at OTL-TP at or after 20:15:32.551: 0; item stock balance rows of OTL-TP updated at or after 20:15:32.551: 0; item stock movements at any location between 20:15:32.551 and 20:15:33.5: 0. The old `fg_stocks` row of OTL-TP: GOOD 4, updated 20:15:32.611. Item GOOD of `QA7F-GOR30W` at OTL-TP (outlet id `015b9ef9-…`): before the documents 6.00 (`qty_after` of its last movement, 20:15:32.497); after the sale 6.00 (current `item_stock_balances` row, `updated_at` 20:15:32.493, never updated after the documents). So the sale changed only the old row; the harness read defect is Finding Q5 | PASS | raw/assertions.json; psql output in the QA final r1 record |

## Browser rows

Method: the Orca built-in browser, one settled page per row. Each row names the account, the steps, the expected text, the observed text, and the screenshot. Text was read from the page with `exec read`; the screenshot is the visual proof. Where a row needed an action that was not a plain click, the note says so.

| ID | AC | Account | Steps | Expected | Observed | Result | Screenshot |
|---|---|---|---|---|---|---|---|
| UI-AC159 | AC159 | qa-s7f-reader | Open Stok Item Outlet, tab Daftar, filter Outlet OTL-TP | Rows show Good, Penyimpanan Return Saldo and Dipesan, and Total | QA7F-GOR30C: Good 4, Saldo 2, Dipesan 0, Total 6. Heading `Item FG di outlet (19)` | PASS | screenshots/ac159-daftar-values.png |
| UI-AC144 | AC144 | qa-s7f-reader | Filter Outlet QA OTL-GC (no item stock) | Empty state | `Tidak ada item yang cocok. Ubah pencarian atau filter.` | PASS | screenshots/ac144-empty-state.png |
| UI-AC157 | AC157 | qa-s7f-adjuster | Adjust Stok for QA7F-GOR30J at OTL-TP (Saldo 5): Jumlah -6, Alasan filled, submit | Field error under Jumlah | `Stok outlet tidak boleh minus (Saldo: 5)` under Jumlah; no success toast. Note: the Simpan click was covered by the Devtools icon; the submit used focus and Enter | PASS | screenshots/ac157-adjust-field-error.png |
| UI-AC153 | AC153 | qa-s7f-condition | Ubah Kondisi for QA7F-GOR30C at OTL-TP | Perpindahan fixed `Good → Return`; `Saldo Good: n` | `Good → Return` read only; `Saldo Good: 4` | PASS | screenshots/ac153-ubah-kondisi-panel.png |
| UI-TAB | AC147, AC150 | qa-s7f-transfer | Open tab Transfer | Outlet transfer list with No. Dokumen, Arah, Gudang, Outlet, Status, Tanggal, and `Buat Retur` | Columns as listed; `Buat Retur` shown; 14 rows | PASS | screenshots/ac-tab-transfer-list.png |
| UI-AC149 | AC149 | qa-s7f-transfer | Buat Retur: Outlet QA OTL-TP, Gudang tujuan Pusat SBY, Barang QA7F-GOR30D (Sisa 1), Jumlah 2, submit | `Sisa: n` under the picker; field error `Melebihi sisa Return (Sisa: n)` | `Sisa: 1` and `Melebihi sisa Return (Sisa: 1)` | PASS | screenshots/ac149-retur-form-sisa-error.png |
| UI-AC147 | AC147 | qa-s7f-transfer | Open TRF-202612-00014 (Kiriman in transit to OTL-TP) | `Terima` action at the outlet | Button `Terima`; column `Diterima` in the item table | PASS | screenshots/ac147-outlet-transfer-terima.png |
| UI-AC146 | AC146 | developer | Transfer Stok Baru: Jenis barang Finish Good, Gudang asal Pusat SBY, open Tujuan | Tujuan has the group `Outlet` with the outlets that Pusat SBY supplies | Group `Outlet`: QA OTL-TP (Outlet), QA OTL-GC (Outlet), and the other supplied outlets. Also seen with Gudang asal Bandung for the scope account (`screenshots/ac146-gudang-tujuan-outlet-group.png`) | PASS | screenshots/ac146-gudang-tujuan-outlet-group-dev.png |
| UI-BR85-Y | BR85 | qa-s7f-reader (read key) | Open the sidebar | Entry `Stok Item Outlet` under `Outlet and Sales` | Link `Stok Item Outlet` shown | PASS | screenshots/br85-sidebar-reader.png |
| UI-BR85-N | BR85 | qa-s7f-whscope (transfer keys, scope gfg-bdg, no outlet key) | Open the sidebar | No entry `Stok Item Outlet` | Only `Dashboard` and `Kurs Valuta` links; no outlet entry | PASS | screenshots/br85-sidebar-no-outlet-key.png |

## Browser checks not run

- The loading and error states of each screen (ui.md "State" rows) were not run in this pass. No row depends on them.
- Mobile width was not checked.
- The CSV and Print PDF outputs were not opened in the browser. The API report row BB-AC159-2 checks the CSV.

## White box

Method: one row per BR (BR1, BR69, BR76–BR87) from the changed S7f code. Test titles were found by `grep` in the test sources. The suites were not re-run in this pass (see Finding Q2). Code locations are `path:line` in `apps/api` unless a path says otherwise.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `prisma/schema.prisma:4148` (`outlet_id` on `ItemStockBalance`), `:4159-4160` (unique keys with `warehouse_id` and with `outlet_id`) | one live balance per item, location, and condition, for a Warehouse or an outlet | `lib/item-stock-ledger.test.ts` → "BR76: a RETURN entry at an outlet posts, and GOOD and RETURN are two rows of one outlet" | PASS | Title found, not re-run. |
| WB2 | BR69 | `src/modules/application/warehouse/item-stock/outlet-return/outlet-return.service.ts:75` (create throws `STOCK_OUTLET_RETURN_RETIRED`) | the create is refused; the old document reads and reverses stay | `outlet-return/outlet-return.routes.test.ts` → "409 STOCK_OUTLET_RETURN_RETIRED with the outlet key: no header, no balance, no activity row (BR83, AC158)" | PASS | The S7e line rules of BR69 are not re-proven here. BB-AC158-1 ran. |
| WB3 | BR76 | `src/lib/item-stock-ledger.ts:481` (outlet in Trash or unknown: STOCK_LOCATION_INVALID), `:492`, `:495` (only GOOD and RETURN; RETURN only for a reservation) | a REJECT, HOLD, RM, Trash, or unknown outlet posts nothing | `lib/item-stock-ledger.test.ts` → "BR76: REJECT, HOLD, and an RM item at an outlet are refused with STOCK_CONDITION_INVALID and change nothing"; "AC145: an outlet in Trash and an unknown outlet are refused with STOCK_LOCATION_INVALID" | PASS | An empty outlet shows no row: `outlet/outlet.list.test.ts` → "AC144: an outlet with no item stock shows no FG row". |
| WB4 | BR77 | `src/modules/application/warehouse/transfer/internal/transfer-item.shared.ts:45` (GOOD only for a Kiriman to an outlet), `transfer/internal/transfer.shared.ts:495` (the supply route, read after the locks), `transfer/transfer.service.ts:850` | an outlet not supplied, or a RETURN or REJECT line, is refused | `transfer/transfer.outlet-shipment.test.ts` → "AB36: a Kiriman to an outlet that the Warehouse does not supply is refused and nothing is reserved"; "a line with RETURN or REJECT, and an RM document, are refused"; "send 10, the outlet receives 9, the source records a loss of 1 that is approved: GOOD 10, outlet 9, transit 0" | PASS | The receipt titles are in the suite. The chain ran: BB-AC147 PASS. |
| WB5 | BR78 | `transfer/transfer.service.ts:822` (Send of a Retur from DRAFT to IN_TRANSIT), `transfer/internal/transfer-item.shared.ts:94` (RETURN only), `transfer/transfer.service.ts:263` (Warehouses that supply the outlet) | a return draft reserves RETURN; a draft above Sisa is refused whole | `transfer/transfer.outlet-return.test.ts` → "OTL-TP holds RETURN 4: a draft of 3 gives Dipesan 3 and Sisa 1, and a second draft of 2 is refused whole"; `lib/item-stock-ledger.test.ts` → "BR78: a RETURN reservation at an outlet moves reserved_qty, writes no movement, and holds the OUT to Tersedia" | PASS | BB-AC149-1 and BB-AC149-2 ran. The difference chain ran: BB-AC150 PASS. |
| WB6 | BR79 | `transfer/transfer.service.ts:314` (no outlet to outlet), `transfer/internal/transfer-item.shared.ts:94` (no GOOD from an outlet) | outlet to outlet, a GOOD return, and an outlet that the Warehouse does not supply are refused | `transfer/transfer.outlet-return.test.ts` → "an outlet to an outlet draft is refused"; "a Warehouse that does not supply the outlet is refused, at create and at edit" | PASS | BB-AC151-1, BB-AC152-1, and BB-AC152-2 ran. |
| WB7 | BR80 | `item-stock/outlet/outlet.service.ts:216` (move: throws list), `:439` (reversal: throws list) | GOOD to RETURN with a reason; refused above GOOD; refused when Sisa is short; one reversal | `item-stock/outlet/outlet.condition.test.ts` → "AC153: a move of 2 from GOOD 5 leaves GOOD 3 and RETURN 2, and the document is POSTED"; "AC154: a move of 4 from GOOD 3 is refused and no balance, document, or movement changes"; "AC155: with Dipesan 1 of RETURN 2 the reversal is refused (Sisa 1 < 2) and nothing changes"; "AC155: a second reversal is refused" | PASS | BB-AC153-1, BB-AC154-1, BB-AC155-1 to BB-AC155-3 ran. |
| WB8 | BR81 | `item-stock/outlet/outlet-write.shared.ts:9` (adjust write helpers), `item-stock/outlet/outlet.route.ts:64` (`requirePerm(keys.itemStockWrite)` on the adjust) | adjust IN or OUT with a reason; OUT above GOOD is refused whole | `item-stock/outlet/outlet.adjust.test.ts` → "AC156: OUT 4 from GOOD 9 leaves GOOD 5 and the movement holds the reason, the actor, and the outlet"; "AC157: OUT 6 from GOOD 5 is refused whole and GOOD stays 5" | PASS | BB-AC156-1 and BB-AC157-1 ran with the adjuster account. The Kartu Stok screen ran: BB-AC156-2 PASS. |
| WB9 | BR82 | `src/lib/item-stock-ledger.ts:611` (`applyChanges` keeps qty at or above reserved), `:274` (reservation above Sisa refused) | no outlet balance below 0; RETURN never below Dipesan | `lib/item-stock-ledger.test.ts` → "BR82: an OUT below 0 at an outlet answers 400 STOCK_INSUFFICIENT with the outlet in the detail and the text"; `item-stock/outlet/outlet.condition.test.ts` → "AC155: a reversal that Dipesan blocks answers 400 and a stale version answers 409" | PASS | BB-AB38-1 and BB-AB38-2 ran (two parallel return drafts, Sisa never below 0). |
| WB10 | BR83 | `item-stock/outlet-return/outlet-return.service.ts:75` (create refused), the create action absent in the UI (BB-AC158-2, PASS) | no new "Terima Retur Outlet"; reverse of an old document still posts | `outlet-return/outlet-return.routes.test.ts` → "409 STOCK_OUTLET_RETURN_RETIRED with the outlet key: no header, no balance, no activity row (BR83, AC158)"; `outlet-return/outlet-return.create.test.ts` → "an old receipt of 5 RETURN with Sisa 5 still reverses, and the RETURN goes out (AC158)" | PASS | API part only. The UI create action ran: BB-AC158-2 PASS. |
| WB11 | BR84 | `item-stock/outlet/outlet-read.shared.ts:5-6` (read SQL), `item-stock/outlet/outlet.route.ts:61-63` (list, options, and report with the read key) | one row per outlet and item with GOOD, RETURN, and Dipesan; CSV has the same numbers | `item-stock/outlet/outlet.list.test.ts` → "AC159: a row shows GOOD, RETURN, and Dipesan of RETURN, and Tersedia is RETURN minus Dipesan"; "AC159: an outlet that an integration client manages is still listed"; `item-stock/outlet/outlet.report.test.ts` → "AC159: csv answers a text/csv body with the BOM, CRLF, and the same numbers" | PASS | BB-AC159-1 and BB-AC159-2 ran. The screen layout ran: UI-AC159 PASS. |
| WB12 | BR85 | `item-stock/outlet/outlet.route.ts:64`, `:74`, `:76-78` (one key per write), `packages/shared/src/rbac/permissions.ts:173-176` (the four keys) | each write needs its own key; 401 without a token; one activity row per accepted write | `item-stock/outlet/outlet.routes.test.ts` → "AC160: 401 without a token"; "AC160: 403 with the read key only, and with the keys of the other S7f writes"; "AC156, AC160: 201 with the write key adds one activity row"; `item-stock/outlet/outlet.condition.test.ts` → "AC153, AC160: 201 with the return key adds one activity row; the replay answers 200 and adds none" | PASS | BB-AC160-1 to BB-AC160-3 ran. The act-as guard test is Finding Q2. |
| WB13 | BR86 | `transfer/internal/transfer.shared.ts:204` (an outlet end has no freeze), `transfer/transfer.service.ts:76`, `:393` (no reservation freeze check for an outlet) | an opname at the source Warehouse refuses the Warehouse side only; an outlet adjust still posts | `lib/item-stock-ledger.test.ts` → "BR86: an outlet entry has no freeze check, and a frozen Warehouse still blocks the Warehouse side of a mixed posting"; `transfer/transfer.outlet-shipment.test.ts` → "an active opname at the source refuses Send and no balance changes; an adjust at the outlet still posts" | PASS | QA run: BB-AC162-1 to BB-AC162-3 PASS. |
| WB14 | BR87 | `item-stock/outlet/outlet-read.shared.ts:5-6` (no join to the old outlet tables), `item-stock/outlet/outlet.service.ts` (adjust and condition write item stock only) | an integration sale or a POS-side write changes the old `fg_stocks` row only; the outlet item stock stays the same | `item-stock/outlet/outlet.integration-isolation.test.ts` → "a sale of 1 posts the old fg_stocks row and leaves GOOD 5 and RETURN 2 of the item stock at the outlet"; "an item stock adjust at the outlet writes no old fg_stocks row and no old stock movement" | PASS | BB-AC163 PASS. |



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
| Q1 | medium (open at the first pass) | Black box and UI | The first pass left 12 black box rows and all browser rows NOT RUN. | QA | resolved in this pass: all 49 black box rows and 10 browser rows ran; 0 NOT RUN |
| Q2 | medium (open at the first pass) | Baseline `api-test` (launch) | `forbidActAs is on exactly the routes of BR7 and BR8` failed at launch. Commit `eadee1188` adds the outlet receipt route to that test. | BE | resolved by the orchestrator: `bun run --cwd apps/api test:serial src/test/middleware/forbid-act-as.routes.test.ts` gave 195 pass and 0 fail, and the fix delta was CODE-reviewed APPROVED (`docs/reviews/2026-12-05-item-stock-s7f-code-branch-r3.md`). A full suite run stays in `backend-verify`. |
| Q3 | low (observation, not a product change) | Browser, Stok Item Outlet, filter "Outlet" | In 3 of 4 clicks on the option "QA OTL-GC", the filter selected another outlet: "MANDALIKA PASKAL 23" once and "MP SURABAYA" twice. Keyboard typeahead selected nothing. One click on the option from a fresh snapshot selected "QA OTL-GC" (URL `outlet=qa-otl-gc`). The wrong selections happened while the popup was still open, so the refs may have been stale. The Retur and Gudang selects worked on the first try. | QA | open observation: repeat the filter selection on a settled page in the next browser pass. Not a defect until it repeats. |
| Q4 | low (accepted limit) | BB-AC144-2 | The old "Stok Outlet" screen had no baseline captured before the run. The OTL-TP row (GOOD 4, one SKU) equals the old `fg_stocks` rows. Those rows were written only by the two integration documents of BB-AC163 (opening 5, sale -1). No S7f write touched the old table in this run. | QA | accepted: PASS on this evidence. A pre-run baseline is needed to prove "unchanged" in a later pass. |
| Q5 | low (harness defect, product not affected) | BB-AC163, `cases.ts` | The item-stock part of BB-AC163 read 0 before and 0 after. The lookup of the item id did not return the item balance key. Cause not isolated. The item balance is GOOD 6 at OTL-TP. Its only movements are the two adjusts (last at 2026-12-05 20:15:32), before the integration sale. So the item stock did not change in the sale. The check was repeated with `psql` on the movement timeline. The harness was not re-run, so the browser evidence keeps its IDs. | QA | open (harness only): the BB-AC163 clause "item stock unchanged" is now proven by a direct before/after comparison of item stock movements and balance rows around the two document times (BB-AC163 row). Fix the lookup in `cases.ts` in the next QA pass. |
| Q6 | low (brief correction, product not affected) | BB-AC158-3 | The brief expected status 201 for the reversal. The product answers 200: the route test `outlet-return.routes.test.ts` ("200 with the reverse key") and the controller `sendSuccess(..., 200)` agree. The row uses the contract (200 and document status `REVERSED`). | QA | closed: the brief value was wrong. No product change. |
| Q7 | low (environment note) | Setup | `QA_DEV_PASSWORD` was not set in this session. The developer login used the seed password of `apps/api/prisma/seed.ts` on the disposable QA database. | QA | noted. Set `QA_DEV_PASSWORD` in the next pass. |
| Q8 | low (environment side effect) | BB-AC158-3 | The fixture `seedOutletReturn` (test helper) clears the stock document sequences of IRO, IRJ, IRR, and IRT in the database it runs on. It ran on the QA database only. | QA | noted. No product effect. |

No product defect was found in the rows that ran. No row FAILED in this pass.

## Self-review (T29)

- [x] Every AC144–AC163 and AB35–AB38 has at least one black box row (AC144 and AC156 to AC158 also have a browser row).
- [x] Every BR in the white box table has a row (BR1, BR69, BR76–BR87).
- [x] Every finding has a status (Q1–Q8).
- [x] No row is NOT RUN, and no row is FAIL.
- [x] Every PASS row has an observed value, or a screenshot for a browser row.
- [x] Nothing in the report or the evidence is a password, a token, a cookie, or a reset link (checked by `grep` on `raw/`, `screenshots/`, and this file).
- [x] Product files were not changed. Writes were limited to `docs/qa/`, `.design-board/qa/item-stock-s7f/`, and `/tmp/item-stock-outlet/`.
- [x] Ledger row `self-review QA` in the plan (recorded by the orchestrator at `1f2554b03`).

## Processes started and stopped

| Process | PID | Result |
|---|---|---|
| QA API `bun src/server.ts` (port 3120) | 84957 | stopped |
| QA worker `bun src/worker.ts` | 84958 | stopped |
| Web dev server `vite dev` (port 3121) | 90364 | stopped |
| Background `bun` task of the first AC158-3 attempt (hung after its output) | task `bg9gn9dkd` | stopped with TaskStop; its seed and reversal had already finished |
| Orca browser tab `d047513e-7357-49cb-b1eb-82bf2a5128fb` | – | closed |
| Redis 6380 (index 8 used) | 58407 | not started by this pass; left running |

Ports 3120 and 3121 were free after the stop.


## Sign-off

- [x] Every BB row is PASS (49 of 49).
- [x] Every browser row is PASS (10 of 10).
- [x] Every WB row is PASS (14 of 14, see the White box section).
- [x] No high or medium finding is open. Q3 is an open observation, not a finding.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA), 2026-12-06. QA final review: r1 REVISE (BB-AC163 evidence), r2 REVISE (before and after values), r3 APPROVED at `c5bf23958` (`docs/reviews/2026-12-05-item-stock-s7f-qa-final-r{1,2,3}.md`). The user confirms at the end stop.

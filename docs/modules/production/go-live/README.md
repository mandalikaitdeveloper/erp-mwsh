# Production go-live

Status: requirements Ready on 2026-12-29 (slice P13 of the Production roadmap), on `feature/production-go-live`: no runbook and no code
Owner modules: none. This file plans a change of work. `ARC` writes the technical `runbook.md` beside it, as for the [item release](../../item/release/runbook.md)
Plans: none yet

This file says how production moves from the monthly workbook to ERP. It does not repeat the rules of the slices:

- "Item release BRn" points to [item/release](../../item/release/README.md).
- "Item-stock BRn" points to [item-stock](../../warehouse/item-stock/README.md), and "Opname BRn" to [stock-opname](../../warehouse/stock-opname/README.md).
- P0b, the recipe data: branch `feature/production-recipe-data`, `docs/modules/production/recipe/README.md`.
- P1, the production request: branch `feature/production-request`, `docs/modules/production/request/README.md`. "P1 BRn" points to it.
- P2, the material request: branch `feature/production-material-request`, `docs/modules/production/material-request/README.md`. "P2 BRn" points to it.
- P3 with P4, the production result: branch `feature/production-result`, `docs/modules/production/result/README.md`. "P3 BRn" points to it.
- The rework: branch `feature/production-rework`, `docs/modules/production/rework/README.md`. "Rework BRn" points to it.
- P8, the stock adjustment (BA): branch `feature/stock-adjustment-ba`, `docs/modules/warehouse/stock-adjustment/README.md`. "P8 BRn" points to it.
- The reports, part one of P9: branch `feature/production-reports`, `docs/modules/production/report/README.md`. "Report BRn" points to it.
- The opname of returned goods: branch `feature/stock-opname-return`, `docs/modules/warehouse/stock-opname-return/README.md`. "Opname Return BRn" points to it.

## Purpose

On one day, production stops typing in the workbook and starts to work in ERP.
This file holds the conditions for that day, the steps before and after it, and the way back.

## Problem and impact

- **Problem 1.** Six slices go live on one day: P1, P2, P3 with P4, the rework, the opname of returned goods, and the reports. P0b and P8 come before them. Each has its own conditions, and nobody has the whole list.
- **Problem 2.** The stock of a Warehouse is right only when each movement in and out of it is in ERP. Three flows stand outside the slices: vendor goods into GM, shipments out of Gudang Pusat, and returned goods of shops.
- **Problem 3.** The user wants no double work. But five slices measured their success in a parallel run, and a parallel run is double work. They follow this plan since 2026-12-29.
- **Who has it.** Admin Produksi, the staff of GP, GM, and Gudang Pusat, Purchasing, and QC. The SA, who decides about the first day.
- **Outcome.** From the first day on, production works in ERP only. The opening stock comes from a count, and each later difference has a cause.
- **Success signal.** The first month-end opname after the first day finds no more differences than the count of November (BR19).
- **Go-live rule (user, P1).** The spreadsheet closes at once. No work stays in it, because that doubles the work.
- **Affected modules and data.** This file needs no new code. It uses roles, Warehouse settings, items, recipes, and the documents of the slices.

## Codebase findings

The code was read on 2026-12-28 at `staging` = `6624961c4`. The workbooks were read on the same day. They are live, so their counts hold for that day only.

On 2026-12-29 the changes of `staging` up to `0534effa2` were checked. They touch purchasing, delivery tracking, and payments. No rule that this file cites has changed.

### Workbook

- **A new workbook starts each month.** Its opening stock comes from the opname file of the month before (`REKAP STOCK!F`). [Certain]
- **Gudang Pusat reads the output of production.** `STOCK IN PUSAT!F` of "REKAP STOCK PUSAT DESEMBER 2026" imports `Production Output!AL` of the December workbook. Its file of November reads the workbook of November. [Certain]
- **Gudang Pusat ships often.** Its file of November has 67 shipments to 9 destinations, and 19 other issues, for example samples and goods for management. 71 returned pieces came in from shops. [Certain]
- **Vendor goods.** `INCOMING` of December has 151 entries on 118 SKUs, and 100 of them up to 20 December. Some entries are corrections of oil. [Certain]
- **`FCST` is behind.** The tab in the December workbook still compares with the forecast of November (`FORECAST!F`). [Certain] So probably nobody uses it now. [Likely]
- **The delivery file of the FG Warehouses reads the forecast of the workbook.** "PENGIRIMAN GUDANG DESEMBER 2026" imports `FORECAST!F` of December, and plans the shipments to each FG Warehouse with it. [Certain]
- **The tab of old materials holds materials in use too.** `STOCK DISCONTINUE` lists 116 SKUs with a rest at GM or GP. 57 of them stand in no recipe of the merged list and did not move in December, for example `PB100E-ICO` with 750 pieces. The other 59 stand in a recipe, for example `TS110E-GOR`. [Certain]
- **36 more materials are missing in ERP.** 61 of the 116 are not in the RM export of 2026-12-22. The list of 76 missing items (P8) has 25 of them. Of the other 36, three hangtags stand in final recipes: `HTME-HOL`, `HTMP-GOR`, and `HTMP-HOL`. [Certain]
- **Recipes.** GP made 93 products in December, 77,021 pieces with rework. 82 products have a final recipe in the merged list of P0b. The other 11, with 6,326 pieces, wait for questions no. 1, 3, and 4. [Certain]
- **The `DAY` tabs are used again each week.** A past day remains only as a PDF or a screenshot (P1). [Likely]
- **Only Mandalika products.** The output tab names no product of the list "PERFORMANCE FINISH GOODS". [Certain]

Known defects of the workbook, read from 22 to 24 December. They make the workbook differ from ERP although ERP is right:

| Tab | Defect | Effect in a comparison |
|---|---|---|
| `PRODUCTION` | It records the requested quantity as moved | GM and GP differ when GM sent another quantity |
| `OUTPUT REWORK` | It reads a wrong column of `DAY 6` | The rework of a Saturday is missing |
| `REJECT PRODUCTION`, `GOOD ISSUE PRODUCT` | The total leaves out day 28 to 31 | The totals are too low at the end of a month |
| `PRODUCTION OUTPUT` | The column of 5 December follows the `DAY 6` of today | The number of that day changes each week |
| `INCOMING` | Some corrections stand in a cell comment only | GM has more stock, and no BA names it |
| `PRODUCTION WAREHOUSE` | The oil of GP can go below 0 | ERP refuses such a use (P3 BR21) |

### ERP

- **The live server has no items yet.** Release 1 of the items is not on `main` ([item release](../../item/release/flow.md), §1). Each slice of this file needs items. [Certain]
- **Old stock moves into the items.** The release script posts each balance as one opening movement (item release BR9). On the copy of `mandalika` it posts 1,333. For 211 RM, the balance is from an earlier month. [Certain]
- **"Saldo Awal" refuses an item with stock or a movement in that Warehouse** (item-stock BR43). The other rows of the file pass. [Certain]
- **The count of GM of 2 December is wrong.** In `SO-202612-00001`, 168 of 169 compared rows hold the number of another item ([stock-opname](../../warehouse/stock-opname/README.md), revision 2026-12-28). No document says that somebody corrected it. [Certain]
- **The receipt of vendor goods is new.** On the copy of 20 December, 9 receipt lines had become stock. There was no transfer between Warehouses. [Certain]
- **A vendor delivery needs two papers.** "Terima Fisik" refuses a delivery without a file of the Packing List and a file of the Surat Jalan ([final-decision](../../qc/final-decision/README.md) BR24, BR66). In `staging` since 2026-12-28, Purchasing also needs the Packing List to save a delivery ([tracking-simplify](../../purchase/tracking-simplify/README.md) BR10). [Certain]
- **The forecast adds all Warehouses.** It reads GOOD of each live Warehouse, also in transit ([fg-items](../../forecast/fg-items/README.md) BR3). Outlets do not count. [Certain]
- **The count file refuses an unknown row.** An opname of GP or GM has a line for each active RM item. A product has a line only with stock (Opname Return BR2, BR26). [Certain]
- **17 materials of the workbook have the code of a product.** ERP keeps one item per code, and its type is FG. They are nine atomizers of 10 ml, `BUK-P`, `GB-10`, five `GS15` boxes, and `PB15-HS`. [Certain] for 15 of them. [Likely] for `A10M-MAG` and `A10M-MAS`, which are new products.
- **GM receives these goods today and sends them to GP.** But P2 asks for a product at Gudang Pusat only (P1 BR52, P2 BR2). A PO of a product goes there too. [Certain]
- **A shop cannot send returned goods without stock in ERP.** The return transfer reserves RETURN at the outlet (item-stock BR78). A move at a Warehouse knows two origins only, "Rusak di Gudang" and "Produksi baru" (Rework BR3). [Certain]
- **An opname blocks the Warehouse** until its posting or its cancel (item-stock BR8, BR57). [Certain]
- **A stock list downloads as CSV** (item-stock BR36, [item-stock-live](../../warehouse/item-stock-live/README.md) BR13). [Certain]
- **DRP is a separate application.** It uses the login of ERP (`docs/product-context.md:66`). [Certain]
- **DRP holds plans per shop, not shipments.** Gudang Pusat shipped 90 times in December, until the 29th. DRP has 5 final plans of it, and none between Warehouses. [Certain]

### Not found

- A link that brings the shipments of DRP into ERP. The Integration API takes stock documents of outlets only ([stock-document](../../integration/stock-document/README.md)).
- A list of the Warehouses on the live server with their stock (OQ2).
- A document that says who types 1,163 OUT and 1,105 IN movements of products in the old ledger (OQ3).

### Practice

- **Plan and rehearsal.** A cutover plan names the order, the timing, an owner and a backup owner, a check, a sign-off, and a way back. A mock cutover uses the same data, tools, and people, and is repeated until it goes well ([Microsoft, cutover](https://learn.microsoft.com/en-us/dynamics365/guidance/implementation-guide/prepare-go-live-cutover-strategy)).
- **Training and support.** Users learn before they start, and they get more support right after the go-live ([Microsoft, go-live checklist](https://learn.microsoft.com/en-us/dynamics365/guidance/implementation-guide/prepare-go-live-checklist)).
- **Month end.** A month end is a possible cutover date. The old system stays read-only ([ERPNext, migration overview](https://docs.frappe.io/erpnext/accounting-migration-overview)).
- **Proof.** An import without errors proves only that the rows were accepted. Each difference needs an explanation before the sign-off ([ERPNext, validation](https://docs.frappe.io/erpnext/validate-the-migration)).
- **Two systems at once.** Everything is done twice. The gain is that the old system can help when the new one is wrong ([parallel running](https://en.wikipedia.org/wiki/Parallel_running)).
- No source that was read compares a rehearsal with a parallel run for a small factory.

### Recommendation

- Rehearse with real past days in place of a parallel run. The known defects above also make a live comparison hard to read.
- Start on the first workday of a month. The team counts then anyway, and it makes a new workbook then.
- Move Gudang Pusat in two steps. The forecast adds all Warehouses, so moving Gudang Pusat alone does not correct it.

## Weak points of the request

1. **W1. No date can be promised.** Release 1 is not live, and no slice of this file is built. The timeline counts back from the first day.
2. **W2. Six slices start on one day.** A wrong number can come from each of them. The rehearsal, a light first day, and the daily count reduce this.
3. **W3. ERP shows too much finished stock until step 2.** The output comes in each day, but goods for the outlets go out only at the next opname. A forecast in the middle of a month then reads too much (BR5).
4. **W4. Gudang Pusat types one number twice until step 2:** the counted output in ERP, and the arrival in its own file.
5. **W5. Production depends on Purchasing and QC.** GM can send only what it has in ERP (P2 BR11). A delivery outside ERP stops a production (BR6). In the last month before the first day, each delivery is typed twice: in ERP, and in `INCOMING`.
6. **W6. An open way back makes it easy to give up.** The user wants it at any time. So one person decides (BR22), and ERP starts again only after a new count (BR23).
7. **W7. The way back needs a fresh download.** ERP that is down gives no export. Without the file of the evening before, the workbook has no opening stock.
8. **W8. The move costs one and a half days of production.** GP does not produce on the count day. On the first day it has no oil until GM sends it (BR13, BR17).
9. **W9. A rehearsal needs saved days.** The `DAY` tabs are used again, so a day that nobody copied cannot be typed later.
10. **W10. Step 2 has no design.** Four Warehouses type each shipment in ERP. For a shop, DRP has the quantities already, so without an import the staff types them twice. Nobody has decided who receives the goods of a shop in ERP (OQ10).
11. **W11. P8 changes more Warehouses than step 1.** The manual "Adjust" ends at each Warehouse (P8 BR25). So Bandung, Cibubur, and Bali need a BA and a second person from the release of P8 on. The three deployments run the same release (item release, runbook §7), so this also holds for `flamboyan` and `performance` (G12).
12. **W12. The wrong count of GM can still be in use.** The purchase recommendation reads this stock. The opening count corrects it, but that is months away (OQ1).
13. **W13. A return of a shop waits up to one month** before a rework can use it (BR26).

## Terms

| Term | Meaning |
|---|---|
| Workbook | The Google workbook of the month, in December "DECEMBER 2026" |
| First day | The first workday on which production works in ERP only. "H" in the timeline |
| Count day | The last workday before the first day, without production. The workbook closes, and the opnames give the opening stock |
| Live server | The server that the staff uses, with the build of `main` |
| Go-live release | The release to the live server with P1, P2, P3 with P4, the rework, the opname of returned goods, and the reports. P0b and P8 are live before it |
| Rehearsal | Three past workdays, typed again on the staging server |
| Step 1, step 2 | Step 1 moves production, GP, and GM. Step 2 moves the shipments of the FG Warehouses |
| Backup | An empty copy of the last workbook, and the download of the evening before |
| Owner | The person who answers for a condition |
| GP, GM, Gudang Pusat | Gudang Produksi, Gudang Manukan, and the Warehouse with the mark "Gudang Utama FG" |

## Actors and permissions

| Actor | Part in the go-live | Keys on the first day |
|---|---|---|
| SA | Decides go or no-go, and the way back. Collects the proof of each condition | Read keys of all slices |
| Admin Produksi | Saves requests and material requests | `production:request:write`, `production:material-request:write`, `production:report:read`, `production:damage-kind:write` |
| Second person at GP | Accepts requests, receives materials, approves a BA of GP and a BA Ganti Bahan | `production:request:accept`, `production:material-request:receive`, `production:result:approve-replacement`, `warehouse:stock-adjustment:approve` |
| Recorder at GP | Starts and finishes a production | `production:result:write` |
| Staff of GM | Sends materials, receives oil and `Penyerahan` | `production:material-request:deliver`, `qc:penyerahan:receive` |
| Staff of Gudang Pusat | Counts the output, sends products and returned goods to GP, receives `Penyerahan` | `production:result:receive`, `production:material-request:deliver`, `qc:penyerahan:receive`, and the keys of today for Gudang Return |
| QC | Tests returned goods, releases vendor goods | `production:rework:test`, and the QC keys of today |
| PIC and approver of an opname | Two different people per Warehouse (Opname Return BR12) | `warehouse:opname:write`, `warehouse:opname:approve` |
| Purchasing | Each delivery has a PO. Reads the damage from vendors | The PO keys of today, `production:report:read` |
| Manager | Reads the reports | `production:report:read` |
| `ARC` | Releases, settings, runbook, support | Administrator |

This file adds no permission key. Each read key and each Warehouse scope stands in the document of its slice.

People per place, from the rules on a second person. The names stay outside the repo.

| Place | Two different people | Rule |
|---|---|---|
| GP | The maker and the acceptor of a request | P1 BR26, BR36 |
| GP and Gudang Pusat | The recorder of a result and the receiver of its output | P3 BR27 |
| GM and GP | The sender and the receiver of materials | P2 BR18 |
| GP | The maker and the approver of a BA Ganti Bahan | P3 BR33 |
| GM and GP | The person who records a loss, and the one who approves it. The second one has not counted the goods | P2 BR22 |
| QC and GP | The tester and the recorder of a rework | Rework BR17 |
| Each Warehouse | The maker and the approver of a BA | P8 BR21 |
| Each Warehouse | The PIC and the approver of an opname | Opname Return BR12 |

## Scope

In step 1:
- Production, GP, and GM work in ERP only: requests, materials, results, leftover mix, reworks, and BAs.
- Gudang Pusat works in ERP for all that it exchanges with GP and QC, for Gudang Return, and for its opname (BR3).
- Vendor goods come in through the PO and QC of ERP, before the first day.

In step 2, with its own discovery:
- Each other issue of the FG Warehouses, typed with "Transfer Stok" in ERP (BR4).
- The page "Kebutuhan Produksi" (P7). It is right only with the stock of all FG Warehouses.

Out of scope:
- **Old documents.** No request, result, or BA of an old month comes into ERP.
- **The deployments `flamboyan` and `performance`** (A1).
- **The stock recap per Warehouse.** It is part two of P9 and comes later, as P7. No other daily print follows (user 2026-12-30).
- **Outlet stock.** Outlets keep their own way.

## The tabs of the workbook

| Tab | Place in ERP from the first day |
|---|---|
| `DAY 1` to `DAY 6` | Permintaan Produksi (P1), material requests (P2), results (P3) |
| `JADWAL PRODUKSI` | "Jadwal" of P1 |
| `SIMULATION`, `Input_DB`, `Sheet14` | The stock check of P1, the proposal of P2 |
| `BOM` | Resep (BOM), with the data of P0b |
| `PRODUCTION`, `RETUR BIBIT` | Material requests and returns of oil (P2) |
| `PRODUCTION WAREHOUSE`, `REKAP STOCK` | Stok RM and Stok FG: Daftar, Ringkasan, and Kartu Stok. A recap per Warehouse and flow comes later (`docs/modules/warehouse/stock-recap/README.md`, on `feature/stock-recap`) |
| `INCOMING` | PO, "Terima Fisik", QC, and `Penyerahan` |
| `LOG ADJUSTMENT`, `ADJUSTMENT IN GP`, `GOOD ISSUE PRODUCT`, `SEND TO OTHERS` | BA (P8) |
| `PRODUCTION OUTPUT` | Results (P3). The totals: Laporan Produksi, tab "Hasil" (Report BR2, BR10). The column "Masuk" of Ringkasan is not the output, because it also holds BAs and opname gains |
| `OUTPUT REWORK`, `RETUR` | The rework, its total in "Hasil" (Report BR5), and Gudang Return per origin |
| `REJECT PRODUCTION`, `REJECT SEPT` | Laporan Produksi, tab "Kemasan": per material, and per Bagian and kind (Report BR12, BR27) |
| `STOCK DISCONTINUE`, `DISCONTINUE` | Stok RM, after the import of BR7. A filter for Discontinue comes with the same recap |
| `FD`, `FORECASTING`, `BASE FORECASTING`, `FORECAST`, `FFO` | Forecast and Recommendation of ERP |
| `FCST` | No place on the first day. From step 2 on, "Kebutuhan Produksi" (P7) says what to make (Changes to other slices) |
| `DB` | The minutes per piece and the capacity in P1. The pieces per carton in P3 (P3 BR61) |
| `LOGS`, `_AUDIT_STATE`, `PRODUCTION REPORT PG2`, `_PRODUCTION_FORMULA_TEST` | The history of each document |

## Business rules

| # | Rule | Source | Checked by | Status |
|---|---|---|---|---|
| BR1 | From the first day on, requests, materials, results, reworks, and BAs of production are typed in ERP only | user (P1 Q3); user 2026-12-28 (Q1) | SA | planned |
| BR2 | The whole workbook closes on the count day, its planning tabs too. It becomes read-only after its last entry, and its scripts stop. It stays as an archive | user 2026-12-28 (Q8); ERPNext practice; ASSUMPTION A8 | SA | planned |
| BR3 | In step 1, Gudang Pusat types in ERP: the count of the output, receipts from QC, goods for GP, each move into Gudang Return, a BA on returned goods, and its opname. Its shipments to branches and outlets stay in its own file | user 2026-12-28 (Q3, Q5); P3 BR25; Rework BR3, BR7, BR9 | SA | planned |
| BR4 | Step 2 moves each other issue of the FG Warehouses into ERP. Gudang Pusat, Bandung, Cibubur, and Bali record each shipment with "Transfer Stok", in place of their own files. All four start on the first workday of a month. Before that, an opname passes BR19, and a count brings the stock of each of the four into ERP | user 2026-12-28 (Q5) and 2026-12-30 (Q15); derived from BR14 | SA | planned |
| BR5 | Until step 2, a planner runs the product forecast and the purchase recommendation right after the month-end opnames | user 2026-12-28 (Q3); fg-items BR3 | planner | planned |
| BR6 | From one month before the first day at the latest, each vendor delivery passes the PO, "Terima Fisik", QC, and `Penyerahan` of ERP | user 2026-12-28 (Q2) | Purchasing, QC, GM | planned |
| BR7 | Before the rehearsal, ERP has each item that GM or GP holds or uses. This includes the 76 missing items of P8 and 36 more of `STOCK DISCONTINUE`. A material gets the status Discontinue only when the production team says that nobody uses it | user 2026-12-22 (P8); user 2026-12-28 (Q11) | SA | planned |
| BR8 | Before the rehearsal, each product that GP plans for the first month has a recipe that P1 accepts | P1 BR5 | SA | planned |
| BR9 | The rehearsal types three past workdays on the staging server. The staff who will do the work types them with their own accounts. Each past day is typed on its own calendar day and has that date | user 2026-12-28 (Q1); Microsoft practice; P1 BR4; ASSUMPTION A2 | SA | planned |
| BR10 | After each day of the rehearsal, the stock of GP and GM, the output, and the rejects are compared with the workbook per SKU. Each difference gets a cause. An error of ERP is corrected, and the day is typed again | user 2026-12-28 (Q1); ERPNext practice | SA, QA | planned |
| BR11 | One week before the first day, each owner says "siap" or "belum" for each own condition. Then the SA alone decides. With one open condition, the first day moves to the next month | user 2026-12-28 (Q7) | SA | planned |
| BR12 | On the live server, a role gets the keys of P1, P2, P3, and the rework only after the "go". The day for this is two workdays before the first day | derived from BR11 | `ARC` | planned |
| BR13 | The first day is the first workday of a month. The count day is the last workday before it, and GP does not produce on it. On the first day, GP plans at most half of a normal day | user 2026-12-28 (Q4, Q14) | SA | planned |
| BR14 | The opening stock of GM, GP, and Gudang Pusat is one opname per Warehouse with its three parts (Opname Return BR1). A product without a line gets one first, with "Saldo Awal" or "Tambah barang" | user 2026-12-28 (Q4); item release BR9; item-stock BR43; Opname Return BR21, BR26 | PIC, approver | planned |
| BR15 | Before "Mulai hitung", the old month is finished: each production is typed in the workbook, all oil is back at GM, and old mix is used up or thrown away. From then until the approval, no goods move between the three Warehouses. GM does not count vendor goods that QC still holds, or that GM has not received yet. The opname page names only the second kind | P1 BR55; P3 A19; P2 BR30; Opname Return BR17 | GP, GM, Gudang Pusat | planned |
| BR16 | After the count, no document of the old month is typed in ERP. The count holds its effect | derived; P8 W5 | GP, GM | planned |
| BR17 | Requests of the first days can be saved from the count day on. Their acceptance and the first material request wait for the approval of the opnames at GP and GM | P1 BR41; P2 BR30 | service (P1, P2) | planned |
| BR18 | On each of the first 10 workdays, two people count 10 SKUs at GP and 10 at GM, and compare them with ERP. Each difference gets a cause on that day, and a BA when the stock is wrong | user 2026-12-28 (Q1); ASSUMPTION A4 | GP, GM | planned |
| BR19 | An opname passes when the share of SKUs with a difference is not above the share of November: 27 of 210 at GM, and 11 of 333 at GP. Only an SKU with stock in ERP or on the shelf counts | workbook (opname of November); ASSUMPTION A5 | SA | planned |
| BR20 | Each workday after the last posting, one named person downloads Stok RM and Stok FG as CSV to Drive. Each file has a column per Warehouse | user 2026-12-28 (Q10) | named person | planned |
| BR21 | When ERP is down for less than one workday, the staff writes on paper. It types the notes on the same day, because a request takes no past date | P1 BR4; ASSUMPTION A6 | GP, GM, Gudang Pusat | planned |
| BR22 | The SA can go back to the workbook at any time. The backup then takes the last download as its opening stock, and the paper notes since that download are typed there. Production posts nothing in ERP from that moment | user 2026-12-28 (Q6, Q10); ASSUMPTION A7 | SA | planned |
| BR23 | After a way back, ERP starts again on the first workday of a later month, with BR11 and BR13 to BR17. Before that count, each open production document in ERP is cancelled or finished | user 2026-12-28 (Q10); Opname Return BR16 | SA | planned |
| BR24 | Each step with a second person still works when one person is absent | S14; P1 BR26; ASSUMPTION A3 | SA | planned |
| BR25 | A material with the type FG belongs to Gudang Pusat, on the shelf and in ERP. From the start of BR6 on, Gudang Pusat receives its deliveries. GM brings the rest before the count. These are `BUK-P`, `GB-10`, five `GS15` boxes, and `PB15-HS`. The atomizers of 10 ml follow when they get no own SKU (G1) | user 2026-12-28 (Q12); P1 BR52; P2 BR2 | GM, Gudang Pusat | planned |
| BR26 | In step 1, returned goods of outlets and marketplaces come into ERP with the next opname of Gudang Pusat, with their origin. Until then they stand on the shelf for returns, and no rework uses them | user 2026-12-28 (Q13); Opname Return BR4, BR26 | Gudang Pusat | planned |
| BR27 | Until step 2, a planner puts the forecast of ERP into the delivery file of the FG Warehouses at the start of each month. The tab `FORECAST` that this file reads closes on the count day (BR2) | derived from BR2; user 2026-12-30 | planner, FG Warehouses | planned |

## Conditions for the "go"

"H" is the first day. An owner proves a condition. A statement without its proof counts as "belum" (AB6).

| # | Condition | Owner | Proof | Due |
|---|---|---|---|---|
| G1 | The question of the empty 10 ml atomizer is answered (P1 OQ4). Release 1 cannot be undone | SA, `ARC` | The answer in P1 and in the mapping file | Before release 1 |
| G2 | Release 1 of the items is live and signed off | user, `ARC` | The written sign-off (item release BR17) | H − 1 month |
| G3 | Each delivery of the last 10 workdays has a receipt in ERP with the same quantity (BR6) | Purchasing, QC, GM | `INCOMING` next to the receipts of ERP | H − 1 week |
| G4 | Each SKU with stock in the workbook is in ERP, and the production team has checked the list of old materials (BR7) | SA | The import results, and a comparison with 0 missing SKUs | Before the rehearsal |
| G5 | Each product of the first month has a recipe (BR8). Questions no. 1, 3, and 4 are answered | SA, Admin Produksi | The production plan next to the recipe export | Before the rehearsal |
| G6 | The Warehouse settings of the table below are set | `ARC` | A picture of each setting | Before the rehearsal, and again at the release |
| G7 | P0b and P8 are live. Each slice of the go-live release has a QA report with PASS | QA, `ARC` | `docs/qa/` | Before the rehearsal |
| G8 | The rehearsal has no difference without a cause, and no open error of ERP (BR10) | SA, QA | The comparison of each day | H − 1 week |
| G9 | Each place has its people, accounts, devices, and training (BR24) | SA, each place | A list outside the repo | H − 1 week |
| G10 | Returned goods stand on their own shelf, or have a label, per origin | Gudang Pusat, GP | A picture | H − 1 week |
| G11 | The backup is ready: an empty copy, a Drive folder, and a named person (BR20) | SA | One download as a test | H − 1 week |
| G12 | On each deployment, each STANDARD Warehouse has a Kode gudang, a maker, and an approver of a BA. None of them records shipments with "Adjust" (OQ3) | `ARC`, SA | A list per deployment, and the reasons of the old movements | Before the release of P8 |
| G13 | The delivery file of the FG Warehouses has its own forecast tab and no longer reads the workbook (BR27) | Planner, FG Warehouses | The file, filled for the first month | H − 1 week |

Settings of G6:

| Setting | Value | Rule |
|---|---|---|
| "Gudang Utama RM", "Gudang Utama FG" | GM, Gudang Pusat. Without the second mark, no production can finish | P1 BR22, BR52; P3 BR39 |
| Supply route ("Dipasok dari") of GP | From GM and from Gudang Pusat. The seed has the reverse | P2 BR2 |
| Kode gudang | One for each live STANDARD Warehouse, before "Adjust" ends | P8 BR15, BR25 |
| "Kembali setiap hari" | On for the category "Fragrance Oil" | P2 BR29 |
| Carton item | `BUK-P`, with stock at GP | P3 BR18 |
| Lists of Bagian and kinds of damage | The first entries, confirmed by the production team | Report BR25, BR29; OQ9 |
| Capacity per weekday | 800 for Monday to Friday, 300 for Saturday, and 0 for Sunday. Each holiday and each count day of the first month has the number 0 | P1 BR56, BR57 |
| Content per carton of each product | 36 for a bottle of 110 and 120 ml, 270 for 10 ml, and 900 for 2 ml. The others after the answer to question no. 40 | P3 BR61; P3 OQ10 |

## Timeline

| When | Step | Who |
|---|---|---|
| Now, before release 1 | Decide G1. Import the 76 and the 36 missing items (BR7). Get the answers for questions no. 1, 3, 4, 34, 36, 37, and 46 to 49 | SA |
| After release 1 | Set the marks and the routes. Set the status Discontinue (BR7). Look for stock at a Warehouse that nobody uses (OQ2). Release P0b and P8 when each is ready (G12) | `ARC`, SA |
| H − 1 month | Each vendor delivery passes ERP (BR6, BR25). Staff of the three places learn their screens | Purchasing, QC, GM, Gudang Pusat, SA |
| H − 3 weeks | Save a copy of the workbook on four evenings in a row. The first copy is the opening stock of the rehearsal | SA |
| H − 2 weeks | Rehearse three days on the staging server, and compare each evening (BR9, BR10) | All places, QA |
| H − 1 week | Collect "siap" or "belum", then decide (BR11) | SA |
| After the "go", at the latest H − 3 workdays | Bring the go-live release to the live server and check it. Tell each Warehouse, because an opname has three parts from now on | user, `ARC` |
| H − 2 workdays | The last production in the workbook. Use up or throw away old mix. Give the keys to the roles (BR12) | GP, `ARC` |
| Count day (H − 1 workday) | Finish the old month (BR15) and close the workbook (BR2). Bring the materials of BR25 to Gudang Pusat. Count, upload, and approve the three opnames on the same day (BR14). Save the requests of the first days (BR17) | GP, GM, Gudang Pusat, SA |
| First day (H) | Accept the requests, ask and receive the materials, start. Plan at most half of a normal day (BR13) | GP, GM |
| H to H + 9 workdays | Count 20 SKUs a day (BR18). Download the stock each evening (BR20). The SA is at GP, and `ARC` can be reached | All |
| First month end | Opname in ERP, then the test of BR19. Decide about step 2 (BR4) and how long the backup stays | SA |

## Acceptance criteria

The dates are an example, not a plan: the first day is Monday, 1 March 2027, and the count day is Saturday, 27 February.

| # | BR | Given / When / Then | Test |
|---|---|---|---|
| AC1 | BR1 | Given 3 March. When Admin Produksi plans 500 `A10M-HOL`, then the request stands in ERP, and no workbook has an entry of March | go-live check |
| AC2 | BR2 | Given the last result of February is typed. When a user other than the SA types in `DAY 1` or in `FCST`, then the workbook refuses it | go-live check |
| AC3 | BR3 | Given GP finishes 373 `PP120E-ONL` on 2 March. When Gudang Pusat counts 373, then its stock in ERP rises by 373. When it ships 200 of them to Cibubur, only its own file changes | rehearsal, then go-live check |
| AC4 | BR4 | Given the opname of 31 March passes, but Cibubur still ships with its own file only, then step 2 does not start on 1 April. When all four can record a shipment in ERP, and their counts of 30 April are in ERP, step 2 starts on the first workday of May | go-live check |
| AC5 | BR5 | Given 1,000 `V2E-HOL` at Gudang Pusat on 1 April, 1,600 made and 1,900 shipped until 20 April. Then ERP shows 2,600, and the shelf has 700. A planner waits for the opname of 30 April before the next forecast | go-live check |
| AC6 | BR6 | Given a PO of 5,000 `GB-2L`. When the goods arrive on 10 February, QC releases them, and GM receives the `Penyerahan`, then GM has 5,000 more in ERP | QA black box |
| AC7 | BR6, BR11 | Given a delivery of 16 February that stands in `INCOMING` and has no receipt in ERP, then G3 is open | go-live check |
| AC8 | BR7 | Given `PB100E-ICO` is not in ERP, and the team says that nobody uses it. When the import has run, then it gets the status Discontinue, and the opname of GM takes its 750 pieces. `TS2E-GOR` keeps the status Active, because a recipe uses it | import check |
| AC9 | BR8 | Given `PP120E-ONL` is in the plan of March, and its recipe waits for question no. 1, then G5 is open | go-live check |
| AC10 | BR9 | Given a copy of Tuesday, 9 February. When the staff types it on Monday, 15 February, then each request has the date 15 February. A request with the date 9 February is refused | rehearsal |
| AC11 | BR10 | Given ERP has 28 reworked pieces more than the copy of a Saturday. When the cause is the column of `DAY 6`, then the difference has a cause, and the day passes | rehearsal |
| AC12 | BR10 | Given ERP has 12 `SHR-HB` less than the copy, and nobody finds the cause, then the day does not pass | rehearsal |
| AC13 | BR11 | Given each owner says "siap", but G3 is "belum". When the SA decides on 22 February, then it is a no-go, and the next possible first day is Thursday, 1 April | go-live check |
| AC14 | BR12 | Given the "go" of 22 February, and the go-live release is live on 25 February. When the future Admin Produksi opens ERP on that day, then the menu does not show Permintaan Produksi, and a direct request answers 403. On 26 February, with the keys, both work | QA black box |
| AC15 | BR13 | Given a go-live in April, then the first day is Thursday, 1 April. The count day is Wednesday, 31 March, and GP does not produce on it. When a normal day has 5,000 pieces, the plan of 1 April has at most 2,500 | go-live check |
| AC16 | BR14 | Given `HTMEX-IRR` has 12,995 at GM in ERP, and the shelf has 2,100. When another person than the PIC approves the opname, then ERP has 2,100 | rehearsal |
| AC17 | BR14 | Given ERP has no stock of `BUK-P` at GP. Then the count file refuses its row. When "Saldo Awal" brings 200 before "Mulai hitung", the file takes the count of 185, and GP has 185 after the approval | rehearsal |
| AC18 | BR15 | Given 2,000 `FO-HOL` stand at GP on 27 February. When GP wants to start its count, then the oil goes back to GM first, and only GM counts it | go-live check |
| AC19 | BR16 | Given a paper BA of 26 February for 40 broken `MB120V1-W`, found on 3 March. The count of 27 February has missed them already. Then nobody types this BA in ERP | go-live check |
| AC20 | BR17 | Given the opname of GP has started. When Admin Produksi saves a request for 1 March, then it is saved, and its acceptance is refused. After the approval, another person accepts it, and the first material request goes to GM | QA black box |
| AC21 | BR18 | Given 3 March, 618 `SHR-HB` at GP in ERP, and a count of 606. When the 12 pieces are really gone, then a BA of 3 March takes them out | go-live check |
| AC22 | BR19 | Given the opname of 31 March has 460 lines at GM, and 215 SKUs with stock in ERP or on the shelf. GP has 340 of them. With 27 and 11 differences it passes (12.6% and 3.2%). With 28 at GM (13.0%) it does not | go-live check |
| AC23 | BR20 | Given 4 March. When the named person has downloaded, then the folder has two files of 4 March, Stok RM and Stok FG. Each has a column for GM, GP, and Gudang Pusat | go-live check |
| AC24 | BR21 | Given ERP is down on 4 March from 09.00 to 11.00. When it works again, then the notes are typed before the end of 4 March | go-live check |
| AC25 | BR22 | Given ERP is down from 08.00 on 5 March. When the SA goes back at 15.00, then the backup starts with the files of 4 March. The notes of 5 March are typed in it | rehearsal |
| AC26 | BR22 | Given a team wants to go back, and the SA has not decided, then the backup stays read-only for the team | go-live check |
| AC27 | BR23 | Given a way back on 5 March with two open requests in ERP. Then both are cancelled, and ERP starts again on 1 April at the earliest, after the count of 31 March | go-live check |
| AC28 | BR24 | Given GP has two people who can save and accept a request. When one is absent, nobody can accept, so G9 is open. With three such people, a request can be saved and accepted | go-live check |
| AC29 | BR25 | Given GM holds 2,840 `BUK-P` and GP 707 on 26 February. When GM has brought its cartons to Gudang Pusat before the count, then the opnames find 2,840 at Gudang Pusat and 707 at GP. A material request for 200 `BUK-P` goes to Gudang Pusat | rehearsal |
| AC30 | BR25 | Given 594 `GB-10` still stand at GM and are counted there. When Admin Produksi asks GM for 100, then `GB-10` is not in the list (P2 AC11) | rehearsal |
| AC31 | BR26 | Given 53 returned `PP120E-NO1` come from a shop on 17 March. Then no rework can ask for them in March. When the opname of 31 March adds 53 with the origin Outlet, then a rework of April can use them after its test (Rework BR14) | go-live check |
| AC32 | BR15 | Given QC has sent a `Penyerahan` of 5,000 `GB-2L`, and GM has not received it when its count starts. Then the opname page names it under "Jangan dihitung", and GM does not count it. After the receipt on 1 March, GM has 5,000 more. Another 2,000 that QC still holds stand in Gudang QC, and the page does not name them | go-live check |
| AC33 | BR27 | Given the workbook closes on 26 February. When a planner has put the forecast of March into the delivery file, then it plans the shipments of March with this forecast. Without it, the file still shows the last forecast of the workbook, and G13 is open | go-live check |

## Abuse cases

| # | Case | Actor and action | Expected | BR | Test |
|---|---|---|---|---|---|
| AB1 | Typing in two places | A user types a result in the archive "for safety" | The archive is read-only | BR1, BR2 | go-live check |
| AB2 | Goods counted twice | Finished goods go from GP to Gudang Pusat while both count | No goods move from "Mulai hitung" to the approval | BR15 | go-live check |
| AB3 | A shifted count file | A PIC uploads a file whose numbers stand on other rows, as on 2 December | The preview shows each row. The approver confirms the number of extreme lines (Opname BR28 to BR32) | BR14 | rehearsal |
| AB4 | Test data on the live server | A user types a trial request there | The rehearsal runs on the staging server only. Before the "go", no role has the keys | BR9, BR12 | QA black box |
| AB5 | A way back on its own | A place starts its own sheet after a problem | Only the SA opens the backup | BR22 | go-live check |
| AB6 | "Siap" without proof | An owner says "siap" and shows nothing | The condition is open | BR11 | go-live check |
| AB7 | An opname that waits | The approver of GP is away on the count day | A second approver is named (BR24). Without an approval, GP does not start in ERP | BR14, BR24 | go-live check |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact; user 2026-12-28 |
| C2 | Actors, permissions, scope | Clear | Actors and permissions; no new key |
| C3 | Scope and non-goals | Clear | user Q3, Q5, Q8; A1 |
| C4 | Rules and examples | Clear | BR1–BR26, AC1–AC32 |
| C5 | Data, lifecycle, delete strategy | Clear | BR2 (archive), BR14, BR16 |
| C6 | States and transitions | Clear | Conditions for the "go", Timeline, BR22, BR23 |
| C7 | UX flow and list mode | N/A | No screen |
| C8 | Edge, failure, and abuse cases | Clear | BR21 to BR23, AB1–AB7 |
| C9 | Integrations and background work | Clear | no link with DRP is needed (BR4) |
| C10 | Non-functional, privacy, compliance | Clear | Names of staff stay outside the repo. The downloads hold stock only |
| C11 | Impact on modules and the contract | Clear | Changes to other slices; For `ARC` |
| C12 | Terminology | Clear | Terms |
| C13 | Completion signal | Clear | BR19 |

## Clarifications

### Session 2026-12-28

- Q1: How do we prove that ERP is right: a rehearsal, a parallel run of one week, or no test? → A: a rehearsal, then a direct move (user) → BR1, BR9, BR10, BR18
- Q2: How do vendor goods come into ERP? → A: through the PO and QC, before the go-live (user) → BR6
- Q3: What happens with the file of Gudang Pusat? → A: "Corrected by the opname is right, and I think it must also move on the same day. I cannot decide, advise me" (user) → Q5
- Q4: When is the first day? → A: at the start of a month, after the opname (user) → BR13, BR14
- Q5: Advice of the SA: Gudang Pusat moves in two steps with a fixed date. The forecast adds all Warehouses, so moving Gudang Pusat alone does not correct it. → A: two steps, fixed date (user) → BR3, BR4
- Q6: What does the team do when ERP has a problem? → A: it can go back to the sheet at any time (user) → BR22
- Q7: Who decides go or no-go? → A: the SA, after hearing the team (user) → BR11
- Q8: Do the planning tabs close too? → A: yes. The planned quantity will come from the average shipments of finished goods, from Warehouse to Warehouse and to outlets. DRP calculates them from the outlet sales of POS (user) → BR2, Changes to other slices
- Q9: How do the shipments come into ERP in step 2? → A: automatically from DRP for now. DRP can also become a part of ERP later (user) → BR4, OQ5
- Q10: How does the sheet get its stock when the team goes back? → A: a download each evening. ERP starts again at the start of the next month, after an opname (user) → BR20, BR22, BR23
- Q11: What happens with the 61 materials of `STOCK DISCONTINUE` that ERP does not have? → A: import them (user) → BR7. A check after the answer showed that 25 of them are in the list of 76, and that some are in use. So 36 are new
- Q12: Where does ERP keep the materials that have the type FG, for example cartons? → A: at Gudang Pusat (user) → BR25. The question named seven of them. `PB15-HS` is the eighth
- Q13: How do returned goods of shops come into ERP in step 1? → A: with the monthly opname (user) → BR26
- Q14: When do the three Warehouses count? → A: on the last workday, without production. The first day has half of the normal plan (user) → BR13

### Session 2026-12-30 (P7, what to make)

- Q15: DRP holds plans per shop, and no shipments. How do the shipments come into ERP in step 2? → A: Gudang Pusat, Bandung, Cibubur, and Bali record them with "Transfer Stok", in place of their own files (user) → BR4. This replaces the answer of Q9
- Q16: Where does the planned quantity come from? → A: from the sales of the shops in "Issuance", not from the shipments of DRP (user) → Changes to other slices. This replaces the second part of the answer of Q8

Assumptions:

- ASSUMPTION A1: the go-live is for the deployment `mandalika` only. The workbook has no product of `performance`, and `flamboyan` has no recipe in ERP.
- ASSUMPTION A2: the rehearsal takes three workdays in a row. Together they have a Sisa racik, a rework, a BA, a vendor delivery, and a return of oil.
- ASSUMPTION A3: each place has at least three people with the keys of a second-person step, or a named substitute from another place.
- ASSUMPTION A4: the daily count takes 10 workdays and 10 SKUs per Warehouse, the ones with the most movements first.
- ASSUMPTION A5: the measure of success is the count of November. It is not a target for later months.
- ASSUMPTION A6: below one workday, paper is enough. Above that, the SA thinks about the way back.
- ASSUMPTION A7: only the SA decides about the way back, as about the "go".
- ASSUMPTION A8: the archive has no date of deletion.
- ASSUMPTION A9: in the first 10 workdays, the SA is at GP, and `ARC` can be reached during the working hours.

## Open questions

- **OQ1 (`ARC`, urgent).** Did somebody correct the stock of GM after `SO-202612-00001`? — blocks: nothing here. The purchase recommendation reads this stock now.
- **OQ2 (`ARC`).** Which Warehouses does the live server have, and does an unused one, for example Kandangan, still hold stock? The forecast counts it. — blocks: G6
- **OQ3 (`ARC`).** Who types the 1,163 OUT and 1,105 IN movements of products in the old ledger, and with which reason? When an FG Warehouse records shipments with "Adjust", P8 BR25 takes this way from it. — blocks: G12, the release of P8
- **OQ4 (Gudang Pusat, no. 48), answered on 2026-12-30.** Its file of December reads the output of the December workbook. The delivery file reads its forecast (BR27).
- **OQ5, answered on 2026-12-30.** DRP does not send its shipments (Q15). An import of its plans can still save typing (W10).
- **OQ6 (production team, no. 1, 3, 4).** The recipes of 11 products that GP made in December. — blocks: G5
- **OQ7 (production team, no. 34, 36, 37, 46).** How long the count takes, how many people and devices each place has, which tab somebody reads each day, and the shelves per origin. — blocks: G9, G10
- **OQ8 (production team, no. 47).** Does nobody use the 57 materials that stand in no recipe and did not move in December? — blocks: the status Discontinue in G4
- **OQ9 (production team, no. 49).** Which kinds of damage are in the first list, and which Bagian does each propose? — blocks: G6
- **OQ10 (user with `ARC`).** Who receives the goods of a shop in ERP? After the send they stand in "Dalam Perjalanan" until somebody receives them (item-stock BR77). The product forecast and the purchase recommendation count them there. — blocks: step 2

## Changes to other slices

These documents are Ready on their own branches. The user agreed on 2026-12-29, and each change stands on its branch since that day. The changes for P7 followed on 2026-12-30.

- **Success signals of P1, P2, P3, P8, and the rework.** They said "in the parallel run". Now they name the rehearsal (BR10). P2 and P3 also name the daily count, because it covers the stock of GM and GP only (BR18). P1 compares no date, because a request of the rehearsal has the day of its typing (BR9).
- **P8, Deadline and "Before the rehearsal".** P8 is live before the rehearsal, not before a parallel run. GP and GM type their BAs in ERP from the first day on (BR1). The list of missing items stays, and 36 items join it (BR7).
- **P8, OQ2 and OQ5.** They block nothing now, because the opening count takes the place of the balance of December (BR14, BR16).
- **P8, the list for `ARC`.** The first codes of P8 BR15 name the six Warehouses of `mandalika` only. The other two deployments need codes too, or "Adjust" stays there (G12).
- **P0b, the merged recipe list.** 31 of its materials are missing in ERP, on 102 lines of 73 recipes. 28 of them are in the list of 76. The other three come with the 36 items of BR7: `HTME-HOL`, `HTMP-GOR`, and `HTMP-HOL`.
- **P8 W8.** Paper BAs and BAs of ERP do not run side by side, because no BA is typed in two places. They meet in one month only after an outage or a way back (BR21, BR22).
- **P1, Out of scope.** "The parallel run starts with new requests" is now "the first day starts with new requests".
- **Opname Return, "P13, the cutover", and Rework, "P13, the cutover".** "Saldo Awal" comes first only for a product without stock in ERP (BR14). It refuses each item that the item release has brought in.
- **P7, what to make.** It has its own file since 2026-12-30: `docs/modules/production/need/README.md` on `feature/production-need`. It takes the sales from "Issuance" (Q16) and starts with step 2. Question no. 42 for the production team stays, because it asks about today.
- **P1, BR5.** A request can name a product before its launch (user 2026-12-30).
- **Rework, OQ2 (no. 30 and 31).** Returned goods of shops wait for the opname in step 1 (BR26). The answer decides if that is good enough.
- **The reports (part one of P9).** They belong to the go-live release (user 2026-12-29). The sheet closes on the first day, and no screen of ERP had its totals. They have their own QA report (G7).
- **P3 and the rework.** Each Rusak Produksi gets a Bagian, and a kind when the recorder knows it (P3 BR60). The first days of the rehearsal need this entry too.
- **Step 2.** A new row in `docs/prd/README.md` with the status `idea`.

## For `ARC`

- **Runbook.** Write `runbook.md` beside this file: the order of the migrations, the settings of G6, the keys per role, and a short check after the release.
- **Release order.** Release 2 of the items (S12d) waits for the sign-off of release 1 and is planned as the next release (item release BR17). Say where the go-live release comes. Each merge into `staging` before it goes along.
- **The staging server.** The rehearsal needs a copy of the data after release 1, and the stock of the first saved evening at GM, GP, and Gudang Pusat.
- **Dates in the rehearsal.** ERP takes no past date (P1 BR4), and oil belongs to a production date (P1 BR54). So one past day needs one calendar day.
- **Effects at a release.** They reach each Warehouse at once, also without new keys: the end of "Adjust" (P8), and the three parts of an opname.
- **Two new codes for release 1.** `A10M-MAG` and `A10M-MAS` are materials in ERP and new products in the SKU list. When ERP has both with one code, the script finds two more collisions (item release BR3). Then the mapping file needs their rows.
- **System roles.** An account with an `is_system` role sees each page before the "go" (BR12).
- **After a way back.** Requests that stay open hold reservations and refuse the next "Mulai hitung" (Opname Return BR16). Say how an administrator cancels them.
- **Module index.** Add this file to `docs/modules/README.md`.

## Ready

Ready: 2026-12-29, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7).

Added after the user said Ready, without a new rule or example: the check of `staging` at `0534effa2`, the finding on the two papers of a vendor delivery, and Risk 3.

Also on 2026-12-29, approved by the user: the documents of the other slices follow this plan ("Changes to other slices").

Change after the Ready (2026-12-29, approved by the user with the Ready of the reports): the reports go live on the first day.
- **Corrected:** the tab map said that the column "Masuk" of Ringkasan is the output of a month. That was wrong (lesson L688).
- Changed: Problem 1, W2, one term, three rows of keys, one line of the scope, five rows of the tab map, and the settings of G6. New: OQ9. No rule or example changed.

Change after the Ready (2026-12-30, approved by the user): the capacity of a day (P5) comes with P1.
- Changed: one line of the scope, and the settings of G6. No rule or example changed.

Change after the Ready (2026-12-30, approved by the user): the cartons (P6) come with P3.
- Changed: one line of the scope, the row `DB` of the tab map, and the settings of G6. No rule or example changed.

Change after the Ready (2026-12-30, approved by the user): the stock recap has a document of its own.
- Changed: one line of the scope and two rows of the tab map. No rule or example changed.

Change after the Ready (2026-12-30, approved by the user with the Ready of P7): step 2 without DRP.
- Changed: BR4, AC4, W10, C9, OQ4, OQ5, two findings, two lines of the scope, and the row `FCST` of the tab map. Q15 and Q16 replace parts of Q8 and Q9.
- New: BR27, AC33, G13, OQ10, and two findings. The delivery file of the FG Warehouses loses its forecast on the count day.

SA hand-off (2026-12-29, holder Epheyy, SA executor Claude Code in this session):
- **Self-review SA:** pass. 27 rules, 33 examples, 7 abuse cases, and 13 conditions. Each user answer (Q1–Q16) is in the docs. A1 to A9 stay assumptions: the user saw them and changed none. There is no `ui.md`, because there is no screen. The repo check scripts did not run, because Bun is not installed here.
- **Urgent, OQ1:** the stock of GM can still hold the wrong count of 2 December. The purchase recommendation reads it now, so this does not wait for the go-live.
- **Before release 1, G1:** the empty 10 ml atomizer needs an answer first, because release 1 cannot be undone. Also check the two new codes in "For `ARC`".
- **A short way to OQ1, OQ2, and OQ3:** a read-only look at a fresh copy of the live data. The rehearsal of the purchase slice PU2 used such copies of the three deployments on 2026-12-29 ([release note](../../purchase/draft-flexibility/README.md#release-note)).
- **Read first:** G1 to G13, then the timeline. The rules BR11 to BR17 explain its last week.
- **Risk 1, no date:** the first day depends on release 1 and on seven slices that nobody has built yet (W1).
- **Risk 2, P8 reaches further than production:** it ends "Adjust" at each Warehouse of the three deployments (W11, G12).
- **Risk 3, the papers of a delivery:** a vendor without a Packing List stops the receipt, and then GM cannot send the material (W5, G3). Purchasing can ask each vendor for it before BR6 starts.
- **Risk 4, three Warehouses in one day:** a count that is not approved on the count day delays the start of GP (AB7, BR17).
- **Not blocking the runbook:** OQ4 to OQ10. OQ4 and OQ5 are answered, and OQ10 blocks only step 2.
- **Open for `ARC`:** the list "For `ARC`" above, and OQ1 to OQ3.
- **Next:** `ARC`.

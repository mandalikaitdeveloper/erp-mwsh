# Production — materials used, rejects, finished quantity, and leftover mix

Status: requirements Ready on 2026-12-24 (P3 and P4 of the Production roadmap), on `feature/production-result`: no technical design and no code. P4, the leftover mix, is BR48–BR59. P6, the cartons, is BR61–BR64, added on 2026-12-30. Changed on 2026-12-25 for the rework ("Ready")
Owner modules: backend `apps/api/src/modules/application/production/`, contract `packages/shared/src/production/`, frontend `apps/web/src/features/production/` (`ARC` confirms)
Base path: `/api/app/production/result` (`ARC` confirms)
Plans: none yet

This file needs five documents that are not in `staging` yet:

- P1, the production request: branch `feature/production-request`, `docs/modules/production/request/README.md`. "P1 BRn" below points to it.
- P2, the material request: branch `feature/production-material-request`, `docs/modules/production/material-request/README.md`. "P2 BRn" points to it.
- P0b, the recipe rules BR56–BR77: branch `feature/production-recipe-data`, `docs/modules/production/recipe/README.md`.
- P8, the stock adjustment (BA): branch `feature/stock-adjustment-ba`, `docs/modules/warehouse/stock-adjustment/README.md`. "P8 BRn" points to it.
- The rework of returned and half-made goods: branch `feature/production-rework`, `docs/modules/production/rework/README.md`. "Rework BRn" points to it.
- The opname of returned goods: branch `feature/stock-opname-return`, `docs/modules/warehouse/stock-opname-return/README.md`. "Opname Return BRn" points to it.

## Purpose

A production result ("Hasil Produksi") records what a production request made, used, and damaged.
The stock of Gudang Produksi (GP) falls by the used materials.
The FG Warehouse counts the output, and its stock rises.
It also records the leftover mix ("Sisa Racikan") of a request, and which later request used it (P4).

## Problem and impact

- **Problem 1.** The team types the used quantity of each material by hand. It is almost always the output plus the rejects, so the same number is typed many times.
- **Problem 2.** The cause of a reject (vendor or production) stands only in free text. Nobody can add it up, and the text often differs from the typed quantity.
- **Problem 3.** The output becomes good stock at once. No second person counts it, and no Warehouse confirms that it received it.
- **Problem 4.** P1 reserves materials, and P2 brings them. Without a recorded use, a reservation never ends (P1 W4), and the leftover oil is unknown (P2 "Sisa bibit").
- **Problem 5 (P4).** Leftover and spilled mix stands only in free text. A run without oil does not say where its mix came from, and nobody sees how old a leftover is.
- **Who has it.** The staff of GP, who record. The staff of the FG Warehouse, who receive. Admin Produksi and Purchasing, who read the result and the rejects.
- **Outcome.** Each finished request has a counted output, the used quantity of each material, and each reject with its cause. The stock of GP and of the FG Warehouse is correct on the same day.
- **Success signal.** In the rehearsal, ERP and the copy of the spreadsheet show the same GP stock, output, and reject quantity for each item after each day. After the first day, the daily count finds the stock of GP on the shelf. Each difference has a cause. The go-live plan describes both tests (`docs/modules/production/go-live/README.md` BR10 and BR18, on `feature/production-go-live`).
- **Go-live rule (user, P1).** The spreadsheet closes at once. P1, P2, P3, P4, and the rework part of P12 go live together.
- **Affected modules and data.** `production`, `rbac`, `item-stock`, and `item` (the content per carton of a product). Read only: recipe, `warehouse`, `warehouse/supply`.

## Codebase findings

Read on 2026-12-24 at `staging` = `72f15a9da`. The workbook (DECEMBER 2026) is live, so its counts hold for that time only. The run counts below cover 17, 18, 19, 21, and 22 December. 23 December was only partly typed.

### Workbook

- **One block per request.** Each `DAY` tab has the materials with "ACTUAL ISSUED QTY" and "QTY PRODUCT REJECT", then "PRODUCT OK", "PRODUCT REWORK", "PRODUCT REJECT", and free notes. [Certain]
- **The typed use moves the stock.** `PRODUCTION WAREHOUSE` sums "ACTUAL ISSUED QTY" per item and day. For 17 to 23 December this holds for 123 of 126 item-days. The other three are the cartons. [Certain]
- **Use is output plus reject.** 182 of 186 packaging lines match exactly. The four others are `PB2E-GOR` 952 for 1,000 pieces and `PB2E-ONL` 80 for 130 ("50 pcs tanpa vial, untuk event"), and two lines of a rework. [Certain]
- **The cause stands in the notes.** Example: "box 10ml rusak vendor 2". For 26 runs with rejects or notes, the causes add up to the typed reject in 18. In 8 they do not. [Certain]
- **Rejects are large for some materials.** 1 to 23 December has 6,298 rejected pieces. Atomizers lose 19.1% (1,866 of 9,782), shrink wrap 4.8%, sprayers 4.4%, and main bottles 0.9%. On 17 December, 1,125 atomizers of one run came damaged from the vendor. [Certain]
- **"PRODUCT REJECT" is never filled.** It is empty in all 47 finished requests. Damage is always typed per material. [Certain]
- **"PRODUCT REWORK" is the output of a rework run.** It is filled in 3 runs, and all 3 are a rework. It does not count pieces that still need a rework. [Certain]
- **A run ends on its day.** 47 of 48 requests have an output, each on its own production date. 42 made the planned quantity, 5 made less, and none made more. The largest gap is `PP120E-ONL-D` 849 of 1,000 on 19 December. [Certain]
- **The entries come in steps.** The blocks were read three times. The sticker use of 23 December was typed on the evening of 22 December. The output, the bottles, and the notes came next, and the oil and paper came last. [Certain]
- **Oil is typed in ml, often as a calculation.** On 26 of 26 lines, the used oil divided by its recipe ratio is a multiple of 500 ml. The cells hold the calculation: `DAY 2` cell G12 is `=8*400`. The recipe ratio is 0.4, so 400 ml is the oil of one litre of mix, and 8 reads as 8 litres. The sheet names no unit for the 8. 13 of the 16 oil cells of 21 and 22 December have this form. [Certain] for the cells, [Likely] for the litres (OQ1).
- **The oil of a day closes to zero.** Received minus used minus returned is 0 for 79 of 81 oil-days from 1 to 22 December. The two others are one lot: 7,500 ml `FO-ONL` came on 18 December and was used on 19 December. [Certain]
- **The mix does not follow the output.** A 2 ml run of 1,000 pieces uses 3,000 ml of mix, not 2,000. The leftover mix fills a second request without oil, for example `V2E-ONL` 1,000 and then 130. A leftover can also fill another size [Likely]: `A10M-NO1` 800 used its whole mix, and 72 more were made without oil on the day of `V2E-NO1`. So the oil of one request cannot be compared with its own output. [Certain] for the numbers.
- **Use can be above the booked stock.** `DW110E-GOR-T` 300 used 321 `DP-GGMFK` on 22 December, and the stock at GP was 191. The spreadsheet lets it go below zero. [Certain]
- **A rework uses only some lines.** The rework of 18 December made 1,838 pieces. It used 2,001 bottles (163 rejected) and only 850 plate stickers. It used no oil and no box. [Certain]
- **Cartons follow another cell.** The stock of `BUK-P` falls by "TOTAL DUS" of the blocks: 15, 57, and 25 on 17, 18, and 19 December. It is empty or 0 on 6 of 19 days (3, 10, 11, 12, 21, and 22 December). [Certain]
- **Only full cartons count** (read on 2026-12-30). In 11 of 12 blocks of 17 to 19 December, the cartons are the pieces divided by "ISI ITEM PER DUS", rounded down. The rest stands in "SISA". 1,000 pieces of 10 ml are 3 cartons of 270, and 190 are left. [Certain] On 14 of the 18 December days with a number, the use of `BUK-P` is within 2 cartons of a calculation. It rounds down per product and uses 36 for each product of 110 and 120 ml, and `DB` for the other sizes. The rework of a day counts as one sum ÷ 36. [Certain]
- **Some cartons are missing.** On 3, 10, and 11 December no carton is recorded, and on 7 December one of two products has none. Together this is about 120 full cartons. [Likely]
- **A carton of a rework can hold several products.** On 5 December, 791 pieces of 12 products used 22 cartons. Full cartons per product would be 15. [Likely]
- **The sheet has several contents per carton.** The production team said on 22 December: 36 for 110 and 120 ml. An unused block shows 36 for 2 ml and 10 ml too. So a typed 36 proves nothing for a display or a hampers. [Certain]

| Products | `DB` | `PRODUCTION OUTPUT` of November | Recorded in December |
|---|---|---|---|
| Bottle of 110 and 120 ml | 48 | 36 | 36 |
| Display of 110 and 120 ml | 48 | 48 | 36 |
| Hampers | – | 14 | 36 fits the 26 cartons of 14 December |
| 100 ml | 64 | 36, display 48 | – |
| 15 ml | 160 | 270 | – |
| 10 ml | 270 | 270 | 270 |
| 2 ml | 900 | "CEK MANUAL" | – |

- **Spills and samples are notes.** Examples: "tumpah racikan 962ml" and "botol diambil qc 5". The 5 bottles are inside the 163 rejected bottles. [Certain]

### Workbook, leftover mix (P4)

These counts cover 17 to 22 December, and the `DAY` tabs of 26 to 29 October.

- **Runs without oil.** 18 requests have the text "SISA RACIK", with 552 planned pieces. None records an oil. [Certain]
- **The source is not written.** Each of the 18 has a run of the same day with the same oil and ratio. 5 of them have two such runs, for example `A10M-NO1` 72 with `V2E-NO1` 900 and `A10M-NO1` 800. [Certain] So a system can propose the source, but it cannot always decide.
- **Another product.** 4 of the 18 have no such run of the same FG, for example `PW110P-SED` 2 with `V2P-SED` 100. [Certain]
- **Few notes.** 5 of 47 finished requests have a note with a leftover or a spill in ml, 7 notes in total. Leftovers are 30 to 85 ml. One spill is 962 ml. [Certain]
- **A leftover can wait for days.** On 29 October, `A10M-GOR` 2,700 has the note "pakai sisa racik ext 785ml". The last earlier use of its oil was on 24 October. On 18 December, a note names a mix of 9 December. [Certain] for the notes, [Likely] for the age.
- **Normal runs use it too.** 4 normal runs of October name an old mix of 230, 300, 450, and 785 ml. In 3 of them, the typed oil alone covers 95% to 98% of the recipe need. So the typed oil is new oil only. [Likely]
- **Another ratio.** `A10M-UNS` 2,000 on 28 October has "pakai racikan P dijadikan EDP 230ml". A mix with a high ratio became one with a low ratio. [Certain]
- **Mixed on the day before.** On 18 December, `PP120E-ONL-D` 103 records 30,000 ml `FO-ONL` and needs 3,770. The next day, 849 pieces record 7,500. Both days together fit the bottles within 1%. [Certain] for the numbers, [Likely] for the reason.
- **A calculated leftover is wrong.** 9 of 9 runs of 10 ml prepare 10.0 ml per piece. The recipe with its overfill gives 10.5. For 1,000 pieces, this error is 500 ml, far above a real leftover. [Certain] So the team must type the leftover.

### ERP

- `apps/api/src/lib/item-stock-ledger.ts` is the only writer of item stock. It refuses a balance below zero (`STOCK_INSUFFICIENT`), and it can use up a reservation in the same step.
- **No past date.** A movement has the time of its posting ([ADR 0023](../../../architecture/0023-live-stock-quantity-model.md)). A report per production day must read the date of the document.
- **Frozen Warehouse.** During an opname, each posting at that Warehouse is refused ([item-stock](../../warehouse/item-stock/README.md) BR57).
- **RM has no REJECT stock at a normal Warehouse.** Only the QC Warehouse can hold it. So rejected material at GP can only leave the stock, with a record.
- **QC needs a PO.** The QC module cannot inspect the output of a production (`apps/api/prisma/schema.prisma:3587`).
- The mark "Gudang Utama FG" names the FG Warehouse ([supply](../../warehouse/supply/README.md) BR9).
- The production module has only the recipe.

### Not found

- A record of used materials, a reject with a cause, and an output of production.
- A stock movement type for production use and production output.
- A link between a stock movement and a production request.
- A mix, a semi-finished product, or a by-product. No table and no document has one (P4).

### Practice

- **Good, damaged, and a cause.** Dynamics 365 reports a good quantity, an error quantity, and an error cause, for example Material ([report as finished](https://learn.microsoft.com/en-us/dynamics365/supply-chain/production-control/tasks/report-production-order-finished)).
- **Real use can differ from the recipe.** Odoo has a setting per recipe: blocked, allowed, or allowed with a warning ([bill of materials](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/manufacturing/basic_setup/bill_configuration.html)).
- **Less than planned.** Odoo asks if the rest becomes a second order. The first order closes with the produced quantity ([backorders](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/manufacturing/workflows/manufacturing_backorders.html)).
- **Loss lowers the output.** ERPNext records a process loss that lowers the finished quantity and moves no stock of its own ([stock entry](https://docs.frappe.io/erpnext/stock-entry)).
- **Rework is not output yet.** SAP counts a rework quantity as output only after the rework ([rework and confirmation](https://help.sap.com/saphelp_46C/helpdata/EN/b1/c05187439a11d189410000e829fbbd/content.htm)).
- **Mix as an item.** SAP makes the bulk in one order, and a filling order uses it ([process order](https://help.sap.com/saphelp_470/helpdata/en/89/a435ce461e11d182b50000e829fbfe/content.htm)). That needs an item, a stock, and an opname for each scent and ratio. The user chose a record instead (Q19).
- **Stored bulk needs a label.** The ASEAN guideline for cosmetics asks for a label on stored bulk. It names no longest storage time ([6.4.4](https://asc.com.ph/rules_by_category/cosmetics/asean-definition-of-cosmetics-and-illustrative-list-by-category-of-cosmetic-products/asean-guidelines-for-cosmetic-good-manufacturing-practice/)). The Indonesian rule (CPKB) was not readable, so it is not checked.
- **The content of a box belongs to the item.** In ERPNext, an item has its own unit conversions, for example a box with the factor 10 ([item](https://docs.frappe.io/erpnext/item.md)).

### Recommendation

One result per production request. The staff save it in steps and post it once. They type the output and the rejects per cause, and the system calculates the use. The FG Warehouse counts the output before it becomes stock.
For the leftover mix, two optional ml fields and a source are enough. The oil already left the stock at the finish, so the mix is a record and not a stock.

## Weak points of the request

1. **W1. Some atomizers have no line.** For the 10 ml products of P1 OQ4, the empty atomizer and the finished product share one SKU after the item release. The recipe then has no atomizer line (P1 W10), so nobody can record the use or the rejects. In December this is 7,523 used and 626 rejected pieces of `A10M-NO1`, `A10M-ONL`, `A10M-GOR`, and `A10M-HOL`. P1 OQ4 needs an answer before the go-live.
2. **W2. A rework can count goods twice.** Its output becomes good stock. The pieces that went into the rework must leave the stock too. The rework file owns that step (Rework BR20), so P3 cannot release a rework without it (BR30).
3. **W3. One missing sticker holds the whole output.** The user chose to refuse the finish when the stock of GP is too low (Q4). The FG Warehouse then cannot receive the goods until someone corrects the stock.
4. **W4. The materials have no second check.** Another person counts the output, but nobody confirms the use and the rejects. Only an opname at GP finds a wrong entry.
5. **W5. Stock is late until the finish.** Before it, ERP still shows the used materials at GP. The reserved part is safe. Rejects above the reservation still look free, and another document can take them. An opname in between would count the used materials as lost, and the finish would need them again. So an opname at GP cannot start before the request is finished and counted (Opname Return BR16).
6. **W6. The calculated use trusts the recipe.** The spreadsheet has `SHR-HB` 2 per piece, and all runs used 1. P0b sets it to 1. With the old number, each run would book the double quantity. So import the merged recipes first.
7. **W7. The proposal of cartons is as good as the content per carton.** The sheet has several contents for displays, hampers, 15 ml, and 100 ml (OQ10). A wrong content gives a wrong proposal, and only the recorder can see it.
8. **W8. The reject cause is not a claim.** ERP then knows how much came damaged from a vendor, but not from which PO or lot. That needs P10 and P11.
9. **W9. An overrun moves the shortage.** A request with many rejects takes stock from another accepted request (BR22). That request then lacks it, and Admin Produksi must ask GM again. The user accepts this, because the pieces are already used (Q18).
10. **W10. Nothing asks for cartons.** Cartons are in no recipe. So they have no Kekurangan, no reservation, and no proposal in P2, but a finish needs them in stock. Admin Produksi must add `BUK-P` to a material request by hand (P2 BR9). The user chose this (Q30): on 30 December GP has 689 cartons (`REKAP STOCK`), and the highest recorded day of the month used 83.
11. **W11. The leftover is as good as its entry.** Both ml fields are optional (Q23). An empty field can mean "no leftover" or "forgotten". So a later use above the recorded quantity is marked, not refused (BR55). After the receipt, nobody can add a forgotten leftover (BR29). It is then never in the list.
12. **W12. Nobody limits the age.** The user wants the age visible, without a limit (Q20). ERP cannot say if an old mix is still good. QC must give a number first (OQ9).
13. **W13. The plan does not know the leftover.** P1 still asks for the full oil of a request that will use an old mix. The rest of the oil goes back to GM on the same day (P2 BR26).
14. **W14. Mix from before the go-live has no source.** A Sisa racik cannot finish without one (BR50). So GP uses up or throws away its old mix before the first day of ERP.
15. **W15. A carton that is filled later is in no result.** The loose pieces of several results can fill one more carton. Nobody records this carton, so the stock of `BUK-P` can be too high until the next opname (OQ11).

## Terms

| Term | Meaning |
|---|---|
| Hasil Produksi | The record of one production request. In this file: result |
| Request | The production request ("Permintaan Produksi") of P1 |
| GP | The production Warehouse of the request |
| Gudang FG | The Warehouse with the mark "Gudang Utama FG" |
| Hasil | The number of good pieces that the request made. In this file: output |
| Rusak vendor | The pieces of a material that came damaged from the vendor |
| Rusak produksi | The pieces of a material that the production damaged, preparation included |
| Bagian, Jenis Kerusakan | A part of production, for example Press, and a kind of damage, for example "Patah leher". Both come from the lists of the report file (`docs/modules/production/report/README.md`, on `feature/production-reports`). "Report BRn" points to it |
| Terpakai | The quantity of a material that leaves GP: in the output plus rejected |
| Standar | The recipe quantity for the output that was made. Half-made pieces count for a line that they already have |
| Selisih | Terpakai minus Standar |
| Racikan | The mix of oil and alcohol that a Produksi biasa prepares |
| Kadar | The share of oil in a Racikan: ml of oil ÷ ml of oil and alcohol per piece. It counts all these lines of the recipe and is rounded half-up to 2 decimals, for example 0.3. In this file: ratio |
| Sisa Racikan | The ml of its Racikan that a request has left after its own pieces, before another request takes any. Half-made pieces are own pieces. In this file: leftover |
| Setengah jadi | Pieces that are filled but not packed (Rework BR26 to BR28). In this file: half-made |
| Isi per kardus | The pieces in one full carton of a product. In this file: content per carton |
| Loose pieces | The pieces of an output that do not fill a carton. The screen calls them "sisa" |
| Tumpah | The ml of a Racikan that was spilled or thrown away during the request. It is not a part of the leftover |
| Asal racikan | A Produksi biasa whose Racikan another request uses or can use (BR53). In this file: source |
| Racikan lama | The Racikan of a source that a Produksi biasa uses beside its own |
| Sisa racik | The Jenis of a request that has no oil of its own (P1). It fills pieces with the Racikan of a source |
| Sisa bibit | What GP received of an oil for a production day, minus its recorded use and its returns (P2) |
| Bahan pengganti | A material, or another option of the recipe set, that takes the place of a recipe line for some or all pieces |
| BA Ganti Bahan | The numbered approval of a Bahan pengganti |
| Urutan stok | The order in which requests get the stock at GP (P1 BR30) |
| Free stock | Stock at GP that no request, transfer, or BA has reserved. It comes from rounded packs, from goods for later days, and from finished requests |

## Actors and permissions

The position that holds a key is role data. The proposed names are for `ARC` to confirm.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Reader | See a result and its history | `production:result:read` (Lihat) | GP or Gudang FG of the result | planned |
| Recorder (staff of GP) | Save, finish, reopen, and undo a result; ask for a Bahan pengganti; throw away a leftover | `production:result:write` (Kelola) | GP | planned |
| Replacement approver | Approve or refuse a BA Ganti Bahan of another person | `production:result:approve-replacement` | GP | planned |
| Receiver (staff of Gudang FG) | Count and receive an output, or give it back | `production:result:receive` | Gudang FG | planned |
| Admin Produksi | Create a request for the rest | `production:request:write` (P1) | GP | planned |
| Item editor | Set the content per carton of a product | `item:fg:write` (exists) | global master data | planned |

A user acts for a Warehouse only with access to it ([access-scope](../../warehouse/access-scope/README.md)). A reader of Gudang FG without access to GP sees the output, but not the materials and not the leftovers.

## Scope

In scope:

- The result per request: output, cartons, rejects per cause, and used materials.
- The content per carton of a product, and a proposal of the number of cartons (P6).
- The stock posting at GP, and the count and receipt at Gudang FG.
- The replacement of a material during or before the production, with its BA.
- The correction before the receipt.
- The leftover and the spill of a request in ml, the source of a Sisa racik, and the use of a Racikan lama (P4).
- The list of leftovers with their age, and the throwing away of a leftover (P4).

Out of scope:

- A Racikan as an item with a stock and an opname (Q19).
- A calculated leftover, a limit for its age, and a label for its container.
- A label for a carton, a need of cartons in P1 and P2 (Q30), and a check that refuses a number of cartons.
- The rework of returned and half-made goods: the source pieces, the test, and the failed pieces (the rework file).
- A stock of rejected materials, a claim to a vendor, and lots (P10, P11).
- QC of the output. The user chose a count by Gudang FG instead (Q2). A Rework can need a test before its start (Rework BR14).
- Production cost.
- Reports over many requests. They stand in the report file (`docs/modules/production/report/README.md`, on `feature/production-reports`).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | An accepted request has one result. A request with another P1 status has none | user 2026-12-24 (Q1); workbook (one block per request) | service, DB constraint | planned |
| BR2 | The recorder starts the production with the button "Mulai Produksi". The request gets the status "Sedang Diproduksi". It then accepts no new date, no new quantity, and no cancel. Before the start, no entry of the result can be saved. A Rework can first need a test by QC (Rework BR14) | user 2026-12-24 (Q14); P1 BR33, BR39 | service | planned |
| BR3 | The production can start before its date, and also with a shortage | workbook (stickers on the evening before); P1 BR23 | service | planned |
| BR4 | The start ends an open new quantity of P1 BR35. The old quantity stays. The page says so before the start | derived from P1 BR39 | service, page | planned |
| BR5 | The start moves no stock, and the request keeps its place in the Urutan stok. From then on, an acceptance, a new date, or a new quantity of another request never takes its reserved stock. Of the actions of other requests, only an overrun can (BR22). A return of oil still can (P1 BR43). No opname runs at GP while a request is started (Opname Return BR16) | user 2026-12-24 (Q14); user 2026-12-28 (Opname Return Q2) | service | planned |
| BR6 | In the status "Sedang Diproduksi", the recorder can undo the start with a reason. The request gets the status "Diterima" again, and the entries are cleared. The history keeps them. P1 BR30 applies to it again. The page names the stock that it loses before the confirmation | user 2026-12-24 (Q14) | service | planned |
| BR7 | The recorder can save an incomplete result as often as needed. A save moves no stock. An empty field is not 0. Only an empty Rusak field (BR9), "Gagal", and "Setengah jadi" count as 0 (Rework BR18, BR26). In each number field, a point separates thousands and a comma separates decimals: `1.000` is 1,000 | user 2026-12-24 (Q1) | service, form | planned |
| BR8 | The output is a whole number from 0 to the quantity of the request. More pieces need their own request of the Jenis Sisa racik. Output plus half-made pieces is at most the quantity too (Rework BR26) | workbook (0 of 47 above the plan); P1 BR3; user 2026-12-24 (Q15) | service, form | planned |
| BR9 | Each packaging line has a Rusak vendor and a Rusak produksi. Each is 0 or more, and an empty one counts as 0. A line can have a note. BR60 splits both by Bagian and kind | user 2026-12-24 (Q3); workbook (notes) | service, form | planned |
| BR10 | The system calculates the Terpakai of a packaging line: pieces that got the material × the recipe quantity per piece + Rusak vendor + Rusak produksi. Half-made pieces got each material that the recorder ticks for them (Rework BR26). It uses the lines that P1 BR27 copied, and it rounds by P1 BR11 | user 2026-12-24 (Q3); workbook (182 of 186) | service | planned |
| BR11 | The recorder can change a calculated Terpakai with a reason. It is never below the two rejects together | user 2026-12-24 (Q3); workbook ("50 pcs tanpa vial") | service, form | planned |
| BR12 | Rejected pieces leave the stock of GP as a part of the Terpakai. They get no stock of their own. The result keeps the quantity per cause | item-stock (RM has no REJECT stock at GP); roadmap P10 | service | planned |
| BR13 | In a Produksi biasa and a Sisa racik, the result has no field for a rejected finished product. Its materials are typed as rejects. A Rework has the field "Gagal" (Rework BR18) | user 2026-12-24 (Q10); workbook (0 of 47) | contract, form | planned |
| BR14 | The recorder enters the use of each oil in ml, above 0, with at most 2 decimals. With a Racikan lama (BR52) and in a Rework, 0 is allowed too. The number is new oil only | user 2026-12-24 (Q5): the team knows this from the sheet; Q21; user 2026-12-24 (A14) | service, form | planned |
| BR15 | The oil is recorded once, in the request that prepares the Racikan. A Sisa racik has no oil field, and it names its source (BR50) | workbook (leftover runs without oil); P1 Jenis | service, form | planned |
| BR16 | The form shows the Sisa bibit of the production day for each oil: received, returned, used in other results, used here, and the rest. For a return to GM (P2 BR27), a saved use counts before the finish too. So GP cannot return oil that a saved result has used. The rest can be below 0, and the form then marks it | derived from BR14; P2 BR26 to BR28 | service, form | planned |
| BR17 | An item with "Tidak dilacak stok" has no entry and moves no stock | P1 BR17 | service | planned |
| BR18 | A result has a number of cartons: a whole number of 0 or more. The stock of the carton item at GP falls by it. The system proposes the number (BR62), and the recorder can change it. The carton item is a setting, first `BUK-P` | user 2026-12-24 (Q9, Q16) and 2026-12-30 (Q28); workbook ("TOTAL DUS") | service, form | planned |
| BR19 | "Selesai Produksi" needs the output, the cartons, and in a Produksi biasa the use of each oil. In a Sisa racik, it needs the source and its ml (BR50, BR54). It also needs the pieces of each approved Bahan pengganti, and in a Rework the Terpakai of each line, which the system fills in (BR30). 0 is allowed there. The lines of BR60 are complete for each Rusak produksi. It is refused while a BA Ganti Bahan of the request waits | derived from BR7, BR33 | service, form | planned |
| BR20 | "Selesai Produksi" takes the Terpakai of all items and the cartons out of GP in one step, or nothing. The movements have the time of the finish. The result keeps the production date of the request. The same step moves the source pieces and the failed pieces of a Rework, and half-made pieces (Rework BR20, BR27) | user 2026-12-24 (Q1); ADR 0023 | service | planned |
| BR21 | "Selesai Produksi" is refused when GP has less of an item than its Terpakai, or fewer cartons than the entered number. In a Rework, too few source pieces refuse it too (Rework BR20). A request can always use its own reservation. Above it, stock that a transfer or a BA has reserved does not count. For an oil, the usable stock is received minus returned minus the use of the finished results of that production day. An unfinished result never blocks another finish. The message names each item, its Terpakai, the usable stock, and the missing quantity. The entries stay | user 2026-12-24 (Q4); P1 BR42, BR43, BR54; P2 BR25; user 2026-12-28 (Opname Return Q9) | service, page | planned |
| BR22 | A Terpakai above the own reservation takes the free stock first, then the reservations of requests without a start, and then those of started requests. In each group, the last in the Urutan stok loses first. The page names each request that loses stock before the user confirms | user 2026-12-24 (Q18); P1 BR53; user 2026-12-24 (A10) | service, page | planned |
| BR23 | The finish releases what the request reserved and did not use. P1 BR30 gives it to the other requests | P1 BR30 | service | planned |
| BR24 | A finish with an output above 0 sets "Menunggu Gudang FG". The output is not stock yet. A finish with the output 0 sets "Selesai". The page first asks to confirm the 0, because it is final. With half-made pieces it is not final (Rework BR28) | user 2026-12-24 (Q2); derived | service | planned |
| BR25 | A receiver counts the output and enters the number (BR7). When it equals the output, Gudang FG gets it as GOOD stock at once, and the request has "Selesai". This also ends the reservation of failed and half-made pieces at GP (Rework BR23, BR28) | user 2026-12-24 (Q2) | service, form | planned |
| BR26 | When the count differs, the receiver cannot receive. The receiver gives the output back with the counted number. The request gets the status "Hitungan Beda", and no stock moves. For a typing error, the recorder corrects the output. For lost or broken pieces, the recorder also types their materials as Rusak produksi. In a Rework, the recorder types them as failed instead (Rework BR23) | user 2026-12-24 (Q8) | service, form | planned |
| BR27 | A user who saved or finished the result cannot receive its output | P1 BR26, P2 BR18; S14; user 2026-12-24 (Q15) | service | planned |
| BR28 | In "Menunggu Gudang FG" or "Hitungan Beda", the recorder can open the result again with a reason. All used materials and the cartons go back into GP in one step. The pieces of a Rework and half-made pieces move back too (Rework BR23, BR28). The status is "Sedang Diproduksi", and the entries stay. The request can take stock back from requests behind it. The page names them before the confirmation | user 2026-12-24 (Q8); S13 | service | planned |
| BR29 | A result with the status "Selesai" never changes. The one exception is a result with half-made pieces only (Rework BR28). A correction is a BA of P8. A forgotten leftover cannot be added then, but the request stays a possible source (BR55) | user 2026-12-24 (Q8); user 2026-12-24 (A20) | service | planned |
| BR30 | In a Rework, the system fills in the Terpakai of each packaging line (Rework BR19). The recorder can change it without a reason, and can add another line of the recipe. The finish takes the source pieces out of "Gudang Return" of GP (Rework BR20) | workbook (850 of 1,838); P1 W3; user 2026-12-24 (Q16); user 2026-12-25 (Rework Q1, Q14) | service, form | planned |
| BR31 | When the output is below the quantity, the request still closes. After "Selesai", the page offers a new request with the same FG, Jenis, and GP, and with the missing quantity. Half-made pieces are not missing (Rework BR26). A Rework offers the pieces that are not worked (Rework BR22) | user 2026-12-24 (Q7) | service, page | planned |
| BR32 | The recorder can ask for a Bahan pengganti from the acceptance until the finish. It names the largest number of pieces, a reason, and what changes: one line and its new item, or one recipe set and its other option. An option changes with all its items. The BAs for one line or one set never cover more pieces than the request has | user 2026-12-24 (Q6); P1 Q5 | service, form | planned |
| BR33 | Each Bahan pengganti needs a BA Ganti Bahan, which another person approves or refuses with a reason. This also holds for another option of the same recipe set. The page names each request that loses stock before the approval | user 2026-12-24 (Q6, Q13); changes P1 BR13 | service | planned |
| BR34 | The server gives the BA Ganti Bahan a number in the format of P8 BR14, with the type `GB`. The BA moves no stock | user 2026-12-24 (Q6); P8 BR14; user 2026-12-24 (Q16) | service | planned |
| BR35 | An approved Bahan pengganti is a line of the request. A new item gets the quantity per piece of the replaced line. An option keeps the quantities of the recipe. The Kebutuhan of each old and new line follows the number of pieces. P1 BR30 and P2 BR3 then use the new Kebutuhan. A new quantity below the approved pieces becomes the limit. A cancel of the request cancels a waiting BA | derived from Q6 | service | planned |
| BR36 | In the result, the recorder enters how many pieces got the Bahan pengganti, at most the approved number. The replaced line counts for the other pieces | derived from BR10, BR32 | service, form | planned |
| BR37 | An oil, an alcohol, and an item with "Tidak dilacak stok" cannot be replaced or be a Bahan pengganti. The source line of a Rework cannot be replaced either (Rework BR5) | derived: another oil is another perfume; user 2026-12-24 (Q16) | service | planned |
| BR38 | During an active opname at GP, the start, the finish, and the reopening are refused. The opname cannot start while a request is started or its output waits for the count (Opname Return BR16). During an active opname at Gudang FG, the receipt is refused. The give-back passes | item-stock BR57; user 2026-12-28 (Opname Return Q2, Q7) | service | planned |
| BR39 | The finish needs a Warehouse with the mark "Gudang Utama FG". Without it, the finish is refused, and the message says what to set | supply BR9 | service | planned |
| BR40 | The result shows Standar, Terpakai, and Selisih per item. A Selisih refuses nothing. For an oil, the page says that the Racikan can also fill a Sisa racik. It shows the leftover, the Tumpah, the Racikan lama, and each request that used this Racikan | roadmap P3, P4; Odoo practice; workbook | page | planned |
| BR41 | The list "Terima Hasil Produksi" has 25 results per page. It has a search on number and FG, and filters for status and production date | user 2026-12-24 (Q12); filters derived | service, page | planned |
| BR42 | Its first tab "Perlu Tindakan Saya" holds the outputs that the user can receive now. The menu item shows the count as a badge | user 2026-12-24 (Q12); ux-flow BR16, BR17 | service, page | planned |
| BR43 | In the request list of P1, "Perlu Tindakan Saya" also holds, for a recorder, each started request with a date before today and each "Hitungan Beda". For a replacement approver, it holds each BA Ganti Bahan that waits | derived from P1 BR45 | service, page | planned |
| BR44 | There is no Surat Jalan for an output | user 2026-12-24 (Q11): GP and Gudang FG are in one building | page | planned |
| BR45 | The result shows its history: each start, save, finish, give-back, reopening, receipt, BA, and thrown-away leftover, with the user, the time, the old and new values, and the reason | S02, S14 | service, page | planned |
| BR46 | The oil field also accepts a calculation with numbers, `+`, and `*`, for example `8*400`. It reads numbers as BR7 says: `3.200` is 3,200 ml, and `3,2` is 3.2 ml. The form shows the result in ml before the save, and only the result is saved. Any other text is refused, `3.2` too | workbook (13 of 16 cells); user 2026-12-24 (Q17) | form | planned |
| BR47 | Next to the oil field, the form shows the Kebutuhan of the recipe and the Racikan that the entry gives: use ÷ recipe ratio, in litres. It is information only. The field starts empty | user 2026-12-24 (Q17) | form | planned |
| BR48 | Only a Produksi biasa has the fields "Sisa Racikan" and "Tumpah", each in ml, 0 or more, with at most 2 decimals. Both are optional, and an empty one means "not recorded". At the finish, both together are at most the Racikan that the request had: (new oil + oil in the Racikan lama) ÷ ratio | user 2026-12-24 (Q19, Q23); workbook (5 of 47); user 2026-12-24 (A11) | service, form | planned |
| BR49 | A Racikan is a record. It has no item, no stock, and no opname, and BR48 to BR59 move no stock. Its oil left GP at the finish of the source (BR20) | user 2026-12-24 (Q19) | service | planned |
| BR50 | A Sisa racik needs one source before "Selesai Produksi". For this, the request keeps the oil, its ml per piece, and the ratio of its recipe from the acceptance on, without a Kebutuhan | user 2026-12-24 (Q22); P1 BR7, BR27 | service, form | planned |
| BR51 | For a Sisa racik, the system proposes the source: a Produksi biasa of the same GP and production date, with the same oil and the same ratio. With exactly one, the field is filled in, and the recorder can change it. With several, the recorder picks | user 2026-12-24 (Q22); workbook (5 of 18 have two); user 2026-12-24 (A12) | service, form | planned |
| BR52 | A Produksi biasa can name one Racikan lama: its source and its ml. Both fields are optional, but each needs the other | user 2026-12-24 (Q21); workbook (4 runs in October); user 2026-12-24 (A15) | service, form | planned |
| BR53 | A source is another Produksi biasa of the same GP, with the same oil, from "Sedang Diproduksi" on. Its ratio is equal or higher. With a higher ratio, the page shows "Kadar beda". A lower ratio is refused. A source never uses the Racikan of the request that names it, also not through a third request | user 2026-12-24 (Q24); derived | service, form | planned |
| BR54 | The used ml is what leaves the source, before new alcohol. For a Sisa racik, the system calculates it: (output + half-made pieces) × oil per piece ÷ ratio of the source, rounded as in BR10. The recorder can change it, above 0. Only without output and half-made pieces, 0 is allowed. For a Racikan lama, the recorder types it, above 0 | user 2026-12-24 (Q21, Q22); user 2026-12-24 (A12) | service, form | planned |
| BR55 | The rest of a leftover is the leftover minus the uses of finished results minus what was thrown away. It is never below 0. A use above the rest is not refused, and the form marks it. A source without a recorded leftover stays allowed. A reopening of the using result gives its ml back | user 2026-12-24 (Q21); derived from BR49; user 2026-12-24 (A13) | service, form | planned |
| BR56 | A leftover shows the date and the age of its Racikan in days. The date is the day of "Mulai Produksi" of the request. When the request used a Racikan lama with an older date, the older date counts. No age is refused | user 2026-12-24 (Q20); user 2026-12-24 (A16) | service, page | planned |
| BR57 | The request list has the tab "Sisa Racikan" with each finished Produksi biasa that has a rest above 0. It has 25 per page, the oldest Racikan first, and a search on number, FG, and oil | user 2026-12-24 (Q25) | service, page | planned |
| BR58 | In this tab, the recorder throws away a leftover: ml above 0 and at most the rest, with a reason. It is a record of its own, so BR29 does not stop it. It is final, and it also passes during an opname | user 2026-12-24 (Q25); user 2026-12-24 (A17) | service, form | planned |
| BR59 | The start of a source cannot be undone (BR6) while a started or finished request names it. The message names that request. It also cannot be undone after a part of its leftover was thrown away. A reopening of the source passes. Until its next finish, its leftover is not in the tab | derived from BR50; user 2026-12-24 (A18) | service, page | planned |
| BR60 | The recorder splits each Rusak produksi into lines: a Bagian, an optional Jenis Kerusakan, and a quantity above 0 with the decimals of the Rusak field. A chosen kind proposes its Bagian, and the recorder can change it. At "Selesai Produksi", the lines add up to exactly the Rusak produksi. A save passes without this. The recorder can also split a Rusak vendor by kind. These lines have no Bagian and are together at most the Rusak vendor. The form offers only active entries, and only kinds of the same cause (Report BR25, BR26, BR29) | user 2026-12-29 (reports, Q3 and Q14); workbook (13 of 44 damage notes of 21 and 22 December name a kind) | service, form | planned |
| BR61 | An FG can have a content per carton: the pieces in one full carton, a whole number of 1 or more. It belongs to the product and not to its size, because a display or a hampers can have another content. A finished result keeps the content of its finish | production team 2026-12-22 (36 for 110 and 120 ml); workbook; ERPNext practice; user 2026-12-30 (A21, A26) | service, DB constraint | planned |
| BR62 | In a Produksi biasa and a Sisa racik, the system fills in the number of cartons: the output divided by the content per carton, rounded down. Half-made pieces do not count. The number follows the output until the recorder changes it. This change needs no reason, and the proposal stays visible | user 2026-12-30 (Q28); workbook (11 of 12 blocks); user 2026-12-30 (A22) | service, form | planned |
| BR63 | A Rework and a product without a content per carton have no proposal. The field starts empty and is required (BR19). A carton of a rework can hold several products. It counts once, in one of these results. Each result also has its own full cartons | user 2026-12-30 (Q29, A23); workbook (5 December) | service, form | planned |
| BR64 | The result and the receive form show the number of cartons and the content per carton. They also show the loose pieces when there are any: the output minus the cartons × the content. For a Rework and for a product without a content, they show the number only | derived from Q28; user 2026-12-30 (A24, A25) | page | planned |

## States

These states extend the states of P1. They start at "Diterima".

| From | Action | To | Actor |
|---|---|---|---|
| Diterima | Start ("Mulai Produksi") | Sedang Diproduksi | recorder |
| Sedang Diproduksi | Save | Sedang Diproduksi | recorder |
| Sedang Diproduksi | Undo the start | Diterima | recorder |
| Sedang Diproduksi | Finish, output above 0 | Menunggu Gudang FG | recorder |
| Sedang Diproduksi | Finish, output 0 | Selesai | recorder |
| Menunggu Gudang FG | Count is equal | Selesai | receiver (BR27) |
| Menunggu Gudang FG | Count differs | Hitungan Beda | receiver (BR27) |
| Menunggu Gudang FG, Hitungan Beda | Open again | Sedang Diproduksi | recorder |
| Selesai, with half-made pieces only | Open again (Rework BR28) | Sedang Diproduksi | recorder |

A BA Ganti Bahan has its own states: "Menunggu Persetujuan", then "Disetujui", "Ditolak", or "Dibatalkan" (by the recorder before the decision, or by a cancel of the request).

## Acceptance criteria

GP has the Kode gudang `PRD`. WFG has the mark "Gudang Utama FG". R1 and R2 are recorders at GP. V1 is a replacement approver at GP. F1 is a receiver at WFG. S1 is Admin Produksi. Today is 22 December.

Request PA: `PP120E-NO1`, Produksi biasa, 400 pieces, 22 December, accepted. Request PB: `PP120E-SIG`, 200 pieces, 23 December, accepted. The numbers are close to the run of 21 December in the workbook.

| Item | Per piece | Stock at GP | Reserved by PA | Reserved by PB |
|---|---|---|---|---|
| `FO-NO1` (daily return, 22 December) | 48.8 ml, ratio 0.4 | 23,000 | 19,520 | – |
| `MBC-120DB` | 1 | 400 | 400 | – |
| `SHR-HB` | 1 | 1,000 | 400 | 200 |
| `SPRY-G120` | 1 | 420 | 400 | 20 |
| `MB120V1-DB` | 1 | 400 | 400 | – |
| `PHB120E-NO1` | 1 | 500 | 400 | – |
| `SP120E-NO1` | 1 | 400 | 400 | – |
| `BUK-P` (cartons) | – | 100 | – | – |

`PP120E-NO1` has 36 pieces per carton. "The entries of PA" are: output 373, cartons 10, `FO-NO1` 18,000 ml, and the rejects of this table.

| Item | Rusak vendor | Rusak produksi | Terpakai |
|---|---|---|---|
| `FO-NO1` | – | – | 18,000 |
| `MBC-120DB` | 2 | 0 | 375 |
| `SHR-HB` | 0 | 9 | 382 |
| `SPRY-G120` | 0 | 20 | 393 |
| `MB120V1-DB` | 0 | 7 | 380 |
| `PHB120E-NO1` | 7 | 2 | 382 |
| `SP120E-NO1` | 1 | 4 | 378 |

In each example, the recorder has given each Rusak produksi to the Bagian Press, so its lines are complete (BR60). AC69 to AC71 show the other cases.

Each AC starts from these tables unless it says otherwise.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR2, BR7 | Given PA is not started, when R1 saves an entry, then it is refused. When R1 starts PA, then it has "Sedang Diproduksi". R1 can save only the reject 9 of `SHR-HB`. R2 can then add the output 373. The stock of GP does not change. In a request of 1,000 pieces, the output `1.000` saves 1,000, never 1 | result form | service test + QA black box |
| AC2 | BR1 | Given a request with "Menunggu Diterima" or "Dibatalkan", when R1 starts it, then it is refused | result form | service test |
| AC3 | BR2 | Given AC1, when S1 changes the date or the quantity of PA, or cancels it, then it is refused | request (P1) | service test + QA black box |
| AC4 | BR3 | Given PB with a shortage of 180 `SPRY-G120`, when R1 starts PB on 22 December, then PB has "Sedang Diproduksi". PB still has 20, and PA still has 400 | result form | service test |
| AC5 | BR4 | Given a new quantity 450 of PA that waits, when R1 starts PA, then the page first says that the new quantity ends. PA keeps 400 | result form | service test |
| AC6 | BR5 | Given PB is started and PA is not, when the new quantity 450 of PA is accepted, then PB keeps its 20 `SPRY-G120`, and PA lacks 50, although PA has the nearer date | request (P1) | service test |
| AC7 | BR6 | Given AC1, when R1 undoes the start without a reason, then it is refused. With a reason, PA has "Diterima", the result is empty, and the history shows the reject 9. S1 can cancel PA again | result form, request (P1) | service test + QA black box |
| AC8 | BR8 | Given PA, when R1 enters the output 401, −1, or 373.5, then it is refused | result form | service test |
| AC9 | BR9, BR10, BR12 | Given R1 enters the entries of PA, then each Terpakai is the number of the table. `PHB120E-NO1` is 373 + 7 + 2 = 382. The result keeps 7 and 2 apart | result form | service test + QA black box |
| AC10 | BR11 | Given a request of 1,000 `V2E-GOR` with the output 1,000 and 2 Rusak vendor of `PB2E-GOR`, then its Terpakai is 1,002. When R1 changes it to 952 without a reason, then it is refused. With "50 pcs tanpa vial" it is saved. A Terpakai of 1 is refused | result form | service test + QA black box |
| AC11 | BR13 | Given the result form of a Produksi biasa or a Sisa racik, then it has no field for a rejected finished product. The form of a Rework has "Gagal" | result form | QA black box |
| AC12 | BR14 | Given PA, when R1 enters 18,000 ml `FO-NO1`, then its Terpakai is 18,000. An entry of 0, −1, or 18,000.123 is refused | result form | service test + QA black box |
| AC13 | BR15, BR49 | Given a request of 72 `A10M-NO1` with the Jenis Sisa racik, then the form has no oil field. With PA as its source, the finish moves no oil | result form | service test |
| AC14 | BR16 | Given the entries of PA and no return, then the form shows for `FO-NO1`: received 23,000, returned 0, used here 18,000, and rest 5,000. When R1 saves without a finish, then a return (P2) of 5,001 is refused, and 5,000 passes | result form | service test + QA black box |
| AC15 | BR16, BR21 | Given 5,000 `FO-NO1` was returned to GM first, then PA reserves 18,000. When R1 finishes with the entries of PA, then the Sisa bibit is 0 | result form | service test |
| AC16 | BR17 | Given the recipe has `FO-ALK`, then the form has no entry for it, and the finish moves none | result form | service test |
| AC17 | BR18, BR19 | Given the entries of PA with an empty number of cartons, when R1 finishes, then it is refused. With 0 it passes, and `BUK-P` stays 100. With 10, `BUK-P` has 90. A number of −1 or 1.5 is refused | result form | service test + QA black box |
| AC18 | BR19 | Given the entries of PA without an output or without the use of `FO-NO1`, when R1 finishes, then it is refused, and the message names the empty field. The same holds for the pieces of an approved Bahan pengganti (AC37) | result form | service test |
| AC19 | BR20, BR23, BR24 | Given the entries of PA, when R1 finishes, then GP has 5,000 `FO-NO1`, 25 `MBC-120DB`, 618 `SHR-HB`, 27 `SPRY-G120`, 20 `MB120V1-DB`, 118 `PHB120E-NO1`, 22 `SP120E-NO1`, and 90 `BUK-P`. PB now reserves 27 `SPRY-G120`. PA has "Menunggu Gudang FG", and WFG has no new stock | result form, request (P1) | service test + QA black box |
| AC20 | BR20 | Given R1 finishes PA at 09:00 on 23 December, then each movement has that time, and the result keeps the production date 22 December | result | service test |
| AC21 | BR21 | Given the entries of PA with 50 Rusak produksi of `SPRY-G120`, when R1 finishes, then it is refused. The message shows `SPRY-G120`: Terpakai 423, stock 420, missing 3. No stock moves, and the entries stay | result form | service test + QA black box |
| AC22 | BR21 | Given a transfer, not PB, has reserved 20 `SPRY-G120`, and the entries of PA have 30 Rusak produksi of it, when R1 finishes, then it is refused with the usable stock 400 and 3 missing | result form | service test |
| AC23 | BR21 | Given the entries of PA with 23,500 ml `FO-NO1`, when R1 finishes, then it is refused. The message shows the Sisa bibit 23,000 and 500 missing | result form | service test |
| AC24 | BR22 | Given the entries of PA with 30 Rusak produksi of `SPRY-G120`, when R1 finishes, then the page first names PB with 3 `SPRY-G120`. After the confirmation, GP has 17, and PB reserves 17 | result form, request (P1) | service test + QA black box |
| AC25 | BR24, BR29 | Given the output 0, cartons 0, 18,000 ml `FO-NO1`, and 400 Rusak produksi of `MB120V1-DB`, when R1 finishes, then the page asks to confirm the 0. After the confirmation, PA has "Selesai", and Gudang FG gets no task | result form, receive list | service test |
| AC26 | BR25 | Given AC19, when F1 enters 373, then WFG has 373 more GOOD `PP120E-NO1`, and PA has "Selesai" | receive form | service test + QA black box |
| AC27 | BR26 | Given AC19, when F1 enters 370, then F1 cannot receive. When F1 gives it back, PA has "Hitungan Beda" with 370, and no stock moves | receive form, request (P1) | service test + QA black box |
| AC28 | BR27 | Given a user with all keys and both Warehouses who saved a result of PA, when that user receives the output, then it is refused | receive form | service test |
| AC29 | BR28 | Given AC27, when R1 opens the result again with a reason, then GP has the quantities of the first table again, and PA reserves 400 `SPRY-G120` and PB 20. When R1 changes the output to 370 and finishes, then the Terpakai of `MBC-120DB` is 372. When R1 also types 3 more Rusak produksi of it, because 3 pieces broke, then it is 375. The page named PB with 7 `SPRY-G120` before the confirmation | result form | service test + QA black box |
| AC30 | BR28, BR29 | Given AC26, when R1 opens the result again or saves it, then it is refused. The page points to a BA | result | service test |
| AC31 | BR30 | Given a Rework of 1,897 `PP120E-ONL-D` with the output 1,838 and 40 rejects of `SP120E-ONL`, then the system fills in 1,878 for it. When R1 changes it to 850, then it is saved without a reason. R1 can add the recipe line `PHB120E-ONL`. An emptied Terpakai refuses the finish, and 0 passes | result form | service test + QA black box |
| AC32 | BR21, BR30 | Given AC31 and only 1,800 `PP120E-ONL-D` in "Gudang Return" of GP, when R1 finishes, then it is refused with 38 missing. No stock moves | result form | service test |
| AC33 | BR31 | Given AC26, when S1 chooses "Buat permintaan untuk sisanya", then a new P1 form has `PP120E-NO1`, Produksi biasa, GP, and 27. Before AC26 the page does not offer it | request (P1) | service test + QA black box |
| AC34 | BR32, BR33, BR34 | Given an accepted request of 300 `DW110E-GOR-T`, when R1 asks to replace `DP-GGMFK` by `DP-UJI` (test item, not in the recipe) for 109 pieces with a reason, then the BA has the number `BA-PRD-GB-26-12-001` and waits. No stock moves. Without a reason it is refused | replacement form | service test + QA black box |
| AC35 | BR33 | Given AC34, when R1 approves the own BA, then it is refused. When V1 approves it, it has "Disetujui". When V1 refuses it instead, a reason is needed | replacement form | service test |
| AC36 | BR35 | Given AC34 is approved, then the request needs 191 `DP-GGMFK` and 109 `DP-UJI`. The proposal of a material request for that day has `DP-UJI` 109 when GP has none. When a new quantity of 100 is accepted, then it needs 0 and 100. Given AC34 still waits, when S1 cancels the request, then the BA has "Dibatalkan" | request (P1), request form (P2) | service test |
| AC37 | BR36 | Given AC36, the output 300, and 2 Rusak produksi of `DP-UJI`, when R1 enters 109 pieces, then the Terpakai is 191 `DP-GGMFK` and 111 `DP-UJI`. An entry of 110 pieces is refused. An empty field refuses the finish, and 0 passes | result form | service test + QA black box |
| AC38 | BR19 | Given AC34 still waits, when R1 finishes the request, then it is refused, and the message names the BA | result form | service test |
| AC39 | BR32, BR33, BR35 | Given an accepted request of 1,000 `V2E-GOR` with the main option (1 `GB-2GOREXT`), when R1 asks for the alternate (1 `GB-2L` and 1 `TS2E-GOR`) for 995 pieces, then a BA waits. After V1 approves it, the request needs 5 `GB-2GOREXT`, 995 `GB-2L`, and 995 `TS2E-GOR`. A second BA for 6 pieces of this set is refused | replacement form, request (P1) | service test + QA black box |
| AC40 | BR37 | Given PA, when R1 asks to replace `FO-NO1`, or names `FO-ALK` as the new item, then it is refused | replacement form | service test |
| AC41 | BR38 | Given an active opname at GP, when R1 starts PA, then it is refused, and the message names the opname. The same holds when R1 opens a result with half-made pieces only again (Rework BR28). Given PA is started, or its output waits for the count, then the opname at GP cannot start (Opname Return AC19, AC22). Given an active opname at WFG, when R1 finishes PA, then the output waits. When F1 receives it, then it is refused, and a give-back passes | request (P1), receive form | service test |
| AC42 | BR39 | Given no Warehouse has the mark "Gudang Utama FG", when R1 finishes, then it is refused, and the message names the mark | result form | service test |
| AC43 | BR40, BR54 | Given AC19, then the result shows `SPRY-G120`: Standar 373, Terpakai 393, Selisih 20. For `FO-NO1` it shows Standar 18,202.40, Terpakai 18,000, and Selisih −202.40, with the text about the Sisa racik. After a Sisa racik of 72 `A10M-NO1` with PA as its source, PA also shows its number and 756 ml | result | service test + QA black box |
| AC44 | BR41 | Given 30 results, then page 1 has 25, and page 2 has 5. A search for `PP120E-NO1` shows only its results | receive list | service test + QA black box |
| AC45 | BR42 | Given AC19, then PA is in the tab "Perlu Tindakan Saya" of F1, and the badge counts it. After AC26 it is gone | receive list | service test + QA black box |
| AC46 | BR43 | Given AC1 and today is 23 December, then PA is in the tab of R1. Given AC27, PA is in the tab of R1. Given AC34, the request is in the tab of V1 and not in the tab of R1 | request list (P1) | service test |
| AC47 | BR44 | Given AC19, then no page offers a Surat Jalan for the output | result, receive form | QA black box |
| AC48 | BR45 | Given AC29, when a reader opens the history, then it shows the first finish, the give-back with 370, the reopening with its reason, and the change of the output from 373 to 370 | result | service test |
| AC49 | BR25, BR28, BR33, BR58 | Given no token, then each route gives 401. Given a user without the key of an action, then that action gives 403 | – | route test |
| AC50 | BR46 | Given PA, when R1 types `45*400` for `FO-NO1`, then the form shows 18,000 ml and saves 18,000. `45*400+150` gives 18,150. `18.000` saves 18,000, never 18. `45*x`, `45*`, and `18.5` are refused | result form | component test + QA black box |
| AC51 | BR47 | Given PA and an empty oil field, then the form shows the Kebutuhan 19,520 ml and no Racikan. When R1 enters 18,000, then it shows 45 litres | result form | component test + QA black box |
| AC52 | BR5, BR22 | Given GP has 605 `SPRY-G120`: 400 for PA, 200 for PB, which is started, and 5 for PC, a request of 22 December without a start. When R1 finishes PA with 30 Rusak produksi of it, then PC loses 3 and keeps 2. PB keeps 200 | result form, request (P1) | service test |
| AC53 | BR16, BR21 | Given PA has the saved use 18,000 `FO-NO1`, and PD, a second request of 22 December, has the saved use 6,000 by mistake, then the form shows the rest −1,000, and each return is refused. When R1 finishes PA, then it passes, and GP has 5,000. When R1 finishes PD, then it is refused with 1,000 missing | result form | service test |
| AC54 | BR21 | Given the entries of PA with 101 cartons, when R1 finishes, then it is refused with `BUK-P`: stock 100, missing 1 | result form | service test |

The examples of P4 use these requests at GP, all with the oil `FO-ONL`. The numbers of MA, MB, and MC are close to the workbook. GP received 1,000 ml `FO-ONL` for 23 December.

| Request | FG and pieces | Jenis | Production date | Ratio | Status and Racikan |
|---|---|---|---|---|---|
| MA | `V2E-ONL` 1,000 | Produksi biasa | 22 December | 0.3 | Menunggu Gudang FG, started on 22 December. 900 ml oil gave 3,000 ml Racikan. Leftover 1,000 |
| MB | `V2E-ONL` 130 | Sisa racik | 22 December | 0.3 | Sedang Diproduksi |
| MC | `V2P-ONL` 500 | Produksi biasa | 17 December | 0.5 | Selesai, started on 17 December. 750 ml oil gave 1,500 ml Racikan. Leftover 500 |
| MD | `A10M-ONL` 300 | Produksi biasa | 23 December | 0.3 | Sedang Diproduksi |
| ME | `V2P-ONL` 200 | Produksi biasa | 22 December | 0.5 | Sedang Diproduksi |

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC55 | BR48 | Given MA before its finish, when R1 types the leftover 1,000 and no Tumpah, then it finishes and shows 1,000 and "–". With both fields empty, it finishes too. A leftover of −1 is refused. 2,500 with a Tumpah of 501 is refused, because MA had 3,000 | result form, result | service test + QA black box |
| AC56 | BR49 | Given AC55, then the finish of MA moved 900 `FO-ONL`, and no movement names a Racikan. An opname at GP has no line for it | result | service test |
| AC57 | BR50, BR19 | Given MB without a source, when R1 finishes, then it is refused, and the message names the field. With MA it passes. When the recipe gets the ratio 0.35 after the acceptance of MB, then MB keeps 0.3 | result form | service test + QA black box |
| AC58 | BR51 | Given MB, when R1 opens the form, then the source is MA, because only MA fits. MD has another date, and ME another ratio. Given MD had 22 December too, then the field is empty, and the list starts with MA and MD | result form | service test + QA black box |
| AC59 | BR52, BR14 | Given MD, when R1 names MC with 500 ml and enters 700 ml `FO-ONL`, then the finish moves 700 `FO-ONL`. With MC and the oil 0 it passes. Without a Racikan lama, 0 is refused. MC without an ml, or an ml without a source, is refused | result form | service test + QA black box |
| AC60 | BR53 | Given MD names MC, then the form shows "Kadar beda". When ME names MA, then it is refused. MD cannot name PA (other oil), MB (no Racikan of its own), MD, or a request of another GP. Given MD is finished with MA as its source, when MA is opened again and names MD, then it is refused | result form | service test |
| AC61 | BR54 | Given MB with the output 130 and the source MA, then the form shows 260 ml. With the source MC it shows 156 ml. When R1 changes 260 to 300, then it is saved without a reason, and the history shows both. 0 is refused. With the output 0, the form shows 0, and MB finishes | result form | service test + component test |
| AC62 | BR55 | Given MB is finished with 260 ml of MA, then MA has the rest 740. When MB is opened again, then MA has 1,000. With 1,100 ml, the form marks the excess, MB finishes, and MA has 0. Given MA had no recorded leftover, then MB finishes with 260 too | result form, leftover tab | service test |
| AC63 | BR56 | Given today is 22 December, then MC shows "17 Des 2026" and 5 days. Given MD is finished with 500 ml of MC and has a leftover of 100, then this leftover shows 17 December too | leftover tab | service test |
| AC64 | BR57 | Given 30 finished requests with a rest, not used yet, then page 1 has 25 with the oldest first, and page 2 has 5. A search for `FO-ONL` shows only this oil. A source with the rest 0 is not in the tab. A user without access to GP sees none | leftover tab | service test + QA black box |
| AC65 | BR58 | Given the rest 500 of MC, when R1 throws away 500 with a reason, then MC leaves the tab. Its history shows the ml, the reason, the user, and the time. 501 is refused, and an empty reason too. During an active opname at GP it passes | leftover tab, result | service test + QA black box |
| AC66 | BR59 | Given MA is not finished yet and MB names it, when R1 undoes the start of MA, then it is refused. The message names MB. After MB names another source, it passes. Given MA is finished, when R1 opens it again, then it passes, MB keeps its source, and the tab has no MA. Given 100 ml of MA were thrown away before that, then the undo is refused, also without MB | result form, request (P1) | service test |
| AC67 | BR48, BR52, BR55 | Given GP received 30,000 ml `FO-ONL` for 18 December and 7,500 for 19 December. The first run of 103 `PP120E-ONL-D` uses 30,000 and has the leftover 87,434. When the run of 19 December uses 7,500 and 87,434 ml of the first run, then both finish, and the rest is 0 | result form | service test |
| AC68 | BR21 | Given an opname left 410 `SPRY-G120` at GP, with 400 reserved by PA and 20 by a transfer, not PB. When R1 finishes PA with the entries of PA, then it passes, because 393 is inside its own reservation. GP has 17 left, and the transfer keeps 20 with Kurang 3 | result form | service test |
| AC69 | BR60 | Given the entries of PA, with 20 Rusak produksi of `SPRY-G120`, when R1 splits them into Press 12 and Botol 8, then the finish passes. When R1 chooses the kind "Patah leher" for 7 of them, then this line gets Press by itself. When R1 chooses "Penyok" for a box, and it proposes Press, then R1 can change this line to Box | result form | service test + QA black box |
| AC70 | BR19, BR60 | Given the same 20. When the lines add up to 19 or 21, then a save passes, and "Selesai Produksi" is refused at this item. The message names both numbers | result form | service test + QA black box |
| AC71 | BR60 | Given 2 Rusak vendor of `MBC-120DB`. When R1 types 1 "Tulisan hilang", then the finish passes, and 1 stays "Tidak dirinci". With 3, the finish is refused. An inactive kind and a kind for Produksi only are not offered | result form | service test |
| AC72 | BR61, BR62 | Given PA, when R1 types the output 373, then the number of cartons becomes 10. The form shows "10 kardus isi 36, sisa 13 pcs". With 360 it is 10 without loose pieces, and with 359 it is 9. Given another request of 1,000 pieces with the output 900 and 100 half-made pieces (Rework BR26), it is 25 | result form | service test + QA black box |
| AC73 | BR62 | Given AC72, when R1 changes 10 to 11, then the form asks no reason. When R1 then changes the output to 340, 11 stays, and the form shows the proposal of 9 | result form | UI test |
| AC74 | BR62 | Given PA finished with the proposed 10 cartons, when R1 opens the result again and types the output 340, then the number becomes 9 | result form | service test |
| AC75 | BR63, BR19 | Given a product without a content per carton, then the number of cartons is empty, and the finish is refused until R1 types it. In a Rework it is empty too, and the form explains a shared carton. Given Reworks of 90 `PW110E-LAD` and 48 `PW110E-FOR` that share one carton, then R1 types 3 and 1, and `BUK-P` falls by 4 | result form | service test + UI test |
| AC76 | BR64, BR61 | Given PA finished with 10 cartons, when F1 opens the receive form, then it shows "10 kardus isi 36, sisa 13 pcs". With 11 cartons it shows "11 kardus isi 36". A Rework of 35 pieces with 0 cartons shows "0 kardus" only. When the content of the product becomes 40 later, PA still shows 36 | receive form, result | service test + QA black box |
| AC77 | BR61 | Given a content per carton of 0, −1, or 36.5, when an item editor saves it, then it is refused. A product without a content is saved. A user without `item:fg:write` gets 403 | product form | route test |

QA scope: report needed: black box AC1–AC77, white box BR1–BR64.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Forged server fields | The body sends a status, a Terpakai without the reason, a BA number, or a time | Refused; the server sets or calculates them | S10, BR11, BR20 | route test | planned |
| AB2 | Double submit | A finish, a receipt, or a reopening is sent twice, or in parallel | One effect; the replay gives the first result | S11 | route test | planned |
| AB3 | Race for stock | R1 finishes PA while a transfer takes the same free `SPRY-G120` | One of them wins. The other is refused and sees the new stock | BR21, D14 | service test | planned |
| AB4 | Two recorders | R1 and R2 save the same old version | The second gets 409 `STALE_VERSION`; no entry is lost silently | D12, BR7 | service test | planned |
| AB5 | Receipt and reopening together | F1 receives while R1 opens again | One of them wins. The output is never stock while the materials are back at GP | BR25, BR28 | service test | planned |
| AB6 | Other Warehouse | A user without access to GP or WFG opens or changes a result by its id | 404; the result is in no list and no count | S05 | route test | planned |
| AB7 | Materials for the FG side | F1 without access to GP reads a result | The answer has the FG, the output, the cartons, and the dates. It has no material, no reject, no Racikan, and no stock of GP | S05 | route test | planned |
| AB8 | Own receipt or approval with act-as | R1 works as another account and receives the output, or approves the BA | 403 `ACT_AS_BLOCKED` | BR27, BR33, S14 | route test | planned |
| AB9 | Hidden loss | R1 raises a Terpakai to hide lost goods | The reason, the old number, and the user stay in the history. The Selisih shows it | BR11, BR40, BR45 | service test | planned |
| AB10 | Replacement after the approval | R1 changes the item or the number of pieces of an approved BA | Refused; R1 needs a new BA | BR33, S13 | service test | planned |
| AB11 | Foreign source | The body names a source of another GP, of another oil, or with a lower ratio by its id | Refused. For another GP, the answer is the same as for an unknown id | BR53, S05 | route test | planned |
| AB12 | Leftover thrown away twice | R1 and R2 throw away the same rest at the same time, or R1 sends it twice | One record. The rest is never below 0 | BR58, S11 | service test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact; workbook 2026-12-24 |
| C2 | Actors, permissions, scope | Clear | user Q2, Q6; access-scope. The key names are for `ARC` |
| C3 | Scope and non-goals | Clear | user Q2, Q9, Q10, Q19, Q28 to Q31 |
| C4 | Rules and examples | Clear | BR1–BR64, AC1–AC77 |
| C5 | Data, lifecycle, delete strategy | Clear | BR6, BR28, BR29: a posted result is reversed, never deleted |
| C6 | States and transitions | Clear | States; BR10 uses the copied recipe lines, so a recipe change has no effect |
| C7 | UX flow and list mode | Clear | user Q12, Q25 (paged, 25 per page) |
| C8 | Edge, failure, and abuse cases | Clear | BR21, BR22, BR38, BR39, BR55, BR59, AB1–AB12 |
| C9 | Integrations and background work | N/A | No Google Sheets link, no file, and no job |
| C10 | Non-functional, privacy, compliance | Clear | At most 18 requests a day in the workbook; S02 on each write. No personal data |
| C11 | Impact on modules and the contract | Clear | Changes to other slices; For `ARC` |
| C12 | Terminology | Clear | Terms. `docs/product-context.md` needs an update before the code (For `ARC`) |
| C13 | Completion signal | Clear | AC1–AC77; the rehearsal and the daily count |

## Clarifications

### Session 2026-12-24

- Q1: When does the stock change? → A: once, at the finish. The entries can be saved in steps (user) → BR1, BR7, BR20
- Q2: How does the output reach the FG Warehouse? → A: the staff of Gudang FG count it, then it becomes good stock. No QC (user) → BR24, BR25. Since 2026-12-25, goods from an outlet or a marketplace have a test before their rework (Rework Q13)
- Q3: How does the team record the packaging? → A: the output and the rejects per cause. The system calculates the use, and a change needs a reason (user) → BR9–BR11
- Q4: What happens when the use is above the stock at GP? → A: the finish waits until the stock is correct, with a Tambahan (P2) or a BA (P8) (user) → BR21
- Q5: How does the team record the oil? → A: in ml, as in the sheet. Litres of mix would confuse the team (user) → BR14
- Q6: Where does the BA of a replacement outside the recipe belong? → A: inside the production request. It has a number and an approval, and it moves no stock (user) → BR32–BR36
- Q7: What happens to the rest when the output is below the plan? → A: the request closes, and the rest is a new request (user) → BR31
- Q8: How is a wrong entry corrected after the finish? → A: open the result again until Gudang FG receives it. A different count goes back to GP. Later corrections are a BA (user) → BR26, BR28, BR29
- Q9: How are cartons recorded at the go-live? → A: P3 records the number and lowers the stock of `BUK-P`. P6 keeps the rest (user) → BR18
- Q10: Does a rejected finished product need its own field? → A: no, the rejects per material are enough (user) → BR13. A Rework has such a field (Rework Q3)
- Q11: Is Gudang Utama FG in the same building as GP? → A: yes, so there is no Surat Jalan (user) → BR44. This also answers P2 A12
- Q12: Which list mode for the receipt? → A: 25 per page, with the tab "Perlu Tindakan Saya" (user) → BR41, BR42
- Q13: Can a part of the pieces use another option of the recipe after the start? → A: yes, with a BA that another person approves (user) → BR33. This changes P1 BR13
- Q14: How does the production start? → A: with its own button, not with the first save. A started request keeps its stock, and a wrong start can be undone with a reason (user) → BR2, BR5, BR6
- Q15: Can the output be above the plan, and who can receive it? → A: never above the plan; extra pieces are a Sisa racik. Nobody who typed the result can receive it (user) → BR8, BR27
- Q16: Are the rules for the BA number, the cartons, and the rework right? → A: yes. The BA is `BA-PRD-GB-26-12-001`, a photo is optional, and an oil is never replaced. The carton number is required, and 0 is allowed. In a rework, the team types each use (user) → BR18, BR30, BR34, BR37. Since 2026-12-25, the system fills in the use of a rework, and the team changes what differs (Rework Q14)
- Q17: Can the oil field also accept a calculation, as in the sheet? → A: yes. `8*400` gives 3,200 ml, and the form shows the recipe need and the litres of mix next to it (user) → BR46, BR47
- Q18: Where does the stock come from when a request uses more than it reserved? → A: first the free stock of GP, then the reservations of other requests. The page names them before the user confirms (user) → BR22

P4, the leftover mix:

- Q19: What is a leftover mix in ERP? → A: ml typed in the result, for the leftover and for the spill. No item and no stock (user) → BR48, BR49
- Q20: Can it be kept for another day? → A: yes, without a limit. The page shows the date and the age (user) → BR56
- Q21: How does a normal run record an old mix? → A: an optional ml with its source, and the leftover of the source falls (user) → BR52, BR55
- Q22: Must a Sisa racik name its source? → A: yes. The system proposes it, and the staff only pick (user) → BR50, BR51, BR54
- Q23: Must the leftover and the spill be filled in before the finish? → A: no, both are optional (user) → BR48
- Q24: Can a mix with a high ratio fill a product with a low ratio? → A: yes, with a mark. The other way is refused (user) → BR53
- Q25: Where is the list of leftovers? → A: in a tab of Permintaan Produksi, 25 per page. The staff also throw a leftover away there (user) → BR57, BR58
- Q26: Where do these rules stand? → A: in this file, so the result form is built once, and it goes live with P3 (user) → Status
- Q27 (2026-12-29, in the discovery of the reports): Does the result record the kind of damage and the Bagian? → A: the Bagian is mandatory for Rusak produksi, as data for the KPI. The kind is optional, from a list (user) → BR60

### Session 2026-12-30 (P6, the cartons)

- Q28: Does the system fill in the number of cartons? → A: yes, the full cartons, and it shows the rest. The recorder can change it (user) → BR62. This completes Q9
- Q29: And in a rework? → A: the recorder types it, because one carton can hold several products (user) → BR63
- Q30: Do P1 and P2 calculate a need of cartons? → A: no, Admin Produksi adds them by hand (user) → W10
- Q31: Where do these rules stand? → A: in this file, so the result form is built once (user) → Status

The user confirmed one assumption at the Ready of P3:

- A10: Q14 says that a started request keeps its stock. Q18 says that an overrun can take the stock of other requests. Read together: a started request loses stock to another request only by an overrun, and only after the free stock and the requests without a start are used up.

The user confirmed these assumptions at the Ready of P4:

- A11: The leftover counts before another request takes some. `V2E-ONL` 1,000 records 1,000 ml, not the 740 ml after the Sisa racik of 130. Leftover and Tumpah together cannot be above the Racikan of the request, here 3,000 ml.
- A12: The system fills in the source when only one fits, and it calculates the ml of a Sisa racik from its output.
- A13: A use above the recorded leftover is marked, not refused.
- A14: With a Racikan lama, the new oil can be 0.
- A15: A result names at most one source.
- A16: The age starts on the day of "Mulai Produksi", and the oldest mix in a leftover counts.
- A17: Throwing away needs a reason, but no second person. It is final.
- A18: The start of a source cannot be undone while another request names it, or after a part of its leftover was thrown away.
- A19: GP uses up or throws away its old mix before the first day of ERP (W14).
- A20: After Gudang FG receives the output, a forgotten leftover cannot be added. The mix can still be a source.

The user confirmed these assumptions of P6 on 2026-12-30, and also saw W15 and the shared carton of BR63:

- A21: The content per carton belongs to the product, not to its size.
- A22: A change of the proposed number needs no reason, because loose pieces can get a carton of their own.
- A23: Without a content per carton, the recorder types the number, as before.
- A24: Gudang FG sees the content and the loose pieces, because this helps the count.
- A25: Loose pieces are only shown. They are normal stock, and no result carries them over to the next one.
- A26: The person who maintains the products sets the content per carton, not Admin Produksi.

## Open questions

- **OQ1 (production team).** What is the 8 in `=8*400` (`DAY 2` cell G12)? We read it as litres of mix. — blocks: nothing. BR47 shows the litres, and the leftover is typed, not calculated
- **OQ2 (production team).** Who types the result, and when: during the work or at the end of the day? — blocks: nothing. It decides who gets the key and if the form must work on a phone
- **OQ3 (production team).** Are bottles that QC takes counted as rejects, as on 18 December? In ERP they are a BA of the type SQ (P8). — blocks: nothing
- **OQ4 (P1 OQ4, user with `ARC`).** Does the empty 10 ml atomizer get its own SKU before the item release? — blocks: the go-live for these products (W1), not the rules
- **OQ5 (production team).** What happens to material that came damaged from the vendor: thrown away, or sent back? — blocks: P10, not P3
- **OQ6 (production team).** Which position approves a Bahan pengganti? — blocks: nothing. The position of a key is role data
- **OQ7 (FG Warehouse).** Who counts and receives the output at Gudang FG? — blocks: nothing. It is role data
- **OQ8 (production team).** Two notes of 17 December say "sisa racik … diretur", 85 ml and 30 ml. Who gets this mix, and what happens to it? — blocks: nothing. Until then, it is a leftover that is kept or thrown away
- **OQ9 (QC).** How many days can a Racikan be kept, and in which container? — blocks: nothing. A limit can follow later (W12)
- **OQ10 (production team, no. 40).** How many pieces are in a full carton of a display, a hampers, 15 ml, and 100 ml? The sheet has two contents for each of them. — blocks: the first values of these products, not the rules
- **OQ11 (production team, no. 41).** Where do loose pieces go: into a carton with the next output, into a carton with other products, or into a carton that is not full? — blocks: nothing (W15)

## Changes to other slices

The `SA` makes these changes after the Ready, on the branch of each slice, with the approval of the user.
The rows of P1 are done on `feature/production-request` (its Q18 and Q19). The rows of P2 and P8 are done on their branches.
The rows with "(P4)" are done on `feature/production-request` too.

- **P1 BR30 and BR34.** A request ahead in the Urutan stok takes no stock from a started request (BR5).
- **P1 BR19.** The Jatah GP does not count the stock of a started request (BR5).
- **P1 BR27.** An approved Bahan pengganti changes the copied lines (BR35).
- **P1 BR37 and BR39.** A new quantity limits the approved pieces, and the start ends the cancel (BR35, BR2).
- **P1 BR13, BR16, and BR33.** After the acceptance, a part of the pieces can use another option of the recipe, with an approved BA (BR33).
- **P1 BR35.** The start ends an open new quantity (BR4).
- **P1 BR45.** "Perlu Tindakan Saya" gets the rows of BR43.
- **P1 BR43 and BR51.** An overrun of another request can take reserved stock (BR22). The history names that result as the cause.
- **P1 W9.** After the acceptance, a Bahan pengganti closes this gap without a cancel (BR32).
- **P1 States.** The states after "Diterima" stand in this file.
- **P2 BR3.** The proposal also counts started requests and an approved Bahan pengganti (BR35). It leaves out finished requests.
- **P2 findings and "For `ARC`".** They say that the use comes from the leftover. The cells point the other way [Likely]: the team calculates the use from the mix, and the rest goes back (OQ1). The rules of P2 do not change.
- **P2 BR27 and BR28.** The recorded use in the Sisa bibit includes a saved result without a finish (BR16).
- **P2 A12.** Answered by Q11.
- **P8.** A production reject that goes out needs no BA. A reject that QC accepts back still needs one, because P3 keeps no stock of rejects. The type `GB` is reserved for BR34.
- **P1 BR27 (P4).** A Sisa racik keeps the oil, its ml per piece, and its ratio from the recipe, without a Kebutuhan (BR50).
- **P1 list (P4).** It gets the tab "Sisa Racikan" (BR57), and its `ui.md` gets the value `leftover_mix` of `view`.
- **P1 "Out of scope" (P4).** The line about the leftover mix points to this file.
- **P1 OQ3 (P4).** New evidence for the overfill of 10 ml: 9 of 9 runs prepare 10.0 ml per piece.
- **Rework (P6).** The day table explains the number for a carton with several products (BR63). No rule changes.
- **Go-live (P6).** The settings before the rehearsal get the content per carton of the products (BR61).

## For `ARC`

- **Movement types.** Production use, its reversal, and production output are new. Each posting needs a link to the result.
- **Output outside a route.** The output goes from no Warehouse into Gudang FG. This is not a supply relation, so supply BR12 does not block it ([po-qc-items](../../purchase/po-qc-items/README.md), user 2026-12-15).
- **Oil per day.** The Sisa bibit needs the receipts and returns of P2 and the use of this file. Build these parts together with P1 BR54.
- **Two Warehouses, two times.** The finish posts at GP only, and the receipt posts at Gudang FG only. Between them the output is in no stock. A report must show it as "Menunggu Gudang FG".
- **Reopening.** The reversal is a new posting with the time of now (ADR 0023). AC29 compares the balances, not the movements.
- **Number entry.** Other ERP forms turn a comma into a point and read `3.200` as 3.2 (`recipe-form.ts:15`). Each number field of this file needs its own reading (BR7, BR46).
- **The carton item.** Do not hard-code `BUK-P`. After the item release it is also an FG item. A setting beside the marks of the Warehouse can hold it.
- **The content per carton (BR61).** An item can have one unit conversion (unit-conversion BR7), for example 1 DUS = 36 PCS, and the item import can fill it. This is a candidate. The Kelipatan permintaan of P2 has the same open question, so decide both together. With the unit conversion, the check and the 403 of AC77 belong to its own screen and keys.
- **Atomizer.** W1 and P1 OQ4 need one decision before the item release.
- **Rework.** The finish, the reopening, and the receipt also move the stock of the rework file (BR20, BR25, BR28). Design both files together. Until the rework file is built, do not release the Jenis Rework.
- **Half-made pieces.** The result form of a Produksi biasa and of a Sisa racik gets the field "Setengah jadi" (Rework BR26 to BR28). Without it, an opname in between takes the used materials twice (W5).
- **Rejects per cause.** Store them per result and item, so that P10 and a vendor report can read them.
- **Leftover.** The rest is a calculated number, not a stock. Do not write it to the item stock ledger (BR49).
- **Throwing away.** It is a record of its own beside the result, because the result does not change after the receipt (BR58).
- **Date of the Racikan.** The finish can store it, so that a chain of old mixes needs no search (BR56).
- **One oil.** Each of the 202 FG with an oil in the merged recipe list has exactly one. In 4 hampers it stands on two lines, so add both lines. A recipe with two different oils needs a new decision for BR48 to BR59.
- **Release order.** P1, P2, P3 with P4, and the rework part of P12 go live together.
- Update `docs/product-context.md` with the terms, and link this module in `docs/modules/README.md`. Both need the owner position.

## Ready

Ready of P3: 2026-12-24, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7).

Ready of P4 (BR48–BR59, AC55–AC67, and the changed BR14, BR15, BR19, BR29, BR40, and BR45): 2026-12-24, Epheyy (SA) — the Definition of Ready holds. A11–A20 are confirmed.

Change after the Ready (2026-12-25, approved by the user with the Ready of the rework): half-made goods, and the stock of a rework.
- **The reason:** the user described goods that stay half-made because a material comes late, or because they are prepared for an urgent request. With the old rules, an opname in between took the used materials twice (W5).
- Changed rules: BR2, BR7, BR8, BR10, BR13, BR14, BR19, BR20, BR21, BR24, BR25, BR26, BR28, BR29, BR30, BR31, BR37, and BR54. No rule is new here.
- Also changed: W2, W5, two lines of the scope, three terms, one state, AC11, AC31, AC32, Q2, Q10, and Q16. No other example changed.
- The new fields "Setengah jadi" and "Gagal", the test, and their examples stand in the rework file (Rework BR14 to BR28, AC16 to AC32).

Change after the Ready (2026-12-28, approved by the user with the Ready of the opname of Gudang Return): the opname and a started request exclude each other.
- Changed: BR5, BR38, AC41, and W5.
- After an opname, a transfer can hold more stock than is left. A request then still uses its own reservation. Changed: BR21. New: AC68.
- In `ui.md`: "Mulai Produksi", "Buka Lagi", "Simpan", and the message during an opname at GP.

Change after the Ready (2026-12-29, approved by the user with the Ready of the go-live plan): a rehearsal and a daily count take the place of the parallel run, because the spreadsheet closes at once.
- Changed: the success signal and C13. No rule or example changed.

Change after the Ready (2026-12-29, approved by the user with the Ready of the reports): the damage of production gets a Bagian and a kind.
- New: BR60, AC69 to AC71, and Q27. Changed: BR9, BR19, one term, and "Out of scope". The note below the entries of PA covers the older examples.
- In `ui.md`: the entry "Rinci" at both Rusak fields, and two messages.

Change after the Ready (2026-12-30, approved by the user): the cartons (P6) stand in this file.
- New: BR61 to BR64, AC72 to AC77, Q28 to Q31, W15, A21 to A26, OQ10, and OQ11.
- Changed: BR18, W7, W10, two terms, one row of the actors, and two lines of the scope.
- Changed examples: the entries of PA have 10 cartons in place of 11, as the sheet counts them. So `BUK-P` has 90 in AC17 and AC19.

SA hand-off of P3 (2026-12-24, holder Epheyy, SA executor Claude Code in this session):
- **Self-review SA:** pass. 47 rules, 54 examples, and 10 abuse cases. Each user answer (Q1–Q18, A10) is in the docs. Each AC with a screen stands in `ui.md`. The permission matrix has no empty cell. The repo check scripts did not run, because Bun is not installed here.
- **Changed during `ui.md`, after the Ready:** BR5 no longer moves a started request ahead in the Urutan stok. The user asked for protection only, and the old text also took stock from other requests. BR32 and BR35 now cover an option with several items, for example a plain bottle plus its sticker. BR19 now also needs the pieces of a Bahan pengganti and each Terpakai of a Rework. BR6, BR28, and BR33 name the requests that lose stock.
- **What is new for ERP:** stock that leaves one Warehouse and rises in another at two different times, without a transfer. A posting that can be reversed until the receipt. Stock use that takes the reservation of another document (BR22).
- **Risk 1, the go-live:** P1, P2, P3, P4, and the rework part of P12 go live together. Without P12, a rework counts goods twice (W2).
- **Risk 2, the empty atomizer:** without an own SKU, nobody can record its use or its rejects (W1, P1 OQ4). The choice must come before the item release.
- **Risk 3, the marks:** "Gudang Utama FG" must be set, or no production can finish (BR39).
- **Read with P1:** the changes to P1 of 2026-12-24 (its Q18 and Q19) belong to this file.
- **Not blocking the design:** OQ1 to OQ7.
- **Open for `ARC`:** the list "For `ARC`" above, the endpoints with the mark "(ARC)" in `ui.md`, the route, folder, and key names, and the tier.
- **Next:** `ARC`.

SA hand-off of P4 (2026-12-24, holder Epheyy, SA executor Claude Code in this session):
- **Self-review SA:** pass. 12 new rules, 13 new examples, and 2 new abuse cases. Each user answer (Q19–Q26, A11–A20) is in the docs. Each AC with a screen stands in `ui.md`. The repo check scripts did not run, because Bun is not installed here.
- **What is new for ERP:** a quantity that is a record and not a stock (BR49). Do not build an item, a balance, or an opname for it.
- **What it adds to P3:** two optional fields and one source in the result form. One tab in the request list with the action "Buang". No new permission key.
- **Risk 1, the entry:** an empty field can mean "forgotten" (W11). So no rule refuses a use above the recorded leftover (BR55).
- **Risk 2, the go-live:** old mix has no source in ERP. So GP must use it up or throw it away before the first day (W14, A19).
- **Risk 3, the age:** ERP shows it, but nobody has given a limit (W12, OQ9).
- **Needs a change in P1:** a Sisa racik must keep its oil, the ml per piece, and the ratio from the acceptance on (BR50). See the rows with "(P4)" in "Changes to other slices".
- **Not blocking the design:** OQ8 and OQ9.
- **Next:** `ARC`.

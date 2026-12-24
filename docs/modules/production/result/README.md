# Production — materials used, rejects, and finished quantity

Status: requirements Ready on 2026-12-24 (P3 of the Production roadmap), on `feature/production-result`: no technical design and no code
Owner modules: backend `apps/api/src/modules/application/production/`, contract `packages/shared/src/production/`, frontend `apps/web/src/features/production/` (`ARC` confirms)
Base path: `/api/app/production/result` (`ARC` confirms)
Plans: none yet

This file needs four documents that are not in `staging` yet:

- P1, the production request: branch `feature/production-request`, `docs/modules/production/request/README.md`. "P1 BRn" below points to it.
- P2, the material request: branch `feature/production-material-request`, `docs/modules/production/material-request/README.md`. "P2 BRn" points to it.
- P0b, the recipe rules BR56–BR77: branch `feature/production-recipe-data`, `docs/modules/production/recipe/README.md`.
- P8, the stock adjustment (BA): branch `feature/stock-adjustment-ba`, `docs/modules/warehouse/stock-adjustment/README.md`. "P8 BRn" points to it.

## Purpose

A production result ("Hasil Produksi") records what a production request made, used, and damaged.
The stock of Gudang Produksi (GP) falls by the used materials.
The FG Warehouse counts the output, and its stock rises.

## Problem and impact

- **Problem 1.** The team types the used quantity of each material by hand. It is almost always the output plus the rejects, so the same number is typed many times.
- **Problem 2.** The cause of a reject (vendor or production) stands only in free text. Nobody can add it up, and the text often differs from the typed quantity.
- **Problem 3.** The output becomes good stock at once. No second person counts it, and no Warehouse confirms that it received it.
- **Problem 4.** P1 reserves materials, and P2 brings them. Without a recorded use, a reservation never ends (P1 W4), and the leftover oil is unknown (P2 "Sisa bibit").
- **Who has it.** The staff of GP, who record. The staff of the FG Warehouse, who receive. Admin Produksi and Purchasing, who read the result and the rejects.
- **Outcome.** Each finished request has a counted output, the used quantity of each material, and each reject with its cause. The stock of GP and of the FG Warehouse is correct on the same day.
- **Success signal.** In the parallel run, ERP and the spreadsheet show the same GP stock, output, and reject quantity for each item after each day.
- **Go-live rule (user, P1).** The spreadsheet closes at once. P1, P2, P3, P4, and the rework part of P12 go live together.
- **Affected modules and data.** `production`, `rbac`, and `item-stock`. Read only: recipe, `item`, `warehouse`, `warehouse/supply`.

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
- **Spills and samples are notes.** Examples: "tumpah racikan 962ml" and "botol diambil qc 5". The 5 bottles are inside the 163 rejected bottles. [Certain]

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

### Practice

- **Good, damaged, and a cause.** Dynamics 365 reports a good quantity, an error quantity, and an error cause, for example Material ([report as finished](https://learn.microsoft.com/en-us/dynamics365/supply-chain/production-control/tasks/report-production-order-finished)).
- **Real use can differ from the recipe.** Odoo has a setting per recipe: blocked, allowed, or allowed with a warning ([bill of materials](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/manufacturing/basic_setup/bill_configuration.html)).
- **Less than planned.** Odoo asks if the rest becomes a second order. The first order closes with the produced quantity ([backorders](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/manufacturing/workflows/manufacturing_backorders.html)).
- **Loss lowers the output.** ERPNext records a process loss that lowers the finished quantity and moves no stock of its own ([stock entry](https://docs.frappe.io/erpnext/stock-entry)).
- **Rework is not output yet.** SAP counts a rework quantity as output only after the rework ([rework and confirmation](https://help.sap.com/saphelp_46C/helpdata/EN/b1/c05187439a11d189410000e829fbbd/content.htm)).

### Recommendation

One result per production request. The staff save it in steps and post it once. They type the output and the rejects per cause, and the system calculates the use. The FG Warehouse counts the output before it becomes stock.

## Weak points of the request

1. **W1. Some atomizers have no line.** For the 10 ml products of P1 OQ4, the empty atomizer and the finished product share one SKU after the item release. The recipe then has no atomizer line (P1 W10), so nobody can record the use or the rejects. In December this is 7,523 used and 626 rejected pieces of `A10M-NO1`, `A10M-ONL`, `A10M-GOR`, and `A10M-HOL`. P1 OQ4 needs an answer before the go-live.
2. **W2. A rework can count goods twice.** Its output becomes good stock. The pieces that went into the rework must leave the stock too. P12 owns that step, so P3 cannot release a rework without it (BR30).
3. **W3. One missing sticker holds the whole output.** The user chose to refuse the finish when the stock of GP is too low (Q4). The FG Warehouse then cannot receive the goods until someone corrects the stock.
4. **W4. The materials have no second check.** Another person counts the output, but nobody confirms the use and the rejects. Only an opname at GP finds a wrong entry.
5. **W5. Stock is late until the finish.** Before it, ERP still shows the used materials at GP. The reserved part is safe. Rejects above the reservation still look free, and another document can take them.
6. **W6. The calculated use trusts the recipe.** The spreadsheet has `SHR-HB` 2 per piece, and all runs used 1. P0b sets it to 1. With the old number, each run would book the double quantity. So import the merged recipes first.
7. **W7. Nobody checks the cartons yet.** P3 records the number only. The content per carton comes with P6.
8. **W8. The reject cause is not a claim.** ERP then knows how much came damaged from a vendor, but not from which PO or lot. That needs P10 and P11.
9. **W9. An overrun moves the shortage.** A request with many rejects takes stock from another accepted request (BR22). That request then lacks it, and Admin Produksi must ask GM again. The user accepts this, because the pieces are already used (Q18).
10. **W10. Nothing asks for cartons.** Cartons are in no recipe. So they have no Kekurangan, no reservation, and no proposal in P2, but a finish needs them in stock. Admin Produksi must add `BUK-P` to a material request by hand (P2 BR9).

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
| Terpakai | The quantity of a material that leaves GP: in the output plus rejected |
| Standar | The recipe quantity for the output that was made |
| Selisih | Terpakai minus Standar |
| Racikan | The mix of oil and alcohol that a request prepares |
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
| Recorder (staff of GP) | Save, finish, reopen, and undo a result; ask for a Bahan pengganti | `production:result:write` (Kelola) | GP | planned |
| Replacement approver | Approve or refuse a BA Ganti Bahan of another person | `production:result:approve-replacement` | GP | planned |
| Receiver (staff of Gudang FG) | Count and receive an output, or give it back | `production:result:receive` | Gudang FG | planned |
| Admin Produksi | Create a request for the rest | `production:request:write` (P1) | GP | planned |

A user acts for a Warehouse only with access to it ([access-scope](../../warehouse/access-scope/README.md)). A reader of Gudang FG without access to GP sees the output, but not the materials.

## Scope

In scope:

- The result per request: output, cartons, rejects per cause, and used materials.
- The stock posting at GP, and the count and receipt at Gudang FG.
- The replacement of a material during or before the production, with its BA.
- The correction before the receipt.

Out of scope:

- The leftover mix as a quantity in stock, and its link to a Sisa racik (P4).
- The content per carton, the label, and a check of the carton number (P6).
- The source and the stock of pieces that go into a rework (P12).
- A stock of rejected materials, a claim to a vendor, and lots (P10, P11).
- QC of the output. The user chose a count by Gudang FG instead (Q2).
- Production cost, and reports over many requests.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | An accepted request has one result. A request with another P1 status has none | user 2026-12-24 (Q1); workbook (one block per request) | service, DB constraint | planned |
| BR2 | The recorder starts the production with the button "Mulai Produksi". The request gets the status "Sedang Diproduksi". It then accepts no new date, no new quantity, and no cancel. Before the start, no entry of the result can be saved | user 2026-12-24 (Q14); P1 BR33, BR39 | service | planned |
| BR3 | The production can start before its date, and also with a shortage | workbook (stickers on the evening before); P1 BR23 | service | planned |
| BR4 | The start ends an open new quantity of P1 BR35. The old quantity stays. The page says so before the start | derived from P1 BR39 | service, page | planned |
| BR5 | The start moves no stock, and the request keeps its place in the Urutan stok. From then on, an acceptance, a new date, or a new quantity of another request never takes its reserved stock. Of the actions of other requests, only an overrun can (BR22). An opname and a return of oil still can (P1 BR42, BR43) | user 2026-12-24 (Q14) | service | planned |
| BR6 | In the status "Sedang Diproduksi", the recorder can undo the start with a reason. The request gets the status "Diterima" again, and the entries are cleared. The history keeps them. P1 BR30 applies to it again. The page names the stock that it loses before the confirmation | user 2026-12-24 (Q14) | service | planned |
| BR7 | The recorder can save an incomplete result as often as needed. A save moves no stock. An empty field is not 0. Only an empty Rusak field counts as 0 (BR9). In each number field, a point separates thousands and a comma separates decimals: `1.000` is 1,000 | user 2026-12-24 (Q1) | service, form | planned |
| BR8 | The output is a whole number from 0 to the quantity of the request. More pieces need their own request of the Jenis Sisa racik | workbook (0 of 47 above the plan); P1 BR3; user 2026-12-24 (Q15) | service, form | planned |
| BR9 | Each packaging line has a Rusak vendor and a Rusak produksi. Each is 0 or more, and an empty one counts as 0. A line can have a note | user 2026-12-24 (Q3); workbook (notes) | service, form | planned |
| BR10 | The system calculates the Terpakai of a packaging line: pieces that got the material × the recipe quantity per piece + Rusak vendor + Rusak produksi. It uses the lines that P1 BR27 copied, and it rounds by P1 BR11 | user 2026-12-24 (Q3); workbook (182 of 186) | service | planned |
| BR11 | The recorder can change a calculated Terpakai with a reason. It is never below the two rejects together | user 2026-12-24 (Q3); workbook ("50 pcs tanpa vial") | service, form | planned |
| BR12 | Rejected pieces leave the stock of GP as a part of the Terpakai. They get no stock of their own. The result keeps the quantity per cause | item-stock (RM has no REJECT stock at GP); roadmap P10 | service | planned |
| BR13 | The result has no field for a rejected finished product. Its materials are typed as rejects | user 2026-12-24 (Q10); workbook (0 of 47) | contract, form | planned |
| BR14 | The recorder enters the use of each oil in ml, above 0, with at most 2 decimals | user 2026-12-24 (Q5): the team knows this from the sheet | service, form | planned |
| BR15 | The oil is recorded once, in the request that prepares the Racikan. A Sisa racik has no oil field | workbook (leftover runs without oil); P1 Jenis | service, form | planned |
| BR16 | The form shows the Sisa bibit of the production day for each oil: received, returned, used in other results, used here, and the rest. For a return to GM (P2 BR27), a saved use counts before the finish too. So GP cannot return oil that a saved result has used. The rest can be below 0, and the form then marks it | derived from BR14; P2 BR26 to BR28 | service, form | planned |
| BR17 | An item with "Tidak dilacak stok" has no entry and moves no stock | P1 BR17 | service | planned |
| BR18 | The recorder enters the number of cartons, a whole number of 0 or more. The stock of the carton item at GP falls by it. The carton item is a setting, first `BUK-P` | user 2026-12-24 (Q9); workbook ("TOTAL DUS"); user 2026-12-24 (Q16) | service, form | planned |
| BR19 | "Selesai Produksi" needs the output, the cartons, and in a Produksi biasa the use of each oil. It also needs the pieces of each approved Bahan pengganti, and in a Rework the Terpakai of each line. 0 is allowed there. It is refused while a BA Ganti Bahan of the request waits | derived from BR7, BR33 | service, form | planned |
| BR20 | "Selesai Produksi" takes the Terpakai of all items and the cartons out of GP in one step, or nothing. The movements have the time of the finish. The result keeps the production date of the request | user 2026-12-24 (Q1); ADR 0023 | service | planned |
| BR21 | "Selesai Produksi" is refused when GP has less of an item than its Terpakai, or fewer cartons than the entered number. Stock that a transfer or a BA has reserved does not count. For an oil, the usable stock is received minus returned minus the use of the finished results of that production day. An unfinished result never blocks another finish. The message names each item, its Terpakai, the usable stock, and the missing quantity. The entries stay | user 2026-12-24 (Q4); P1 BR43, BR54; P2 BR25 | service, page | planned |
| BR22 | A Terpakai above the own reservation takes the free stock first, then the reservations of requests without a start, and then those of started requests. In each group, the last in the Urutan stok loses first. The page names each request that loses stock before the user confirms | user 2026-12-24 (Q18); P1 BR53; user 2026-12-24 (A10) | service, page | planned |
| BR23 | The finish releases what the request reserved and did not use. P1 BR30 gives it to the other requests | P1 BR30 | service | planned |
| BR24 | A finish with an output above 0 sets "Menunggu Gudang FG". The output is not stock yet. A finish with the output 0 sets "Selesai". The page first asks to confirm the 0, because it is final | user 2026-12-24 (Q2); derived | service | planned |
| BR25 | A receiver counts the output and enters the number (BR7). When it equals the output, Gudang FG gets it as GOOD stock at once, and the request has "Selesai" | user 2026-12-24 (Q2) | service, form | planned |
| BR26 | When the count differs, the receiver cannot receive. The receiver gives the output back with the counted number. The request gets the status "Hitungan Beda", and no stock moves. For a typing error, the recorder corrects the output. For lost or broken pieces, the recorder also types their materials as Rusak produksi | user 2026-12-24 (Q8) | service, form | planned |
| BR27 | A user who saved or finished the result cannot receive its output | P1 BR26, P2 BR18; S14; user 2026-12-24 (Q15) | service | planned |
| BR28 | In "Menunggu Gudang FG" or "Hitungan Beda", the recorder can open the result again with a reason. All used materials and the cartons go back into GP in one step. The status is "Sedang Diproduksi", and the entries stay. The request can take stock back from requests behind it. The page names them before the confirmation | user 2026-12-24 (Q8); S13 | service | planned |
| BR29 | A result with the status "Selesai" never changes. A correction is a BA of P8 | user 2026-12-24 (Q8) | service | planned |
| BR30 | In a Rework, the recorder types the Terpakai of each line without a reason, and can add another line of the recipe. The output of a Rework needs the source pieces of P12 before Gudang FG can receive it | workbook (850 of 1,838); P1 W3; user 2026-12-24 (Q16) | service, form | planned |
| BR31 | When the output is below the quantity, the request still closes. After "Selesai", the page offers a new request with the same FG, Jenis, and GP, and with the missing quantity | user 2026-12-24 (Q7) | service, page | planned |
| BR32 | The recorder can ask for a Bahan pengganti from the acceptance until the finish. It names the largest number of pieces, a reason, and what changes: one line and its new item, or one recipe set and its other option. An option changes with all its items. The BAs for one line or one set never cover more pieces than the request has | user 2026-12-24 (Q6); P1 Q5 | service, form | planned |
| BR33 | Each Bahan pengganti needs a BA Ganti Bahan, which another person approves or refuses with a reason. This also holds for another option of the same recipe set. The page names each request that loses stock before the approval | user 2026-12-24 (Q6, Q13); changes P1 BR13 | service | planned |
| BR34 | The server gives the BA Ganti Bahan a number in the format of P8 BR14, with the type `GB`. The BA moves no stock | user 2026-12-24 (Q6); P8 BR14; user 2026-12-24 (Q16) | service | planned |
| BR35 | An approved Bahan pengganti is a line of the request. A new item gets the quantity per piece of the replaced line. An option keeps the quantities of the recipe. The Kebutuhan of each old and new line follows the number of pieces. P1 BR30 and P2 BR3 then use the new Kebutuhan. A new quantity below the approved pieces becomes the limit. A cancel of the request cancels a waiting BA | derived from Q6 | service | planned |
| BR36 | In the result, the recorder enters how many pieces got the Bahan pengganti, at most the approved number. The replaced line counts for the other pieces | derived from BR10, BR32 | service, form | planned |
| BR37 | An oil, an alcohol, and an item with "Tidak dilacak stok" cannot be replaced or be a Bahan pengganti | derived: another oil is another perfume; user 2026-12-24 (Q16) | service | planned |
| BR38 | During an active opname at GP, the finish and the reopening are refused. A save passes. During an active opname at Gudang FG, the receipt is refused. The give-back passes | item-stock BR57 | service | planned |
| BR39 | The finish needs a Warehouse with the mark "Gudang Utama FG". Without it, the finish is refused, and the message says what to set | supply BR9 | service | planned |
| BR40 | The result shows Standar, Terpakai, and Selisih per item. A Selisih refuses nothing. For an oil, the page says that the Racikan can also fill a Sisa racik | roadmap P3; Odoo practice; workbook | page | planned |
| BR41 | The list "Terima Hasil Produksi" has 25 results per page. It has a search on number and FG, and filters for status and production date | user 2026-12-24 (Q12); filters derived | service, page | planned |
| BR42 | Its first tab "Perlu Tindakan Saya" holds the outputs that the user can receive now. The menu item shows the count as a badge | user 2026-12-24 (Q12); ux-flow BR16, BR17 | service, page | planned |
| BR43 | In the request list of P1, "Perlu Tindakan Saya" also holds, for a recorder, each started request with a date before today and each "Hitungan Beda". For a replacement approver, it holds each BA Ganti Bahan that waits | derived from P1 BR45 | service, page | planned |
| BR44 | There is no Surat Jalan for an output | user 2026-12-24 (Q11): GP and Gudang FG are in one building | page | planned |
| BR45 | The result shows its history: each start, save, finish, give-back, reopening, receipt, and BA, with the user, the time, the old and new values, and the reason | S02, S14 | service, page | planned |
| BR46 | The oil field also accepts a calculation with numbers, `+`, and `*`, for example `8*400`. It reads numbers as BR7 says: `3.200` is 3,200 ml, and `3,2` is 3.2 ml. The form shows the result in ml before the save, and only the result is saved. Any other text is refused, `3.2` too | workbook (13 of 16 cells); user 2026-12-24 (Q17) | form | planned |
| BR47 | Next to the oil field, the form shows the Kebutuhan of the recipe and the Racikan that the entry gives: use ÷ recipe ratio, in litres. It is information only. The field starts empty | user 2026-12-24 (Q17) | form | planned |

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

"The entries of PA" are: output 373, cartons 11, `FO-NO1` 18,000 ml, and the rejects of this table.

| Item | Rusak vendor | Rusak produksi | Terpakai |
|---|---|---|---|
| `FO-NO1` | – | – | 18,000 |
| `MBC-120DB` | 2 | 0 | 375 |
| `SHR-HB` | 0 | 9 | 382 |
| `SPRY-G120` | 0 | 20 | 393 |
| `MB120V1-DB` | 0 | 7 | 380 |
| `PHB120E-NO1` | 7 | 2 | 382 |
| `SP120E-NO1` | 1 | 4 | 378 |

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
| AC11 | BR13 | Given the result form, then it has no field for a rejected finished product | result form | QA black box |
| AC12 | BR14 | Given PA, when R1 enters 18,000 ml `FO-NO1`, then its Terpakai is 18,000. An entry of 0, −1, or 18,000.123 is refused | result form | service test + QA black box |
| AC13 | BR15 | Given a request of 72 `A10M-NO1` with the Jenis Sisa racik, then the form has no oil field. The finish moves no oil | result form | service test |
| AC14 | BR16 | Given the entries of PA and no return, then the form shows for `FO-NO1`: received 23,000, returned 0, used here 18,000, and rest 5,000. When R1 saves without a finish, then a return (P2) of 5,001 is refused, and 5,000 passes | result form | service test + QA black box |
| AC15 | BR16, BR21 | Given 5,000 `FO-NO1` was returned to GM first, then PA reserves 18,000. When R1 finishes with the entries of PA, then the Sisa bibit is 0 | result form | service test |
| AC16 | BR17 | Given the recipe has `FO-ALK`, then the form has no entry for it, and the finish moves none | result form | service test |
| AC17 | BR18, BR19 | Given the entries of PA without cartons, when R1 finishes, then it is refused. With 0 it passes, and `BUK-P` stays 100. With 11, `BUK-P` has 89. A number of −1 or 1.5 is refused | result form | service test + QA black box |
| AC18 | BR19 | Given the entries of PA without an output or without the use of `FO-NO1`, when R1 finishes, then it is refused, and the message names the empty field. The same holds for the pieces of an approved Bahan pengganti (AC37) | result form | service test |
| AC19 | BR20, BR23, BR24 | Given the entries of PA, when R1 finishes, then GP has 5,000 `FO-NO1`, 25 `MBC-120DB`, 618 `SHR-HB`, 27 `SPRY-G120`, 20 `MB120V1-DB`, 118 `PHB120E-NO1`, 22 `SP120E-NO1`, and 89 `BUK-P`. PB now reserves 27 `SPRY-G120`. PA has "Menunggu Gudang FG", and WFG has no new stock | result form, request (P1) | service test + QA black box |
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
| AC31 | BR30 | Given a Rework of 1,897 `PP120E-ONL-D` with the output 1,838, when R1 types the Terpakai 850 of `SP120E-ONL` with 40 rejects, then it is saved without a reason. R1 can add the recipe line `PHB120E-ONL`. A line without a Terpakai refuses the finish, and 0 passes | result form | service test + QA black box |
| AC32 | BR30 | Given AC31 is finished and P12 has no source pieces for it, when F1 receives the output, then it is refused | receive form | service test |
| AC33 | BR31 | Given AC26, when S1 chooses "Buat permintaan untuk sisanya", then a new P1 form has `PP120E-NO1`, Produksi biasa, GP, and 27. Before AC26 the page does not offer it | request (P1) | service test + QA black box |
| AC34 | BR32, BR33, BR34 | Given an accepted request of 300 `DW110E-GOR-T`, when R1 asks to replace `DP-GGMFK` by `DP-UJI` (test item, not in the recipe) for 109 pieces with a reason, then the BA has the number `BA-PRD-GB-26-12-001` and waits. No stock moves. Without a reason it is refused | replacement form | service test + QA black box |
| AC35 | BR33 | Given AC34, when R1 approves the own BA, then it is refused. When V1 approves it, it has "Disetujui". When V1 refuses it instead, a reason is needed | replacement form | service test |
| AC36 | BR35 | Given AC34 is approved, then the request needs 191 `DP-GGMFK` and 109 `DP-UJI`. The proposal of a material request for that day has `DP-UJI` 109 when GP has none. When a new quantity of 100 is accepted, then it needs 0 and 100. Given AC34 still waits, when S1 cancels the request, then the BA has "Dibatalkan" | request (P1), request form (P2) | service test |
| AC37 | BR36 | Given AC36, the output 300, and 2 Rusak produksi of `DP-UJI`, when R1 enters 109 pieces, then the Terpakai is 191 `DP-GGMFK` and 111 `DP-UJI`. An entry of 110 pieces is refused. An empty field refuses the finish, and 0 passes | result form | service test + QA black box |
| AC38 | BR19 | Given AC34 still waits, when R1 finishes the request, then it is refused, and the message names the BA | result form | service test |
| AC39 | BR32, BR33, BR35 | Given an accepted request of 1,000 `V2E-GOR` with the main option (1 `GB-2GOREXT`), when R1 asks for the alternate (1 `GB-2L` and 1 `TS2E-GOR`) for 995 pieces, then a BA waits. After V1 approves it, the request needs 5 `GB-2GOREXT`, 995 `GB-2L`, and 995 `TS2E-GOR`. A second BA for 6 pieces of this set is refused | replacement form, request (P1) | service test + QA black box |
| AC40 | BR37 | Given PA, when R1 asks to replace `FO-NO1`, or names `FO-ALK` as the new item, then it is refused | replacement form | service test |
| AC41 | BR38 | Given an active opname at GP, when R1 finishes or opens again, then it is refused, and a save passes. Given an active opname at WFG, when F1 receives, then it is refused, and a give-back passes | result form, receive form | service test |
| AC42 | BR39 | Given no Warehouse has the mark "Gudang Utama FG", when R1 finishes, then it is refused, and the message names the mark | result form | service test |
| AC43 | BR40 | Given AC19, then the result shows `SPRY-G120`: Standar 373, Terpakai 393, Selisih 20. For `FO-NO1` it shows Standar 18,202.40, Terpakai 18,000, and Selisih −202.40, with the text about the Sisa racik | result | service test + QA black box |
| AC44 | BR41 | Given 30 results, then page 1 has 25, and page 2 has 5. A search for `PP120E-NO1` shows only its results | receive list | service test + QA black box |
| AC45 | BR42 | Given AC19, then PA is in the tab "Perlu Tindakan Saya" of F1, and the badge counts it. After AC26 it is gone | receive list | service test + QA black box |
| AC46 | BR43 | Given AC1 and today is 23 December, then PA is in the tab of R1. Given AC27, PA is in the tab of R1. Given AC34, the request is in the tab of V1 and not in the tab of R1 | request list (P1) | service test |
| AC47 | BR44 | Given AC19, then no page offers a Surat Jalan for the output | result, receive form | QA black box |
| AC48 | BR45 | Given AC29, when a reader opens the history, then it shows the first finish, the give-back with 370, the reopening with its reason, and the change of the output from 373 to 370 | result | service test |
| AC49 | BR25, BR28, BR33 | Given no token, then each route gives 401. Given a user without the key of an action, then that action gives 403 | – | route test |
| AC50 | BR46 | Given PA, when R1 types `45*400` for `FO-NO1`, then the form shows 18,000 ml and saves 18,000. `45*400+150` gives 18,150. `18.000` saves 18,000, never 18. `45*x`, `45*`, and `18.5` are refused | result form | component test + QA black box |
| AC51 | BR47 | Given PA and an empty oil field, then the form shows the Kebutuhan 19,520 ml and no Racikan. When R1 enters 18,000, then it shows 45 litres | result form | component test + QA black box |
| AC52 | BR5, BR22 | Given GP has 605 `SPRY-G120`: 400 for PA, 200 for PB, which is started, and 5 for PC, a request of 22 December without a start. When R1 finishes PA with 30 Rusak produksi of it, then PC loses 3 and keeps 2. PB keeps 200 | result form, request (P1) | service test |
| AC53 | BR16, BR21 | Given PA has the saved use 18,000 `FO-NO1`, and PD, a second request of 22 December, has the saved use 6,000 by mistake, then the form shows the rest −1,000, and each return is refused. When R1 finishes PA, then it passes, and GP has 5,000. When R1 finishes PD, then it is refused with 1,000 missing | result form | service test |
| AC54 | BR21 | Given the entries of PA with 101 cartons, when R1 finishes, then it is refused with `BUK-P`: stock 100, missing 1 | result form | service test |

QA scope: report needed: black box AC1–AC54, white box BR1–BR47.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Forged server fields | The body sends a status, a Terpakai without the reason, a BA number, or a time | Refused; the server sets or calculates them | S10, BR11, BR20 | route test | planned |
| AB2 | Double submit | A finish, a receipt, or a reopening is sent twice, or in parallel | One effect; the replay gives the first result | S11 | route test | planned |
| AB3 | Race for stock | R1 finishes PA while a transfer takes the same free `SPRY-G120` | One of them wins. The other is refused and sees the new stock | BR21, D14 | service test | planned |
| AB4 | Two recorders | R1 and R2 save the same old version | The second gets 409 `STALE_VERSION`; no entry is lost silently | D12, BR7 | service test | planned |
| AB5 | Receipt and reopening together | F1 receives while R1 opens again | One of them wins. The output is never stock while the materials are back at GP | BR25, BR28 | service test | planned |
| AB6 | Other Warehouse | A user without access to GP or WFG opens or changes a result by its id | 404; the result is in no list and no count | S05 | route test | planned |
| AB7 | Materials for the FG side | F1 without access to GP reads a result | The answer has the FG, the output, the cartons, and the dates. It has no material, no reject, and no stock of GP | S05 | route test | planned |
| AB8 | Own receipt or approval with act-as | R1 works as another account and receives the output, or approves the BA | 403 `ACT_AS_BLOCKED` | BR27, BR33, S14 | route test | planned |
| AB9 | Hidden loss | R1 raises a Terpakai to hide lost goods | The reason, the old number, and the user stay in the history. The Selisih shows it | BR11, BR40, BR45 | service test | planned |
| AB10 | Replacement after the approval | R1 changes the item or the number of pieces of an approved BA | Refused; R1 needs a new BA | BR33, S13 | service test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact; workbook 2026-12-24 |
| C2 | Actors, permissions, scope | Clear | user Q2, Q6; access-scope. The key names are for `ARC` |
| C3 | Scope and non-goals | Clear | user Q2, Q9, Q10 |
| C4 | Rules and examples | Clear | BR1–BR47, AC1–AC54 |
| C5 | Data, lifecycle, delete strategy | Clear | BR6, BR28, BR29: a posted result is reversed, never deleted |
| C6 | States and transitions | Clear | States; BR10 uses the copied recipe lines, so a recipe change has no effect |
| C7 | UX flow and list mode | Clear | user Q12 (paged, 25 per page) |
| C8 | Edge, failure, and abuse cases | Clear | BR21, BR22, BR38, BR39, AB1–AB10 |
| C9 | Integrations and background work | N/A | No Google Sheets link, no file, and no job |
| C10 | Non-functional, privacy, compliance | Clear | At most 18 requests a day in the workbook; S02 on each write. No personal data |
| C11 | Impact on modules and the contract | Clear | Changes to other slices; For `ARC` |
| C12 | Terminology | Clear | Terms. `docs/product-context.md` needs an update before the code (For `ARC`) |
| C13 | Completion signal | Clear | AC1–AC54; the parallel run |

## Clarifications

### Session 2026-12-24

- Q1: When does the stock change? → A: once, at the finish. The entries can be saved in steps (user) → BR1, BR7, BR20
- Q2: How does the output reach the FG Warehouse? → A: the staff of Gudang FG count it, then it becomes good stock. No QC (user) → BR24, BR25
- Q3: How does the team record the packaging? → A: the output and the rejects per cause. The system calculates the use, and a change needs a reason (user) → BR9–BR11
- Q4: What happens when the use is above the stock at GP? → A: the finish waits until the stock is correct, with a Tambahan (P2) or a BA (P8) (user) → BR21
- Q5: How does the team record the oil? → A: in ml, as in the sheet. Litres of mix would confuse the team (user) → BR14
- Q6: Where does the BA of a replacement outside the recipe belong? → A: inside the production request. It has a number and an approval, and it moves no stock (user) → BR32–BR36
- Q7: What happens to the rest when the output is below the plan? → A: the request closes, and the rest is a new request (user) → BR31
- Q8: How is a wrong entry corrected after the finish? → A: open the result again until Gudang FG receives it. A different count goes back to GP. Later corrections are a BA (user) → BR26, BR28, BR29
- Q9: How are cartons recorded at the go-live? → A: P3 records the number and lowers the stock of `BUK-P`. P6 keeps the rest (user) → BR18
- Q10: Does a rejected finished product need its own field? → A: no, the rejects per material are enough (user) → BR13
- Q11: Is Gudang Utama FG in the same building as GP? → A: yes, so there is no Surat Jalan (user) → BR44. This also answers P2 A12
- Q12: Which list mode for the receipt? → A: 25 per page, with the tab "Perlu Tindakan Saya" (user) → BR41, BR42
- Q13: Can a part of the pieces use another option of the recipe after the start? → A: yes, with a BA that another person approves (user) → BR33. This changes P1 BR13
- Q14: How does the production start? → A: with its own button, not with the first save. A started request keeps its stock, and a wrong start can be undone with a reason (user) → BR2, BR5, BR6
- Q15: Can the output be above the plan, and who can receive it? → A: never above the plan; extra pieces are a Sisa racik. Nobody who typed the result can receive it (user) → BR8, BR27
- Q16: Are the rules for the BA number, the cartons, and the rework right? → A: yes. The BA is `BA-PRD-GB-26-12-001`, a photo is optional, and an oil is never replaced. The carton number is required, and 0 is allowed. In a rework, the team types each use (user) → BR18, BR30, BR34, BR37
- Q17: Can the oil field also accept a calculation, as in the sheet? → A: yes. `8*400` gives 3,200 ml, and the form shows the recipe need and the litres of mix next to it (user) → BR46, BR47
- Q18: Where does the stock come from when a request uses more than it reserved? → A: first the free stock of GP, then the reservations of other requests. The page names them before the user confirms (user) → BR22

The user confirmed one assumption at the Ready:

- A10: Q14 says that a started request keeps its stock. Q18 says that an overrun can take the stock of other requests. Read together: a started request loses stock to another request only by an overrun, and only after the free stock and the requests without a start are used up.

## Open questions

- **OQ1 (production team).** What is the 8 in `=8*400` (`DAY 2` cell G12)? We read it as litres of mix. — blocks: nothing in P3. P4 needs it to calculate the leftover mix, and BR47 shows it
- **OQ2 (production team).** Who types the result, and when: during the work or at the end of the day? — blocks: nothing. It decides who gets the key and if the form must work on a phone
- **OQ3 (production team).** Are bottles that QC takes counted as rejects, as on 18 December? In ERP they are a BA of the type SQ (P8). — blocks: nothing
- **OQ4 (P1 OQ4, user with `ARC`).** Does the empty 10 ml atomizer get its own SKU before the item release? — blocks: the go-live for these products (W1), not the rules
- **OQ5 (production team).** What happens to material that came damaged from the vendor: thrown away, or sent back? — blocks: P10, not P3
- **OQ6 (production team).** Which position approves a Bahan pengganti? — blocks: nothing. The position of a key is role data
- **OQ7 (FG Warehouse).** Who counts and receives the output at Gudang FG? — blocks: nothing. It is role data

## Changes to other slices

The `SA` makes these changes after the Ready, on the branch of each slice, with the approval of the user.
The rows of P1 are done on `feature/production-request` (its Q18 and Q19). The rows of P2 and P8 are done on their branches.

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

## For `ARC`

- **Movement types.** Production use, its reversal, and production output are new. Each posting needs a link to the result.
- **Output outside a route.** The output goes from no Warehouse into Gudang FG. This is not a supply relation, so supply BR12 does not block it ([po-qc-items](../../purchase/po-qc-items/README.md), user 2026-12-15).
- **Oil per day.** The Sisa bibit needs the receipts and returns of P2 and the use of this file. Build these parts together with P1 BR54.
- **Two Warehouses, two times.** The finish posts at GP only, and the receipt posts at Gudang FG only. Between them the output is in no stock. A report must show it as "Menunggu Gudang FG".
- **Reopening.** The reversal is a new posting with the time of now (ADR 0023). AC29 compares the balances, not the movements.
- **Number entry.** Other ERP forms turn a comma into a point and read `3.200` as 3.2 (`recipe-form.ts:15`). Each number field of this file needs its own reading (BR7, BR46).
- **The carton item.** Do not hard-code `BUK-P`. After the item release it is also an FG item. A setting beside the marks of the Warehouse can hold it.
- **Atomizer.** W1 and P1 OQ4 need one decision before the item release.
- **Rework.** BR30 needs the source pieces of P12. Until then, do not release the Jenis Rework.
- **Rejects per cause.** Store them per result and item, so that P10 and a vendor report can read them.
- **Release order.** P1, P2, P3, P4, and the rework part of P12 go live together.
- Update `docs/product-context.md` with the terms, and link this module in `docs/modules/README.md`. Both need the owner position.

## Ready

Ready: 2026-12-24, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7).

SA hand-off (2026-12-24, holder Epheyy, SA executor Claude Code in this session):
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

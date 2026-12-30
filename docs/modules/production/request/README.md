# Production — production request with a stock check

Status: requirements ready for design (P1 and P5 of the Production roadmap), on `feature/production-request`: no technical design and no code
Owner modules: backend `apps/api/src/modules/application/production/`, contract `packages/shared/src/production/`, frontend `apps/web/src/features/production/` (`ARC` confirms)
Base path: `/api/app/production/request` (`ARC` confirms)
Plans: none yet

This file needs the recipe rules BR56–BR77 (P0b). They are on the branch `feature/production-recipe-data`, in `docs/modules/production/recipe/README.md`, and not in `staging` yet. "P0b BRn" below points to them.
It also needs the mark and the return of oil from the material request (P2). They are on the branch `feature/production-material-request`, in `docs/modules/production/material-request/README.md`. "P2 BRn" below points to them.
The start of production, the result, and the BA for a replacement belong to P3. They are on the branch `feature/production-result`, in `docs/modules/production/result/README.md`. "P3 BRn" below points to them.
The source pieces of a rework, their test, and the pages for many reworks belong to the rework file. It is on the branch `feature/production-rework`, in `docs/modules/production/rework/README.md`. "Rework BRn" below points to it.
The opname of returned goods is on the branch `feature/stock-opname-return`, in `docs/modules/warehouse/stock-opname-return/README.md`. "Opname Return BRn" below points to it.

## Purpose

A production request ("Permintaan Produksi") says which FG item production makes, how many, and on which day.
The request calculates its materials from the recipe and checks them against the stock.
A second person accepts it at Gudang Produksi (GP). The acceptance reserves the stock. The request with the nearest production date gets the stock first.
Oil is the exception. It goes back to Gudang Manukan (GM) each day, so it serves only the day for which it was asked.
A week view shows the planned minutes of each day and marks a day above its capacity.

## Problem and impact

- **Problem 1.** The team plans production in a spreadsheet with one tab per day. ERP has no request, so ERP does not know which stock production needs.
- **Problem 2.** The spreadsheet compares each day with the same stock number. Two days can both be green for the same oil (Workbook findings, `FO-GOR`).
- **Problem 3.** The spreadsheet counts materials that are not used: all bottles of a 2 ml FG, and the oil of leftover mix and rework.
- **Who has it.** Admin Produksi, who plans. The staff of GP, who receive the plan. The staff of GM, who get the material requests.
- **Outcome.** Each production has one request in ERP with a correct material list, a stock status, an acceptor, and a reservation.
- **Success signal.** In the rehearsal before the first day, ERP and the copy of the spreadsheet show the same FG and quantity for each request. Each difference has a cause. No quantity is reserved twice. The go-live plan describes the rehearsal (`docs/modules/production/go-live/README.md` BR9 and BR10, on `feature/production-go-live`).
- **Go-live rule (user).** The spreadsheet closes at once. No work stays in it, because that doubles the work. So this slice goes live only together with P2, P3, P4, and the rework part of P12.
- **Affected modules and data.** `production` (new document), `rbac` (new keys), the planned minutes per FG size, and the capacity of a day. `item-stock` gets a new source of reservations. Read only: recipe, `item`, `warehouse`.

## Codebase findings

Read on 2026-12-22 and 2026-12-23 at `staging` = `6330c09eb`. The output per day was read on 2026-12-30. The workbook is live, so its counts hold for that time only.

### Workbook findings (DECEMBER 2026, tabs `DAY 1` to `DAY 6`)

- 48 requests in six days, 17 to 23 December: 2 to 13 per day. One request holds one FG. The same FG repeats on one day on 17, 18, and 21 December. [Certain]
- Free text above a request: leftover mix ("SISA RACIK") on 10 requests, rework on 3, and one each for employee perfume, a QC stress test, and a reschedule. 32 have none. [Certain]
- All 10 leftover requests stand on days that were already produced. So the team probably adds them after the mixing. [Likely]
- The sheet counts oil and alcohol for leftover mix. `DP120E-ONL-T-D` 81 on 19 December shows 2,964.6 ml `FO-ONL`, but only 81 sprayers and 81 bottles were recorded as used. [Certain]
- The sheet counts all materials for rework. `PP120E-ONL-D` 1,897 on 18 December shows 69,430 ml `FO-ONL`. The recorded use has no oil and no hardbox: [Certain]

| Material of the rework | Planned by the sheet | Recorded use |
|---|---|---|
| Cap `MBC-120BL-D` | 1,897 | 1,838 |
| Sprayer `SPRY-G120` | 1,897 | 1,977 |
| Bottle `MB120V1-BL-D` | 1,897 | 2,001 |
| Plate sticker `SP120E-ONL` | 1,897 | 850 |

- Each of the 3 rework requests used at least one material. [Certain]
- **One stock for two days.** `FO-GOR` had 14,100 ml at GP. 22 December needs 13,250 ml and 23 December needs 4,285.5 ml. Both days are green, but 3,435.5 ml are missing. [Certain]
- **A real shortage.** `DW110E-GOR-T` 300 on 22 December needs 300 `DP-GGMFK`. GP has 191 and GM has 0. No material request was typed. [Certain]
- **Material requests follow "need − GP stock".** This holds for each typed request of 22 and 23 December: the GP stock of the item was below the need. [Certain]
- **Recipe options.** 11 of the 17 requests of 22 and 23 December need the plain bottle, because the branded bottle is nearly gone. `GB-2GOREXT` has 5 left. [Certain]
- The sheet counts all three bottle rows of a 2 ml FG at once, so it triples the need of bottles. [Certain]
- An alternate can be short too. `TS2E-GOR` has 1,868, but `V2E-GOR` needs 1,000 on 22 December and 2,000 on 23 December. [Certain]
- **Planned minutes.** The sheet multiplies the quantity by a time per size. The six days have 413, 490, 592, 346, 647, and 285 minutes. No formula compares them with a limit. Without rework and leftover mix, the days have about 409, 490, 593, 341, 134, and 264 minutes. [Certain]
- The time per size is 480 minutes divided by the daily capacity of the size, plus 10% allowance. For 2 ml: 28,800 ÷ 9,000 × 1.1 = 3.52 seconds (`DB` tab). [Certain]
- **Real output per day.** The tabs `PRODUCTION OUTPUT` of October, November, and December have 61 weekdays and 12 Saturdays with output, until 28 December. [Certain]
  - With the times of the sheet, 40 of the 61 weekdays are above 480 minutes. In 8 of the 10 weeks with output on all five weekdays, the average is above 480 too. The highest average is 723. [Certain]
  - Above 700 are 13 weekdays, and above 800 are 5. One Saturday is above 300. [Certain]
  - The sheet plans with 2,000 pieces a day for 100 to 120 ml, and with 9,000 for 2 ml. The output was above 2,000 on 15 of 63 days, and above 9,000 on 3 of 51. The output of 10 and 15 ml was never above its number. [Certain]
  - These minutes leave out rework, which has its own tab. A single high day can hold output that was typed late, for example 1,174 minutes on 7 December. [Likely]
- **Days without output.** 31 October, 30 November, and 25 December have none. The first two are the last workdays of their month, when the team counts the stock, and the third is Christmas. The October tab has no column for the 31st. [Likely]
- **Changes.** The sheet has the rule "no change after entry". Still, `PP120E-DAY` of 17 December has an empty quantity and the note "reschedule tutup baru acc jam 12.00". It stands on 22 December with 100. [Certain] The reason is the approval of a new cap. [Likely]
- **One SKU for two goods.** The recipes of `A10M-CHA`, `A10M-GOR`, `A10M-HOL`, `A10M-HOL-EX`, `A10M-NO1`, and `A10M-ONL` use an empty atomizer with the same SKU as the finished product. `A10M-HOL` 500 on 21 December used 525 empty atomizers `A10M-HOL`. [Certain]
- **Finished quantity.** Of 30 finished requests, 23 match the plan. `PP120E-ONL-D` made 849 of 1,000. The real quantity belongs to P3. [Certain]
- **Archive.** The team reuses the six `DAY` tabs and keeps a PDF or a screenshot of each day. It does not print them, as far as the user knows (2026-12-23). [Likely]
- The block `PRE-PLAN` of `JADWAL PRODUKSI` holds dates of October and `#REF!`. It is not in use. [Likely] Its formula checks each product alone and adds up no day. [Certain]

### Where each part of the sheet goes

| Part of the sheet | Slice |
|---|---|
| FG, quantity, date, note, material list, stock colors | P1 |
| `JADWAL PRODUKSI` (requests of the week), the planned minutes, and the capacity of a day | P1 |
| "LIST SHOPPING" (oil and other materials to ask from GM) | P2 |
| Materials issued and used | P3 |
| Good, rework, and rejected quantity | P3 |
| Leftover mix | P4 |
| Return of rework goods to stock | rework part of P12 |

### Exists in ERP

- `production` holds the recipe only. ERP has no production request and no production order.
- Reservations per item and Warehouse, GOOD only: Dipesan, Tersedia, and Kurang ([item-stock](../../warehouse/item-stock/README.md) BR51). `changeItemStockReservations` in `apps/api/src/lib/item-stock-ledger.ts` changes them.
- [ADR 0023](../../../architecture/0023-live-stock-quantity-model.md) already names a production order as a flow that reserves stock.
- Every other outbound posting checks Tersedia and never uses a reservation of a document (item-stock BR53).
- An active opname refuses each raise of Dipesan. A release passes (item-stock BR8). After an opname, reservations stay and Kurang shows the difference (item-stock BR61).
- The tab "Perlu Tindakan Saya" with a badge ([ux-flow](../../warehouse/ux-flow/README.md) BR16, BR17).
- Document numbers per month: `apps/api/src/lib/stock-document-number.ts`.
- Marks for a Warehouse: "Gudang Utama RM" and "Gudang Utama FG" ([supply](../../warehouse/supply/README.md) BR9–BR11). An administrator sets a mark in "Detail Gudang" and can move it to another Warehouse there. The migration sets no mark.
- A save of a recipe replaces all its lines (recipe BR9). So a request needs its own copy of the lines.

- "Forecast Discontinue" plans the use-up of the materials of an FG with the status Discontinue ([discontinue-items](../../forecast/discontinue-items/README.md)). So production can still make such an FG.
- A product before its launch has the status New Launching. Only a Projection of Prodev can hold its recipe ([prodev/items](../../prodev/items/README.md) BR7). The reading of a recipe in `production` refuses this status today (`recipe-write.shared.ts:34`).
- The item release makes one item of each SKU that FG and RM share ([release](../../item/release/README.md) Q34). It is not in production yet (`origin/main` still has the old FG and RM modules, 2026-12-23).

### Not found

- A mark for the production Warehouse. The seed file has "Produksi" and "Kandangan", and the code must not depend on a name.
- A time per FG size.
- A capacity of a day, and a list of holidays or days with overtime.
- A notification without a PO. `Notification.po_id` is required (`apps/api/prisma/schema.prisma`).
- A partial reservation. A transfer reserves its whole quantity or is refused ([ADR 0025](../../../architecture/0025-item-stock-transfer-reservations-and-opname-shortage.md)).
- An order between reservations. Today a reservation never moves from one document to another.

### Practice

- **Check at the release, and show the missing parts.** SAP checks material when an order is created or released. A short order gets the status "missing part". A setting decides if it can still be released ([SAP Learning](https://learning.sap.com/courses/manage-production-orders-in-sap-s-4hana-manufacturing/executing-material-availability-checks)).
- **A later change needs a new check.** In SAP, a new date or quantity does not start the check by itself ([SAP Help](https://help.sap.com/saphelp_46C/helpdata/EN/b1/c04736439a11d189410000e829fbbd/content.htm)). BR35 closes this gap.
- **Reserve at the submission, and copy the BOM.** ERPNext reserves the available stock at the submission. It copies the BOM lines into the work order ([stock reservation](https://docs.frappe.io/erpnext/stock-reservation-for-work-order.md), [work order](https://docs.frappe.io/erpnext/work-order.md)).
- **Take a promise back for a more urgent order.** SAP lets a user withdraw a confirmed quantity and give it to an order with a higher priority ([SAP Help](https://help.sap.com/saphelp_46c/helpdata/en/dd/55ff7f545a11d1a7020000e829fd11/content.htm)).
- **Order by date.** The allocation report of Odoo lists the open orders by their scheduled date, the nearest first ([Odoo 18](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/reporting/allocation.html)).
- **A capacity per weekday, and another one for a period.** In SAP, an interval of available capacity replaces the standard capacity for a time. It can have a number per weekday ([SAP Help](https://help.sap.com/saphelp_46c/helpdata/en/33/4c99f41d9411d293670000e8323492/content.htm)). In ERPNext, the dates of the holiday list of a workstation are no working days ([workstation](https://docs.frappe.io/erpnext/workstation.md)).
- **Show an overload.** The load report of SAP compares the required with the available capacity, so a planner sees an overload early ([SAP Learning](https://learning.sap.com/courses/exploring-the-capacity-planning-in-sap-s-4hana/evaluating-with-the-work-center-load-report)).

### Recommendation

Build one document with three types. Copy the recipe lines at the acceptance. Reserve through the item stock ledger, but allow a partial reservation. Give the stock at GP to the nearest production date, also when a later request was accepted first. Keep oil with the day for which it was asked.
Reuse the second person, the return, and the tab "Perlu Tindakan Saya" from the stock documents.
Compare the minutes of a day with one number that the team can change, and never refuse a request for it.

## Weak points of the request

1. **W1. An acceptance is no promise of stock.** A request with a nearer date takes stock from an accepted request with a later date (BR30). A new date does the same, and it needs no acceptance (BR34). BR53 names each request that loses stock before the user confirms.
2. **W2. A short request can lock other materials.** `DW110E-GOR-T` 300 reserves 11,550 ml `FO-GOR`, but 191 pieces need only 7,353.5 ml. Another request of that day cannot use the other 4,196.5 ml until someone lowers the quantity.
3. **W3. The need of a rework is an estimate.** It is quantity × recipe. The rework of 18 December (1,897) used 850 plate stickers, but 2,001 bottles. So a rework can reserve too much or too little. P3 corrects it.
4. **W4. P1 cannot go live alone.** Only P3 uses up a reservation. Without P3, reserved stock stays locked.
5. **W5. GM stock can be counted twice.** Until P2 reserves stock at GM, two requests can both show "Perlu dari GM" for the same stock.
6. **W6. A forgotten request loses its stock.** A request with a past date ranks last (BR40). A production that slips by one day needs a new date first. Its oil goes back to GM and is asked again for the new day (BR34). Its place in "Perlu Tindakan Saya" tells the maker.
7. **W7. The minutes of a day do not show all work.** Rework and leftover mix have no minutes (Q16). On 18 December the total is 134 minutes, but the day also has a rework of 1,897 pieces. So a full day can have no mark.
8. **W8. The need is as good as the recipe.** The overfill of 10 ml and 2 ml is still an open question of P0b.
9. **W9. After the acceptance, a recipe option changes only with a BA.** The team often looks for a replacement after it accepts (Q2), and BR30 can make a request short later. A BA Ganti Bahan closes this gap without a cancel (P3 BR32 to BR36). But the production cannot finish while the BA waits for its approval.
10. **W10. The empty atomizer disappears from the need of six 10 ml products.** After the item release, the atomizer and the finished product are one item. A recipe cannot hold its own item, so the import drops the atomizer line. The request then does not check or reserve atomizers, and both goods share one stock number. December made 5,015 pieces of four of these products (OQ4).
11. **W11. A request looks short until its oil arrives.** Oil at GP for one day does not count for another day (BR54). So "Bisa dibuat sekarang" is 0 until GP receives the oil of that day, also when only the packaging is short. Oil that is still at GP for today does not count for tomorrow. When GM has none left, tomorrow shows "Kurang" until the return arrives (OQ5).
12. **W12. The capacity compares days. It is not the working time.** With the times of the sheet, most weekdays are above 480 minutes. The times are too long, or several jobs run at the same time. The first number, 800, fits these times only. When the team corrects a time per size, it must check the capacity too (OQ6).
13. **W13. Two waiting requests can count the same stock.** Each shows "Cukup" until GP accepts one of them (BR19). So a day can be short without a mark. The block `PRE-PLAN` had the same gap.

## Terms

| Term | Meaning |
|---|---|
| Permintaan Produksi | The document of this feature. In this file: request |
| Jenis | The type of a request (table below) |
| GP | The production Warehouse that the request names |
| GM | The Warehouse with the mark "Gudang Utama RM". For an FG component, see BR52 |
| Kebutuhan | The need of an item for the request |
| Urutan stok | The order in which accepted requests get the stock at GP (BR30) |
| Jatah GP | The stock of an item at GP that a request gets by the Urutan stok. Before the acceptance, it is what the request would get if it were accepted now. After the acceptance, it is the reservation of the request. For a daily-return item, see BR54 |
| Kembali setiap hari | The mark of a category whose items go back to GM each day, today "Fragrance Oil" (P2 BR29). In this file, such an item is a daily-return item |
| Kekurangan | Kebutuhan minus the quantity that the request has reserved at GP |
| Bahan kurang | The mark of a request that GP and GM together cannot cover |
| Bisa dibuat sekarang | The number of pieces that the Jatah GP covers |
| Opsi utama, Pengganti | The main option and an alternate option of a recipe set (P0b) |
| Lewat jadwal | The mark of an accepted request with a past production date and no start of production |
| Tidak dilacak stok | An item without a stock record, today `FO-ALK` only (P0b) |
| Kapasitas | The planned minutes that the whole production can do on one day. In this file: capacity |
| Kapasitas khusus | The own capacity of one date, for example for overtime or a holiday |
| Libur | A day with the capacity 0 |

| Jenis | Counted recipe lines |
|---|---|
| Produksi biasa | All lines, with one option of each set |
| Sisa racik | All lines except oil and alcohol, with one option of each set |
| Rework | Only the lines that Admin Produksi ticks. The source pieces come from "Gudang Return" (Rework BR5) |

## Actors and permissions

The position that holds a key is role data. The proposed names are for `ARC` to confirm.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Request reader | See the list, the week, and the requests | `production:request:read` (Lihat) | its Warehouses | planned |
| Request maker (Admin Produksi) | Create, change, and cancel a request; ask for a new quantity; move the date | `production:request:write` (Kelola) | its Warehouses | planned |
| Request acceptor (GP) | Accept or return a request or a quantity change of another person | `production:request:accept` (Penuh) | its Warehouses | planned |
| Recipe editor | Set the time per FG size | `production:recipe:write` (exists) | global master data | planned |
| Request maker (Admin Produksi) | Set the capacity of a weekday and of a date | `production:request:write` (the key of a maker) | the whole production | planned |

"Its Warehouses" follows [access-scope](../../warehouse/access-scope/README.md): `warehouse:read` or one key per Warehouse. The Warehouse is the GP of the request.

## Scope

In scope:
- The request with three types, its material list, and its option of each recipe set.
- The stock check at GP and GM, "Bahan kurang", and "Bisa dibuat sekarang".
- The acceptance by a second person, the return, and the reservation at GP.
- A new date and a new quantity after the acceptance, and the cancel.
- The list, the tab "Perlu Tindakan Saya", and the tab "Jadwal" with planned minutes.
- The time per FG size.
- The capacity of a day, and the marks of a day in "Jadwal" (P5 of the roadmap).

Out of scope:
- **A print of the day.** The PDF of today is an archive, because the `DAY` tabs are reused. ERP keeps each request with its history, and "Jadwal" opens each past week. A list for the picking of materials belongs to P2 or P3.
- **The material request to GM, and rounding to full packs.** P2.
- **The issue of materials, and a replacement after the acceptance with its BA.** P3 (Q5, Q18).
- **The good, rework, and rejected quantity.** P3.
- **The leftover mix: its ml, its source, and the tab "Sisa Racikan".** P4, in the document of P3 (P3 BR48 to BR59).
- **The goods that a rework repairs, their test, and half-made goods.** The rework part of P12, in the rework file.
- **A capacity that refuses a request, a capacity per line or per person, and the remaining minutes of a day.** The user left them out (Q22, Q23, Q25).
- **A page that says what to make.** It is P7, on `feature/production-need`, in `docs/modules/production/need/README.md`. It comes later and creates requests by the rules of this file. Until then, the user types each request.
- **Import of the old tabs.** The first day starts with new requests.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A request has one FG item, one quantity, one production date, one Jenis, and one GP | workbook (one FG per block); user 2026-12-23 (Q6) | contract, DB constraint | planned |
| BR2 | The same FG can stand in several requests of one day | workbook (17, 18, and 21 December) | service | planned |
| BR3 | The quantity is a whole number of 1 or more | workbook; `item-unit-quantity.ts` (FG is whole) | contract, DB constraint | planned |
| BR4 | A new or changed production date is today or later (WIB) | user 2026-12-23 (A4) | service, form | planned |
| BR5 | The FG is live and has Others off. It has a recipe without a line "tidak valid". An FG with the status New Launching or Discontinue is allowed, and the form shows this status | recipe BR11; prodev/items BR7; Forecast Discontinue; user 2026-12-23 (A9) and 2026-12-30 (Q28) | service, form | planned |
| BR6 | GP is a live STANDARD Warehouse in the scope of the maker | item-stock BR51; user 2026-12-23 (A1) | service, form | planned |
| BR7 | The Jenis decides which recipe lines count (table in Terms). A Rework has at least one ticked line. Its source pieces do not count as one (Rework BR5) | user 2026-12-23 (Q6); workbook (3 of 3 rework); user 2026-12-23 (A5, A6) | service, form | planned |
| BR8 | A request has an optional note. Each reader sees it in the list and in the request | workbook (employee perfume, stress test) | contract, page | planned |
| BR9 | The server gives the document number at the first save: `PP-YYYYMM-NNNNN`, with the month of the save (WIB). `PP` stands for Permintaan Produksi. A cancelled request keeps its number | S10; `stock-document-number.ts`; ASSUMPTION A3 | service, DB constraint | planned |
| BR10 | The system calculates the Kebutuhan of each counted line from the quantity and the recipe (recipe BR8, P0b BR58). No user types a material quantity | roadmap P1; user 2026-12-23 (Q6) | service | planned |
| BR11 | Only the final Kebutuhan rounds. An RM item rounds half-up to 2 decimals. An FG component rounds up to a whole number | recipe BR39; stock precision; user 2026-12-23 (A13) | service | planned |
| BR12 | An item in several counted lines has one Kebutuhan: the sum of its lines | derived from item-stock BR51 (one balance per item) | service | planned |
| BR13 | A request uses exactly one option of each recipe set for its whole quantity. After the acceptance, a part of the pieces can use another option, with an approved BA (P3 BR33). In a Rework, the first sentence holds only for a set with a ticked line. The ticked lines of one set belong to one option | P0b BR61; user 2026-12-22 and 2026-12-24 (Q18); derived from BR7 | service | planned |
| BR14 | The system proposes the first option whose own tracked items are all covered for the whole quantity by the Jatah GP plus the Tersedia of GM. The order is the main option, then the order of P0b BR63. In a Rework, the maker ticks the option, and there is no proposal | user 2026-12-23 (Q9) | service | planned |
| BR15 | When no option is covered, the system proposes the option whose own tracked items make the most whole pieces from the Jatah GP plus the Tersedia of GM. Two equal options follow the order of BR14. The request shows its shortage | user 2026-12-23 (Q12) | service | planned |
| BR16 | The maker can choose another option before the acceptance. This choice needs no BA. A later one does (P3 BR33). A change of the quantity, the date, or GP calculates the proposal again, but it never replaces an option that the maker chose. A later change of stock does not change a saved option. The request shows the option, who chose it (system or maker), and the reason of the proposal: the short item with its stock and its need | user 2026-12-23 (Q5, Q9) | service, page | planned |
| BR17 | An item with "Tidak dilacak stok" shows its Kebutuhan only. It has no stock status, no Kekurangan, and no reservation | P0b BR69; user 2026-12-22 | service, page | planned |
| BR18 | Each tracked item has one status. "Cukup": the Jatah GP covers the Kebutuhan. "Perlu dari GM": the Jatah GP plus the Tersedia of GM cover it. "Kurang": they do not. The page shows the name of the Warehouse in place of "GM" | workbook (color rules); user 2026-12-23 (Q2) | service, page | planned |
| BR19 | Before the acceptance, the Jatah GP counts the free stock at GP plus the stock that accepted requests behind this request, without a start of production, hold (P3 BR5). After the acceptance, it is the reservation of the request. BR54 limits both for a daily-return item | derived from BR30 | service, page | planned |
| BR20 | A request with at least one item "Kurang" has the mark "Bahan kurang" in the list and in the request. Without it, the list shows the worst item status of the request. A request in "Dibatalkan", "Menunggu Gudang FG", "Hitungan Beda", or "Selesai" needs no more stock. It shows no item status, no Kekurangan, no "Bisa dibuat sekarang", and no mark. The list shows "–" | user 2026-12-23 (Q2); derived; P3 BR23 | service, page | planned |
| BR21 | "Bisa dibuat sekarang" is the largest whole quantity whose tracked items are all covered by the Jatah GP. It is never above the quantity of the request | user 2026-12-23 (Q2) | service, page | planned |
| BR22 | The check reads the mark "Gudang Utama RM" each time, so a moved mark needs no code change. When no Warehouse has the mark, or GP has it, the check uses GP only. The page says that GM is not set | supply BR10, BR11; user 2026-12-23 (Q14); ASSUMPTION A2 | service, page | planned |
| BR23 | A shortage never refuses a save or an acceptance | user 2026-12-23 (Q2) | service | planned |
| BR24 | The stock quantity of GM shows only to a user who may read the stock of GM. Another user sees the status only, also in the reason of BR16. Each request reader sees the GP quantities of the request, because its scope is GP. The form of a material request is an exception (P2 BR10) | access-scope; ASSUMPTION A12 | service | planned |
| BR25 | A saved request has the status "Menunggu Diterima" and reserves nothing | user 2026-12-23 (Q8) | service | planned |
| BR26 | A user who created the request, or changed it before its acceptance, cannot accept or return it | user 2026-12-23 (Q1); S14 | service | planned |
| BR27 | The acceptance calculates the lines from the recipe of that moment and copies them into the request. A later change of the recipe does not change an accepted request. Only an approved Bahan pengganti changes its lines (P3 BR35). A Sisa racik also keeps the oil, its ml per piece, and its ratio, without a Kebutuhan (P3 BR50) | recipe BR9; ERPNext practice | service | planned |
| BR28 | The acceptance is refused when the recipe result differs from what the acceptor saw. The page then shows the new lines | D12; coverage C6 | service | planned |
| BR29 | The acceptance puts the request into the Urutan stok. Each tracked item reserves the smaller of its Kebutuhan and its Jatah GP. All items of all changed requests are saved in one step, or nothing | user 2026-12-23 (Q8); ADR 0025 (changed: partial) | service | planned |
| BR30 | The Urutan stok is the production date, the nearest first. On one date, a Rework comes after each other Jenis. Then the request with the earlier first acceptance comes first. An accepted request never lacks an item at GP while an accepted request behind it, without a start of production, holds that item. A started request keeps its reservation (P3 BR5). From its test on, a Rework keeps its source pieces (Rework BR17). This holds after each acceptance, new date, new quantity, cancel, and change of the stock at GP. It also holds after an undo of the start, a finish, a reopening, and an approved Bahan pengganti (P3). For a daily-return item, it holds only between requests of one date (BR54) | user 2026-12-23 (Q13, Q17), 2026-12-24 (Q19), and 2026-12-28 (Q21); ASSUMPTION A15 | service | planned |
| BR31 | The acceptor can return a waiting request with a reason. It gets the status "Dikembalikan" | stock-opname BR18, BR19; derived from Q1 | service | planned |
| BR32 | Before the acceptance, a maker can change every field except the number. A save sets the status to "Menunggu Diterima" | derived from Q1, Q4 | service | planned |
| BR33 | After the acceptance, a maker can change only the date and the quantity, each with a reason. The start of production ends this (P3 BR2). A Bahan pengganti changes the materials, with an approved BA (P3 BR32 to BR36) | user 2026-12-23 (Q4, A10) | service, form | planned |
| BR34 | A new date takes effect at once, also in the Urutan stok. So a nearer date can take stock from another accepted request without a start, and a later date can lose stock to one. For a daily-return item, the request releases the stock of the old date. It gets a share of the stock that GP has for the new date, if there is any | user 2026-12-23 (Q7, Q13, Q17) | service | planned |
| BR35 | A new quantity, up or down, waits for an acceptance. Until then the old quantity and its reservation stay. A request has at most one open new quantity (waiting or returned). A maker can withdraw it. The start of production ends it (P3 BR4) | user 2026-12-23 (Q7) | service, DB constraint | planned |
| BR36 | A user who created the request, or asked for the new quantity, cannot accept or return the new quantity | user 2026-12-23 (Q1, Q7); S14 | service | planned |
| BR37 | The acceptance of a new quantity calculates the Kebutuhan from the copied lines of BR27. With an approved Bahan pengganti, P3 BR35 applies too. BR30 then holds with the new Kebutuhan. The date and the first acceptance of the request stay | user 2026-12-23 (Q4, Q7) | service | planned |
| BR38 | An acceptor can return a new quantity with a reason. The request shows "Perubahan jumlah dikembalikan" until a maker asks again or withdraws it. The old quantity stays | derived from Q7 | service | planned |
| BR39 | A maker can cancel a request with a reason until the start of production (P3 BR2). The cancel is final, releases the whole reservation, and ends a waiting quantity | item-stock BR52; user 2026-12-23 (A7) | service | planned |
| BR40 | An accepted request with a past date and no start of production shows "Lewat jadwal". It ranks behind each request of today or later in the Urutan stok, until a maker gives it a new date. Among such requests, the oldest date comes first | derived from Q13; ASSUMPTION A17 | service, page | planned |
| BR41 | During an active opname at GP, each acceptance that raises a reservation is refused. No reservation moves from one request to another. Every other action of this file passes, but no production can start (P3 BR38). BR30, BR34, and BR54 hold again after the opname | item-stock BR8 | service | planned |
| BR42 | An opname can lower the stock at GP below its reservations. The requests then keep theirs first. When the stock does not cover them, the last request in the Urutan stok loses first. The reservation of a transfer stays, and the transfer is held until its maker lowers it (item-stock BR61). For a daily-return item, see BR55 | user 2026-12-28 (Q20); item-stock BR61 (For `ARC`) | service | planned |
| BR43 | No other document can take the stock that a request has reserved. There are two exceptions. One is the return of a daily-return item (P2 BR27). The other is a production that uses more than it reserved (P3 BR22). A request never takes the reservation of a transfer or a BA | item-stock BR53; user 2026-12-23 (Q17) and 2026-12-24 (Q19) | service | planned |
| BR44 | The tab "Semua" is paged with 25 requests per page. It has a search on number and FG, and filters for status, Jenis, date, GP, and "Bahan kurang" | user 2026-12-23 (Q10); filters derived | service, page | planned |
| BR45 | The first tab "Perlu Tindakan Saya" holds each request or new quantity that the user may accept now. It also holds each returned request, returned new quantity, and request "Lewat jadwal" that the user created. P3 BR43 adds the rows of the production, and Rework BR31 the rows of the QC tester. The menu item shows its count as a badge. Count 0 shows no badge | user 2026-12-23 (Q10); ux-flow BR16, BR17; user 2026-12-23 (A8); ASSUMPTION A17 | service, page | planned |
| BR46 | The tab "Jadwal" shows the requests of one week, Monday to Sunday, grouped by production date. It opens each past and each later week. It leaves out cancelled requests | user 2026-12-23 (Q10); `JADWAL PRODUKSI` | service, page | planned |
| BR47 | The planned minutes of a request of the Jenis Produksi biasa are quantity × seconds per piece of its FG size ÷ 60. The page rounds them half-up to whole minutes. A Sisa racik and a Rework have no planned minutes and show "–" | user 2026-12-23 (Q11, Q16); `DAY` tabs | service, page | planned |
| BR48 | An FG size has an optional time: the seconds that the team needs to make one piece. It is above 0, with at most 2 decimals. The first values are 2 ml 3.52, 10 ml 6.34, 15 ml 5.87, and 100, 110, and 120 ml 15.84 | user 2026-12-23 (Q11); `DB` tab; ASSUMPTION A11 | DB constraint, migration | planned |
| BR49 | "Jadwal" shows the total minutes of each day: the sum of the exact minutes, then rounded half-up. A shown total above the capacity of the day has the mark "Lewat {capacity} menit", for example "Lewat 800 menit". On a day with a Sisa racik or a Rework, the total says that it counts Produksi biasa only. No mark of a day refuses anything | user 2026-12-23 (Q11, Q16) and 2026-12-30 (Q23) | service, page | planned |
| BR50 | A request of Produksi biasa whose size has no time shows "–". The day total leaves it out and says how many of these requests have no time | derived from BR48 | page | planned |
| BR51 | A request shows its history: each save, acceptance, return, change, and cancel, with the user, the time, the old and new values, and the reason. A loss of stock is a line too, with the item, the quantity, and the cause: the number of the other request (also after P3 BR22), the return, or the opname, or the new date of the request itself | S02, S14; derived from Q13 | service, page | planned |
| BR52 | For an FG component, the Warehouse with the mark "Gudang Utama FG" takes the place of GM in BR14, BR15, BR18, BR20, BR22, and BR24. The status shows the name of that Warehouse. The source pieces of a Rework come from it too, with RETURN of their origin in place of GOOD (Rework BR6) | supply BR9; user 2026-12-23 (A14); user 2026-12-24 (Rework Q1) | service, page | planned |
| BR53 | Before a user confirms an acceptance, a new date, or the acceptance of a new quantity, the page names each accepted request that would lose stock, with its date, the item, and the quantity. For a new date, it also names the stock that the request itself loses | derived from Q13, Q17 | service, page | planned |
| BR54 | The stock of a daily-return item at GP counts only for requests of the production date for which it was asked (P2 BR25). The Urutan stok, the Jatah GP, and the reservation of such an item hold inside that date. This includes a request "Lewat jadwal", until its oil goes back or it gets a new date | user 2026-12-23 (Q17) | service | planned |
| BR55 | A stock change at GP can name no production date, for example an opname. For a daily-return item, a decrease takes the free stock first and then the reservations, each from the last date in the Urutan stok. An increase counts for the day of its posting | derived from BR42, BR54; ASSUMPTION A19 | service | planned |
| BR56 | Each weekday has a capacity for the whole production: a whole number of minutes, 0 or more. The first values are 800 for Monday to Friday, 300 for Saturday, and 0 for Sunday. A new number counts for each date of that weekday without a Kapasitas khusus, also for a past one | user 2026-12-30 (Q22, Q24, Q26, A20, A21, A24) | DB constraint, migration | planned |
| BR57 | A date can have a Kapasitas khusus, which takes the place of the number of its weekday. It has an optional note, and "Jadwal" shows both. After its removal, the number of the weekday counts again | user 2026-12-30 (Q24) | service, page | planned |
| BR58 | A day with the capacity 0 shows "Libur". A request for such a day is still saved. The day then has the mark "Ada permintaan di hari libur" in place of the mark of BR49, also when no request has minutes | derived from Q23, Q24; user 2026-12-30 | service, page | planned |
| BR59 | A day shows the mark "{n} permintaan bahan kurang". It counts the requests of the day with the mark "Bahan kurang" (BR20), also the waiting ones | user 2026-12-30 (Q25) | service, page | planned |

### States

| From | Action | To | Who |
|---|---|---|---|
| – | Save | Menunggu Diterima | maker |
| Menunggu Diterima | Accept | Diterima | acceptor (BR26) |
| Menunggu Diterima | Return | Dikembalikan | acceptor (BR26) |
| Menunggu Diterima, Dikembalikan | Change and save | Menunggu Diterima | maker |
| Diterima | New date | Diterima | maker |
| Diterima | New quantity, then accept, return, or withdraw | Diterima | maker; acceptor for accept and return (BR36) |
| Menunggu Diterima, Dikembalikan, Diterima | Cancel | Dibatalkan (final) | maker |

P3 adds the states after "Diterima": "Sedang Diproduksi", "Menunggu Gudang FG", "Hitungan Beda", and "Selesai". P4 can add more.

## Acceptance criteria

Fixture: the server date is Tuesday, 22 December 2026 (WIB). GM has the mark "Gudang Utama RM". S1 and S2 hold read and write. A1 holds read, write, and accept. A2 holds read and accept.
All four can read the stock of GP and GM. The overfill is 2 ml for size 120, 0.5 ml for size 10, and 0 for 110 and 2. `FO-ALK` has "Tidak dilacak stok". The category of `FO-GOR` has the mark "Kembali setiap hari".
The 14,100 `FO-GOR` at GP were asked for 22 December. GP has no oil for another day. A request without a date in its AC is for 22 December.

| Item | Tersedia GP | Tersedia GM |
|---|---|---|
| `FO-GOR` | 14,100 | 20,000 |
| `DP-GGMFK` | 191 | 0 |
| `SPRY-GMFK` | 350 | 0 |
| `TS110E-GOR` | 600 | 0 |
| `GB-2GOREXT` | 5 | 0 |
| `GB-2L` | 277 | 6,000 |
| `TS2E-GOR` | 1,868 | 0 |
| `PB2E-GOR` | 138 | 5,000 |

The GP numbers of `FO-GOR`, `DP-GGMFK`, `GB-2GOREXT`, `GB-2L`, `TS2E-GOR`, and `PB2E-GOR` come from the workbook. The others are test numbers. Each AC starts from this table unless it says otherwise.

Recipes per piece ("size" means that "Hitung per ukuran" is on):
- `DW110E-GOR-T` (110 ml): `FO-GOR` 0.35 size, `FO-ALK` 0.65 size, `SPRY-GMFK` 1, `DP-GGMFK` 1, `TS110E-GOR` 1.
- `V2E-GOR` (2 ml): `FO-GOR` 0.35 size, `FO-ALK` 0.65 size, `PB2E-GOR` 1, and one set. Main option: `GB-2GOREXT` 1. Alternate: `GB-2L` 1 and `TS2E-GOR` 1.
- `PP120E-ONL-D` (120 ml): `FO-ONL` 0.3 size, `FO-ALK` 0.7 size, `MBC-120BL-D` 1, `SHR-HB` 1, `SPRY-G120` 1, `MB120V1-BL-D` 1, `PHB120E-ONL` 1, `SP120E-ONL` 1.
- `DP120E-ONL-T-D` (120 ml): `FO-ONL` 0.3 size, `FO-ALK` 0.7 size, `SPRY-G120` 1, `DP-MB120V1-BL-D` 1.

"R1" is an accepted request of `DW110E-GOR-T` 300 for 22 December (AC26), created by S1. "R2" is an accepted request of `DW110E-GOR-T` 100 for 23 December. It needs 3,850 `FO-GOR`, 100 `SPRY-GMFK`, and 100 `DP-GGMFK`. In AC59, R2 was accepted before R1.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR25 | Given S1 enters `DW110E-GOR-T`, 300, 22 December, Produksi biasa, and GP, when S1 saves, then the request has "Menunggu Diterima", and Dipesan of `FO-GOR` stays 0 | request form | service test + QA black box |
| AC2 | BR1 | Given S1 leaves out the FG, the quantity, the date, the Jenis, or GP, when S1 saves, then it is refused at that field | request form | contract test |
| AC3 | BR2 | Given a request of `V2E-GOR` 1,000 on 22 December, when S1 saves a second one of `V2E-GOR` 2 on that day, then both exist | request form | service test + QA black box |
| AC4 | BR3 | Given the quantity 0, −1, or 1.5, when S1 saves, then it is refused at the quantity. 1 is accepted | request form | contract test |
| AC5 | BR4 | Given the date 21 December, when S1 saves, then it is refused at the date. 22 December is accepted | request form | service test |
| AC6 | BR5 | Given an FG in Trash, with Others on, without a recipe, or with a recipe line "tidak valid". When S1 saves a request for it, then it is refused with the reason. For the line, the message names the item. An FG with the status Discontinue is saved, and the form shows "Discontinue". An FG with the status New Launching and a recipe from its Projection is saved too, and the form shows "New Launching" | request form | service test + QA black box |
| AC7 | BR6 | Given S1 opens the choice of GP, then Gudang QC, "Dalam Perjalanan", and outlets are not in it. A direct request with Gudang QC is refused | request form | route test |
| AC8 | BR7, BR10 | Given `PP120E-ONL-D` 1,000 as Produksi biasa, then the need is `FO-ONL` 36,600 ml, `FO-ALK` 85,400 ml, and 1,000 of each other item | request form | service test + QA black box |
| AC9 | BR7 | Given `DP120E-ONL-T-D` 81 as Sisa racik, then the need is `SPRY-G120` 81 and `DP-MB120V1-BL-D` 81. `FO-ONL` (2,964.6 ml) and `FO-ALK` (6,917.4 ml) are not counted | request form | service test + QA black box |
| AC10 | BR7 | Given `PP120E-ONL-D` 1,897 as Rework with `MBC-120BL-D`, `SPRY-G120`, `MB120V1-BL-D`, and `SP120E-ONL` ticked, then each of the four needs 1,897, and `FO-ONL` and `PHB120E-ONL` are not counted | request form | service test + QA black box |
| AC11 | BR7 | Given a Rework without a ticked line, when S1 saves, then it is refused | request form | contract test |
| AC12 | BR8 | Given the note "PARFUM KARYAWAN", when A2 opens the list and the request, then both show it. A request without a note is saved | request list | UI test + QA black box |
| AC13 | BR9 | Given no request in December, when S1 saves two, then their numbers are `PP-202612-00001` and `PP-202612-00002`. When the second is cancelled, the next one is `PP-202612-00003`. The first one of January is `PP-202701-00001` | request | service test |
| AC14 | BR10 | Given a direct request that sends a material quantity, then it is refused | – | route test |
| AC15 | BR11 | Given a 10 ml FG with 0.35 oil "size", when the quantity is 3, then the need is 11.025 ml and shows 11.03. Given an FG component with 0.5 per piece and the quantity 3, then the need is 2 | request form | service test |
| AC16 | BR12 | Given a recipe with `SPRY-GMFK` 1 as an ordinary line and 1 in the used option, when the quantity is 300, then the need of `SPRY-GMFK` is 600 on one line | request form | service test |
| AC17 | BR13, BR14, BR16 | Given `V2E-GOR` 1,000, then the system proposes the alternate, because `GB-2GOREXT` has 5 and the alternate is covered. The need is `GB-2L` 1,000, `TS2E-GOR` 1,000, and `GB-2GOREXT` 0. The request shows "Pengganti, usulan sistem" and the reason "Opsi utama kurang: GB-2GOREXT 5 dari 1.000" | request form | service test + QA black box |
| AC18 | BR14 | Given `GB-2GOREXT` has 1,000 at GM, when S1 enters `V2E-GOR` 1,000, then the system proposes the main option (5 + 1,000) | request form | service test |
| AC19 | BR15 | Given `V2E-GOR` 2,000, when no option is covered (`GB-2GOREXT` 5, `TS2E-GOR` 1,868), then the system proposes the alternate, because it makes 1,868 pieces and the main option makes 5. `TS2E-GOR` is "Kurang". With 0 `PB2E-GOR` at GP and GM, the proposal is the same | request form | service test |
| AC20 | BR16 | Given AC19, when S1 chooses the main option and saves, then no BA is asked, and the request shows "Opsi utama, dipilih" with the name of S1. When S1 then changes the quantity to 1,000, the main option stays. After the acceptance the option is read-only. Only the BA of P3 changes it | request form | service test + QA black box |
| AC21 | BR17 | Given `DW110E-GOR-T` 300, then `FO-ALK` shows 21,450 ml and no status, and the acceptance reserves none of it | request | service test + QA black box |
| AC22 | BR18, BR20 | Given `DW110E-GOR-T` 300, then `FO-GOR` (11,550) is "Cukup", `DP-GGMFK` is "Kurang", and the request has "Bahan kurang". Given `V2E-GOR` 1,000 with the alternate, then `GB-2L` and `PB2E-GOR` are "Perlu dari GM", and the request has no mark | request | service test + QA black box |
| AC23 | BR21 | Given `DW110E-GOR-T` 300, then "Bisa dibuat sekarang" is 191. Given `V2E-GOR` 1,000 with the alternate, it is 138 (`PB2E-GOR`). Given `DW110E-GOR-T` 100, it is 100 | request | service test + QA black box |
| AC24 | BR22 | Given no Warehouse has the mark "Gudang Utama RM", when S1 enters `V2E-GOR` 1,000 with the alternate, then `GB-2L` is "Kurang", and the page says that GM is not set. When an administrator then sets the mark on a Warehouse with 1,000 `GB-2L`, the next check shows "Perlu dari" with the name of that Warehouse | request form | service test |
| AC25 | BR24 | Given V1 may read requests and the stock of GP but not of GM, when V1 opens a request, then GM shows the status without a quantity, and the answer of the API has no GM quantity, also not in the reason of an option. V1 still sees "Bisa dibuat sekarang" and the Kekurangan at GP | request | route test |
| AC26 | BR23, BR29 | Given the request of AC1, when A2 accepts it, then it has "Diterima". Dipesan at GP rises by `FO-GOR` 11,550, `DP-GGMFK` 191, `SPRY-GMFK` 300, and `TS110E-GOR` 300. The Kekurangan of `DP-GGMFK` is 109 | request | service test + QA black box |
| AC27 | BR29 | Given an acceptance with five items, when the reservation of one fails, then none is reserved, and the request still waits | – | service test |
| AC28 | BR18, BR19 | Given R1, when another flow raises Tersedia of `DP-GGMFK` at GM to 109, then `DP-GGMFK` of R1 changes from "Kurang" to "Perlu dari GM" | request | service test |
| AC29 | BR26 | Given A1 created a request, when A1 opens it, then there is no "Terima" and no "Kembalikan", and a direct request for each is refused. A2 can accept it | request | route test + QA black box |
| AC30 | BR26 | Given S1 created a request and A1 changed its quantity before the acceptance, when A1 accepts it, then it is refused | – | route test |
| AC31 | BR27 | Given R1, when a recipe editor changes `DP-GGMFK` to 2 per piece, then R1 still needs 300. A new request of 300 needs 600 | request | service test |
| AC32 | BR28 | Given A2 has a waiting request open, when the recipe changes and A2 accepts, then it is refused with 409, nothing is reserved, and the page shows the new lines | request | service test |
| AC33 | BR29, BR30 | Given R1 and two accepted requests for 22 December that reserve 700 and 1,000 `FO-GOR`, then Tersedia is 850. When A2 accepts `V2E-GOR` 2,000 for 22 December (1,400 `FO-GOR`), then it reserves 850 and lacks 550 | request | service test + QA black box |
| AC34 | BR30, BR39 | Given AC33, when S1 cancels R1, then the request of `V2E-GOR` 2,000 has its full 1,400 `FO-GOR` without any other action | request | service test |
| AC35 | BR31 | Given a waiting request, when A2 returns it without a reason, then it is refused. With a reason it shows "Dikembalikan" and the reason | request | service test + QA black box |
| AC36 | BR32 | Given a returned request of 300, when S1 changes it to 191 and saves, then it has "Menunggu Diterima" and the same number | request form | service test + QA black box |
| AC37 | BR33 | Given R1, when S1 opens it, then only the date and the quantity can change. A direct request that changes the FG, the Jenis, the option, GP, or a ticked line is refused. An option changes only with the BA of P3. A change without a reason is refused | request | route test |
| AC38 | BR34, BR30 | Given AC59, when S1 moves R1 to 28 December with a reason, then the date changes at once. R2 has 100 `SPRY-GMFK` and 100 `DP-GGMFK` again. R1 has 250 and 91, and 0 `FO-GOR` | request | service test + QA black box |
| AC39 | BR35 | Given R1, when S1 asks for 191, then R1 still shows 300 and 11,550 reserved, with "Perubahan jumlah menunggu: 191". A second new quantity is refused | request | service test + QA black box |
| AC40 | BR37, BR30 | Given AC59, when S1 asks for 191 for R1 and A2 accepts it, then R1 has 191 with 7,353.5 `FO-GOR`, 191 `SPRY-GMFK`, and 191 `DP-GGMFK`, and its Kekurangan is 0. R2 has 100 `SPRY-GMFK` again and still 0 `DP-GGMFK`. R2 gets none of the 4,196.5 `FO-GOR` that R1 releases | request | service test + QA black box |
| AC41 | BR35, BR37, BR53 | Given an accepted request of `DW110E-GOR-T` 100 for 22 December and then R2, which has 91 `DP-GGMFK`, when S1 asks for 150 for the first one and A2 opens the confirmation, then it names R2 with 50 `DP-GGMFK`. When A2 confirms, `FO-GOR` of the first one rises from 3,850 to 5,775, and R2 has 41 `DP-GGMFK` | request | service test |
| AC42 | BR36 | Given R1 was created by S1, when A1 asks for 191 and accepts it, then it is refused. When S1 has the accept key and accepts it, then it is refused too. A2 can accept it | – | route test |
| AC43 | BR38, BR45 | Given AC39, when A2 returns it with a reason, then R1 has 300 and 11,550 reserved, shows "Perubahan jumlah dikembalikan", and is in "Perlu Tindakan Saya" of S1. When S1 asks for 200, it waits again. When S1 withdraws it, waiting or returned, the mark is gone, and R1 keeps 300 | request | service test |
| AC44 | BR39 | Given R1 with a waiting quantity, when S1 cancels it with a reason, then its status is "Dibatalkan", its reservations are 0, and the waiting quantity is closed. Without a reason it is refused. A cancelled request has no action | request | service test + QA black box |
| AC45 | BR40, BR45 | Given AC59, when the date is 23 December and R1 has no start of production, then R1 shows "Lewat jadwal" and is in "Perlu Tindakan Saya" of S1. R2 has 100 `SPRY-GMFK` and 100 `DP-GGMFK`, and R1 has 250 and 91. R1 keeps its 11,550 `FO-GOR`. When S1 moves R1 to 23 December, the mark is gone, and R1 has 0 `FO-GOR`. No packaging moves, because R2 has the same date and the earlier first acceptance | request list | service test |
| AC46 | BR41 | Given AC59 and a counting opname at GP, when A2 accepts a request or a higher quantity, then it is refused, and the message names the opname. S1 can save a new request and cancel. A2 can accept a lower quantity. When S1 moves R1 to 28 December, the date changes, and both reservations stay until the opname ends | request | service test |
| AC47 | BR42, BR51 | Given AC59, when an opname posts 180 `DP-GGMFK` and 320 `SPRY-GMFK` at GP, then R1 has 180 and 300, and R2 has 0 and 20. Both histories name the opname. "Bisa dibuat sekarang" of R1 is 180 | request | service test |
| AC48 | BR43 | Given R1, when a transfer takes 1 `DP-GGMFK` out of GP, then it is refused with Tersedia 0. Given a transfer that reserves 50 of the 191 first, when A2 accepts the request of AC1, then it reserves 141 | transfer form | service test |
| AC49 | BR44 | Given 26 requests, when a reader opens "Semua", then page 1 has 25 and page 2 has 1. A search for "V2E-GOR" and the filter "Bahan kurang" each show only the matching requests | request list | route test + QA black box |
| AC50 | BR45 | Given one waiting request of S1 and one of A1, when A1 opens the list, then "Perlu Tindakan Saya" has the one of S1 only, and the badge is 1. For A2 it is 2. When A2 returns the one of S1, it moves to the tab of S1 | request list | service test + QA black box |
| AC51 | BR46 | Given requests on 21, 22, and 28 December and a cancelled one on 22 December, when a reader opens "Jadwal" in the week of 21 December, then 21 and 22 December show their requests without the cancelled one. 28 December is in the next week. On 1 March 2027 the reader can still open this week | Jadwal | service test + QA black box |
| AC52 | BR47, BR48 | Given `V2E-HOL` 1,600 (2 ml) as Produksi biasa, then the planned minutes are 94. For `DW110E-GOR-T` 300 they are 79. As Sisa racik or Rework, each shows "–" | Jadwal | service test |
| AC53 | BR48 | Given a recipe editor, when the time of a size is saved as 0, −1, or 3.521, then it is refused. 3.52 is saved. A user without `production:recipe:write` gets 403 | FG size settings | route test |
| AC54 | BR49, BR56 | Given Wednesday, 23 December, with the capacity 800 and an exact total of 799.6 or 800.4 minutes, then it shows 800 and no mark. With 810.3 it shows 810 and has "Lewat 800 menit", and a new request on that day is still saved | Jadwal | service test + QA black box |
| AC55 | BR49, BR50 | Given a day with `V2E-HOL` 1,600 and a Produksi biasa of a size without a time, then that request shows "–", and the total is 94 with "1 permintaan tanpa waktu". Given a day with `V2E-HOL` 1,600 and a Rework of 1,897, then the total is 94 with "hanya Produksi biasa", and no request counts as "tanpa waktu" | Jadwal | UI test |
| AC56 | BR51 | Given AC40, when a reader opens the history of R1, then it shows the change from 300 to 191, the reason, S1 with a time, and A2 with a time | request | service test + QA black box |
| AC57 | BR13, BR14 | Given `V2E-GOR` 10 as Rework with only `PB2E-GOR` ticked, then the need is `PB2E-GOR` 10, and no bottle is counted or proposed. With `GB-2GOREXT` and `GB-2L` ticked together it is refused. With `GB-2L` and `TS2E-GOR` ticked it is saved | request form | service test |
| AC58 | BR52 | Given a recipe with the FG component `KEM-GIF` 1, 0 at GP, 0 at GM, and 100 at the Warehouse with the mark "Gudang Utama FG", when the quantity is 50, then `KEM-GIF` shows "Perlu dari" with the name of that Warehouse. For 150 it is "Kurang" | request form | service test |
| AC59 | BR30, BR53, BR51 | Given only R2 is accepted, with 100 `SPRY-GMFK`, 100 `DP-GGMFK`, and 0 `FO-GOR`, when A2 opens the confirmation for the request of AC1 (300 for 22 December), then it names R2 with 50 `SPRY-GMFK` and 100 `DP-GGMFK`. When A2 confirms, that request has 300 and 191, and R2 has 50 and 0. The history of R2 names both losses and the other request | request | service test + QA black box |
| AC60 | BR30 | Given R1, when A2 accepts `DW110E-GOR-T` 100 for 22 December, then it reserves 2,550 `FO-GOR` and 0 `DP-GGMFK`, and R1 keeps 11,550 and 191 | request | service test |
| AC61 | BR30 | Given AC59, when 200 `DP-GGMFK` arrive at GP, then R1 has 300 and R2 has 91 | request | service test |
| AC62 | BR19, BR21 | Given only R2 is accepted, when S1 enters `DW110E-GOR-T` 300 for 22 December, then the Jatah GP of `DP-GGMFK` is 191, and "Bisa dibuat sekarang" is 191. For 28 December, the Jatah GP of `DP-GGMFK` is 91. "Bisa dibuat sekarang" is 0, because GP has no oil for that day | request form | service test |
| AC63 | BR34, BR53 | Given R2 for 23 December and R1 moved to 28 December, when S1 opens a new date for R1 and enters 22 December, then the page names R2 with 50 `SPRY-GMFK` and 100 `DP-GGMFK` before S1 saves. For 29 December it names no request | request | service test + QA black box |
| AC64 | BR54, BR18 | Given only R2 is accepted, when a reader opens R2, then it has 0 `FO-GOR` and "Perlu dari GM", although 14,100 are free at GP. When GP receives 5,000 `FO-GOR` for 23 December, then R2 has 3,850 | request | service test + QA black box |
| AC65 | BR54, BR30 | Given R1 and R2, with 5,000 `FO-GOR` at GP for 23 December, when A2 accepts `DW110E-GOR-T` 100 for 22 December, then it has 2,550 `FO-GOR` and lacks 1,300. R2 keeps 3,850, and 1,150 for 23 December stay free | request | service test |
| AC66 | BR34, BR53, BR54, BR51 | Given R1, when S1 opens a new date for R1 and enters 28 December, then the page says that R1 loses 11,550 `FO-GOR`. After the save, R1 has 0 `FO-GOR` and keeps 191 `DP-GGMFK`. Its history names the oil and the new date. Given 12,000 `FO-GOR` at GP for 28 December, R1 gets 11,550 of them | request | service test + QA black box |
| AC67 | BR43, BR51 | Given R1, when GP returns 4,000 `FO-GOR` of 22 December to GM (P2 BR27), then R1 has 10,100, because only 2,550 were free. The history of R1 names 1,450 `FO-GOR` and the return | request | service test + QA black box |
| AC68 | BR55 | Given R1 and R2, with 5,000 `FO-GOR` at GP for 23 December, then GP has 19,100, and 2,550 and 1,150 are free. When an opname posts 14,000 on 22 December, then R1 keeps 11,550, R2 has 2,450, and no oil is free. When it posts 19,600 instead, both requests keep their oil, and the 500 more count for 22 December | request | service test |
| AC69 | BR42 | Given AC59 with 400 `SPRY-GMFK` at GP, and a transfer out of GP that has reserved 50 of them. When an opname posts 360, then R1 keeps 300 and R2 keeps 50. The transfer keeps 50 and is held with Kurang 40. When its maker lowers it to 10, it can go on. When the opname posts 320 instead, then R1 has 300 and R2 has 20, and the transfer is held with Kurang 50 | – | service test |
| AC70 | BR30, BR53 | Given GP has 100 `PHB120E-SIG`, and an accepted Rework of 51 `PP120E-SIG` for 23 December has reserved 51 of them. When A2 accepts a Produksi biasa of 100 `PP120E-SIG` for the same date, then the confirmation names the Rework with 51 `PHB120E-SIG`. After it, the Produksi biasa has 100, and the Rework has 0. When the Produksi biasa is for 24 December instead, then the Rework keeps 51, and the Produksi biasa has 49 | request | service test + QA black box |
| AC71 | BR56, BR49 | Given the first values and `PP120E-ONL-D` 1,200 for Saturday, 26 December, then the day shows 317 minutes and "Lewat 300 menit". Given the same request for Monday, 28 December, then that day has no mark | Jadwal | service test + QA black box |
| AC72 | BR57 | Given AC71, when S1 gives 26 December the Kapasitas khusus 480 with the note "Lembur", then the mark is gone. The day shows "Kapasitas khusus 480 menit: Lembur". Saturday, 2 January, still has 300. When S1 removes the number, 26 December has "Lewat 300 menit" again | Jadwal | service test + QA black box |
| AC73 | BR58, BR57, BR49 | Given the week of 28 December without a request, then each day shows "Tidak ada permintaan", and Sunday, 3 January, shows "Libur". When S1 gives Friday, 1 January, the number 0 with the note "Tahun Baru", then it shows "Libur: Tahun Baru". When S1 then saves a Rework of 51 pieces for 1 January, the save passes, and the day has "Ada permintaan di hari libur". When S1 also saves `DW110E-GOR-T` 300 as Produksi biasa, the day shows 79 minutes and the same mark, not "Lewat 0 menit" | Jadwal | service test + QA black box |
| AC74 | BR56, BR57 | Given −1, 480.5, or no number for a weekday or a date, when S1 saves, then it is refused at that field. 0 is saved. A2 has no button for the capacity, and a direct request of A2 gets 403 | Jadwal | route test |
| AC75 | BR56 | Given 760 minutes on Wednesday, 23 December, when S1 changes Wednesday from 800 to 750, then 23 December has "Lewat 750 menit". Wednesday, 16 December, also has 750. A Wednesday with a Kapasitas khusus keeps its number | Jadwal | service test |
| AC76 | BR59, BR20 | Given R1 and the request `V2E-GOR` 1,000 of AC22 on 22 December, then the day shows "1 permintaan bahan kurang". The second one is only "Perlu dari GM". When R1 is in "Menunggu Gudang FG" (P3), then the mark is gone, and "Bahan" of R1 shows "–". R1 shows no Kekurangan and no "Bisa dibuat sekarang", and the filter "Bahan kurang" does not find it | Jadwal, request list | service test + QA black box |
| AC77 | BR59, BR19 | Given two waiting requests of `DW110E-GOR-T` 100 for 22 December, then `DP-GGMFK` is "Cukup" in both. The day has no mark, although 200 are needed and 191 are there. When A2 accepts the first, then the second has "Bahan kurang", and the day shows "1 permintaan bahan kurang" | Jadwal | service test |

QA scope: report needed: black box AC1–AC77, white box BR1–BR59.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Forged server fields | The body sends a number, a status, a reserved quantity, or an acceptor | Refused; the server sets them | S10, BR9, BR10 | route test | planned |
| AB2 | Double submit | One save, acceptance, or quantity change is sent twice, or in parallel | One effect; the replay gives the first result | S11 | route test | planned |
| AB3 | Race for the last stock | Two acceptances with different dates need the same stock at the same time | The sum of the reservations is at most the stock at GP. The nearer date has the stock, whichever acceptance is saved first | BR29, BR30, D14 | service test | planned |
| AB4 | Other Warehouse | A user without the scope of GP opens, changes, or accepts a request by its id | 404; the request is not in a list, not in "Jadwal", and not in a count | S05 | route test | planned |
| AB5 | Acceptance with act-as | The maker works as an account with the accept key and accepts the own request | 403 `ACT_AS_BLOCKED` | BR26, S14 | route test | planned |
| AB6 | Change during the acceptance | S1 changes the request while A2 has the old version open and accepts | 409 `STALE_VERSION`; nothing is reserved | D12 | service test | planned |
| AB7 | Cancel and acceptance together | S1 cancels and A2 accepts at the same time | One of them wins. A cancelled request never holds a reservation | BR39, D12 | service test | planned |
| AB8 | Foreign lines | The body names an option or a ticked line of another recipe | Refused | BR7, BR16 | route test | planned |
| AB9 | Stock leak | A user without stock access to GM reads the API answer to learn its quantity | The answer has the status only | BR24 | route test | planned |
| AB10 | Two new quantities | Two makers ask for a new quantity of one request in parallel | One is saved; the other is refused | BR35, D13 | service test | planned |
| AB11 | Pull stock with a date | A maker moves a request to today only to take the stock of another request | The move needs a reason. Both histories show it with the user, the time, and the quantity | BR34, BR51, BR53 | service test | planned |
| AB12 | Two changes of the capacity | Two makers have the same side panel open and save different numbers | The first is saved; the second gets 409 `STALE_VERSION` | BR56, BR57, D12 | service test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact; workbook 2026-12-22; user Q3 |
| C2 | Actors, permissions, scope | Clear | user Q1; access-scope. The key names are for `ARC` |
| C3 | Scope and non-goals | Clear | user Q3, Q5, Q6; "Where each part of the sheet goes" |
| C4 | Rules and examples | Clear | BR1–BR59, AC1–AC77 |
| C5 | Data, lifecycle, delete strategy | Clear | BR27, BR39: a request is never deleted, only cancelled. A Kapasitas khusus can be removed (BR57) |
| C6 | States and transitions | Clear | States; BR28 for a recipe change before the acceptance |
| C7 | UX flow and list mode | Clear | user Q10 (paged, 25 per page, with "Jadwal"). The screens stand in [ui.md](ui.md) |
| C8 | Edge, failure, and abuse cases | Clear | BR40–BR42, BR55, BR58, AB1–AB12 |
| C9 | Integrations and background work | Clear | No Google Sheets link and no file. `ARC` decides how BR30 holds |
| C10 | Non-functional, privacy, compliance | Clear | 2 to 13 requests per day. S02 activity log on each write. No personal data |
| C11 | Impact on modules and the contract | Clear | Problem and impact; For `ARC` |
| C12 | Terminology | Clear | Terms. `docs/product-context.md` needs an update before the code (For `ARC`) |
| C13 | Completion signal | Clear | AC1–AC77; the rehearsal |

## Clarifications

### Session 2026-12-22

Settled in P0b and used here: the merged recipe list, one option per piece and per request, the overfill per size, and `FO-ALK` without a stock record (user).

### Session 2026-12-23

- Q1: Who accepts a request at GP? → A: another person than the maker (user) → BR26, BR36
- Q2: What happens when GP and GM do not have enough? → A: the request is still accepted and produced. The team looks for a replacement (user) → BR20, BR21, BR23. ERP stock never goes below zero, so without a replacement or new stock the output stops at 191 in the example
- Q3: Can rework stay in the spreadsheet at go-live? → A: no. The module replaces the spreadsheet, and two places mean double work (user) → Go-live rule
- Q4: What can change after the acceptance? → A: the date and the quantity (user) → BR33
- Q5: Which replacement needs a BA? → A: only an item outside the recipe. A recipe option needs none, but the request shows it (user) → BR16. The BA is designed with P3
- Q6: Which types are in P1? → A: all three. For Rework, Admin Produksi ticks the materials, and the system calculates the quantity (user) → BR7. The go-live package is P1 to P4 plus the rework part of P12
- Q7: Which change needs a new acceptance? → A: each change of the quantity, up or down. A new date takes effect at once (user) → BR34, BR35
- Q8: When and how much does ERP reserve? → A: at the acceptance, as much as is available at GP. The request that is accepted first gets the stock first (user) → BR29. Q13 replaces the order
- Q9: Who chooses the recipe option? → A: the system proposes and shows its reason, and Admin Produksi can change it before the acceptance (user) → BR14, BR16. Q12 changes the proposal when no option is covered
- Q10: How is the list shown? → A: paged, 25 per page, with the tabs "Perlu Tindakan Saya", "Semua", and "Jadwal" (user) → BR44–BR46
- Q11: Are planned minutes needed in P1? → A: yes, per request and per day, with a mark above 480 and without a limit (user) → BR47–BR50
- Q12: Which option does the system propose when none is covered? → A: the one that makes the most pieces (user, at the Ready stop) → BR15
- Q13: Which request gets the stock at GP first? → A: the one with the nearest production date. A request for Wednesday that is accepted first by mistake must not break Tuesday. The user leaves the details to the recommendation of `SA` → BR30, BR34, BR40, BR42, BR53
- Q14: Is the mark of GM fixed? → A: no, it must be configurable, for example when a Warehouse moves (user). ERP can do this today (supply BR10) → BR22
- Q15: Is the `DAY` tab printed? → A: not as far as the user knows. The team keeps a PDF or a screenshot, because the tabs have almost no log. The user asked for the opinion of `SA` → ASSUMPTION A16
- Q16: Does the time per piece hold for rework and leftover mix? → A: not for now, because they are no routine (user) → BR47, BR49. The user confirmed it for a rework on 2026-12-25 (Rework Q16)
- Q17: Does the leftover oil of a day stay at GP for the next day? → A: no, it goes back to GM each day, as today (user, P2 Q2). The user approved the change of this file for it → BR34, BR43, BR54, BR55. The order of Q13 holds for each other item

### Session 2026-12-24 (decisions of P3)

- Q18: Can a part of the pieces use another option of the recipe after the acceptance? → A: yes, with a BA that another person approves (user, P3 Q13) → BR13, BR16, BR27, BR33. This changes A10. The choice before the acceptance still needs no BA (Q5)
- Q19: Can a request lose its stock after the start of production? → A: not to an acceptance, a new date, or a new quantity of another request. Only a production that uses more than it reserved can take it, after the free stock (user, P3 Q14 and Q18) → BR30, BR34, BR43

### Session 2026-12-28 (decisions of the opname of Gudang Return)

- Q20: An opname at GP finds less than is reserved. Who keeps the stock first, a production request or a transfer? → A: the production request (user, Opname Return Q9) → BR42. This turns A18 around
- Q21: The materials at GP do not cover a new production and a rework of the same date. Who gets them first? → A: the new production (user, Opname Return Q10) → BR30. A Sisa racik counts like a new production here. Otherwise the order of three requests of one date could contradict itself (`SA`)

### Session 2026-12-30 (P5, the capacity of a day)

- Q22: Does the capacity hold for the whole production, or per line? → A: one number for all (user) → BR56
- Q23: What happens above the capacity? → A: a mark only (user) → BR49
- Q24: How do Saturday, overtime, and a holiday count? → A: one number per weekday, and a date can have its own (user) → BR56, BR57
- Q25: What else does the week view need? → A: a mark on a day whose materials are short. The user left out the remaining minutes (user) → BR59
- Q26: Which numbers are the first? → A: 800, and 300 for Saturday, after the user saw the real output (user) → BR56. This replaces the 480 of Q11
- Q27: Does the capacity come after the go-live? → A: no, it is part of P1 (user) → Scope

### Session 2026-12-30 (P7, a product before its launch)

- Q28: Can production start before a product is released? → A: yes. Its recipe comes from its Projection in Prodev (user) → BR5

Confirmed by the user on 2026-12-23 (they were assumptions before the Ready stop):
- A1: the maker chooses GP in the request, because no mark for a production Warehouse exists. The form fills it in when the user has one Warehouse only.
- A4: a production date is never in the past. A leftover request that is added after the mixing gets the date of that day.
- A5: oil and alcohol are the RM items of the category "Fragrance Oil". The RM export of 2026-12-22 has 28 of them, `FO-ALK` included.
- A6: a Rework always uses at least one material. The user confirmed it again on 2026-12-24, also for sealed returns (Rework Q9).
- A7: the cancel of an accepted request needs a reason, but no acceptance by GP.
- A8: there is no bell notification. The tab "Perlu Tindakan Saya" and its badge tell the acceptor and the maker.
- A9: an FG with the status Discontinue can be requested, to use up its materials. The form shows the status.
- A10: the option, the FG, the Jenis, and GP are fixed after the acceptance. For another one, the maker cancels the request and creates a new one. Since Q18, an option can also change with a BA.
- A13: the need of an FG component rounds up, because FG stock is whole.
- A14: an FG component, for example the gift card `KEM-GIF`, comes from the Warehouse with the mark "Gudang Utama FG".

Confirmed by the user on 2026-12-30 (they were assumptions before the check of P5):
- A20: production works at one GP. With a second one, the filter "Gudang" shows a part of the day, so a mark can be missing.
- A21: a new number of a weekday also changes the marks of past weeks, because ERP keeps no old number.
- A22: each maker (Admin Produksi) can change the capacity alone, because it only moves a mark.
- A23: the marks of a day show in "Jadwal" only, not in the request form and not at the acceptance.
- A24: Sunday has the capacity 0.
- The user also saw W13, BR58, and the corrected BR20, and changed none of them.

Assumptions that still apply:
- ASSUMPTION A2: GM is the Warehouse with the mark "Gudang Utama RM" (the user agrees, Q14). An administrator must set the mark before go-live.
- ASSUMPTION A3: the number is `PP-YYYYMM-NNNNN`, without a Warehouse code. The user has not confirmed it yet.
- ASSUMPTION A11: `production:recipe:write` can change the time per piece. The user has not confirmed it yet.
- ASSUMPTION A12: a user without access to the stock of GM sees "Cukup", "Perlu dari GM", or "Kurang", but no quantity. The user has not confirmed it yet.
- ASSUMPTION A15: ERP moves stock between accepted requests by itself, without a new acceptance of the request that loses it. The start of production ends this for a request, except for P3 BR22 (Q19). (Recommendation of `SA`, Q13)
- ASSUMPTION A16: P1 has no print. (Recommendation of `SA`, Q15)
- ASSUMPTION A17: a request "Lewat jadwal" ranks last, so a forgotten request does not lock stock. (Recommendation of `SA`, Q13)
- ASSUMPTION A19: an opname counts the oil of all days together, so BR55 decides which day loses or gets the difference. The user has not confirmed it yet. (Recommendation of `SA`, Q17)

## Ready

Ready: 2026-12-23, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7). The ASSUMPTION rows A2, A3, A11, A12, and A15 to A18 apply. The user left the details of the stock order (A15, A17, A18) to the recommendation of `SA`.

Change after the Ready (2026-12-23, approved by the user): the leftover oil goes back to GM each day (Q17).
- New: BR54, BR55, AC64 to AC68, W11, A19, and OQ5.
- Changed rules: BR19, BR24, BR30, BR34, BR41, BR42, BR43, BR51, and BR53.
- Changed examples: AC33, AC34, AC38, AC40, AC45, AC47, AC59, AC62, and AC63. No example moves oil between two days any more. `SPRY-GMFK` has 350 at GP in place of 600, so that a partial loss still has an example.

Change after the Ready (2026-12-24, approved by the user with the Ready of P3): the production result changes what can happen after the acceptance (Q18, Q19).
- Changed rules: BR13, BR16, BR19, BR27, BR30, BR33, BR34, BR35, BR37, BR39, BR43, BR45, and BR51.
- Also changed: W9, AC20, AC37, A10, A15, and the note below the States. No rule or example is new, and no number in an example changed.
- The examples stand in P3: AC5 (BR35), AC6 (BR30), AC24 and AC52 (BR43), AC36 (BR27, BR37), AC39 (BR13, BR16, BR33), and AC46 (BR45).

Change after the Ready (2026-12-24, approved by the user with the Ready of P4): the leftover mix stands in the document of P3.
- Changed: BR27, one line of "Out of scope", and OQ3. In `ui.md`, the list gets the tab "Sisa Racikan" of P3. No example changed.

Change after the Ready (2026-12-25, approved by the user with the Ready of the rework): the source pieces of a rework.
- Changed: BR7, BR30, BR45, BR52, the table of the Jenis, one line of "Out of scope", Q16, and A6. No example changed.
- The examples stand in the rework file: Rework AC1 (BR7), AC5 and AC6 (BR52), AC37 (BR30), and AC38 (BR45).
- In `ui.md`, the list gets the buttons "Buat Rework" and "Rework per Hari", and a Rework gets the field "Asal".

Change after the Ready (2026-12-28, approved by the user with the Ready of the opname of Gudang Return): the order of the stock.
- Changed rules: BR30, BR41, and BR42. Q20 takes the place of A18.
- New: AC69 (BR42), AC70 (BR30), Q20, and Q21. No other example changed.
- In `ui.md`, the helper text of "Jatah Stok" names the place of a rework.

Change after the Ready (2026-12-29, approved by the user with the Ready of the go-live plan): a rehearsal takes the place of the parallel run, because the spreadsheet closes at once.
- Changed: the success signal, one line of "Out of scope", and C13. No rule or example changed.
- In the rehearsal, a request has the day of the typing as its date. So nobody compares the dates (Go-live BR9).

Change after the Ready (2026-12-30, approved by the user): the capacity of a day (P5) stands in this file.
- New: BR56 to BR59, AC71 to AC77, AB12, Q22 to Q27, W12, W13, A20 to A24, and OQ6.
- Changed: BR49, AC54, W7, one row of the actors, and two lines of the scope. The mark compares with the capacity of the day in place of 480.
- **Corrected:** BR20. By its old text, each finished request had "Bahan kurang" and its full need as Kekurangan, because the finish releases the reservation (P3 BR23).

Change after the Ready (2026-12-30, approved by the user with the Ready of P7): a product before its launch.
- Changed: BR5, AC6, and one line of "Out of scope". New: Q28. No number in an example changed.
- In `ui.md`, "Produk" also lists these products, with a pill.

SA hand-off (2026-12-23, holder Epheyy, SA executor Claude Code in this session):
- **Self-review SA:** pass, repeated after the changes of Q17 to Q28. 59 rules, 77 examples, and 12 abuse cases. Each user answer (Q1–Q28) is in the docs. Each AC with a screen of this feature stands in `ui.md`. The permission matrix has no empty cell. The repo check scripts did not run, because Bun is not installed here.
- **What is new for ERP:** a reservation that moves from one document to another (BR30), and a partial reservation (BR29). The reservation of a request can also shrink after an opname (BR42). The three need one decision record. The stock of a daily-return item also belongs to a production date (BR54), which the stock balance does not know.
- **Risk 1, the go-live:** P1 alone locks stock, because only P3 uses up a reservation (W4). It goes live only together with P2, P3, P4, and the rework part of P12.
- **Risk 2, the empty atomizer:** without an own SKU, the need of six 10 ml products has no atomizer (W10, OQ4). The choice must come before the item release.
- **Risk 3, the marks:** "Gudang Utama RM" and "Gudang Utama FG" must be set before go-live. Without them, each item that GP lacks shows "Kurang" (BR22).
- **Not blocking the design:** OQ3 to OQ6.
- **Open for `ARC`:** the list "For `ARC`" below, the endpoints with the mark "(ARC)" in `ui.md`, the route, folder, and key names, and the tier.
- **Next:** `ARC`.

## Open questions

These do not stop the design. OQ1 (print) and OQ2 (time for rework) are answered: Q15 and Q16.

- OQ3: The overfill of 10 ml and 2 ml (open question of P0b). In December, 9 of 9 runs of 10 ml prepared 10.0 ml per piece, not 10.5. — owner: production team, blocks: the numbers of the need, not the rules
- OQ4: Does the empty 10 ml atomizer get its own SKU before the item release? The release plan makes one item of the empty and the finished `A10M-CHA`, `A10M-GOR`, `A10M-HOL`, `A10M-HOL-EX`, `A10M-NO1`, `A10M-ONL`, and `A10M-UNS` (release Q34, runbook step 1a). For production they are two goods. The release script can give the RM another SKU (release AC5, example `A10M-GOR-AT`). — owner: user with `ARC`, blocks: a correct need for these products (W10), not the rules
- OQ5: "Bisa dibuat sekarang" is 0 until the oil of the day is at GP (W11). Does the team also need the number of pieces that GP and GM cover together? — owner: user, blocks: nothing. Without an answer, the page shows the number for GP only
- OQ6: Are the times per piece and the capacity right? The sheet says 480 minutes, but most weekdays are above it (W12). — owner: production team (question no. 38), blocks: the numbers of BR48 and BR56, not the rules

For `ARC`:
- **Release order.** Merge P0b first: BR10, BR13, BR14, and BR17 need it. Do not release P1 without P2, P3, and P4 (W4).
- **The SKU of the empty atomizer** (OQ4). Change the `PAIR` rows of the mapping file before the release. A later split must also divide the stock.
- **A product before its launch** (BR5). `requireFgRecipeTarget` refuses the status New Launching, so a request needs another reading of the recipe. Prodev can change this recipe while its Projection is open. BR27 and BR28 already cover a change before the acceptance.
- **The partial reservation of BR29** differs from ADR 0025, which reserves all or nothing. It needs a decision record.
- **How BR30 holds.** Stock at GP changes through many flows (transfer, BA, opname, cancel, and the start, finish, and reopening of P3), and at midnight a request can become "Lewat jadwal". Decide if each of them moves the reservations, or if the share of each request is calculated from the order when someone reads it. AC34, AC38, AC45, AC47, AC59 to AC61, and AC64 to AC70 must hold in both cases.
- **Oil per date (BR54).** The stock balance has no production date. The receipts and returns of P2 and the use of P3 give the oil per date. BR54 reads the mark of P2 BR29, so it needs that part of P2 in the build.
- **BR30 and P2.** The Kekurangan of a request can change after P2 asked GM for it. P2 asks per item and production day (P2 BR1, BR3). Packaging that GM sends for one day can still go to a nearer date. Oil stays with its day.
- **BR42 and ADR 0025 (decision 5).** A transfer is held after an opname, as there. New is that the reservations of requests shrink when the stock does not cover them. It needs the same decision record as BR29.
- **The link from a reservation to its request.** The balance holds one sum per item (`reserved_qty`). BR30, BR37, BR39, and BR51 need the quantity per request and item.
- **"Kurangi reservasi"** (item-stock BR54) stays for transfers only. BR42 makes it unnecessary for a request.
- **P0b BR75** refuses "Tidak dilacak stok" while a reservation names the item. A request is such a reservation.
- **How ERP knows oil and alcohol** (A5). Do not hard-code a category name. The flag "Hitung per ukuran" is not enough: hampers have oil lines without it.
- **The time per size** (BR48) can stand beside the overfill of P0b. A size outside the six has no time.
- **The capacity** (BR56, BR57) belongs to no Warehouse, although each request has a GP. Its first values fit this deployment only. Decide between the migration and a setting at the go-live.
- **`docs/product-context.md`** says that a production order does not exist and is not planned. Update it before the code.
- **The keys** and their dependency: `production:request:write` and `:accept` need `:read`.
- **The module index.** `docs/modules/README.md` belongs to `ARC` (`docs/team.md`). Add the link to this file in the `production` row.
- **The count of BR45** beside the counts of `GET /api/app/warehouse/my-tasks/count`.

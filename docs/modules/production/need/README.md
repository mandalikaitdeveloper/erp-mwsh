# Production — what to make, from the sales

Status: requirements Ready on 2026-12-30 (P7 of the Production roadmap), on `feature/production-need`: no technical design and no code
Owner modules: backend `apps/api/src/modules/application/production/`, contract `packages/shared/src/production/`, frontend `apps/web/src/features/production/` (`ARC` confirms)
Base path: `/api/app/production/need` (`ARC` confirms)
Plans: none yet

This file needs rules of other files:

- "P1 BRn" points to the production request: branch `feature/production-request`, `docs/modules/production/request/README.md`.
- "P3 BRn" points to the production result: branch `feature/production-result`, `docs/modules/production/result/README.md`.
- "Rework BRn" points to the rework: branch `feature/production-rework`, `docs/modules/production/rework/README.md`.
- "Go-live BRn" points to the go-live plan: branch `feature/production-go-live`, `docs/modules/production/go-live/README.md`.
- "Forecast BRn" points to [fg-items](../../forecast/fg-items/README.md), and "Issuance BRn" to [item issuance](../../item/issuance/README.md).
- "Prodev BRn" points to [prodev](../../prodev/README.md), the plan of new products. Its item version is [prodev/items](../../prodev/items/README.md).

## Purpose

The page "Kebutuhan Produksi" shows which products production must make, how many, and which ones run out first.
It compares the average sales of three months with the stock of all FG Warehouses and with the requests that are not finished.
A planner can raise a busy month, type an own number for one product, and create several production requests at once.
The product forecast stands beside the busy months, so that production and purchasing see the same difference.
A new product follows its Projection from Prodev, so production can start before the launch.

## Problem and impact

- **Problem 1.** Admin Produksi types the quantity of each request by hand. The planning tabs `FCST` and `FORECAST` close on the first day of ERP, and nothing takes their place.
- **Problem 2.** The stock does not fit the sales. On 30 December 2026, 33 products had less than 7 days of stock in all FG Warehouses together. 42 others had more than 40 days.
- **Problem 3.** The product forecast plans whole months. It holds safety stock, it does not know the open requests, and it does not say what runs out first.
- **Who has it.** Admin Produksi, who plans. The FG Warehouses and the shops, which run out of good sellers.
- **Outcome.** One list says what to make next, with a number that anybody can check.
- **Success signal.** The number of products with less than 7 days of stock falls from month to month. It was 33 of 112 on 30 December 2026.
- **Timing (user, 2026-12-30).** The page starts with step 2 of the go-live, when each FG Warehouse records its shipments in ERP. Until then, Admin Produksi types the quantity.
- **Affected modules and data.** `production` gets a new page with three kinds of settings, and `rbac` two new keys. Read only: item issuance, item stock, the product forecast, the Projections of Prodev, and the production requests with their results.

## Codebase findings

Read on 2026-12-30 at `staging` = `c1a997f0f`. The workbooks and DRP are live, so their counts hold for that time only.

### DRP

DRP was opened with an account of the user. Nothing was changed there.

- **It plans shipments from a Warehouse to its shops.** The need of a shop is its average sales of the same week of the month. The seven best scents get a buffer, for example 30%. The stock of the shop goes off. [Certain]
- **A final plan is not a shipment.** Each plan says so itself. [Certain]
- **It has no shipments between Warehouses.** [Certain]
- **It holds a small part.** Gudang Pusat shipped 90 times in December, until the 29th. DRP has 5 final plans of it. For Cibubur it has 64 plans for 19 shops. [Certain]
- **Its sales are not live.** Someone uploads an Excel file per month. The newest month is November. [Certain]
- **A part of October is missing.** Five products of 2 ml have 32% to 49% less sales than in the delivery file. The nine other products that were compared differ by at most 7%. [Certain]

### Workbooks

- **The delivery file splits the forecast.** "PENGIRIMAN GUDANG DESEMBER 2026" divides the product forecast and its safety stock over five places, by their share in the sales. So its "DELIVERY" is no average of shipments. [Certain]
- **It has the sales of each shop for 13 months.** [Certain] The test below uses them.
- **It reads the production workbook.** Its column "FORECAST OKTOBER" imports `FORECAST!F` of December. [Certain] After the first day, nobody fills that tab (Changes to other slices).
- **The stock file of Gudang Pusat has each shipment per destination,** and apart from them the goods for internal use. [Certain]
- **The average sales were the better guess in two of three months.** The table shows the difference per product, as a share of all sales, for 146 products. [Certain]

| Number | September | October | November |
|---|---|---|---|
| Average sales of the three months before | 20% | 14% | 17% |
| Average shipments of Gudang Pusat in the three months before | 19% | 18% | 24% |

- **The product forecast was right in total, and less exact per product.** Its column for November has 127,110 pieces, but 39,850 of them are safety stock. Without them it was 0.3% above the sales of its 120 products. [Likely], because the safety stock was taken out with the Growth of December. Per product it was off by 19%, and the average by 14%.
- **An average does not see a busy month.** December 2025 sold 29% more than November. March 2026 sold 25% more than the average of the three months before, and April 10% less. [Certain]
- **All FG Warehouses together hold about four weeks.** At the end of July to October, it was 28 to 30 days of sales. At the end of November it was 38, and on 30 December 28. [Likely], because the branch files are not always up to date.
- **The sum hides the holes.** For 40 days of sales, 70 products need 64,596 pieces. The totals alone would give 41,536, because 42 products hold 23,024 pieces above their own 40 days. [Certain] for the file. Rows with an error have 0.4% of the sales, and they are left out.
- **Two examples.** `PP120P-NO1` sells about 1,040 a month, and all Warehouses have 27. `A10M-SED` sells about 930, and they have 40. Production made none of both in November and December. [Certain] The reason is not known.
- **Production starts before a launch.** On 28 December, it made 2,004 `PP120E-MAS` (Masterpiece), which no shop sells yet. The five products of Champion went out in July with 3,496 pieces, one month before their first sale. [Certain]
- **The last months of a product can be low.** Champion sold 5,297 pieces in its first month, and 826 in November. At the end of October, Gudang Pusat had 101 of them. [Certain]
- **Almost all output is sold in shops.** From October to December, 3.4% of the output was displays, testers, hampers, and a few other codes. [Certain]

### ERP

- **ERP has the sales already.** "Issuance" holds the quantity of each FG per month and channel, for closed months only (Issuance BR1, BR4). The product forecast reads it as the sales history and adds all channels (Forecast BR2). [Certain]
- **These are the same sales as in the delivery file.** The seed data of the repo has the real issuance of 18 products from March to September 2026. In each month, both sums differ by at most 1.1%. [Certain]
- **The channels of the seed** are Offline, Online, Spin Wheel, Garansi Out, B2B, Lain-lain, and Bagi Vial. There is also "Semua Channel", for a file without a channel. The forecast adds all of them. So a month with both kinds counts twice. [Certain]
- **Planning has one stock number.** The forecast adds GOOD of each live Warehouse, also of Gudang QC and "Dalam Perjalanan". Outlets do not count (Forecast BR3). Goods on the way to an outlet do count. [Certain]
- **"Transfer Stok" covers the shipments of an FG Warehouse.** It goes to another Warehouse, and to each outlet that the Warehouse supplies: a shop, an online shop, or a pop-up ([item-stock](../../warehouse/item-stock/README.md) BR76, BR77). Its QA is not finished. [Certain]
- **Goods for a shop leave the stock late.** The send moves them to "Dalam Perjalanan". They leave it only when somebody receives them for the shop in ERP (item-stock BR77). The go-live plan leaves the shops outside ERP. [Certain]
- **Purchasing reads the product forecast.** The need of a material comes from the forecast of each FG and its recipe ([rm-items](../../forecast/rm-items/README.md) BR4). [Certain]
- **The forecast knows busy months.** PPIC types a Growth per month, against the month before. In the seed data it is 18% for December 2026, 8% for January 2027, and 35% for February. [Certain] for 5 October 2026.
- **ERP has a projection for new products.** In Prodev, each new FG gets a reference FG, for example Champion for Masterpiece. ERP copies the last months of sales of the reference before the launch month, and makes a forecast per month from the launch month on. Prodev can correct each month (Prodev BR2 to BR4). [Certain]
- **A product before its launch has a recipe only in a Projection.** Only Prodev saves the recipe of an FG with the status New Launching (prodev/items BR7). "Selesai Proyeksi" makes the FG Active (Prodev BR13). [Certain]
- **For February 2027 the forecast is very high.** Without safety stock, it has 149,932 pieces for 120 products. Their best month so far had 91,582. [Certain] for the workbook (OQ1).

### Not found

- A page that says what to make. P1 takes a request, and the user types its quantity.
- A target in days for finished goods, and a percentage for a busy month.
- A form that creates several requests of new goods. The rework file has one for reworks (Rework BR10, BR11).
- A link from DRP to ERP.

### Practice

- **A target in days.** SAP multiplies the average need of a day by a target number of days. With a target of 75 pieces and 40 in stock, it proposes 35 ([SAP Help](https://help.sap.com/SAPHelp_46c/helpdata/EN/f4/7d2ce544af11d182b40000e829fbfe/content.htm)).
- **Stock in days.** SAP also shows for how many days a stock lasts, the range of coverage ([SAP Help](https://help.sap.com/saphelp_46c/helpdata/en/f3/dbbb13b36111d1a6770000e83235d4/content.htm)).
- **A typed demand, and several orders at once.** The production schedule of Odoo suggests the quantity that brings the stock to its target. A planner can type the demand of a period, and can order several ticked products ([Odoo 18](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/workflows/use_mps.html)). [Likely], because a part of this page was read in a shorter form.

### Recommendation

Read the sales from Issuance and the stock from the item stock, with the same reading as the product forecast. So the page needs no new import and no link to DRP. Calculate it at each opening, and store only what a planner types.

The alternative is the product forecast without its safety stock. It knows busy months, and purchasing uses it too. The user decided against the forecast on 2026-12-28 (Go-live Q8) and chose the sales on 2026-12-30 (Q1, Q9). In November the average was closer for a single product.

## Weak points of the request

1. **W1. The page waits for step 2.** It is right only when the stock of each FG Warehouse is right each day. A Warehouse that receives in ERP and ships outside ERP never loses stock there. The page would then ask for too little.
2. **W2. Two people plan the same busy month.** PPIC types the Growth of the forecast, and purchasing buys for it. Admin Produksi types the Kenaikan bulan here. When only one of them raises a month, materials are short, or they stay on the shelf. The panel shows both numbers in pieces (BR21), but a person must act on it.
3. **W3. Wrong sales give a wrong number.** An import without one channel looks like a bad month, as October in DRP. A file for "Semua Channel" beside the single channels counts twice. The page shows the total of each month, and a person must look at it.
4. **W4. Sold is not the same as wanted.** A product that is out of stock sells less, so its average falls. The planner corrects it with an own number.
5. **W5. The page says what is needed, not what is possible.** It reads no material and no capacity. P1 shows both after the save: "Bahan kurang" and the marks of "Jadwal".
6. **W6. The first months ask for more than production can make.** A good month makes about 104,000 pieces, and the shops sell about 90,000. The missing 64,596 need some months. So the order of the list matters more than its end.
7. **W7. The empty atomizers of 10 ml count as finished stock,** until they have their own SKU (Go-live G1). On 28 December, GM and GP had 1,395 of them, and 1,125 were `A10M-HOL`.
8. **W8. The stock in the shops is not visible.** Full shops before a busy month do not lower the number.
9. **W9. A percentage gets old.** It is added to the average of the newest three months. When these move on, the same percentage gives another number. So a planner looks at the pieces of each month again.
10. **W10. Nobody can open the list of an old day.** Its numbers change with each sale and each transfer. So a request keeps the number of its moment (BR18).
11. **W11. A Projection can be far off, and even near 0.** It makes its forecast from the last months of the reference (Q14). They are low when the reference was out of stock, as for Champion. A 0 counts as a number, so the page gives no warning. Prodev must check the months by hand.
12. **W12. The page sees a surprise late.** Until a product has three full months, the page follows its Projection and not its real sales. The panel shows both, and a planner can type an own number.
13. **W13. A Projection needs six months.** A product that starts in January is new until the end of April, and the 40 days then reach June. Nobody can change a finished Projection (Prodev BR16). After its last month, a planner types the numbers.

## Terms

| Term | Meaning |
|---|---|
| Kebutuhan Produksi | The page of this file. "Kebutuhan" in P1 is a need of material, so this file never uses the word for a number |
| FG | An item of the type FG |
| GP | The production Warehouse that a request names (P1 BR6) |
| FG Warehouses | Gudang Pusat (the mark "Gudang Utama FG"), Bandung, Cibubur, and Bali. DRP also names Makasar. In ERP, Gudang Pusat supplies the shop there |
| Penjualan | The issuance of an FG in one month, all channels together (Forecast BR2) |
| The three months | The three newest closed months with sales in ERP (BR2) |
| Jual per hari | The average sales of a day (BR3) |
| Kenaikan bulan | The percentage that a planner types for a month |
| Angka khusus | The pieces that one FG will sell in one month, typed by a planner with a reason |
| Target hari | The number of days that the stock and the open requests must last, first 40 |
| Stok | The GOOD stock of an FG in all Warehouses, without goods that are on the way to an outlet (BR7) |
| Dalam rencana | The pieces of the requests that are not finished (BR8) |
| Perlu dibuat | The number of pieces that somebody must still request (BR9) |
| Cukup untuk | The number of days that the Stok lasts (BR11) |
| Proyeksi | The plan of Prodev for a new FG: its reference FG, its launch month, its recipe, and its forecast per month. In this file: Projection |
| Produk baru | An FG with less than three full months of sales. It comes from a Projection and has no sale yet, or its first sale was in one of the three months (BR12) |

## Actors and permissions

The position that holds a key is role data. The proposed names are for `ARC` to confirm.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Reader | See the page and the calculation of each number | `production:need:read` (Lihat) | all FG | planned |
| Planner (Admin Produksi) | Change the Target hari, a Kenaikan bulan, and an Angka khusus | `production:need:write` (Kelola) | all FG | planned |
| Request maker (Admin Produksi) | Create requests from the page | `production:need:read` and `production:request:write` (P1) | the GP in its Warehouses | planned |

The page shows one sum for all Warehouses. It never shows the stock of a single Warehouse, so it needs no Warehouse scope.

## Scope

In scope:

- The list with the average sales, the stock, the open requests, and the number to make.
- The Target hari, the Kenaikan bulan, and the Angka khusus.
- The creation of several requests from the list.

Out of scope:

- **A target per month with its progress.** The user chose a running number (Q2). "Laporan Produksi" shows what was made in a month.
- **A check of materials or of the capacity in the list.** P1 has both (W5).
- **A target per product or per Warehouse.** One number of days holds for all (Q6).
- **A request that the system creates by itself.** A planner always decides.
- **The way of the shipments into ERP.** That is step 2 of the go-live, with its own discovery (Q4).
- **A change of the purchase recommendation** (OQ1).
- **A choice of the reference product on this page.** The Projection has it (Q13).
- **A CSV and a print.** Nobody asked for them.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The page lists each FG with the status Active, and each FG with the status New Launching that is in an open Projection. It must not be in Trash, and it must have Others off. The page leaves out a bought FG: one without a recipe and with "Rencanakan Pembelian" on. When P1 BR5 refuses the recipe of an FG, its row has the mark "Resep belum valid", and nobody can tick it | Forecast BR1; P1 BR5; prodev/items BR7; user 2026-12-30 (Q13); user 2026-12-30 (A1) | service, page | planned |
| BR2 | The page uses the three newest closed months in which ERP has sales of any FG. It shows the total of each month. When the newest closed month has no sales yet, the page says so | user 2026-12-30 (Q1); Issuance BR4; W3 | service, page | planned |
| BR3 | Jual per hari is the Penjualan of the three months, divided by the number of their days. A month without sales of an FG counts as 0 | user 2026-12-30 (Q1) | service | planned |
| BR4 | A planner can type a Kenaikan bulan for this month and for each of the next 12 months. It is a whole percentage from −50 to 200, first 0. It counts for each FG without an Angka khusus in that month | user 2026-12-30 (Q3, Q10); user 2026-12-30 (A9) | contract, service | planned |
| BR5 | A planner can type an Angka khusus for one FG and one of the same months: a whole number of 0 or more, with a reason. It takes the place of the average and of the Kenaikan bulan. After its removal, both count again | user 2026-12-30 (Q3) | contract, service | planned |
| BR6 | Each coming day has expected sales. An Angka khusus, or the number of a Projection (BR12), is divided by the days of its month. Without both, the day has Jual per hari plus the Kenaikan of its month. The target of an FG is the sum over the next Target hari days, today (WIB) included, rounded up | user 2026-12-30 (Q2, Q3, Q6) | service | planned |
| BR7 | The Stok is the GOOD stock of each live Warehouse, also of Gudang QC, and the GOOD stock on the way to a Warehouse. Goods for an outlet leave the Stok when the Warehouse sends them, also when nobody receives them in ERP. The stock of an outlet, and RETURN, REJECT, and HOLD do not count | user 2026-12-30 (Q5); Forecast BR3 (changed); item-stock BR77; user 2026-12-30 (A3) | service | planned |
| BR8 | Dalam rencana adds each request of the FG that is not "Selesai" and not "Dibatalkan", of each Jenis. It counts the quantity of the request. After the finish of its production, it counts the output (P3 BR24). A new quantity counts from its acceptance on (P1 BR35) | derived from Q6; user 2026-12-30 (A4) | service | planned |
| BR9 | Perlu dibuat is the target minus the Stok minus Dalam rencana. It is never below 0 | user 2026-12-30 (Q2, Q6) | service | planned |
| BR10 | The Target hari is one whole number for all FG, from 1 to 120, first 40. A planner can change it | user 2026-12-30 (Q6, Q11) | contract, migration | planned |
| BR11 | Cukup untuk is the number of whole days from today on that the Stok covers, with the expected sales of BR6. Above 365 days, the page shows "> 365 hari". For a Produk baru, the count ends with the last month that has a number, for example "> 92 hari" | user 2026-12-30 (Q2, Q8); derived from Q13 | service, page | planned |
| BR12 | A Produk baru has the mark "Produk baru" and gets no average. In each month, its Angka khusus counts. Without one, the forecast of its Projection for that month counts, without safety stock. Before the launch month, this is 0. A Kenaikan bulan does not change it. When a month inside the Target hari has no number at all, it counts as 0, and the row shows "Isi perkiraan". When no month has one, the row shows "–" as in BR13. The Projection still counts after "Selesai Proyeksi" | user 2026-12-30 (Q3, Q13, Q14); Prodev BR4, BR13; user 2026-12-30 (A5, A10) | service, page | planned |
| BR13 | An FG without sales in the three months and without a Projection has the text "Tanpa penjualan". Without an Angka khusus it has no target, no Cukup untuk, and no Perlu dibuat. The page shows "–" | derived from BR3; user 2026-12-30 (A6) | service, page | planned |
| BR14 | The FG with the lowest Cukup untuk stands first. With the same number of days, the higher Perlu dibuat stands first, and then the SKU decides. An FG with "–" stands last. The list has 25 rows per page, a search on SKU and name, and three choices: "Perlu Dibuat" with each number above 0, "Produk Baru", and "Semua". "Perlu Dibuat" is the first choice | user 2026-12-30 (Q8) | service, page | planned |
| BR15 | The page calculates all numbers at each opening. It stores only the Target hari, the Kenaikan bulan, and the Angka khusus | user 2026-12-30 (Q2) | service | planned |
| BR16 | A maker ticks 1 to 25 FG and chooses one GP. For each FG, the maker enters a quantity and a production date. The quantity is first the Perlu dibuat. The system creates one request of the Jenis Produksi biasa per FG, each with its own number. It saves all of them, or none. Each rule of P1 holds, also the acceptance by a second person | user 2026-12-30 (Q7); P1 BR1 to BR6, BR14, BR26; Rework BR11 | service, form | planned |
| BR17 | The save is refused when Dalam rencana of a ticked FG has changed since the page was loaded. The page then shows the new numbers and keeps the entries | derived from Q7; P1 BR28 | service, page | planned |
| BR18 | The history of such a request says that it comes from this page, with the Perlu dibuat and the Cukup untuk of that moment | W10; user 2026-12-30 (A7) | service, page | planned |
| BR19 | Each change of a Target hari, a Kenaikan bulan, or an Angka khusus stands in the activity log, with the old and the new value. The page shows who changed it last, and when | S02 | controller, page | planned |
| BR20 | No role gets a key of this page before step 2 of the go-live. Step 2 starts when each FG Warehouse records its shipments in ERP and has passed an opname | user 2026-12-30 (Q4, Q5); Go-live BR4 | SA, administrator | planned |
| BR21 | Beside each month of BR4, the panel shows two totals for the listed FG with the status Active, in pieces. The first is the expected sales of this page for the whole month. The second is the product forecast of that month, without safety stock and before the stock is taken off. A month without a forecast shows "–". The forecast changes no other number of this page | user 2026-12-30 (Q10); Forecast BR1 | service, page | planned |
| BR22 | A product with a Projection is asked for in full before its launch. When the first day of its launch month lies inside the next Target hari days, the range of BR6 ends later: with the Target hari days that start on that first day | user 2026-12-30 (Q15) | service | planned |

## Acceptance criteria

The server date is Wednesday, 30 December 2026 (WIB). The Target hari is 40, each Kenaikan bulan is 0, and no Angka khusus exists. So the 40 days end on 7 February 2027.
S1 holds `production:need:read` and `write`, and `production:request:read` and `write`. S2 holds the same. R1 holds `production:need:read` only.
The sales and the stock come from the workbooks of that day. The requests are test data.

| FG | September | October | November | Stok | Open requests |
|---|---|---|---|---|---|
| `A10M-GOR` | 7,431 | 8,503 | 8,408 | 257 | none |
| `PW110E-GOR` | 3,904 | 4,456 | 4,290 | 330 | 1,000 "Menunggu Diterima", and 500 "Menunggu Gudang FG" with an output of 497 |
| `PP120P-NO1` | 1,052 | 1,042 | 1,026 | 27 | none |
| `V2E-HOL` | 1,725 | 2,412 | 2,843 | 2,927 | none |
| `V2P-MRF` | 189 | 237 | 309 | 1,185 | none |
| `A10M-HOL-EX` | – | – | 484 | 386 | none |

Each of them has the status Active, a valid recipe, and no Projection. Each AC starts from this table unless it says otherwise.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR3, BR6, BR7, BR8, BR9, BR11, BR14 | Given the table, when R1 opens the page, then it shows the four rows of the table below, in this order. `V2P-MRF` and `A10M-HOL-EX` are not in the list | list | service test + QA black box |
| AC2 | BR9, BR11, BR12, BR14 | Given the table, when R1 chooses "Semua", then `V2P-MRF` shows "146 hari" and 0. When R1 chooses "Produk Baru", then `A10M-HOL-EX` shows "Isi perkiraan" and Stok 386. Its Jual per hari, Cukup untuk, and Perlu dibuat show "–" | list | service test |
| AC3 | BR4, BR6 | Given S1 types 25 for February 2027, then Perlu dibuat of `A10M-GOR` is 10,911 and of `V2E-HOL` 276. `V2E-HOL` now lasts 37 days | target panel | service test + QA black box |
| AC4 | BR5, BR6 | Given S1 types 12,000 for `A10M-GOR` in January with the reason "Promo", then its Perlu dibuat is 14,151. When S1 then types 10 for January, then it stays 14,151. After the removal of both, it is 10,443 again | product panel | service test + QA black box |
| AC5 | BR12 | Given S1 types 1,200 for `A10M-HOL-EX` in January, then it shows "11 hari" and Perlu dibuat 814. It still shows "Isi perkiraan", because February has no number | product panel | service test |
| AC6 | BR12 | Given the sales of December, January, and February are in ERP. When the server date is 1 March 2027, then `A10M-HOL-EX` has an average and no mark, because its first sale was in November | list | service test |
| AC7 | BR2 | Given the server date is 4 January 2027 and ERP has no sales of December. Then the page uses September to November, and a notice names December. After the import of December, it uses October to December, which have 92 days | list | service test + QA black box |
| AC8 | BR8, BR7 | Given Gudang FG counts the 497 `PW110E-GOR`, then its Stok is 827, Dalam rencana is 1,000, and Perlu dibuat stays 3,734. When the request of 1,000 is cancelled, then Perlu dibuat is 4,734 | list | service test |
| AC9 | BR10, BR19 | Given S1 changes the Target hari from 40 to 30, then Perlu dibuat of `A10M-GOR` is 7,768. The panel shows S1 and the time, and the activity log has 40 and 30 | target panel | route test + QA black box |
| AC10 | BR16 | Given S1 ticks `A10M-GOR` and `PP120P-NO1` and chooses GP. When S1 saves 4,500 for 4 January and 1,345 for 5 January, then two requests with their own numbers have "Menunggu Diterima". `A10M-GOR` now shows Dalam rencana 4,500 and Perlu dibuat 5,943. `PP120P-NO1` leaves the choice "Perlu Dibuat" | list | service test + QA black box |
| AC11 | BR16 | Given AC10, when the recipe of `PP120P-NO1` gets a line "tidak valid" before the save, then none is saved, and the message names `PP120P-NO1` | list | service test |
| AC12 | BR17 | Given S1 and S2 have the page open. When S2 saves 1,345 `PP120P-NO1` and S1 then saves the same, then S1 is refused, and one request exists. The page of S1 shows Perlu dibuat 0 for it | list | service test + QA black box |
| AC13 | BR18 | Given AC10, then the history of the request of `A10M-GOR` says "Dibuat dari Kebutuhan Produksi: perlu dibuat 10.443, cukup untuk 0 hari" | request (P1) | service test |
| AC14 | BR1 | Given five more FG. One is Discontinue, one is New Launching without a Projection, and one has Others on. One is in Trash, and one is bought and has no recipe. Then none of them is in "Semua". Given `PP120P-NO1` loses its recipe, then its row stays with "Resep belum valid", its numbers, and no checkbox | list | service test |
| AC15 | BR7 | Given Gudang Pusat sends 100 `V2E-HOL` to Cibubur, then its Stok stays 2,927, also on the way. When Cibubur sends 100 to a shop, then the Stok is 2,827 and Perlu dibuat 242 at once. A later receipt of the shop changes nothing. When 5 of them come back to Cibubur, then the Stok is 2,832 | list | service test + QA black box |
| AC16 | BR13 | Given the tester `DW110E-GOR-T` has no sales and 166 in stock, then "Semua" shows it with "Tanpa penjualan" and "–". When S1 types 900 for January, then its Perlu dibuat is 734 | list, product panel | service test |
| AC17 | BR3 | Given an FG with 182 sold in September, 0 in October, and 91 in November, then Jual per hari is 3 | list | service test |
| AC18 | BR11 | Given an FG that sells 91 in the three months and has 400 in stock, then it shows "> 365 hari" | list | service test |
| AC19 | BR14, BR16 | Given 70 FG with a Perlu dibuat above 0, then page 1 has 25. When S1 ticks one and opens page 2, or searches, then the tick stays. A tick on the 26th FG is refused | list | UI test |
| AC20 | BR4, BR5, BR16 | Given R1, then the page has no checkbox and no "Simpan". When R1 sends a change of the Target hari, or a new request, then the answer is 403. A user without `production:need:read` gets 403 for the page | – | route test |
| AC21 | BR21 | Given the forecast of the listed FG for January 2027 is 20,000 without safety stock, and no forecast exists for August. When S1 opens the panel, then January shows 16,293 and 20,000. August shows 16,293 and "–". When S1 saves 25 for February, then its first number changes from 14,716 to 18,395. No other number of the list reads the forecast | target panel | service test + QA black box |
| AC22 | BR1, BR6, BR11, BR12, BR22 | Given `V2E-MAS` is New Launching in an open Projection: reference `V2E-CHA`, launch month February 2027, forecast 1,000 for February and 900 for March. It has no stock. Then its row says "Proyeksi dari V2E-CHA, rilis Feb 2027", and it shows "33 hari" and Perlu dibuat 1,349. On 23 December it was 0. From 24 December to 1 February it is 1,349, as long as nothing is made | list | service test + QA black box |
| AC23 | BR4, BR5, BR12, BR22 | Given AC22, when S1 types a Kenaikan of 25 for February, then Perlu dibuat of `V2E-MAS` stays 1,349. When S1 types the Angka khusus 2,000 for February, then it is 2,349. With another 500 for January, it is 2,849 | product panel | service test |
| AC24 | BR11, BR12 | Given `PP120E-MAS` has a Projection from January on, with 600, 560, and 560 for three months, and 2,004 in stock. Then it shows "> 92 hari" and Perlu dibuat 0. Given it sells from January on, and its Projection is finished. Then on 3 March its numbers still come from the Projection, and "Isi perkiraan" shows, because April has none. On 1 May, with the sales of February to April, it has an average and no mark | list | service test |
| AC25 | BR1, BR16 | Given AC22, when S1 ticks `V2E-MAS` and saves 1,349 for 4 January, then one request has "Menunggu Diterima". P1 shows the status New Launching on it | list, request (P1) | service test + QA black box |

The rows of AC1:

| FG | Jual per hari | Stok | Cukup untuk | Dalam rencana | Perlu dibuat |
|---|---|---|---|---|---|
| `A10M-GOR` | 267.5 | 257 | 0 hari | 0 | 10,443 |
| `PP120P-NO1` | 34.3 | 27 | 0 hari | 0 | 1,345 |
| `PW110E-GOR` | 139.0 | 330 | 2 hari | 1,497 | 3,734 |
| `V2E-HOL` | 76.7 | 2,927 | 38 hari | 0 | 142 |

QA scope: report needed: black box AC1–AC25, white box BR1–BR19, BR21, and BR22. BR20 is a check of the go-live plan.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Double save | The same save of two requests arrives twice | Two requests exist, not four | BR16 (idempotency key) | service test | planned |
| AB2 | Forged values | A Target hari of 0 or 500, a Kenaikan of 900, or a past month. An Angka khusus below 0 or without a reason. 26 FG in one save | 422; nothing changes | BR4, BR5, BR10, BR16 | contract test | planned |
| AB3 | Foreign GP | The save names a GP outside the Warehouses of the maker | The answer of P1 for such a GP; no request | P1 BR6 | route test | planned |
| AB4 | Reading a Warehouse | A reader with one Warehouse looks for the stock of another one | The answer holds the sum only, and no name of a Warehouse | BR7 | route test | planned |
| AB5 | Accepting the own plan | S1 creates a request here and accepts it | Refused | P1 BR26 | service test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact |
| C2 | Actors, permissions, scope | Clear | two new keys; no Warehouse scope |
| C3 | Scope and non-goals | Clear | user Q2, Q6, Q7 |
| C4 | Rules and examples | Clear | BR1–BR22, AC1–AC25 |
| C5 | Data, lifecycle, delete strategy | Clear | BR15. A removed Angka khusus stays in the activity log |
| C6 | States and transitions | N/A | the page has no document. A request follows P1 |
| C7 | UX flow and list mode | Clear | [ui.md](ui.md); paged, 25 per page (Q8) |
| C8 | Edge, failure, and abuse cases | Clear | BR2, BR12, BR13, BR17, AB1–AB5 |
| C9 | Integrations and background work | N/A | no job, no import, and no link to DRP |
| C10 | Non-functional, privacy, compliance | Clear | about 200 FG, calculated in one read. No personal data |
| C11 | Impact on modules and the contract | Clear | Changes to other slices; For `ARC` |
| C12 | Terminology | Clear | Terms |
| C13 | Completion signal | Clear | AC1–AC25 |

## Clarifications

### Session 2026-12-30

- Q1: Where does the average come from? DRP has 5 of the 90 shipments of Gudang Pusat, and none between Warehouses. → A: from the sales of the shops (user) → BR2, BR3. The `SA` had proposed the real shipments of Gudang Pusat
- Q2: One number per month with its progress, or a running number? → A: a running number (user) → BR6, BR9, BR15
- Q3: How does a planner plan a busy month? → A: with a percentage for the month, and with an own number and a reason for one product (user) → BR4, BR5
- Q4: How do the shipments of Gudang Pusat come into ERP? → A: Gudang Pusat records them with "Transfer Stok", in place of its own file (user). This replaces the answer of 2026-12-28, "from DRP" (Go-live Q9) → BR20
- Q5: And the branches? → A: each FG Warehouse records its shipments in ERP from step 2 on, and the page starts then (user) → BR7, BR20
- Q6: For how many days must the stock and the open requests last? → A: 40, and it can be changed (user) → BR10. The question had wrong numbers of pieces, so Q11 asks again
- Q7: One request at a time, or several? → A: several, with a date and a quantity per row (user) → BR16
- Q8: How does the list load? → A: 25 per page, with the product that runs out first at the top (user) → BR14
- Q9: The `SA` had said that the forecast was 39% too high. That number held safety stock, and without it the total was right. Does the average stay? → A: yes (user) → BR3
- Q10: PPIC types a Growth for the same busy months. One number, or two? → A: an own percentage here, with the forecast of the month beside it (user) → BR4, BR21
- Q11: Which target, with the numbers per product? 30 days need 41,575 pieces, 40 days 64,596, and 50 days 91,135. → A: 40 (user) → BR10
- Q12: Must the stock in the shops count too? The shops do not record it in ERP. A full shop asks for less, so the goods stay in the Warehouse and the number falls. → A: no, only the stock of the Warehouses (user) → BR7, W8
- Q13: How does production start for a product that is not released yet, and where does its number come from? The team projects it from an existing product, for example Masterpiece from Champion. → A: from the Projection in Prodev (user) → BR1, BR12. The question also said that a planner can type a number without a Projection. This holds only after the launch, because before it only a Projection can hold the recipe
- Q14: Which sales of the reference count: its first months after the launch, or its last months? → A: the last months, as ERP does it today (user) → W11
- Q15: How much does the page ask for before the launch? → A: at once all pieces for the first 40 days after the launch (user) → BR22

The user confirmed these assumptions at the Ready stop:

- A1: A discontinued product and a bought product are not in the list. A product before its launch is in it only with a Projection. A product with a bad recipe stays visible, but nobody can request it.
- A2: The sales are all channels of "Issuance", also B2B, prizes, warranty, and given vials, as in the product forecast.
- A3: Goods on the way to a Warehouse count as stock. Goods for a shop do not, from the moment of the send.
- A4: Each open request counts, also a waiting one, a leftover mix, and a rework.
- A5: A new product follows its Projection until it has three full months of its own sales. After a launch without a Projection, the planner types its number.
- A6: Displays and testers have no sales, so they have no number of their own.
- A7: A request keeps the number of the page at its moment.
- A8: Admin Produksi changes the settings. The `SA`, the management, and Purchasing can read.
- A9: A percentage can go from −50 to 200, up to 12 months ahead.
- A10: The percentage of a busy month does not change a Projection, because Prodev sets each month of it.

## Open questions

- **OQ1 (user with PPIC).** Is the Growth of the forecast for January and February 2027 right? It gives 149,932 pieces for February, and the best month so far had 91,582. Purchasing buys materials for it. — blocks: nothing here
- **OQ2 (PPIC).** Who imports the sales of a month into "Issuance", and until which day? Until then, the page uses older months (BR2). — blocks: nothing
- **OQ3 (production team, no. 42).** How does the team decide a quantity today, and is there a smallest batch? — blocks: nothing. A maker can change each quantity
- **OQ4 (Prodev).** Who makes a Projection for each new product, how early, and for at least six months (W13)? On 6 November 2026, the live server had none ([prodev](../../prodev/README.md)). Without one, a product before its launch is not in the list. — blocks: nothing. After the launch, a planner can type its number

## Changes to other slices

The `SA` makes these changes on the branch of each slice, with the approval of the user.

- **P1.** "Out of scope" says that no forecast creates requests. It then points to this file. BR5 names Discontinue only. It then also allows an FG with the status New Launching that has a recipe, and the form shows this status.
- **The go-live plan, step 2.** Each FG Warehouse records its shipments with "Transfer Stok". DRP does not send them (BR4, W3, W10, OQ5). The tab map row `FCST` and the list "Changes to other slices" point to this file.
- **The go-live plan, a new question for step 2.** Who receives the goods of a shop in ERP? Until then they stay in "Dalam Perjalanan". The product forecast and the purchase recommendation count them there.
- **The go-live plan, the delivery file.** This file of the FG Warehouses imports the forecast from the production workbook. Nobody fills it after the first day. So a planner must put the forecast of ERP into the delivery file, until step 2. OQ4 gets its answer: the file of Gudang Pusat reads the output of the December workbook.
- **`docs/prd/README.md`.** One new row for this file. The `idea` row of the shipments no longer says "from DRP".

## For `ARC`

- **One reading for planning.** The sales of BR2 are the ones of the product forecast. Use one shared function (A08), but read real issuance only. After a finished Projection, the forecast fills a month without sales with the sales of the reference (prodev/items BR16). This page must not do that. The stock of BR7 is the one of Forecast BR3 without the goods on the way to an outlet. Decide if the forecast changes too.
- **The channel "Semua Channel".** A month can hold it beside the single channels, and then it counts twice (W3). Decide if ERP refuses this, for both pages.
- **The forecast of BR21** is the number before the safety stock and before the stock. The report "Pure" of the forecast already reads one like it.
- **The Projection.** Read its forecast rows directly, because no module imports a file of Prodev (A02). The rows stay after "Selesai Proyeksi". They change when Prodev runs the forecast again or corrects a month.
- **The first sale of an FG** (BR12) comes from the whole history of "Issuance". An FG that sells in the first month of all data is not new.
- **The order needs all rows.** Cukup untuk is calculated, so the database cannot sort by it. About 200 FG fit in one read. Then sort and cut the page.
- **No loop over days.** The target is a sum per month: the days of that month inside the range, times the number of its day. Round only the total.
- **The check of BR17** needs the Dalam rencana that the page has shown, per FG. Compare it inside the transaction of the save.
- **One form for several requests.** The rework has the same way of saving (Rework BR11). Decide if both share one endpoint.
- **The history of BR18** is a new kind of line in the history of P1 BR51.
- **The keys** and the place of the settings.
- **The module index.** `docs/modules/README.md` belongs to `ARC` (`docs/team.md`). Add the link to this file in the `production` row.

## Ready

Ready: 2026-12-30, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7). A1 to A10 are confirmed.

SA hand-off (2026-12-30, holder Epheyy, SA executor Claude Code in this session):
- **Self-review SA:** pass. 22 rules, 25 examples, and 5 abuse cases. Each user answer (Q1–Q15) is in the docs. Each AC with a screen stands in `ui.md`. The permission matrix has no empty cell. The repo check scripts did not run, because Bun is not installed here.
- **The numbers:** the sales and the stock of the examples come from the workbooks of 30 December. Each example was calculated again from the rules.
- **What is new for ERP:** a page that calculates at each opening, three kinds of settings, two keys, and a form that creates several requests. It reads tables that exist: issuance, stock, forecast, Projection, and the requests of P1.
- **Risk 1, the stock (W1):** the page is wrong as long as one FG Warehouse ships outside ERP. So it starts with step 2 of the go-live.
- **Risk 2, new products (W11 to W13):** their number is as good as the Projection. Prodev must check each month.
- **Risk 3, busy months (W2):** two people type them. The panel shows both numbers, and a person must act.
- **Not blocking the design:** OQ1 to OQ4.
- **Open for `ARC`:** the list "For `ARC`" above, the endpoints with the mark "(ARC)" in `ui.md`, and the tier.
- **Next:** `ARC`.

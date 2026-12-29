# Production — reports of output, materials, and oil

Status: requirements Ready on 2026-12-29 (part one of P9 of the Production roadmap), on `feature/production-reports`: no technical design and no code
Owner modules: backend `apps/api/src/modules/application/production/`, contract `packages/shared/src/production/`, frontend `apps/web/src/features/production/` (`ARC` confirms)
Base path: `/api/app/production/report` (`ARC` confirms)
Screens: [ui.md](ui.md)
Plans: none yet

This file reads the data of slices that are not in `staging` yet:

- P1, the production request: branch `feature/production-request`, `docs/modules/production/request/README.md`. "P1 BRn" points to it.
- P2, the material request: branch `feature/production-material-request`, `docs/modules/production/material-request/README.md`. "P2 BRn" points to it.
- P3 with P4, the production result: branch `feature/production-result`, `docs/modules/production/result/README.md`. "P3 BRn" points to it.
- The rework: branch `feature/production-rework`, `docs/modules/production/rework/README.md`. "Rework BRn" points to it.
- P8, the stock adjustment (BA): branch `feature/stock-adjustment-ba`, `docs/modules/warehouse/stock-adjustment/README.md`. "P8 BRn" points to it.
- The go-live plan: branch `feature/production-go-live`, `docs/modules/production/go-live/README.md`. "Go-live BRn" points to it.

"Item-stock-live BRn" points to [item-stock-live](../../warehouse/item-stock-live/README.md).

## Purpose

The slices P1 to P4, P8, and the rework record each production day in ERP. This file adds these records up in three tabs: the output per product, the packaging with its damage, and the oil against the recipe. It also shows the damage per Bagian of production, and it has the lists of the kinds of damage and of the Bagian.

## Problem and impact

- **Problem 1.** The sheet closes on the first day of ERP. Its totals per product, per material, and per month end with it, and ERP has no replacement (W1).
- **Problem 2.** Nobody can add up the kinds of damage. They stand in free notes since 21 December, and P3 has no field for them. So nobody can measure a Bagian by its damage.
- **Problem 3.** Nobody sees which oil is used above its recipe. A form for this comparison exists since October, and nobody fills it.
- **Who has it.** Admin Produksi and the SA, who follow each day. The manager, who reads the totals. Purchasing, who needs the damage from vendors.
- **Outcome.** Each reader opens one page and sees the output, the damage, and the oil of a day, a week, or a month.
- **Success signal.** In the rehearsal of the go-live, the report shows the same output, rework, and rejects per item as the copy of the sheet. Each difference has a cause (Go-live BR10).
- **Go-live rule (user, Q1).** These reports are live on the first day. The stock recap per Warehouse and a daily print come later, in a slice of their own (Q8).
- **Affected modules and data.** `production` (reads requests and results, a new list of kinds), `rbac` (new keys), and P3 (a new entry). No stock changes.

## Codebase findings

Read on 2026-12-29 at `staging` = `0534effa2`. The workbooks are live, so their counts hold for that day only.

### Workbook (DECEMBER 2026)

- **Each report tab is a grid.** `PRODUCTION OUTPUT` and `OUTPUT REWORK` have one row per product and one column per workday. `REJECT PRODUCTION` and `PRODUCTION WAREHOUSE` have the same shape per material. Each has a total of the month. [Certain]
- **The total of the output includes the rework.** `PW110E-GOR` has 3,057 pieces in its day columns, 106 in `OUTPUT REWORK`, and a total of 3,163. [Certain]
- **`REKAP STOCK` splits the month by flow.** One row per material: opening stock, incoming, sent to others from GM, used, adjusted at GP, and oil returned. Then the stock of GM, of GP, and both together. [Certain]
- **No tab has a chart.** [Certain]
- **Rejects are large for some materials.** From 1 to 23 December, atomizers lost 19.1% (1,866 of 9,782), and sprayers 4.4% (P3 findings). [Certain]
- **The team started to write the kind of damage on 21 December.** On 17 to 19 December, none of 37 damage notes names a kind. On 21 and 22 December, 13 of 44 do. [Certain]
- **One line can hold many kinds.** Example: 82 sprayers, of which 34 "isi kurang", 25 "muser", 9 "kotor", 7 "patah leher", and four smaller kinds. The kinds add up to the reject. [Certain]
- **The oil of a month fits its recipe.** From 1 to 22 December, 17 of 25 oils differ by at most 5% from the need of the output. `FO-GOR` has 236,975 ml for a need of 229,386 (+3.3%). [Certain]
- **Eight oils differ more.** Examples are `FO-HOL` +8.3%, `FO-SIG` +18.5%, and `FO-ROM` +17.2%. Most of them are small oils, where one batch of 500 ml counts much. [Certain] for the numbers, [Likely] for the reason

### Other files

- **"LAPORAN PRODUKSI" of October is an empty form.** It has tabs for the output per day, the use per day, the broken materials per kind, and the returned oil. Nobody typed a number in it. [Certain]
- **"LAPORAN PRODUKSI (D)" is a second version of it.** It compares the used material with the recipe, with a tolerance of 5%. It has a list of 19 kinds of damage per department and source. Its logs hold one row, of 13 October. [Certain] So it shows a wish, not a habit. [Likely]
- **Its list of kinds does not fit the notes.** It has "Muser" and "Penyok". It lacks "isi kurang", "patah leher", and "tulisan hilang". [Certain]
- **"Plan Produksi 2026" has one tab per month.** July holds numbers per product and day. November holds none, and December holds one day. [Certain]

### ERP

- **Ringkasan is not the output of a month.** Its column "Masuk" adds each net gain of an item over all Warehouses (`stock-read.shared.ts:408-429`). So it also holds BAs, opname gains, and returned goods. A transfer between two Warehouses adds nothing. [Certain]
- **Ringkasan has no Warehouse filter and no split by flow.** It has a search and a month range only ([item-stock-live ui](../../warehouse/item-stock-live/ui.md), tab Ringkasan). [Certain] So it cannot show GM and GP apart, as `REKAP STOCK` does.
- **The stock lists have no filter for Discontinue.** Daftar filters by Warehouse and condition only. [Certain] So nothing takes the place of `STOCK DISCONTINUE`.
- **Each list exports.** Daftar and Ringkasan have "CSV" and "Print PDF" (item-stock-live BR13). [Certain]
- **P3 leaves this work open.** "Reports over many requests" stand in its "Out of scope". [Certain]
- **ERP calculates the use of packaging.** It is pieces × recipe + rejects (P3 BR10). In December, 182 of 186 lines had this value already (P3 findings). [Certain]
- **The kind of damage has no field.** P3 stores Rusak vendor and Rusak produksi, and a free note per line (P3 BR9). [Certain]
- **Half-made pieces were in no output.** A finish can leave half-made pieces, and a rework with the origin Setengah jadi completes them later (Rework BR26, BR27). [Certain]
- **A rework request has one origin** (Rework BR5). So a report can tell completed half-made pieces from repaired goods. [Certain]
- **A result keeps the production date of its request.** The stock moves at the finish (P3 BR20). A report per production day must read the date of the document (P3 findings). [Certain]

### Practice

- **Actual against standard.** The material usage report of JD Edwards compares the standard units of a work order with the used units. For a completed order it takes the completed quantity, not the ordered one ([Oracle, R31426](https://docs.oracle.com/en/applications/jd-edwards/supply-chain-manufacturing/9.2/eoapm/r31426-material-usage-variances-report.html)).
- **Scrap per cause.** Business Central shows the scrap quantity and percentage per item, per order, and per scrap code ([Microsoft, Production Scrap](https://learn.microsoft.com/en-us/dynamics365/business-central/manufacturing-powerbi-production-scrap)).
- **Two denominators exist.** Business Central divides the scrap by the finished quantity. Dynamics 365 divides the defects by good plus defective pieces ([Microsoft, Production performance](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/analytics/production-performance-power-bi)). So a report must name its own.
- **Produced against demanded.** The production analysis of Odoo has both quantities and a yield percentage ([Odoo 18](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/reporting/production_analysis.html)). The page was read in part only. [Likely]

## Weak points of the request

1. **W1. The first day has no report.** The roadmap puts P9 after the go-live, but the sheet closes on the first day. ERP then has no monthly output, no rework total, no reject total, and no recap per Warehouse.
2. **W2. "Use against recipe" says little about packaging.** ERP calculates that use itself. It differs from the recipe only through rejects, a changed Terpakai (P3 BR11), and a Bahan pengganti.
3. **W3. Oil of one request cannot be compared with its own output.** Leftover mix fills other requests (P3 findings). A comparison per oil and month can work.
4. **W4. The kind of damage is lost after go-live.** The team writes it since 21 December, but P3 has only a free note for it. A day that is typed without it cannot be repaired later.
5. **W5. The production team has not confirmed the readers.** The user named them (Q2). Which tab the team opens each day or sends to its manager is still open (question no. 37).
6. **W6. Two dates give two totals.** A result counts on its production date, and its stock moves at the finish. At the end of a month, the production report and the stock recap can differ.
7. **W7. A past day can change.** A result can be opened again until Gudang FG receives it (P3 BR28). ERP has no period lock (item-stock-live BR19).
8. **W8. "Rusak vendor" names no vendor.** ERP does not know the PO of a broken piece (P3 W8). A report per vendor needs P10.
9. **W9. The FG stock of Gudang Pusat is too high until step 2 of the go-live** (Go-live W3). A stock recap of products repeats this error, so it waits for part two.
10. **W10. The total gets smaller than in the sheet.** The sheet adds the rework to the output. ERP shows it apart (BR5), so readers must know this before the first day.
11. **W11. Two views make more work before the first day.** The user wants both views of the output (Q5). A delay of this slice now delays the go-live (Go-live G7).
12. **W12. The empty 10 ml atomizer can be missing in "Kemasan".** Four SKUs stand for the empty and the finished atomizer (P1 OQ4, P3 W1). They had 7,523 of the 9,782 used atomizers in December. Without an own SKU, nobody can record them. The category then shows 54.9% damage in place of 19.1%.
13. **W13. A KPI gives a reason to type damage as Rusak Vendor.** That damage counts for no Bagian (BR27). ERP cannot see it. The history of the result names each change (P3 BR45), and the page shows both causes side by side.
14. **W14. Some damage belongs to no Bagian.** Lost or broken finished pieces are typed as Rusak Produksi too (P3 BR26). "Prepare" and "step" are not clear yet. The Bagian is mandatory, so this damage would land on Press, Box, or Botol.

## Terms

| Term | Meaning |
|---|---|
| Production date | The date of the request. A result keeps it, also when the finish or the count comes later |
| Rencana | The quantity of a request that started ("Mulai Produksi", P3 BR2) |
| Jadi | New pieces that Gudang FG has received |
| Belum Selesai | Pieces of started requests that Gudang FG has not received yet |
| Setengah Jadi | Pieces that a finish left half-made (Rework BR26) |
| Kurang | Pieces of a finished request that nobody will make any more under this request |
| Rework | Repaired pieces that Gudang FG has received. They were in Jadi before |
| Terpakai, Rusak Vendor, Rusak Produksi | The entries of the result (P3 BR9 to BR11). Terpakai holds the damage too |
| Persen Rusak | (Rusak Vendor + Rusak Produksi) ÷ Terpakai |
| Kebutuhan Resep | The oil that the made pieces need by the recipe of their request |
| Jenis Kerusakan | A kind of damage from the list, for example "Patah leher" |
| Bagian | A part of production that breaks a material, for example Press, Box, or Botol |
| Dikerjakan | The pieces that GP worked on in the finished requests of the range (BR28) |

## Actors and permissions

| Actor | Action | Permission | Scope | Status |
|---|---|---|---|---|
| Admin Produksi, SA, manager, Purchasing | Read the three tabs, download the CSV, print | `production:report:read` (new) | all GP | planned |
| Admin Produksi | Add, rename, activate, and deactivate a Jenis Kerusakan and a Bagian | `production:damage-kind:write` (new) | – | planned |
| Recorder at GP | Choose the Bagian and the kind in the result | `production:result:write` (P3) | own GP | planned (P3) |
| Administrator | Change the limit of BR19 | the settings key of today | – | planned |

`ARC` confirms the key names. The manager and Purchasing need no other production key.

## Scope

In scope:
- The page "Laporan Produksi" with the tabs "Hasil", "Kemasan", and "Bibit". Each has a CSV and a print.
- The lists "Jenis Kerusakan" and "Bagian", and their use in the result form (a change to P3).

Out of scope:
- **The stock recap per Warehouse and flow, and a daily print of one page.** They are part two of P9, after the go-live (Q8).
- **A report per vendor, and claims.** The result does not know the PO of a broken piece (W8). They belong to P10.
- **A KPI per person.** It is a slice of its own after the go-live (Q13). No name of an operator is recorded here.
- **Costs in rupiah.** No recipe or result has a cost.
- **Old months.** The archive of the sheet keeps them (Go-live BR2, BR16).
- **A plan that keeps its first date.** A moved request counts on its new date only (Q7).

## The example week

The examples below use these requests. The report is read on Friday, 5 March 2027, in the evening.

| Request | Product | Jenis | Production date | Quantity | State |
|---|---|---|---|---|---|
| PA | `PP120E-NO1` | Produksi biasa | 2 March | 400 | Output 393, received |
| PB | `A10M-HOL` | Produksi biasa | 2 March | 500 | Output 480, waits for the count |
| PC | `PP120E-NO1` | Produksi biasa | 3 March | 1,000 | Output 600, received, and 400 half-made |
| PF | `A10M-HOL` | Produksi biasa | 3 March | 300 | Started, not finished |
| PG | `PW110E-GOR` | Produksi biasa | 3 March | 200 | Accepted, not started |
| PD | `PP120E-NO1` | Rework, origin Setengah jadi | 5 March | 400 | Output 400, received |
| PE | `PP120E-NO1` | Rework, origin Outlet | 5 March | 53 | Output 50, received, and 3 failed |

`SPRY-G120` is a sprayer of `PP120E-NO1`, one per piece. PA used 415: 393 pieces, 2 Rusak Vendor, and 20 Rusak Produksi. Of the 20, Press broke 12: 7 "Patah leher", 4 "Ganti botol", and 1 "Spray miring". Botol broke 8 "Isi kurang". PC used 1,005: 1,000 pieces, because its half-made pieces have a sprayer, and 5 Rusak Produksi of Press without a kind. PD and PE used none. No other material was damaged.

`FO-NO1` needs 48.8 ml per piece (0.4 × 122 ml). PA used 19,600 ml and PC 49,000 ml. `FO-HOL` needs 3.675 ml per piece of `A10M-HOL` (0.35 × 10.5 ml). PB used 2,100 ml.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Each tab counts a request on its production date (WIB), also when the finish or the count comes later | P3 BR20; P3 findings | service | planned |
| BR2 | "Hasil" has one row per product with a started request in the range. Its numbers are pieces: Rencana, Jadi, Belum Selesai, Setengah Jadi, Kurang, and Rework | user 2026-12-29 (Q1, Q5) | service, page | planned |
| BR3 | Rencana adds the quantity of each started Produksi biasa and Sisa racik. A request that has not started is not in it | user 2026-12-29 (Q7); P3 BR2 | service | planned |
| BR4 | Jadi adds the pieces that Gudang FG received from each Produksi biasa and Sisa racik. It also adds those of a Rework with the origin Setengah jadi, because they were in no output before | user 2026-12-29 (Q6); Rework BR27; ASSUMPTION A1 | service | planned |
| BR5 | Rework adds the pieces that Gudang FG received from each other Rework. They are not in Jadi. Failed pieces, and a Rework that Gudang FG has not received, are in no column | user 2026-12-29 (Q6) | service | planned |
| BR6 | Belum Selesai adds the quantity of a request in "Sedang Diproduksi", and the output of a request in "Menunggu Gudang FG" or "Hitungan Beda". A Rework is not in it | derived from BR3; P3 "Two Warehouses, two times" | service | planned |
| BR7 | For each finished request of BR3, Setengah Jadi is its half-made pieces, and Kurang is its quantity minus its output minus its half-made pieces | P3 BR8; Rework BR26 | service | planned |
| BR8 | Above the table, "Hasil" shows the requests of the range that have not started, with their pieces. Reworks and cancelled requests are not counted. It also shows the pieces in Jadi that come from half-made goods. Each line shows only above 0 | derived from BR3, BR4; ASSUMPTION A2 | service, page | planned |
| BR9 | A user can open a row of "Hasil". It shows each request of the product in the range: production date, number, Jenis, status, and the numbers of BR2. A Rework also shows its failed pieces | user 2026-12-29 (Q5) | page | planned |
| BR10 | "Hasil" has a second view, "Per Tanggal": one row per product with a value, one column per production date with a value, and the total. The user chooses Jadi or Rework. This view takes at most 31 days | user 2026-12-29 (Q5); `PRODUCTION OUTPUT`, `OUTPUT REWORK`; ASSUMPTION A3 | service, page | planned |
| BR11 | "Hasil" and "Kemasan" take a range: Hari Ini, Minggu Ini (Monday to Sunday), Bulan Ini, or two dates of at most 12 months. Bulan Ini is the first choice | user 2026-12-29 (Q5); item-stock-live BR7; ASSUMPTION A3 | contract, page | planned |
| BR12 | "Kemasan" has one row per material that a finished result used: Terpakai, Rusak Vendor, Rusak Produksi, and Persen Rusak. It counts each Jenis. Finished means "Menunggu Gudang FG", "Hitungan Beda", or "Selesai". The cartons of a result count as Terpakai (P3 BR18). Oil stands in "Bibit" only | user 2026-12-29 (Q1, Q4); P3 BR10, BR20 | service, page | planned |
| BR13 | Persen Rusak is (Rusak Vendor + Rusak Produksi) ÷ Terpakai, rounded half-up to one decimal. Without Terpakai it is "–" | user 2026-12-29 (Q4); P3 findings; Dynamics 365 practice | service | planned |
| BR14 | A user can open a row of "Kemasan". It shows the pieces per production date and request, and the damaged pieces per Bagian and Jenis Kerusakan. Rusak Vendor stands apart. Pieces without a kind stand as "Tidak dirinci" | user 2026-12-29 (Q3, Q10, Q14) | service, page | planned |
| BR15 | "Kemasan" has a filter for the category of the material. A component that ERP keeps as a product stands under "Tipe FG". Its total has one line per unit, with its own Persen Rusak | P3 findings (19.1% of all atomizers); ASSUMPTION A5 | service, page | planned |
| BR16 | "Bibit" takes whole months, one to 12. It has one row per oil that a finished result used or needed: Terpakai, Kebutuhan Resep, Selisih, and Persen | user 2026-12-29 (Q4); W3; ASSUMPTION A6 | contract, service, page | planned |
| BR17 | Terpakai adds the typed oil of each finished result, also of a Rework. Kebutuhan Resep adds (output + half-made pieces) × the ml per piece that the request keeps, for each finished Produksi biasa and Sisa racik. A Rework adds no need | P3 BR14, BR50, BR54; P1 BR27 | service | planned |
| BR18 | Selisih is Terpakai minus Kebutuhan Resep. Persen is Selisih ÷ Kebutuhan Resep, rounded half-up to one decimal. Without a need it is "–" | user 2026-12-29 (Q4) | service | planned |
| BR19 | A row of "Bibit" has a mark when its shown Persen is above the limit, too much or too little. Oil without a need has the mark too. The limit is one setting, first 5.0%, from 0.1% to 100.0%. An administrator changes it | user 2026-12-29 (Q9); "LAPORAN PRODUKSI (D)" | service, page, setting | planned |
| BR20 | A user can open a row of "Bibit". It shows each request: the pieces, the need, the used oil, and the recorded leftover, spill, and thrown mix (P3 BR48, BR58) | user 2026-12-29 (Q4); W3 | page | planned |
| BR21 | Each tab shows 25 rows per page. A total counts each row of the search and the filters, not only the page. "Bibit" has no total, because different oils are not added | user 2026-12-29 (Q12) | service, page | planned |
| BR22 | "CSV" and "Print PDF" hold each row of the tab, its view, its range, and its filters, with the totals. The print also shows the range, the time, and the user. The print of "Kemasan" shows the Bagian and the kinds below each row. The CSV of "Per Bagian" has one line per cause, Bagian, kind, and material, and it holds the vendor lines too. The limits of the other reports hold (item-stock BR36) | item-stock-live BR13; item-stock BR36; user 2026-12-29 (Q17) | report endpoints | planned |
| BR23 | A report reads the results as they are now. It keeps no copy and locks no month. When a result is opened again, its materials and oil leave the report until the next finish | W7; P3 BR28; item-stock-live BR19 | service | planned |
| BR24 | The page, each CSV, and each print need the read key of this file. The report covers each GP. Without the key, the menu is hidden and a request answers 403. The number of a request is a link only with the read key of P1 | user 2026-12-29 (Q2); ASSUMPTION A4 | route, page | planned |
| BR25 | A Jenis Kerusakan has a name of 1 to 50 characters, one or both causes (Vendor, Produksi), and the state active or inactive. With the cause Produksi, it proposes one Bagian. A name is unique without regard to capitals and outer spaces | user 2026-12-29 (Q3, Q14); Business Central practice (scrap code) | DB constraint, service, form | planned |
| BR26 | Admin Produksi adds, renames, activates, and deactivates a kind. Nobody deletes one. A new name also shows in old results. An inactive kind cannot be chosen for a new entry, and old entries keep it. Each entry keeps the Bagian that the recorder saved, so a new proposal changes no old entry | user 2026-12-29 (Q11) | service, page | planned |
| BR27 | "Kemasan" has a second view, "Per Bagian": one row per Bagian with its Rusak Produksi and its Persen. The user can open a row to see the kinds and the materials. Each damaged unit counts as one, whatever its unit. Rusak Vendor is not in this view | user 2026-12-29 (Q13, Q14, Q16) | service, page | planned |
| BR28 | The Persen of a Bagian is its Rusak Produksi ÷ Dikerjakan, rounded half-up to one decimal. With Dikerjakan 0 it is "–". Dikerjakan adds output plus half-made pieces of each finished Produksi biasa and Sisa racik, and output plus failed pieces of each finished Rework | user 2026-12-29 (Q16); ASSUMPTION A7 | service | planned |
| BR29 | A Bagian has a name of 1 to 50 characters and the state active or inactive. The first ones are Press, Box, and Botol. BR25 (unique name) and BR26 (add, rename, deactivate, no delete) hold for it too. A Bagian that an active kind proposes cannot be deactivated. Each active Bagian has a row in BR27, also with 0 | user 2026-12-29 (Q15); "LAPORAN PRODUKSI (D)" | DB constraint, service, page, migration | planned |

The rule for the entry itself stands in P3, as BR60 there ("Changes to other slices").

## Acceptance criteria

QA scope: report needed: black box AC1–AC36, white box BR1–BR29. The examples use the example week.

| ID | BR | Given / When / Then | Screen | Test |
|---|---|---|---|---|
| AC1 | BR1 | Given a request with the production date 31 March, finished on 1 April at 08.00. When a reader opens March, then its pieces are in March, and April does not have them | Hasil | service test + QA black box |
| AC2 | BR2 | Given the example week. When a reader opens "Hasil" for 1 to 5 March, then it has two rows, `PP120E-NO1` and `A10M-HOL` | Hasil | service test + QA black box |
| AC3 | BR3, BR4, BR5, BR7 | Given AC2. Then `PP120E-NO1` shows Rencana 1,400, Jadi 1,393, Belum Selesai 0, Setengah Jadi 400, Kurang 7, and Rework 50 | Hasil | service test + QA black box |
| AC4 | BR6, BR7 | Given AC2. Then `A10M-HOL` shows Rencana 800, Jadi 0, Belum Selesai 780, Setengah Jadi 0, Kurang 20, and Rework 0 | Hasil | service test |
| AC5 | BR3 | Given PA has the quantity 400, changed from 500 before its start. Then its Rencana is 400 | Hasil | service test |
| AC6 | BR3 | Given a request of 1,000 for 2 March that moved to 3 March before its start. Then 2 March has none of its pieces, and 3 March has Rencana 1,000 | Hasil | service test |
| AC7 | BR4 | Given only 5 March. Then `PP120E-NO1` shows Rencana 0, Jadi 400, and Rework 50 | Hasil | service test + QA black box |
| AC8 | BR8 | Given AC2. Then the page says that 1 request with 200 pieces has not started, and that 400 of the finished pieces come from half-made goods. For 2 March alone, it shows neither line | Hasil | UI test + QA black box |
| AC9 | BR9 | Given AC2. When the reader opens `PP120E-NO1`, then it shows PA, PC, PD, and PE with their numbers. PD has the Jenis Rework with the origin Setengah jadi | Hasil | UI test |
| AC10 | BR10 | Given AC2. When the reader chooses "Per Tanggal" with Jadi, then `PP120E-NO1` has 393, 600, and 400 on 2, 3, and 5 March. Its total is 1,393. `A10M-HOL` has no row, and 4 March has no column | Hasil, Per Tanggal | service test + QA black box |
| AC11 | BR10 | Given AC10. When the reader chooses Rework, then only `PP120E-NO1` has a row, with 50 on 5 March | Hasil, Per Tanggal | service test |
| AC12 | BR10, BR11 | Given a range of 32 days. When the reader chooses "Per Tanggal", then the page refuses it at the range field. A range over 12 months is refused in each view | Hasil | contract test, UI test |
| AC13 | BR11 | Given Friday, 5 March. When the reader opens the page, then the range is 1 to 31 March. "Minggu Ini" is 1 to 7 March | Hasil, Kemasan | UI test |
| AC14 | BR12, BR13 | Given AC2. When the reader opens "Kemasan", then `SPRY-G120` shows Terpakai 1,420, Rusak Vendor 2, Rusak Produksi 25, and 1.9% | Kemasan | service test + QA black box |
| AC15 | BR12 | Given PF is still running. Then no material of PF is in "Kemasan". The materials of PB are in it, because PB is finished | Kemasan | service test |
| AC16 | BR13 | Given a material with Terpakai 0, because a recorder changed it to 0. Then its Persen Rusak is "–" | Kemasan | service test |
| AC17 | BR14 | Given AC14. When the reader opens `SPRY-G120`, then Press shows 17: Patah leher 7, Ganti botol 4, Spray miring 1, and Tidak dirinci 5. Botol shows Isi kurang 8. Vendor shows Tidak dirinci 2 | Kemasan | service test + QA black box |
| AC18 | BR15 | Given each empty atomizer has its own SKU (W12), and 1,866 of 9,782 used ones in the category ATOMIZER are broken. When the reader filters this category, then the total shows 19.1% | Kemasan | service test |
| AC19 | BR15 | Given materials in Pcs and in Roll. Then the total has one line for Pcs and one for Roll, and nothing adds them | Kemasan | service test |
| AC20 | BR16, BR17, BR18 | Given March with the example week only. When the reader opens "Bibit", then `FO-NO1` shows Terpakai 68,600, Kebutuhan Resep 67,978.4, Selisih 621.6, and 0.9%, without a mark | Bibit | service test + QA black box |
| AC21 | BR17, BR19 | Given AC20. Then `FO-HOL` shows Terpakai 2,100, Kebutuhan Resep 1,764, Selisih 336, and 19.0%, with a mark. PF is not in it | Bibit | service test |
| AC22 | BR19 | Given the numbers of 1 to 22 December: `FO-GOR` 236,975 for a need of 229,386, and `FO-HOL` 31,600 for 29,173. Then `FO-GOR` shows 3.3% without a mark, and `FO-HOL` 8.3% with one. With the limit 10.0%, neither has a mark | Bibit | service test |
| AC23 | BR18, BR19 | Given `FO-FOR` with 225 ml used and no need. Then its Persen is "–", and it has the mark. A shown 5.0% has no mark, and 5.1% and −5.1% have one | Bibit | service test |
| AC24 | BR19 | Given an administrator types the limit 0 or 101. Then it is refused. A user who is not an administrator has no field for it | setting | service test |
| AC25 | BR20 | Given AC20. When the reader opens `FO-NO1`, then PA shows 393 pieces and 19,600 ml, and PC shows 1,000 pieces and 49,000 ml | Bibit | UI test |
| AC26 | BR21 | Given 93 products in a month. Then the first page has 25 rows, and the total counts all 93 | Hasil | service test, UI test |
| AC27 | BR22 | Given AC26 with a search that fits 30 products. When the reader downloads the CSV and prints, then both have 30 rows and their total | Hasil | report test + QA black box |
| AC28 | BR23 | Given PB waits for the count. When the recorder opens it again, then `A10M-HOL` shows Belum Selesai 800 and Kurang 0. The oil and the materials of PB leave the other tabs until the next finish | Hasil, Kemasan, Bibit | service test + QA black box |
| AC29 | BR24 | Given a user of Purchasing with the read key only. Then the three tabs open, no other production menu shows, and the numbers of requests are plain text. Without the key, the page, the CSV, and the print answer 403 | all | service test + QA black box |
| AC30 | BR25 | Given the kind "Patah leher" for Produksi. When Admin Produksi adds " patah LEHER ", then it is refused. A kind without a cause is refused too | Jenis Kerusakan | service test |
| AC31 | BR26 | Given the kind "Muser" is used in a result of January. When Admin Produksi deactivates it, then January still shows "Muser". A new entry cannot choose it. No button deletes it | Jenis Kerusakan, Kemasan | service test + QA black box |
| AC32 | BR26 | Given the kind "Ring mleyot". When Admin Produksi renames it to "Ring meleyot", then the report of the last month shows the new name with the same pieces | Jenis Kerusakan, Kemasan | service test |
| AC33 | BR22 | Given AC14. When the reader prints "Kemasan", then the damage of AC17 stands below `SPRY-G120`. The CSV of "Per Bagian" has six lines: 7, 4, 1, and 5 for Press, 8 for Botol, and 2 for the vendor | Kemasan | report test + QA black box |
| AC34 | BR27, BR28 | Given AC2. When the reader chooses "Per Bagian", then Dikerjakan is 2,326. Press shows 17 and 0.7%, Botol 8 and 0.3%, and Box 0 and 0.0%. The 2 Rusak Vendor are in no row | Kemasan, Per Bagian | service test + QA black box |
| AC35 | BR29 | Given the first three Bagian. When Admin Produksi adds "Racik", then a new entry can choose it. " press" is refused. When no active kind proposes "Box", Admin Produksi can deactivate it. Then a new entry cannot choose it, and old months keep it | Bagian | service test + QA black box |
| AC36 | BR25, BR26 | Given "Patah leher" with Press in results of January. When Admin Produksi lets it propose Botol, then January still counts it for Press, and a new line proposes Botol. A kind for Produksi without a Bagian is refused | Jenis Kerusakan | service test |

## Abuse cases

| ID | Case | Actor and action | Expected | BR | Test |
|---|---|---|---|---|---|
| AB1 | A report without the key | A user calls the CSV address of another user | 403, and no row | BR24 | service test |
| AB2 | A formula in a name | A kind or a material has a name that starts with `=` | The CSV cell is escaped (S18) | BR22 | report test |
| AB3 | A very long range | A request asks for 10 years | Refused above 12 months | BR11, BR16 | contract test |
| AB4 | A result changes during a print | The recorder opens PB again while a reader prints | The print has one state of the data, with its time | BR22, BR23 | service test |
| AB5 | Two people add the same kind | Two tabs save "Penyok" at once | One is saved, and the other gets the message of BR25 | BR25 | service test |
| AB6 | A changed limit hides a loss | An administrator sets the limit to 100% | The change stands in the activity log with the old and new value | BR19 | service test |
| AB7 | Damage moved to the vendor | A recorder types damage of Press as Rusak Vendor to improve the KPI | ERP accepts it. The history names the user and the change, and "Per Bahan" shows both causes | BR27, P3 BR45 | QA black box |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact; user 2026-12-29 |
| C2 | Actors, permissions, scope | Clear | user Q2, Q11; A4 |
| C3 | Scope and non-goals | Clear | user Q1, Q8 |
| C4 | Rules and examples | Clear | BR1–BR29, AC1–AC36 |
| C5 | Data, lifecycle, delete strategy | Clear | BR23 (no copy), BR26 (no delete) |
| C6 | States and transitions | Clear | BR6, BR12 (states of P3); BR26 (active, inactive) |
| C7 | UX flow and list mode | Clear | user Q5, Q10, Q12, Q16; [ui.md](ui.md) |
| C8 | Edge, failure, and abuse cases | Clear | BR1, BR4, BR23, AB1–AB7 |
| C9 | Integrations and background work | N/A | No queue, no sheet, no integration. Each report is a direct read |
| C10 | Non-functional, privacy, compliance | Clear | item-stock BR36 (50,000 rows, rate limit, activity log). No personal data, and no name of an operator (Q13) |
| C11 | Impact on modules and the contract | Clear | Changes to other slices; For `ARC` |
| C12 | Terminology | Clear | Terms |
| C13 | Completion signal | Clear | AC1–AC36; the rehearsal of the go-live |

## Clarifications

### Session 2026-12-29

- Q1: Which reports must exist on the first day? → A: the output per product, and the materials with their damage (user) → BR2, BR12
- Q2: Who reads them? → A: Admin Produksi and the SA, the manager, and Purchasing (user) → BR24
- Q3: Does the result record the kind of damage? → A: optional, from a list (user) → BR14, BR25, P3 BR60
- Q4: Does ERP compare the use with the recipe, as "LAPORAN PRODUKSI (D)"? → A: the percentage of damage for packaging, and the oil per month against the recipe (user) → BR13, BR16 to BR18
- Q5: Which form has the output report? → A: both views, with a switch (user) → BR2, BR10
- Q6: Is the rework in the total? → A: apart from the total (user) → BR4, BR5
- Q7: Which plan is compared? → A: the plan when the production starts (user) → BR3
- Q8: When are the stock recap per Warehouse and the daily print discussed? → A: later, as a slice of their own (user) → Scope
- Q9: Does an oil far from its recipe get a mark? → A: yes, above 5% (user) → BR19
- Q10: Does the material report also need a view per date? → A: no, the total per material is enough (user) → BR12, BR14
- Q11: Who changes the list of kinds? → A: Admin Produksi (user) → BR26
- Q12: How do the reports load? → A: 25 per page (user) → BR21
- Q13: Is the KPI per Bagian or per person? The user asked for the Bagian, as data for the KPI of the operators. → A: per Bagian first, per person later (user) → BR27, Scope
- Q14: What must the recorder fill in for Rusak Produksi? → A: the Bagian. The kind stays optional (user) → BR14, BR25, P3 BR60
- Q15: Are Press, Box, and Botol all of them? → A: these three first, and more can be added (user) → BR29
- Q16: Which numbers has the KPI? → A: the pieces and a percentage (user) → BR28
- Q17: Do the kinds stand in the CSV and the print? → A: yes, the manager can need them (user) → BR22
- Q18: Are the assumptions A1 to A6 right? → A: yes (user)

Assumptions. The user agreed with A1 to A6 on 2026-12-29:

- ASSUMPTION A1: pieces that a rework completes from half-made goods count as Jadi, on the day of that rework. The answer to Q6 speaks of goods that were counted before, and these were not.
- ASSUMPTION A2: the page names the requests that have not started, because Rencana leaves them out.
- ASSUMPTION A3: the first range is Bulan Ini. A range has at most 12 months, and the view "Per Tanggal" at most 31 days.
- ASSUMPTION A4: one read key opens all three tabs, for each reader.
- ASSUMPTION A5: Persen Rusak counts both causes together. The two columns still show them apart.
- ASSUMPTION A6: "Bibit" takes whole months only, because a leftover moves from one day to the next.
- ASSUMPTION A7: Dikerjakan is one number for each Bagian, also when a product does not pass a Bagian. A rework that changes only the box counts for Press too, so Press looks better than it is. The percentage compares a Bagian with its own past, not with another Bagian.

## Open questions

- **OQ1 (production team, new no. 49).** Which kinds does the first list have, and which Bagian does each propose? Is there a Bagian for mixing, for preparing, and for lost finished pieces (W14)? What do "step" (18 shrink wraps) and "rusak prepare" mean? The proposal comes from the notes and from "LAPORAN PRODUKSI (D)". — blocks: the rehearsal of the go-live, not the design
- **OQ2 (production team, no. 37).** Which tab does the team open each day or send to its manager? — blocks: part two of P9 only
- **OQ3 (user).** Which accounts get the read key as "manager"? The names stay outside the repo. — blocks: nothing before the "go"

## Changes to other slices

These documents are Ready on their own branches. They change only after the user agrees.

- **P3, new BR60.** The recorder splits each Rusak Produksi into lines: a Bagian, an optional kind, and a quantity above 0 with the decimals of the Rusak field. A chosen kind proposes its Bagian, and the recorder can change it. At "Selesai Produksi", the lines add up to exactly this number. The recorder can also split a Rusak Vendor by kind. Its lines have no Bagian and are at most this number. The form offers only active entries of the same cause.
- **P3, AC69.** Given PA with 20 Rusak Produksi. When the recorder types Press 12 and Botol 8, then the finish passes. When the recorder chooses "Patah leher" for 7, then this line gets Press by itself. When the recorder chooses "Penyok" for a box, which proposes Press, then the recorder can change this line to Box.
- **P3, AC70.** Given the same 20. When the lines add up to 19 or 21, then a save passes, and "Selesai Produksi" is refused at the lines.
- **P3, AC71.** Given 16 Rusak Vendor. When the recorder types 10 "Tulisan hilang", then the finish passes, and 6 stay "Tidak dirinci". With 17, it is refused. An inactive kind is not offered.
- **P3, BR9 and BR19.** BR9 points to BR60. BR19 also needs the complete lines of BR60 for a finish. The P3 examples that finish with Rusak Produksi name a Bagian in their Given.
- **Rework, `ui.md`.** The result form of a rework and its side panel have Rusak fields. They get the same lines.
- **P3, "Out of scope".** "Reports over many requests" stand in this file now.
- **P3, `ui.md`.** The Rusak fields of the result form get the lines of BR60. The result shows them.
- **A KPI per person.** A new row in `docs/prd/README.md` with the status `idea`.
- **Go-live, the go-live release and G7.** This slice belongs to the release, so it needs its own QA report with PASS.
- **Go-live, "Out of scope".** Only the stock recap per Warehouse and the daily print come later.
- **Go-live, the tab map.** `PRODUCTION OUTPUT` and `OUTPUT REWORK` have their place in "Hasil", and `REJECT PRODUCTION` in "Kemasan". The column "Masuk" of Ringkasan is not the output, because it also holds BAs, opname gains, and returned goods.
- **Go-live, a new step before the rehearsal.** Admin Produksi fills the lists of kinds and Bagian (OQ1).
- **Go-live, the keys of the first day.** The read key for four readers, and the key for the list of kinds.
- **Part two of P9.** A new row in `docs/prd/README.md` with the status `idea`.

## For `ARC`

- **One state of the data.** A page, its total, and its detail read in one snapshot (L389).
- **The reads.** They go by production date, not by movement. A year has about 3,000 requests, from 47 finished requests on 5 days in December.
- **The kinds in the result.** They hang on a line and a cause of the result. A reopening keeps them (P3 BR28). The recorder reads the active kinds without the key of BR26.
- **The unique name** of BR25 needs a constraint on a normalized name.
- **The limit of BR19** is one setting. Say where the settings of today keep such a number.
- **The print of "Per Tanggal"** can have 31 columns and the total. It needs A4 landscape and one line per number (L097).
- **Module index.** Add this file to `docs/modules/README.md`.

## Ready

Ready: 2026-12-29, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7).

SA hand-off (2026-12-29, holder Epheyy, SA executor Claude Code in this session):
- **Self-review SA:** pass. 29 rules, 36 examples, and 7 abuse cases. Each user answer (Q1–Q18) is in the docs. Each AC with a screen stands in `ui.md`. The permission matrix has no empty cell. The user agreed with A1 to A6, saw A7, and did not change it. The repo check scripts did not run, because Bun is not installed here.
- **What is new for ERP:** a report over many production requests, with a detail per request. Two lists, for the kinds of damage and for the Bagian. Two new permission keys and one setting. No stock changes.
- **Read first:** "The example week" and BR3 to BR7. They say what counts as Jadi, and why completed half-made pieces are in it.
- **Design it with P3.** The entry of P3 BR60 is a part of the result form. A day that is typed without it has no kind and no Bagian later (W4).
- **Risk 1, the go-live:** this slice must be live on the first day, so a delay here delays the go-live (W11).
- **Risk 2, the empty atomizer:** without an own SKU, 7,523 of 9,782 used atomizers are missing in "Kemasan" (W12, P1 OQ4). The choice must come before the item release.
- **Risk 3, the KPI:** ERP cannot see damage of production that is typed as Rusak Vendor (W13, AB7).
- **Risk 4, the lists:** the production team must answer OQ1 before the rehearsal (W14).
- **Seen by the user:** Purchasing also sees the KPI, because one key opens all three tabs (A4).
- **Not blocking the design:** OQ1 to OQ3.
- **Open for `ARC`:** the list "For `ARC`" above, the endpoints with the mark "(ARC)" in `ui.md`, the route, folder, and key names, and the tier.
- **Next:** `ARC`.

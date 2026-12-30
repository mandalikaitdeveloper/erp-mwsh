# Stock recap per Warehouse and flow

Status: requirements Ready on 2026-12-30 (part two of P9 of the Production roadmap), on `feature/stock-recap`: no technical design and no code
Owner modules: backend `apps/api/src/modules/application/warehouse/stock/`, contract `packages/shared/src/warehouse/stock/`, frontend `apps/web/src/features/warehouse/stock/` (`ARC` confirms)
Base path: `/api/app/warehouse/stock` (existing)
Plans: none yet

This file changes two stock screens that are in `staging`. It does not repeat their rules:

- "Live BRn" points to [item-stock-live](../item-stock-live/README.md).
- "Item-stock BRn" points to [item-stock](../item-stock/README.md).
- "Transfer BRn" points to [transfer](../transfer/README.md), and "Lot BRn" to [lot-release](../../qc/lot-release/README.md).

Four documents that are not in `staging` yet add new kinds of stock movements:

- P2, the material request: branch `feature/production-material-request`, `docs/modules/production/material-request/README.md`.
- P3, the production result: branch `feature/production-result`, `docs/modules/production/result/README.md`.
- The rework: branch `feature/production-rework`, `docs/modules/production/rework/README.md`.
- P8, the stock adjustment (BA): branch `feature/stock-adjustment-ba`, `docs/modules/warehouse/stock-adjustment/README.md`.

## Purpose

Ringkasan shows the stock of a month: opening, in, out, and closing.
Today it adds all Warehouses, and nobody sees where a number comes from.
This file adds a filter for one Warehouse, and a detail per flow: from a vendor, to production, back from production, and so on.
It also adds a filter for the status of an item, for example Discontinue.

## Problem and impact

- **Problem 1.** The tab `REKAP STOCK` shows Gudang Manukan (GM) and Gudang Produksi (GP) apart, with the flows of the month. It closes on the first day of ERP. No screen of ERP takes its place.
- **Problem 2.** "Masuk" and "Keluar" of Ringkasan are one number each. A user must open the Kartu Stok of each item to learn why they are high.
- **Problem 3.** The old materials stand in a list that someone types by hand. Its numbers are out of date.
- **Who has it.** Not confirmed yet (OQ1). Probably Admin Produksi, the staff of GM, and Purchasing.
- **Outcome.** A reader chooses a Warehouse and a month, and sees the flows of each item there. A reader sees the live stock of all discontinued items in one list.
- **Success signal.** For a month after the go-live, the closing stock of each item in the recap of GM and GP equals Daftar. Each posting stands in exactly one flow.
- **Timing (user, 2026-12-29).** It comes after the go-live of production. It needs no slice of production, so it can also be built earlier.
- **Affected modules and data.** `warehouse/stock`: the reads and the reports of Daftar and Ringkasan. Read only: the stock movements and their documents.

## Codebase findings

Read on 2026-12-30 at `staging` = `c1a997f0f`. The workbook is live, so its counts hold for that time only.

### Workbook

- **`REKAP STOCK` has one row per material.** It has 440 rows. Its columns are the opening stock, "INCOMING", "SEND TO OTHERS FROM GK", "PRODUCTION", "GOOD ISSUE PRODUCT FROM GP", "RETUR FRAGRANCE OIL", and three closing numbers: GM, GP, and both. [Certain]
- **Not each flow is used by each item.** In December, 122 materials came from a vendor, and 177 went to GP. 68 went from GM to others, and 92 went out of GP by a BA. 26 oils came back. 213 materials had no movement, and 45 of them have no stock either. [Certain]
- **Its formula depends on other tabs.** Four materials show an error, and two are below 0 at GP. [Certain]
- **Each flow of the sheet has a flow in this file.** The table shows the pairs. `SEND TO OTHERS` holds samples for QC in 51 of 54 lines (P8 findings), and ERP books them with a BA. [Certain]

| Column of `REKAP STOCK` | Flow | Text in the detail |
|---|---|---|
| "INCOMING" | Vendor | "Dari vendor" |
| "PRODUCTION" | Transfer (P2) | "Dikirim ke Gudang Produksi" |
| "RETUR FRAGRANCE OIL" | Transfer (P2) | "Bibit kembali dari Gudang Produksi" |
| "SEND TO OTHERS FROM GK", "GOOD ISSUE PRODUCT FROM GP" | Berita acara (P8) | "Berita acara" |

- **It is also a lookup.** The block `PRE-PLAN` of `JADWAL PRODUKSI` reads its stock of GM and GP. [Certain] Daftar shows both numbers live, side by side.
- **`STOCK DISCONTINUE` is an old picture.** Its numbers are typed. Of 24 codes, 12 differ from the stock of today, and 10 are not in `REKAP STOCK`. `TS110E-GOR` has 4,049 there and 15,822 in the recap. [Certain]
- **The daily tabs are not printed.** The team keeps a PDF, because it reuses the tabs (P1 Q15). [Likely] `PRODUCTION REPORT PG2` is an empty form of October 2025. [Certain]

### ERP

- **Ringkasan adds all live Warehouses.** It nets each posting per item, so a transfer between two Warehouses adds nothing (`stock-read.shared.ts:403-429`; Live BR15). It has a search and a month range only. [Certain]
- **Daftar has the live stock per Warehouse.** It has one column per Warehouse, and a filter for "Lokasi" and "Kondisi". It has no filter for the status. [Certain]
- **A posting can be traced to its document.** A transfer, an opname, a condition document, an outlet return, a disposal, and a sales import stand on the movement. A document of QC keeps the posting group of its movement instead, for example `QCHandover`. [Certain] "Adjust" and "Saldo Awal" name no document.
- **Goods from a vendor pass QC.** `Terima Fisik` posts them into Gudang QC. The `Penyerahan` moves them to GM or Gudang Pusat (Lot BR1, BR17). So the stock of GM rises at the `Penyerahan`. [Certain] QC takes its samples out of Gudang QC, but for an old direct lot out of its destination (`goods-issue.shared.ts:196`). [Certain]
- **Goods come back from an outlet by a transfer.** A new "Terima Retur Outlet" is refused since S7f (item-stock BR78, BR83). [Certain]
- **A transfer has two postings.** The send moves the goods to "Dalam Perjalanan", and the receipt moves them to the destination (Transfer BR10, BR14). [Certain]
- **Both screens are one component.** "Stok Raw Material" and "Stok Finish Goods" share the code of Daftar and Ringkasan. [Certain]
- **GP also holds items of the type FG.** After the item release, 17 materials have the type FG, for example `BUK-P` and the atomizers of 10 ml (go-live plan). So their recap stands in "Stok Finish Goods". [Certain] for 15 of them.

### Practice

- **Each row of the ledger names its document.** The stock ledger of ERPNext links each row to the document of its transaction ([stock ledger](https://docs.frappe.io/erpnext/stock-ledger.md)). In ERP, a posting can be traced to its document too, so the flow needs no new entry.
- **A period report is opening plus in minus out.** Live has the sources for ERPNext and SAP.

### Recommendation

Keep one tab. Add the Warehouse to its filters, and read the flow from the document of each posting. Show the flows only when a user opens a row, so the table stays narrow.

## Weak points of the request

1. **W1. A movement without its document can never be sorted later.** The recap reads the movements from the first day of ERP, also when someone builds it months later. So P2, P3, P8, and the rework must store the link from their first posting. `ARC` must know this before their design. The link can stand on the movement or on the document.
2. **W2. The rows of the Warehouses do not add up to "Semua Gudang".** A transfer counts at both Warehouses, but not in the sum of all. The opening and closing numbers do add up, together with Gudang QC and "Dalam Perjalanan".
3. **W3. Nobody knows yet who reads the recap.** The question no. 37 is open. The user decided to write the rules now, and to change them when the answer differs (Q4).
4. **W4. The recap of Gudang Pusat is wrong at first.** Until step 2 of the go-live, ERP has no shipments of Gudang Pusat (Go-live W3). Its closing stock is then too high, as on each other stock screen.
5. **W5. Two reports can differ at the end of a month.** The recap counts at the time of the posting. The production report counts on the production date (Report W6).
6. **W6. An old code can stay "Active".** The filter reads the status of the item. The production team still has to say which 57 old materials are no longer used (question no. 47).

## Terms

| Term | Meaning |
|---|---|
| GM, GP | Gudang Manukan (materials), Gudang Produksi |
| Aliran | The reason of a posting, read from its document. In this file: flow |
| Semua Gudang | All live Warehouses together, also Gudang QC and "Dalam Perjalanan". This is Ringkasan as it is today |
| Zero row | An item without a balance and without a movement at the chosen Warehouse in the range |

| Flow | Postings | Text in the detail |
|---|---|---|
| Vendor | `Terima Fisik`, a count or a decision of QC, the `Penyerahan`, and a receipt without QC | "Dari vendor" |
| QC | A sample, a goods issue, or a loan of QC, and its return | "Diambil QC", "Dikembalikan QC" |
| Transfer | A transfer between two Warehouses or with an outlet, an old "Terima Retur Outlet", a material request (P2), and the return of oil (P2) | "Dikirim ke {tempat}", "Diterima dari {tempat}", "Bibit kembali dari {tempat}", "Bibit kembali ke {tempat}", "Selisih transfer" |
| Produksi | The used materials, cartons, and source pieces of a result, and the counted output (P3, rework) | "Dipakai produksi", "Hasil produksi" |
| Berita acara | A BA (P8) | "Berita acara" |
| Opname | The difference of an opname | "Selisih opname" |
| Pemusnahan | A disposal | "Dimusnahkan" |
| Lainnya | "Adjust", "Saldo Awal", and each posting without one of these documents | "Adjust, saldo awal, dan lainnya" |

"{tempat}" is the other Warehouse or outlet in the document. It is never "Dalam Perjalanan".

## Actors and permissions

No key is new.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Reader of materials | See Daftar and Ringkasan of "Stok Raw Material", with the filters, the flows, and the reports | `warehouse:item-stock:rm:read` (exists) | each Warehouse, as today (Live BR18) | planned |
| Reader of products | The same for "Stok Finish Goods" | `warehouse:item-stock:fg:read` (exists) | each Warehouse, as today | planned |

## Scope

In scope:

- A filter for one Warehouse in Ringkasan.
- A detail per flow for each row of Ringkasan, and the flows in its CSV.
- A filter for the item status in Daftar and Ringkasan.

Out of scope:

- **A print of one production day.** The plan stands on the screen, and "Laporan Produksi" already prints the results of today (Q2; Report BR11, BR22).
- **The date of the last movement of an item** (Q3).
- **A value in money, and a stock of an outlet.**
- **A table with all flows as columns** (Q1). The CSV has them.
- **A lock of a month.** Live BR19 stays.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Ringkasan has the filter "Gudang". The first choice is "Semua Gudang", which works as today (Live BR7, BR15). The other choices are the STANDARD Warehouses, as in the filter "Lokasi" of Daftar | user 2026-12-30 (Q1); user 2026-12-30 (A2) | contract, service, page | planned |
| BR2 | With one Warehouse, each number counts only its movements and its balance. Masuk and Keluar net each posting inside this Warehouse. So a transfer is Keluar at the source and Masuk at the destination | user 2026-12-30 (Q1); Live BR15 | service | planned |
| BR3 | Each row holds Saldo Awal + Masuk − Keluar = Saldo Akhir, also with one Warehouse. Tersedia is the available stock of that Warehouse, and it shows only for a range that ends in this month, as today | Live BR7, BR9 | service | planned |
| BR4 | Each posting that changes a number belongs to exactly one flow. Its document decides it (Terms). A reversal stays in the flow of its document, in the other column. A posting without a known document belongs to "Lainnya" | user 2026-12-30 (Q1); ERPNext practice; user 2026-12-30 (A7) | service | planned |
| BR5 | A user can open a row of Ringkasan. It shows each flow with a value, with its Masuk and its Keluar. A transfer names the other Warehouse or outlet. The flows add up to Masuk and Keluar of the row | user 2026-12-30 (Q1) | service, page | planned |
| BR6 | In "Semua Gudang", the flows count as its numbers do. Goods from a vendor count at `Terima Fisik`. A transfer between two Warehouses has no flow, and a lost quantity is "Selisih transfer". Goods for an outlet leave when the outlet receives them | derived from BR4 and Live BR15; Lot BR1; Transfer BR17 | service | planned |
| BR7 | Daftar and Ringkasan have the filter "Status": "Semua Status", "Active", "New Launching", and "Discontinue". It reads the status of the item now, also for a past month. "Semua Status" is the first choice | user 2026-12-30 (Q3) | contract, service, page | planned |
| BR8 | With one Warehouse, Ringkasan leaves out the zero rows. The switch "Tampilkan baris nol" shows them. In "Semua Gudang", each row stays as today, and the switch is hidden | derived from 45 empty rows of 440; user 2026-12-30 (A3) | contract, service, page | planned |
| BR9 | The CSV of Ringkasan has the visible columns, and after them Masuk and Keluar of each flow. It adds all transfers in one flow. The print has the table without the flows. Both name the Warehouse, the status, and the range. The limits of item-stock BR36 hold | user 2026-12-30 (Q1); item-stock BR36; user 2026-12-30 (A4, A5) | report endpoints | planned |
| BR10 | The SKU of a row opens the Kartu Stok with the chosen Warehouse, GOOD, and the same range. In "Semua Gudang" it works as today | derived from Q1; Live BR16 | page | planned |

## Acceptance criteria

The server date is 30 December 2026 (WIB). GM, GP, and Gudang Pusat are STANDARD Warehouses. F1 holds `warehouse:item-stock:rm:read`. The range is December 2026.
The numbers of `FO-GOR` come from the workbook. It has the status Active.

| `FO-GOR` in December | GM | GP |
|---|---|---|
| Saldo Awal | 201,750 | 0 |
| `Penyerahan` from QC, received at QC in December too | 1,000,000 | – |
| Material requests, GM to GP | −295,500 | 295,500 |
| Used by production results | – | −261,900 |
| Oil returned, GP to GM | 21,600 | −21,600 |
| Saldo Akhir | 927,850 | 12,000 |

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR2, BR3 | Given the table, when F1 chooses GM, then `FO-GOR` shows Saldo Awal 201,750, Masuk 1,021,600, Keluar 295,500, and Saldo Akhir 927,850. For GP it shows 0, 295,500, 283,500, and 12,000 | Ringkasan | service test + QA black box |
| AC2 | BR1, BR2 | Given the table, when F1 opens the page without a choice, then "Semua Gudang" shows 201,750, 1,000,000, 261,900, and 939,850. Masuk of GM and GP together is 1,317,100, and this is correct | Ringkasan | service test |
| AC3 | BR4, BR5 | Given AC1 with GM, when F1 opens the row, then it shows three flows and no other. "Dari vendor" has Masuk 1,000,000. "Bibit kembali dari Gudang Produksi" has Masuk 21,600. "Dikirim ke Gudang Produksi" has Keluar 295,500 | Ringkasan | service test + QA black box |
| AC4 | BR4, BR5 | Given AC1 with GP, when F1 opens the row, then "Diterima dari Gudang Manukan" has Masuk 295,500. "Dipakai produksi" has Keluar 261,900. "Bibit kembali ke Gudang Manukan" has Keluar 21,600 | Ringkasan | service test |
| AC5 | BR4 | Given a `Penyerahan` of 5,000 `FO-HOL` to GM on 3 December. When QC reverses it on 4 December, then "Dari vendor" of GM has Masuk 5,000 and Keluar 5,000 | Ringkasan | service test |
| AC6 | BR4 | Given a "Saldo Awal" of 40 for one item at GM, and later an "Adjust" of 5 in, both from before P8. Then "Adjust, saldo awal, dan lainnya" has Masuk 45 | Ringkasan | service test |
| AC7 | BR4, BR6 | Given a transfer of 100 from GM to GP. When 98 arrive and 2 are lost, then GM has Keluar 100, and GP has Masuk 98. In "Semua Gudang", "Selisih transfer" has Keluar 2 | Ringkasan | service test |
| AC8 | BR4 | Given 10 GOOD of an FG at Gudang Pusat. When 2 become REJECT, then its row for Gudang Pusat has Masuk 0, Keluar 0, and no flow | Ringkasan | service test |
| AC9 | BR7 | Given `PB100E-ICO` with the status Discontinue and 750 at GM. When F1 chooses "Discontinue", then Daftar and Ringkasan show it and not `FO-GOR`. When an editor sets it to Active, then it leaves both lists, also for November | Daftar, Ringkasan | route test + QA black box |
| AC10 | BR8 | Given an RM item without a balance and a movement at GP. When F1 chooses GP, then it is not in the table and not in the count. With "Tampilkan baris nol" it shows 0 in each column. In "Semua Gudang" it always shows | Ringkasan | service test |
| AC11 | BR9 | Given AC1 with GM, when F1 exports the CSV, then `FO-GOR` has "Vendor Masuk" 1,000,000, "Transfer Masuk" 21,600, and "Transfer Keluar" 295,500. The file names GM, "Semua Status", and December 2026. The print has no flow | Ringkasan reports | route test + QA black box |
| AC12 | BR10 | Given AC1 with GP, when F1 opens the SKU, then the Kartu Stok shows GP, GOOD, and December 2026 | Kartu Stok | UI test |
| AC13 | BR1, BR7 | Given a user without `warehouse:item-stock:rm:read`, when the user asks for the recap of materials with a Warehouse, then the answer is 403. F1 with the Warehouse scope of GP only can still choose GM (Live BR18) | – | route test |
| AC14 | BR4 | Given `SPRY-G120` at GM in December: 16,000 from QC, 12,495 sent to GP, and a BA of 5 for a sample. Then it shows 0, 16,000, 12,500, and 3,500. "Dikirim ke Gudang Produksi" has 12,495, and "Berita acara" has Keluar 5 | Ringkasan | service test |
| AC15 | BR4 | Given one posting of each kind at Gudang Pusat: a counted output of 373, an opname with 2 more, and a disposal of 1. Then "Hasil produksi" has Masuk 373, "Selisih opname" Masuk 2, and "Dimusnahkan" Keluar 1 | Ringkasan | service test |
| AC16 | BR4, BR6 | Given QC takes 5 pieces out of Gudang QC as a sample. Then "Semua Gudang" shows "Diambil QC" with Keluar 5, and GM shows nothing of it | Ringkasan | service test |

QA scope: report needed: black box AC1–AC16, white box BR1–BR10.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Unknown place | The query names a Warehouse in Trash, Gudang QC, an outlet, or an unknown slug | 404, as in the Kartu Stok (Live BR18); no number of it is in the answer | BR1, S09 | route test | planned |
| AB2 | Unbounded read | A range above 12 months, or a page size above the limit | 422; no query runs | Live AB5, S18 | route test | planned |
| AB3 | Forged status | A status that is not in the list | 422 | BR7 | contract test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact. The readers are OQ1 |
| C2 | Actors, permissions, scope | Clear | no new key; Live BR18 |
| C3 | Scope and non-goals | Clear | user Q1 to Q3 |
| C4 | Rules and examples | Clear | BR1–BR10, AC1–AC16 |
| C5 | Data, lifecycle, delete strategy | Clear | no new data. A movement is never deleted |
| C6 | States and transitions | N/A | a read only |
| C7 | UX flow and list mode | Clear | [ui.md](ui.md). Both lists stay paged, 25 per page (item-stock BR33) |
| C8 | Edge, failure, and abuse cases | Clear | BR6, BR8, AC5 to AC8, AC16, AB1–AB3 |
| C9 | Integrations and background work | N/A | no job and no file, except the reports of today |
| C10 | Non-functional, privacy, compliance | Clear | ranges of at most 12 months, 50,000 rows per report. No personal data |
| C11 | Impact on modules and the contract | Clear | Changes to other slices; For `ARC` |
| C12 | Terminology | Clear | Terms |
| C13 | Completion signal | Clear | AC1–AC16 |

## Clarifications

### Session 2026-12-30

- Q1: How detailed is the recap? → A: a filter for one Warehouse, and the flows show when a row is opened. The CSV has them as columns (user) → BR1 to BR6, BR9
- Q2: Which daily print is still missing? → A: none. The plan stands on the screen, and "Laporan Produksi" prints the results of today (user) → Out of scope
- Q3: What must be visible of discontinued items? → A: a filter for the status in both lists (user) → BR7
- Q4: Does this file wait for the answer to question no. 37? → A: no. The user decides now, and the rules change when the answer differs (user) → W3, OQ1

The user confirmed these assumptions at the Ready stop:

- A1: Both stock screens get the filters and the flows, because GP also holds items of the type FG.
- A2: The filter "Gudang" has no Gudang QC and no "Dalam Perjalanan", as in Daftar.
- A3: With one Warehouse, the zero rows are hidden first.
- A4: The CSV adds all transfers in two columns. It does not name the other Warehouse.
- A5: The print has no flows, because they do not fit on the page.
- A6: The readers are the holders of the two read keys of today. No key is new.
- A7: "Adjust", "Saldo Awal", and each posting without a document stand together in "Lainnya".
- A8: The recap of Gudang Pusat has no hint until step 2 of the go-live, as the other stock screens (W4).

## Open questions

- **OQ1 (production team, no. 37).** Which tab does the team open each day or send to its manager? — blocks: nothing. The answer can change the flows that a reader needs

## Changes to other slices

The `SA` makes these changes on the branch of each slice, with the approval of the user.

- **P2 and the rework, "For `ARC`".** Each posting can be traced to its material request, its oil return, or its rework. P3 and P8 already have this point in their list "For `ARC`".
- **The production report.** Its "Out of scope" and its OQ2 point to this file. Its row in `docs/prd/README.md` for part two goes away, because this branch has the row.
- **The go-live plan.** The tab map points to this file. No daily print follows.

## For `ARC`

- **Decide the link first (W1).** Before P2, P3, P8, and the rework post their first movement, each posting needs a link. Either the movement names the document, or the document keeps the posting group, as QC does. The reason of a movement is a text, and a text is not enough for BR4.
- **One table of flows.** Put the mapping of document to flow in one place, and use it for the page, the CSV, and later for Kartu Stok.
- **The query of Ringkasan** nets per posting group and item (`readItemStockRange`). With a Warehouse it needs the same net inside that Warehouse. The invariant check of `readSummaryRows` must hold there too.
- **The `Penyerahan`** has two movements in one posting: Gudang QC and the destination. For GM only the second one counts. So "Dari vendor" reads the QC document and not a transfer.
- **The visible columns** decide the columns of a report (item-stock BR36). The flows of the CSV are an exception (BR9).
- **The old menu entries** "Summary Stok FG" and "Summary Stok RM" do not change (Live, non-goals).
- **The module index.** `docs/modules/README.md` belongs to `ARC` (`docs/team.md`). Add the link to this file in the `warehouse` row.

## Ready

Ready: 2026-12-30, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7). A1 to A8 are confirmed.

SA hand-off (2026-12-30, holder Epheyy, SA executor Claude Code in this session):
- **Self-review SA:** pass. 10 rules, 16 examples, and 3 abuse cases. Each user answer (Q1–Q4) is in the docs. Each AC with a screen stands in `ui.md`. The permission matrix has no empty cell. The repo check scripts did not run, because Bun is not installed here.
- **The numbers:** AC1 to AC4 and AC14 use the workbook of December. They were calculated again and match `REKAP STOCK`.
- **What is new for ERP:** a flow for each posting, read from its document. No new entry, no new key, and no new table is needed for the recap itself.
- **Risk 1, the link (W1):** it must exist before the first posting of P2, P3, P8, and the rework, long before someone builds this file.
- **Risk 2, the readers (OQ1):** nobody has confirmed who reads the recap. The answer to question no. 37 can change the flows.
- **Not blocking the design:** OQ1.
- **Open for `ARC`:** the list "For `ARC`" above, the endpoints with the mark "(ARC)" in `ui.md`, and the tier.
- **Next:** `ARC`.

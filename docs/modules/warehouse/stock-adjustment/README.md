# Warehouse — stock adjustment with a Berita Acara

Status: Ready, 2026-12-22 (P8 of the Production roadmap), on `feature/stock-adjustment-ba`: requirements and `ui.md` only, no design and no code
Owner modules: backend `apps/api/src/modules/application/warehouse/stock/`, contract `packages/shared/src/warehouse/stock/`, frontend `apps/web/src/features/warehouse/stock/`
Base path: `/api/app/warehouse/stock` (`ARC` confirms)
Screens: [ui.md](ui.md) (SA, 2026-12-22)
Plans: none yet

## Purpose

A stock adjustment changes the stock of a Warehouse outside the normal flows. Examples are a vendor carton with too few
pieces, or a normal bottle that becomes a display bottle. Today one user changes the stock in one step, without a document.
This feature gives each change a Berita Acara (BA) with a type, proof, and the approval of a second person.

## Problem and impact

- **Problem 1.** The production team records adjustments in a spreadsheet: 181 lines and 61 BA numbers from 1 to 19 December 2026. ERP has no document for them.
- **Problem 2.** The manual adjust in ERP needs one person, no proof, and no type (`apps/api/src/modules/application/warehouse/stock/stock.service.ts:474-553`).
- **Problem 3.** The spreadsheet accepts wrong entries. One BA moved an item to itself, and one item went below zero (Weak points W2 and W3).
- **Who has it.** Staff of Gudang Produksi (GP) and Gudang Manukan (GM), who write the BA. Purchasing, who needs the PO of a vendor difference.
- **Outcome.** Each stock change outside the normal flows has one BA with a type, proof, a maker, and an approver.
- **Success signal.** In the rehearsal before the first day, each adjustment of the copied days fits a BA type or a named other flow (Mapping). ERP and the copy of the spreadsheet show the same adjustment quantity per SKU and day, or the difference has a cause. The go-live plan describes the rehearsal (`docs/modules/production/go-live/README.md` BR9 and BR10, on `feature/production-go-live`). "Go-live BRn" points to that file.
- **Affected modules and data.** `warehouse/stock` (new document, manual adjust closed at Warehouses). Also `warehouse` (a code per Warehouse), `me/notification` (a new event), `warehouse/my-tasks` (a new count), `rbac` (new keys). Read only: `purchase` (PO), `qc` (lots), `item`.
- **Deadline.** The feature must be live before the rehearsal (Go-live G7). GP and GM type their BAs in ERP from the first day on (Go-live BR1). Without the feature, the ERP stock of GP drifts from that day.

## Codebase findings

Read on 2026-12-22 at `staging` = `c8eb94c63`. The workbook is live, so its counts hold for that day only.

### Workbook findings (DECEMBER 2026, `LOG ADJUSTMENT`)

- 181 lines: IN 92 lines and 2,139 units, OUT 89 lines and 925 units. Each line has a BA or form number. [Certain]
- The two ledger tabs of GP are sums of this log. A recomputation matched each of the 166 SKU and day cells. [Certain]
- The lines have two shapes only: [Certain]

| Shape | Lines | Kinds in the log |
|---|---|---|
| One item, one direction | 106 | vendor sent more (50), vendor sent less (54), two vendor lines with a wrong or empty kind |
| Two items, equal quantity (swap) | 64 | display tester (42), mixed goods (18), SKU split (4) |
| Belongs to another flow | 11 | count checklist (7), goods handed over by QC (3), vendor reject (1) |

- A display swap moves a normal bottle to its `DP-` item, for example `MBMFK-SP` to `DP-SPMFK`. Production then uses the `DP-` item as a component.
- `BA-PRD-QC-26-12-07` moves `MBMFK-GG` to `MBMFK-GG` (21). So `DP-GGMFK` never received the 21 pieces. The error is still in the sheet. [Certain]
- `HTMPIN-GOR` is the only item below zero in GP (−3). GP had 1,506, with the late BA V-36 (+3) in it, and production used 1,506. Then `BA-PRD-KIH-26-12-03` took out 3 more. [Certain] No entry explains the 3.
- `DP-MB120V1-BL-D` came in with 46 on 18 December and 81 on 19 December. Production used the same quantities on the same days. [Certain]
- One BA can repeat an item. `BA-PRD-KIH-26-12-04` moves `HTMEX-IRR` to two different items. [Certain] for the lines, [Likely] for the pairs (row order).
- Two BAs hold FG and RM items together (`BA-PRD-V-26-12-07`, `BA-PRD-V-26-12-38`). [Likely]: the item type comes from the ERP recipe export.
- `FRM-QC-10` is not a BA. It is the code of the QC form "Serah Terima Barang QC" (`docs/modules/qc/lot-release/ui.md:127`). [Certain] Its 3 lines are goods that QC handed to GP on 1 and 15 December: `A10M-ONL` 17, `PHB120P-ONL` 1, `PHB120E-ONL` 6. [Likely] The sheet does not say where QC got them.
- No BA of December needs an item as source and as target. The only case is the error of `BA-PRD-QC-26-12-07`. [Certain]
- Three BAs of December cover GP and GM. With the cell comments of GM, December has 66 BA numbers. [Certain]
  - `BA-PPIC-PKSB-2026-12-01-01`: `GS15-B` to `GS15-B5`, 669 at GM and 21 at GP.
  - `BA-PRD-V-26-12-03`: `FO-SED` 450 ml at GM and `PB2E-SWE` 3 at GP.
  - `BA-PRD-V-26-12-34`: `FO-FEE` 300 ml and `FO-SIG` 250 ml at GM, and `PB2P-HYP` 1 at GP.
- BA numbers are typed by hand. The formats differ, and V-05, V-16, and QC-16 do not exist in the sheet. A third series, `BA-PRD-26-12-NNN`, has only 003, 008, and 009. Three BAs cover two dates.
- V-34, V-35, and V-36 have the dates 5 to 8 December. Their lines stand after the lines of 19 December, so they were written late. [Likely]
- The log has no supplier and no PO.

### Workbook findings (GM)

- `INCOMING` has 6 oil adjustments of 1,500 ml in total. Each cell has its V number in a comment. Only one of the 6 is also in the log. [Certain]
- `SEND TO OTHERS` has 54 lines in December. 51 lines (256 pieces) have the comment "sample qc" or "qc sample". 10 of the 51 say "desain lama". [Certain]
- The other 3 lines: `GS15-B` 669 (SKU split to `GS15-B5`), `FO-MRF` 10,000 ml (oil of another owner), `SP120P-ONL` 1,346 (`BA-GRM-2026-12-001` in the cell comment, without a reason).
- So the adjustments are not only in GP. The PRD row says "per Warehouse", and the data agrees.

### Mapping of the December entries

| Entry | Lines | Place in ERP |
|---|---|---|
| Vendor sent more or less (GP), oil adjustments (GM) | 106 + 6 (1 in both) | BA type V |
| Display tester | 42 | BA type DT |
| Mixed goods | 18 | BA type TC |
| SKU split (GP), `GS15-B` 669 (GM) | 4 + 1 | BA type PS, one BA per Warehouse |
| QC samples from GM stock | 51 | BA type SQ |
| Goods handed over by QC (`FRM-QC-10`) | 3 | From Gudang QC: the `Penyerahan` of QC, no BA. A second entry as a BA would count the goods twice. Goods that production rejected and that QC accepts back come in with the BA type LL, because P3 keeps no stock of rejects (OQ3) |
| Vendor reject, `FO-MRF` 10,000, `SP120P-ONL` 1,346 | 1 + 1 + 1 | BA type LL with a note |
| Count checklist of 28 November | 7 | stock opname |

### Exists in ERP

- The PRD named this feature as an idea of `SA` (`docs/prd/README.md:114`). Stock opname Q20 moved it to a separate change, and kept the one-step adjust "until then" (`docs/modules/warehouse/stock-opname/README.md:160-161`).
- Manual adjust: one item, GOOD only, IN or OUT, a free text reason, posted at once (`warehouse/stock/stock-list.route.ts:67-68`; item-stock BR14).
- Closest document: "Pemusnahan" (item-stock BR70). It has lines, a reservation, proof before the approval, and a final state. Its creator may approve it.
- An approved document cannot change (S13). S14 asks that an actor does not decide the own document. Opname BR60 and disposal BR70 are approved exceptions.
- The document date never moves a stock movement. The posting time is the server time (item-stock BR15, ADR 0023).
- An outgoing quantity above the balance is refused (`STOCK_INSUFFICIENT`). A Warehouse under opname refuses each posting (`STOCK_WAREHOUSE_FROZEN`, item-stock BR8).
- A PO has exactly one supplier (`apps/api/prisma/schema.prisma:2027`). So the PO gives the supplier.
- A stock movement keeps no PO and no lot (`schema.prisma:5050-5108`). ERP cannot find the PO of goods that are in a Warehouse.
- Each box of a released lot has a Label QC with the lot code (lot-release BR10). A lot leads to its PO. Older stock has no label.
- QC counts the opened boxes only. A closed box counts as full (lot-inspection BR7, W1). So production can still find a vendor difference later.
- The bell already tells Purchasing about a receive difference (receive-quantity-difference BR4, BR5).
- QC takes samples from a lot at its final decision (final-decision BR16). It cannot take a sample from stock that is already in GM.
- The BA of a QC Hold prints with its photos already. The shared print builder has a photo part (`apps/web/src/lib/utils/print-report.ts:347`), and a missing photo stops the print (`apps/web/src/features/qc/incoming/use.ba-hold-print.ts`).
- The import "Saldo Awal" uses the same keys as the manual adjust (`warehouse/stock/import/import.route.ts:47-57`).

### Not found

- A stock document that moves a quantity from one item to another item.
- A document that takes GOOD of an RM item out of a STANDARD Warehouse, except a transfer.
- A short code of a Warehouse. `Warehouse` has a slug and a name only (`schema.prisma:887-905`). The seed file has a code that no table keeps (`apps/api/prisma/seed-data/warehouses.json`).
- A notification without a PO. `Notification.po_id` and `category` are required (`schema.prisma:5558-5588`).

### Practice

- **Two items, one posting.** SAP has a transfer posting from material to material. It runs in one step, from unrestricted stock, and both materials need the same base unit ([SAP Learning, Performing Transfer Postings](https://learning.sap.com/courses/inventory-management-and-physical-inventory-in-sap-s-4hana/performing-transfer-postings)).
- **A reason on each adjustment, and a save before the posting.** Oracle Retail needs a reason code for each adjustment. A save moves no stock, and Oracle names it as a way to build an approval ([Oracle, Inventory Adjustments](https://docs.oracle.com/en/industries/retail/store-inventory-op-cloud/latest/rsoug/inventory-adjustments.htm)).
- **An approval per kind of journal.** Dynamics 365 sets an approval workflow per inventory journal name ([Microsoft Learn, inventory journal workflow](https://learn.microsoft.com/en-us/troubleshoot/dynamics-365/supply-chain/inventory/cant-find-workflow-dropdown)).

### Recommendation

Build one document with two line shapes (a difference and a swap), not one screen per kind. Reuse the pattern of "Pemusnahan":
lines, reservation, proof, approval, final state. Add the second person, the types, and the PO of a vendor difference.

## Weak points of the request

1. **W1. The approval can stop production.** Display bottles were used on the day of their BA. The approver must work the same day. The user accepted this (Q1). BR36 shows the approver each waiting BA.
2. **W2. A wrong item is easy to choose.** `BA-PRD-QC-26-12-07` shows it. BR6 refuses the same item on both sides. A wrong but different item still needs the eye of the approver.
3. **W3. ERP refuses a BA that the sheet accepts.** `HTMPIN-GOR` went to −3 in the sheet. ERP refuses this line. The team must first find and record the missing 3 pieces.
4. **W4. The PO is often unknown at the start.** At go-live, GP and GM hold old stock without a Label QC. Many first BAs will say "PO tidak diketahui". [Likely] Purchasing gets these lines too (BR26), but an approved BA cannot take the PO later.
5. **W5. A late BA does not repair the past.** The stock changes at the approval, not at the document date. The Kartu Stok of the earlier days stays as it was. After an opname, a late BA can also change the stock a second time. So BR13 warns the maker and the approver.
6. **W6. "Lain-lain" can become a habit.** In the log it hid four meanings. BR12 asks for a note, and the list shows the type, so the team can follow its share.
7. **W7. Closing the manual adjust removes a repair tool.** After BR25, a small typing error at a Warehouse also needs a BA and a second person.
8. **W8. Two numbers look almost the same.** `BA-PRD-V-26-12-01` is a paper BA, and `BA-PRD-V-26-12-001` is an ERP BA. The two series do not run side by side, because no BA is typed in two places (Go-live BR1). They can meet in one month after an outage, or after a way back to the spreadsheet (Go-live BR21, BR22). The field "Nomor BA kertas" (BR31) then links them.

## Terms

| Term | Meaning |
|---|---|
| BA Penyesuaian Stok | The document of this feature. In this file: BA |
| Jenis | The type of a BA (table below). One BA has one type |
| Baris selisih | A line with one item, a direction (Masuk or Keluar), and a quantity |
| Baris tukar | A line with a source item, a target item, and one quantity |
| BA pembalik | The BA that reverses an approved BA |
| Nomor BA kertas | The number of a paper BA, typed by the user. Optional |
| Kode gudang | The short code of a Warehouse in the BA number |

| Code | Jenis | Line shape | Direction | Extra data |
|---|---|---|---|---|
| V | Selisih Vendor | selisih | Masuk or Keluar | PO per line (BR9) |
| DT | Display Tester | tukar | – | – |
| TC | Barang Tercampur | tukar | – | – |
| PS | Pemisahan SKU | tukar | – | – |
| SQ | Sampel QC | selisih | Keluar | recipient (BR11) |
| LL | Lain-lain | selisih | Masuk or Keluar | note (BR12) |

The code `GB` is reserved. P3 uses it for the BA Ganti Bahan of a production request, with the number format of BR14. That BA moves no stock, and it is not in the list of this feature.
P3 is the production result, on the branch `feature/production-result`, in `docs/modules/production/result/README.md`.
The rework of returned goods is on the branch `feature/production-rework`, in `docs/modules/production/rework/README.md`. "Rework BRn" points to it. RETURN is the stock of "Gudang Return".
The opname of returned goods is on the branch `feature/stock-opname-return`, in `docs/modules/warehouse/stock-opname-return/README.md`. "Opname Return BRn" points to it.

## Actors and permissions

The position that holds a key is role data. The proposed names are for `ARC` to confirm.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| BA reader | See the list and the documents; print a BA | `warehouse:stock-adjustment:read` (Lihat) | its Warehouses | planned |
| BA maker | Create, change, and cancel a BA; upload proof; create a BA pembalik | `warehouse:stock-adjustment:write` (Kelola) | its Warehouses | planned |
| BA approver | Approve or return a BA of another person | `warehouse:stock-adjustment:approve` (Penuh) | its Warehouses | planned |
| Purchasing | Receive the notification of a vendor difference. To open the BA with its photos, the role also needs the BA read key and the Warehouse | `purchase:tracking:read` and the read key of the PO category | PO category | planned |
| Warehouse editor | Set the Kode gudang | `warehouse:create`, `warehouse:update` (exist) | all Warehouses | planned |

"Its Warehouses" follows access-scope BR1–BR4: `warehouse:read` or one key per Warehouse. One key set covers FG and RM items, as in stock opname.

## Scope

In scope:
- The BA with six types, two line shapes, proof, approval, return, cancel, and BA pembalik.
- The print of a BA with its photos.
- The PO of a vendor difference, from the lot code or from a list, and the notification to Purchasing.
- The Kode gudang.
- The tab "Perlu Tindakan Saya" with its count at the menu item.
- The end of the manual adjust at Warehouses.

Out of scope:
- **A change of the PO.** A vendor difference changes no PO quantity, no supplier coverage, and no payment. Purchasing decides that in its own flow.
- **REJECT of RM items in GP.** ERP has no REJECT of an RM item at a STANDARD Warehouse. P3 records the rejects of a production per cause, and they leave the stock with the used materials. So a reject that goes out needs no BA.
- **Samples of new goods.** They stay in the final decision of QC.
- **Stock count.** A count difference belongs to stock opname.
- **Goods of another owner.** ERP has no owner of stock (S09). `FO-MRF` 10,000 ml leaves with type LL and a note.
- **Outlets.** They keep their own adjust (item-stock BR81).
- **Import of the December log.** The opening count covers it, and no BA of an old month is typed in ERP (Go-live BR14, BR16).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A BA names one live STANDARD Warehouse. The QC Warehouse, "Dalam Perjalanan", an outlet, and a Warehouse in Trash are refused | PRD row ("per Warehouse"); item-stock BR14; user 2026-12-22 (Q19) | service, form | planned |
| BR2 | A BA has one type of the table in Terms. The type and the Warehouse are fixed after the first save, because the number holds both | user 2026-12-22 (Q5, Q11) | service, form | planned |
| BR3 | A BA changes GOOD stock. Only a TC BA can change RETURN in place of GOOD, for FG items with their origin (Rework BR7) | item-stock BR14; user 2026-12-24 (Rework Q5) | service | planned |
| BR4 | A BA has 1 to 100 lines. FG and RM items can stand in one BA. A quantity is above 0: whole for FG, at most 2 decimals for RM | log (two mixed BAs); `item-line.schema.ts`; stock opname | contract, service, DB constraint | planned |
| BR5 | The approval of a baris tukar takes the quantity from the source item and adds the same quantity to the target item | log (32 pairs with equal quantities); SAP practice | service | planned |
| BR6 | The source and the target of a baris tukar are different items with the same item unit | `BA-PRD-QC-26-12-07`; SAP practice | service, form, DB constraint | planned |
| BR7 | One BA holds a pair of source and target once. With RETURN, it holds the pair once per origin (Rework BR7). An item can stand in several pairs, but not as source and as target in one BA | `BA-PRD-KIH-26-12-04`; ASSUMPTION A2 | service, form | planned |
| BR8 | One BA holds an item in one baris selisih only. In type V an item can repeat with another PO, in one direction | `item-line.schema.ts` (`refuseDuplicateItemLines`); BR9 | contract, form | planned |
| BR9 | Each line of type V has a PO, or the mark "PO tidak diketahui" with a reason | user 2026-12-22 (Q8, Q9) | service, form | planned |
| BR10 | The user gives the PO by the lot code of the Label QC, or picks it from the POs of that item. ERP refuses a lot or a PO that does not hold the item | user 2026-12-22 (Q9); lot-release BR10 | service, form | planned |
| BR11 | A BA of type SQ takes stock out only, and names the recipient of the sample. Only its BA pembalik puts stock in | user 2026-12-22 (Q4); final-decision BR16; BR23 | service, form | planned |
| BR12 | A BA of type LL has a note. For the other types the note is optional | user 2026-12-22 (Q11: "catatan wajib") | service, form | planned |
| BR13 | A BA has one document date: not after today (WIB), and not older than item-stock BR15 allows. The date never moves a stock movement. A date on or before the posting day of the last opname of this Warehouse shows a warning (Opname Return BR20) | item-stock BR15; V-34 to V-36; user 2026-12-25 (Opname Return Q6) | service, form | planned |
| BR14 | The server gives the number at the first save: `BA-<Kode gudang>-<type>-YY-MM-NNN`. YY-MM is the month of the save (WIB). NNN starts at 001 per Warehouse, type, and month. A cancelled BA keeps its number | user 2026-12-22 (Q5, Q11); S10; final-decision BR48 | service, DB constraint | planned |
| BR15 | Each live STANDARD Warehouse has a Kode gudang: 2 to 5 capital letters, unique. A create or an edit of the Warehouse without it is refused. The code is locked after the first BA of the Warehouse. The first codes are: Produksi (GP) `PRD`, Manukan (GM) `GRM`, Pusat SBY `SBY`, Cibubur `CBB`, Bandung `BDG`, Bali `BALI` | user 2026-12-22 (Q11, Q20); the codes stand in the numbers of today; user 2026-12-22 (Q14) | service, form, DB constraint | planned |
| BR16 | A save reserves each outgoing quantity (Dipesan). It is refused when a quantity is above Tersedia. The message names the item and Tersedia. For RETURN, the free quantity of the origin counts (Rework BR7) | item-stock BR51, BR70; `HTMPIN-GOR` | service | planned |
| BR17 | A saved BA waits for approval ("Menunggu Persetujuan"). No stock changes before the approval, for each type | user 2026-12-22 (Q1); PRD row | service | planned |
| BR18 | The approver can return a waiting BA with a note ("Perlu Perbaikan"). A returned BA keeps its reservation | stock-opname BR18, BR19; user 2026-12-22 (Q13) | service | planned |
| BR19 | The maker can cancel a BA that is not approved, with a reason. The cancel releases the reservation | item-stock BR70 | service | planned |
| BR20 | The approval needs at least one photo (JPG, PNG, or WEBP) as proof. A PDF can be added to it | user 2026-12-22 (Q6, Q15); item-stock BR70; ASSUMPTION A9 | service | planned |
| BR21 | A user who created or changed a BA cannot approve or return it. An upload or a removal of proof is a change | user 2026-12-22 (Q2); S14; stock-opname `ui.md` ("Kembalikan": not the PJ); user 2026-12-22 (Q23) | service | planned |
| BR22 | The approval posts all lines at the server time, or none | item-stock BR15; S11 | service | planned |
| BR23 | An approved BA never changes. A correction is a BA pembalik: all lines of the original in the opposite direction, linked to it | user 2026-12-22 (Q7); S13 | service | planned |
| BR24 | A BA pembalik needs a reason, proof, and the approval of BR21. Its lines are read-only: only the reason, the date, and the proof can change. One BA has at most one BA pembalik that is not cancelled. A BA pembalik cannot be reversed. After an opname, it shows a warning (Opname Return BR25) | user 2026-12-22 (Q7: "sekali dan seluruhnya"); user 2026-12-28 (Opname Return A15) | service, form, DB constraint | planned |
| BR25 | The manual adjust ends at Warehouses, in the screens and in the API. It ends in the release in which each live STANDARD Warehouse has its Kode gudang. The outlet adjust (item-stock BR81) and the import "Saldo Awal" stay | user 2026-12-22 (Q3); BR15 | route, frontend, migration | planned |
| BR26 | The approval of a V BA, also of its BA pembalik, sends one bell notification to each recipient of BR34, but not to the actor. It names the BA. Per line it shows the item, the difference, and the PO, or "PO tidak diketahui" with its reason | user 2026-12-22 (Q10, Q16); receive-quantity-difference BR4 | service, page | planned |
| BR27 | A V BA changes no PO quantity, no supplier coverage, and no payment | user 2026-12-22 (Q10: "jumlah di PO tidak berubah otomatis") | service | planned |
| BR28 | From "Mulai hitung" of a stock opname until its end, the Warehouse refuses each save of a BA. The opname cannot start while a BA of the Warehouse has "Menunggu Persetujuan" or "Perlu Perbaikan" (Opname Return BR16, BR19) | item-stock BR8; user 2026-12-28 (Opname Return Q2, A12) | service | planned |
| BR29 | The Kartu Stok shows the BA number and the type on each movement of a BA | item-stock-live (column "Keterangan") | service, page | planned |
| BR30 | A maker can change a BA in "Menunggu Persetujuan" or "Perlu Perbaikan", and can add or remove its proof. A save sets it to "Menunggu Persetujuan", also without a changed field. Its reservation follows the new lines | item-stock BR70; BR24; user 2026-12-22 (Q24) | service | planned |
| BR31 | A BA has an optional "Nomor BA kertas". The search of the list finds it. Two BAs can have the same one | user 2026-12-22 (Q17) | service, form | planned |
| BR32 | A BA reader can print one BA on A4 with its photos. The print has the number, type, Warehouse, dates, lines with their extra data, note, all photos, and signature boxes with the maker, the approver, and their times. It lists a PDF by its title. A photo that cannot load stops the print | user 2026-12-22 (Q15); BA print of QC (`use.ba-hold-print.ts`) | service, print | planned |
| BR33 | A BA prints in each status. Before the approval it has the watermark "BELUM DISETUJUI". A cancelled BA has "DIBATALKAN". A BA with a BA pembalik shows its number | ASSUMPTION A10; `penyerahan-print.ts:14` | print | planned |
| BR34 | A recipient of BR26 is an active account with `purchase:tracking:read`. A line with a PO also needs the read key of its PO category. A line without a PO needs the read key of at least one PO category. An account sees only the lines that it may read | receive-quantity-difference BR5; user 2026-12-22 (Q16); ASSUMPTION A11 | service | planned |
| BR35 | In the notification, a PO opens its PO Delivery detail. The BA number opens the BA for an account with the BA read key and the Warehouse. For another account the BA number is plain text | receive-quantity-difference AC14; S05 | page | planned |
| BR36 | The list has a first tab "Perlu Tindakan Saya" with a count. It holds each waiting BA that the user may approve (key, Warehouse, BR21), and each BA in "Perlu Perbaikan" that the user created. The menu item shows the same count as a badge. Count 0 shows no badge | user 2026-12-22 (Q22); ux-flow BR16, BR17, BR20 | service, page | planned |
| BR37 | The menu "Dokumen" of Stok FG and Stok RM has the item "BA Penyesuaian Stok" for a BA reader. It opens the list of BAs | user 2026-12-22 (Q25); BR25 | page | planned |

### Rules that this change replaces

| Old rule | Change |
|---|---|
| item-stock BR14 (manual adjust at a STANDARD Warehouse) | Ends with BR25. The posting rules move to the BA |
| `docs/modules/item/release/README.md:485` (corrections use an item stock adjustment) | At a Warehouse, the correction is a BA |
| stock-opname Out of scope, "The manual adjust stays one step until then" | This change is the "then" |

## Acceptance criteria

Fixture: Warehouse GP (code `PRD`) and GM (code `GRM`). S1 and S2 hold read and write. A1 holds read, write, and approve. A2 holds read and approve.
All four can read GP and GM. The server date is 22 December 2026. Stock at GP: `MBMFK-SP` 100, `DP-SPMFK` 0, `HTMPIN-GOR` 0, `HTMEX-IRR` 10, `HTMPIN-IRR` 5, `GB-2` 500. Lot `LOT-A` belongs to PO `PO-1`, item `GB-2`, supplier X.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given S1 creates a BA, when S1 opens the Warehouse choice, then GP and GM are in it, and Gudang QC and "Dalam Perjalanan" are not. A direct request with Gudang QC is refused | BA form | route test + QA black box |
| AC2 | BR2, BR14 | Given no BA of type DT at GP in December, when S1 saves a DT BA at GP, then its number is `BA-PRD-DT-26-12-001`. The next one is `-002`. The first DT BA at GM is `BA-GRM-DT-26-12-001` | BA form | service test + QA black box |
| AC3 | BR2 | Given a saved DT BA at GP, when S1 changes it, then the type and the Warehouse are read-only, and a direct request that changes one is refused | BA form | route test |
| AC4 | BR4 | Given a V BA at GM with `A10M-ONL` (FG) Masuk 2 and `FO-SED` (RM, ML) Masuk 1,5, when S1 saves, then it is saved. With `A10M-ONL` 1,5 it is refused at that line | BA form | contract test + QA black box |
| AC5 | BR5, BR3 | Given a DT BA `MBMFK-SP` to `DP-SPMFK` 21, when A2 approves, then GOOD of `MBMFK-SP` is 79 and of `DP-SPMFK` is 21 | BA document | service test + QA black box |
| AC6 | BR6 | Given a DT line with `MBMFK-GG` as source and `MBMFK-GG` as target, when S1 saves, then it is refused with "Barang asal dan tujuan harus berbeda" | BA form | contract test + QA black box |
| AC7 | BR6 | Given a source item in PCS and a target item in KG, when S1 saves, then it is refused at that line | BA form | service test |
| AC8 | BR7 | Given a TC BA with `HTMEX-IRR` to `HTMPIN-REM` 1, `HTMEX-IRR` to `HTMEX-REM` 3, and `HTMPIN-IRR` to `HTMPIN-REM` 1, when A2 approves, then `HTMEX-IRR` is 6, `HTMPIN-IRR` is 4, `HTMPIN-REM` rose by 2, and `HTMEX-REM` rose by 3 | BA document | service test + QA black box |
| AC9 | BR7 | Given the pair `HTMEX-IRR` to `HTMPIN-REM` twice in one BA, or `HTMEX-IRR` as source in one line and as target in another, when S1 saves, then it is refused | BA form | contract test |
| AC10 | BR8 | Given an item in two lines of one LL BA, when S1 saves, then it is refused with "Barang tidak boleh ganda" | BA form | contract test |
| AC11 | BR9 | Given a V line without a PO and without the mark, when S1 saves, then it is refused at that line. With "PO tidak diketahui" and the reason "stok lama tanpa label" it is saved | BA form | service test + QA black box |
| AC12 | BR10 | Given a V line of `GB-2`, when S1 types `LOT-A`, then the line shows `PO-1` | BA form | route test + QA black box |
| AC13 | BR10 | Given a V line of `MBMFK-SP`, when S1 types `LOT-A` or sends `PO-1`, which holds no `MBMFK-SP`, then it is refused with a message that names the item | BA form | route test |
| AC14 | BR11 | Given an SQ BA, when S1 saves it without a recipient, or with a line Masuk, then it is refused. With a recipient and 5 pieces Keluar it is saved | BA form | contract test + QA black box |
| AC15 | BR12 | Given an LL BA without a note, when S1 saves, then it is refused at the note. A DT BA without a note is saved | BA form | contract test |
| AC16 | BR13, BR22 | Given a V BA with the document date 5 December, when A2 approves it on 22 December, then the movement time is 22 December and the BA shows 5 December. The stock of 21 December does not change | Kartu Stok | service test + QA black box |
| AC17 | BR13 | Given the document date 23 December, or 31 May 2026, when S1 saves, then it is refused at the date. 1 June 2026 is accepted | BA form | service test |
| AC18 | BR14 | Given `BA-PRD-DT-26-12-002` is cancelled, when S1 saves the next DT BA at GP, then its number is `-003`. On 1 January 2027 the first one is `BA-PRD-DT-27-01-001` | BA form | service test |
| AC19 | BR15 | Given an editor creates a STANDARD Warehouse without a code, when the editor saves, then it is refused at the code. With `MLG` it is saved | Warehouse form | service test + QA black box |
| AC20 | BR15 | Given GP has a BA, when an editor changes the code `PRD`, then it is refused. Given GM uses `GRM`, when an editor gives `GRM` to another Warehouse, then it is refused. `gp1` is refused | Warehouse form | service test |
| AC21 | BR16 | Given `HTMPIN-GOR` has 0, when S1 saves a TC line that takes 3 of it, then it is refused, and the message names `HTMPIN-GOR` and Tersedia 0 | BA form | service test + QA black box |
| AC22 | BR16, BR17 | Given a saved DT BA of `MBMFK-SP` 21, then on hand is 100, Dipesan is 21, Tersedia is 79, and `DP-SPMFK` is 0 | Stok RM | service test + QA black box |
| AC23 | BR18 | Given a waiting BA, when A2 returns it without a note, then it is refused. With a note the BA shows "Perlu Perbaikan" and the note. When S1 changes it and saves, then it waits again | BA document | service test + QA black box |
| AC24 | BR19 | Given a waiting BA of `MBMFK-SP` 21, when S1 cancels it with a reason, then Dipesan is 0 and no stock moved. An approved BA has no cancel, and a direct request is refused | BA document | service test |
| AC25 | BR20 | Given a waiting BA without a file, or with one PDF only, when A2 approves, then it is refused with "Unggah minimal satu foto bukti sebelum menyetujui". With one JPG it is approved | BA document | service test + QA black box |
| AC26 | BR21 | Given A1 created a BA, when A1 opens it, then there is no "Setujui" and no "Kembalikan", and a direct request for each is refused. A2 can approve it | BA document | route test + QA black box |
| AC27 | BR21 | Given S1 created a BA and A1 changed one line, when A1 approves, then it is refused | - | route test |
| AC28 | BR22 | Given a BA with two lines, when the posting of the second line fails, then the first line is not posted and the BA still waits | - | service test |
| AC29 | BR23 | Given an approved DT BA `MBMFK-SP` to `DP-SPMFK` 21, when S1 chooses "Buat BA Pembalik", then a DT BA `DP-SPMFK` to `MBMFK-SP` 21 waits, and both BAs link to each other. After the approval of A2, both stocks are as before | BA document | service test + QA black box |
| AC30 | BR24 | Given a waiting BA pembalik, when S2 creates a second one for the same BA, then it is refused. When the first one is cancelled, then a new one is possible. A BA pembalik has no "Buat BA Pembalik" | BA document | service test |
| AC31 | BR24, BR16 | Given the 21 `DP-SPMFK` of AC29 are used by production, when S1 creates the BA pembalik, then it is refused, and the message names Tersedia | BA document | service test |
| AC32 | BR25 | Given a user with `warehouse:item-stock:rm:write`, when the user opens Stok RM or Stok FG, then there is no "Adjust". The old request answers 404. The outlet adjust and the import "Saldo Awal" still work | Stok FG, Stok RM | route test + UI test |
| AC33 | BR26, BR35 | Given a V BA of S1 with `GB-2` Keluar 3 on `PO-1` and `PB2E-UNS` Masuk 7 with "PO tidak diketahui" ("stok lama tanpa label"), when A2 approves, then each recipient gets one notification. It shows `GB-2` −3 on `PO-1`, and `PB2E-UNS` +7 with "PO tidak diketahui" and the reason. A click on `PO-1` opens its PO Delivery detail | bell | service test + QA black box |
| AC34 | BR26 | Given a DT BA, when A2 approves, then there is no notification | - | service test |
| AC35 | BR27 | Given AC33, then the ordered, received, and open quantity of `PO-1` are the same as before | PO detail | service test |
| AC36 | BR28 | Given a counting opname at GP, when S1 saves a DT BA, then it is refused, and the message names the opname. The same holds for an LL BA with a line Masuk only. Given a BA of GP that waits for approval, then the opname at GP cannot start (Opname Return AC20, AC21) | BA form | service test |
| AC37 | BR29 | Given AC5, when a user opens the Kartu Stok of `MBMFK-SP`, then the line Keluar 21 shows the BA number and "Display Tester" | Kartu Stok | UI test + QA black box |
| AC38 | BR11, BR23 | Given an approved SQ BA of 5 pieces Keluar, when S1 creates its BA pembalik and A2 approves it, then the 5 pieces are back in GOOD | BA document | service test |
| AC39 | BR24 | Given A2 returned a BA pembalik, when S1 opens it, then the lines are read-only, and a direct request that changes a line is refused. S1 can change the reason and save | BA form | route test |
| AC40 | BR30, BR18 | Given a waiting DT BA of `MBMFK-SP` 21, when A2 returns it, then Dipesan stays 21. When S1 changes it to 10 and saves, then Dipesan is 10 and the BA waits | BA document | service test + QA black box |
| AC41 | BR34 | Given a V BA with one line on a LOCAL PO and one line on an IMPORT PO, when A2 approves, then an account with the LOCAL key only sees the LOCAL line, and an account with both keys sees two lines in one notification | bell | service test |
| AC42 | BR26, BR23 | Given AC33, when A2 approves the BA pembalik, then each recipient gets one notification with `GB-2` +3 on `PO-1` | bell | service test |
| AC43 | BR8, BR22 | Given `GB-2` has 500, when A2 approves a V BA with `GB-2` Keluar 3 on `PO-1` and Keluar 2 on `PO-2`, then `GB-2` is 495. `GB-2` twice on `PO-1`, or Keluar and Masuk in one BA, is refused at the save | BA form | service test |
| AC44 | BR31 | Given two PS BAs, one at GP and one at GM, with "Nomor BA kertas" `BA-PPIC-PKSB-2026-12-01-01`, when a reader searches this number, then the list shows both. A BA without it is saved | BA list | service test + QA black box |
| AC45 | BR34 | Given a V BA with only "PO tidak diketahui" lines, when A2 approves, then an account with `purchase:tracking:read` and the LOCAL key gets one notification. An account with `purchase:tracking:read` and no PO category key gets none | bell | service test |
| AC46 | BR35 | Given AC45, when an account with the BA read key and GP clicks the BA number, then the BA opens. For an account without the BA read key, the number is not a link | bell | UI test |
| AC47 | BR32 | Given an approved V BA with two photos and one PDF, when a reader prints it, then the A4 page shows the lines with PO, S1 and A2 with their times, two photos, and the title of the PDF | BA print | FE logic test + QA black box |
| AC48 | BR32 | Given one photo link fails, when a reader prints the BA, then nothing prints and a message says that the photos are not complete | BA print | FE logic test |
| AC49 | BR33 | Given a waiting, a cancelled, and an approved BA, when a reader prints each, then the first has "BELUM DISETUJUI", the second has "DIBATALKAN", and the third has no watermark. An approved BA with a BA pembalik shows its number | BA print | FE logic test |
| AC50 | BR15 | Given the release, when an editor opens the six Warehouses, then their codes are `PRD`, `GRM`, `SBY`, `CBB`, `BDG`, and `BALI` | Warehouse form | migration test + QA black box |
| AC51 | BR30, BR23 | Given a waiting BA with two photos, when S1 removes one, then the BA and its print show one photo. After the approval there is no upload and no removal, and a direct request is refused | BA document | route test + QA black box |
| AC52 | BR21 | Given S1 created a BA and A1 uploaded its photo, when A1 opens it, then there is no "Setujui", and a direct request is refused | BA document | route test |
| AC53 | BR30 | Given A2 returned a BA because its photo was missing, when S1 uploads a photo and saves without another change, then the BA waits again | BA form | service test + QA black box |
| AC54 | BR36 | Given one waiting BA of S1 and one of A1 at GP, when A1 opens the list, then "Perlu Tindakan Saya" holds the BA of S1 only, and the badge is 1. For A2 it holds both. For S1 it is empty, without a badge | BA list | service test + QA black box |
| AC55 | BR36 | Given AC54, when A2 returns the BA of S1, then it is in the tab of S1 and no longer in the tabs of A1 and A2. When S1 saves it again, it goes back to A1 and A2 | BA list | service test + QA black box |
| AC56 | BR37 | Given a user with the BA read key and no key for "Pemusnahan", when the user opens Stok RM or Stok FG, then "Dokumen" has "BA Penyesuaian Stok", and a click opens the list. Without the BA read key the item is not there | Stok FG, Stok RM | UI test + QA black box |

QA scope: report needed: black box AC1–AC56, white box BR1–BR37.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Forged server fields | The body sends a number, a status, an approver, or a posting time | Refused; the server sets them | S10, BR14 | route test | planned |
| AB2 | Double submit | One save or one approval is sent twice, or in parallel | One BA and one posting; the replay gives the first result | S11 | route test | planned |
| AB3 | Race for the last stock | Two BAs take the last 21 pieces at the same time | One is saved; the other is refused; the stock is never below 0 | BR16, D14 | service test | planned |
| AB4 | Other Warehouse | A user with GP only opens, changes, or approves a BA of GM by its id | 404; the BA is not in the list | S05 | route test | planned |
| AB5 | Approval with act-as | The maker works as an account with the approve key and approves the own BA | 403 `ACT_AS_BLOCKED` | BR21, S14 | route test | planned |
| AB6 | Change during the approval | S1 changes the lines while A2 has the old version open and approves | 409 `STALE_VERSION`; nothing is posted | D12 | service test | planned |
| AB7 | Supplier leak | A user without supplier read access types lot codes to learn the supplier | The answer has the PO number and no supplier name | item purchase BR8 | route test | planned |
| AB8 | False proof file | An upload has a wrong type, or is larger than the limit of the item stock documents | Refused | attachment schema | route test | planned |
| AB9 | Return of the shortcut | A client calls the old adjust request after the release | 404; no stock moves | BR25 | route test | planned |
| AB10 | Two reversals | Two users create a BA pembalik for one BA in parallel | One is saved; the other is refused | BR24, D13 | service test | planned |
| AB11 | Photos of another Warehouse | A user with GP only asks for the photo links of a BA of GM | 404; no link | S05, BR32 | route test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact; workbook 2026-12-22 |
| C2 | Actors, permissions, scope | Clear | user Q2; access-scope BR1–BR4. The key names are for `ARC` |
| C3 | Scope and non-goals | Clear | user Q3, Q4, Q10; Scope |
| C4 | Rules and examples | Clear | BR1–BR37, AC1–AC56 |
| C5 | Data, lifecycle, delete strategy | Clear | BR19, BR23: a BA is never deleted (S13) |
| C6 | States and transitions | Clear | BR17–BR24, BR30. Waiting → approved, returned, or cancelled; returned → waiting or cancelled |
| C7 | UX flow and list mode | Clear | user Q12 (paged, 25 per page). The screens stand in [ui.md](ui.md) |
| C8 | Edge, failure, and abuse cases | Clear | BR16, BR28, AB1–AB11 |
| C9 | Integrations and background work | Clear | No Google Sheets link, no queue. Proof files use the S3 storage of the item stock documents |
| C10 | Non-functional, privacy, compliance | Clear | About 61 BAs in 19 days. S02 activity log on each write. The recipient name of a sample is the only personal data |
| C11 | Impact on modules and the contract | Clear | Problem and impact; BR25 removes two requests (H06) |
| C12 | Terminology | Clear | Terms; user Q11 for the types |
| C13 | Completion signal | Clear | AC1–AC56; the rehearsal |

## Clarifications

### Session 2026-12-22

- Q1: Must a swap (display, mixed goods, SKU split) also wait for approval? → A: yes, each BA waits (user) → BR17
- Q2: May the maker approve the own BA? → A: no, another person must (user) → BR21
- Q3: Does the one-step manual adjust end? → A: yes at Warehouses; the outlets keep it (user) → BR25
- Q4: Where is a QC sample from Warehouse stock recorded? → A: in this BA, as its own type (user) → BR11
- Q5: One automatic number, or one per type? → A: automatic, per type (user) → BR14
- Q6: Is a proof file required? → A: yes, at least one, for each type (user) → BR20
- Q7: How is an approved BA corrected? → A: with a BA pembalik, once and in full, approved by another person (user) → BR23, BR24
- Q8: Which data does a vendor difference need? → A: the PO, so that Purchasing can follow up. The user asked to check if ERP hides the supplier. Finding: ERP shows the supplier to users with access, and a PO has one supplier. So the PO is enough (user, checked) → BR9
- Q9: How strict is the PO? → A: required, with the choice "PO tidak diketahui" and a reason (user) → BR9, BR10
- Q10: How does Purchasing learn about it? → A: a bell notification. The PO quantities do not change (user) → BR26, BR27
- Q11: Which types and which number format? → A: the six types of Terms, with the Kode gudang in the number, for example `BA-PRD-V-26-12-001` (user) → BR2, BR14, BR15
- Q12: List mode of "BA Penyesuaian Stok"? → A: paged, 25 per page (user)
- Q13: May the approver return a BA with a note? → A: yes (user) → BR18
- Q14: Kode gudang of 2 to 5 capital letters, locked after the first BA? → A: yes (user) → BR15
- Q15: Does the first version need a printed BA? → A: yes, with the photos of the goods (user) → BR20, BR32
- Q16: Does a line with "PO tidak diketahui" notify Purchasing? → A: yes (user) → BR26, BR34
- Q17: An optional field "Nomor BA kertas"? → A: yes (user) → BR31
- Q18: May an item with "Tidak dilacak stok" stand in a BA? → A: "opsional" (user). Read as: not needed in the first version → A8
- Q19: One or two BAs when the goods are at GP and GM? → A: two BAs (user). Both can have the same "Nomor BA kertas". December had 3 such cases in 19 days: 1 SKU split and 2 vendor differences → BR1, BR31
- Q20: Which code gets each Warehouse? → A: the proposed codes (user) → BR15
- Q21: Do the six items of the log that are not in the recipe export exist in ERP? → A: they are in the workbook, and ERP needs them (user). The RM export of 2026-12-22 has `DP-BOMFK` and `PHB110P-LAD` already. The other four are missing → Before the rehearsal
- Q22: Does the list get a tab "Perlu Tindakan Saya" with a badge at the menu item? → A: yes, as Transfer Stok and Stock Opname (user) → BR36
- Q23: May an approver who uploads or removes a photo of a BA still approve it? → A: no (user) → BR21
- Q24: May a maker remove a wrong photo before the approval? → A: yes. After the approval the proof is locked (user) → BR30, BR23
- Q25: Does the menu "Dokumen" of Stok FG and Stok RM link to the BA list, now that "Adjust" is gone? → A: yes (user) → BR37

Assumptions (the Ready stop shows them):
- ASSUMPTION A2: an item is not source and target in one BA. The user is not sure. It refuses a chain, such as A to B and B to C. No BA of December needs a chain, and its net result is hard to check for an approver.
- ASSUMPTION A8: an item with "Tidak dilacak stok" (P0b) cannot stand in a BA, because it has no stock. It applies when P0b is in `staging`. Today this is `FO-ALK` only.
- ASSUMPTION A9: at least one proof file is a photo, because the print shows it. A PDF alone is not enough.
- ASSUMPTION A10: a BA can print before its approval, with a watermark. The print has two signature boxes, for the maker and the approver, as the BA of QC has.
- ASSUMPTION A11: a line without a PO has no category. So it goes to each account that follows POs in any category.

A1, A3, A4, and A6 are confirmed (Q19, Q14, Q13, Q17). A5 and A7 are replaced (Q16, Q15).

## Ready

Ready: 2026-12-22, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7). The ASSUMPTION rows A2, A8, A9, A10, and A11 apply. The user answered Q22 to Q25 after the Ready stop, during the work on `ui.md`.

Change after the Ready (2026-12-24, approved by the user): this file follows the decisions of P3. Changed: one row of the Mapping, one line of the scope, and the reserved code `GB`. No rule or example changed.

Change after the Ready (2026-12-25, approved by the user with the Ready of the rework): returned goods can change their SKU with a BA before a rework. Changed: BR3, BR7, and BR16. No example changed. The examples stand in the rework file: Rework AC7 and AC8.

Change after the Ready (2026-12-28, approved by the user with the Ready of the opname of Gudang Return): a BA and an opname exclude each other.
- Changed: BR13, BR24, BR28, AC36, and W5. No rule or example is new. The examples of the two warnings stand in the opname file: Opname Return AC29 and AC39.
- In `ui.md`: the two warnings, and no BA action waits during an opname any more.

Change after the Ready (2026-12-29, approved by the user with the Ready of the go-live plan): a rehearsal and an opening count take the place of the parallel run, because the spreadsheet closes at once.
- Changed: the success signal, the deadline, W8, one line of the scope, C13, OQ2, OQ5, the list of missing materials, and one line of "For `ARC`". No rule or example changed.

SA hand-off (2026-12-22, holder Epheyy, SA executor Claude Code in this session):
- **Self-review SA:** pass. 37 rules, 56 examples, and 11 abuse cases. Each user answer (Q1–Q25) is in the docs. Each AC with a screen stands in `ui.md`. The permission matrix has no empty cell. The repo check scripts did not run, because Bun is not installed here.
- **What changes for existing code:** BR25 removes two requests and their side panel. BR15 adds a required field to the Warehouse, and its form moves to a side panel. BR26 adds a notification without one PO.
- **Not blocking the design:** OQ2 to OQ5 (production team). No question for the user is open.
- **Risk 1, the release order:** the manual adjust can end only when each live STANDARD Warehouse has its Kode gudang (BR25). Otherwise that Warehouse has no way to correct stock.
- **Risk 2, the name of GM:** the seed file has "Kandangan" and no "Manukan". Confirm the live name and slug of GM before the migration gives it `GRM`. A wrong match leaves GM without a code, and then risk 1 applies.
- **Open for `ARC`:** the list "For `ARC`" below, the endpoints with the mark "(ARC)" in `ui.md`, the route and folder names, and the tier.
- **Next:** `ARC`.

## Open questions

These do not stop the design.

- OQ2: `BA-PRD-QC-26-12-07`: is `DP-GGMFK` the right target? `BA-PRD-QC-26-12-01` moved the same item to `DP-GGMFK`. If yes, `MBMFK-GG` at GP is 472 and not 493, and `DP-GGMFK` is 212 and not 191. — owner: production team, blocks: nothing. The opening count of GP corrects the stock (Go-live BR14)
- OQ3: `FRM-QC-10`: did the goods come from new goods at QC, or from goods that production had rejected? `A10M-ONL` came on 1 December, before its first reject of December (3 December). — owner: production team and QC, blocks: nothing (Mapping)
- OQ4: `SP120P-ONL`: 1,346 came in at GM and 1,346 left GM on 17 December (`BA-GRM-2026-12-001`). Was it a return to the vendor, an exchange, or a correction? — owner: GM team, blocks: nothing (type LL)
- OQ5: Do these BAs exist on paper: V-05 (2 or 3 December), V-16 (7 or 8 December), QC-16 (15 or 16 December), and `BA-PRD-26-12-001`, `-002`, and `-004` to `-007`? If yes, their stock can be missing in the sheet. Did the display BAs move to the series `BA-PRD-26-12-NNN` on 18 December (008 and 009 are display BAs)? — owner: production team, blocks: nothing. The opening count corrects the stock (Go-live BR14)

Before the rehearsal (not part of this design):
- Add the missing RM items to ERP. The RM export of 2026-12-22 has 353 of the 439 workbook items, so 86 are missing. — owner: user
- 76 of the 86 have stock, a movement, or a recipe line in December. Four of them are in the log: `DP-MB120V1-BL-D`, `GB-2L`, `MB120V1-BL-D`, and `MBC-120BL-D`. A BA cannot name an item that ERP does not have.
- 28 of the 76 stand in the merged recipe list of P0b, on 99 lines of 70 products. ERP needs them before that list is loaded, which can be earlier than the rehearsal.
- 36 more materials with a rest in the tab `STOCK DISCONTINUE` are missing too. ERP needs them before the rehearsal (Go-live BR7). Three of them stand in the merged recipe list: `HTME-HOL`, `HTMP-GOR`, and `HTMP-HOL`. — owner: user
- The other 10 have no stock, no movement, and no recipe line. They stay out until someone needs them.
- The export leaves out items in Trash. The import preview shows such an item as "RM di trash". — owner: user

For `ARC`:
- The ledger allows one movement per posting group, item, Warehouse, and condition (`schema.prisma:5092`). AC8 and AC43 repeat an item, so the posting must add the quantities of an item first.
- Where the link from a movement to its BA stands, and how BR29 reads it.
- The lookup of BR10: a BA maker has no PO read key. The answer must hold the PO number and no more (AB7).
- The migration of the Warehouse codes in BR15. A live STANDARD Warehouse outside the list of BR15 needs a code from the user first. That list names the Warehouses of the deployment `mandalika`. The deployments `flamboyan` and `performance` run the same release, so their Warehouses need codes too (Go-live G12).
- The name of GM. The seed file has "Kandangan" and no "Manukan" (`apps/api/prisma/seed-data/warehouses.json`). The parity audit used the slug `grm-manukan` on a local copy (`docs/modules/item/release/parity-audit-mandalika.md:106`). Confirm the live name and slug of GM before the migration gives it `GRM`.
- BR8 and a line without a PO: the same item twice with "PO tidak diketahui" is a double line. A unique constraint with an empty PO does not catch it.
- The number of BR14. The sequence table of today has a type and a month only, and its month is UTC (`apps/api/src/lib/stock-document-number.ts:13-30`).
- The notification of BR26: a new type and source, a row without a PO or a category, and several POs in one BA.
- The print key. The `print-report` skill asks for a `*:print` key, but the QC BA prints with the read keys. BR32 proposes the BA read key.
- One request for all photo links of a BA, as final-decision BR52.
- The version of a BA after an upload or a removal of proof (AB6), and the fate of a removed file in the storage.
- The count of BR36: a new field of `GET /api/app/warehouse/my-tasks/count`, and a view of the list (ux-flow `api.md`, C6 and C8).
- The bell row of today is one button with one PO (`notification-list.tsx`). The new row has several links and its own mark-read action.
- After BR25, `warehouse:item-stock:{fg,rm}:write` covers the import "Saldo Awal" only. Its description must change.
- The module index `docs/modules/README.md` belongs to `ARC` (`docs/team.md`). Add the link to this file in the `warehouse` row.

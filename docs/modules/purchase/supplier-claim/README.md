# Purchase — supplier claim

Status: requirements Ready on 2026-12-31 (P10 of the Production roadmap), on `feature/supplier-claim`: no technical design and no code
Owner modules: backend `apps/api/src/modules/application/purchase/` and `apps/api/src/modules/application/qc/`, contract `packages/shared/src/purchase/` and `packages/shared/src/qc/`, frontend `apps/web/src/features/purchase/` and `apps/web/src/features/qc/` (`ARC` confirms)
Base paths: `/api/app/purchase/claim` and `/api/app/qc/return` (`ARC` confirms)
Plans: none yet

This file needs rules of other files:

- "P3 BRn" points to the production result: branch `feature/production-result`, `docs/modules/production/result/README.md`.
- "P8 BRn" points to the stock adjustment: branch `feature/stock-adjustment-ba`, `docs/modules/warehouse/stock-adjustment/README.md`.
- "Report BRn" points to the production reports: branch `feature/production-reports`, `docs/modules/production/report/README.md`.
- "Opname Return BRn" points to the opname of returned goods: branch `feature/stock-opname-return`, `docs/modules/warehouse/stock-opname-return/README.md`.
- "Receipt BRn" points to [receipt-flow](../receipt-flow/README.md), and "Items BRn" to [po-qc-items](../po-qc-items/README.md).
- "Decision BRn" points to [final-decision](../../qc/final-decision/README.md), and "Lot BRn" to [lot-inspection](../../qc/lot-inspection/README.md).

## Purpose

Material can come broken or incomplete from a supplier. The page "Klaim Supplier" collects each such quantity in one list.
Purchasing asks the supplier for it and records the answer. The claim stays open until the replacement or the money is there.
The document "Retur ke QC" brings the broken material of GP and GM to QC.
QC decides if the supplier caused the damage, and keeps the pieces until Purchasing releases them.

## Problem and impact

- **Problem 1.** GP types the pieces that came broken from a supplier, but nobody can act on this number. It has no PO, no pieces, and no answer of the supplier.
- **Problem 2.** Only goods that QC rejects at the arrival have a follow-up. It knows two answers: "Minta pengganti" and "Tutup kurang". Money from a supplier has no place.
- **Problem 3.** A complete PO takes no new shipment. So the replacement of material that broke later cannot come into ERP.
- **Who has it.** Purchasing, who must ask the supplier. QC, who keeps the broken pieces. GP and GM, who find them. The manager, who wants to know which supplier sends bad goods.
- **Outcome.** Purchasing opens one page and sees what each supplier still owes.
- **Success signal.** AC1–AC37 and AB1–AB8 pass. After the first month, each Temuan is in a claim or closed with a reason.

## Codebase findings

Read on 2026-12-30 at `staging` = `c1a997f0f`. The cited code and docs are the same at `5ef13c54c` (2026-12-31). The workbooks are live, so their counts hold for 30 December only.

### Production workbook (DECEMBER 2026)

- **Damage from a supplier stands in free notes.** From 17 to 28 December, 9 production days have 60 such notes in 36 of 82 requests. They name 1,734 units. [Certain]
- **One event is most of it.** 1,125 atomizers of one request came broken on 17 December. The other 59 notes have 609 units, and 32 of the 60 notes have 5 units or fewer. [Certain]
- **The notes explain 2,924 of the 3,175 typed rejects of these days.** 1,190 of them are damage by production. [Certain]
- **The cause depends on the material.** In the notes, 1,432 of 1,465 broken atomizers came broken from a supplier. No broken sprayer and no broken shrink wrap did. [Certain]
- **Broken goods also leave a Warehouse outside a production.** On 17 December, GP took out 6 `PHB110P-LAD` with a BA and the text "REJECT VENDOR TGL 7". On 29 December, GP took out 93 `MBC-120DB` with a new BA series for rejects, `BA-GP-RJTRW`. On the same day, GM took out 379 `DP-MB120V1-BL` with the comment "item tidak layak pakai". [Certain] The last two name no cause.
- **QC gave goods back to production.** On 1 and 15 December, 24 units came into GP with the form FRM-QC-10 and the notes "lolos toleransi QC" and "toleransi QC". [Certain] Production had probably rejected them before. [Likely]
- **"REJECT SEPT" is not the reject log of September.** It has a typed number for 95 materials, 7,438 units in total. 62 of them have no reject in the log, and no number is equal. [Certain] So somebody probably counted the goods that were kept. [Likely]
- **Suppliers send too few and too many.** Until 28 December, the log has 72 lines "MINUS VENDOR" with 399 units, and 75 lines "LEBIH VENDOR" with 3,154 units. [Certain]

### Purchasing workbook (WAREHOUSE RECEIVED ORDER)

- **It has no claim.** No cell of the 1,081 PO lines in "IMPORT'26" and "LOCAL'26" has a word for a reject, a claim, a return, or a replacement. The older tabs have no such column either. [Certain] Its cell comments could not be read.
- **A supplier often sends more than ordered.** 230 of 624 received lines have a surplus. Its median is 1.5% for import and 3.3% for local. [Certain] Nobody could say yet if this is an agreed spare (OQ2).
- **The item does not give the PO.** 155 of 271 received items have two POs or more. [Certain] `A10M-R` came on 12 February and on 20 April from three POs, and it broke on 17 December. [Certain]

### Company documents

- "Ketentuan Penomoran Dokumen" (15 November 2026) names the units "Gudang Retur" and "Gudang Reject", each with one job. [Certain]
- It also names two forms: FRM-PRD-15 "Formulir Retur Barang" of production, and FRM-QC-04 "Pemeriksaan Barang Retur Produksi" of QC. Both have the status Review. [Certain] So the way over QC is planned on paper. [Likely]

### ERP

- **A rejected arrival has a follow-up.** Each REJECT decision makes one row on the PO. Purchasing picks "Minta pengganti" or "Tutup kurang" once, with a reason (`reject-followup.service.ts:40`, `schema.prisma:4493`). [Certain]
- **"Minta pengganti" opens the PO again.** It lowers the received quantity, so the Open rises (`coverage.ts:43-49`). [Certain]
- **A PO line without an Open takes no shipment** (`coverage.ts:254-259`; Lot A4). The Open is never below 0 (`coverage.ts:62-67`). After a surplus of 60, a replacement of 6 leaves it at 0. [Certain]
- **Rejected RM has a place only at Gudang QC.** It leaves there by a disposal with proof and an approval (Items BR46, BR47). GP and GM hold no rejected RM (item-stock BR65). [Certain]
- **No document sends goods back to a supplier.** [Certain]
- **P3 keeps the number per cause, item, and request** (P3 BR9, BR12). It knows no PO (P3 W8). [Certain]
- **P8 has a PO on each line of a supplier difference** (P8 BR9), and Purchasing gets a notification (P8 BR26). Nobody can record what follows. [Certain]
- **A claim was agreed before.** "Purchase Module v2 Working Specification" (17 September 2026) confirms a Supplier Claim with five results: replacement, refund, credit note, next-PO compensation, and write-off. It must not rewrite a receipt, and its evidence needs attachments (D-24, D-25, V2-BR-060, V2-BR-061, §14). The V1.5 plan left it for later. [Certain]
- **The value of a difference was agreed too:** quantity × unit price of the PO, with the rate of the PO, and totals in IDR only (`docs/App/purchase/PRD.md` §12.2). The report of that section is not in the code any more. Only its menu entry stands in a comment (`sidebar.config.ts`). [Certain]
- **A corrected QC decision takes a replacement back.** Its follow-up ends, and the Open falls again (`reject-followup.shared.ts:178`). [Certain]
- **QC sees the supplier today,** in the list and the detail of Incoming (`incoming-list-table.tsx:98`). It reads by its own category keys and gets no price ([category-scope](../../qc/category-scope/README.md) BR2, BR8). [Certain]
- **The pages of QC say "Issue" for rejected goods** (Decision BR30). [Certain]

### Not found

- What happens with broken goods today. The user does not know it either, so the team must answer (OQ1).
- The time in which each supplier accepts a claim (OQ1).
- The text of FRM-PRD-15 and FRM-QC-04 (OQ3).

### Practice

- **Three kinds of compensation.** Business Central knows a refund, a replacement, and a lower price for damaged goods that the buyer keeps. One return can hold goods of several purchase documents. Source: <https://learn.microsoft.com/en-us/dynamics365/business-central/purchasing-how-process-purchase-returns-cancellations>
- **Blocked goods stay visible.** In Dynamics 365, stock with a blocked status is physical stock, but no production, sale, or transfer can use it. Source: <https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/inventory-statuses>

### Recommendation

Bring the broken pieces to QC, and let QC confirm the cause. ERP has the stock of rejected RM and its disposal there already. QC also stops damage by production that somebody typed as damage by a supplier (Report W13).
Then put all quantities that a supplier owes in one list, also the rejects at the arrival. This finishes the claim that Purchase v2 had agreed, in place of a second one beside it.

The alternative is a stock of rejected RM at GP and GM without a check. It needs new stock there, and nobody confirms the cause. The user chose the way over QC (Q2).

## Weak points of the request

1. **W1. Nobody has recorded a claim until now.** The page helps only when Purchasing really asks the suppliers. If they never replace anything, most Temuan end as "Tidak Diklaim" (OQ1).
2. **W2. The PO is lost with the box.** A loose cap has no label. GP and GM must send the Label QC of its box with the pieces. Without it, Purchasing can only guess the PO.
3. **W3. Damage shows late.** The atomizers of 17 December had been in the house for eight months or more. A supplier can refuse such a claim. The list shows the age of a Temuan, but not the age of the goods.
4. **W4. QC gets more work.** In December, this was about 7 lines per production day. Until the check, the pieces are in no stock, and Purchasing does not see them. Only the document shows them.
5. **W5. A small Temuan costs more than it brings.** 8 caps are worth CNY 8. Purchasing can close up to 25 of them at once (BR14).
6. **W6. The surplus may already pay for the damage.** ERP shows it and does not subtract it (Q11).
7. **W7. Money stands in two places.** A claim changes no payment and no PO. Purchasing types the discount in the next PO by hand, and ERP does not compare the two.
8. **W8. Held pieces fill the room.** An import claim can last months. Purchasing must release the pieces early when a photo is enough for the supplier.
9. **W9. A past month can change.** When QC checks a line of January in February, the damage report of January changes too (BR29).
10. **W10. Between the go-live and this slice, nothing claims.** Rusak vendor is a number only, and goods found in a Warehouse leave with a BA of type LL (P8).
11. **W11. QC could hide a mistake of its own.** A box that QC passed at the arrival can hold broken goods. QC then judges its own work. Purchasing sees each check with its photos.

## Terms

| Term | Meaning |
|---|---|
| Supplier | The party that GP and P8 call "vendor". The pages of Purchasing say Supplier, so this file does too (A1) |
| GP, GM | The production Warehouse and the RM Warehouse Gudang Manukan |
| Rusak vendor | The number that the recorder types in the result (P3 BR9). It is the opinion of production |
| Retur ke QC | The document with the broken material of one Warehouse and one date |
| Production line | A line of a Retur ke QC that comes from a result (BR1) |
| Warehouse line | A line of a Retur ke QC that staff of a Warehouse add (BR3) |
| Rusak dari Supplier | The pieces that the supplier sent broken, confirmed by QC |
| Bukan dari Supplier | The other broken pieces that QC received |
| Masih Layak | The pieces that production can use |
| Issue | The stock with the condition REJECT at Gudang QC (Decision BR30) |
| Temuan | One quantity of one item that a supplier sent broken or did not send |
| Klaim | The request to one supplier for one or more Temuan |
| Hasil | The answer of the supplier for a quantity of a line |
| Kelebihan Kiriman | What a supplier sent above the order of a PO line. It is received minus ordered, when above 0, plus the Masuk lines of approved V BAs with this PO |
| Izin Barang | What may happen with the pieces of a claim line at Gudang QC |
| Open | The quantity that a supplier still has to send for a PO line |
| V BA | A BA Penyesuaian Stok of the type V, Selisih Vendor (P8) |

## Actors and permissions

The position that holds a key is role data. The proposed names are for `ARC` to confirm.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Staff of GP and GM | See the Retur ke QC, and add, change, or remove a Warehouse line | `qc:return:read` and `qc:return:write` (new) | own Warehouses | planned |
| QC staff | Check a line, cancel a check, and record "Kirim ke Supplier" | `qc:return:decide` (new), and `qc:category:<category>:read` | all Warehouses; QC category of the PO | planned |
| QC staff | Dispose of Issue at Gudang QC | `warehouse:item-stock:rm:dispose`, and `:approve-dispose` for the approval | as today | implemented |
| Purchasing | Save claims, results, the Izin Barang, and "Tidak Diklaim" | `purchase:claim:write` (new), and `purchase:po:<category>:order` | PO category | planned |
| Reader (Purchasing, manager) | See Temuan, claims, and the recap | `purchase:claim:read` (new), and `purchase:po:<category>:read` | PO category | planned |

## Scope

In scope:

- The Retur ke QC for RM items of GP and GM, the check by QC, and the stock that it moves.
- One list of Temuan from four sources.
- Claims, the answers of the supplier, and the receipt of each result.
- The Izin Barang, the shipment back to a supplier, and the hold against a disposal.
- The recap per supplier, the CSV, and the print of a claim.
- Issue in the opname of Gudang QC.

Out of scope:

- **Payments.** A claim changes no price, no term, and no payment of a PO (Q4; Receipt D1).
- **A message from ERP to a supplier.** Purchasing sends the print or the photos by itself.
- **Damage by production.** P3 records it, and the pieces get no stock.
- **Finished products.** They have Gudang Reject, Gudang Return, and the rework (A2).
- **Old material that nobody uses any more.** It is not broken. `BA-GP-DRW-2026-12-001` shows that P8 needs a type for it.
- **A shortage that QC counts at the arrival.** The PO stays open for it, so the supplier still has to send it.
- **A limit that closes small Temuan by itself.** Purchasing decides (W5).

## Business rules

### Retur ke QC

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | At "Selesai Produksi" (P3 BR20), each Rusak vendor above 0 becomes a production line. It has the item, the quantity, and the request. It goes into the Retur ke QC of this GP and of the production date | user 2026-12-30 (Q2, Q5); P3 BR9 | service | planned |
| BR2 | New lines of one Warehouse and one date share one open Retur ke QC. When QC has checked all its lines, the document is "Selesai", and the next line of that date starts another one. A cancelled check (BR8) can open the older document again. A new line then joins the newer one. A document that loses its last line is "Dibatalkan". The number is `RQC-<Kode gudang>-YY-MM-NNN`, with the month of the date | user 2026-12-30 (Q5); P8 BR14 | service, DB constraint (number) | planned |
| BR3 | Staff can add a Warehouse line for material that they found broken outside a production. It needs an RM item, a quantity above 0 and at most Tersedia, and a reason. At most 5 photos are optional. Its date is the day of the save (WIB). The save reserves the quantity (Dipesan) | user 2026-12-30 (Q3, Q5); P8 BR16 | service, form | planned |
| BR4 | Until the check, staff of the Warehouse can change or remove a Warehouse line, and the reservation follows. A production line changes only with its result (BR9) | derived from Q5; S13 | service, form | planned |
| BR5 | QC checks one line at a time and types three numbers: Jumlah Diterima, Rusak dari Supplier, and Masih Layak. Jumlah Diterima starts with the quantity of the line and is never above it. Below it, a reason is needed. The other two are together at most Jumlah Diterima. ERP shows the rest as Bukan dari Supplier | user 2026-12-30 (Q2) | contract, service, form | planned |
| BR6 | QC splits Rusak dari Supplier into one or more parts that add up to it. Each part has a quantity above 0 and one of three: a lot code of a Label QC, a PO from the list of the item, or "PO tidak diketahui". A lot code gives the PO. ERP refuses a lot or a PO that does not hold the item, or that is outside the QC categories of the user. A part can have a note and at most 5 photos | user 2026-12-30 (Q6); P8 BR10; user 2026-12-31 (A3) | service, form | planned |
| BR7 | The save of a check moves the stock in one step, by the table below. Each movement names the Retur ke QC. The reservation of a Warehouse line ends | user 2026-12-30 (Q2); Items BR46; user 2026-12-31 (A4) | service | planned |
| BR8 | QC can cancel a check with a reason. The stock moves back in one step, the Temuan of the line end, and the line and its document wait again. This is refused when one of these Temuan is not "Belum Diklaim" any more, and while the result of the line is open again (BR9). It is also refused when the pieces are no longer in Issue, or no longer Tersedia at the Warehouse | derived from BR7; S13 | service | planned |
| BR9 | When a result is opened again (P3 BR28), its unchecked lines leave the document. The next "Selesai Produksi" makes them again. A checked line stays. The recorder cannot set its Rusak vendor below Jumlah Diterima, and cannot undo the start (P3 BR6). A Rusak vendor above the quantity of the checked line makes a new line with the difference. QC keeps its pieces: the reopening puts back the Terpakai minus Jumlah Diterima, and the next finish takes out the new Terpakai minus the same number | derived from BR1; P3 BR28 (changed) | service, page | planned |

Stock effect of a check (BR7):

| Quantity | Production line | Warehouse line |
|---|---|---|
| Rusak dari Supplier, and Bukan dari Supplier | goes into Issue. It left GP with the Terpakai | leaves GOOD of the Warehouse and goes into Issue |
| Masih Layak | goes back into GOOD of GP | stays in GOOD of the Warehouse |
| Not received | moves nothing | stays in GOOD of the Warehouse |

### Temuan

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR10 | A Temuan has a source, an item, a quantity, a date, and a PO or "PO tidak diketahui". The table below lists the four sources. Its status is "Belum Diklaim", "Dalam Klaim", "Selesai", "Tidak Diklaim", or "Dibatalkan" | user 2026-12-30 (Q3) | service | planned |
| BR11 | The list shows for each Temuan its age in days, its number of photos, its value, and the Kelebihan Kiriman of its PO line. The value is quantity × unit price of the PO, in the currency of the PO. The Kelebihan Kiriman changes no number | user 2026-12-30 (Q11); PRD §12.2; user 2026-12-31 (A6) | service, page | planned |
| BR12 | A correction of a QC decision ends its Temuan with "Dibatalkan", and so does a BA pembalik of a V BA. In a claim, the line stays visible and needs no Hasil. A Barang Pengganti of this line leaves the Open again, as today after a correction. When its goods have arrived, the PO line then has a surplus. A Hasil that was "Sudah Diterima" stays, and the claim shows a warning | P8 BR24; Receipt BR6 | service, page | planned |
| BR13 | While a Temuan is "Belum Diklaim", Purchasing can choose or correct its PO. The choice holds the POs of this item with a receipt on or before the date of the Temuan, the latest receipt first. A "Reject saat datang" keeps its PO | user 2026-12-30 (Q6) | service, form | planned |
| BR14 | Purchasing can tick 1 to 25 Temuan and close them with "Tidak Diklaim" and one reason. With a reason, Purchasing can open one again. A "Reject saat datang" gets "Tutup kurang" by this, and it stays closed, as today | user 2026-12-30 (Q4); Receipt BR6 | service, page | planned |

Sources of a Temuan (BR10):

| Source | Comes from | Date | Pieces in Issue |
|---|---|---|---|
| Rusak saat produksi | Each part of Rusak dari Supplier of a production line | the check | yes |
| Rusak di gudang | Each part of Rusak dari Supplier of a Warehouse line | the check | yes |
| Reject saat datang | Each "Tindak Lanjut REJECT" that waits (Receipt BR6) | the QC decision | yes |
| Kurang kirim | Each Keluar line of an approved V BA | the approval | no |

### Klaim

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR15 | Purchasing ticks 1 to 25 Temuan and saves them as one claim. Each is "Belum Diklaim" and has a PO, and all are from one supplier. The POs can differ. A Temuan is in at most one claim that is not cancelled | user 2026-12-30 (Q7) | service, DB constraint, page | planned |
| BR16 | The number is `KLS-YY-MM-NNN`, with the month of the save (WIB). A claim has the date of the request to the supplier, not after today, and an optional note | S10; P8 BR14 | contract, service | planned |
| BR17 | Purchasing can remove a line without a Hasil, but not the last line. Until the claim is "Selesai", Purchasing can add Temuan of the same supplier. "Batalkan Klaim" needs a reason and a claim without any Hasil. Its Temuan are then "Belum Diklaim" again | derived from Q7 | service, page | planned |
| BR18 | Purchasing types the answer of the supplier per line, as one or more parts. Their quantities add up to the quantity of the line. The table below lists the four Hasil | user 2026-12-30 (Q4); D-25 | contract, service, form | planned |
| BR19 | A saved Barang Pengganti raises the Open of its PO line by exactly its quantity. This also holds for a complete PO, and for a PO line with a surplus. The PO then takes a shipment for it, and the goods pass QC Incoming. Nothing else in a claim changes a PO. A Temuan alone changes no status and no indicator of a PO, except a "Reject saat datang", as today | user 2026-12-30 (Q4); Receipt BR6; Lot A4 (changed) | service | planned |
| BR20 | An amount is above 0 and in the currency of the PO. The form first shows quantity × unit price. A claim changes no price, no term, and no payment | user 2026-12-30 (Q4) | contract, service, form | planned |
| BR21 | A Hasil is "Dijanjikan" until Purchasing marks it "Sudah Diterima". The mark needs the data of the table below, and no date is after today. The PO of a Potong PO Berikutnya is another PO of the same supplier. ERP does not check the discount in it | user 2026-12-30 (Q8); user 2026-12-31 (A7) | service, form | planned |
| BR22 | Until it is "Sudah Diterima", Purchasing can change a Hasil with a reason. A changed Barang Pengganti lowers the Open again by its quantity. This is refused when less than that is free in the Open, because the goods have arrived or are on the way. After a cancel of the rest of the PO, the change stays possible | derived from Q8, BR19 | service | planned |
| BR23 | A claim is "Menunggu Supplier" while a line has no Hasil. It is "Menunggu Realisasi" while a Hasil is "Dijanjikan". After that it is "Selesai", and its Temuan too. A cancelled claim is "Dibatalkan" | user 2026-12-30 (Q8) | service, page | planned |
| BR24 | Purchasing can add at most 10 files to a claim: PDF, JPG, PNG, or WEBP, for example a credit note or the answer of the supplier. After "Selesai", no file can be removed. "Print PDF" shows the supplier, the number, and the date. Per line it shows the item, the PO, the supplier batch of a known lot, the quantity, the value, and the photos | Purchase v2 §14; user 2026-12-31 (A5); Decision BR43 | service, form, print | planned |
| BR25 | The section "Tindak Lanjut REJECT" of a PO becomes "Temuan dan Klaim". It shows each Temuan of this PO with its claim and its Hasil. Its dialog is gone, so each quantity is decided in one place | user 2026-12-30 (Q3); Receipt BR6 (changed); user 2026-12-31 (A8) | service, page | planned |

Hasil of a line (BR18, BR21):

| Hasil | Needs | "Sudah Diterima" needs |
|---|---|---|
| Barang Pengganti | quantity | the date of the arrival |
| Uang Kembali | quantity, amount | the date of the money |
| Potong PO Berikutnya | quantity, amount | the PO with the discount |
| Tidak Diganti | quantity, reason | nothing. It is finished at once |

Uang Kembali also stands for a credit note. For a "Reject saat datang", a Barang Pengganti is today's "Minta pengganti", and each other Hasil is "Tutup kurang".

### The pieces at Gudang QC

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR26 | Each claim line with pieces in Issue has an Izin Barang: "Tahan", "Kembalikan ke Supplier", or "Boleh Dimusnahkan". It starts with "Tahan", and only Purchasing changes it. A claim that is "Selesai" turns a "Tahan" into "Boleh Dimusnahkan" | user 2026-12-30 (Q9); user 2026-12-31 (A9) | service, form | planned |
| BR27 | A disposal (Items BR47) is refused above the Issue of the item minus its held pieces and minus other reservations. Held are the pieces of a Temuan that is "Belum Diklaim", and of a claim line with "Tahan" or "Kembalikan ke Supplier". Pieces that went back to the supplier are not held any more. When a Temuan becomes "Belum Diklaim" again, at most the free Issue of that moment is held for it. The message names the Temuan and the claims | user 2026-12-30 (Q9) | service, form | planned |
| BR28 | For "Kembalikan ke Supplier", QC records "Kirim ke Supplier" for one claim. It holds lines with this Izin Barang, and a quantity up to the rest of each line. It also has the date (not after today), the Surat Jalan number, and at most 5 photos. The save takes the pieces out of Issue. QC can reverse a wrong record once, in full, with a reason | user 2026-12-30 (Q9); S13 | service, form | planned |

### Reports, access, and start

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR29 | The damage report follows the check (Report BR12 to BR14, BR27, BR28). Rusak Vendor counts Rusak dari Supplier, and an unchecked line as typed. Bukan dari Supplier and pieces that QC did not receive count as Rusak Produksi, with the Bagian "Belum ditentukan". Masih Layak is no damage and lowers the Terpakai | user 2026-12-30 (Q10); user 2026-12-31 (A13) | service, page | planned |
| BR30 | "Per Supplier" shows each supplier with a Temuan in a range of months. It has the number of Temuan, the quantity per source, and the value in IDR by the rate of the PO. It also has the quantity that is not finished. An opened row shows the quantity per Hasil and of "Tidak Diklaim". The highest value stands first. A Temuan without a PO counts under "Belum diketahui". A "Dibatalkan" one does not count | user 2026-12-30 (Q12); PRD §12.2 | service, page | planned |
| BR31 | Each list of this file has 25 rows per page. "Belum Diklaim" and "Klaim Berjalan" start with the oldest row, and "Riwayat" with the newest. The user can filter by supplier, source, and item. "CSV" holds each row of the tab and its filters, by the limits of the other reports (item-stock BR36) | user 2026-12-30 (Q12); user 2026-12-31 (A14) | service, page | planned |
| BR32 | A user sees a Temuan and a claim only with the read key of its PO category. A Temuan without a PO needs at least one of these keys. QC sees the PO, its supplier, and the status of a claim, by its QC categories. GP and GM see the PO number and this status, but no supplier. None of the three sees a price | P8 BR34, AB7; category-scope BR2, BR8; S05 | service, page | planned |
| BR33 | The user who added a Warehouse line cannot check it. The user who made a check, a QC decision, or a V BA cannot save a claim, a Hasil, or "Tidak Diklaim" for its Temuan | S14; Receipt BR16; user 2026-12-31 (A10) | service | planned |
| BR34 | A saved check with Rusak dari Supplier sends one bell notification to the accounts of P8 BR34, but not to the actor. It names the document, and each part with its item, its quantity, and its PO | P8 BR26, BR34 | service, page | planned |
| BR35 | Each Retur ke QC, Temuan, and claim shows its history: each change with the user, the time, the old and new values, and the reason | S02, S14 | service, page | planned |
| BR36 | An opname of Gudang QC also counts Issue, for RM and FG items. It has one line for each item with Issue above 0. During the count, a check, a disposal, and "Kirim ke Supplier" are refused. During a count at GP or GM, a check of its lines is refused too, because Masih Layak changes its stock. A Warehouse line that waits for QC stops "Mulai hitung" at its own Warehouse (Opname Return BR16) | Opname Return OQ2; Items BR49 (changed); user 2026-12-31 (A11) | service, page | planned |
| BR37 | This slice starts after the go-live. Results, V BAs, and QC decisions from its release on make Temuan. A "Tindak Lanjut REJECT" that waits at the release becomes one too. Older broken goods come into Issue with the first opname of Gudang QC, without a Temuan | roadmap P10; user 2026-12-31 (A12) | release step | planned |

## Acceptance criteria

The server date is 12 January 2027. All stock at GP is GOOD.

People: R1 records results at GP. S1 is staff of GP. Q1 and Q2 are QC staff for IMPORT and LOCAL. B1 is Purchasing for IMPORT and LOCAL. B2 is Purchasing for LOCAL only.

| PO | Supplier | Category | Item | Unit price | Ordered | Received |
|---|---|---|---|---|---|---|
| PO-1 | X | IMPORT | `MB120V1-W` | CNY 4 | 5,000 | 5,060 |
| PO-2 | X | IMPORT | `MBC-120W` | CNY 1 | 5,000 | 5,000 |
| PO-3 | Z | IMPORT | `A10M-R` | CNY 6 | 9,000 | 9,000 |
| PO-4 | Z | IMPORT | `A10M-R` | CNY 6 | 5,000 | 5,000 |
| PO-5 | L | LOCAL | `PB2E-GOR` | IDR 250 | 12,000 | 12,000 |
| PO-6 | Y | IMPORT | `PHB120E-MAS` | CNY 9 | 2,000 | 1,000 |
| PO-8 | X | IMPORT | `MBC-120DB` | CNY 2 | 6,000 | 6,000 |

The rate of each CNY PO is 2,200. Lot LOT-A belongs to PO-1, LOT-B to PO-2, LOT-C to PO-6, and LOT-D to PO-8.
PO-7 is a newer PO of supplier X. Purchasing ordered it on 1 February 2027.
GP has 100 `MB120V1-W` and 500 `MBC-120DB`. Issue is empty at the start.

PA and PB have the production date 11 January:

| Request | Output | Item | Rusak vendor | Rusak produksi |
|---|---|---|---|---|
| PA | 2,000 `PP120E-MAS` | `MB120V1-W` | 13 | 3 |
| PA | | `MBC-120W` | 8 | 0 |
| PA | | `PHB120E-MAS` | 34 | 4 |
| PA | | `SPRY-G120` | 0 | 18 |
| PB | 1,000 `A10M-ROM` | `A10M-R` | 120 | 0 |

The Temuan after AC5, AC7, AC8, and AC11:

| Temuan | Source | Item | Quantity | PO |
|---|---|---|---|---|
| T1 | Rusak saat produksi | `MB120V1-W` | 6 | PO-1 |
| T2 | Rusak saat produksi | `MB120V1-W` | 3 | PO tidak diketahui |
| T3 | Rusak saat produksi | `MBC-120W` | 8 | PO-2 |
| T4 | Rusak saat produksi | `PHB120E-MAS` | 34 | PO-6 |
| T5 | Rusak saat produksi | `A10M-R` | 70 | PO-3 |
| T6 | Rusak saat produksi | `A10M-R` | 50 | PO-4 |
| T7 | Rusak di gudang | `MBC-120DB` | 80 | PO-8 |
| T8 | Kurang kirim | `PB2E-GOR` | 40 | PO-5 |
| T9 | Reject saat datang | `PHB120E-MAS` | 30 | PO-6 |

"Claim K1" is `KLS-27-01-001` with T1 and T3.

| ID | Rule | Criterion | Screen | Verified by |
|---|---|---|---|---|
| AC1 | BR1, BR2 | Given R1 finishes PA and then PB, then `RQC-PRD-27-01-001` of 11 January has four lines: `MB120V1-W` 13, `MBC-120W` 8, and `PHB120E-MAS` 34 with PA, and `A10M-R` 120 with PB. The 18 broken `SPRY-G120` make no line | Retur document | service test + QA black box |
| AC2 | BR2 | Given QC has checked the four lines of AC1, then the document is "Selesai". When another request of 11 January then finishes with 2 `MB120V1-W`, then a second document of 11 January has this line | Retur list | service test |
| AC3 | BR3 | Given S1 finds 93 broken `MBC-120DB`. When S1 adds them with "retak", then `RQC-PRD-27-01-002` of 12 January has the line. GP still has 500, with Dipesan 93 and Tersedia 407. A line of 501, a line without a reason, and a sixth photo are refused | Retur document | service test + QA black box |
| AC4 | BR4 | Given AC3. When S1 changes 93 to 90, then Dipesan is 90. When S1 removes the line, then Dipesan is 0. After the check, both are refused. S1 has no way to change `MB120V1-W` 13 of PA | Retur document | service test |
| AC5 | BR5, BR7 | Given `MB120V1-W` 13 of AC1. When Q1 types Jumlah Diterima 12 without a reason, then it is refused. With "1 tidak ditemukan", Rusak dari Supplier 9, and Masih Layak 2, the form shows Bukan dari Supplier 1. After the save, Issue has 10 and GP has 102. The missing piece moves nothing | check form | service test + QA black box |
| AC6 | BR5 | Given the same line, then Jumlah Diterima 14 is refused. With Jumlah Diterima 12, Rusak dari Supplier 10 and Masih Layak 3 are refused together | check form | contract test |
| AC7 | BR6 | Given the 9 of AC5. When Q1 enters 6 with LOT-A and 3 with "PO tidak diketahui", then T1 and T2 exist, and T1 has PO-1. LOT-B is refused, because it holds `MBC-120W`. Parts of 6 and 2 are refused. For Q1, the form shows PO-1 with supplier X and no price | check form | service test + QA black box |
| AC8 | BR7 | Given 93 of AC3. When Q1 types Jumlah Diterima 92 with a reason, Rusak dari Supplier 80 with LOT-D, and Masih Layak 5, then Bukan dari Supplier is 7. After the save, Issue has 87 `MBC-120DB`. GP has 413, and Dipesan is 0. Only the 80 become a Temuan, T7 | check form | service test |
| AC9 | BR8 | Given AC5 and AC7. When Q1 cancels the check with a reason, then Issue is 0 and GP has 100. T1 and T2 are gone, and the line waits with 13. The cancel is refused when T1 is in claim K1, and when GP has only 1 Tersedia. It is also refused while R1 has the result of PA open again | Retur document | service test |
| AC10 | BR9 | Given AC5, and `PHB120E-MAS` 34 is not checked. When R1 opens PA again, then the line with 34 is gone, and the line with 13 stays in the document. R1 cannot type 11 as Rusak vendor of `MB120V1-W`, and cannot undo the start. GP goes from 102 to 2,106: 2,016 used pieces without the 12 at QC. With 12, the finish passes, GP has 103, and no piece is missing any more. With 15, GP has 100, and a new line has 2 | result form (P3) | service test + QA black box |
| AC11 | BR10 | Given a V BA with `PB2E-GOR` Keluar 40 on PO-5 and `MB120V1-W` Masuk 5 on PO-1. When it is approved, then T8 exists, and the Masuk line makes no Temuan. When QC rejects 30 `PHB120E-MAS` of an arrival of PO-6, then T9 exists. When QC counts 950 of 1,000 sent pieces, then no Temuan exists, and the PO keeps an Open for the 50 | Klaim list | service test + QA black box |
| AC12 | BR11 | Given AC11, then T1 shows CNY 24, and Kelebihan Kiriman 65: 60 of PO-1 and 5 of the V BA. T2 shows "–" for both. T8 shows IDR 10,000 and Kelebihan Kiriman 0. T1 of 12 January shows 3 days on 15 January | Klaim list | service test + QA black box |
| AC13 | BR12 | Given T9 is in a claim with Barang Pengganti 30, and PO-6 has Open 1,030. When QC corrects its decision, then T9 is "Dibatalkan", and PO-6 has Open 1,000. Given T8 is in a claim without a Hasil. When its V BA is reversed, then the claim can finish without it. A Uang Kembali of T8 that was received stays, and the claim shows a warning | Klaim document | service test |
| AC14 | BR13 | Given T2. When B1 opens the choice of its PO, then it holds PO-1 and not PO-2. After the choice, T2 shows CNY 12. While T2 is in a claim, its PO cannot change. T9 offers no choice | Klaim list | service test + QA black box |
| AC15 | BR14 | Given B1 ticks T2 and T3. When B1 saves "Tidak Diklaim" with "di bawah 10 pcs", then both leave "Belum Diklaim" and stand in "Riwayat". B1 can open T3 again with a reason. When B1 closes T9 this way, then its follow-up on PO-6 has "Tutup kurang", and T9 cannot be opened again. Without a reason, nothing is saved | Klaim list | service test + QA black box |
| AC16 | BR15, BR16 | Given B1 ticks T1 and T3 and saves the date 12 January, then claim K1 has two lines, PO-1 and PO-2, and supplier X. With T4 ticked too, the save is refused, because Y is another supplier. With T2 it is refused, because T2 has no PO. A date of 13 January is refused. T1 cannot be ticked for a second claim | Klaim list | service test + QA black box |
| AC17 | BR17 | Given claim K1. When B1 removes T3, then T3 is "Belum Diklaim" again, and T1 can no longer be removed. When B1 adds T7 of supplier X, then K1 has it. When B1 cancels K1 with a reason, then all its Temuan are "Belum Diklaim". After the first Hasil, "Batalkan Klaim" is refused | Klaim document | service test |
| AC18 | BR18 | Given T3 with 8 in K1. When B1 enters Barang Pengganti 5 and Uang Kembali 3, then the line has both. Barang Pengganti 5 and Uang Kembali 2 are refused, because they make 7. Tidak Diganti without a reason is refused | Klaim document | contract test + QA black box |
| AC19 | BR19 | Given PO-1 with Open 0 and a surplus of 60. When B1 saves Barang Pengganti 6 for T1, then PO-1 has Open 6 and takes a shipment of 6. T4 alone leaves the status and the indicators of PO-6 as they are. T9 gives PO-6 the indicator "Masalah Pengiriman" until it has a Hasil | Klaim document, PO Tracking | service test + QA black box |
| AC20 | BR20 | Given AC18, then the form first shows CNY 3 for the 3 pieces. B1 can save CNY 2.50. An amount of 0 is refused. The terms, the payments, and the price of PO-2 do not change | Klaim document | service test |
| AC21 | BR21, BR23 | Given K1 without a Hasil, then it is "Menunggu Supplier". With the Hasil of AC18 and AC19 it is "Menunggu Realisasi". On 5 February, B1 marks both replacements with 3 February and the money with 5 February. Then K1 is "Selesai", and T1 and T3 too. A mark with 6 February is refused | Klaim document | service test + QA black box |
| AC22 | BR21 | Given a claim with T5 and T6 has Potong PO Berikutnya with CNY 420 and CNY 300. When B1 marks one, then the choice holds the other POs of Z, and no PO of X. For a claim of X it holds PO-7. Without a PO, the mark is refused | Klaim document | service test |
| AC23 | BR22 | Given AC19. When B1 changes the Hasil of T1 to Uang Kembali with CNY 24 and a reason, then PO-1 has Open 0. When 4 of the 6 have already arrived, then PO-1 has Open 2, and the change is refused. It is also refused when a shipment with the 6 is on the way. When Purchasing has cancelled the rest of PO-1, then the change passes, and the Open stays 0 | Klaim document | service test |
| AC24 | BR24 | Given K1 and two photos of T1. When B1 adds a credit note as a PDF, then K1 shows it with the user and the time. A ZIP file and an 11th file are refused. When B1 prints K1, then the PDF has supplier X, `KLS-27-01-001`, and 12 January. It has T1 with PO-1, the supplier batch of LOT-A, 6, CNY 24, and two photos. It has T3 with PO-2, the batch of LOT-B, 8, and CNY 8 | Klaim document | QA black box |
| AC25 | BR25 | Given K1. When B1 opens PO-1, then "Temuan dan Klaim" has T1 with "Dalam Klaim" and a link to K1. PO-6 shows T4 and T9 with "Belum Diklaim". No row has the old dialog | PO detail | route test + QA black box |
| AC26 | BR26, BR27 | Given Issue 10 `MB120V1-W` after AC5. Held are T1 with 6 and T2 with 3. When Q2 disposes of 2, then it is refused, and the message names K1 and T2. 1 passes. Given the 10 are still there, when B1 sets T1 to "Boleh Dimusnahkan", then 7 pass | Pemusnahan form, Klaim document | service test + QA black box |
| AC27 | BR26, BR27 | Given K1 is "Selesai" and T3 has "Tahan", then T3 has "Boleh Dimusnahkan". Given T2 is "Tidak Diklaim", then its 3 pieces are free too. Given QC has destroyed them, when B1 opens T2 again, then nothing is held for it, and its row says that no pieces are left | Klaim document | service test |
| AC28 | BR27, BR28 | Given T3 has "Kembalikan ke Supplier". On 14 January, Q2 records 8 with "SJ-RT-01". Then Issue of `MBC-120W` falls from 8 to 0, K1 shows the shipment, and nothing is held for T3. When 5 other `MBC-120W` come into Issue later, then a disposal of 5 passes. A shipment of 9 is refused, and T1 with "Tahan" is not offered. After a reversal with a reason, Issue has the 8 again, and they are held | Kirim ke Supplier | service test + QA black box |
| AC29 | BR29 | Given PA before the check of `MB120V1-W`, then the report shows Terpakai 2,016, Rusak Vendor 13, Rusak Produksi 3, and 0.8%. After AC5 it shows 2,014, 9, 5, and 0.7%. 2 of the 5 stand under the Bagian "Belum ditentukan" | Kemasan (P9) | service test + QA black box |
| AC30 | BR30 | Given all nine Temuan, and T2 has PO-1. When B1 opens January 2027, then the order is Z, Y, X, L. Z has 2 Temuan, 120 pieces, and IDR 1,584,000. Y has 2, 34 from production and 30 from the arrival, and IDR 1,267,200. X has 4, 97 pieces, and IDR 448,800. L has 1, 40, and IDR 10,000 | Per Supplier | service test + QA black box |
| AC31 | BR31 | Given 30 Temuan with "Belum Diklaim", then page 1 has 25 and page 2 has 5, with the oldest first. With the filter supplier X, only its rows stay. The CSV without a filter has 30 rows | Klaim list | service test + QA black box |
| AC32 | BR32 | Given B2, then the list has T8, and T2 while it has no PO. It has no T1, and the address of K1 is refused. When Q1 opens `RQC-PRD-27-01-001`, then T1 shows PO-1, supplier X, and "Dalam Klaim", and the answer holds no price. For S1 the answer holds no supplier either | Klaim list, Retur document | route test |
| AC33 | BR33 | Given S1 also has the QC key, then S1 cannot check the 93 of AC3. Given Q1 also has the keys of Purchasing, then Q1 cannot claim T1 and cannot close it | check form, Klaim list | service test |
| AC34 | BR34 | Given Q1 saves AC5 and AC7, then B1 gets one notification with `RQC-PRD-27-01-001`, 6 on PO-1, and 3 with "PO tidak diketahui". B2 gets one with the 3 only, and Q1 gets none. A check with Masih Layak only sends none | bell | service test + QA black box |
| AC35 | BR35 | Given AC23, then the history of K1 shows who saved the claim, the first Hasil, and the change with its reason. Each entry has its time and the old and new values | Klaim document | QA black box |
| AC36 | BR36 | Given an opname of Gudang QC after all checks, then "Issue" has `MB120V1-W` 10, `MBC-120W` 8, `PHB120E-MAS` 64, `A10M-R` 120, and `MBC-120DB` 87. During the count, a check is refused. Given the 93 of AC3 wait, then "Mulai hitung" at GP is refused, and the message names `RQC-PRD-27-01-002`. A waiting production line does not stop it. During the count at GP, Q1 cannot check a line of GP | opname page | service test |
| AC37 | BR37 | Given the release with a waiting "Tindak Lanjut REJECT" of 20, then it is a Temuan. A result from before the release has no line. Given 400 old `SP120P-NO1` in the first opname of Gudang QC, then Issue has 400, no Temuan exists, and a disposal of 400 passes | Klaim list, opname page | migration test + QA black box |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Double save | The save of a check, a claim, or a Hasil arrives twice | One effect; the replay gets the first answer | BR7, BR15, BR19 (idempotency key) | service test | planned |
| AB2 | Two buyers | B1 and another buyer save a claim with T1 at the same time | One claim has T1. The other save is refused and names T1 | BR15 | service test (parallel) | planned |
| AB3 | Supplier and price leak | S1 reads the answer of a Retur ke QC to learn a supplier, and QC reads it to learn a price | S1 gets no supplier, and nobody of both gets a price | BR32 | route test | planned |
| AB4 | Foreign category | B2 opens the address of K1, or the photo link of T1 | Refused, without a hint that it exists | BR32 | route test | planned |
| AB5 | Forged numbers | A quantity below 0, parts that do not add up, an amount of 0, or 26 Temuan in one save | 422; nothing changes | BR5, BR6, BR14, BR15, BR18, BR20 | contract test | planned |
| AB6 | Own work | A user with keys of two teams checks the own line, or claims the own check | Refused | BR33 | service test | planned |
| AB7 | Damage moved to the supplier | R1 types damage of Press as Rusak vendor to improve the KPI | QC finds Bukan dari Supplier, and the report counts it for production | BR5, BR29 | QA black box | planned |
| AB8 | Lost proof | QC destroys pieces while a claim waits | Refused. The message names the claim | BR27 | service test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact |
| C2 | Actors, permissions, scope | Clear | five new keys; Warehouse scope for GP and GM, PO category for Purchasing |
| C3 | Scope and non-goals | Clear | user Q2, Q3, Q4 |
| C4 | Rules and examples | Clear | BR1–BR37, AC1–AC37 |
| C5 | Data, lifecycle, delete strategy | Clear | BR8, BR12, BR17, BR28, BR35. Nothing is deleted after a check |
| C6 | States and transitions | Clear | BR2, BR10, BR21, BR23 |
| C7 | UX flow and list mode | Clear | [ui.md](ui.md); paged, 25 per page (Q12) |
| C8 | Edge, failure, and abuse cases | Clear | BR9, BR12, BR19, BR22, AB1–AB8 |
| C9 | Integrations and background work | N/A | no job and no import. ERP sends nothing to a supplier |
| C10 | Non-functional, privacy, compliance | Clear | about 7 new Temuan per production day. No personal data |
| C11 | Impact on modules and the contract | Clear | Changes to other slices; For `ARC` |
| C12 | Terminology | Clear | Terms |
| C13 | Completion signal | Clear | AC1–AC37 |

## Clarifications

### Session 2026-12-30

- Q1: What happens today with goods that a supplier sent broken? → A: not known, ask the team (user) → OQ1. The rules fit each answer
- Q2: Where do broken pieces of a production go? → A: to QC, and QC decides (user) → BR1, BR5, BR7
- Q3: Which findings stand in the list of Purchasing? → A: four: broken in a production, broken in a Warehouse, rejected at the arrival, and sent too few (user) → BR3, BR10, BR25
- Q4: Which results can Purchasing choose? → A: four: replacement, money back with the credit note, a discount in the next PO, and not replaced. ERP records the amount and changes no payment (user) → BR14, BR18 to BR20
- Q5: How do the pieces come to QC in ERP? → A: by themselves, in one document per day. Goods found in a Warehouse join it (user) → BR1 to BR3
- Q6: How does ERP know the PO? → A: QC types the lot code. Without a label, Purchasing chooses the PO later (user) → BR6, BR13
- Q7: What does one claim hold? → A: one supplier with as many POs as needed, and a result per item (user) → BR15, BR17
- Q8: When is a claim finished? → A: when its result was received (user) → BR21 to BR23
- Q9: May QC destroy the pieces during a claim? → A: no, they are held until Purchasing releases them (user) → BR26 to BR28
- Q10: Does the damage report follow QC? → A: yes (user) → BR29
- Q11: Does a surplus of the supplier lower the claim? → A: no. ERP shows it, and Purchasing decides (user) → BR11
- Q12: How does the page load, and does it need a recap per supplier? → A: 25 per page, with the recap (user) → BR30, BR31

The user confirmed these assumptions at the Ready stop on 2026-12-31. A8, A13, and A14 change the daily work the most:

- A1: The page has the name "Klaim Supplier", because each page of Purchasing in ERP says Supplier. The questions said "Klaim Vendor".
- A2: Only material of GP and GM goes into a Retur ke QC. A finished product keeps its own way.
- A3: A photo is optional. The list shows which Temuan have none.
- A4: Pieces with Masih Layak go back into the stock at once. GP does not confirm them.
- A5: Purchasing can print a claim as a PDF with its photos, and sends it outside ERP.
- A6: The Kelebihan Kiriman also counts pieces that GP or GM found too many.
- A7: Purchasing marks each result as received by hand.
- A8: The decision "Minta pengganti" or "Tutup kurang" moves from the PO to the claim.
- A9: When a claim is finished, its pieces may be destroyed without another permission.
- A10: Nobody checks or claims the own finding.
- A11: The opname of Gudang QC also counts the broken goods.
- A12: The slice starts after the go-live, and only with new findings. The old pile comes in with an opname.
- A13: A piece that GP typed as Rusak vendor, but that QC did not receive, counts as damage by production.
- A14: The list of Retur ke QC has 25 rows per page, too.

## Open questions

- **OQ1 (Purchasing, GM, and production; no. 20 and 50).** Are goods that a supplier sent broken kept, thrown away, or replaced today? How long after the arrival does each supplier accept a claim, and does it want the goods back? — blocks: nothing. It decides how much Purchasing can claim
- **OQ2 (Purchasing, no. 51).** Is the surplus of a delivery an agreed spare for broken pieces? — blocks: nothing. If yes, Purchasing closes such Temuan (BR14)
- **OQ3 (QC and production, no. 52).** Where is the "Gudang Reject", and does its staff belong to QC? What do FRM-PRD-15 and FRM-QC-04 ask? — blocks: the work instruction before the release, not the design
- **OQ4 (Purchasing).** In which language does an import supplier need the print? — blocks: nothing. The first version is in Indonesian, as each print of ERP

## Changes to other slices

P3, P8, the reports, and the opname are built before this slice. So their files stay as they are, and their first version works without it. `ARC` changes these rules with the design of this slice:

- **P3.** BR12: the Rusak vendor of a finished result waits in a Retur ke QC. BR6 and BR28 get the limits of BR9, and BR28 no longer puts back the pieces at QC. W8 and OQ5 end.
- **P8.** Broken material no longer leaves with a BA of type LL. An approved V BA makes Temuan. OQ3 ends, because Masih Layak covers these goods.
- **Production reports.** BR12 to BR14, BR27, and BR28 follow BR29 of this file. W8 and W13 get weaker.
- **Opname of returned goods.** BR1 and AC1 say that Gudang QC counts GOOD only. BR16 gets one more open document. W10 and OQ2 end for Gudang QC.
- **Stock recap** (branch `feature/stock-recap`). It gets three flows: "Retur ke QC", "Kembali dari QC", and "Kirim ke Supplier".
- **Purchase and QC.** Receipt BR6 and BR16, Lot A4, Items BR47, BR49, and BR50, and the PO detail change with BR19, BR25, BR27, and BR36.

## For `ARC`

- **One record per quantity.** `PurchaseRejectFollowup` needs a QC lot and a QC decision, and it has one outcome for the whole quantity. Three sources have neither, and a Hasil can have parts (BR18). Decide if it grows into the Temuan or stands behind it.
- **The Open after a surplus.** `coverage.ts` cuts the Open at 0. With a surplus of 60, a replacement of 6 stays invisible today. BR19 needs an Open of 6. `REJECT_REPLACE_REVERSAL` exists for BR22.
- **The purchase recommendation** counts the raised Open as goods on the way. That is wanted: the replacement needs no second purchase.
- **PO status.** Tracking shows "Masalah Pengiriman" for each waiting follow-up. With about 7 Temuan per production day, old POs would fill the list. So BR19 keeps the three new sources out of it.
- **Units.** A Temuan has the unit of the item. The Open and the price have the unit of the PO line. Convert with the frozen factor of the line (Items BR8).
- **The finish of P3 writes into another module.** Use an internal function inside its transaction (A02). A failure must stop the finish.
- **The change of BR22** compares with the arrival room (`arrivalRoomQty`), not with the Open. A cancel of the rest has already taken the quantity out of the order.
- **The hold of BR27** is calculated from the Temuan. Read it inside the transaction of the disposal, with a lock on the item.
- **Movements.** Each posting of BR7 and BR28 names its document, so that the stock recap can show it (stock recap W1).
- **The number of a document** follows the date for a Retur ke QC, and the save for a claim.
- **The category of a line.** Before the check, a line has no PO and so no category. Decide which QC user may check it when the item has POs of a category that the user does not hold.
- **The keys, the menu, and the routes.** The proposal stands in [ui.md](ui.md).
- **The module index.** `docs/modules/README.md` belongs to `ARC` (`docs/team.md`). Add the link to this file in the `purchase` row.

## Ready

Ready: 2026-12-31, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7). A1 to A14 are confirmed.

# Production — rework of returned and half-made finished goods

Status: requirements Ready on 2026-12-25 (the rework part of P12 of the Production roadmap), on `feature/production-rework`: no technical design and no code
Owner modules: backend `apps/api/src/modules/application/production/`, contract `packages/shared/src/production/`, frontend `apps/web/src/features/production/` (`ARC` confirms)
Base path: `/api/app/production/request` and `/api/app/production/result` of P1 and P3 (`ARC` confirms)
Plans: none yet

This file needs five documents that are not in `staging` yet:

- P1, the production request: branch `feature/production-request`, `docs/modules/production/request/README.md`. "P1 BRn" below points to it.
- P2, the material request: branch `feature/production-material-request`, `docs/modules/production/material-request/README.md`. "P2 BRn" points to it.
- P3, the production result: branch `feature/production-result`, `docs/modules/production/result/README.md`. "P3 BRn" points to it.
- P8, the stock adjustment (BA): branch `feature/stock-adjustment-ba`, `docs/modules/warehouse/stock-adjustment/README.md`. "P8 BRn" points to it.
- The opname of returned goods: branch `feature/stock-opname-return`, `docs/modules/warehouse/stock-opname-return/README.md`. "Opname Return BRn" points to it.

"Item-stock BRn" points to [item-stock](../../warehouse/item-stock/README.md), which is in `staging`.

## Purpose

A rework turns returned or damaged finished goods into good stock again.
ERP already keeps these goods in "Gudang Return". This file adds the way from there, through production, to good stock.
It closes Follow-up 4 of item-stock. It adds no document type: a rework is a production request of P1 with the Jenis Rework.
It also covers half-made goods: pieces that are filled but not packed.

## Problem and impact

- **Problem 1.** The output of a rework becomes good stock, but nothing takes the old pieces out. So a rework counts goods twice (P3 W2).
- **Problem 2.** ERP has no way from "Gudang Return" to good stock. Goods that can be repaired stay there.
- **Problem 3.** The spreadsheet does not record which goods went to production, who sent them, and what happened to the pieces that failed.
- **Problem 4.** Half-made goods have no place. Their materials are used, but the book still shows them as stock. An opname then books them as lost, and a later finish takes them again.
- **Problem 5.** Nobody sees where a returned piece came from, so nobody knows if QC must test it.
- **Who has it.** Admin Produksi, who plans the rework. The staff of Gudang FG, who hold the goods. The staff of GP, who repair them. QC, who tests goods that came back.
- **Outcome.** Each reworked piece leaves "Gudang Return" once and comes back as good stock once. Each failed piece stands in "Gudang Reject".
- **Success signal.** In the rehearsal before the first day, good stock plus return stock plus reject stock of an FG does not change through a rework. The go-live plan describes the rehearsal (`docs/modules/production/go-live/README.md` BR9 and BR10, on `feature/production-go-live`).
- **Go-live rule (user, P1).** The spreadsheet closes at once. P1, P2, P3 with P4, and this file go live together, with the opname of RETURN (A17).
- **Affected modules and data.** `production`, `item-stock` with its transfers and outlets, and P8. Read only: recipe, `item`, `warehouse/supply`.

## Codebase findings

Read on 2026-12-24 at `staging` = `72f15a9da`. The workbook (DECEMBER 2026) is live, so its counts hold for that time only.

### Workbook

- **Rework is no exception.** `OUTPUT REWORK` has 4,509 pieces on 14 of the 17 workdays from 1 to 19 December. The good output of the same days is 37,490. 4 of the 4,509 are pieces for a stress test of QC. [Certain]
- **Many small runs.** They are 70 runs of one FG on one day. 8 December has 14 FG, and five of them have only 1 or 2 pieces. [Certain]
- **Most of it is new packaging.** On 5, 7, 8, and 11 December, 2,121 reworked pieces used 2,263 hardboxes of the same FG. No other output of these days used them. [Certain] for the boxes. No oil and no bottle belongs to these pieces. [Likely]
- **Returned goods of a marketplace.** `A10M-HOL` 3 on 17 December has the text "REWORK MP". It used 3 shrink wraps and 1 `TRANS`. [Certain] for the use, [Likely] for the meaning of MP.
- **A change of the bottle.** On 18 December, `PP120E-ONL-D` 1,838 used new matte bottles, caps, and sprayers, but no hardbox and no oil. `DP120E-ONL-T-D` 42 has the text "PAKAI BOTOL DOFF". So the goods were probably the glossy `PP120E-ONL` before. [Likely], open as no. 2a in the question file.
- **Some rework uses oil.** On 4 December, 160 display pieces of `FO-GOR` were reworked with 160 new stickers. 7,910 ml `FO-GOR` belongs to no other output, and the 160 pieces need 6,160 ml. On 12 December, 30 pieces of `FO-KIS` need 429 ml, and 448 ml belongs to no other output. [Likely]
- **Half-made goods are recorded as rework.** On 5 December, `PP120E-SIG` used 81 bottles, caps, sprayers, and plate stickers, and 3,120 ml oil. That day has no output of it. On 16 December, 81 `PP120E-SIG` stand as rework, with boxes only. [Certain] for the numbers, [Likely] for the link.
- **Pieces can be missing.** On 18 December, the plan is 1,897 and the output 1,838. The sheet does not explain the 59 pieces. [Certain]
- **No record of the way.** The tab `RETUR` has columns for the returns, the deliveries to production, and the rest. They hold no number in October and in December. [Certain] It does not mean that there were no returns.
- **The source, in words.** The production team said on 22 December: rework comes from shop returns, or from damaged bottles of Gudang FG.
- **Why goods stay half-made, in words (user, 2026-12-25).** First case: an opname or a record had the wrong quantity of a material, or a PO came late, and the work had already begun. Second case: the team prepares goods for an urgent request.

### ERP

- **The stock of returns exists.** An FG item has the conditions GOOD, REJECT, and RETURN in each STANDARD Warehouse. RETURN shows as "Gudang Return" and means goods that can still be processed (item-stock BR65).
- **Returns already come in.** An outlet sends RETURN to its Warehouse with a transfer (item-stock BR78). The daily sales import books net customer returns (item-stock BR88). A Warehouse moves GOOD to RETURN with a reason (item-stock BR67).
- **RETURN has no way back to GOOD.** Item-stock Follow-up 4 waits for the production module. The user said on 2026-12-05: "Tunggu modul produksi".
- **REJECT has a way out.** "Pemusnahan" takes REJECT out of a Warehouse, with a proof and an approval (item-stock BR70).
- **A transfer can carry RETURN** from Gudang FG to GP and back, when one of them supplies the other (item-stock BR71; `transfer.shared.ts:449`).
- **RETURN is never "Tersedia".** So nobody can sell or send it as good stock (item-stock BR66).
- **A BA changes GOOD only** (P8 BR3). **"Saldo Awal" posts GOOD only** (item-stock BR44).
- **An opname counts GOOD only.** Nobody counts RETURN and REJECT. The user postponed this on 2026-12-05 (item-stock Follow-up 6).
- **ERP knows the outlet, but not in the balance.** A return transfer names its outlet. An outlet has the type RETAIL, ONLINE, or POPUP (`schema.prisma:952`). The move from GOOD to RETURN has free text only (`schema.prisma:5263`). The balance of RETURN is one number per item and Warehouse.
- **QC needs a PO.** The QC module cannot test goods of a rework (`schema.prisma`, `QCIncoming.po_id`).

### Not found

- A link between a returned piece and a production request.
- A document that turns RETURN into GOOD.
- The origin of returned goods as data, after they are mixed in one balance.
- A place for half-made goods.

### Practice

- **The bad item is a material of the rework.** In Dynamics 365, a rework order has a material line with the same item. Other materials can be added ([batch order](https://learn.microsoft.com/en-us/training/modules/get-started-production-control-dyn365-supply-chain-mgmt/batch-order)). Oracle issues the bad product to the rework order from stock, and the order puts it back as a finished item ([rework work orders](https://docs.oracle.com/en/cloud/saas/supply-chain-and-manufacturing/26a/faumf/overview-of-rework-work-orders.html)).
- **Cosmetic rules on returns.** The ASEAN guideline asks to store returned products apart, to check them before their release, and to keep records. It also asks for an extra test of a reprocessed product ([7.2 and 7.3](https://asc.com.ph/rules_by_category/cosmetics/asean-definition-of-cosmetics-and-illustrative-list-by-category-of-cosmetic-products/asean-guidelines-for-cosmetic-good-manufacturing-practice/)).

### Recommendation

Treat the returned pieces as one more material of the request. P1 checks them, P2 brings them, and P3 uses them at the finish. Then no new document and no second flow is necessary.
Half-made goods go the same way: they wait in "Gudang Return" of GP, and a rework finishes them. Each quantity in "Gudang Return" keeps its origin, so ERP knows which goods QC must test.

## Weak points of the request

1. **W1. RETURN needs an opname.** Today the opname counts GOOD only, so a lost piece stays in the book. The user wants RETURN counted too (Q15). No document can correct a wrong RETURN number today, because the adjust and the BA change GOOD only. The opname of returned goods closes this gap (Opname Return BR1).
2. **W2. The test is before the packing.** QC tests goods from outlets and marketplaces before the rework (Q13). Nobody tests the packed product. The ASEAN guideline asks for an extra test of a reprocessed product. A rework with new oil is the critical case.
3. **W3. The schedule does not show this work.** A rework has no planned minutes. The user confirmed it: a rework is extra work between the planned runs, not a routine (Q16).
4. **W4. Another SKU needs two documents.** A change of the SKU first needs a BA with a photo and a second person (BR7). Then the rework follows. For 18 December, this is 1,880 of 4,509 pieces, but only 2 of 70 runs.
5. **W5. A wrong SKU is not visible.** When Admin Produksi forgets the BA, the rework gives good stock of the old SKU. Only the test, or the count at Gudang FG, can find it.
6. **W6. A started request blocks an opname.** Its used materials leave the stock at the finish only. So an opname at GP cannot start before the request is finished, with its half-made pieces, and counted (Opname Return BR16).
7. **W7. The origin costs a change in finished code.** "Gudang Return" is already built with one balance (item-stock S7e, S7f). BR2 and BR4 change its transfers and condition documents.
8. **W8. Returns in another Warehouse are not in the list.** An outlet returns goods to the Warehouse that supplies it (item-stock BR78). When this is not Gudang FG, the goods first need a transfer. The page "Buat Rework" does not show them.
9. **W9. Sealed returns also cost a material.** An outlet can send goods back only as RETURN, also when they are only too many. They need a rework with at least one material before they are good stock again (Q9).
10. **W10. The forecast does not see half-made goods.** It reads GOOD only (item-stock BR10). So prepared goods do not lower the need, and the team can plan too much. Admin Produksi must look at the page "Buat Rework" first.
11. **W11. The origin is only as true as the shelf.** ERP keeps a number per origin, but the pieces look the same. Without separate or labelled shelves at Gudang FG and GP, a piece from an outlet can go out as "Rusak di Gudang". It then skips the test.
12. **W12. Half-made pieces of one FG can differ.** Some miss the box, others also the sticker. They share one number, and BR12 proposes the ticks of the newest result only.
13. **W13. A rework gets the materials last on its date.** Each other request of the same date comes first (P1 BR30). So a rework often shows "Bahan kurang" for its packaging. A material request can close it (P2).

## Terms

| Term | Meaning |
|---|---|
| Rework | A production request of P1 with the Jenis Rework |
| Gudang Return | The stock of an FG item with the condition RETURN at a Warehouse. In this file: RETURN |
| Gudang Reject | The stock of an FG item with the condition REJECT at a Warehouse. In this file: REJECT |
| Asal | Where a quantity of RETURN came from (table below). In this file: origin |
| GP | The production Warehouse of the request |
| Gudang FG | The Warehouse with the mark "Gudang Utama FG" |
| Barang asal | The returned or half-made pieces that a rework uses. In this file: source pieces |
| Tes QC | The check of the source pieces before the work. In this file: test |
| Gagal | The source pieces that the work itself broke. In this file: failed |
| Belum dikerjakan | The quantity of the request, minus the output, the failed pieces, and the pieces that did not pass the test. Some of them can still be missing at GP. In this file: not worked |
| Setengah jadi | Pieces of a production that are filled but not packed. In this file: half-made |
| Sudah diminta | The Kebutuhan of the source lines of an FG and origin, in rework requests before their "Selesai Produksi", without the cancelled ones |
| Bisa diminta | RETURN of an FG and origin at Gudang FG, on the way to GP, and at GP. The reservations of other documents and Sudah diminta are taken off. The reservations of reworks and of their material requests do not count twice. It is never below 0 |
| Tabel hari | All rework requests of one GP and one production date, in one table per step. In this file: day table |

| Asal | Comes in with | Test |
|---|---|---|
| Outlet | a transfer from an outlet of the type RETAIL or POPUP | needed |
| Marketplace | a transfer from an outlet of the type ONLINE | needed |
| Rusak di Gudang | a move from GOOD to RETURN: damaged in a Warehouse | optional |
| Produksi baru | a move from GOOD to RETURN: a defect of a new production | optional |
| Setengah jadi | the finish of a production (BR27) | optional |

## Actors and permissions

This file adds one permission key. The names of P1, P2, and P3 are for `ARC` to confirm.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Reader | See the rework requests | `production:request:read` (P1) | GP | planned |
| Admin Produksi | Create rework requests, one or many; ask for the source pieces | `production:request:write` (P1), `production:material-request:write` (P2) | GP | planned |
| Request acceptor | Accept or return a rework request of another person | `production:request:accept` (P1) | GP | planned |
| Staff of Gudang FG | Send the source pieces; count and receive the output | `production:material-request:deliver` (P2), `production:result:receive` (P3) | Gudang FG | planned |
| QC tester | Record and reopen the test | `production:rework:test` (new) | GP | planned |
| Staff of GP | Receive the source pieces; record the output, the failed pieces, and half-made pieces | `production:material-request:receive` (P2), `production:result:write` (P3) | GP | planned |
| BA maker and approver | Change the SKU of returned goods | the keys of P8 | the Warehouse of the BA | planned |

## Scope

In scope:

- The origin of each quantity in "Gudang Return".
- The source pieces as a line of a rework request, with the check, the delivery, and the use.
- The test by QC, the output, the failed pieces, and the pieces that nobody worked on.
- Half-made pieces at the finish of a production, and their rework.
- A page with the returned goods that creates many rework requests at once, and one table per step for all reworks of a day.
- The change of the SKU of returned goods with a BA of P8.

Out of scope:

- How goods get into "Gudang Return". Item-stock has this already.
- A direct way from "Gudang Return" to good stock without production, and a rework without a material (Q9).
- A test of the packed product, and test results as measured values.
- The opname of RETURN and REJECT. It has its own file (Opname Return; Q15, A17).
- The materials that come out of a failed piece.
- A claim to a vendor (P10), and planned minutes of a rework (P1 BR47).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A rework turns RETURN pieces of an FG into GOOD pieces of the same FG. No other action turns RETURN into GOOD, except the reversal of a condition document (item-stock BR68) | user 2026-12-24 (Q2); item-stock Follow-up 4 | service | planned |
| BR2 | Each quantity of RETURN has one origin. RETURN of an item at a Warehouse or an outlet is the sum of its origins | user 2026-12-25 (Q12) | DB constraint, service | planned |
| BR3 | RETURN at an outlet has the origin of the outlet type, and keeps it in the transfer to a Warehouse. Half-made pieces get theirs at the finish. In a move from GOOD to RETURN at a Warehouse, the user chooses "Rusak di Gudang" or "Produksi baru". Later, only an opname can change an origin, with a second person (Opname Return BR4, BR12) | user 2026-12-25 (Q12); user 2026-12-25 (A13); user 2026-12-28 (Opname Return) | service, form | planned |
| BR4 | Each document that takes RETURN out names the origin: a rework, a transfer, a move to REJECT, and a BA. More than the free quantity of this origin is refused. The pieces keep their origin in the next Warehouse and after a change of the SKU. A reversal puts back the same origin | user 2026-12-25 (Q12); item-stock BR72 | service, form | planned |
| BR5 | Each rework request has one source line: its own FG, with the condition RETURN and one origin, 1 per piece. The maker chooses the origin. The system adds the line, and nobody can remove it. It does not count as the ticked line that P1 BR7 needs, so each rework uses at least one material. It cannot be replaced with a Bahan pengganti (P3 BR32) | user 2026-12-24 (Q1, Q2, Q9); Dynamics 365 practice; user 2026-12-25 (A14) | service, form | planned |
| BR6 | P1 treats the source line as each other line: the check, the reservation at GP, the Urutan stok, and a shortage that never blocks. It reads RETURN of this origin in place of GOOD, and Gudang FG in place of GM (P1 BR52) | derived from Q1; P1 BR18, BR29, BR30 | service, page | planned |
| BR7 | Goods that must become another SKU first need a BA of the type TC (P8). The maker chooses the stock of the BA: "Stok Bagus" or "Gudang Return". With "Gudang Return", each line has two FG items and one origin. RETURN moves from the source item to the target item. All other rules of P8 hold | user 2026-12-24 (Q5); changes P8 BR3; user 2026-12-25 (A10) | service, form | planned |
| BR8 | The proposal of a material request from Gudang FG (P2 BR3, BR5) also has the source lines of the accepted rework requests of that day. Such a line shows "Return" with its origin and is not rounded. Its quantity is at most its Kekurangan. Nobody can add a RETURN line without a Kekurangan. After its start, a rework that needs a test asks for no more source pieces | user 2026-12-24 (Q6); user 2026-12-25 (A3) | service, form | planned |
| BR9 | The staff of Gudang FG sends the source pieces, and another person at GP counts and receives them, by P2 BR15 to BR23. The pieces keep the condition RETURN in each step, also in a difference | user 2026-12-24 (Q1); item-stock BR71 | service | planned |
| BR10 | The page "Buat Rework" lists each FG and origin with RETURN at Gudang FG or at GP: both quantities, Sudah diminta, and Bisa diminta. It has 25 per page, a search on SKU and name, and a filter for the origin | user 2026-12-24 (Q7, Q10) | service, page | planned |
| BR11 | On this page, the maker ticks 1 to 25 rows, enters a quantity for each, and chooses one GP and one production date. The ticks stay when the page or the search changes. The system creates one request of P1 per row, each with its own number. It saves all of them, or none. The normal form of P1 can create a rework too | user 2026-12-24 (Q7); workbook (up to 14 FG a day) | service, form | planned |
| BR12 | On this page, the maker chooses material categories for all rows, for example `SHRINK`. The system ticks each recipe line of these categories in the main option. For half-made goods, it ticks the packaging lines that the newest half-made result of this FG did not have. The maker can change the ticks of each row. A row without a ticked line refuses the save | derived from Q7, Q11; P1 BR7, BR13; user 2026-12-25 (A4) | service, form | planned |
| BR13 | The page shows the RETURN quantity of Gudang FG to a maker without access to that Warehouse. It shows no other stock of it. The source line of a request shows the status only (P1 BR24) | derived from Q6; as P2 BR10 | service | planned |
| BR14 | A rework with the origin Outlet or Marketplace needs a test of all its source pieces at GP before "Mulai Produksi". Without it, the start is refused. For another origin the test is optional | user 2026-12-25 (Q13) | service, page | planned |
| BR15 | In the test, QC enters the pieces that pass ("Lulus") and that do not ("Tidak lulus"). Together they are the source pieces that GP has for the request. A piece that does not pass needs a reason. A photo is optional | user 2026-12-25 (Q13); user 2026-12-25 (A15) | service, form | planned |
| BR16 | The save of the test moves the pieces that do not pass from RETURN to REJECT at GP. The Kebutuhan of the source line falls by them, so P2 proposes no replacement. Until the start, QC can open the test again, and these pieces go back. That is refused when they are no longer free in REJECT. After an opname at GP, the form shows a warning (Opname Return BR25). Nothing else can reverse this move | derived from Q13; item-stock BR67, BR68 | service | planned |
| BR17 | From the save of the test on, no other request takes the source pieces of this request, as after a start (P3 BR5). A user who saved the test cannot save or finish the result of that request | derived from Q13; P1 BR30; S14; user 2026-12-25 (A15) | service | planned |
| BR18 | The result form of a rework has the field "Gagal". It is a whole number of 0 or more, and empty counts as 0. Output plus failed is at most the pieces that GP has for the request. When a test is needed, only the pieces that passed count. The form shows the pieces that are not worked | user 2026-12-24 (Q3); user 2026-12-25 (A5) | service, form | planned |
| BR19 | In a rework, the system fills in the Terpakai of each ticked packaging line: (output + failed) × recipe quantity + rejects. The recorder can change it without a reason. An oil stays typed | user 2026-12-25 (Q14); workbook (5 to 11 December); changes P3 BR30 | service, form | planned |
| BR20 | "Selesai Produksi" (P3 BR20) also takes the output plus the failed pieces out of RETURN at GP. In the same step, REJECT of this FG at GP rises by the failed pieces. The recorder types no Terpakai for the source line. The finish is refused when GP has less usable RETURN, by the rule of P3 BR21. The output becomes GOOD at Gudang FG after the count of P3 BR25. This is the source that P3 BR30 needs | user 2026-12-24 (Q1, Q3); P3 BR21 | service, page | planned |
| BR21 | Source pieces at GP that are not worked stay RETURN there, and their reservation ends. The same holds after a cancel. The next rework of this FG and origin uses them first (P1 BR18), or a normal transfer brings them back to Gudang FG | user 2026-12-24 (Q3); item-stock BR71; user 2026-12-25 (A6) | service | planned |
| BR22 | In a rework, "Buat Permintaan untuk Sisanya" (P3 BR31) offers the pieces that are not worked. With 0 it is not offered | derived from BR18 | service, page | planned |
| BR23 | Until the request has "Selesai", its failed pieces are reserved in REJECT, and no other document can take them. A reopening (P3 BR28) takes them out of REJECT and puts all used pieces back into RETURN. After a different count (P3 BR26), the recorder types a broken piece as failed | user 2026-12-24 (Q3); item-stock BR72; user 2026-12-25 (A7) | service, page | planned |
| BR24 | After "Selesai", failed pieces leave GP with the "Pemusnahan" of today | user 2026-12-24 (Q3); item-stock BR70; user 2026-12-25 (A12) | – | exists |
| BR25 | A rework can have a ticked oil line. The rules of P3 for an oil then hold: ml or a calculation, and only the oil of its production day (P3 BR14, BR16, BR21, BR46). As for each line of a rework, 0 is allowed (P3 BR19). A rework has no leftover fields and uses no Racikan lama | workbook (4 and 12 December); user 2026-12-25 (A8) | service, form | planned |
| BR26 | The result form of a Produksi biasa and of a Sisa racik has the optional field "Setengah jadi", a whole number. Empty counts as 0. Output plus half-made is at most the quantity of the request. When it is above 0, the recorder ticks each packaging line that the half-made pieces already have, at least one. The Terpakai of such a line counts them too. The oil is typed as before | user 2026-12-25 (Q11); changes P3 BR10, BR31; user 2026-12-25 (A18) | service, form | planned |
| BR27 | At the finish, the used materials leave GP, and the half-made pieces become RETURN at GP with the origin Setengah jadi. Nobody can sell them. A rework with this origin finishes all of them or a part | user 2026-12-25 (Q11) | service | planned |
| BR28 | Until the request has "Selesai", its half-made pieces are reserved, so a reopening finds them. With the output 0, the request has "Selesai" at once. The recorder can then open it again as long as all its half-made pieces are free. After an opname at GP, the dialog shows a warning (Opname Return BR25) | derived from Q11; changes P3 BR24, BR29; user 2026-12-25 (A19) | service, page | planned |
| BR29 | The day table shows all rework requests of one GP and one production date. It has one table for each step: Terima, Tes QC, Mulai, and Hasil. Gudang FG has the table Hitung. It holds the rework outputs of all days that wait for its count, without materials. Each table has one row per request whose step is open for this user | user 2026-12-25 (Q14); user 2026-12-25 (A16) | service, page | planned |
| BR30 | One save in a day table does the step for all ticked rows, at most 25, or for none. The message names each row with a problem. Each request keeps its own number, stock posting, second person, and history. Each step can also be done on the page of one request | user 2026-12-25 (Q14); user 2026-12-25 (A16) | service, page | planned |
| BR31 | In the request list of P1, the tab "Perlu Tindakan Saya" also has rows for a tester. They are the reworks that need a test and have untested source pieces at GP. The badge counts them | derived from Q13; P1 BR45; ux-flow BR16, BR17 | service, page | planned |
| BR32 | The history of the request and the result also shows the source line, its origin, and the test. It shows the failed and the half-made pieces, with old and new values | P3 BR45; S02 | service, page | planned |

## States

A rework has the states of P1 and P3. An accepted rework that still needs a test shows the mark "Menunggu tes QC". The source pieces move like this:

| Step | RETURN at Gudang FG | RETURN at GP | REJECT at GP | GOOD at Gudang FG |
|---|---|---|---|---|
| Acceptance (P1) | – | reserved, when GP has some | – | – |
| Send and receipt (P2) | falls | rises by the counted pieces | – | – |
| Test (BR16) | – | falls by the pieces that do not pass | rises by them | – |
| Selesai Produksi (P3) | – | falls by output plus failed | rises by the failed pieces, reserved | – |
| Count of the output (P3) | – | – | the reservation ends | rises by the output |
| Reopening (P3) | – | rises again | falls again | – |

A production with half-made pieces: at the finish, RETURN at GP rises by them, with the origin Setengah jadi.

## Acceptance criteria

GP has the Kode gudang `PRD` and a supply route from WFG. WFG has the mark "Gudang Utama FG". S1 is Admin Produksi with access to GP only. A1 is an acceptor, R1 a recorder, and C1 a QC tester at GP. T1 receives at GP. G1 is staff of WFG. F1 counts at WFG. Today is 22 December. The materials at GP are enough. The numbers are close to 5, 8, and 18 December of the workbook.

| FG | Origin | RETURN at WFG | RETURN at GP | GOOD at WFG |
|---|---|---|---|---|
| `PP120E-SIG` | Outlet | 51 | 0 | 200 |
| `PP120E-SIG` | Rusak di Gudang | 9 | 0 | (same item) |
| `PW110E-LAD` | Marketplace | 50 | 0 | 100 |
| `PP120E-ONL` | Rusak di Gudang | 1,897 | 0 | 500 |
| `PP120E-ONL-D` | – | 0 | 0 | 0 |

Request RA is a rework of 51 `PP120E-SIG` with the origin Outlet for 22 December. Its ticked lines are `PHB120E-SIG`, `SP120E-SIG`, and `SHR-HB`. It is accepted. Each AC starts from here unless it says otherwise.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR5 | Given S1 creates RA, then it has the source line `PP120E-SIG` "Return, Outlet" 51 beside the three ticked lines. The form has no action to remove it. Without a ticked line, the save is refused. "Ganti Bahan" does not offer the source line. A Produksi biasa has no source line | request form (P1) | service test + QA black box |
| AC2 | BR2 | Given the table above, then the stock page shows 60 RETURN `PP120E-SIG` at WFG: Outlet 51 and Rusak di Gudang 9 | stock pages (item-stock) | service test + QA black box |
| AC3 | BR3 | Given WFG receives 5 RETURN `PP120E-SIG` from an outlet of the type RETAIL, then Outlet is 56. From an outlet of the type ONLINE, Marketplace is 5. When a user moves 3 GOOD to RETURN without an origin, then it is refused. With "Produksi baru" it is saved. No page changes an origin later, except an opname | condition form (item-stock) | service test + QA black box |
| AC4 | BR4 | Given 9 `PP120E-SIG` have the origin Rusak di Gudang. When a user moves 10 of this origin to REJECT, then it is refused, although 60 are there. When the 9 go to another Warehouse, they keep the origin. The reversal of a move to REJECT puts back the same origin | condition form, transfer (item-stock) | service test |
| AC5 | BR6 | Given RA before its acceptance, then the source line shows "Perlu dari Gudang FG". With the quantity 52, it shows "Kurang" and the mark "Bahan kurang", and the save passes | request form (P1) | service test + QA black box |
| AC6 | BR6 | Given GP has 30 RETURN `PP120E-SIG` of Outlet, then RA reserves 30. An accepted rework of 20 of Outlet for 23 December reserves 0. A rework with the origin Rusak di Gudang gets none of them | request (P1) | service test |
| AC7 | BR7 | Given G1 is also a BA maker. When G1 saves a TC BA at WFG with "Gudang Return", from `PP120E-ONL` to `PP120E-ONL-D` 1,897, then 1,897 are reserved. After another person approves it with a photo, RETURN is 0 and 1,897, both of Rusak di Gudang. GOOD of both stays 500 and 0 | BA form (P8), BA document (P8) | service test + QA black box |
| AC8 | BR7 | Given "Gudang Return", when a line has an RM item or a quantity above the free RETURN of its origin, then the save is refused. The type DT offers no "Gudang Return" | BA form (P8) | service test |
| AC9 | BR8 | Given S1 opens a material request for 22 December from WFG, then it proposes `PP120E-SIG` "Return, Outlet" 51. S1 can save 40. 52 is refused. S1 cannot add `PW110E-LAD` "Return" | material request form (P2) | service test + QA black box |
| AC10 | BR8 | Given WFG has only 45 of Outlet, then the proposal is 45 | material request form (P2) | service test |
| AC11 | BR9 | Given G1 sends 51, when T1 counts 50, then GP has 50 RETURN, and the document has "Ada Selisih" with 1. GOOD changes nowhere. When G1 receives, then it is refused | receipt form (P2) | service test + QA black box |
| AC12 | BR10 | Given RA, then the page shows `PP120E-SIG` Outlet with 51 at Gudang FG, 0 at GP, Sudah diminta 51, and Bisa diminta 0. After G1 sends 51, it shows 0, 0, 51, and 0. After the receipt it shows 0, 51, 51, and 0. `PP120E-SIG` Rusak di Gudang shows 9, 0, 0, and 9. With 30 rows, page 1 has 25 | rework form | service test + QA black box |
| AC13 | BR11 | Given S1 ticks `PP120E-SIG` Rusak di Gudang 9 and `PW110E-LAD` Marketplace 50 for GP and 23 December. When S1 saves, then two requests with their own numbers have "Menunggu Diterima". Given the recipe of `PW110E-LAD` has a line "tidak valid", then none is saved, and the message names this row | rework form | service test + QA black box |
| AC14 | BR12 | Given AC13, when S1 chooses `SHRINK`, `PACKAGING 110ML`, and `PACKAGING 120ML`, then the first row has `PHB120E-SIG` and `SHR-HB` ticked. The second row has `PHB110E-LAD` and `SHR-HB`. S1 can also tick `TS110E-LAD` in the second row only. A row without a tick refuses the save | rework form | service test + QA black box |
| AC15 | BR13 | Given S1 has no access to WFG, then the page shows 51 for `PP120E-SIG` Outlet at Gudang FG, and no GOOD quantity. S1 still cannot open the stock page of WFG. A user without access to GP cannot choose it | rework form | route test |
| AC16 | BR14 | Given GP has the 51 pieces of RA and no test, when R1 starts RA, then it is refused, and the message names the test. Given T1 counted 46 first and C1 tested them. When the other 5 arrive before the start, then the start is refused until C1 has tested them too. A rework with the origin Rusak di Gudang starts without a test | request (P1) | service test + QA black box |
| AC17 | BR15 | Given the 51 pieces of RA at GP, when C1 enters 50 Lulus and 0 Tidak lulus, then it is refused, because 1 is missing. 50 and 1 without a reason is refused. With "segel terbuka" it is saved | test form | service test + QA black box |
| AC18 | BR16 | Given AC17, then GP has 50 RETURN and 1 REJECT. When C1 opens the test again before the start and enters 51 and 0, then GP has 51 and 0. With 50 and 1, a new material request of that day proposes no `PP120E-SIG`. After the start, a new test is refused. Given the 1 REJECT is in a Pemusnahan, then it is refused too | test form | service test |
| AC19 | BR17 | Given C1 also has the key of a recorder, when C1 saves or finishes the result of RA, then it is refused | result form (P3) | service test |
| AC20 | BR18 | Given AC17 and the start of RA, when R1 enters the output 48 and 1 failed, then the form shows 1 not worked. An empty field counts as 0. 50 and 1, −1, or 1.5 is refused. Pieces that arrive after the start cannot be used in RA, because they have no test | result form (P3) | service test + QA black box |
| AC21 | BR19 | Given AC20 and 2 Rusak produksi of `PHB120E-SIG` in the Bagian Box, then the Terpakai is 51 `PHB120E-SIG`, 49 `SP120E-SIG`, and 49 `SHR-HB`. When R1 changes `SP120E-SIG` to 40, then it is saved without a reason | result form (P3) | service test + QA black box |
| AC22 | BR20 | Given AC20, when R1 finishes, then GP has 1 RETURN and 2 REJECT `PP120E-SIG`. GOOD at WFG stays 200. When F1 counts 48, it is 248 | result form (P3), receive form (P3) | service test + QA black box |
| AC23 | BR20 | Given AC20 and only 47 usable RETURN at GP. When R1 finishes with 48 and 1, then it is refused with 49 needed and 47 usable. No stock moves | result form (P3) | service test |
| AC24 | BR21 | Given AC22, then the 1 RETURN at GP is free. An accepted rework of 5 of Outlet reserves it. A transfer of 1 RETURN from GP to WFG passes when it is free. Given RA is cancelled after the receipt and before the test, then 51 are free | request (P1) | service test |
| AC25 | BR22 | Given AC22 and the count of F1, then the page offers a new rework of 1 piece, not 3. With 49 and 1 failed, it offers none | request (P1) | service test |
| AC26 | BR23 | Given AC22 before the count, when R1 opens the result again, then GP has 50 RETURN and 1 REJECT. Given F1 counted 47 because one piece broke. When R1 opens it again and finishes with 47 and 2 failed, then GP has 1 RETURN and 3 REJECT | request (P1) | service test |
| AC27 | BR23, BR24 | Given AC22 before the count. When a user puts 2 REJECT into a Pemusnahan or a transfer, then it is refused, because only the 1 from the test is free. After F1 counts 48, it passes | – | service test + QA black box |
| AC28 | BR25 | Given a rework of 110 `DW110E-GOR-T` with `FO-GOR` ticked, then its Kebutuhan is 4,235 ml. R1 enters the use in ml, and the form has no leftover field. With 4,300 ml received for that day, a use of 4,400 is refused, and 0 passes | result form (P3) | service test |
| AC29 | BR26, BR27 | Given a Produksi biasa of 81 `PP120E-SIG` without boxes. R1 enters 3,120 ml oil, the output 0, and 81 half-made, and ticks bottle, cap, sprayer, and plate sticker. When R1 finishes, then these four fall by 81 at GP. `PHB120E-SIG` and `SHR-HB` do not change. GP has 81 RETURN of Setengah jadi, and GOOD does not change | result form (P3) | service test + QA black box |
| AC30 | BR26 | Given a Produksi biasa of 1,000 `PP120E-SIG` with the output 900 and 100 half-made, and the ticks of AC29. Then the Terpakai is 1,000 bottles and 900 `PHB120E-SIG`. The output 950 with 100 half-made is refused, and 100 half-made without a tick too. The page offers no request for a rest. The form of a Rework has no field "Setengah jadi" | result form (P3) | service test + QA black box |
| AC31 | BR12, BR27 | Given AC29, when S1 ticks 30 of the 81 on the page "Buat Rework", then the system has ticked `PHB120E-SIG` and `SHR-HB`. It needs no delivery of source pieces and no test. When GP has no `PHB120E-SIG`, the material request of that day proposes 30. After its finish and its count, GOOD rises by 30, and 51 half-made pieces are left | rework form | service test + QA black box |
| AC32 | BR28 | Given AC29, when R1 opens the result again, then the half-made pieces are gone, and the materials are back. Given an accepted rework has reserved 30 of them, then it is refused, and the message names that request. Given AC30 before the count, then a rework reserves none of the 100 | request (P1) | service test |
| AC33 | BR29 | Given 14 reworks at GP for 23 December and one for 24 December, then the day table of 23 December has 14 rows. "Tes QC" shows C1 only the rows of Outlet and Marketplace that GP has received. "Terima" does not show A1 a request that A1 made | day table | service test + QA black box |
| AC34 | BR30 | Given AC33, when A1 ticks the 14 rows and saves, then each has "Diterima" with its own history. Given S1 changed one of them in the meantime, then none is accepted, and the message names it. When A1 removes this tick, 13 pass. In "Hitung", a row with another count gets "Hitungan Beda", and the other rows are received | day table | service test + QA black box |
| AC35 | BR32 | Given AC20 is saved, when R1 changes the failed pieces from 1 to 2, then the history shows both numbers, the user, and the time. It also shows the test of C1 with the reason | request (P1) | service test |
| AC36 | BR10, BR14, BR29 | Given no token, then each new route gives 401. Given a user without the key of an action, then that action gives 403 | – | route test |

| AC37 | BR17 | Given RA is for 23 December, and C1 has tested its 51 pieces. When a rework of 20 of Outlet for 22 December is accepted, then it reserves 0, although its date is nearer. RA keeps its 50. "Balik Dokumen" does not offer the move of the test | request (P1) | service test |
| AC38 | BR31 | Given the 51 pieces of RA arrive at GP, then RA is in the tab "Perlu Tindakan Saya" of C1, and the badge counts it. After the test it is gone. A rework with the origin Rusak di Gudang is not in it | request (P1) | service test + QA black box |

QA scope: report needed: black box AC1–AC38, white box BR1–BR32.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Good stock from nothing | The body of a rework result sends an output without a source line, or with another source item | Refused. The server reads the source line from the request | BR5, BR20, S10 | route test | planned |
| AB2 | Same pieces twice | Two rework requests finish at the same time with the same free RETURN | One of them wins. RETURN is never below 0 | BR20, D14 | service test | planned |
| AB3 | Double save | A save of many rows is sent twice | One effect per row. The replay gives the first result | BR11, BR30, S11 | route test | planned |
| AB4 | Hidden loss | R1 records lost pieces as failed | The failed pieces stand in REJECT and leave only with a proof and an approval | BR20, BR24 | service test | planned |
| AB5 | Return stock as good stock | A client sends a RETURN line in a material request without a Kekurangan, or asks GOOD for a source line | Refused | BR8 | route test | planned |
| AB6 | Other Warehouse | A user without access to GP saves a request for it, opens its day table, or reads its RETURN quantity | 404; the GP is in no list. The table Hitung needs access to Gudang FG only, and its answer has no material | S05 | route test | planned |
| AB7 | Around the test | S1 chooses the origin Rusak di Gudang for goods that came from an outlet | The source line gets only pieces of Rusak di Gudang. The goods of the outlet stay Outlet | BR3, BR4, BR6 | service test | planned |
| AB8 | Own test with act-as | R1 works as an account of QC, saves the test, and then records the result | 403 `ACT_AS_BLOCKED` | BR17, S14 | route test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact; workbook 2026-12-24; user 2026-12-25 |
| C2 | Actors, permissions, scope | Clear | Keys of P1, P2, P3, and P8, and one new key; access-scope |
| C3 | Scope and non-goals | Clear | user Q9, Q11, Q15 |
| C4 | Rules and examples | Clear | BR1–BR32, AC1–AC38 |
| C5 | Data, lifecycle, delete strategy | Clear | BR16, BR23, BR28: a posting is reversed, never deleted |
| C6 | States and transitions | Clear | States; P1 and P3 own the states |
| C7 | UX flow and list mode | Clear | user Q7, Q10 (paged, 25 per page), Q14 |
| C8 | Edge, failure, and abuse cases | Clear | BR16, BR21, BR23, BR28, AB1–AB8; opname as P3 BR38 |
| C9 | Integrations and background work | N/A | No file, no job, and no Google Sheets link |
| C10 | Non-functional, privacy, compliance | Clear | At most 14 runs a day in the workbook; W2 for the test. No personal data |
| C11 | Impact on modules and the contract | Clear | Changes to other slices; For `ARC` |
| C12 | Terminology | Clear | Terms. `docs/product-context.md` needs an update before the code (For `ARC`) |
| C13 | Completion signal | Clear | AC1–AC38; the rehearsal |

## Clarifications

### Session 2026-12-24

- Q1: How do the source pieces get from Gudang FG to GP? → A: Gudang FG sends them from "Gudang Return", and another person at GP counts them, as in P2. No extra approval (user) → BR6, BR9, BR20
- Q2: Can the source have another SKU than the output? → A: no, it must be the same SKU (user) → BR1, BR5
- Q3: What happens when not all pieces become good? → A: the failed pieces and the pieces that are not worked are kept apart. Failed goes to "Gudang Reject", the rest stays "Gudang Return" at GP (user) → BR18–BR24
- Q4: Are half-made goods a rework? → A: no (user). Q11 took the place of this answer
- Q5: How does returned stock change its SKU before a rework? → A: with the BA "Barang Tercampur" of P8, which then also works on "Gudang Return" (user) → BR7
- Q6: Who starts the delivery to GP? → A: Admin Produksi asks for it, as in P2 (user) → BR8, BR13
- Q7: How can the typing for many small reworks be less? → A: the maker ticks several rows in the list of "Gudang Return", and the system creates one request per row (user) → BR10–BR12
- Q8: Where do these rules stand? → A: in their own file and PR (user) → Status
- Q9: How do sealed returns, which need no material, become good stock again? → A: with a rework that uses at least one material, for example a new shrink wrap (user) → BR5. This confirms P1 A6
- Q10: Which list mode has the page "Buat Rework"? → A: 25 per page (user) → BR10

### Session 2026-12-25

- Q11: How are half-made goods recorded? They come from late material, or from goods prepared for an urgent request → A: as their own quantity at the finish. The used materials leave the stock at once. The pieces wait in "Gudang Return" of GP, and a rework finishes all or a part (user) → BR26–BR28. The reason for the change: with Q4, an opname books the used materials as lost, and the finish takes them again
- Q12: How exact is the origin of returned goods? → A: a balance per origin. ERP fills in outlet and marketplace, and the user chooses the origin of damaged good stock (user) → BR2–BR4
- Q13: Which rework needs a QC test, and when? → A: goods from outlets and marketplaces, before the packing (user) → BR14–BR17, BR31
- Q14: How can the steps be fewer without a loss of control? → A: one table per step for all reworks of a day. The system fills in the use of the materials, and the recorder changes what differs (user) → BR19, BR29, BR30
- Q15: Must an opname count "Gudang Return"? → A: yes, so that no goods get lost and the numbers stay right (user) → W1, Changes to other slices
- Q16: Does a rework need planned minutes? → A: no. It is extra work between the planned runs, not a routine (user) → W3

The user confirmed on 2026-12-25:

- A1: Only goods in "Gudang Return" can be reworked. Damaged good stock moves to "Gudang Return" first. The user added the origin to this step (Q12).
- A3: Admin Produksi cannot ask more source pieces than the rework needs. Other materials can be asked above the need (P2 BR8).
- A6: Source pieces at GP that are not worked stay there. Nobody must send them back on the same day.
- A7: Failed pieces can go into a Pemusnahan only after Gudang FG received the output. Before that, a wrong count could not be corrected.

Q9 took the place of A2, and Q11 took the place of A9 and A11. The user confirmed these assumptions at the Ready on 2026-12-25:

- A4: On the page "Buat Rework", the maker chooses the material categories once for all rows.
- A5: An empty "Gagal" counts as 0. The form shows the pieces that are not worked, so a forgotten number is visible.
- A8: A rework that needs oil follows the oil rules of P3. It has no leftover fields.
- A10: A BA on "Gudang Return" is for the type "Barang Tercampur" and for FG only. One BA works on one kind of stock.
- A12: The Pemusnahan of failed pieces follows the rules of today, with a proof and an approval.
- A13: There are five origins: Outlet, Marketplace, Rusak di Gudang, Produksi baru, and Setengah jadi. Each marketplace shop is an outlet of the type ONLINE.
- A14: One rework request has one origin. An FG with goods from an outlet and a marketplace gives two rows.
- A15: QC records each piece as passed or not passed. The tester does not type the result of the same request.
- A16: A day table holds the reworks of one GP and one production date, all at once and without pages. The table Hitung holds all outputs that wait. A save does all ticked rows, or none.
- A17: The opname of "Gudang Return" and "Gudang Reject" is a slice of its own, with its own discovery. It goes live together with this file, not after it.
- A18: A Produksi biasa and a Sisa racik can end with half-made pieces, a Rework cannot. The recorder ticks what the half-made pieces already have.
- A19: A result with half-made pieces only can be opened again, as long as nobody uses these pieces.
- A20: At the go-live, the stock of "Gudang Return" is typed in with its origin, half-made goods too. The used materials of half-made goods are not in the opening stock.

## Open questions

They do not block the design. The numbers in brackets are the numbers in the question file of the production team.

- **OQ1 (no. 2a).** Was the rework of 18 December a change from glossy to matte ONL? — blocks: nothing. It shows how often BR7 is needed
- **OQ2 (no. 30 and 31).** Where do most rework goods come from, and where are shop returns recorded today? — blocks: nothing. It decides the opening stock of "Gudang Return". In the first step of the go-live, shop returns come into ERP with the monthly opname (Go-live BR26). The answer shows if that is often enough
- **OQ3 (no. 32).** What happens today to pieces that fail? — blocks: nothing. BR24 covers each answer
- **OQ4 (no. 33).** Does the liquid stay in the bottle, or is it poured into a new one? — blocks: nothing. BR25 covers a refill with new oil
- **OQ5 (QC).** What does QC check on a returned piece, and does a rework with new oil need a second test after it? — blocks: nothing now (W2). Q13 answers no. 2b of the question file, and Q16 answers the question about the minutes
- **OQ6 (user with `ARC`).** Is each marketplace shop an outlet of the type ONLINE in ERP? — blocks: the automatic origin of BR3 for shops that are not

## Changes to other slices

The changes of P1, P2, P3, and P8 are done on their branches since 2026-12-25, with the approval of the user.
Item-stock and stock-opname are in `staging` already. BR2 to BR4 are built with this file. The opname of returned goods is Ready since 2026-12-28, in its own file (Opname Return).

- **P3 BR7, BR8, BR10, BR31, and form.** The field "Setengah jadi" with its ticks (BR26). The rest is the quantity minus the output minus the half-made pieces.
- **P3 BR54, and the terms Standar and Sisa Racikan.** They also count the half-made pieces.
- **P3 BR20, BR21, BR24, BR28, BR29, and W5.** The finish and the reopening also move RETURN and REJECT (BR20, BR23, BR27). A result with half-made pieces only can be opened again (BR28). So its confirmation does not say that it is final.
- **P3 BR25.** The receipt at Gudang FG also ends the reservation of the failed and the half-made pieces at GP.
- **P3 BR13, BR26, AC11, and Q10.** A Rework has the field "Gagal" (BR18). A piece that breaks before the count is typed there, not as Rusak produksi (BR23).
- **P3 BR14, BR19, BR30, AC31, and Q16.** The system fills in the Terpakai of a rework (BR19). A ticked oil of a rework can be 0 (BR25).
- **P3 BR30, BR31, AC32, and W2.** The source pieces are defined here (BR20). The new request for the rest follows BR22.
- **P3 BR2, BR37, and Q2.** The start of a rework can need a test (BR14). The source line cannot be replaced (BR5). The output still has no QC.
- **P3 receive list.** It gets the button "Hitung Rework" (BR29).
- **P1 BR7, BR52, and the table of the Jenis.** A rework also has the source line with its origin (BR5, BR6). "Out of scope" points to this file.
- **P1 BR30.** It takes no source pieces from a request with a test (BR17).
- **P1 BR45.** "Perlu Tindakan Saya" gets the rows of the tester (BR31).
- **P1 list and form.** The list gets the buttons "Buat Rework" and "Rework per Hari" (BR10, BR29). A Rework gets the field "Asal".
- **P2 BR3, BR5, BR8, BR9, and BR20.** A material request from Gudang FG can have RETURN lines with an origin (BR8, BR9).
- **P8 BR3, BR7, and BR16.** A TC BA can work on RETURN, once per pair and origin (BR7).
- **Item-stock BR65 to BR80.** Each RETURN quantity gets an origin (BR2 to BR4), also at outlets and in transfers. Follow-up 4 is done by this file, after the release.
- **Stock-opname (item-stock Follow-up 6).** The file Opname Return owns this change. It counts RETURN per origin and REJECT. It cannot start while a production is started or its output waits for the count (W6).
- **P13, the cutover.** A20 is a step of the go-live. The opening opname brings in RETURN with its origin (Go-live BR14, Opname Return BR21). "Saldo Awal" does not change, and it comes first only for a product without stock in ERP.

## For `ARC`

- **The link of each stock movement.** Each posting of this file must be traceable to its document from the first day. The movement names it, or the document keeps the posting group. The stock recap reads it (`docs/modules/warehouse/stock-recap/README.md`, on `feature/stock-recap`, BR4 and W1). Nobody can add the link later.
- **Origin.** The balance, the movements, and the reservations of RETURN need the origin. Decide if it is a part of the balance key or a table of its own. Existing RETURN stock needs a first value.
- **Condition on lines.** The lines of the production request, the material request, and the result need a condition and an origin. An item can stand twice in one document: GOOD as a component and RETURN as a source piece.
- **Reservation.** Item-stock BR72 already allows a reservation on RETURN and REJECT. The Urutan stok of P1 then needs one queue per item, condition, and origin.
- **A result that reserves stock.** From the finish to the receipt, the result reserves the failed and the half-made pieces at GP (BR23, BR28). The receipt posts at Gudang FG and releases it at GP.
- **Movements.** New: RETURN out, REJECT in, and half-made RETURN in at GP for a finish, and their reversal. The test moves RETURN to REJECT. The output is the posting of P3.
- **One step.** The finish posts materials, RETURN, and REJECT together, or nothing.
- **Many requests in one save.** BR11 and BR30 change up to 25 requests in one transaction. BR30 for "Hasil" posts the stock of all of them.
- **Categories.** BR12 reads the category of the RM item. FG components in a recipe have another category list.
- **Shelves.** The origin needs separate or labelled shelves at Gudang FG and GP (W11). This is a work instruction, not code.
- **Test key.** `production:rework:test` is new. The QC module stays as it is, because it needs a PO.
- **Freeze.** The opname freeze of item-stock BR73 also covers RETURN and REJECT. So the test, the finish, and the receipt of P2 wait at a frozen Warehouse.
- **Release order.** P1, P2, P3 with P4, and this file go live together, with the opname of RETURN (A17). Until then, do not release the Jenis Rework.
- Update `docs/product-context.md` with the terms, and link this module in `docs/modules/README.md`. Both need the owner position.

## Ready

Ready: 2026-12-25, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7).

Change after the Ready (2026-12-28, approved by the user with the Ready of the opname of Gudang Return): the opname has its own file.
- Changed: BR3, BR16, BR20, BR28, W1, W6, AC3, one line of the scope, "Changes to other slices", and Risk 2. New: W13. No rule or example is new.
- P1 BR30 now puts a rework behind each other request of the same date (Opname Return Q10).
- The lesson L655 of this branch is L684 now, because `staging` used L655 for another lesson, and later L669 too. Its rule also covers a reversal and a late entry.

Change after the Ready (2026-12-29, approved by the user with the Ready of the go-live plan): a rehearsal takes the place of the parallel run, because the spreadsheet closes at once.
- Changed: the success signal, C13, OQ2, and the line "P13, the cutover". No rule or example changed.

Change after the Ready (2026-12-29, approved by the user with the Ready of the reports): the damage of a rework gets a Bagian too (P3 BR60).
- Changed: AC21 and the result form in `ui.md`. No rule changed. "Gagal" pieces have no Bagian, because they are products and not materials.

Change after the Ready (2026-12-30, approved by the user with the cartons of P3): the number of cartons stays typed in a rework, because one carton can hold several products (P3 BR63).
- In `ui.md`: a text above the day table. No rule or example changed.

Change after the Ready (2026-12-30, approved by the user with the stock recap): one line for `ARC`, the link of each stock movement. No rule or example changed.

SA hand-off (2026-12-25, holder Epheyy, SA executor Claude Code in this session):
- **Self-review SA:** pass. 32 rules, 38 examples, and 8 abuse cases. Each user answer (Q1–Q16, A1–A20) is in the docs. Each AC with a screen stands in `ui.md`. The permission matrix has no empty cell. The repo check scripts did not run, because Bun is not installed here.
- **What is new for ERP:** a balance of RETURN per origin (BR2). A way from RETURN to GOOD (BR1). A finish that puts half-made pieces into RETURN (BR27). One save for a step of many requests (BR30). One new key, `production:rework:test`.
- **Read first:** the changes to P3. They touch its finish, its reopening, and its status "Selesai". P3 without them counts the materials of half-made goods twice when an opname comes in between (W6, lesson L684).
- **Risk 1, finished code:** the origin changes the balance, the transfers, and the condition documents of item-stock, which are in `staging` (W7).
- **Risk 2, the opname:** the go-live also needs the opname of returned goods (W1, A17). It is Ready since 2026-12-28, on `feature/stock-opname-return`.
- **Risk 3, the shelves:** the test depends on the origin, and the origin depends on separate shelves (W11).
- **Not blocking the design:** OQ1 to OQ6. OQ6 decides if the origin Marketplace can be filled in by ERP.
- **Open for `ARC`:** the list "For `ARC`" above, the endpoints with the mark "(ARC)" in `ui.md`, the route, folder, and key names, and the tier.
- **Next:** `ARC`.

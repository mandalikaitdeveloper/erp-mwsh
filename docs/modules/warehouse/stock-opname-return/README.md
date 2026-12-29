# Stock opname of Gudang Return and Gudang Reject

Status: requirements Ready on 2026-12-28 (a slice of the Production roadmap before the go-live), on `feature/stock-opname-return`: no technical design and no code
Owner modules: backend `apps/api/src/modules/application/warehouse/stock-opname/`, contract `packages/shared/src/warehouse/stock-opname/`, frontend `apps/web/src/features/warehouse/stock-opname/` (`ARC` confirms)
Base path: `/api/app/warehouse/stock-opname`
Plans: none yet

This file changes the stock opname that is in `staging`. It does not repeat its rules:

- "Opname BRn" points to [stock-opname](../stock-opname/README.md).
- "Item-stock BRn" points to [item-stock](../item-stock/README.md). Its BR8, BR13, and BR57 to BR64 are the rules of an opname on items.

It also needs five documents that are not in `staging` yet:

- P1, the production request: branch `feature/production-request`, `docs/modules/production/request/README.md`. "P1 BRn" points to it.
- P2, the material request: branch `feature/production-material-request`, `docs/modules/production/material-request/README.md`. "P2 BRn" points to it.
- P3, the production result: branch `feature/production-result`, `docs/modules/production/result/README.md`. "P3 BRn" points to it.
- The rework: branch `feature/production-rework`, `docs/modules/production/rework/README.md`. "Rework BRn" points to it.
- P8, the stock adjustment (BA): branch `feature/stock-adjustment-ba`, `docs/modules/warehouse/stock-adjustment/README.md`. "P8 BRn" points to it.

## Purpose

An opname counts all goods of a Warehouse: good stock, returned goods, and rejected goods.
Today it counts good stock only. This file adds "Gudang Return", with a count per origin, and "Gudang Reject".
It also stops an opname while a document can still change the same stock a second time.
It closes Follow-up 6 of item-stock for STANDARD Warehouses.

## Problem and impact

- **Problem 1.** Nobody counts returned and rejected goods. A lost piece stays in the book, and no document can correct the number.
- **Problem 2.** From the go-live on, the rework takes goods out of "Gudang Return" on most workdays. A wrong number there becomes a wrong rework request.
- **Problem 3.** A document can wait while an opname runs. The opname books its difference, and later the document books it again. Nothing in ERP stops this today.
- **Problem 4.** ERP has no way to type in the opening stock of returned and rejected goods.
- **Who has it.** The PIC and the approver of an opname. The staff of GP and Gudang FG, who hold the goods. Admin Produksi, who plans reworks from these numbers.
- **Outcome.** One opname covers all goods of the Warehouse. Each difference of returned or rejected goods has a reason and a second person.
- **Success signal.** Each STANDARD Warehouse has a posted opname with the three parts every month. After the posting, no older document changes the same stock again.
- **Go-live rule (user, Rework A17).** This file goes live together with P1, P2, P3 with P4, and the rework.
- **Affected modules and data.** `warehouse/stock-opname`, and the screens of the condition documents in `warehouse/stock`. P3 and P8 get one more check each. Read only: transfers, material requests, and `Penyerahan`.

## Codebase findings

The code was read on 2026-12-28 at `staging` = `6624961c4`, with the revision of the opname of that day (Opname BR28 to BR32). The workbooks were read on 2026-12-25. They are live, so their counts hold for that day only.

### Workbook

- **Returned goods have no place in the count.** The opname file of November has nine places, for example Pusat, Manukan, and Production. No tab, no report column, and no note names returned or rejected goods. [Certain] They can be inside the normal numbers. [Guessing]
- **A full count is large.** The list of GP in that file has 440 SKUs. [Certain]
- **The rework list is short.** `OUTPUT REWORK` of December has 4,535 pieces of 38 FG. [Certain]
- **A BA can come late.** Three BAs of GP have dates from 5 to 8 December. Their lines stand after the lines of 19 December. [Certain] So somebody wrote them late. [Likely]
- **Leftover mix is counted as oil today.** The tab of GP has the note "sisa racik dihitung ratio bibit". [Certain] for the note, [Likely] for the meaning.

### ERP

- **One line per item.** An opname can hold an item once (`schema.prisma:4958`). So two origins of one item have no place.
- **GOOD only.** The snapshot, "Tambah barang", and the posting name GOOD (`count.service.ts:55`, `:384`; `decision.service.ts:77`).
- **The list is wider than the count.** An item with a balance in any condition gets a line (`count.service.ts:47`). An FG at GP with returned goods only shows as good stock with 0.
- **"Mulai hitung" looks at no waiting document.** It checks the date, the Warehouse, and another active opname (`count.service.ts:79-107`).
- **Only the PIC enters numbers.** This holds for the count, a correction, and an added item (`count.service.ts:253`, `:405`, `:481`).
- **The PIC can correct a count after seeing the system number.** ERP keeps the first count and each correction (item-stock BR59).
- **The PIC can approve the own opname** with the key, also outside the tolerance (item-stock BR60).
- **The count CSV has the SKU and the count only** (`count-csv.utils.ts:9`). A SKU without a line is refused (`count.service.ts:309`).
- **A count file can shift.** On 2 December, the quantities in the file of GM stood 127 rows away from their SKUs. The opname was approved and posted ([stock-opname](../stock-opname/README.md), revision 2026-12-28). Now the preview shows each row before the save (Opname BR28).
- **An extreme difference needs a confirmation.** A line with the system quantity 0 and a count above 0 is always extreme (Opname BR29). The approver must confirm each one (Opname BR32).
- **The freeze already covers returned and rejected goods** (item-stock BR73). "Mulai Produksi" and the save of a BA move no stock, so the freeze does not stop them.
- **"Saldo Awal" posts GOOD only.** It refuses an item that already has stock or a movement in this Warehouse (item-stock BR43, BR44).
- **Gudang QC has an opname too.** It counts GOOD only ([po-qc-items](../../purchase/po-qc-items/README.md) BR49).
- **A `Penyerahan` of QC waits** until the destination receives it (po-qc-items, status `SENT`).
- **A receipt of a transfer can wait too.** The goods are counted, but the stock rises only after an approval ([transfer](../transfer/README.md) BR13, BR14). A return to the sender waits for the sender (transfer BR16).
- **A posted document can be reversed later**: a BA with a BA pembalik (P8 BR24), and a condition document with "Balik Dokumen" (item-stock BR68). A result with half-made pieces only can be opened again (Rework BR28).
- **A condition document has its own date**, up to six months back. The stock moves at the posting time (item-stock BR15).

### Not found

- A check for waiting documents before a count.
- A reason for a counted difference. Only a correction has one.
- A count of returned goods at an outlet (item-stock Follow-up 10).

### Practice

- **One line per kind of stock.** SAP EWM makes one item per stock type in the count document. It counts all stock types in one operation ([physical inventory document](https://help.sap.com/saphelp_ewm70/helpdata/en/4c/b4e7d54c1f1921e10000000a15822b/content.htm)).
- **Finish the entries first.** A guide asks to complete the data entry before the count. It also asks to keep newly received goods apart ([inventory count procedure](https://www.accountingtools.com/articles/inventory-count-procedure)).

### Recommendation

Keep one opname per Warehouse, and give it three tabs. Refuse the start while a document is open.
Ask a second person for each difference of returned or rejected goods, as P8 does for each BA.

## Weak points of the request

1. **W1. One absent person can stop a count.** The start needs each BA and Pemusnahan closed (BR16). Only its maker can cancel a BA (P8 BR19). So the page shows the list from the plan on (BR18), and the PIC can ask early.
2. **W2. Production stands still at GP during the opname.** This lasts from "Mulai hitung" to the posting (BR19). So plan the opname on a day without production, and approve it on the same day. During an opname at Gudang FG nobody can receive an output. So count each output before the first of the two opnames starts.
3. **W3. One wrong piece needs a full count.** The user accepts this (Q1). A wrong move to "Gudang Return" is different. Before the next opname, its document can be reversed without a count (item-stock BR68).
4. **W4. The origin is only as true as the shelf** (Rework W11). A count per origin needs separate or labelled shelves at Gudang FG and GP. Question no. 46 asks the teams.
5. **W5. The count of returned goods is less blind.** Its tab lists only goods that ERP has there. So the PIC knows that something must be there, but not how many. Goods that ERP does not have can be forgotten. "Selesai hitung" reminds the PIC of them.
6. **W6. Each Warehouse needs two people.** The first opname of a Warehouse with returned goods always has a difference. So it needs a PIC and another approver (BR12), also at a small Warehouse.
7. **W7. A late document can hide its age.** With the date of today, it shows no warning (BR20). Only the approver can see from the photo that the event is older.
8. **W8. Two habits at GP can give a wrong surplus.** The oil of a leftover mix left the stock when the production finished (P3 BR49). The broken bottles and caps of this production left it too (P3 BR20), but they can still stand at GP. A count of them books stock that does not exist. BR17 says so on the page.
9. **W9. The mark for swapped goods sees one SKU only.** A glossy bottle on the shelf of the matte one belongs to another SKU. It shows as two single differences (BR13).
10. **W10. Two places stay without a count.** These are rejected goods at Gudang QC, and returned goods at an outlet. The user expects the count of an outlet in the audit module of the Backoffice POS, which is in development (A1).

## Terms

| Term | Meaning |
|---|---|
| Opname | The stock opname of one Warehouse |
| PIC | The account that counts. The page shows it as "PJ SO" |
| GOOD | Good stock. The page shows it as "Stok Bagus" |
| RETURN | Returned, damaged, or half-made goods that can still be processed. The page shows it as "Gudang Return" |
| REJECT | Goods that cannot be used. The page shows it as "Gudang Reject" |
| Part | One of the three kinds of stock in an opname: GOOD, RETURN, or REJECT |
| Asal | Where a quantity of RETURN came from (Rework BR2, BR3). In this file: origin |
| Dokumen yang belum selesai | A document whose goods already moved, but whose stock is not posted yet (table below). In this file: open document |
| Jangan dihitung | Goods that stand in the Warehouse or are on the way, but are not its stock yet (table below). In this file: deliveries |
| GP | A production Warehouse |
| Gudang FG | The Warehouse with the mark "Gudang Utama FG" |

An open document stops the start of an opname (BR16):

| Open document | Stops an opname at | While it has the status | It ends with |
|---|---|---|---|
| Production request, each Jenis | its GP | Sedang Diproduksi, Menunggu Gudang FG, Hitungan Beda | the finish, also with half-made pieces, and the count of the output. Or the undo of the start (P3 BR6) |
| Production request, each Jenis | Gudang FG | Menunggu Gudang FG, Hitungan Beda | the count of the output (P3 BR25, BR26) |
| BA, also a BA pembalik | its Warehouse | Menunggu Persetujuan, Perlu Perbaikan | the approval or the cancel (P8 BR19, BR22) |
| Pemusnahan | its Warehouse | waits for approval | the approval or the cancel (item-stock BR70) |
| Receipt of a transfer, also from an outlet | the receiving Warehouse | the receipt has "Menunggu Persetujuan" | the approval or the refusal of the receipt (transfer BR13) |

A delivery does not stop the start, but the PIC must not count it (BR17):

| Delivery | The page names it at | While |
|---|---|---|
| Transfer, also from an outlet | the receiving Warehouse | it is sent, and nobody has counted it |
| Material request or oil return of P2 | the receiving Warehouse | it is sent and not received |
| `Penyerahan` of QC | the receiving Warehouse | it is sent and not received |
| Open difference of a transfer or of a document of P2 | the receiving and the sending Warehouse | it is open. The piece can still stand on either shelf |
| Output that a production finishes during an opname of Gudang FG | Gudang FG | it waits for the count |

A reversal can undo a posting that an opname has already corrected. These reversals show the warning (BR25):

| Reversal | Source |
|---|---|
| BA pembalik | P8 BR24 |
| "Balik Dokumen" of a condition document or of an outlet return receipt | item-stock BR68 |
| A result with half-made pieces only that is opened again | Rework BR28 |
| "Tes Ulang" of a rework | Rework BR16 |
| The reversal of a received `Penyerahan` of QC | [lot-release](../../qc/lot-release/README.md) BR19 |

## Actors and permissions

This file adds no permission key.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Reader | See the opname with its three parts, its open documents, and its deliveries | `warehouse:opname:read` | its Warehouses | planned |
| PIC | Count the three parts, add goods, and enter the reasons | `warehouse:opname:write` | its Warehouses | planned |
| Approver | Approve or return. With a difference in RETURN or REJECT, only a person who entered nothing in this opname | `warehouse:opname:approve` | its Warehouses | planned |
| Maker and approver of a BA | See the warning on a late BA | the keys of P8 | the Warehouse of the BA | planned |
| Maker of a condition document | See the warning on a late document | the keys of item-stock S7e | its Warehouses | planned |

## Scope

In scope:

- The three parts in each opname of a STANDARD Warehouse, with a count per origin.
- The reason and the second person for a difference in RETURN or REJECT.
- The refusal of the start while a document is open, for each STANDARD Warehouse.
- The list of deliveries that the PIC must not count.
- The warning on a document with a date before the last opname.
- The opening stock of RETURN and REJECT at the go-live.

Out of scope:

- A count of one part only (Q1).
- REJECT at Gudang QC (A1).
- Each count at an outlet. It belongs to the audit module of the Backoffice POS, which is in development (user, A1).
- RETURN and REJECT of RM items. ERP keeps none at a STANDARD Warehouse (item-stock BR65).
- A document that corrects RETURN or REJECT without a count.
- The tolerance and the approval of a difference in GOOD. They stay as they are.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | An opname of a STANDARD Warehouse counts the three parts together. The plan offers no choice of parts. An opname of Gudang QC stays as it is, with GOOD only | user 2026-12-25 (Q1); po-qc-items BR49; user 2026-12-28 (A1) | service, page | planned |
| BR2 | At "Mulai hitung", GOOD gets a line for each active item of the Warehouse type and each other item with GOOD above 0. RETURN gets a line for each item and origin above 0. REJECT gets a line for each item above 0 | changes item-stock BR13; Rework BR2; user 2026-12-28 (A2, A3) | service | planned |
| BR3 | The system quantity of a line is the stock of its part, and of its origin, at "Mulai hitung". Dipesan is included | item-stock BR58 | service | planned |
| BR4 | The PIC can add a line: an item in GOOD, an FG item with an origin in RETURN, or an FG item in REJECT. A line that exists already is refused. A new line in RETURN or REJECT has the system quantity 0 | item-stock BR13; derived from BR2 | service, form | planned |
| BR5 | A piece without a known origin counts as Outlet. The form says so next to the field "Asal". QC then tests it before a rework (Rework BR14) | user 2026-12-25 (Q3) | form, work instruction | planned |
| BR6 | The blind count holds for the three parts. Before the first "Selesai hitung", the page shows which goods ERP has in RETURN and REJECT, but no quantity | Opname BR10 | service, page | planned |
| BR7 | "Selesai hitung" needs a count in each line of the three parts. 0 is allowed. A count of an FG is a whole number. The page first asks if each shelf of RETURN and REJECT is counted, also goods without a line | Opname BR12, BR13; W5 | service, page | planned |
| BR8 | Each part has its own CSV template and upload, in its tab. GOOD keeps the file of today, with the SKU and the count. RETURN has the SKU, the origin, and the count. REJECT has the SKU and the count. The three files have different headers, so a file in the wrong tab is refused | user 2026-12-28 (A4); item-stock BR62; Opname BR28 | service, page | planned |
| BR9 | The tolerance works for GOOD only. A line of RETURN or REJECT "differs" when its first count or its count of now is not the system quantity. One line that differs sets the status "Menunggu approval", whatever its size | user 2026-12-25 (Q4); user 2026-12-28 (A8) | service | planned |
| BR10 | After "Selesai hitung", the PIC enters a reason for each line that differs. One reason can fill several lines. A new count of a line clears its reason. When a correction brings a line to the system quantity, the reason of the correction is enough | user 2026-12-25 (Q4); item-stock BR59; user 2026-12-28 (A9) | service, page | planned |
| BR11 | The approval is refused while a reason is missing. The message names each line without one | derived from BR10 | service, page | planned |
| BR12 | When a line differs, only a person who is not the PIC can approve. This person has also entered no count, no line, and no reason in this opname. When no line differs, item-stock BR60 holds | user 2026-12-25 (Q4); S14 | service, page | planned |
| BR13 | When one SKU has a line with a shortage and another line with a surplus, both lines show the mark "Mungkin tertukar". The approver sees the marked lines first. The mark refuses nothing | derived from Rework BR1, BR3, BR14; user 2026-12-28 (A10) | service, page | planned |
| BR14 | The posting puts each difference into its part and its origin, all lines or none. Each movement names the opname. A movement of RETURN also names its origin | Opname BR20; Rework BR2 | service | planned |
| BR15 | An opname can put RETURN or REJECT below its reservations. Each reservation of a transfer then stays, and the transfer is held until its maker lowers it (item-stock BR61). At GP, the production requests keep theirs first. When the stock does not cover the requests, the last one in the Urutan stok loses first (P1 BR42) | user 2026-12-28 (A14, Q9); item-stock BR61; Rework BR6 | service | planned |
| BR16 | "Mulai hitung" is refused while the Warehouse has an open document (table in Terms). The message names each one with its number and its status | user 2026-12-25 (Q2); user 2026-12-28 (A5); lesson "Test an opname before the posting" of the rework | service, page | planned |
| BR17 | A delivery (table in Terms) does not refuse "Mulai hitung". The page names it under "Jangan dihitung", and it is received after the opname. At a GP, the page also names two things that are not counted: leftover mix, and broken materials of a finished result | user 2026-12-25 (Q2); item-stock BR57; P3 BR20, BR49; user 2026-12-28 (A6) | service, page | planned |
| BR18 | The page shows the open documents while the opname is planned, and the deliveries until its end. It shows the kind, the number, and the status, also to a user who cannot open the document. Only a user who can open it gets a link | derived from W1; as P2 BR10; user 2026-12-28 (A7) | service, page | planned |
| BR19 | From "Mulai hitung" until the end of the opname, the Warehouse refuses "Mulai Produksi" and each save of a BA | user 2026-12-25 (Q7); changes P3 BR38 and P8 BR28; user 2026-12-28 (A12) | service | planned |
| BR20 | A BA or a condition document can have a date on or before the posting day of the last opname of its Warehouse. Then the form shows a warning that names this opname. The approver of the BA sees it too. The save passes | user 2026-12-25 (Q6); user 2026-12-28 (A11) | service, form | planned |
| BR21 | The first opname after "Saldo Awal" gives the opening stock of RETURN and REJECT. The PIC adds each line with BR4 or BR26. The reason and the second person are needed as always. "Saldo Awal" does not change | user 2026-12-25 (Q8); item-stock BR43 | service, cutover | planned |
| BR22 | The page shows the accuracy for each part. The opname list shows the accuracy of GOOD, so it stays comparable with older opnames | Opname BR16; user 2026-12-28 (A13) | service, page | planned |
| BR23 | "Perlu Tindakan Saya" shows an opname to its PIC while a reason is missing. After that, it shows it to each user who may approve it (BR12) | changes ux-flow BR20 | service, page | planned |
| BR24 | The opname keeps the history of each line: the first count, each correction, each reason, also a cleared one, and the approval. Each entry has the user and the time | user 2026-12-28 (A8); S02, S14; item-stock BR59 | service, page | planned |
| BR25 | An opname can already have corrected a wrong posting. So each later reversal that posts at this Warehouse shows the warning of BR20, when the original posted before the last opname. The table in Terms lists the reversals | derived from Q6; user 2026-12-28 (A15) | service, form | planned |
| BR26 | In the files of RETURN and REJECT, a row without a line adds this line, and the preview marks it as new. In the file of GOOD, such a row is refused, as today | user 2026-12-25 (Q8); item-stock BR62 | service, page | planned |
| BR27 | The rules on extreme differences (Opname BR29 to BR32) hold for each line of the three parts. So each added line of RETURN or REJECT with a count above 0 is extreme. The list that the approver confirms also shows the part and the origin | Opname BR29 to BR32; derived from BR4 | service, page | planned |

## States

An opname keeps its states. This file changes their conditions:

| Status | What changes |
|---|---|
| Direncanakan | The page lists the open documents. "Mulai hitung" needs an empty list (BR16, BR18) |
| Sedang dihitung | The PIC counts in three tabs. No new open document can start at this Warehouse (BR19) |
| Selesai dihitung | No line of RETURN or REJECT differs, GOOD is inside the tolerance, and no line is extreme (Opname BR30). The PIC posts, as today |
| Menunggu approval | First the PIC enters the reasons (BR10). Then another person approves or returns (BR12) |
| Diposting, Dibatalkan | The freeze ends, as today |

## Acceptance criteria

WFG is an FG Warehouse with the mark "Gudang Utama FG". GP is an RM Warehouse with the Kode gudang `PRD`. Both have the tolerance 5 %.
K1 is the PIC at both, and also has the key `warehouse:opname:approve`. V1 is another approver at both. B1 makes BAs, R1 records productions, and F1 counts outputs at WFG.
Today is 26 December, the day of both plans. No document is open. ERP has only these items:

| Item | Type | GOOD at WFG | RETURN at WFG | REJECT at WFG | GOOD at GP | RETURN at GP | REJECT at GP |
|---|---|---|---|---|---|---|---|
| `PP120E-SIG` | FG | 200 | Outlet 51, Rusak di Gudang 9 | 3 | 0 | Outlet 10, Setengah jadi 81 | 2 |
| `PW110E-LAD` | FG | 100 | Marketplace 50 | 0 | 0 | 0 | 0 |
| `PP120E-ONL` | FG | 500 | Rusak di Gudang 20 | 0 | 0 | 0 | 0 |
| `PP120E-ONL-D` | FG | 0 | 0 | 0 | 0 | 0 | 0 |
| `MBMFK-SP` | RM | 0 | – | – | 1,000 | – | – |
| `SHR-HB` | RM | 0 | – | – | 5,000 | – | – |

Each AC starts from here unless it says otherwise. A line that an AC does not name is counted without a difference.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given K1 makes a plan for WFG, then the form has no choice of parts. After "Mulai hitung", the page has the tabs Stok Bagus, Gudang Return, and Gudang Reject. An opname of Gudang QC has no tabs and counts GOOD only | plan form, opname page | service test + QA black box |
| AC2 | BR2 | Given "Mulai hitung" at WFG, then Stok Bagus has 4 lines, also `PP120E-ONL-D`. Gudang Return has 4 lines, and `PP120E-SIG` stands there twice. Gudang Reject has 1 line | opname page | service test + QA black box |
| AC3 | BR2 | Given "Mulai hitung" at GP, then Stok Bagus has only `MBMFK-SP` and `SHR-HB`. `PP120E-SIG` has the lines Outlet and Setengah jadi in Gudang Return, and one line in Gudang Reject | opname page | service test |
| AC4 | BR3 | Given a material request has reserved the 51 of Outlet at WFG. When K1 counts 51, then the line has no difference | opname page | service test |
| AC5 | BR4 | Given K1 counts at WFG, when K1 adds `PW110E-LAD` with Outlet and 2 in Gudang Return, then the line is there. `PW110E-LAD` with Marketplace is refused, because this line exists. A line without an origin is refused. `MBMFK-SP` is not offered in Gudang Return and Gudang Reject | add form | service test + QA black box |
| AC6 | BR5 | Given K1 finds 5 `PP120E-ONL` without a label at WFG, then the text at "Asal" says to choose Outlet. After the posting, WFG has 5 of Outlet. A rework of them needs a test | add form | QA black box |
| AC7 | BR6 | Given K1 counts at WFG before the first "Selesai hitung". Then no tab, no answer of the API, and no CSV template has the quantities 51, 9, 50, 20, or 3. Gudang Return shows the SKU and the origin of its 4 lines | opname page | route test + QA black box |
| AC8 | BR7 | Given the line `PW110E-LAD` Marketplace is empty, when K1 ends the count, then it is refused. The message names the tab, the SKU, and the origin. With 0, the page asks about the shelves, and then it passes. −1 and 1.5 are refused | opname page | service test + QA black box |
| AC9 | BR8, BR26 | Given the tab Gudang Return at WFG, then its template has 4 rows with the SKU and the origin, and no GOOD line. When K1 uploads 5 `PP120E-ONL` of Outlet, then the preview marks this row as new. A row without an origin, or with `MBMFK-SP`, is refused. The file of Stok Bagus is refused in this tab. In Stok Bagus, a row with `MBMFK-SP` is refused | CSV dialog | service test + QA black box |
| AC10 | BR9 | Given K1 counts 196 GOOD `PP120E-SIG`, which is −2 %. Then the opname has "Selesai dihitung", and K1 can post it. When K1 also counts 50 of Outlet in place of 51, then it has "Menunggu approval", although this is −1.96 % | opname page | service test + QA black box |
| AC11 | BR9 | Given K1 counts 50 of Outlet. After "Selesai hitung", K1 sees 51 and corrects the count to 51. Then the difference is 0, but the opname keeps "Menunggu approval". The reason of the correction is enough. V1 sees the first count 50 and approves. The history keeps 50, 51, the reason, K1, V1, and the times | opname page | service test + QA black box |
| AC12 | BR10, BR11 | Given 50 of Outlet and 2 REJECT for `PP120E-SIG`. When V1 approves, then it is refused, and the message names both lines. When K1 ticks both lines and saves one reason, then V1 can approve. When K1 then corrects Outlet to 49, only the reason of REJECT is left | reason form | service test + QA black box |
| AC13 | BR12 | Given AC12 with both reasons, when K1 approves, then it is refused, although K1 has the key. V1 can approve. Given only GOOD `PP120E-SIG` 150, then K1 can approve | opname page | service test + route test |
| AC14 | BR13 | Given 40 of Outlet and 20 of Rusak di Gudang for `PP120E-SIG`, then both lines have the mark "Mungkin tertukar", and V1 sees them first. Given GOOD 210 and Outlet 41, then these two lines have it. A single 49 `PW110E-LAD` has no mark. V1 can approve marked lines | opname page | service test + QA black box |
| AC15 | BR14 | Given 196 GOOD, 50 of Outlet, and 2 REJECT for `PP120E-SIG`. When V1 approves, then WFG has 196, 50, and 2. Rusak di Gudang stays 9. Kartu Stok has three movements with the number of the opname, and one names Outlet. When one movement fails, nothing is posted | opname page | service test + QA black box |
| AC16 | BR15 | Given a material request has reserved the 51 of Outlet, and K1 counts 50. When V1 approves, then the reservation stays 51. The material request shows Kurang 1 and cannot be sent until its maker lowers it | – | service test |
| AC17 | BR15 | Given two accepted reworks of Outlet at GP: RA with 6 for 28 December, and RB with 4 for 29 December. When the opname posts 7, then RA has 6 and RB has 1. Both histories name the opname | – | service test |
| AC18 | BR15 | Given an accepted rework of 10 of Outlet at GP, and QC passed all 10. When the opname posts 8, then the request has 8 and the Kekurangan 2. It can start with the 8, and output plus failed pieces are at most 8. When 2 new pieces arrive before the start, they need a test first | – | service test |
| AC19 | BR16 | Given QC passed the 10 of Outlet at GP, and R1 started their rework. When K1 starts the opname at GP, then it is refused, and the message names this request. After R1 finishes with the output 10, it is still refused. After F1 counts 10, it passes. ERP then has 0 of Outlet at GP, and the shelf is empty too | opname page | service test + QA black box |
| AC20 | BR16 | Given a BA LL at GP with 21 `MBMFK-SP` Masuk waits for approval, then the start is refused. After its approval, ERP has 1,021. K1 counts 1,021, and the difference is 0. Given the maker cancels the BA instead, then the opname posts 21 | opname page | service test |
| AC21 | BR16 | Given a Pemusnahan of the 2 REJECT at GP waits for approval, then the start at GP is refused. After its approval, the opname has no line in Gudang Reject. A BA in "Perlu Perbaikan" refuses the start too | opname page | service test |
| AC22 | BR16 | Given R1 finished a production of 100 `PP120E-SIG`, and F1 has not counted it. Then the start is refused at GP and at WFG. In "Hitungan Beda" it is refused too. After F1 receives 100, WFG has 300 GOOD, and both opnames can start | opname page | service test |
| AC23 | BR16 | Given an accepted production request without a start, a material request "Menunggu Dikirim" from WFG, and an approved BA. Then both opnames can start | opname page | service test |
| AC24 | BR17 | Given an outlet of the type RETAIL sent 12 `PP120E-SIG` to WFG, and nobody has received them. Then K1 can start, and the page names the transfer under "Jangan dihitung". K1 counts 51 of Outlet. The receipt is refused until the posting. After it, WFG has 63 of Outlet | opname page | service test + QA black box |
| AC25 | BR17 | Given K1 counts at WFG, when R1 finishes a production at GP, then the page of K1 names this request under "Jangan dihitung". F1 cannot receive it until the end of the opname | opname page | service test |
| AC26 | BR17 | Given an opname at GP, then the page says that leftover mix and broken materials of a finished result are not counted. It also says that Gudang Reject is for finished goods only. An opname at WFG says none of it | opname page | QA black box |
| AC27 | BR18 | Given the waiting BA of AC20, and K1 opens the plan of GP on 24 December. Then the page shows "BA", its number, and its status. K1 cannot open BAs, so the number is no link. For a user who can open it, it is a link | opname page | route test + QA black box |
| AC28 | BR19 | Given K1 counts at GP. When R1 starts a production, or B1 saves a BA LL with 5 `SHR-HB` Masuk, then it is refused, and the message names the opname. The same holds in "Menunggu approval". After the posting, both pass | request (P1), BA form (P8) | service test + QA black box |
| AC29 | BR20 | Given the opname at GP starts on 26 December, and V1 posts it on 28 December. On 29 December, B1 makes a BA with the date 22 December. Then the form names this opname, and B1 can save. The approver sees the same warning. The dates 27 and 28 December show it too. The date 29 December does not | BA form (P8), BA document (P8) | service test + QA black box |
| AC30 | BR20 | Given the opname at WFG is posted on 26 December. When a user moves 1 `PW110E-LAD` from GOOD to "Rusak di Gudang" with the date 22 December, then the form shows the warning. The save passes | condition form (item-stock) | service test + QA black box |
| AC31 | BR21 | Given a new FG Warehouse with 500 `PP120E-ONL` from "Saldo Awal" and nothing else. K1 uploads one file per tab: 500 GOOD, 20 RETURN of Rusak di Gudang, and 2 REJECT. K1 enters the reason "Stok awal" for both added lines. When V1 confirms the 2 extreme lines and approves, then the Warehouse has 500, 20, and 2 | CSV dialog, reason form | service test + QA black box |
| AC32 | BR22 | Given 40 of Outlet and 20 of Rusak di Gudang for `PP120E-SIG`. Then the accuracy is 100 % for Stok Bagus, 50 % for Gudang Return, and 100 % for Gudang Reject. The list shows 100 % | opname page, opname list | service test + QA black box |
| AC33 | BR23 | Given AC12 without reasons, then the opname is in "Perlu Tindakan Saya" of K1, and not in that of V1. After K1 enters both reasons, it is in the tab of V1, and not in that of K1 | opname list | service test + QA black box |
| AC34 | BR24 | Given AC12, then the page shows both reasons, the cleared one, the users, and the times. It also shows the first count 50 and the correction 49 | opname page | service test |
| AC35 | BR10, BR18 | Given no token, then each new route gives 401. Given a user without the key of an action, then that action gives 403. An opname of a Warehouse outside the scope gives 404 | – | route test |
| AC36 | BR10, BR12 | Given AC12 with both reasons, when V1 returns the opname with a note, then K1 can count again. A line with the same count keeps its reason. After the next "Selesai hitung", V1 can approve | opname page | service test |
| AC37 | BR16 | Given an outlet of the type RETAIL sent 12 `PP120E-SIG` to WFG, and its receipt of 12 has "Menunggu Persetujuan". Then the start at WFG is refused, and the message names the transfer. After the approval, WFG has 63 of Outlet, and K1 can start | opname page | service test |
| AC38 | BR17 | Given WFG sent 51 of Outlet to GP, and GP counted 50. Then both opnames name this material request with 1 piece under "Jangan dihitung". K1 finds the piece at WFG and does not count it. After the opname, GP records a return, and WFG confirms it. Then WFG has 1 of Outlet | opname page | service test + QA black box |
| AC39 | BR25 | Given a TC BA moved 21 GOOD from `PP120E-ONL` to `PP120E-ONL-D` at WFG on 20 December, and the opname of 26 December is posted. When B1 makes its BA pembalik on 29 December, then the form and the document show the warning. The save passes. For a BA that posted after the opname, no warning shows. "Balik Dokumen" of a move from 20 December shows it too | BA form (P8), BA document (P8), condition document (item-stock) | service test + QA black box |
| AC40 | BR25 | Given a result with 81 half-made pieces and the output 0 has "Selesai" since 24 December. The opname at GP is posted on 26 December. When R1 opens the result again, then the dialog shows the warning, and R1 can continue. "Tes Ulang" of a rework that QC tested on 24 December shows it too | request (P1) | service test |
| AC41 | BR27 | Given K1 added 5 `PP120E-ONL` of Outlet at WFG and counted 0 of its 20 of Rusak di Gudang. Then both lines are extreme. The dialog of V1 names them with "Gudang Return" and their origin, and V1 cannot approve without the confirmation. 50 of 51 `PP120E-SIG` is not extreme | approve dialog | service test + QA black box |
| AC42 | BR15 | Given the 10 of Outlet at GP: an accepted rework has 6, and a transfer back to WFG has 4. When the opname posts 7, then the rework keeps 6. The transfer keeps 4 and is held with Kurang 3. When its maker lowers it to 1, it can go on. When R1 finishes the rework with 6 before that, then it passes. GP has 1 left, and the transfer still shows Kurang 3 | – | service test |
| AC43 | BR25 | Given GM received 1,000 `MBMFK-SP` with a `Penyerahan` on 20 December, and the opname at GM is posted on 26 December. When Kepala QC reverses this `Penyerahan`, then the dialog shows the warning. The reversal passes when GM still holds the 1,000 | Penyerahan (QC) | service test |

QA scope: report needed: black box AC1–AC43, white box BR1–BR27.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Hidden loss | K1 counts 48 of 51, sees the system number, and corrects the count to 51 | The opname still needs V1, who sees 48 and 51 | BR9 | service test | planned |
| AB2 | Own approval | K1 works as the account of V1 and approves | 403 `ACT_AS_BLOCKED` | BR12, S14 | route test | planned |
| AB3 | Around the QC test | K1 counts 0 of Outlet and 60 of Rusak di Gudang | Both lines have the mark, and V1 must approve | BR12, BR13 | service test | planned |
| AB4 | Good stock without a rework | K1 counts 10 pieces more in GOOD and 10 fewer in RETURN | Both lines have the mark, and V1 must approve | BR12, BR13 | service test | planned |
| AB5 | Rejected goods leave without a proof | K1 counts 0 of 3 in REJECT | A reason and V1 are needed | BR10, BR12 | service test | planned |
| AB6 | Same moment | B1 saves a BA while K1 starts the opname | One of them wins. The start names the BA, or the BA is refused | BR16, BR19, D14 | service test | planned |
| AB7 | Double approval | V1 sends the approval twice | One posting. The replay gives the first result | BR14, S11 | route test | planned |
| AB8 | Other Warehouse | A user asks for the open documents of an opname outside the scope | 404 | BR18, S05 | route test | planned |
| AB9 | More than the list | K1 has no BA key and reads the answer of the API | It has the kind, the number, and the status. It has no item, quantity, or person | BR18 | route test | planned |
| AB10 | Bad file | A CSV row has an unknown origin, or an RM item in RETURN or REJECT | This row is refused with its line number. The valid rows can be saved | BR8 | service test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact; user 2026-12-25 |
| C2 | Actors, permissions, scope | Clear | No new key; Opname and access-scope rules |
| C3 | Scope and non-goals | Clear | user Q1; A1 |
| C4 | Rules and examples | Clear | BR1–BR27, AC1–AC43 |
| C5 | Data, lifecycle, delete strategy | Clear | A posted opname is final (Opname BR22). BR24 keeps each reason |
| C6 | States and transitions | Clear | States; Opname and item-stock own them |
| C7 | UX flow and list mode | Clear | user Q5 (three tabs). The list modes stay as they are |
| C8 | Edge, failure, and abuse cases | Clear | BR15 to BR20, BR25, AB1–AB10; the lesson of the rework on an opname before the posting |
| C9 | Integrations and background work | N/A | No job, no storage, and no Google Sheets link |
| C10 | Non-functional, privacy, compliance | Clear | At most 451 lines of GOOD in one Warehouse of the development data. The CSV limit of 2,000 rows holds for each file. No personal data |
| C11 | Impact on modules and the contract | Clear | Changes to other slices; For `ARC` |
| C12 | Terminology | Clear | Terms. `docs/product-context.md` needs an update before the code (For `ARC`) |
| C13 | Completion signal | Clear | AC1–AC43 |

## Clarifications

### Session 2026-12-25

- Q1: What does one opname count? → A: always the three parts together (user) → BR1
- Q2: What happens at "Mulai hitung" with documents whose goods moved, but whose stock is not posted? → A: the start is refused until they are closed (user) → BR16, BR17
- Q3: Which origin gets a piece on the shelf without a known origin? → A: Outlet, so QC tests it (user) → BR5
- Q4: Who approves a difference in "Gudang Return" and "Gudang Reject"? → A: each difference needs a reason and a person who is not the PIC (user) → BR9–BR12
- Q5: Which layout has the count page? → A: three tabs, one per part (user) → ui.md
- Q6: What happens with a BA that is written after an opname, but has a date before it? → A: a warning for the maker and the approver. The save passes (user) → BR20
- Q7: Can a production start during an opname at GP? → A: no, not before the end of the opname (user) → BR19
- Q8: How do returned and rejected goods get their opening stock at the go-live? → A: with the first opname of each Warehouse, after "Saldo Awal" (user) → BR21

### Session 2026-12-28

- Q9: An opname at GP finds less than is reserved. Who keeps the stock first, a production request or a transfer? → A: the production request (user) → BR15. This changes P1 BR42 and P1 A18
- Q10: The materials at GP do not cover a new production and a rework of the same date. Who gets them first? → A: the new production (user) → a change of P1 BR30

The user confirmed on 2026-12-28:

- A1: An opname of Gudang QC still counts good stock only. Outlets have no opname in this file. The user expects it in the audit module of the Backoffice POS.
- A2: The tabs Gudang Return and Gudang Reject list only goods that ERP has there. The PIC adds other goods.
- A3: An FG at GP that has only returned or rejected goods gets no line in Stok Bagus.
- A4: The user asked if one CSV file for the three parts confuses the PIC. `SA` agrees: each tab has its own file.
- A5: An output that waits for the count of Gudang FG also stops an opname, at GP and at Gudang FG. Until then, the result can be opened again, and the materials move back.
- A6: Goods on the way do not stop an opname. The page only names them. A receipt that waits for approval does stop it, because the goods already stand in the Warehouse.
- A7: The PIC sees the kind, the number, and the status of an open document without access to it.
- A8: A line of returned or rejected goods needs the second person also when the PIC corrects the count to the system number. The user wants this step in the history.
- A9: The reason is free text per line. One reason can fill several lines.
- A10: The mark "Mungkin tertukar" warns the approver. It does not refuse the approval.
- A11: The warning on a late document also shows for a move to "Gudang Return" or "Gudang Reject", not only for a BA.
- A12: During an opname, each save of a BA is refused, also of a BA that only adds stock.
- A13: Each part has its own accuracy. The opname list shows the one of good stock.
- A14: The user turned this one around: production requests keep their stock first (Q9).
- A15: The warning also shows when someone reverses a document from before the last opname, or opens a finished result again. The table in Terms lists each reversal.

The user is not sure about A2, A3, and A12. They hold for now, and OQ3 looks at them again.

## Open questions

They do not block the design. The numbers in brackets are the numbers in the question file of the production team.

- **OQ1 (no. 46).** Can returned goods stand on separate shelves per origin, at Gudang FG and at GP? — blocks: nothing. Without it, more pieces count as Outlet (BR5)
- **OQ2 (P10).** How does ERP count rejected goods at Gudang QC? — blocks: nothing. The slice on vendor claims decides it (W10)
- **OQ3 (user, after the first opname at GP).** Do the lists of BR2 and the refusal of each BA (BR19) work for the PIC? — blocks: nothing. The user expects changes from the use
- **OQ4 (user with the POS team).** Does the audit module of the Backoffice POS count returned goods at an outlet? Does it post the difference to ERP? — blocks: nothing. It decides item-stock Follow-up 10

## Changes to other slices

The changes of P1, P3, P8, and the rework are done on their branches since 2026-12-28, with the approval of the user. The other changes belong to the design.

- **Item-stock BR13, and BR58 to BR62.** They also hold for RETURN per origin and for REJECT (BR2 to BR8). BR60 gets the exception of BR12. The last sentence of BR73 ends.
- **Item-stock BR15, BR67, BR68, and their forms.** They get the warnings of BR20 and BR25.
- **Opname, "Out of scope", BR29 to BR32, and ux-flow BR20.** REJECT is counted now. The extreme difference works per line (BR27). The tasks follow BR23.
- **P1 BR42 and A18.** After an opname, production requests keep their stock before a transfer (Q9). The transfer is held as today (item-stock BR61).
- **P1 BR30.** On one production date, a Rework comes after a Produksi biasa and a Sisa racik (Q10). Then the earlier first acceptance counts, as before.
- **P1 BR41.** It lets each other action of a request pass during an opname at GP. "Mulai Produksi" is refused now (BR19).
- **P3 BR38 and AC41.** During an opname at GP, "Mulai Produksi" is refused too (BR19). No request can be "Sedang Diproduksi" then, so AC41 needs another example.
- **P3 BR5 and W5.** An opname can no longer take the stock of a started request (BR16).
- **P3 BR21 and Rework BR20.** At the finish, a request can always use its own reservation. Without this, a transfer that waits after an opname would win at the finish (Q9).
- **Lot-release BR19.** The reversal of a received `Penyerahan` gets the warning of BR25.
- **P8 BR28 and AC36.** Each save of a BA is refused, not only one that raises a reservation (BR19). An older BA cannot wait during a count.
- **P8 BR13, BR24, form, and document.** They get the warnings of BR20 and BR25.
- **Rework BR3.** It says that nobody can change an origin later. An opname can add a line with each of the five origins, and can move pieces between two origins (BR4, BR13). It needs a second person for that.
- **Rework BR16 and BR28.** "Tes Ulang", and the opening of a result with half-made pieces only, get the warning of BR25.
- **Rework W1, W6, A20, and "Changes to other slices".** This file is the slice that they ask for. The opening stock comes from the first opname (BR21).
- **P13, the cutover.** The opening stock is one opname each at GM, GP, and Gudang Pusat, on the last workday before the first day. Each has a PIC and another approver. "Saldo Awal" comes first only for a product without stock in ERP, because it refuses an item with stock or a movement (item-stock BR43). The go-live plan has the steps (`docs/modules/production/go-live/README.md` BR13 to BR15, on `feature/production-go-live`).

## For `ARC`

- **Line key.** A line needs the item, the condition, and the origin. Two unique keys block this today: `schema.prisma:4958` for the lines and `:5309` for the movements.
- **Where the check of BR16 lives.** It reads production requests, BAs, Pemusnahan, and receipts of transfers. A service cannot import another top-level feature freely (A02).
- **Lock.** "Mulai Produksi" and the save of a BA move no stock. So the guard of the stock ledger does not see them. They need their own check under the Warehouse lock, or AB6 fails.
- **Reason.** A reason per line needs a place, with the user, the time, and a history (BR10, BR24). It is not the reason of a correction (item-stock BR59).
- **CSV.** The file of GOOD stays as it is. The files of RETURN and REJECT are new, with other headers.
- **Extreme differences.** The approve request carries their number (Opname BR32). It must count lines, not items.
- **Last opname.** BR20 needs the posting day of the last opname per Warehouse. BR25 compares it with the posting time of the original document.
- **Running opnames at the release.** Opnames run in production since December. An opname that has started keeps its lines with GOOD only. A plan gets the three parts at its start.
- **Release order.** The origin of Rework BR2 comes first. Without P3 and P8, the list of BR16 has only the Pemusnahan and the receipts of transfers.
- **Decision record.** ADR 0025 describes an opname on GOOD, with a freeze and a self-approval. BR9 to BR19 change it.
- Update `docs/product-context.md`: "Stock opname (SO)" counts GOOD only there. Link this module in `docs/modules/README.md`. Both need the owner position.

## Ready

Ready: 2026-12-28, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7).

Change after the Ready (2026-12-29, approved by the user with the Ready of the go-live plan): the line "P13, the cutover" in "Changes to other slices" says when "Saldo Awal" is needed. No rule or example changed.

SA hand-off (2026-12-28, holder Epheyy, SA executor Claude Code in this session):
- **Self-review SA:** pass. 27 rules, 43 examples, and 10 abuse cases. Each user answer (Q1–Q10, A1–A15) is in the docs. Each AC with a screen stands in `ui.md`. The permission matrix has no empty cell. The repo check scripts did not run, because Bun is not installed here.
- **What is new for ERP:** an opname line per part and origin (BR2). A start that open documents refuse (BR16). A reason per line and a person who is not the PIC (BR10, BR12). A warning that compares a document with the last opname (BR20, BR25). No new permission key.
- **Read first:** Opname BR28 to BR32 of 2026-12-28. This file extends them from items to lines (BR27).
- **Risk 1, production waits:** a production cannot start at GP from "Mulai hitung" to the posting (W2). So the approval must come on the same day.
- **Risk 2, two people:** each Warehouse needs a PIC and another approver before its first opname (W6). Check the roles before the go-live.
- **Risk 3, the shelves:** a count per origin needs separate or labelled shelves (W4). Question no. 46 is still open.
- **Risk 4, the release order:** the origin of Rework BR2 must exist first. Without P3 and P8, BR16 checks only the Pemusnahan and the receipts of transfers.
- **Not blocking the design:** OQ1 to OQ4. OQ3 looks again at A2, A3, and A12 after the first opname at GP.
- **Open for `ARC`:** the list "For `ARC`" above, the endpoints with the mark "(ARC)" in `ui.md`, the decision record, and the tier.
- **Next:** `ARC`.

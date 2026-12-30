# Production — material request to the main Warehouse and delivery to GP

Status: requirements Ready on 2026-12-23 (P2 of the Production roadmap), on `feature/production-material-request`: no technical design and no code
Owner modules: backend `apps/api/src/modules/application/production/`, contract `packages/shared/src/production/`, frontend `apps/web/src/features/production/` (`ARC` confirms)
Base path: `/api/app/production/material-request` (`ARC` confirms)
Plans: none yet

This file needs four documents that are not in `staging` yet:

- P1, the production request: branch `feature/production-request`, `docs/modules/production/request/README.md`. "P1 BRn" below points to it.
- P3, the production result: branch `feature/production-result`, `docs/modules/production/result/README.md`. "P3 BRn" below points to it.
- P0b, the recipe rules BR56–BR77: branch `feature/production-recipe-data`, `docs/modules/production/recipe/README.md`.
- The rework of returned and half-made goods: branch `feature/production-rework`, `docs/modules/production/rework/README.md`. "Rework BRn" below points to it. Its source pieces are goods from "Gudang Return".

## Purpose

A material request ("Permintaan Bahan") asks the main Warehouse for the materials that Gudang Produksi (GP) lacks.
The main Warehouse sends them, and GP counts and receives them.
The stock of both Warehouses then follows the goods.

## Problem and impact

- **Problem 1.** The spreadsheet has one typed number per material. It is the request and the stock move at once. No Warehouse confirms what it sent, and GP does not confirm what it got.
- **Problem 2.** The planner calculates each quantity by hand from the need, the stock at GP, and the stock at GM.
- **Problem 3.** P1 shows what a production request lacks at GP, but it asks nobody for it. Two requests can count the same stock at GM (P1 W5).
- **Who has it.** Admin Produksi, who asks. The staff of Gudang Manukan (GM), who send. The staff of GP, who receive.
- **Outcome.** Each material that goes to GP has a request, a sender, a counted receipt, and a correct stock on both sides.
- **Success signal.** In the rehearsal, the stock of GM and GP in ERP equals the copy of the spreadsheet for each material after each day. After the first day, the daily count finds the same stock on the shelf. Each difference has a cause, and each difference between sent and received has a record. The go-live plan describes both tests (`docs/modules/production/go-live/README.md` BR10 and BR18, on `feature/production-go-live`).
- **Go-live rule (user, P1).** The spreadsheet closes at once. P1, P2, P3, P4, and the rework part of P12 go live together.
- **Affected modules and data.** `production`, `rbac`, `item-stock`, `warehouse/transfer`, and `warehouse/supply`. Read only: recipe, `item`, `master/unit-conversion`.

## Codebase findings

Read on 2026-12-23 at `staging` = `e9bac3b90`. The workbook (DECEMBER 2026) is live, so its counts hold for that time only.

### Workbook

- Each `DAY` tab sums the need of all orders of that day per material. The planner then types "QTY REQUEST (SHOPPING)" in "LIST SHOPPING FRAGRANCE OIL" and "LIST SHOPPING OTHER MATERIALS". So the team asks per day, not per order. [Certain]
- `PRODUCTION` holds the moves from GM to GP. For 21 to 26 December its cells are `SUMIF` over the typed requests. `REKAP STOCK` subtracts them from GM. So a typed request moves the stock at once. [Certain]
- 1 to 23 December has 287 moves of 155 materials on 19 days: 7 to 38 lines a day, 15 on average. 80 lines are oil. [Certain]
- **Not every line has a need.** On 17 to 23 December, 4 of 61 lines have no need in the list of that day. They are `PB15-HS` 2,500, `HS-GMFK` 3,000, `GS15-B5` 48, and `TRANS` 10,000 (23 December). [Certain]
- **Stock for later.** `TRANS` moves 10,000 at a time. `TS110E-GOR` moved 10,780 on 10 December. So GP also gets stock for several days. [Certain]
- **A request can take all that GM has.** After the requests of 21 and 22 December, GM has 0 `A10M-HOL`, `A10M-NO1`, `A15GL-R`, and `GB-2HOLEXT`. On 17 December `FO-FEE` needed 8,494, and the team typed 8,452. The opening stock minus the earlier moves of December gives the same 8,452 at GM. So the typed number is what GM can give, and the missing 42 ml have no record. [Likely]
- **Stickers pass through GM.** `TS110E-GOR` came in with 12,320 and went to GP with 12,320 in the same month. Its stock at GM shows `#N/A`, because the opening count of GM does not have it. [Certain]
- **Packs show in the numbers.** The moves of `MB120V1-W` and `MB120V1-LB` are multiples of 36. The steps are 378 for `MBC-MFKBL` and `MBC-MFKGG`, 308 for the 110 ml stickers, and 16 for `GS15`. 8 other moves are just below a multiple of 500, such as 995, 1,495, and 5,995. So a pack can hold a few pieces less than its nominal count. [Likely]
- **Oil is asked with a margin.** All 10 oil requests of 21 and 22 December are multiples of 500 ml, above the need:

| Day | Oil | Need | Asked | Returned | Asked − returned |
|---|---|---|---|---|---|
| 21 | `FO-HOL` | 2,972 | 5,000 | 1,675 | 3,325 |
| 21 | `FO-NO1` | 21,654 | 23,000 | 3,000 | 20,000 |
| 21 | `FO-SED` | 210 | 1,000 | 750 | 250 |
| 21 | `FO-SIG` | 13,542 | 14,000 | 350 | 13,650 |
| 22 | `FO-DAY` | 4,880 | 5,500 | 500 | 5,000 |
| 22 | `FO-GOR` | 13,250 | 15,000 | 900 | 14,100 |
| 22 | `FO-NO1` | 4,080 | 5,000 | 600 | 4,400 |
| 22 | `FO-ONL` | 1,100 | 2,500 | 850 | 1,650 |
| 22 | `FO-ROM` | 1,163 | 1,500 | 300 | 1,200 |
| 22 | `FO-UNS` | 180 | 1,000 | 700 | 300 |

- **A fixed rounding is not enough.** Only 2 of these 10 requests (`FO-SIG` and `FO-ROM`) equal the need rounded up to the next 500 ml. The other 8 are 500 to 2,000 ml higher. The need rounded up to 500 ml is below "asked − returned" for 3 of these 10 (`FO-HOL`, `FO-GOR`, `FO-ONL`). In the whole month, 56 of 80 oil lines are multiples of 500. [Certain]
- **Oil goes back.** A sheet rule says that the oil at GP must be 0. 74 of 80 oil lines have a return of the same oil with the same date. 5 more returns carry a date without a request. The month asked 998,541 ml and returned 85,206 ml (8.5%). [Certain]
- **Use and leftover add up.** On 21 December the recorded use of the four oils is exactly "asked − returned". At the first reading, 22 December had its returns and no use yet. A later reading (P3) has the use of both days. 13 of its 16 oil cells hold a calculation, for example `=8*400`. So the team probably calculates the use from the mix, and the rest goes back (P3 OQ1). [Likely]
- **Production can use less than the recipe.** `FO-NO1` needed 21,654 on 21 December. 3,000 of 23,000 came back, and the use was 20,000. [Certain]
- **Oil goes back and comes again.** On 21 December GP returned 3,000 ml `FO-NO1`. On 22 December it asked for 5,000 ml of it. [Certain]
- Oil and packaging of one day are typed at different times. When the sheet was read on 23 December, the packaging of that day was typed, and the oil was not. [Certain]

### ERP

- An item transfer moves stock between two Warehouses: draft, packing list, prepare, send, receive with a count, and return or loss of a difference ([transfer](../../warehouse/transfer/README.md) BR5–BR18).
- **The maker needs the source.** Only a user with `warehouse:transfer:write` and the scope of the source Warehouse can create a transfer (transfer BR29; `transfer.service.ts:382`). A user of GP alone cannot ask GM.
- **A draft reserves everything or nothing.** A draft above the Tersedia of the source is refused whole ([item-stock](../../warehouse/item-stock/README.md) BR50). So a transfer cannot record a shortage.
- **The source cannot send more than asked.** The prepared quantity is at most the reservation of the line (transfer BR9; `transfer.service.ts:655-668`).
- **No change after the submission.** A submitted transfer accepts only a lower reservation or a cancel (item-stock BR54, transfer BR5).
- **Two approvals.** The send approval and the receive approval are one global setting for all transfers, and both are on at the first deploy (transfer BR21). The preparer cannot approve the send, and the counter cannot approve the receipt (transfer BR6, BR13).
- One transfer holds RM only or FG only (item-stock BR12).
- GP must have a supply route from the source ([supply](../../warehouse/supply/README.md) BR1, transfer BR34). An FG component comes from the Warehouse with the mark "Gudang Utama FG" (P1 BR52), so GP needs a second route.
- **GOOD stock cannot go back to a main Warehouse.** Supply BR12 refuses a route into a Warehouse with a main mark. So today no document returns oil from GP to GM.
- An item can have a unit conversion, for example 1 DUS = 120 PCS ([unit-conversion](../../master/unit-conversion/README.md) BR7). No stock document uses it for rounding.

### Not found

- A request from the receiving Warehouse. The user moved it to release 2 of the transfer (`warehouse/transfer/README.md:255`).
- A date of need on a transfer, and a link from a transfer to a production.
- A notification without a PO. `Notification.po_id` is required (`apps/api/prisma/schema.prisma:5566`).

### Practice

- **Ask per area, not per order.** For parts that many orders share, SAP compares the total need of a production area with its stock. It counts the goods that are already on their way as stock. It proposes the missing quantity, and the user can change it ([SAP Help, release order parts](https://help.sap.com/erp_hcm_ias2_2014_03/helpdata/en/62/6bb6531de6b64ce10000000a174cb4/content.htm?no_cache=true)).
- **Round up to the container.** Dynamics 365 can round the picking of raw material up to a full handling unit ([location directives](https://learn.microsoft.com/en-us/dynamics365/supply-chain/warehousing/create-location-directive)).
- **The excess belongs to no order.** With the staging policy of Dynamics 365, the excess stays free at the production location ([over-pick](https://learn.microsoft.com/en-us/dynamics365/supply-chain/warehousing/over-pick-materials-for-production-and-batch-orders)).
- **Transfer in runs.** ERPNext moves the material of one work order to the production Warehouse in one or more runs ([work order](https://docs.frappe.io/erpnext/work-order)).
- **Two steps when each site has its own staff.** The sender posts the issue, and the receiver posts the receipt ([SAP Learning](https://learning.sap.com/courses/inventory-management-and-physical-inventory-in-sap-s-4hana/performing-stock-transfers-between-plants)).

### Recommendation

Ask per production day and per Warehouse, over all accepted requests of that day. Propose the missing quantity, minus what is already on its way, and let the planner change it. Move the stock with the send, receive, and difference steps of the item transfer. `ARC` decides if the request is a new document or a new entry to the transfer.

## Weak points of the request

1. **W1. "Just use a transfer" does not fit as it is.** The roadmap proposed it. The transfer refuses a maker without access to GM, has no production day, and needs two approvals by default. Q4 removes one more gap: nobody asks above the stock of GM.
2. **W2. The daily return of oil changed P1.** P1 gave free stock at GP to the next accepted request at once (P1 BR30), and no other document could take it (P1 BR43). So the oil could never go back. P1 BR54 now keeps oil with its production day ("Changes to P1").
3. **W3. No document can return oil to GM.** Supply BR12 refuses a route into a main Warehouse. BR26 needs an exception.
4. **W4. A return can take oil that a production still needs.** The team returns oil before it records the use, so ERP cannot refuse reserved oil (BR27). ERP names the production requests that lose oil, and the user confirms.
5. **W5. A shortage at GM has no document for Purchasing.** By Q4, it shows on the production request only. The staff of GM do not see it.
6. **W6. The proposal for oil is too low in some cases.** The rounded need was too low for 3 of 10 oils. Admin Produksi must know when to raise it (OQ1).
7. **W7. The recipe need is not the real use.** On 21 December `FO-HOL` needed 2,972 ml, and the recorded use was 3,325 ml. The need comes from the recipe, so a wrong recipe gives a wrong request.
8. **W8. GM serves the first request that is saved.** A request for a later day can take the last stock at GM (BR36). P1 gives the stock at GP to the nearest day first. The way out is a lower quantity or a cancel of the later request.
9. **W9. A forgotten receipt blocks production.** Goods on their way are not stock of GP (BR19). GP must record the receipt before P3 can use them.

## Terms

| Term | Meaning |
|---|---|
| Permintaan Bahan | The document that asks a main Warehouse for materials. In this file: material request |
| Pengembalian Bahan | The document that sends daily-return items from GP back to GM. In this file: return |
| GP | The production Warehouse that asks |
| GM | The source of a material request: the Warehouse with the mark "Gudang Utama RM". For FG components: the Warehouse with the mark "Gudang Utama FG" (P1 BR52) |
| Hari produksi | The one day whose production requests a material request serves |
| Kekurangan | The need of a production request minus the quantity that it has reserved at GP (P1) |
| Usulan | The quantity that the system proposes for an item (BR5) |
| Jumlah diminta | The quantity that the maker asks |
| Kelipatan permintaan | The step to which the proposal of an item is rounded up, for example 36 PCS |
| Di luar kebutuhan | The mark of a line whose item has no Kekurangan on that day |
| Kembali setiap hari | The mark of a category whose items go back to GM each day, today "Fragrance Oil" |
| Sisa bibit | What GP received of a daily-return item for a production day, minus its recorded use and its returns. The recorded use includes a saved result without a finish (P3 BR16). An opname at GP can change it (P1 BR55) |
| Dalam proses | The asked quantity that is not yet at GP: it waits for the send, or it is on its way, open differences included. What is not sent, lost, sent back, or cancelled does not count |
| Tambahan | A later material request for the same GP, source, and production day. It stands inside the first request |
| Dalam perjalanan | Goods that one Warehouse has sent and the other has not received |
| Selisih | After a receipt: the sent quantity that is not received, not back at the sender, and not lost. In this file: open difference |
| Free difference | The open difference minus each recorded return or loss that still waits for a confirmation or a decision |

## Actors and permissions

The position that holds a key is role data. The proposed names are for `ARC` to confirm.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Reader | See the list, the requests, and the returns | `production:material-request:read` (Lihat) | GP or GM of the document | planned |
| Maker (Admin Produksi) | Create, change, and cancel a material request | `production:material-request:write` (Kelola) | GP | planned |
| Staff of GM | Send or give back a material request; receive a return | `production:material-request:deliver` | GM | planned |
| Staff of GP | Receive a delivery; create and send a return | `production:material-request:receive` | GP | planned |
| Loss approver | Approve or refuse a recorded loss | `warehouse:transfer:approve-loss` (exists) | the Warehouse that received | planned |
| Item editor | Set the Kelipatan permintaan of an item | the item write key (exists) | global master data | planned |

A user acts for a Warehouse only with access to it ([access-scope](../../warehouse/access-scope/README.md)). The maker needs no access to GM.

## Scope

In scope:

- The material request per production day, with a proposal and extra lines.
- The delivery from GM, the receipt at GP, and the differences.
- The daily return of oil from GP to GM. The roadmap had it in P4 (A1).
- The Kelipatan permintaan per item, and the mark "Kembali setiap hari" per category.

Out of scope:

- A general request between any two Warehouses. It stays in release 2 of the transfer.
- The use of materials and the finished quantity (P3), and the leftover mix (P4).
- The purchase of materials that GM lacks. The Forecast and the Purchase modules own it.
- The return of packaging to GM. The workbook has none in December.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A material request has one GP, one source Warehouse, and one production day. The day is today or later. One day can have several material requests | user 2026-12-23 (Q1); workbook (oil and packaging at different times) | service, form | planned |
| BR2 | The source has the mark "Gudang Utama RM" for RM items, and "Gudang Utama FG" for FG components. GP must have a supply route from it. Without the mark or the route, a save is refused with a message that says what to set | P1 BR22, BR52; supply BR1, BR9 | service | planned |
| BR3 | The proposal counts the production requests of that day and GP with the status "Diterima" or "Sedang Diproduksi" (P3 BR2). It leaves out each other status, and requests of another day. The Kebutuhan includes an approved Bahan pengganti (P3 BR35). From Gudang FG, the proposal also has the source pieces of the Rework requests of that day (Rework BR8) | user 2026-12-23 (Q1); P1 BR25; P3 BR2, BR35 | service | planned |
| BR4 | An item with "Tidak dilacak stok" is not in the proposal and cannot be added | P1 BR17 | service | planned |
| BR5 | The Usulan of an item is the sum of its Kekurangan on that day, minus its Dalam proses by BR35. It is rounded up to the Kelipatan permintaan, but source pieces are not. It is never above the Tersedia of the source. For source pieces, the free RETURN of their origin counts as Tersedia (Rework BR8) | user 2026-12-23 (Q4, Q5); SAP practice | service | planned |
| BR6 | An item without a Kelipatan permintaan has no rounding. The Kelipatan is above 0 | user 2026-12-23 (Q5) | service, DB constraint | planned |
| BR7 | An item with a Kekurangan and no Tersedia at the source shows in the form with "Stok habis" and cannot be asked | user 2026-12-23 (Q4) | service, form | planned |
| BR8 | The maker can change each quantity. It is above 0. It is at most the Tersedia of the source plus what this request has already reserved there. An FG quantity is a whole number. Source pieces are at most their Kekurangan (Rework BR8) | user 2026-12-23 (Q4, Q5); `transfer-item.shared.ts` (`resolveItemLines`) | service, form | planned |
| BR9 | The maker can add an item of the source that has no Kekurangan. The line gets the mark "Di luar kebutuhan". A material request can have only such lines. Source pieces cannot be added this way (Rework BR8) | workbook (4 of 61 lines); user 2026-12-23 (A2) | service, form | planned |
| BR10 | The request form shows the maker the Tersedia of the source for the items of the request, also without access to that Warehouse | derived from Q4; changes P1 BR24 for this form; user 2026-12-23 (A3) | service | planned |
| BR11 | A save asks GM at once. The status is "Menunggu Dikirim". It reserves each Jumlah diminta at the source, all lines or none. The system gives the number | item-stock BR50; P1 W5 | service | planned |
| BR12 | Before the send, the maker can change the lines or cancel with a reason. A change sets the reservation again. A cancel releases it and is final | item-stock BR52; user 2026-12-23 (A4) | service | planned |
| BR13 | A change of a production request never changes a material request. Before the send, the page of the request shows the Kekurangan of now next to each Jumlah diminta | derived from P1 BR30, BR33 | service, page | planned |
| BR14 | Before the send, the staff of GM can give a request back with a reason. It gets the status "Dikembalikan" and keeps its reservation. A save by the maker sets "Menunggu Dikirim" | P1 BR31; user 2026-12-23 (A5) | service | planned |
| BR15 | At the send, the staff of GM enters the sent quantity per line, from 0 to the Jumlah diminta. At least one line is above 0. A larger quantity is refused | user 2026-12-23 (Q3, Q6); transfer BR9, BR10 | service, form | planned |
| BR16 | A material request has one send. The send releases the reservation of what is not sent. That rest is closed. The send form and the page of the request show it as "Tidak dikirim". The maker can ask it again as a Tambahan (BR38) | item-stock BR52; derived from Q4; user 2026-12-23 (Q9) | service | planned |
| BR17 | A send and a receipt need no approval of another person. The approval switches of the transfer do not apply | user 2026-12-23 (Q3) | service | planned |
| BR18 | The user who sent goods cannot receive them | derived from Q3; S14 | service | planned |
| BR19 | Sent goods leave the source and are "Dalam perjalanan". They become stock of GP only at the receipt | transfer BR10, BR14, BR19 | service | planned |
| BR20 | At the receipt, the staff of GP counts each line, from 0 to the sent quantity. A counted quantity goes to the stock of GP at once. Source pieces go to "Gudang Return" of GP (Rework BR9) | user 2026-12-23 (Q3); transfer BR12, BR14 | service, form | planned |
| BR21 | A missing quantity stays "Dalam perjalanan", and the document shows "Ada Selisih". It ends with a later receipt, a return to the sender that the sender confirms, or a loss. Each of them takes at most the free difference. A return or loss that is withdrawn, or a loss that is refused, makes its quantity free again and moves no stock | user 2026-12-23 (Q3); transfer BR12, BR15, BR16, AC36 | service | planned |
| BR22 | A loss needs a reason and the approval of another person, who did not record the loss and did not count the goods | transfer BR17; user 2026-12-23 (A7) | service | planned |
| BR23 | A document is "Selesai" when each line has no open difference. A finished or cancelled document does not change | transfer BR18; S13 | service | planned |
| BR24 | Received stock at GP goes to the accepted production requests by the Urutan stok. For a daily-return item, this holds only inside its production day (BR25) | P1 BR30, BR54 | service | planned |
| BR25 | A daily-return item at GP serves only the accepted production requests of the production day for which it was asked. It is never reserved for another day | user 2026-12-23 (Q2, A10) | service | planned |
| BR26 | The staff of GP sends the Sisa bibit back to GM with a return. A return has one GP and one production day. It holds daily-return items only | user 2026-12-23 (Q2) | service | planned |
| BR27 | The returned quantity of an item is above 0 and at most its Sisa bibit. It can take oil that a production request of that day has reserved. The page first names each request that loses oil, with the quantity. The last request in the Urutan stok loses first | user 2026-12-23 (Q2); workbook (leftover before use); P1 BR53 | service, form | planned |
| BR28 | A daily-return item of a past production day with a Sisa bibit above 0 shows "Bibit belum kembali". It never refuses a new material request | user 2026-12-23 (Q7) | service, page | planned |
| BR29 | A category has the mark "Kembali setiap hari". The first value is on for "Fragrance Oil" and off for the others | workbook (returns are oil only); P1 A5; user 2026-12-23 (A8) | service, migration | planned |
| BR30 | During an active opname at the sender, a save, a change, and a send are refused. A cancel and a give-back pass. During an active opname at the receiver, only the receipt waits | item-stock BR57 | service | planned |
| BR31 | The list is paged with 25 documents per page. It has a search on number and item, and filters for status, production day, and Warehouse | user 2026-12-23 (Q8); filters derived | service, page | planned |
| BR32 | The first tab "Perlu Tindakan Saya" holds the documents that the user can send, receive, or settle now. It also holds the returned requests of the maker and the "Bibit belum kembali" of GP. The menu shows its count as a badge | user 2026-12-23 (Q8); ux-flow BR16, BR17 | service, page | planned |
| BR33 | A user prints a packing list ("Daftar Ambil Barang") of a material request before the send. It shows each item, the Jumlah diminta, and an empty column for the prepared quantity. There is no Surat Jalan | user 2026-12-23 (Q10); transfer BR22 | service, print | planned |
| BR34 | Each document shows its history: each action with the user, the time, the old and new values, and the reason | S02, S14 | service, page | planned |
| BR35 | The Dalam proses of all days covers the Kekurangan of the nearer days first. Only the rest lowers the Usulan of this day. For a daily-return item, only the Dalam proses of the same day counts | P1 BR30; derived from BR25 | service | planned |
| BR36 | The stock at the source goes to the material request that is saved first, whatever its production day | item-stock BR50; user 2026-12-23 (A11) | service | planned |
| BR37 | The staff of GM counts and receives a return. BR17 to BR23 hold for it too | user 2026-12-23 (Q3) | service | planned |
| BR38 | A later material request with the same GP, source, and production day is a Tambahan of the first one that is not cancelled. The system links it, and the maker chooses nothing. A Tambahan has its own number, lines, reservation, send, and receipt, by BR5 to BR23. The first request does not change. When it is cancelled, the oldest Tambahan that is not cancelled becomes the first request. The page of the first request shows each Tambahan with its status, and the total per item | user 2026-12-23 (Q9) | service, page | planned |

## States

Material request:

| From | Action | To | Actor |
|---|---|---|---|
| – | Save | Menunggu Dikirim | maker |
| Menunggu Dikirim | Change | Menunggu Dikirim | maker |
| Menunggu Dikirim | Give back | Dikembalikan | staff of GM |
| Dikembalikan | Change and save | Menunggu Dikirim | maker |
| Menunggu Dikirim, Dikembalikan | Cancel | Dibatalkan | maker |
| Menunggu Dikirim | Send | Dalam Perjalanan | staff of GM |
| Dalam Perjalanan | Receive all | Selesai | staff of GP (BR18) |
| Dalam Perjalanan | Receive less | Ada Selisih | staff of GP (BR18) |
| Ada Selisih | Close the last difference | Selesai | BR21, BR22 |

A return starts with the send by the staff of GP: "Dalam Perjalanan", then "Selesai" or "Ada Selisih". It has no waiting state.

## Acceptance criteria

GM has the mark "Gudang Utama RM", and WFG has "Gudang Utama FG". GP has a supply route from both. S1 is a maker with access to GP only. G1 and G2 are staff of GM. T1 and T2 are staff of GP. Today is 21 December. The numbers are test numbers, close to the workbook.

| Item | Free at GP | Tersedia at GM | Kelipatan | Kekurangan on 21 December |
|---|---|---|---|---|
| `MB120V1-W` | 0 | 1,000 | 36 | 330 (200 and 130, two requests) |
| `A10M-HOL` | 0 | 467 | – | 502 |
| `FO-HOL` (daily return) | 0 | 20,000 | 500 | 2,972 |
| `FO-NO1` (daily return) | 0 | 50,000 | 500 | 0 |
| `TRANS` | 5,000 | 250,000 | – | 0 |

"M1" is the material request of AC2. Each AC starts from this table unless it says otherwise.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR3, BR5, BR6 | Given S1 opens a new material request for 21 December, then it proposes `MB120V1-W` 360, `A10M-HOL` 467, and `FO-HOL` 3,000 | request form | service test + QA black box |
| AC2 | BR8, BR11 | Given AC1, when S1 changes `FO-HOL` to 5,000 and saves, then M1 has "Menunggu Dikirim". Dipesan at GM is 360, 467, and 5,000. The stock of GM does not change | request form | service test + QA black box |
| AC3 | BR8 | Given AC1, when S1 enters `A10M-HOL` 468, 0, or −1 and saves, then it is refused, and nothing is reserved | request form | service test |
| AC4 | BR5, BR7 | Given M1, when S1 opens another material request for 21 December, then `MB120V1-W` and `FO-HOL` are not proposed. `A10M-HOL` shows a Kekurangan of 35 that is not asked, with "Stok habis" | request form | service test + QA black box |
| AC5 | BR5 | Given AC4, when 100 `A10M-HOL` arrive at GM, then the proposal for 21 December is `A10M-HOL` 35 | request form | service test |
| AC6 | BR3 | Given a waiting production request for 21 December that needs 50 `MB120V1-W`, and an accepted one for 22 December that lacks 72, then the proposal for 21 December stays 360. For 22 December it is 72 | request form | service test |
| AC7 | BR9 | Given AC1, when S1 adds `TRANS` 10,000 and saves, then the line is saved with "Di luar kebutuhan" | request form | service test + QA black box |
| AC8 | BR4 | Given an accepted production request that needs `FO-ALK`, then `FO-ALK` is not proposed, and S1 cannot add it | request form | service test |
| AC9 | BR1 | Given S1 chooses 20 December as the production day, then the save is refused. 21 and 24 December are accepted | request form | service test |
| AC10 | BR2 | Given GP has no supply route from GM, or no Warehouse has the mark, when S1 saves, then it is refused, and the message says what to set | request form | service test |
| AC11 | BR2 | Given an accepted request that lacks 50 of an FG component, when S1 chooses the source WFG, then the proposal has that FG component only. With the source GM, it is not in the list | request form | service test |
| AC12 | BR10 | Given S1 has no access to GM, then the form shows the Tersedia of `A10M-HOL` as 467. S1 still cannot open the stock page of GM | request form | route test + QA black box |
| AC13 | BR8, BR12 | Given M1, when S1 changes `FO-HOL` to 4,000 and `A10M-HOL` to 460, then Dipesan at GM is 4,000 and 460. `A10M-HOL` 468 is refused. When S1 cancels M1 with a reason, then Dipesan is 0 for each line, and M1 has "Dibatalkan". A cancel without a reason is refused | request form, request | service test + QA black box |
| AC14 | BR12, BR23 | Given M1 is sent, when S1 changes or cancels it, then it is refused | request form, request | service test |
| AC15 | BR13 | Given M1, when the production request with 130 `MB120V1-W` is cancelled, then M1 keeps 360 and shows a Kekurangan of 200 next to it | request form, request | service test |
| AC16 | BR14 | Given M1, when G1 gives it back without a reason, then it is refused. With a reason it shows "Dikembalikan" and the reason, and Dipesan stays. When S1 changes a line and saves, it has "Menunggu Dikirim" | request form, request | service test + QA black box |
| AC17 | BR15, BR16, BR19 | Given M1, when G1 sends 360 `MB120V1-W`, 460 `A10M-HOL`, and 5,000 `FO-HOL`, then GM has 640, 7, and 15,000. Dipesan is 0. `A10M-HOL` shows "Tidak dikirim" 7. The stock of GP does not change | send form, request | service test + QA black box |
| AC18 | BR15 | Given M1, when G1 enters 361 `MB120V1-W`, then it is refused. When each line is 0, the send is refused | send form | service test |
| AC19 | BR5, BR16 | Given AC17 and its full receipt, when 100 `A10M-HOL` arrive at GM and S1 opens a new request for 21 December, then the proposal for `A10M-HOL` is 42. The 7 that were not sent do not lower it | request form | service test |
| AC20 | BR17, BR20, BR24 | Given AC17 and both approval switches of the transfer on, when T1 counts 360, 460, and 5,000, then GP has them at once, and M1 has "Selesai". The two production requests have 200 and 130 `MB120V1-W`, and 30 are free | receipt form, request | service test + QA black box |
| AC21 | BR18 | Given a user with the keys and the access of both Warehouses who sent M1, when that user receives it, then it is refused | receipt form, request | service test |
| AC22 | BR20, BR21 | Given AC17, when T1 counts 355 `MB120V1-W` and the full rest, then GP gets 355, and M1 has "Ada Selisih" with 5. A count of 361 is refused | receipt form, request | service test + QA black box |
| AC23 | BR21, BR22, BR23 | Given AC22, when T1 receives 3 more and records a loss of 2 with a reason, then GP has 358. When T1 approves the loss, it is refused. When another person with the loss key approves it, M1 has "Selesai" | receipt form, request | service test |
| AC24 | BR25 | Given 5,000 `FO-HOL` received for 21 December, then the requests of that day have 2,972. When a request for 22 December that needs 1,000 `FO-HOL` is accepted, then it reserves 0, and the proposal for 22 December is 1,000 | production request (P1), request form | service test + QA black box |
| AC25 | BR26, BR37 | Given AC24 and a recorded use of 3,325 `FO-HOL`, then the Sisa bibit is 1,675. When T1 sends a return of 1,675 for 21 December, then GP has 0, and 1,675 is "Dalam perjalanan". When G2 counts 1,675, then GM has 16,675 | return form, receipt form, return | service test + QA black box |
| AC26 | BR26, BR27 | Given AC25 before the return, when T1 enters 1,676 `FO-HOL`, 0, or `MB120V1-W` 1, then it is refused | return form | service test |
| AC27 | BR21, BR37 | Given the return of 1,675 `FO-HOL`, when G2 counts 1,600, then GM gets 1,600, and the return has "Ada Selisih" with 75. T1, who sent it, cannot receive it. When G2 records the 75 as going back and T1 confirms, then GP has 75 again, and the return has "Selesai" | receipt form, return | service test |
| AC28 | BR28, BR32 | Given AC25 before the return, when it is 22 December in Asia/Jakarta, then "Bibit belum kembali" shows `FO-HOL` 1,675 of 21 December in the tab of T1. S1 can still save a material request for `FO-NO1` | list, return form | service test + QA black box |
| AC29 | BR30 | Given an active opname at GM, when S1 saves or changes a request, or G1 sends, then it is refused. S1 can cancel, and G1 can give back. Given an active opname at GP, G1 can send, and T1 can receive only after the opname | request form, request, send form, receipt form, return form | service test |
| AC30 | BR31 | Given 30 documents, then page 1 has 25, and page 2 has 5. A search for `FO-HOL` shows only the documents with that item | list | service test + QA black box |
| AC31 | BR32 | Given M1, then it is in the tab "Perlu Tindakan Saya" of G1 and not of T1 or S1. After the send, it is in the tab of T1 and not of G1. The badge has the same count | list | service test + QA black box |
| AC32 | BR33 | Given M1, then the packing list shows 360 `MB120V1-W`, 467 `A10M-HOL`, and 5,000 `FO-HOL`, each with an empty column for the prepared quantity. After the send, no packing list and no Surat Jalan is offered | print, request | QA black box |
| AC33 | BR34 | Given AC13, when a reader opens the history of M1, then it shows the change from 5,000 to 4,000, the cancel, the reason, the user, and the times | request | service test |
| AC34 | BR6 | Given an item editor, when the Kelipatan permintaan is saved as 0 or −36, then it is refused. 36 and empty are saved | item form | route test |
| AC35 | BR29 | Given the first release, then "Fragrance Oil" has the mark "Kembali setiap hari", and no other category has it | – | migration test |
| AC36 | BR11, BR17 | Given no token, then each route gives 401. Given a user without the key of an action, then that action gives 403 | – | route test |
| AC37 | BR35 | Given `TRANS` 10,000 is asked for 21 December and not received, and an accepted request for 22 December lacks 3,000 `TRANS`, then `TRANS` is not proposed for 22 December | request form | service test |
| AC38 | BR35 | Given M1 and an accepted request for 22 December that lacks 72 `MB120V1-W`, then the proposal for 22 December is 72. Of the 360 that are asked, 330 go to 21 December, and 30 are left. 42 is missing and is rounded up | request form | service test |
| AC39 | BR27 | Given 23,000 `FO-NO1` received for 21 December, one request of that day that has reserved 21,654, and no recorded use, when T1 enters a return of 3,000, then the page names that request with 1,654. When T1 confirms, GP has 20,000, and the request has 20,000 | return form, return | service test + QA black box |
| AC40 | BR36 | Given S1 saved a request for 24 December with all 467 `A10M-HOL`, when S1 opens a request for 21 December that lacks 502, then `A10M-HOL` shows "Stok habis". When S1 lowers the first request to 100, then 367 is proposed | request form | service test |
| AC41 | BR16, BR38 | Given AC17 and its full receipt, when S1 saves a request for 21 December with 7 `A10M-HOL`, then it is Tambahan 1 of M1 with "Menunggu Dikirim". M1 keeps "Selesai". The page of M1 shows Tambahan 1, and for `A10M-HOL` in total 474 asked and 460 sent. A request for 21 December with the source WFG is not a Tambahan of M1 | request form, request, list | service test + QA black box |
| AC42 | BR21, BR23 | Given AC22, when T1 records the 5 `MB120V1-W` as going back to GM, then GM still has 640. T1 can no longer receive them or record them as lost. When G1 confirms, then GM has 645, and M1 has "Selesai" | receipt form, request | service test + QA black box |
| AC43 | BR21, BR22 | Given AC22 and a recorded loss of 5, when T1 withdraws it, or another person with the loss key refuses it, then no stock moves, and T1 can receive or record the 5 again | receipt form, request | service test |
| AC44 | BR3 | Given the production request of 130 `MB120V1-W` has "Sedang Diproduksi", then the proposal for 21 December stays 360. Given it reserved 130 at GP and its production is finished (P3), then the proposal is 216: only the 200 of the other request count | request form | service test |

QA scope: report needed: black box AC1–AC44, white box BR1–BR38.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Forged server fields | The body sends a number, a status, a proposal, or a sender | Refused; the server sets them | S10, BR11 | route test | planned |
| AB2 | Double submit | A save, a send, or a receipt is sent twice, or in parallel | One effect; the replay gives the first result | S11 | route test | planned |
| AB3 | Race for the last stock | Two makers ask for 467 `A10M-HOL` in parallel | One is saved. The other is refused and sees the new Tersedia | BR11, D14 | service test | planned |
| AB4 | Other Warehouse | A user without access to GP or GM opens or changes a document by its id | 404; the document is in no list and no count | S05 | route test | planned |
| AB5 | Wrong side | S1 sends a request of GM, or G1 receives at GP | Refused | S05, BR15, BR20 | route test | planned |
| AB6 | Change during the send | S1 changes M1 while G1 has the old version open and sends | 409 `STALE_VERSION`; no stock moves | D12 | service test | planned |
| AB7 | Cancel and send together | S1 cancels and G1 sends at the same time | One of them wins. A cancelled request never moves stock | BR12, BR15 | service test | planned |
| AB8 | Own receipt with act-as | The sender works as an account of GP and receives the own delivery | 403 `ACT_AS_BLOCKED` | BR18, S14 | route test | planned |
| AB9 | Stock of GM through the form | A maker reads the stock of GM for items outside production | The maker can read the Tersedia of each item that the maker selects, one at a time. The read has a rate limit. No other stock data of GM is in the answer | BR10 | route test | planned |
| AB10 | Oil out of the back door | T1 returns more than the Sisa bibit, or oil for a day that did not receive it | Refused. A return of reserved oil shows the user, the time, and the requests in the history | BR27, BR34 | service test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact; workbook 2026-12-23 |
| C2 | Actors, permissions, scope | Clear | user Q3; access-scope. The key names are for `ARC` |
| C3 | Scope and non-goals | Clear | user Q1, Q2; A1 |
| C4 | Rules and examples | Clear | BR1–BR38, AC1–AC44 |
| C5 | Data, lifecycle, delete strategy | Clear | BR12, BR23: a document is never deleted, only cancelled |
| C6 | States and transitions | Clear | States; AB6 for a change before the send |
| C7 | UX flow and list mode | Clear | user Q8 (paged, 25 per page); [ui.md](ui.md) |
| C8 | Edge, failure, and abuse cases | Clear | BR14, BR21, BR28, BR30, AB1–AB10 |
| C9 | Integrations and background work | Clear | No Google Sheets link and no file. BR28 is a read, not a job |
| C10 | Non-functional, privacy, compliance | Clear | 7 to 38 lines a day; S02 activity log on each write. No personal data |
| C11 | Impact on modules and the contract | Clear | Problem and impact; Changes to P1; For `ARC` |
| C12 | Terminology | Clear | Terms. `docs/product-context.md` needs an update before the code (For `ARC`) |
| C13 | Completion signal | Clear | AC1–AC44; the rehearsal and the daily count |

## Clarifications

### Session 2026-12-23

- Q1: What is a material request made for? → A: one production day, for all accepted requests of that day (user) → BR1, BR3
- Q2: Does the leftover oil stay at GP, or go back to GM each day? → A: it goes back each day, as today (user) → BR25–BR29, BR37. P1 changes for it
- Q3: How many confirmations does a delivery need? → A: GM sends, and GP counts and receives. No extra approval. Other transfers do not change (user) → BR15, BR17, BR18, BR20
- Q4: What does the team ask when GM has less than the need? → A: at most the stock of GM. The rest shows on the production request only, and Admin Produksi asks again when GM has stock (user) → BR5, BR7, BR8, BR16
- Q5: Which quantity does the system propose? → A: the Kekurangan, rounded up to the pack of the item. Admin Produksi can change it (user) → BR5, BR6, BR8
- Q6: Can GM send more than asked? → A: no (user) → BR15
- Q7: What happens when the oil of yesterday is not back? → A: a mark only. It blocks nothing (user) → BR28
- Q8: Which list mode? → A: 25 per page, with the tab "Perlu Tindakan Saya" (user) → BR31, BR32

- Q9: What happens with more goods after the send of a request? → A: they can be a "Tambahan" on the first request (user). Read as: each later request of that day is a Tambahan, and the first request does not change → BR16, BR38
- Q10: Does the move between GM and GP need a Surat Jalan? → A: no, the packing list is enough, because GM and GP are in one building (user) → BR33. The receipt in ERP is the proof: it holds the sender, the receiver, the times, and the counted quantities. A GM in another building needs a new decision. The transfer has a Surat Jalan already

Assumptions that the user confirmed on 2026-12-23:

- A1: the return of oil is part of P2, not P4, because P1 and P2 depend on it.
- A2: a line without a need requires no reason and no approval. It only gets a mark.
- A3: Admin Produksi sees the stock of GM in this form, as in the sheet today.
- A4: Admin Produksi can change or cancel a request until GM sends it.
- A5: GM can give a request back with a reason, for example when the goods are not on the shelf.
- A7: a loss on the way needs the approval of another person, as in each other stock loss.
- A8: "Kembali setiap hari" is a setting per category, so that the code holds no category name.
- A10: when a production moves to another day after its oil arrived, the oil goes back to GM and is asked again for the new day.
- A11: at GM, the material request that is saved first gets the stock, also when its production day is later.

Q9 replaces A6, and Q10 replaces A9. No assumption is open.

Confirmed by the user on 2026-12-24 (P3 Q11):
- A12: Q10 also holds for the Warehouse with the mark "Gudang Utama FG", because it is in the same building.

Design choices of 2026-12-23. The `SA` made them with a reason in [ui.md](ui.md) → Screen design decisions. The user saw them before the push and raised no objection. A change is still possible:

- D1: one menu item for all roles, in the group "Produksi".
- D2: requests and returns stand in one list, with the column "Jenis".
- D3: the receiver starts with empty fields and enters each count. The transfer starts with the sent quantity.

Correction of 2026-12-23: Q4 used `A10M-HOL` as the example of a shortage at GM (need 502, asked 467). That example was wrong. GP still had 191, so nothing was missing. `FO-FEE` on 17 December is a real case. The answer of Q4 does not depend on the example.

## Open questions

They do not block the design. The answers are data or a hint for the user, not rules.

- **OQ1 (production team).** How much extra oil does the team need above the recipe? The team adds a margin on top of the rounding. Only 2 of the 10 requests of 21 and 22 December equal the need rounded up to 500 ml. For example, `FO-HOL` needed 2,972, and the team asked 5,000.
- **OQ2 (production team).** What is the Kelipatan permintaan of each item? Workbook findings has the steps 36, 378, 308, and 16, and 500 ml for most oil. An empty value works too.

## Changes to P1

Q2 changed P1. The change is on `feature/production-request` since 2026-12-23, approved by the user (P1 Q17). P1 and this file now say the same.

- **P1 BR54 (new).** A daily-return item at GP serves only the production requests of the day for which it was asked (BR25). The Urutan stok of such an item holds inside that day. P1 BR19 and BR30 point to it.
- **P1 BR24.** The form of BR10 is an exception: it shows the maker the Tersedia of GM.
- **P1 BR34.** A production request with a new date releases its daily-return items. The new day needs its own material request.
- **P1 BR42, BR55 (new).** An opname counts the oil of all days together. A decrease takes the free oil first, then the last request in the Urutan stok. An increase counts for the day of the opname. The user has not confirmed this rule yet (P1 A19).
- **P1 BR43.** A return of BR27 is the one document that can take reserved stock, for a daily-return item only.
- **P1 examples.** AC33, AC34, AC38, AC40, AC45, AC47, AC59, AC62, and AC63 no longer move oil between two days. AC64 to AC68 are new.
- **Effect (P1 W11).** "Bisa dibuat sekarang" of a production request is 0 until its oil arrives at GP.

## For `ARC`

- **The link of each stock movement.** Each posting of this file must be traceable to its document from the first day. The movement names it, or the document keeps the posting group. The stock recap reads it (`docs/modules/warehouse/stock-recap/README.md`, on `feature/stock-recap`, BR4 and W1). Nobody can add the link later.
- **Tambahan.** BR38 links requests of one day, and [ui.md](ui.md) shows them. Decide if the link is stored, or read from GP, source, day, and order. It must follow a cancel of the first request.
- **One document or two.** Decide if the material request is a document of its own or an entry of the transfer from the side of GP. W1 lists what the transfer refuses today. The rules above hold for both.
- **Approvals.** The approval switches of the transfer are global. BR17 needs a condition for production deliveries.
- **Return route.** Supply BR12 refuses GOOD stock into a main Warehouse. BR26 needs an exception for this document only.
- **Oil per day.** The stock balance has no production day. The lines of the material requests, the returns, and the use (P3) can give the Sisa bibit per day.
- **Oil without a day.** Opening stock of oil at GP belongs to no material request. By P1 BR55 it counts for the day of its posting. So it must be 0 at the go-live, or go back on that day.
- **P3.** The team types the use of an oil in ml (P3 BR14). ERP does not propose it from the leftover. A return can come before or after the entry of the use.
- **Kelipatan permintaan.** An item can have a unit conversion (unit-conversion BR7). Decide if the Kelipatan reads a unit of it or is a field of its own.
- **Release order.** P1, P2, P3, P4, and the rework part of P12 go live together.
- Add the terms to `docs/product-context.md`, and the link to this module in `docs/modules/README.md`. Both need the owner position.

## Ready

Ready: 2026-12-23, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7). The user saw ASSUMPTION A12 before the Ready and raised no objection. The user confirmed it on 2026-12-24 (P3 Q11).

Change after the Ready (2026-12-24, approved by the user): this file follows the decisions of P3.
- Changed: BR3, the term Sisa bibit, A12, one workbook finding, and the P3 line in "For `ARC`". AC44 is new. No other example changed.
- More examples stand in P3: AC14 and AC53 (Sisa bibit), and AC36 (an approved Bahan pengganti).

Change after the Ready (2026-12-25, approved by the user with the Ready of the rework): a material request from Gudang FG can bring the source pieces of a rework.
- Changed: BR3, BR5, BR8, BR9, and BR20. No example changed.
- The examples stand in the rework file: Rework AC9 to AC11, AC18, and AC31.

Change after the Ready (2026-12-29, approved by the user with the Ready of the go-live plan): a rehearsal and a daily count take the place of the parallel run, because the spreadsheet closes at once.
- Changed: the success signal and C13. No rule or example changed.

Change after the Ready (2026-12-30, approved by the user with the stock recap): one line for `ARC`, the link of each stock movement. No rule or example changed.

SA hand-off (2026-12-23, holder Epheyy, SA executor Claude Code in this session):
- **Self-review SA:** pass. 38 rules, 43 examples, and 10 abuse cases. AC42, AC43, and two sentences of BR21 came after the Ready. They repeat how the transfer settles a difference today. Each user answer (Q1–Q10) is in the docs. Each example with a screen stands in the `Elements` table of that screen. The permission matrix has no empty cell. The repo check scripts and the design board did not run, because Bun is not installed here.
- **Risk 1, P1 and P2 share the oil rule.** P1 BR54 reads the mark of BR29 and the receipts and returns of this file. Build these parts together, or test P1 BR54 with their data.
- **Risk 2, the go-live.** P2 goes live only together with P1, P3, P4, and the rework part of P12.
- **Risk 3, the marks and routes.** GP needs a supply route from both main Warehouses. Without a mark or a route, nobody can save a request (BR2).
- **Risk 4, the count at the receipt.** BR17 removes the second approval, so the count of GP is the only check. D3 keeps the fields empty for this reason.
- **New for ERP:** a Warehouse asks without access to the source. Good stock goes back to a main Warehouse. Oil has a balance per production day.
- **The loss approver** needs the read key of this module to open the page. The key `warehouse:transfer:approve-loss` alone does not give it.
- **Open, not blocking the design:** OQ1, OQ2, and the design choices D1 to D3.
- **Open for `ARC`:** the list "For `ARC`" and the endpoints with the mark "(ARC)" in `ui.md`. Also the route, folder, and key names, the number format, and the tier.
- **Next:** `ARC`.

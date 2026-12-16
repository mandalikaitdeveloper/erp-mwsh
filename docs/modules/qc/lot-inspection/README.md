# QC lot inspection (S2)

Status: planned (discovery; no plan yet)
Owner modules: backend `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/modules/application/purchase/` (`internal/`, `tracking/`), `apps/api/src/lib/notification.ts`; contract `packages/shared/src/qc/`, `packages/shared/src/purchase/tracking/`, `packages/shared/src/me/notification/`; frontend `apps/web/src/features/qc/incoming/`, `apps/web/src/features/purchase/tracking/`, `apps/web/src/features/me/notification/`
Base path: `/api/app/qc`, `/api/app/purchase`, `/api/app/me/notifications`
Plans: none yet

## Purpose

QC staff check an Incoming lot in two steps: the quantity from the boxes, then the quality from a
sample. Today QC types one quantity difference by hand, and Ac / Re is only a guide. This change
records what QC finds per box, computes the quantity, recommends accept or reject, and tells
Purchasing about each shortage and surplus.

## Problem and impact

- Problem 1 (quantity): QC picks "Sesuai" or "Ada Selisih" and types Kurang or Lebih. The count
  does not say how many boxes were present or opened, or which box was short.
- Problem 2 (surplus): the API refuses a count surplus above 10% or on a PO item without a
  remainder. The goods are in the warehouse, but ERP cannot record them.
- Problem 3 (split shipment): one PO often ships by sea and by air. A surplus of one shipment
  takes the remainder of the other one, so ERP can refuse goods that match their SJ.
- Problem 4 (Purchasing): the list flag "Pengiriman melebihi pesanan" reads the shipped quantity,
  not the count. It disappears when the PO completes.
- Problem 5 (quality): Ac and Re are shown, but QC compares the defects by hand. The defect count
  is not stored.
- Who has it: QC staff, RM warehouse staff, Purchasing staff.
- Outcome: each count shows its boxes and findings; the stock equals the counted goods;
  Purchasing sees the actual condition; each decision keeps its defect count.
- Success signal: AC1–AC49 pass.
- Non-goals: defect classes and special-level tests (phase 2, DEC10); a unit conversion from roll to
  PCS (user 2026-12-16: later); boxes with mixed items; a projection of findings to unopened
  boxes; an Incoming worklist by stage (A10); freight cost per shipment; a supplier claim or an
  invoice change for a difference; tightened or reduced AQL inspection; QC Berita Acara (own PRD row).
- Affected: `qc` Incoming (count, correction, receive guard, decision, history), `purchase`
  coverage and tracking (shippable quantity, flags, detail), `notification` (new event).

## Terms

UI words stay Indonesian. `docs/product-context.md` gets the new terms with the implementation.

| Term | Meaning |
|---|---|
| Box | One package with one item: a box, a roll, or a can |
| Isi per box | Contents of one normal box, from the packing list, in the stock unit of the item |
| Jumlah box fisik | Number of boxes that are present |
| Jumlah box dibuka | Number of boxes that QC opened to check the contents |
| Baris isi | One "Isi per box" with its "Jumlah box fisik" |
| Baris temuan | Opened boxes whose contents differ from their baris isi: "N box @ X" |
| Box sisa | The last, partly filled box of a lot |
| Jumlah diterima | `received_qty` of the lot, set at `Terima Fisik` |
| Jumlah cacat | Number of defective units in the quality sample |
| Rekomendasi | "Terima" or "Tolak seluruh lot", computed from Jumlah cacat and Ac / Re |

## Codebase findings

Base branch (found 2026-12-16, after A1–A10):
- The findings below come from `main` at `0fc278f2e`. `origin/staging` is 2.503 commits ahead of it, and
  `main` is its ancestor.
- On `staging`, every job branch except `hotfix/` starts from `staging` and targets it
  (`docs/ai-development-flow.md` §2.0.1 there). `AGENTS.md` on `main` still says `main` only.
- `origin/feature/item-s4-2-qc` (197 commits ahead of `staging`, not merged) moves PO and QC to items. Its
  rules are in `docs/modules/purchase/po-qc-items/README.md` (PQ = its BR numbers).

| PQ rule there | Effect on this README |
|---|---|
| The three 10% guards are unchanged (`incoming.service.ts:860-862`, `:1164-1165`, `:1389-1390` there) | BR22–BR27 stay needed |
| PQ BR14, BR38, BR40: `Terima Fisik` posts GOOD at the QC Warehouse; `Penyerahan` moves it to the main Warehouse | The stock of AC23 and AB8 is at the QC Warehouse, not at the destination |
| PQ BR45: a count correction is refused while the lot has a `Penyerahan` | A new limit of BR14 |
| PQ BR6–BR9: a PO line has its own unit, the item unit or a unit of its conversion; QC counts in the line unit | DEC7: a unit conversion exists there. BR16 reads the line unit |
| PQ BR15: an FG item is whole, and an RM item has at most 2 decimals, in the item unit | A measured weight must pass this check (BR19) |
| PQ BR16: the AQL lot quantity is in `PCS`, also when the line unit is not `PCS` | Open question: Jumlah cacat is in `PCS`, REJECT in the line unit (BR38) |
| PQ BR3: old rows are hidden on `staging` | A6 and BR43 cover item lots only |

Quantity count:
- Exists: the reference quantity is the SJ quantity for an item with one lot, else the received
  quantity (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:1300`, `:1311`).
- Exists: a count stores expected, previous, actual, and delta, but no box data
  (`apps/api/prisma/schema.prisma:3396`). Not found: a box or package field on the Incoming,
  the lot, or the count.
- Exists: the count of a `DIRECT` lot adjusts GOOD stock of its destination and the PO coverage by
  the difference (`incoming.service.ts:1319-1323`, `:1400`).
- Exists: a lot is counted once; a change goes through Koreksi Hitung (count-decision-ux BR7, BR12).

Over-receipt guard:
- Exists: one tolerance of 10% (`purchase/internal/purchase.coverage.utils.ts:51`), used by
  `Terima Fisik` (`incoming.service.ts:1036-1050`), the count (`:1337-1352`), and Koreksi Hitung
  (`:1583-1584`).
- Exists: each guard subtracts the quantity of the other active Incomings from the PO remainder.
- Gap: with air received and sea waiting, the remainder is 0, so an air surplus of 1 is refused.
- Gap: if only the count guard changes, the surplus still blocks the sea `Terima Fisik`. The web
  form shows its reason field only above the allocated quantity
  (`incoming-receive-dialog.tsx:288`), so the user could not continue.
- Exists: the shippable quantity is the arrival room minus open shipments
  (`purchase/tracking/tracking.shared.ts:169`; `purchase.coverage.shared.ts:230`). A count surplus
  lowers it. The finished production batches also limit it (`tracking.service.ts:1124`).
- Exists: a new shipment needs an active PO (`tracking.service.ts:1395`).
- Exists: a completed PO cannot be amended (`purchase/po/amend/amend.service.ts:125`). Goods that
  arrive after an item has no Open quantity need a new PO (A4).
- Exists: a remainder cancel takes at most the arrival room (`purchase/po/po.service.ts:1712-1727`), so
  received goods are never cancelled.
- Exists: tests pin the current guard (`incoming.receive.test.ts:124`,
  `incoming.count-over-receipt-rows.test.ts:106`, `incoming.count-correction.coverage.test.ts:94`).

Purchasing:
- Exists: one PO item can be in several shipments. Each shipment has its own transport, dates,
  documents, and one QC Incoming (receipt-flow BR9; `schema.prisma:2283`, `:2316`).
- Exists: follow-up flags only for an active PO (`tracking.shared.ts:301-305`).
- Exists: the bell serves one event. Its row requires a payment (`schema.prisma:4090`, `:4097`).
- Reuse: `notifyAccounts` (`apps/api/src/lib/notification.ts`) and the recipient rule of
  termin-tracking BR31 (`payment-term.service.ts:174-178`).

Quality:
- Exists: one plan per `PCS` lot with n unit, Ac, and Re, stored with the decision
  (sampling-standard-simplify BR11–BR14). Another unit has no plan (sampling-standard BR7, BR13).
- Exists: a decision with REJECT above 0 needs a reason
  (`packages/shared/src/qc/incoming/incoming.schema.ts:314-315`).
- Not found: a defect count or a recommendation.
- Exists: the Incoming list has a status filter (`incoming/components/index.tsx`).

Other:
- Local `main` of one checkout holds the unpushed commit `c9700f829` (2026-11-27). It edits the
  same dialogs for the removed handover flow. It is not an input of this change.
- Development data: not read. The seed has the units `PCS`, `ML`, and `KG`
  (`apps/api/prisma/seed-data/rm.json`).

Practice:
- A tolerable deficiency per package depends on its nominal quantity. R 87 also tests the average
  ([OIML R 87:2016](https://www.oiml.org/en/files/pdf_r/r087-e16.pdf), Table 1).
- The box sample follows the company procedure IK.QC.01.01 (n box = ⌈√N + 1⌉, at most N).
- SAP separates partial deliveries into inbound deliveries
  ([SAP, Creating Inbound Deliveries](https://help.sap.com/saphelp_46c/helpdata/en/54/bfd5b4127611d3bd170060087d1bfc/content.htm)) `[Likely]`.
- Dynamics 365 splits an order line into deliveries with their own date, quantity, and transport
  ([Delivery schedules](https://learn.microsoft.com/en-us/dynamics365/supply-chain/sales-marketing/delivery-schedules)) `[Likely]`.
- SAP refuses an overdelivery by default
  ([SAP, Underdeliveries and Overdeliveries](https://help.sap.com/saphelp_46c/helpdata/en/a5/63343943a211d189410000e829fbbd/content.htm)).
  The user chose to accept it. That is a company rule, not the SAP default.
- SAP can mail the buyer at a goods receipt, or only at an underdelivery
  ([SAP, message at goods receipt](https://help.sap.com/saphelp_46C/helpdata/EN/50/6dec6eb435d1118b3f0060b03ca329/content.htm)) `[Likely]`.
- SAP can move defective pieces of an accepted lot to blocked stock and the rest to unrestricted
  stock ([SAP, QM in Procurement](https://help.sap.com/saphelp_46c/helpdata/EN/db/8526e8dd3f11d3b28b0050da4ceab0/content.htm)) `[Likely]`.
- ISO 2859-1 has clauses for non-acceptable lots and nonconforming items. Their text was not read;
  the public preview shows only the contents page.

Weak points (told to the user):
- W1: unopened boxes count as normal, so a shortage can be recorded too low. User kept it (DEC3).
- W2: a surplus above 10% becomes stock before Purchasing sees it. User kept it (DEC11). Guards:
  BR24, BR25, BR29, BR34.
- W3: a typing error in the number of boxes can multiply the stock. Guard: BR25.

Recommendation: two slices. Slice 1 = quantity, surplus, and Purchasing (BR1–BR34, BR43), because
the Purchasing flags replace the removed refusal. Slice 2 = quality (BR35–BR42, BR44).

## Actors and permissions

No new permission key.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| RM warehouse staff | Receive a shipment (`Terima Fisik`) | `qc:incoming:receive` and the PO category `receive` key | PO categories of the role | planned (guard change) |
| QC staff | Count a lot; Koreksi Hitung | `qc:incoming:count` and the PO category `receive` key | PO categories of the role | planned |
| QC staff | Enter Jumlah cacat and decide a lot | `qc:incoming:decide` and the PO category `read` key | PO categories of the role | planned |
| QC reader | See the count lines, the recommendation, and "Riwayat" | `qc:incoming:read` | all Incoming | planned |
| Purchasing | See the flags and the detail per shipment | `purchase:tracking:read` and the PO category `read` key | PO categories of the role | planned |
| Purchasing (recipient) | Receive the bell | `purchase:tracking:write`, `purchase:tracking:read`, and the PO category `read` key | PO category of the count | planned |

## Scope

In scope: the items of `Business rules`.
Out of scope: `Problem and impact` → Non-goals.

## Business rules

N = all physical boxes of the lot. T = tolerable deficiency.

### Quantity from the boxes

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A count has one or more baris isi per lot. Each one needs "Isi per box" and "Jumlah box fisik" | user 2026-12-15 (form), 2026-12-16 (two contents in one packing list) | service, form | planned |
| BR2 | "Jumlah box dibuka" is required per lot | user 2026-12-16 | service, form | planned |
| BR3 | A baris temuan belongs to one baris isi and holds a number of opened boxes (1 or more) and their contents (0 or more). The contents differ from "Isi per box" | user 2026-12-15 | service, form | planned |
| BR4 | The normal boxes of a baris isi are its physical boxes minus its finding boxes minus its box sisa. The system computes them; QC cannot edit them | user 2026-12-16 ("diisi otomatis") | service, form | planned |
| BR5 | With one baris isi, a Jumlah diterima that is not a multiple of "Isi per box" adds one box sisa with the remainder. QC can remove it when no such box exists. With two or more baris isi the system adds none; QC enters the partial box as its own baris isi | user 2026-12-16 (DEC8); user 2026-12-16 (A1: removal, two or more lines) | service, form | planned |
| BR6 | The counted quantity is the sum of boxes × contents over all normal, finding, and sisa boxes. Selisih = counted quantity − Jumlah diterima, also for an item with one lot | user 2026-12-15 (DEC2) | service | planned |
| BR7 | A finding changes only the boxes that it names. An unopened box counts as normal | user 2026-12-15 (DEC3) | service | planned |
| BR8 | The finding boxes of a baris isi are at most its physical boxes. All finding boxes are at most "Jumlah box dibuka", and the opened boxes are at most N | user 2026-12-16 (DEC2) | service, form | planned |
| BR9 | The minimum number of opened boxes is ⌈√N⌉ + 1, and never more than N | IK.QC.01.01; user 2026-12-16 (DEC2) | pure calculation, form | planned |
| BR10 | Fewer opened boxes than the minimum need a typed reason. "Riwayat" shows the numbers and the reason | user 2026-12-16 | service, form | planned |
| BR11 | A difference comes only from the box numbers and the baris temuan. The form has no SJ quantity and no field for a typed difference; the API refuses a typed counted quantity | user 2026-12-15, 2026-12-16 ("ditulis per box nya") | service, form | planned |
| BR12 | The system writes the note of a difference from its causes: missing or extra boxes, and each finding. The difference itself needs no typed reason (BR24 can need one) | user 2026-12-15 (DEC5), 2026-12-16 (DEC11) | service | planned |
| BR13 | A saved count keeps its lines unchanged. "Riwayat" shows them | user 2026-12-15 ("nanti akan dicatat"); S13 | service | planned |
| BR14 | Koreksi Hitung uses the same entry (BR1–BR12) and keeps its one required "Alasan koreksi" | count-decision-ux BR12, BR13 | service, form | planned |
| BR15 | Each lot is counted on its own, from boxes that hold only its item | user 2026-12-15 (DEC4) | form | planned |

### Weight (unit `KG`)

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR16 | For a lot with unit `KG`, QC enters the net weight of every opened box; the system makes the baris temuan. A lot with another unit uses typed findings without a tolerance | user 2026-12-15 (DEC7), 2026-12-16 (existing units only); user 2026-12-16 (A5) | service, form | planned |
| BR17 | T comes from OIML R 87:2016 Table 1 for "Isi per box" (table below) | user 2026-12-16 ("ikuti saran gaya r 87") | pure calculation | planned |
| BR18 | A weight that differs from "Isi per box" by at most T counts as "Isi per box" | user 2026-12-16 (DEC9) | service | planned |
| BR19 | A weight that differs by more than T counts as the measured weight, so the whole difference counts | user 2026-12-16 (DEC9) | service | planned |
| BR20 | A shortage above 2 × T also shows a strong warning | user 2026-12-16 (DEC9) | form, "Riwayat" | planned |
| BR21 | When the average weight of the opened boxes of a baris isi is below "Isi per box", a warning shows. Stock does not change | user 2026-12-16 (DEC9) | form, "Riwayat" | planned |

T per box: up to 50 g 9%; up to 100 g 4,5 g; up to 200 g 4,5%; up to 300 g 9 g; up to 500 g 3%;
up to 1 kg 15 g; up to 10 kg 1,5%; up to 15 kg 150 g; above 15 kg 1%. Round T up to the next
0,1 g up to 1 kg, and to the next gram above 1 kg.

### Surplus and split shipments

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR22 | A count or a Koreksi Hitung always adds its surplus to the PO item of the lot. A missing PO remainder or the 10% tolerance no longer refuses it | user 2026-12-16 (DEC11) | service | planned |
| BR23 | A surplus within the PO remainder needs only the automatic note (BR12) | user 2026-12-16 (DEC11) | service, form | planned |
| BR24 | A surplus above the PO remainder needs a typed reason | user 2026-12-16 ("alasan wajib diketik") | service, form | planned |
| BR25 | A counted quantity above 110% of Jumlah diterima needs a confirmation that shows the quantity before and after. The typed reason of BR24 stays | user 2026-12-16 (confirmation); user 2026-12-16 (A2: basis per lot) | service, form | planned |
| BR26 | `Terima Fisik` compares each item with the quantity of its own shipment. At or below it: no reason. Above it: a typed reason. Above 110% of it: refused. The PO remainder no longer refuses a receive | user 2026-12-16 (DEC12) | service, form | planned |
| BR27 | While a PO item still has an Open quantity, a count surplus does not lower its shippable quantity | user 2026-12-16 ("Boleh 7.200"); user 2026-12-16 (A4: Open 0) | service | planned |

### Information for Purchasing

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR28 | PO Tracking shows "Ada kelebihan" when the received quantity of a PO item is above its net ordered quantity | user 2026-12-16 (DEC13) | service, page | planned |
| BR29 | Above 110% of the net ordered quantity the flag reads "Kelebihan lebih dari 10%" instead | user 2026-12-16 (DEC11, DEC13) | service, page | planned |
| BR30 | PO Tracking shows "Ada kekurangan" for a PO item when all of these hold: a counted shipment is short, the item has no surplus in total, and the item still has a shippable quantity | user 2026-12-16 (total per item; cleared by a follow-up shipment or a closed remainder) | service, page | planned |
| BR31 | The flags show on active and completed POs, and not on a cancelled PO | user 2026-12-16 (DEC13); tracking BR17 | service, page | planned |
| BR32 | The PO Tracking detail shows per item and shipment: Dikirim, Diterima, Hasil hitung, Selisih (Hasil hitung − Dikirim), and the note and reason | user 2026-12-16 (DEC13) | service, page | planned |
| BR33 | A shipment that QC did not count shows "Belum dihitung" and no Selisih, and it never counts as short | user 2026-12-16 (DEC13) | service, page | planned |
| BR34 | A saved count with a Selisih creates one unread bell notification per recipient. It names the PO, the transport, and each item with its difference. A click opens the PO Tracking detail | user 2026-12-16 ("Ya, keduanya"); recipients: termin-tracking BR31, user 2026-12-16 (A3) | service, page | planned |

### Quality

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR35 | After a saved count, an actor who may decide continues to "Keputusan Kualitas" of the counted lots. The count and the decision stay two separate saves | user 2026-12-15 ("setelah hitung kuantiti hitung kualitas") | page | planned |
| BR36 | A decision on a lot with a sampling plan needs "Jumlah cacat": a whole number from 0 to n unit. The quality sample is n unit; it is not the number of opened boxes | user 2026-12-15 (DEC6, DEC10) | service, form | planned |
| BR37 | Jumlah cacat at or below Ac recommends "Terima". At or above Re it recommends "Tolak seluruh lot" in red. QC makes the decision | user 2026-12-16; `docs/product-context.md` → Ac / Re | pure calculation, page | planned |
| BR38 | "Terima" fills REJECT with Jumlah cacat and GOOD with the rest of HOLD. QC can change both. The reject reason is filled from the defect count | user 2026-12-16; user 2026-12-16 (A7: filled reason) | form | planned |
| BR39 | "Tolak seluruh lot" fills no quantity. The lot stays HOLD until QC rejects the whole lot, or sorts it and enters GOOD and REJECT | user 2026-12-16 | form | planned |
| BR40 | A decision against the recommendation needs a typed reason. Against "Terima": the total REJECT of the lot differs from Jumlah cacat. Against "Tolak seluruh lot": the total GOOD of the lot is above 0 | user 2026-12-16 | service, form | planned |
| BR41 | The decision stores Jumlah cacat, the recommendation, and the reason with its sampling plan. They never change, and "Riwayat" shows them | user 2026-12-16; sampling-standard BR12 | service | planned |
| BR42 | A lot without a sampling plan has no Jumlah cacat and no recommendation; QC enters GOOD and REJECT as today | sampling-standard BR13 | service, form | planned |
| BR44 | The first decision of a lot carries Jumlah cacat. A later decision on the rest of HOLD shows it and does not ask for it again, unless the first decision was corrected | user 2026-12-16 (A8) | service, form | planned |

### Release

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR43 | Every lot that is not counted at the release uses the new count. A count from before the release shows without lines | user 2026-12-16 (A6) | service, page | planned |

### Rules of other modules that this change replaces

| Rule | Change |
|---|---|
| count-decision-ux BR2, BR3, BR4, BR5 | "Sesuai" and "Ada Selisih" become the box entry (BR1–BR12); the reference is Jumlah diterima |
| count-decision-ux BR9 | The GOOD default holds only for a lot without a plan (BR38, BR39, BR42) |
| count-decision-ux BR14, BR16 | The over-receipt reason stays; the 10% refusal ends (BR22–BR25) |
| arrival-document BR17 | "A surplus follows the over-receipt guard" becomes BR22–BR25 |
| tracking BR17, BR31 | The excess flag reads the received quantity (BR28–BR31); a surplus does not lower the shippable quantity (BR27) |
| notification README, Purpose | The bell serves a second event (BR34) |

arrival-document BR19 stays: a count decrease that needs more GOOD stock than the destination holds
is refused with the stock opname message.

## Acceptance criteria

Setup P: a PO for KARTU GARANSI, unit `PCS`, net ordered 9.000, with the shipments "Udara" 1.800
and "Laut" 7.200. The tables name a screen as `/qc/incoming/$slug` (Incoming) or
`/purchase/tracking` (Tracking).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR6 | Given a lot received 9.000, when QC enters 300 box @ 30, opens 19, and has no finding, then the counted quantity is 9.000 and the Selisih is 0 | Incoming | API test + FE UI test |
| AC2 | BR1 | Given a lot received 4.000, when QC enters 100 box @ 30 and 20 box @ 50, and 1 box of the second line @ 48, then the counted quantity is 3.998 and the Selisih is −2 | Incoming | API test |
| AC3 | BR2 | Given the lot of AC1 and an empty "Jumlah box dibuka", when QC saves, then the field shows an error and nothing is saved | Incoming | shared schema test + FE UI test |
| AC4 | BR3, BR4, BR6 | Given the lot of AC1, when QC adds 1 box @ 28 and 1 box @ 31, then the normal boxes show 298, the counted quantity is 8.999, and the Selisih is −1 | Incoming | API test + FE UI test |
| AC5 | BR3 | Given "Isi per box" 30, when QC adds a baris temuan of 1 box @ 30, then the line shows an error and nothing is saved | Incoming | shared schema test |
| AC6 | BR5 | Given a lot received 1.000, when QC enters 34 box @ 30, then the form adds 1 box sisa @ 10, the normal boxes show 33, and the Selisih is 0 | Incoming | API test + FE UI test |
| AC7 | BR5 | Given the lot of AC6, when QC enters 33 box @ 30 and removes the box sisa, then the counted quantity is 990 and the Selisih is −10. With the box sisa it is 970 and −30 | Incoming | calculation test |
| AC8 | BR7 | Given the lot of AC4, when the count is saved, then no unopened box changes: 281 unopened boxes count as 30 each | Incoming | calculation test |
| AC9 | BR8 | Given 2 opened boxes, when a client sends findings for 3 boxes, then the API refuses the count and nothing changes | - | API test |
| AC10 | BR9 | Given N = 1, 2, 20, 60, 240, and 300, then the minimum is 1, 2, 6, 9, 17, and 19 | Incoming | calculation test |
| AC11 | BR10 | Given N = 240, when QC opens 16 boxes without a reason, then the reason field shows an error. With the reason "Forklift rusak" the count is saved and "Riwayat" shows 16 of 17 and the reason | Incoming | API test + FE UI test |
| AC12 | BR11 | Given a counted quantity typed in a direct request, then the API refuses it and stores no count and no stock posting | - | API test |
| AC13 | BR12 | Given the count of AC4, then the note names 1 box @ 28 (−2) and 1 box @ 31 (+1), and no reason was typed. With 299 boxes and no finding, the note names 1 missing box (−30) | Incoming | API test |
| AC14 | BR13 | Given the saved count of AC4, when a reader opens "Riwayat", then it shows 300 box fisik, 19 box dibuka, and both findings | Incoming | API test + FE UI test |
| AC15 | BR14 | Given the count of AC4, when QC corrects it to 300 box @ 30 without a finding and enters "Alasan koreksi", then the counted quantity is 9.000 and "Riwayat" keeps both counts | Incoming | API test |
| AC16 | BR15 | Given an Incoming with two items, when QC opens the count, then each lot has its own baris isi and its own opened boxes | Incoming | FE UI test |
| AC17 | BR16 | Given a `KG` lot received 500 in 20 box @ 25, when QC sets 6 opened boxes, then 6 weight fields show and all are required. A `PCS` or `ML` lot shows none | Incoming | FE UI test |
| AC18 | BR17 | Given "Isi per box" 5, 12, and 25 KG, then T is 75 g, 150 g, and 250 g | - | calculation test |
| AC19 | BR18 | Given the lot of AC17 and one box of 24,75 KG with the others at 25, then the counted quantity is 500 and the Selisih is 0 | Incoming | calculation test |
| AC20 | BR19 | Given the same lot and one box of 24,70 KG, then the counted quantity is 499,70. With one box of 25,40 KG it is 500,40 | Incoming | calculation test + API test |
| AC21 | BR20 | Given the same lot and one box of 24,40 KG, then the counted quantity is 499,40 and the strong warning shows. At 24,50 KG the strong warning does not show | Incoming | calculation test + FE UI test |
| AC22 | BR21 | Given weights 24,80 · 24,80 · 24,90 · 25,00 · 25,00 · 24,80, then the average is 24,88, the warning shows, and the counted quantity stays 500 | Incoming | calculation test + FE UI test |
| AC23 | BR22, BR24 | Given setup P with Udara received and Laut waiting, when QC counts Udara as 62 box @ 30 with a typed reason, then 1.860 is saved and the destination GOOD stock rises by 60 | Incoming | API test |
| AC24 | BR24 | Given the count of AC23 without a typed reason, when QC saves, then the reason field shows an error and nothing is saved | Incoming | API test + FE UI test |
| AC25 | BR23 | Given setup P without the shipment Laut, when QC counts Udara as 1.860, then the count is saved without a typed reason | Incoming | API test |
| AC26 | BR25 | Given Laut received 7.200 and 2.400 box @ 30 typed by mistake, when QC saves, then a confirmation shows 7.200 and 72.000. With "Batal" nothing is saved | Incoming | FE UI test |
| AC27 | BR25 | Given the count of AC26 in a direct request without the confirmation, then the API refuses it and nothing changes | - | API test |
| AC28 | BR26 | Given AC23 is saved, when the warehouse receives Laut 7.200, then it is saved without a reason | Incoming | API test + FE UI test |
| AC29 | BR26 | Given Laut 7.200, when the warehouse receives 7.300 without a reason, then the reason field shows an error; with a reason it is saved. 7.920 with a reason is saved, and 7.921 is refused | Incoming | API test |
| AC30 | BR27 | Given setup P without Laut and Udara counted as 1.860, when Purchasing records Laut 7.200, then it is saved. 7.201 is refused with "Kuantitas melebihi sisa yang dapat dikirim (7200)" | Tracking | API test |
| AC31 | BR28, BR31 | Given Udara counted as 1.860 and Laut as 7.200, when the PO is completed, then the list shows "Ada kelebihan" | Tracking | API test + FE UI test |
| AC32 | BR29 | Given received 9.900, then the flag is "Ada kelebihan". Given received 9.930 (Udara 2.730, Laut 7.200), then it is "Kelebihan lebih dari 10%" | Tracking | API test |
| AC33 | BR30 | Given Udara counted as 1.760 and Laut 7.200 on the way, then the item shows "Ada kekurangan". After a follow-up shipment of 40, the flag is gone | Tracking | API test |
| AC34 | BR30 | Given the shortage of 40 of AC33 and no follow-up, when Purchasing closes the remainder, then the flag is gone and the detail still shows −40 | Tracking | API test |
| AC35 | BR28, BR30 | Given Udara counted +60 and Laut −30, then the list shows only "Ada kelebihan", and the detail shows +60 and −30 | Tracking | API test + FE UI test |
| AC36 | BR31 | Given setup P is cancelled before any receive, then no flag shows | Tracking | API test |
| AC37 | BR32 | Given AC23 is saved, when Purchasing opens the detail, then Udara shows Dikirim 1.800, Diterima 1.800, Hasil hitung 1.860, Selisih +60, and the typed reason | Tracking | API test + FE UI test |
| AC38 | BR33 | Given Udara counted as 1.800 and Laut on the way, then Laut shows "Belum dihitung" and no "Ada kekurangan" shows | Tracking | API test |
| AC39 | BR34 | Given AC23 is saved, then each recipient has one unread notification with the PO number, "Udara", and KARTU GARANSI +60. A repeat of the same request adds none | topbar bell | API test + FE UI test |
| AC40 | BR34 | Given a count with Selisih 0, or an account without the PO category read key, then no notification is created for it | - | API test |
| AC41 | BR35 | Given a user with the count and decide keys, when the count is saved, then "Keputusan Kualitas" opens for the counted lots. Without the decide key it does not open. When the decision fails, the count stays saved | Incoming | FE UI test + QA black box |
| AC42 | BR36 | Given a counted lot of 1.000 with 80 unit, Ac 7 / Re 8, when QC leaves Jumlah cacat empty or enters 81, then the field shows an error and nothing is saved | Incoming | API test + FE UI test |
| AC43 | BR37 | Given the lot of AC42, then 7 defects show "Terima", and 8 defects show "Tolak seluruh lot" in red | Incoming | calculation test + FE UI test |
| AC44 | BR38 | Given the lot of AC42 and 3 defects, then the form fills REJECT 3 and GOOD 997, and the decision is saved without a typed reason | Incoming | API test + FE UI test |
| AC45 | BR39 | Given the lot of AC42 and 9 defects, then GOOD and REJECT are empty and HOLD stays 1.000. "Tolak Seluruh Lot" fills REJECT 1.000 | Incoming | FE UI test |
| AC46 | BR40 | Given 9 defects, when QC enters GOOD 991 and REJECT 9 without a reason, then the reason field shows an error. Given 3 defects and GOOD 1.000, then the same error shows | Incoming | API test + FE UI test |
| AC47 | BR41 | Given the decision of AC46 with the reason "Sudah disortir", when a reader opens "Riwayat", then it shows 9 of 80, "Tolak seluruh lot", and the reason. A later change of the default standard does not change it | Incoming | API test |
| AC48 | BR42, BR43 | Given a `KG` lot that was received before the release and not counted, then the new count form shows, and its decision has no Jumlah cacat. A count from before the release shows its quantity and no lines | Incoming | API test + QA black box |
| AC49 | BR44, BR40 | Given the lot of AC42 with 3 defects, when QC saves GOOD 597 and REJECT 3, then HOLD is 400. The next decision shows 3 of 80, has no Jumlah cacat field, and saves GOOD 400 without a typed reason | Incoming | API test + FE UI test |

QA scope: report needed: black box AC1–AC49, white box BR1–BR44.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered total | A client sends a counted quantity, a Selisih, or normal boxes next to the lines | 422 `VALIDATION_ERROR`; the server computes them | S10, BR11 | API test | planned |
| AB2 | Skipped confirmation | A direct request counts above 110% without the confirmation | Refused; no stock posting | BR25 | API test | planned |
| AB3 | Double submit | The same count is sent twice, or in parallel | One count, one stock posting, one notification per recipient | S11 | API test | planned |
| AB4 | Parallel counts | Udara and Laut of one PO item are counted at the same time | Both deltas are in the coverage; the reason rule uses the committed remainder | D12–D14 | API test | planned |
| AB5 | Tampered recommendation | A client sends n unit, Ac, Re, or the recommendation | 422 `VALIDATION_ERROR`; the server computes it | S10, BR37 | API test | planned |
| AB6 | Hidden shortage | QC saves fewer opened boxes without telling anyone | Refused without a reason; "Riwayat" keeps the numbers | BR10 | API test | planned |
| AB7 | Cross-scope read | An account without the PO category read key opens the detail, the flags, or the bell row | Refused or not listed, as today | S05, S09 | API test | planned |
| AB8 | Negative stock | A correction lowers a count after the goods left the destination | Refused with the stock opname message; stock stays at 0 or above | arrival-document BR19 | API test | planned |

## SOP decisions

`feature-design` fills this table.

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-15, 2026-12-16 |
| C2 | Actors, permissions, scope | Clear | existing keys; A3 for the bell |
| C3 | Scope and non-goals | Clear | A9 (two slices), A10 (worklist) |
| C4 | Rules and examples | Clear | BR1–BR44, AC1–AC49 |
| C5 | Data, lifecycle, delete strategy | Clear | posted counts and decisions never change (BR13, BR41, S13) |
| C6 | States and transitions | Clear | A4 (Open quantity 0 through a surplus), A8 (second decision); the plan of a lot stays bound to what QC saw (simplify BR14) |
| C7 | UX flow and list mode | Clear | user 2026-12-15 (form); no new list screen, the existing lists keep their mode |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB8 |
| C9 | Integrations and background work | N/A | no job, file, or sheet changes; the bell row is written in the count transaction |
| C10 | Non-functional, privacy, compliance | Clear | existing limit of 100 lots per count; no personal data; no new export |
| C11 | Impact on modules and the contract | Clear | Codebase findings; the replaced rules table |
| C12 | Terminology | Clear | Terms |
| C13 | Completion signal | Clear | AC1–AC49 |

## Clarifications

### Session 2026-12-15

- Q: What are the sample boxes for? → A: the quantity; the quality test has its own sample (user; DEC1, DEC6)
- Q: What is the normal content of a box? → A: the packing list (user)
- Q: How does a finding change the total? → A: directly, without a projection to unopened boxes (user; DEC3)
- Q: Who enters the form? → A: QC staff, in the quantity check form (user)
- Q: An excess in a box? → A: added, with a note (user)
- Q: Boxes with mixed items? → A: no, one item per box (user; DEC4)
- Q: How does QC enter it? → A: normal boxes @ contents, and one line per finding, for example 1 box @ 28 (user; DEC2)

### Session 2026-12-16

- Q: Who fills the normal boxes? → A: the system; "Jumlah box dibuka" is required (user)
- Q: Fewer opened boxes than the minimum? → A: allowed, with a required reason (user)
- Q: Weight tolerance? → A: the R 87 style (user; DEC9)
- Q: Two phases, quantity and one AQL first, defect classes later? → A: yes (user; DEC10)
- Q: More boxes than the packing list? → A: always added per item; above the PO remainder a typed reason (user; DEC11)
- Q: `Terima Fisik` against the own shipment? → A: yes, and Purchasing sees a warning (user; DEC12)
- Q: Which flags does Purchasing see? → A: shortage and surplus, and a bell for both (user; DEC13)
- Q: Can QC type a difference directly? → A: no, per box in a baris temuan (user)
- Q: The form after a "Tolak" recommendation? → A: red text "Tolak seluruh lot"; the lot stays HOLD until QC chooses (user)
- Q: Laut 7.200 after Udara was counted +60? → A: allowed (user)
- Q: Udara +60 and Laut −30 in the list? → A: only the total per item; the detail shows both (user). This replaces the earlier example with two flags
- Q: The unit of plastic rolls? → A: use the units that ERP supports now; a conversion from roll to PCS comes later (user)
- Q: The form after a "Terima" recommendation with 3 defects? → A: REJECT 3, GOOD the rest (user)
- Q: A decision against the recommendation? → A: allowed, with a required reason (user)
- Q: Two box contents for one item? → A: it can happen (user)
- Q: A guard against a typing error above 10%? → A: a confirmation with the quantity before and after (user)
- Roster: inline; positions SA, ARC, BE, FE, QA = Kujangga; doc and code reviewer `codex:gpt-6.1-sol`, effort high; contract, be, and fe executor = this session (`claude:opus-5-5`); finish = stop before push; GitHub tracking = no (user)

Assumptions A1–A10, explained with examples and confirmed by the user on 2026-12-16 ("Setuju semua"):

- A1: the box sisa can be removed, and it is automatic only with one baris isi → BR5
- A2: the 110% of the confirmation is measured per lot against Jumlah diterima → BR25
- A3: the bell goes to the recipients of the payment bell, one notification per save; a Koreksi Hitung with another result sends one too → BR34
- A4: a PO item without an Open quantity takes no new shipment, as today, also when a surplus or a closed remainder took it to 0 → BR27
- A5: QC enters the net weight with at most 2 decimals, as every quantity today → BR16
- A6: lots that wait for a count at the release use the new form → BR43
- A7: the reject reason after "Terima" is filled, for example "3 cacat dari 80 unit" → BR38
- A8: the defect count belongs to the first decision of a lot. A later decision on the rest of HOLD shows it and does not ask again, unless the first decision was corrected → BR44
- A9: two slices, each with its own plan: quantity with Purchasing, then quality
- A10: the Incoming worklist by stage of the PRD idea stays out; the list has a status filter

### Decision log

`DEC` numbers name the decisions of the sessions above. `D11`–`D14` in `Abuse cases` are backend rule IDs.

| # | Decision | Not chosen, and why |
|---|---|---|
| DEC1 | The sample boxes serve the quantity count | One sample for quantity and quality: the two checks have different sample sizes |
| DEC2 | Base = Jumlah diterima. QC enters Isi per box, Jumlah box fisik, Jumlah box dibuka, and one line per finding. The rest is computed | Filling the number of boxes from the packing list: it hides missing boxes |
| DEC3 | A finding changes the total directly | A projection to the unopened boxes: refused by the user. The recorded shortage can be too low (W1) |
| DEC4 | One item per box, checked per item | Mixed boxes |
| DEC5 | The difference and its note are automatic. "Manual" means a baris temuan, not a typed difference | A typed difference: it has no box as evidence |
| DEC6 | The visual check counts the quantity. The quality test has its own sample (n unit) | - |
| DEC7 | Units: `PCS`, plastic roll, `KG`. A roll uses the stock unit that ERP has now | A conversion from roll to PCS: later, as its own change |
| DEC8 | The last, partly filled box is an automatic line | - |
| DEC9 | Weight tolerance in the style of OIML R 87. Within T: no change. Beyond T: the whole difference | A fixed percentage for all weights |
| DEC10 | Phase 1: quantity, and one AQL with a defect count. Phase 2: defect classes and special-level tests | Everything at once |
| DEC11 | A surplus is always added per PO item. Above the PO remainder: a typed reason. Above 10%: also a mark for Purchasing | Refusing it, as SAP does by default: the goods are already in the warehouse |
| DEC12 | `Terima Fisik` compares each shipment with its own quantity | The PO remainder: a surplus by air would block the goods that come by sea |
| DEC13 | Purchasing sees shortage and surplus flags, the detail per shipment, and a bell for both | Numbers in the list flag: one PO can mix `PCS` and `KG`. Two flags for +60 and −30 of one item: the shortage flag would never clear |

### Original request

Stakeholder note of 2026-12-15, about the dialog "Terima Fisik ke Gudang QC" of a lot of 70.000 Pcs
KARTU GARANSI:

> box sampel 1 2 3 di hitung kualitas. kalo sudah sesuai centang, kalo ga sesuai langsung tulis
> actualnya, masio 29 gaapa nanti itung langsung di quantitynya -1. jadi nanti isi formnya jumlah kolom
> berdasarkan matriks yang digunakan. misalnya uji visual butuh berapa box maka yang ditampilkan berapa.
> misal kalo ada ketidaksesuaian nanti akan dicatat. lalu nanti akan dihitung otomatis berdasarkan temuan
> itu. langsung tulis simpan hitung. gaperlu nulis sj dan selisih. setelah hitung kuantiti hitung kualitas

## Ready

Ready: not yet. The Ready stop waits for the user (`feature-discovery` step 7).

### Continue in another session

State on 2026-12-16: the discovery is written and A1–A10 are confirmed; no design, plan, or code exists. The branch is
`feature/qc-lot-inspection`. This README holds every decision; the chat history is not needed.

| Step | Action |
|---|---|
| 1 | `git fetch origin`, then `git switch feature/qc-lot-inspection` |
| 2 | Set `git config user.email` to a registered address (`docs/team.md`), then run `bun run team:whoami` |
| 3 | Start a new agent session in the repo and send the prompt below |
| 4 | Ask the user to move the branch to the base `staging` (Codebase findings → Base branch). After a yes, merge `origin/staging`, start a new session, and update the findings, BR14, BR16, BR19, BR38, BR43, AC23, and AB8. Then ask the Ready question |
| 5 | After a yes: write the date above, set the PRD row to `ready`, commit, and write the `ui.md` requirements (`feature-design` step 6 part A) |
| 6 | Design, plan, Codex review, start bundle; then slice 1, then slice 2 |

Prompt:

```text
Lanjutkan fitur QC lot inspection di branch feature/qc-lot-inspection.
Baca docs/modules/qc/lot-inspection/README.md sampai habis, terutama Business rules, Decision log, dan Continue in another session.
Roster dan mode kerja sudah diputuskan di Clarifications; jangan tanya ulang.
Mulai dari step 4: dasar branch dan pertanyaan yang masih terbuka.
```

- Only the open questions below and the Ready question are undecided.
- The user approved the push of this draft on 2026-12-16. A later push needs a new approval.
- The commit `c9700f829` and the IQC app repo exist only on the first device. The work does not need them.

## Open questions

- Move this branch to the base `staging`? — owner: user, blocks: Ready
- A lot whose line unit is not `PCS`: how does Jumlah cacat (`PCS`) fill REJECT (line unit)? — owner: user, blocks: Ready
- How does an old web tab that still sends the old count body behave after the deploy? — owner: ARC, blocks: `api.md`
- A remainder cancel and a shipment read different limits after a surplus (7.140 and 7.200 in AC30). How does the PO Tracking detail show both? — owner: ARC, blocks: `api.md`, `ui.md`
- Does the production batch limit (`tracking.service.ts:1124`) also need BR27? — owner: ARC, blocks: `api.md`

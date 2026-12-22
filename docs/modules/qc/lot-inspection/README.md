# QC lot inspection (S2)

Status: implemented (branch `feature/qc-lot-inspection`)
Owner modules: backend `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/modules/application/purchase/` (`internal/`, `tracking/`), `apps/api/src/lib/notification.ts`; contract `packages/shared/src/qc/`, `packages/shared/src/purchase/tracking/`, `packages/shared/src/me/notification/`; frontend `apps/web/src/features/qc/incoming/`, `apps/web/src/features/purchase/tracking/`, `apps/web/src/features/me/notification/`
Base path: `/api/app/qc`, `/api/app/purchase`, `/api/app/me/notifications`
Plans: [quantity](../../../plans/2026-12-16-qc-lot-quantity.md), [quality](../../../plans/2026-12-16-qc-lot-quality-release.md)

## Purpose

QC staff check an Incoming lot in two steps: the quantity from the boxes, then the quality from a
sample. Today QC types one quantity difference by hand, and Ac / Re is only a guide. This change
records what QC finds per box, computes the quantity, recommends accept or HOLD, and tells
Purchasing about each shortage and surplus.

The way of a lot after the decision is a separate feature: [lot-release](../lot-release/README.md) (S3) holds Gudang QC,
the `Penyerahan`, the quality report, and the Label QC.

## Problem and impact

- Problem 1 (quantity): QC picks "Sesuai" or "Ada Selisih" and types Kurang or Lebih. The count
  does not say how many boxes were present or opened, or which box was short.
- Problem 2 (surplus): the API refuses a count surplus above 10% or on a PO item without a
  remainder. The goods are in the warehouse, but ERP cannot record them.
- Problem 3 (split shipment): one PO often ships by sea and by air. A surplus of one shipment
  takes the remainder of the other one, so ERP can refuse goods that match their SJ.
- Problem 4 (Purchasing): no screen shows a shortage or a surplus. The API computes the flag
  `EXCESS_SHIPPED` from the shipped quantity, not from the count, and only for an active PO.
- Problem 5 (quality): Ac and Re are shown, but QC compares the defects by hand. The defect count
  is not stored. A lot has one reject reason and no photo, so nobody sees which defect was found.
- Who has it: QC staff, RM warehouse staff, Purchasing staff.
- Outcome: each count shows its boxes and findings; the stock equals the counted goods;
  Purchasing sees the actual condition; each decision keeps its defects with a reason and a photo.
- Success signal: AC1–AC67 pass.
- Non-goals: defect classes and special-level tests (phase 2, DEC10); a list of defect types and a
  report per type (DEC18); a unit conversion from roll to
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
| Baris cacat | One defect reason with its number of defective units and its photos |
| Cacat sampel | Baris cacat found in the quality sample of n unit |
| Cacat sortir | Baris cacat found outside the sample, when QC sorts the lot |
| Jumlah cacat | Number of defective units in the quality sample: the sum of the cacat sampel |
| Lot | One item of one shipment. With two or more supplier batches, each batch is its own lot (`incoming.service.ts:1115-1127`) |
| Rekomendasi | "Terima" or "HOLD", computed from Jumlah cacat and Ac / Re |
| HOLD | A saved quality result: the lot is held until its signed BA is uploaded. Not the same as "Belum diputuskan" (BR50) |
| BA HOLD | The Berita Acara of one HOLD. It is not the BA for a QC mistake (own PRD row) |
| Permintaan Sampel | Units that QC or Prodev takes out of a lot at the decision |

## Codebase findings

Base branch (user 2026-12-16: `main`, DEC19):
- The findings below come from `main` at `0fc278f2e`.
- `origin/staging` (`34b9e3894`) is 2.701 commits ahead of `main`. It has PO and QC on items (PR #951). Its rules
  are in `docs/modules/purchase/po-qc-items/README.md` there (PQ = its BR numbers).
- The flow text on `staging` (§2.0.1) lets only the `staging` release and `hotfix/*` target `main`, with a
  back-merge into `staging`. The text on `main` has no such rule, and feature PRs went into `main` until
  2026-12-14 (PR #927).
- Both versions change the same files. `incoming.service.ts` alone differs in 773 lines. After
  the merge into `main`, the team back-merges `main` into `staging` (user 2026-12-16). The back-merge needs a
  port to the item version. The table lists what the port must handle.

| PQ rule on `staging` | Effect at the port |
|---|---|
| The three 10% guards are unchanged (`incoming.service.ts:860-862`, `:1164-1165`, `:1389-1390` there) | BR22–BR27 stay needed |
| PQ BR14, BR38, BR40: `Terima Fisik` posts GOOD at the QC Warehouse; `Penyerahan` moves it to the main Warehouse | The stock of AC23 and AB8 is at the QC Warehouse, not at the destination |
| PQ BR45: a count correction is refused while the lot has a `Penyerahan` | A new limit of BR14 |
| PQ BR6–BR9: a PO line has its own unit, the item unit or a unit of its conversion; QC counts in the line unit | DEC7: a unit conversion exists there. BR16 reads the line unit |
| PQ BR15: an FG item is whole, and an RM item has at most 2 decimals, in the item unit | A measured weight must pass this check (BR19) |
| PQ BR16: the AQL lot quantity is in `PCS`, also when the line unit is not `PCS` | Jumlah cacat is in `PCS`, REJECT in the line unit (BR38): needs a user decision. On `main` a lot has one unit, so the case does not exist |
| PQ BR3: old rows are hidden | A6 and BR43 cover item lots only |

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
- Gap: no web component uses `trackingFollowUpLabel` (`tracking.labels.ts:39`), so the label
  "Pengiriman melebihi pesanan" is not visible.
- Exists: since 2026-12-13 the shipments are on `/purchase/delivery/$poSlug` (PO Delivery,
  `apps/web/src/app/(application)/purchase/delivery/$poSlug/index.tsx:1`).
  `/purchase/tracking/$poSlug` has no shipment list. The bell opens the second page
  (`apps/web/src/features/me/notification/components/notification-bell.tsx:34-38`).
- Exists: the bell serves one event. Its row requires a payment (`schema.prisma:4090`, `:4097`).
- Reuse: `notifyAccounts` (`apps/api/src/lib/notification.ts:25`) and the recipient rule of
  termin-tracking BR31 (`apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts:174-178`).

Quality:
- Exists: one plan per `PCS` lot with n unit, Ac, and Re, stored with the decision
  (sampling-standard-simplify BR11–BR14). Another unit has no plan (sampling-standard BR7, BR13).
- Exists: a decision with REJECT above 0 needs a reason
  (`packages/shared/src/qc/incoming/incoming.schema.ts:314-315`).
- Not found: a defect count or a recommendation.
- Exists: one typed "Alasan reject" per lot, at most 500 characters
  (`apps/web/src/features/qc/incoming/components/incoming-decision-lot.tsx:73`).
- Exists: QC attachments belong to a whole Incoming or issue, not to a lot or a decision
  (`schema.prisma:3799`). They take PDF, JPEG, PNG, and WebP, at most 50 MiB per file and 30 active files per
  document (`packages/shared/src/purchase/po/term-document/term-document.schema.ts:6-8`).
- Exists: "Tindak Lanjut REJECT" on the PO detail shows one text, "Catatan QC"
  (`po-reject-followups.tsx:38`; catatan-term BR6). Gap: it shows no photo.
- Exists: the Incoming list has a status filter (`apps/web/src/features/qc/incoming/components/index.tsx:16-41`).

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
- SAP records the number of defects per defect code
  ([SAP, Defects Recording](https://help.sap.com/saphelp_globext607_10/helpdata/en/2d/351881448c11d189420000e829fbbd/content.htm)).
  A defect record can hold a free text, a quantity, and attachments
  ([SAP Learning, Recording Defects](https://learning.sap.com/courses/applying-sap-s-4hana-quality-management/recording-defects_f68b9b63-1478-4e2f-8e67-1e713eb0217b)).
  No source was found that makes a photo required.
- Percent nonconforming counts an item with several defects once; nonconformities per 100 items counts each defect
  ([Wikipedia](https://www.wikipedia.org/wiki/Nonconformity_(quality))) `[Likely]`. The ISO text was not read.
- ISO 2859-1 has clauses for non-acceptable lots and nonconforming items. Their text was not read;
  the public preview shows only the contents page.

Weak points (told to the user):
- W1: unopened boxes count as normal, so a shortage can be recorded too low. User kept it (DEC3).
- W2: a surplus above 10% becomes stock before Purchasing sees it. User kept it (DEC11). Guards:
  BR24, BR25, BR29, BR34.
- W3: a typing error in the number of boxes can multiply the stock. Guard: BR25.
- W4: without a camera at the QC desk, QC cannot save a decision with a defect. User accepted it (DEC16).
- W5: the system cannot detect a unit that is in two lines. Only the form text tells QC (BR46).
- W6: a build on the old QC of `main` is done a second time for the item version. User kept `main` (DEC19), also after
  the request for Gudang QC and `Penyerahan`, which `staging` already has (DEC27).

Recommendation: two slices. Slice 1 = quantity, surplus, and Purchasing (BR1–BR35, BR43), because
the Purchasing flags replace the removed refusal. BR35 changes the count dialog, so it goes with slice 1.
Slice 2 = quality, HOLD, and samples (BR36–BR42, BR44–BR57). [lot-release](../lot-release/README.md) follows as slice 3.

## Actors and permissions

No new permission key. The PO category keys are checked in the service (`qc.shared.ts:71-76`): `receive` always needs `read` too.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| RM warehouse staff | Receive a shipment (`Terima Fisik`) | `qc:incoming:receive` and the PO category `read` and `receive` keys | PO categories of the role | implemented |
| QC staff | Count a lot; Koreksi Hitung | `qc:incoming:count` and the PO category `read` and `receive` keys | PO categories of the role | implemented |
| QC staff | Enter the baris cacat with photos and decide a lot | `qc:incoming:decide` and the PO category `read` key | PO categories of the role | implemented |
| QC reader | See the count lines, the baris cacat with photos, the recommendation, the BA HOLD, and "Riwayat" | `qc:incoming:read` and the PO category `read` key | PO categories of the role | implemented |
| QC staff | Upload the signed BA | `qc:incoming:decide` and the PO category `read` key | PO categories of the role | implemented |
| QC staff | Enter a Permintaan Sampel in the decision | as the decision, and `qc:issue:write` | PO categories of the role | implemented |
| Purchasing | See the flags and the detail per shipment | `purchase:tracking:read` and the PO category `read` key | PO categories of the role | implemented |
| Purchasing | See the baris cacat and open the photos in "Tindak Lanjut REJECT" | the read access of the PO detail, with the PO category `read` key | PO categories of the role | implemented |
| Purchasing (recipient) | Receive the bell | `purchase:tracking:read` and the PO category `read` key ([receive-quantity-difference](../receive-quantity-difference/README.md) BR5; was: also `purchase:tracking:write`) | PO category of the count | implemented |

## Scope

In scope: the items of `Business rules`.
Out of scope: `Problem and impact` → Non-goals.

## Business rules

N = all physical boxes of the lot. T = tolerable deficiency.

### Quantity from the boxes

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A count has one or more baris isi per lot. Each one needs "Isi per box" and "Jumlah box fisik" | user 2026-12-15 (form), 2026-12-16 (two contents in one packing list) | service, form | implemented |
| BR2 | "Jumlah box dibuka" is required per lot | user 2026-12-16 | service, form | implemented; replaced by final-decision BR1 |
| BR3 | A baris temuan belongs to one baris isi and holds a number of opened boxes (1 or more) and their contents (0 or more). The contents differ from "Isi per box" | user 2026-12-15 | service, form | implemented |
| BR4 | The normal boxes of a baris isi are its physical boxes minus its finding boxes minus its box sisa. The system computes them; QC cannot edit them | user 2026-12-16 ("diisi otomatis") | service, form | implemented |
| BR5 | With one baris isi, a Jumlah diterima that is not a multiple of "Isi per box" adds one box sisa with the remainder. QC can remove it when no such box exists. With two or more baris isi the system adds none; QC enters the partial box as its own baris isi | user 2026-12-16 (DEC8); user 2026-12-16 (A1: removal, two or more lines) | service, form | implemented |
| BR6 | The counted quantity is the sum of boxes × contents over all normal, finding, and sisa boxes. Selisih = counted quantity − Jumlah diterima, also for an item with one lot | user 2026-12-15 (DEC2) | service | implemented |
| BR7 | A finding changes only the boxes that it names. An unopened box counts as normal | user 2026-12-15 (DEC3) | service | implemented |
| BR8 | The finding boxes of a baris isi are at most its physical boxes. All finding boxes are at most "Jumlah box dibuka", and the opened boxes are at most N | user 2026-12-16 (DEC2) | service, form | implemented |
| BR9 | The minimum number of opened boxes is ⌈√N⌉ + 1, and never more than N | IK.QC.01.01; user 2026-12-16 (DEC2) | pure calculation, form | implemented |
| BR10 | Fewer opened boxes than the minimum need a typed reason. "Riwayat" shows the numbers and the reason | user 2026-12-16 | service, form | implemented; replaced by final-decision BR1 |
| BR11 | A difference comes only from the box numbers and the baris temuan. The form has no SJ quantity and no field for a typed difference; the API refuses a typed counted quantity | user 2026-12-15, 2026-12-16 ("ditulis per box nya") | service, form | implemented |
| BR12 | The system writes the note of a difference from its causes: missing or extra boxes, and each finding. The difference itself needs no typed reason (BR24 can need one) | user 2026-12-15 (DEC5), 2026-12-16 (DEC11) | service | implemented |
| BR13 | A saved count keeps its lines unchanged. "Riwayat" shows them | user 2026-12-15 ("nanti akan dicatat"); S13 | service | implemented |
| BR14 | Koreksi Hitung uses the same entry (BR1–BR12) and keeps its one required "Alasan koreksi" | count-decision-ux BR12, BR13 | service, form | implemented |
| BR15 | Each lot is counted on its own, from boxes that hold only its item | user 2026-12-15 (DEC4) | form | implemented |

### Weight (unit `KG`)

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR16 | For a lot with unit `KG`, QC enters the net weight of every opened box; the system makes the baris temuan. A lot with another unit uses typed findings without a tolerance | user 2026-12-15 (DEC7), 2026-12-16 (existing units only); user 2026-12-16 (A5) | service, form | implemented |
| BR17 | T comes from OIML R 87:2016 Table 1 for "Isi per box" (table below) | user 2026-12-16 ("ikuti saran gaya r 87") | pure calculation | implemented |
| BR18 | A weight that differs from "Isi per box" by at most T counts as "Isi per box" | user 2026-12-16 (DEC9) | service | implemented |
| BR19 | A weight that differs by more than T counts as the measured weight, so the whole difference counts | user 2026-12-16 (DEC9) | service | implemented |
| BR20 | A shortage above 2 × T also shows a strong warning | user 2026-12-16 (DEC9) | form, "Riwayat" | implemented |
| BR21 | When the average weight of the opened boxes of a baris isi is below "Isi per box", a warning shows. Stock does not change | user 2026-12-16 (DEC9) | form, "Riwayat" | implemented |

T per box: up to 50 g 9%; up to 100 g 4,5 g; up to 200 g 4,5%; up to 300 g 9 g; up to 500 g 3%;
up to 1 kg 15 g; up to 10 kg 1,5%; up to 15 kg 150 g; above 15 kg 1%. Round T up to the next
0,1 g up to 1 kg, and to the next gram above 1 kg.

### Surplus and split shipments

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR22 | A count or a Koreksi Hitung always adds its surplus to the PO item of the lot. A missing PO remainder or the 10% tolerance no longer refuses it | user 2026-12-16 (DEC11) | service | implemented |
| BR23 | A surplus within the PO remainder needs only the automatic note (BR12) | user 2026-12-16 (DEC11) | service, form | implemented |
| BR24 | A surplus above the PO remainder needs a typed reason | user 2026-12-16 ("alasan wajib diketik") | service, form | implemented |
| BR25 | A counted quantity above 110% of Jumlah diterima needs a confirmation that shows the quantity before and after. The typed reason of BR24 stays | user 2026-12-16 (confirmation); user 2026-12-16 (A2: basis per lot) | service, form | implemented |
| BR26 | `Terima Fisik` compares each item with the quantity of its own shipment. At or below it: no reason. Above it: a typed reason. Above 110% of it: refused. The PO remainder no longer refuses a receive | user 2026-12-16 (DEC12) | service, form | implemented; clause "Above 110% of it: refused" replaced by [receive-quantity-difference](../receive-quantity-difference/README.md) BR1, BR3 |
| BR27 | While a PO item still has an Open quantity, a count surplus does not lower its shippable quantity | user 2026-12-16 ("Boleh 7.200"); user 2026-12-16 (A4: Open 0) | service | implemented |

### Information for Purchasing

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR28 | Purchasing sees "Ada kelebihan" when the received quantity of a PO item is above its net ordered quantity | user 2026-12-16 (DEC13) | service, page | implemented |
| BR29 | Above 110% of the net ordered quantity the flag reads "Kelebihan lebih dari 10%" instead | user 2026-12-16 (DEC11, DEC13) | service, page | implemented |
| BR30 | Purchasing sees "Ada kekurangan" for a PO item when all of these hold: a counted shipment is short, the item has no surplus in total, and the item still has a shippable quantity | user 2026-12-16 (total per item; cleared by a follow-up shipment or a closed remainder) | service, page | implemented |
| BR31 | The flags show on the item cards of PO Tracking and PO Delivery, in the PO Delivery list, and in the tab `Riwayat` of PO Tracking. They show on active and completed POs, and not on a cancelled PO | user 2026-12-16 (DEC13); tracking BR17 | service, page | implemented |
| BR32 | The PO Delivery detail shows per item and shipment: Dikirim, Diterima, Hasil hitung, Selisih (Hasil hitung − Dikirim), and the note and reason | user 2026-12-16 (DEC13) | service, page | implemented |
| BR33 | A shipment that QC did not count shows "Belum dihitung" and no Selisih, and it never counts as short | user 2026-12-16 (DEC13) | service, page | implemented |
| BR34 | A saved count with a Selisih creates one unread bell notification per recipient. It names the PO, the transport, and each item with its difference. A click opens the PO Delivery detail | user 2026-12-16 ("Ya, keduanya"); recipients: termin-tracking BR31, user 2026-12-16 (A3) | service, page | implemented; recipients replaced by [receive-quantity-difference](../receive-quantity-difference/README.md) BR5 |

### Quality

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR35 | After a saved count, an actor who may decide continues to "Keputusan Kualitas" of the counted lots. The count and the decision stay two separate saves | user 2026-12-15 ("setelah hitung kuantiti hitung kualitas") | page | implemented |
| BR36 | A decision on a lot with a sampling plan needs one or more cacat sampel, or the tick "Tidak ada cacat", never both. The system adds the lines up to Jumlah cacat, at most n unit; QC does not type it. The quality sample is n unit, not the number of opened boxes | user 2026-12-15 (DEC6, DEC10); user 2026-12-16 (DEC14) | service, form | implemented |
| BR37 | Jumlah cacat at or below Ac recommends "Terima". At or above Re it recommends "HOLD" in red, with the text "Tahan lot. Setelah BA diunggah, sortir atau tolak seluruh lot" | user 2026-12-16; user 2026-12-16 (DEC28, replaces "Tolak seluruh lot"); `docs/product-context.md` → Ac / Re | pure calculation, page | implemented |
| BR38 | "Terima" fills REJECT with the sum of the baris cacat and GOOD with the rest of the undecided quantity. QC can change both. The reject reason is the list of baris cacat; QC types no second one | user 2026-12-16; user 2026-12-16 (DEC14, replaces A7) | service, form | implemented |
| BR39 | Replaced 2026-12-17 by final-decision BR12. At or above Re, the first save can only be a HOLD. It stores the cacat sampel and changes no quantity and no stock. The HOLD holds the whole undecided quantity of the lot | user 2026-12-16 (DEC28) | service, form | implemented |
| BR40 | A decision against the recommendation needs a typed reason. Against "Terima": the total GOOD of the lot is above the lot quantity minus all baris cacat, or the whole lot is rejected. Against "HOLD": the total GOOD of the lot is above 0, also after sorting | user 2026-12-16 | service, form | implemented |
| BR41 | The decision stores the baris cacat, their photos, Jumlah cacat, the recommendation, and the typed reason with its sampling plan. They are never changed or deleted; a decision correction keeps them. "Riwayat" shows them | user 2026-12-16; sampling-standard BR12; S13 | service | implemented |
| BR42 | A lot without a sampling plan uses the same baris cacat and the same tick, with quantities in the unit of the lot. It has no n unit and no recommendation | sampling-standard BR13; user 2026-12-16 (DEC17) | service, form | implemented |
| BR44 | The first decision of a lot carries the cacat sampel. A later decision on the undecided rest shows them and does not ask for them again, unless the first decision was corrected. It can add cacat sortir | user 2026-12-16 (A8, DEC17) | service, form | implemented |
| BR45 | The photo is optional since 2026-12-17 (final-decision BR10). A baris cacat has a number of defective units above 0, a typed reason of at most 500 characters, and at least one photo (JPEG, PNG, or WebP). The number is whole for a lot with a sampling plan | user 2026-12-16 ("setiap cacat … alasan masing-masing"; DEC14, DEC16) | service, form | implemented |
| BR46 | A defective unit is in one baris cacat only, also with two defects. The reason then names both defects. The form tells QC this | user 2026-12-16 (DEC15) | form text | implemented |
| BR47 | Defects found while sorting are cacat sortir, with the fields of BR45. They add to REJECT, not to Jumlah cacat or the recommendation. The total REJECT of a lot is at most the sum of its baris cacat, except when the whole lot is rejected: then the cacat sampel are enough | user 2026-12-16 (DEC17) | service, form | implemented |
| BR48 | "Tindak Lanjut REJECT" on the PO detail shows the baris cacat of the decision with their reasons and photos | user 2026-12-16 (DEC14); catatan-term BR6 | service, page | implemented; changed by: [special-test](../special-test/README.md) BR13 |

### HOLD and Berita Acara

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR49 | QC can also put a lot on HOLD without the recommendation, with a typed reason. This covers a lot without a sampling plan | user 2026-12-16 (A12) | service, form | implemented |
| BR50 | The screens call an undecided quantity "Belum diputuskan". "HOLD" names only a lot with an open HOLD | user 2026-12-16 (HOLD and RELEASE as results); user 2026-12-16 (A12) | page | implemented |
| BR51 | A HOLD creates one BA HOLD with its own number. QC can download it at once and later. It shows the number, date, PO, supplier, SJ number, item, lot, supplier batch, quantity, n unit, Ac / Re, Jumlah cacat, the baris cacat, and the signature boxes | user 2026-12-16 ("langsung keluar BA karena hold"); signatures: user 2026-12-16 (A14) | service, print | implemented |
| BR52 | QC uploads the signed BA to its HOLD: 1–5 files, each a PDF, JPEG, PNG, or WebP of at most 10 MiB | user 2026-12-16 ("kalo hold ada upload berita acara") | service, form | implemented |
| BR53 | Replaced 2026-12-17 by final-decision BR13 and BR34: the BA file is optional. A HOLD ends only after one or more BA files are uploaded. QC then sorts the lot, or rejects the whole lot (BR40, BR47). After that, no BA file can be deleted | user 2026-12-16 (DEC29) | service, form | implemented |
| BR57 | QC can correct a HOLD with a reason while no later decision of the lot is active. The lot is undecided again. The BA keeps its number and shows "Dibatalkan" | S13, as the decision correction today; user 2026-12-16 (A12) | service, form | implemented |

### Permintaan Sampel

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR54 | Replaced 2026-12-17 by final-decision BR16. "Keputusan Kualitas" has an optional section "Permintaan Sampel". Each line has the peminta (QC or Prodev), the penerima, a number above 0, and the keperluan | user 2026-12-16 (DEC30) | service, form | implemented |
| BR55 | Moved 2026-12-17 to the final decision (final-decision BR16, BR18). The samples of a save are at most its GOOD. The decision and the samples are saved together or not at all. Each line becomes one Goods Issue that does not come back, so it lowers the quantity that QC can hand over | user 2026-12-16 ("hasil total yang sudah dikurangi"); no return: user 2026-12-16 (A13) | service | implemented; changed by: [special-test](../special-test/README.md) BR19 |
| BR56 | The Goods Issue screen gets the purpose "Prodev". A later request, or a sample that comes back (loan), uses that screen | user 2026-12-16 (DEC30); enum today `SAMPLING`, `CUSTOMS`, `OTHER` | service, page | implemented |

### Release

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR43 | Every lot that is not counted at the release uses the new count. A count from before the release shows without lines | user 2026-12-16 (A6) | service, page | implemented |

### Rules of other modules that this change replaces

| Rule | Change |
|---|---|
| count-decision-ux BR2, BR3, BR4, BR5 | "Sesuai" and "Ada Selisih" become the box entry (BR1–BR12); the reference is Jumlah diterima |
| count-decision-ux BR9 | The GOOD default waits for the baris cacat or the tick (BR36, BR38, BR39, BR42) |
| receipt-flow "Tindak Lanjut REJECT" (`qc_reason`) | "Catatan QC" shows the baris cacat and photos (BR48). A decision from before the release keeps its text |
| count-decision-ux BR14, BR16 | The over-receipt reason stays; the 10% refusal ends (BR22–BR25) |
| arrival-document BR17 | "A surplus follows the over-receipt guard" becomes BR22–BR25 |
| sampling-standard-simplify BR12, BR13 (one choice for the dialog) | The choice belongs to the shown lot, and the next lot starts with it (`ui.md` D6) |
| sampling-standard-simplify BR12 (version choice at each decision) | A later decision of a lot keeps the plan of its first decision (BR44) |
| tracking BR17, BR31 | The excess flag reads the received quantity (BR28–BR31); a surplus does not lower the shippable quantity (BR27) |
| `Terima Fisik` needs an active PO | An existing Incoming can also be received on a completed PO (BR26, AC55) |
| notification README, Purpose | The bell serves a second event (BR34) |

The stock target of the count and the decision stays the destination warehouse until lot-release BR1–BR4 change it.

arrival-document BR19 stays: a count decrease that needs more GOOD stock than the destination holds
is refused with the stock opname message.

## Acceptance criteria

Setup P: a PO for KARTU GARANSI, unit `PCS`, net ordered 9.000, with the shipments "Udara" 1.800
and "Laut" 7.200. The tables name a screen as `/qc/incoming/$slug` (Incoming) or
`/purchase/tracking` (Tracking). Delivery is `/purchase/delivery/$poSlug`.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR6 | Given a lot received 9.000, when QC enters 300 box @ 30, opens 19, and has no finding, then the counted quantity is 9.000 and the Selisih is 0 | Incoming | API test + FE UI test |
| AC2 | BR1 | Given a lot received 4.000, when QC enters 100 box @ 30 and 20 box @ 50, and 1 box of the second line @ 48, then the counted quantity is 3.998 and the Selisih is −2 | Incoming | API test |
| AC3 | BR2 | Given the lot of AC1 and an empty "Jumlah box dibuka", when QC saves, then the field shows an error and nothing is saved | Incoming | shared schema test + FE UI test; replaced by final-decision BR1 |
| AC4 | BR3, BR4, BR6 | Given the lot of AC1, when QC adds 1 box @ 28 and 1 box @ 31, then the normal boxes show 298, the counted quantity is 8.999, and the Selisih is −1 | Incoming | API test + FE UI test |
| AC5 | BR3 | Given "Isi per box" 30, when QC adds a baris temuan of 1 box @ 30, then the line shows an error and nothing is saved | Incoming | shared schema test |
| AC6 | BR5 | Given a lot received 1.000, when QC enters 34 box @ 30, then the form adds 1 box sisa @ 10, the normal boxes show 33, and the Selisih is 0 | Incoming | API test + FE UI test |
| AC7 | BR5 | Given the lot of AC6, when QC enters 33 box @ 30 and removes the box sisa, then the counted quantity is 990 and the Selisih is −10. With the box sisa it is 970 and −30 | Incoming | calculation test |
| AC8 | BR7 | Given the lot of AC4, when the count is saved, then no unopened box changes: 281 unopened boxes count as 30 each | Incoming | calculation test |
| AC9 | BR8 | Given 2 opened boxes, when a client sends findings for 3 boxes, then the API refuses the count and nothing changes | - | API test |
| AC10 | BR9 | Given N = 1, 2, 20, 60, 240, and 300, then the minimum is 1, 2, 6, 9, 17, and 19 | Incoming | calculation test |
| AC11 | BR10 | Given N = 240, when QC opens 16 boxes without a reason, then the reason field shows an error. With the reason "Forklift rusak" the count is saved and "Riwayat" shows 16 of 17 and the reason | Incoming | API test + FE UI test; replaced by final-decision BR1 |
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
| AC29 | BR26 | Given Laut 7.200, when the warehouse receives 7.300 without a reason, then the reason field shows an error; with a reason it is saved. 7.920 with a reason is saved. 7.921 with a reason answers 422 `QC_RECEIVE_CONFIRMATION_REQUIRED`, and with the confirmation it is saved ([receive-quantity-difference](../receive-quantity-difference/README.md) BR3; was: refused) | Incoming | API test |
| AC30 | BR27 | Given setup P without Laut and Udara counted as 1.860, when Purchasing records Laut 7.200, then it is saved. 7.201 is refused with "Kuantitas melebihi sisa yang dapat dikirim (7200)" | Delivery | API test |
| AC31 | BR28, BR31 | Given Udara counted as 1.860 and Laut as 7.200, when the PO is completed, then the list shows "Ada kelebihan" | Tracking | API test + FE UI test |
| AC32 | BR29 | Given received 9.900, then the flag is "Ada kelebihan". Given received 9.930 (Udara 2.730, Laut 7.200), then it is "Kelebihan lebih dari 10%" | Tracking | API test |
| AC33 | BR30 | Given Udara counted as 1.760 and Laut 7.200 on the way, then the item shows "Ada kekurangan". After a follow-up shipment of 40, the flag is gone | Tracking, Delivery | API test |
| AC34 | BR30 | Given the shortage of 40 of AC33 and no follow-up, when Purchasing closes the remainder, then the flag is gone and the detail still shows −40 | Tracking, Delivery | API test |
| AC35 | BR28, BR30 | Given Udara counted +60 and Laut −30, then the list shows only "Ada kelebihan", and the detail shows +60 and −30 | Tracking, Delivery | API test + FE UI test |
| AC36 | BR31 | Given setup P is cancelled before any receive, then no flag shows | Tracking | API test |
| AC37 | BR32 | Given AC23 is saved, when Purchasing opens the detail, then Udara shows Dikirim 1.800, Diterima 1.800, Hasil hitung 1.860, Selisih +60, and the typed reason | Delivery | API test + FE UI test |
| AC38 | BR33 | Given Udara counted as 1.800 and Laut on the way, then Laut shows "Belum dihitung" and no "Ada kekurangan" shows | Delivery | API test |
| AC39 | BR34 | Given AC23 is saved, then each recipient has one unread notification with the PO number, "Udara", and KARTU GARANSI +60. A repeat of the same request adds none | topbar bell | API test + FE UI test |
| AC40 | BR34 | Given a count with Selisih 0, or an account without the PO category read key, then no notification is created for it | - | API test |
| AC41 | BR35 | Given a user with the count and decide keys, when the count is saved, then "Keputusan Kualitas" opens for the counted lots. Without the decide key it does not open. When the decision fails, the count stays saved | Incoming | FE UI test + QA black box |
| AC42 | BR36 | Given a counted lot of 1.000 with 80 unit, Ac 7 / Re 8, when QC adds no baris cacat and leaves "Tidak ada cacat" empty, or adds cacat sampel with a sum of 81, then the form shows an error and nothing is saved | Incoming | API test + FE UI test |
| AC43 | BR37, BR36 | Given the lot of AC42, then cacat sampel of 4 and 3 show 7 of 80 and "Terima". Cacat sampel of 4 and 4 show 8 of 80 and "HOLD" in red | Incoming | calculation test + FE UI test |
| AC44 | BR38 | Given the lot of AC42 with the cacat sampel 2 "Tutup bocor" and 1 "Cetakan miring", each with a photo, then the form shows 3 of 80 and fills REJECT 3 and GOOD 997. The decision is saved without another reason | Incoming | API test + FE UI test |
| AC45 | BR39, BR47, BR53 | Given the lot of AC42 with 9 cacat sampel, when QC saves, then the lot is on HOLD, 1.000 stays undecided, and no stock moves. A save with GOOD or REJECT is refused. After the BA upload, "Tolak Seluruh Lot" fills REJECT 1.000 and is saved without cacat sortir | Incoming | API test + FE UI test |
| AC46 | BR40 | Given the HOLD of AC45 with its BA uploaded, when QC sorts and enters GOOD 991 and REJECT 9 without a typed reason, then the reason field shows an error. Given 3 cacat sampel and GOOD 1.000, then the same error shows | Incoming | API test + FE UI test |
| AC47 | BR41 | Given the decision of AC46 with the reason "Sudah disortir", when a reader opens "Riwayat", then it shows 9 of 80, "HOLD", the BA number, each baris cacat with its photo, and the reason. A later change of the default standard or a decision correction does not change them | Incoming | API test |
| AC48 | BR42, BR43 | Given a `KG` lot of 100 that was received before the release and not counted, then the new count form shows. Its decision shows no n unit and no recommendation. The baris cacat 5 "Basah" with a photo fills REJECT 5 and GOOD 95. A count from before the release shows its quantity and no lines | Incoming | API test + QA black box |
| AC49 | BR44, BR40 | Given the lot of AC42 with 3 cacat sampel, when QC saves GOOD 597 and REJECT 3, then 400 stays undecided. The next decision shows 3 of 80, asks for no cacat sampel, starts with GOOD 400 and REJECT 0, and saves without a typed reason | Incoming | API test + FE UI test |
| AC50 | BR36, BR38 | Given the lot of AC42, when QC ticks "Tidak ada cacat", then the form shows 0 of 80 and "Terima", and fills GOOD 1.000 and REJECT 0. With the tick and a baris cacat together, nothing is saved | Incoming | API test + FE UI test |
| AC51 | BR45 | Given a baris cacat with the number 0, without a reason, or without a photo, when QC saves, then that field shows an error and nothing is saved | Incoming | API test + FE UI test |
| AC52 | BR46, BR37 | Given 7 defective units in the sample of AC42, one of them leaking and crooked, when QC enters 6 "Bocor" and 1 "Bocor dan miring", then the form shows 7 of 80 and "Terima" | Incoming | FE UI test + QA black box |
| AC53 | BR47, BR40 | Given the HOLD of AC45 with its BA uploaded, when QC adds the cacat sortir 51 "Tutup bocor" with a photo and the reason "Sudah disortir", then the recommendation still shows 9 of 80, and REJECT 60 and GOOD 940 are saved. REJECT 60 without the cacat sortir is refused | Incoming | API test + FE UI test |
| AC54 | BR48 | Given the decision of AC44, when Purchasing opens the PO detail, then "Tindak Lanjut REJECT" shows 2 "Tutup bocor" and 1 "Cetakan miring", and each photo opens | PO detail | API test + FE UI test |
| AC55 | BR26, BR28 | Given a PO of 1.900 with Udara 1.800 and Laut 100, and Udara counted as 1.920 with a typed reason, then the PO is complete. When the warehouse receives Laut 100, then it is saved without a reason, and the item shows "Ada kelebihan" | Incoming, Delivery | API test |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

| AC56 | BR47 | Given the HOLD of AC45 with its BA uploaded, when QC saves REJECT 9 and later REJECT 991 for the rest, then both are saved without cacat sortir, because the whole lot is rejected | Incoming | API test |
| AC57 | BR5, BR16, BR18 | Given a `KG` lot of 10 with Isi per box 25 and one box, when QC opens it and enters 9,9 as box sisa, then T is 0,15, the counted quantity is 10, and the Selisih is 0 | Incoming | calculation test + API test |
| AC58 | BR24 | Given a PO item of 1.000 with 800 received and 200 closed as missing in the old flow, when a count has a surplus of 10, then a typed reason is required | Incoming | API test |
| AC59 | BR49 | Given a `KG` lot without a sampling plan, when QC chooses HOLD without a reason, then the reason field shows an error. With a reason the lot is on HOLD | Incoming | API test + FE UI test |
| AC60 | BR50 | Given a counted lot of 1.000 without a decision, then the screens show "Belum diputuskan 1.000" and not "HOLD" | Incoming | FE UI test |
| AC61 | BR51 | Given the HOLD of AC45, when QC downloads the BA, then it shows its number, the item, 1.000, 9 of 80, Ac 7 / Re 8, and each baris cacat | Incoming | API test + QA black box |
| AC62 | BR52, BR53 | Given the HOLD of AC45 without a file, when QC sorts or rejects, then the save is refused. A `.docx` file is refused. After one PDF, the save works. A delete of that PDF is then refused | Incoming | API test + FE UI test |
| AC63 | BR54, BR55 | Given the lot of AC44, when QC adds the samples QC 5 and Prodev 10, then the save makes two Goods Issues, and GOOD is 997 − 15 = 982. Samples of 998 show an error, and nothing is saved | Incoming | API test + FE UI test |
| AC64 | BR56 | Given the Goods Issue screen, when QC chooses the purpose "Prodev" and a loan of 10, then it is saved, and its return works as today | Goods Issue | API test |
| AC65 | BR57 | Given the HOLD of AC45 without a later decision, when QC corrects it with a reason, then 1.000 is undecided, and the BA shows "Dibatalkan" with its old quantity 1.000, also after a new count of 990. After a sort, the correction of the HOLD is refused | Incoming | API test |
| AC66 | BR47, BR49, BR53 | Given a lot of 1.000 with GOOD 600 and no defects, and a HOLD of the rest, then the BA shows 400. After its upload, REJECT 400 without cacat sortir is refused. With cacat sortir of 400 it is saved | Incoming | API test + FE UI test |
| AC67 | BR53, BR57 | Given the HOLD of AC45 with its BA, then REJECT 9, then REJECT 991, when QC corrects REJECT 9, then 9 is undecided, the lot is not on HOLD, and the next decision needs no new BA. When QC also corrects REJECT 991, the lot is on HOLD again | Incoming | API test |

QA scope: report needed: black box AC1–AC67, white box BR1–BR57.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered total | A client sends a counted quantity, a Selisih, or normal boxes next to the lines | 422 `VALIDATION_ERROR`; the server computes them | S10, BR11 | API test | implemented |
| AB2 | Skipped confirmation | A direct request counts above 110% without the confirmation | Refused; no stock posting | BR25 | API test | implemented |
| AB3 | Double submit | The same count is sent twice, or in parallel | One count, one stock posting, one notification per recipient | S11 | API test | implemented |
| AB4 | Parallel counts | Udara and Laut of one PO item are counted at the same time | Both deltas are in the coverage; the reason rule uses the committed remainder | D12–D14 | API test | implemented |
| AB5 | Tampered recommendation | A client sends n unit, Ac, Re, Jumlah cacat, or the recommendation | 422 `VALIDATION_ERROR`; the server computes it | S10, BR36, BR37 | API test | implemented |
| AB6 | Hidden shortage | QC saves fewer opened boxes without telling anyone | Refused (final-decision AB10) | BR10 | API test | implemented |
| AB7 | Cross-scope read | An account without the PO category read key opens the detail, the flags, or the bell row | Refused or not listed, as today | S05, S09 | API test | implemented |
| AB8 | Negative stock | A correction lowers a count after the goods left the destination | Refused with the stock opname message; stock stays at 0 or above | arrival-document BR19 | API test | implemented |
| AB9 | Partial save | The storage fails for one photo of a decision | No decision, no baris cacat, and no stock posting; the form keeps the entries | S19, BR41 | API test + FE UI test | implemented |
| AB10 | Wrong file | A PDF, or another file with a photo extension, is sent as a photo | 400; the server checks the file content | S19, BR45 | API test | implemented |
| AB11 | Foreign photo | A request links a photo of another lot or Incoming | Refused; nothing is saved | S05, BR45 | API test | implemented |
| AB12 | Photo read | An account without the PO category read key asks for a photo link | Refused; a link is short-lived | S05, S19, BR48 | API test | implemented |
| AB13 | Skipped BA; no abuse since 2026-12-17 (final-decision BR13) | A direct request sorts or rejects a HOLD lot without a BA file | Refused; no stock posting | BR53, D12 | API test | implemented |
| AB14 | Foreign BA | A BA file is uploaded to, or read from, a HOLD of another Incoming or a PO category without its key | 404 or 403; nothing is saved | S05, S09 | API test | implemented |
| AB15 | Skipped HOLD | A direct request saves GOOD or REJECT at 9 of 80 without a HOLD | Refused; the server computes the recommendation | S10, BR39 | API test | implemented |
| AB16 | Sample above GOOD | A decision with samples and a Goods Issue of the same lot run at the same time | Their sum never goes above GOOD; one is refused | D12–D14, BR55 | API test | implemented |
| AB17 | BA deleted after the end | A request deletes the BA after the sort | Refused | BR53, S13 | API test | implemented |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## SOP decisions

ARC decided these rows from the rules, the code, and the rule catalog. All are implemented.

| Topic | Decision | Rule |
|---|---|---|
| Delete strategy | Count lines, baris cacat, and photos are never changed or deleted; a trigger refuses it | D11, S13 |
| Lots per request | One lot per count and per decision. It matches DEC22, and one save gives one notification | S11, BR34 |
| Server values | The server computes every quantity, the minimum, T, Jumlah cacat, and the recommendation. The strict body refuses them | S10 |
| One calculation | Form, API, and reads call one set of pure functions in `@erp/shared` | S10, BR6 |
| Photo storage | Own rows below the baris cacat, not `QCAttachment`. Those can be deleted, belong to a whole Incoming, and stop at 30 files | S13, S19 |
| Photo upload | In the same multipart request as the decision, as `Terima Fisik`. A separate upload leaves photos without a decision | S19, AB9 |
| Photo limits | 1–5 per baris cacat, 30 per decision with the reused ones, 10 MiB each. The browser sends a copy of at most 2.000 px | S22 |
| Photos after a decision correction | The form starts with the lines and photos of the corrected decision. QC keeps, changes, or removes them | BR41, AB11, as DEC23 |
| Plan of a later decision | It keeps the plan of the decision with the cacat sampel. Jumlah cacat fits only that sample size | BR44 |
| Scope | A missing PO category key answers 403, as the same screens do today. A photo of another document answers 404 | S05 |
| Locks | The PO lock makes two counts of one PO item wait for each other. New: the number locks of the BA HOLD and of the Goods Issues of samples, always before the first stock posting ([flow.md](flow.md#locks-and-replays)) | D12–D14 |
| Shippable quantity | The count surplus is added before the limit of the finished batches, so the batch limit needs no own rule | BR27 |
| Remainder cancel | It keeps its limit (Open). After AC30 it is 7.140, while 7.200 can be shipped. The shipment sheet explains the difference | BR27 |
| Receive on a completed PO | `Terima Fisik` of an existing Incoming accepts the status `RECEIVED` | BR26, AC55 |
| Breaking contract | Count, decision, and notification change together with the web app. An open old tab must reload; it saves nothing wrong | H06 |
| Background job | None: all writes are short | J02 |
| HOLD storage | A HOLD is a decision with the result HOLD and no quantity. It reuses the sampling plan, the baris cacat, the photos, and the correction. An own table would copy all four | BR39, BR41 |
| BA files | The QC attachments with a new owner. Upload, download, delete with a reason, and replay exist there. The version of the lot protects them, because a decision has no version | BR52, S19, D14 |
| Samples | Goods Issues made in the decision transaction, with one shared writer in `qc/internal` | BR55, A02 |
| Lot status | Stored on the lot, because the `Penyerahan` list filters and pages by it. A CHECK ties it to the quantities | D12, lot-release BR6, BR13 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-15, 2026-12-16 |
| C2 | Actors, permissions, scope | Clear | existing keys; A3 for the bell |
| C3 | Scope and non-goals | Clear | A9 (two slices), A10 (worklist), DEC18 (defect types) |
| C4 | Rules and examples | Clear | BR1–BR57, AC1–AC67. A11 is an assumption; A12–A15 are confirmed |
| C5 | Data, lifecycle, delete strategy | Clear | posted counts and decisions never change (BR13, BR41, S13) |
| C6 | States and transitions | Clear | HOLD starts and ends by BR39, BR49, BR53, BR57; A4 (Open quantity 0 through a surplus), A8 (second decision); the plan of a lot stays bound to what QC saw (simplify BR14) |
| C7 | UX flow and list mode | Clear | user 2026-12-15 (form); no new list screen, the existing lists keep their mode |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB17 |
| C9 | Integrations and background work | Clear | photos use the existing object storage (`apps/api/src/lib/s3.ts`); no job or sheet changes; the bell row is written in the count transaction |
| C10 | Non-functional, privacy, compliance | Clear | one lot per count and per decision (`api.md`); photos show goods, lose their place data, and open through a short-lived link; no new export; photo limits: `api.md` |
| C11 | Impact on modules and the contract | Clear | Codebase findings; the replaced rules table |
| C12 | Terminology | Clear | Terms |
| C13 | Completion signal | Clear | AC1–AC67 |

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
- Q: The form after a "Tolak" recommendation? → A: red text "Tolak seluruh lot"; the lot stays HOLD until QC chooses (user; replaced by DEC28)
- Q: Laut 7.200 after Udara was counted +60? → A: allowed (user)
- Q: Udara +60 and Laut −30 in the list? → A: only the total per item; the detail shows both (user). This replaces the earlier example with two flags
- Q: The unit of plastic rolls? → A: use the units that ERP supports now; a conversion from roll to PCS comes later (user)
- Q: The form after a "Terima" recommendation with 3 defects? → A: REJECT 3, GOOD the rest (user)
- Q: A decision against the recommendation? → A: allowed, with a required reason (user)
- Q: Two box contents for one item? → A: it can happen (user)
- Q: A guard against a typing error above 10%? → A: a confirmation with the quantity before and after (user)
- Q: The quality check again: each defect needs its own reason, and a place for a photo of the defective goods (user, new request)
- Q: One line per reason with its number, not one line per unit? → A: yes (user; DEC14)
- Q: A unit with two defects counts once? → A: yes (user; DEC15)
- Q: Is a photo required? → A: yes, at least one per line (user; DEC16)
- Q: Defects found while sorting? → A: also per line, without a change of the recommendation; a whole-lot reject needs the sample defects only (user; DEC17)
- Q: Goods without AQL, for example `KG`? → A: the same list, without a recommendation (user; DEC17)
- Q: Move this branch to the base `staging`? → A: no, the focus is `main`; after the merge, `main` goes back into `staging` (user; DEC19)
- Q: Can the quantity part be built on this device and the quality part on another device? → A: yes, after the contract lock (user plan; DEC20)
- Roster: inline; positions SA, ARC, BE, FE, QA = Kujangga; doc and code reviewer `codex:gpt-6.1-sol`, effort high; contract, be, and fe executor = this session (`claude:opus-5-5`); finish = stop before push; GitHub tracking = no (user)

Assumptions A1–A10, explained with examples and confirmed by the user on 2026-12-16 ("Setuju semua"):

- A1: the box sisa can be removed, and it is automatic only with one baris isi → BR5
- A2: the 110% of the confirmation is measured per lot against Jumlah diterima → BR25
- A3: the bell goes to the recipients of the payment bell, one notification per save; a Koreksi Hitung with another result sends one too → BR34
- A4: a PO item without an Open quantity takes no new shipment, as today, also when a surplus or a closed remainder took it to 0 → BR27
- A5: QC enters the net weight with at most 2 decimals, as every quantity today → BR16
- A6: lots that wait for a count at the release use the new form → BR43
- A7: replaced on 2026-12-16 by DEC14. Before: the reject reason was filled with "3 cacat dari 80 unit"
- A8: the defect count belongs to the first decision of a lot. A later decision on the rest of HOLD shows it and does not ask again, unless the first decision was corrected → BR44
- A9: two slices, each with its own plan: quantity with Purchasing, then quality
- A10: the Incoming worklist by stage of the PRD idea stays out; the list has a status filter

### Session 2026-12-16 (design)

- Q: Count and decision in a dialog or on a page? → A: a dialog (user; DEC21)
- Q: Several items in one Incoming? → A: one item per view, save and continue (user; DEC22)
- Q: What does Koreksi Hitung start with? → A: the previous count (user; DEC23)
- Q: Leave with unsaved entries? → A: a warning first (user; DEC24)
- Q: Design source? → A: use the `sap-fiori` skill for the design and the UX (user; DEC25)
- Q: The detail per shipment and the click on the bell: PO Delivery or PO Tracking? → A: PO Delivery (user; DEC26)

ASSUMPTION, not yet confirmed by the user:

- A11: in a `KG` lot with a box sisa or with two or more baris isi, QC picks the kind of box for each weight. The weight of a box
  sisa compares with the contents of the box sisa → BR16, BR18, BR19

Confirmed by the user on 2026-12-16 (proposed as assumptions):

- A12: QC can choose HOLD with a typed reason also without the recommendation, and can correct a HOLD until a later decision → BR49, BR50, BR57
- A13: a sample in the decision form does not come back. A sample that comes back is a loan on the Goods Issue screen → BR55, BR56
- A14: the BA HOLD has the signature boxes QC, Kepala QC, and Purchasing → BR51
- A15: a lot that has a partial decision from before the release computes its sample from the undecided quantity. When n unit is not below that
  quantity, QC checks all of it → BR43, BR44 (design review F6)

### Session 2026-12-16 (additional request)

The request and the check are in the [lot-release README](../lot-release/README.md#original-request).

- Q: Base branch, now that Gudang QC and `Penyerahan` exist only on `staging`? → A: stay on `main` and build them there (user; DEC27)
- Q: Recommendation above the reject limit? → A: HOLD, then sort or reject the whole lot (user; DEC28)
- Q: When can a HOLD lot be sorted or rejected? → A: after the signed BA is uploaded (user; DEC29)
- Q: Samples for QC or Prodev in one form or apart? → A: one form, the decision (user; DEC30)
- Q (user): is a lot one item per batch? → A: one item of one shipment, and one lot per supplier batch (Terms)

### Decision log

`DEC` numbers name the decisions of the sessions above. `D11`–`D14` in `Abuse cases` are backend rule IDs.

| # | Decision | Not chosen, and why |
|---|---|---|
| DEC1 | The sample boxes serve the quantity count | One sample for quantity and quality: the two checks have different sample sizes |
| DEC2 | Base = Jumlah diterima. QC enters Isi per box, Jumlah box fisik, Jumlah box dibuka, and one line per finding. The rest is computed | Filling the number of boxes from the packing list: it hides missing boxes. Replaced on 2026-12-17: the boxes of Terima Fisik show in the count, with a button to correct them (final-decision BR23) |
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
| DEC14 | One baris cacat per reason, with its number. The system adds up Jumlah cacat | One number per lot with a filled reason (A7): nobody sees which defect it was. One line per unit: 8 leaking bottles need 8 equal lines |
| DEC15 | A defective unit counts once, also with two defects | A count per defect: 7 defective units with one double defect give 8, and the lot is wrongly recommended for reject |
| DEC16 | At least one photo per baris cacat | An optional photo: a supplier claim can miss its proof. Cost: no camera, no save (W4) |
| DEC17 | Cacat sortir are lines too, and a lot without AQL uses the same list | One reason for all sorted goods: it hides the defects that the sample did not show |
| DEC18 | The reason is typed | A list of defect types: it allows a report per type, but needs its own master screen. Later |
| DEC19 | The base of this branch is `main` | `staging`: its QC is on items already. After the merge into `main`, a back-merge into `staging` follows. Cost: the port of W6 |
| DEC20 | Slice 1 is built on the first device, slice 2 on a second one, after one shared contract lock. The plans make it two commits, both before the split | Two separate contracts: both slices change `schema.prisma` and `packages/shared/src/qc/` |
| DEC21 | The count, the correction, and the decision stay dialogs | An object page, as Fiori and DS-F04 advise for line items: recommended, not chosen by the user |
| DEC22 | One lot per view in both dialogs. Each save stores one lot, so a count with a Selisih sends one bell per lot | All lots in one long form |
| DEC23 | Koreksi Hitung starts with the lines of the last count | An empty form |
| DEC24 | A dialog with unsaved entries asks before it closes | No question, as DS-O05 says for a dialog |
| DEC25 | SAP Fiori decides the patterns and the UX. The ERP keeps Poppins, its palette, and shadcn/ui (`AGENTS.md`) | SAP colors and controls: they need their own design-system change |
| DEC26 | The detail per shipment and the target of the bell are on PO Delivery | PO Tracking: since 2026-12-13 its page has no shipment list |
| DEC27 | The base stays `main`, and Gudang QC and `Penyerahan` are built again there (slice 3) | `staging`, where both exist: recommended, not chosen by the user. Cost: the back-merge must drop one of the two versions |
| DEC28 | At or above Re the recommendation is HOLD | "Tolak seluruh lot" at once: no chance to sort, and no BA |
| DEC29 | The signed BA is required before a HOLD lot is sorted or rejected | A BA that follows later: it can stay missing |
| DEC30 | One form: the samples are a section of "Keputusan Kualitas", stored as Goods Issues | Only the Goods Issue screen: QC must enter the same lot twice |

### Original request

Stakeholder note of 2026-12-15, about the dialog "Terima Fisik ke Gudang QC" of a lot of 70.000 Pcs
KARTU GARANSI:

> box sampel 1 2 3 di hitung kualitas. kalo sudah sesuai centang, kalo ga sesuai langsung tulis
> actualnya, masio 29 gaapa nanti itung langsung di quantitynya -1. jadi nanti isi formnya jumlah kolom
> berdasarkan matriks yang digunakan. misalnya uji visual butuh berapa box maka yang ditampilkan berapa.
> misal kalo ada ketidaksesuaian nanti akan dicatat. lalu nanti akan dihitung otomatis berdasarkan temuan
> itu. langsung tulis simpan hitung. gaperlu nulis sj dan selisih. setelah hitung kuantiti hitung kualitas

Request of 2026-12-16 about the quality check:

> untuk jumlah cacat ini kan hitung kualitas. setiap cacat yang ditemukan harus ada alasan masing-masing.
> nanti ada kolom untuk upload foto barang cacat gitu? coba kita iterasi ulang

## Ready

Ready: 2026-12-16, Kujangga (SA), with 48 rules, 54 examples, and no open assumption. The design added AC55 (an example of BR26) and the assumption A11.

Reopened: 2026-12-16, for BR37, BR39, BR40, and BR49–BR57 (additional request).
Ready: 2026-12-16, Kujangga (SA), for the reopened rules, with 57 rules, 65 examples, and the assumption A11. The user confirmed A12–A15 one by
one. See [lot-release](../lot-release/README.md#ready).
The design review r2 added AC66 (an example of BR47) and AC67 (an example of BR53).

### Continue in another session

State on 2026-12-16: the discovery is written; A1–A10, the baris cacat (DEC14–DEC18), and the base `main` (DEC19) are confirmed; `ui.md`, `api.md`, `data.md`, and `flow.md` are written; both plans are written; no code exists. The branch is
`feature/qc-lot-inspection`. This README holds every decision; the chat history is not needed.

| Step | Action |
|---|---|
| 1 | `git fetch origin`, then `git switch feature/qc-lot-inspection` |
| 2 | Set `git config user.email` to a registered address (`docs/team.md`), then run `bun run team:whoami` |
| 3 | Start a new agent session in the repo and send the prompt below |
| 4 | Done: the user answered "Ya, Ready" on 2026-12-16 |
| 5 | Done: `ui.md`, `api.md`, `data.md`, and `flow.md` |
| 6 | Done: Codex DESIGN review round 1 (`REVISE`), and its fixes |
| 7 | Done: `Ready` for the reopened rules and for lot-release |
| 8 | Done: their design, and the DESIGN review (`APPROVED` in round 6, 2026-12-16) |
| 9 | The two plans below, their PLAN review, and the start bundle. Then the contract locks and the split over two devices |

Prompt:

```text
Lanjutkan fitur QC lot inspection di branch feature/qc-lot-inspection.
Baca docs/modules/qc/lot-inspection/README.md sampai habis, terutama Business rules, Decision log, dan Continue in another session.
Roster dan mode kerja sudah diputuskan di Clarifications; jangan tanya ulang.
Baca juga docs/modules/qc/lot-release/README.md dan kedua plan di docs/plans/2026-12-16-qc-lot-*.md.
Dasar branch adalah main. Mulai dari step 9.
```

- Only the open questions below are undecided.
- The user approved the push of this draft on 2026-12-16. A later push needs a new approval.
- The commit `c9700f829` and the IQC app repo exist only on the first device. The work does not need them.

### Two devices

The two plans own the split: [quantity](../../../plans/2026-12-16-qc-lot-quantity.md#two-devices), first device, and
[quality with lot-release](../../../plans/2026-12-16-qc-lot-quality-release.md#two-phases), second device. Their `## Ownership` sections name the files per device.

## Open questions

- A11: which contents does the weight of an opened box compare with? The design uses the default of A11 — owner: user, blocks: nothing
- A surplus that the warehouse finds at `Terima Fisik` lowers the shippable quantity. A surplus that QC finds in the count does not
  (BR27). Should both behave the same? Default: no change, as BR27 says — owner: user, blocks: nothing
- The additional request of 2026-12-16 is answered: DEC27–DEC30, and [lot-release](../lot-release/README.md).

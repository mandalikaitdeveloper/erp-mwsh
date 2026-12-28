# QC checks with an outcome, and the final decision (S4)

Status: implemented ([plan](../../../plans/2026-12-17-qc-final-decision.md)); change 2026-12-19 (supplier batch, "Ubah Terima Fisik"): implemented ([plan](../../../plans/2026-12-19-qc-supplier-batch.md)); change 2026-12-19 (BA number and defect photos): implemented ([plan](../../../plans/2026-12-19-qc-ba-number-photos.md)); change 2026-12-21 (batch per box line, goods without a batch): implemented ([plan](../../../plans/2026-12-21-qc-receipt-batch-per-row.md)); change 2026-12-22 (the issues of a "Cek ulang" stay in REJECT; BR32 and AC41 change for Cek Kualitas, see [full-inspection](../full-inspection/README.md) BR19): planned ([plan](../../../plans/2026-12-22-qc-full-inspection-main.md)); change 2026-12-22 (automatic SJ number): implemented ([plan](../../../plans/2026-12-22-qc-auto-sj.md))
Owner modules: backend `apps/api/src/modules/application/qc/incoming/`, contract `packages/shared/src/qc/incoming/`, frontend `apps/web/src/features/qc/incoming/`
Base path: `/api/app/qc`
Plans: [2026-12-17-qc-final-decision](../../../plans/2026-12-17-qc-final-decision.md), [2026-12-19-qc-supplier-batch](../../../plans/2026-12-19-qc-supplier-batch.md), [2026-12-19-qc-ba-number-photos](../../../plans/2026-12-19-qc-ba-number-photos.md), [2026-12-21-qc-receipt-batch-per-row](../../../plans/2026-12-21-qc-receipt-batch-per-row.md), [2026-12-22-qc-auto-sj](../../../plans/2026-12-22-qc-auto-sj.md)

## Purpose

`Terima Fisik` records the boxes of the Packing List. A lot then passes three steps: the quantity check, the quality check, and the
final decision.
Each check ends with an outcome: check again, hold, or release. The final decision shows the result, takes the samples, and
moves the good quantity to the destination warehouse in the same save.

This change builds on [lot-inspection](../lot-inspection/README.md) (S2) and [lot-release](../lot-release/README.md) (S3). Their
rules stay, except the rows of "Rules that this change replaces".

## Problem and impact

- Problem: a shortage in the count has no outcome. QC cannot count again without a correction, and cannot hold the lot with a
  document.
- Problem: one form holds the defects, GOOD, REJECT, and the samples. QC then makes a separate `Penyerahan`.
- Problem: a closed or reloaded form loses its entries.
- Who: QC staff, the warehouse that waits for the goods, and Purchasing, which reads the shortage.
- Outcome: one lot goes from receipt to the destination warehouse in three short forms, with a document per outcome.
- Success signal: AC1–AC50 pass.
- Non-goals: a claim to the supplier for a sample, an approval by the receiver, and a draft that moves to another device.
- Affected data: counts, decisions, attachments, Goods Issues, `Penyerahan`, and stock of Gudang QC and the destination.

Change 2026-12-19 (supplier batch and "Ubah Terima Fisik"):

- Problem: the warehouse often does not know the supplier batch at `Terima Fisik`. After the receipt, no screen and no endpoint can
  add it. The final decision then releases a lot without a batch, so a claim or a recall cannot name the batch.
- Who: the warehouse that receives, Kepala QC who saves the final decision, and Purchasing for a supplier claim.
- Outcome: the batch stays optional at `Terima Fisik`. "Ubah Terima Fisik" shows the receipt and lets the warehouse change only the
  batch. The final decision and "Tolak seluruh lot" need a batch.
- Success signal: AC51–AC59 pass.
- Non-goals: a change of a quantity, a box line, an item, or the Surat Jalan after the receipt; a split of a lot, also a lot with two
  batches; a choice for goods without a supplier batch; a batch flag in the RM master; a batch on a box line.
- Affected data: the supplier batch of `qc_lots`, the lot history, and the final decision guard. No stock moves.

Change 2026-12-19 (BA number of FRM-QC-11 and defect photos):

- Problem: the QC paper form FRM-QC-11 numbers a BA as `BA-QC-XXX-YY-MM-DD-001`. ERP numbers it `BAH-YYYYMM-00001` or
  `BAK-YYYYMM-00001`, so the printed BA and the form differ.
- Problem: a quality Hold can be saved without a photo. Section III "Dokumentasi" of its BA then shows no evidence of the finding.
- Problem: the BA print asks one link per photo. A BA with many photos can reach the global rate limit.
- Who: QC staff who print and sign the BA, Kepala QC, and Purchasing, which sends the BA to the supplier.
- Outcome: a new BA has the number of the form. Each baris cacat of a quality Hold has a photo. The BA print asks all photo links in
  one request.
- Success signal: AC60–AC74 pass.
- Non-goals: the final meaning of XXX (the user changes it later); new numbers for a BA that exists; photos in the quantity BA; a
  photo rule for Release and Cek ulang; the other QC numbers (QCI, LOT, QCG, QCH).
- Affected data: new values of `ba_number` in `qc_decisions` and `qc_counts`, the rule of the decision request, and one read endpoint.

Change 2026-12-21 (batch per box line and goods without a supplier batch):

- Problem: one item of a shipment often comes in several supplier batches, box by box. `Terima Fisik` asks the batch once per group of
  box lines ("Tambah batch"), so the warehouse first sorts the Packing List by batch before it types.
- Problem: some goods arrive without a batch number. The warehouse leaves the field empty, so the lot has no batch until "Ubah Terima
  Fisik", and the final decision waits (BR43). Nothing records that the warehouse checked and found no batch.
- Who: the warehouse that receives, Kepala QC who saves the final decision, and Purchasing for a supplier claim.
- Outcome: each box line has its own batch field. A checked "Tidak ada batch" gives the line an internal number of the receipt,
  `SJ-YYMM-IMP-001` or `SJ-YYMM-LCL-001`, which the warehouse may change and which no other Incoming can use.
- Success signal: AC75–AC88 pass.
- Non-goals: a lot with two batches; a split or merge of a lot after the receipt; a batch flag in the RM master; a required batch at
  `Terima Fisik` (it stays optional, BR42); a change of the BA number or the other QC numbers; a batch on the count lines; batch stock in
  inventory (the batch is a QC record: "intinya ini untuk catatan qc").
- Affected data: the supplier batch and a new internal-batch mark on `qc_lots`, the receive request, "Ubah Terima Fisik", and the screens
  and prints that show the batch. No stock moves differently.

Change 2026-12-22 (goods without a Surat Jalan number):

- Problem: some goods arrive without a Surat Jalan number. `Terima Fisik` needs the number, the date, and the file (BR24), so the
  warehouse cannot receive the goods, or it types a number that does not exist.
- Who: the warehouse that receives, QC that waits for the lot, and Purchasing, which compares the Surat Jalan with the invoice.
- Outcome: the check "Tidak ada nomor SJ" gives the receipt one internal number, in the format of the number for goods without a batch.
  The same number serves both cases. "Ubah Terima Fisik" replaces it when the real Surat Jalan comes.
- Success signal: AC89–AC101 pass.
- Non-goals: a receipt without a Packing List (it stays required); a change of a Surat Jalan number that the supplier gave; a second
  number sequence; "Tidak ada nomor SJ" in the shipment form of PO Tracking; a reminder for a receipt that still has the internal number.
- Affected data: `delivery_note_number`, `delivery_note_date`, and `internal_batch_number` of `qc_incomings`, the receive request, "Ubah Terima Fisik", and the
  screens and prints that show the Surat Jalan number. No stock moves differently.

## Codebase findings

- Exists: the count from boxes with ⌈√N⌉ + 1 (`packages/shared/src/qc/incoming/count-calculation.ts`, `minimumOpenedBoxes`).
- Exists: the sampling plan from the AQL matrix (`apps/api/src/modules/application/qc/internal/sampling-plan.calc.utils.ts`).
- Reuse: a HOLD decision stores defects without a stock posting, and a later decision links to its sample
  (`apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts`, `decideLot`).
- Reuse: samples post as Goods Issues in the transaction of the decision (`postDecisionSamples`).
- Gap: only `penyerahan.service.ts` can hand over. A service must not import the service of another feature, so the posting moves
  to `qc/internal/`.
- Gap: the attachment owner has no count, so a count cannot own a signed Berita Acara.
- Gap: the web app keeps form entries in React state only.
- Exists: the box lines of Terima Fisik on the lot (`lots[].packing_lines`). The count form copied them into fields, so QC saw them as
  a second entry.
- Practice: the sampling plan √N + 1 rounds up to a whole container (IK.QC.01.01; PharmTech, "√N+1 rule").
- Practice: receiving software fills the expected count from the packing list, and staff change only a difference (vendor blogs of
  Racklify and PackageX; weak sources).

Weak points (told to the user):

- W1: PR #978 is not merged. This branch contains it, so #978 merges first or closes.
- W2: a release at or above Re accepts a lot that the sampling standard rejects. BR12 asks for a reason and prints it.
- W3: a defect without a photo is weaker evidence for a claim (BR10).
- W4: boxes that show without an entry can hide a missing box, because QC can save without a count. S2 DEC2 refused them for this reason.
  The user chose them with the button of BR23.
- W5: an arrival without a Surat Jalan has no supplier delivery number for a claim. BR24 now requires the Surat Jalan.
- W6: without the SPK, QC needs a device at the goods. No paper sheet remains for a network failure (BR25).

Change 2026-12-19 (supplier batch and "Ubah Terima Fisik"):

- Exists: one lot is one item of one shipment and one supplier batch. "Tambah batch" adds a lot, and the box lines sit in the lot
  (`docs/modules/qc/lot-inspection/README.md:60,568`; `apps/web/src/features/qc/incoming/components/receive-item.tsx:144`).
- Exists: the request refuses two lots of one item with the same batch (`packages/shared/src/qc/incoming/incoming.schema.ts:277`).
  Two lines of one item without a batch are duplicates too (`incoming.schema.ts:278`). The table has no unique key on the item
  and the batch (`apps/api/prisma/schema.prisma`, model `QCLot`). A later batch change must check it again under a lock.
- Exists: the lot has a `version` for an optimistic lock (`apps/api/prisma/schema.prisma:3419`), and `supplier_batch` is
  `VARCHAR(100)`, nullable (`schema.prisma:3401`). `hold_qty` is the undecided quantity, and `lotSteps` reads it
  (`packages/shared/src/qc/incoming/final-decision-calculation.ts:23`). The final decision
  (`incoming.final-decision.service.ts:119-125`) and `REJECT_LOT` (`incoming.decision.service.ts:210-214`) lower it through
  `applyDecidedQuantity` (`internal/incoming-decision-posting.shared.ts:57-66`); the receipt correction sets it to 0
  (`internal/incoming-receive-correction.shared.ts:91`).
- Reuse: `lockIncoming` (`apps/api/src/modules/application/qc/incoming/internal/incoming-lock.shared.ts:36-43`), `lockItemLots`
  (`apps/api/src/modules/application/qc/internal/qc.shared.ts:331-345`), `findQcReplay` under the Incoming lock (`incoming-lock.shared.ts:78`), `storeResult`, and
  `settleMutation` (`incoming-lock.shared.ts:96-137`). `lockIncomingLots` stays for the versioned decision paths: it needs a lot
  version per line; `refuseNulCharacter`
  (`incoming.schema.ts:42`); `incomingBodyLimit` (`internal/incoming-multipart.shared.ts:89`). The receive field
  `supplier_batch` (`incoming.schema.ts:226`) has no NUL guard yet; one field schema serves both requests.
- Affected readers: the stored first answer is parsed by a loose schema (`internal/incoming-stored-result.shared.ts:39-57`), so an
  answer stored before `batch_changes` still parses when the field is optional. The web treats only the codes of
  `POST_REPLAY_CODES` as a sure refusal (`apps/web/src/features/qc/incoming/use.incoming-decide.ts:15`). The `Penyerahan`
  detail and the lot print read the batch of the lot now (`apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts:275`,
  `apps/web/src/features/qc/incoming/prints/lot-document.ts:18`). The audit event `INCOMING_UPDATED` exists with the label
  "Kedatangan diubah" (`packages/shared/src/enums.ts:147`, `apps/web/src/features/qc/components/qc-labels.ts:129`), so a batch
  change needs no new enum value.
- Gap: no endpoint and no screen changes the batch after `Terima Fisik`. A rule that needs the batch at the final decision has no
  way to fill it without this change (L260).
- Gap: the receipt correction reverses a whole lot, and the Incoming cannot be received again
  (`apps/api/src/modules/application/qc/incoming/internal/incoming-receive-correction.shared.ts:16`;
  `apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:161`). It is not an edit.
- Exists: the final decision checks only the count and the quality Release
  (`apps/api/src/modules/application/qc/incoming/incoming.final-decision.service.ts:95-97`).
- Data: in a copy of the production data on 2026-12-19, 25 of 25 lots have no supplier batch. The RM master has no batch flag
  (`apps/api/prisma/schema.prisma:969-1020`, model `RawMaterial`).
- Practice: for an item under batch or lot control, SAP, Oracle EBS, and Dynamics AX 2012 require an internal lot at the receipt.
  The supplier batch is an optional attribute of that lot, and it can change after the receipt (AX 2012: "Reset vendor batch
  details"). Sources:
  https://learning.sap.com/courses/implementing-sap-s-4hana-cloud-public-edition-sourcing-and-procurement/carrying-out-the-procurement-of-batch-material_f3660d22-020c-4ee1-bf46-3dc83c74d361;
  SAP KBA 3336822 (https://userapps.support.sap.com/sap/support/knowledge/en/3336822, vendor batch in the batch master, MSC2N);
  https://docs.oracle.com/cd/E26401_01/doc.122/e48820/T291651T427993.htm ("Optionally, enter the supplier lot number");
  https://learn.microsoft.com/en-us/previous-versions/dynamicsax-2012/appuser-itpro/reset-vendor-batch-details.
- Practice: Odoo 19 keeps a lot record per lot number, and the record has an optional "Internal Reference" as an alternative
  number for the warehouse
  (https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/product_management/product_tracking/lots.html).
- Practice: no source shows a release that waits for the supplier batch. That gate is a rule of this ERP (research 2026-12-19).
- Practice: one inspection lot holds units "of a single type, grade, class, size, and composition, manufactured under essentially
  the same conditions, and at essentially the same time" (ASTM E2234, https://store.astm.org/e2234-08.html, the wording of
  MIL-STD-105E; ISO 2859-1 §6.1, https://www.iso.org/standard/85464.html, has the same clause, text not read). Two supplier batches
  in one lot go against it.
- Practice: an ERP changes descriptive receipt data in place, with an audit trail. A quantity or a lot split needs a reversal, and
  QC postings block it (SAP KBA 3325752, https://userapps.support.sap.com/sap/support/knowledge/en/3325752;
  https://community.dynamics.com/article/KA-23914;
  https://docs.oracle.com/en/cloud/saas/supply-chain-and-manufacturing/24b/famli/what-happens-if-i-am-correcting-receipt-lines-that-are-lot-or.html).
- Practice: SAP Business One "On Release Only": "the user must assign a serial or batch number only on release transaction. For other
  transactions, assigning a serial or batch number is optional"
  (https://help.sap.com/doc/089315d8d0f8475a9fc84fb919b501a3/10.0/en-US/SDKhelp/SAPbobsCOM~Enumerations~BoManageMethod_EN.html).
  The release documents include goods returns and A/P credit memos to the vendor
  (https://learning.sap.com/courses/managing-logistics-in-sap-business-one/managing-serial-numbers-and-batches). B1 has no QC
  release step.
- Practice: SAP Business One Batch Details edits only "non unique information". "Batch" and "Qty" are read-only after the posting
  (https://help.sap.com/saphelp_sbo91/helpdata/en/45/2644b5c1c84aa8e10000000a11466f/content.htm). A posted batch split cannot
  change; users cancel the Goods Receipt PO and receive again (SAP KBA 3779589,
  https://userapps.support.sap.com/sap/support/knowledge/en/3779589).

Weak points of this change (told to the user):

- W7: a batch for every lot can make users type a false batch for goods without one. The user removed the choice for no batch
  and accepted that risk (Clarifications 2026-12-19, design round).
- W8: a batch found late can show two batches in one lot. Only the batch can change, so the lot cannot split. The user put it out of
  scope (Clarifications 2026-12-19).
- W9: the existing correction is not an edit. A wrong quantity still needs that correction, and the goods cannot be received again.

Change 2026-12-19 (BA number and defect photos):

- `nextQcNumbers` builds `PREFIX-YYYYMM-00001` per month under an advisory lock on the head. It reads the highest number of the
  head (`apps/api/src/modules/application/qc/internal/qc.shared.ts:146`). BAH reads `qc_decisions.ba_number`; BAK reads
  `qc_counts.ba_number` (`qc.shared.ts:136`, `qc.shared.ts:138`).
- `ba_number` is `VarChar(30)` and unique in both tables (`apps/api/prisma/schema.prisma:3516`, `schema.prisma:3598`).
  `BA-QC-KUA-26-12-19-001` has 22 characters, so no migration is needed.
- The quality Hold takes a BAH number in `incoming.decision.service.ts:217`. The quantity Hold takes a BAK number in
  `incoming-count-posting.shared.ts:267`.
- A baris cacat has 0–5 photos. A photo is a new file or an earlier photo of a corrected decision
  (`packages/shared/src/qc/incoming/incoming-decision.schema.ts:32`, `:44`). A decision has at most 50 lines and 30 photos (`:24`, `:27`).
- A Hold request needs a Total Reject above 0 (`validateQCDecisionItem`, `incoming-decision.schema.ts:100`). A Hold through the route
  therefore always has at least one baris cacat. A test can save a held rest without lines through the service
  (`apps/api/src/test/qc/incoming/incoming.decision-hold.test.ts:154`); it has no line to check.
- `GET /api/app/qc/incoming/:slug/defect-photos/:photoSlug` returns one presigned link (`incoming.decision.route.ts:27`,
  `incoming.decision.service.ts:118`). The BA print calls it once per photo (`apps/web/src/features/qc/incoming/use.ba-hold-print.ts:18`).
- The BA of a held rest prints the cacat sampel of the first decision, not the lines of the Hold
  (`apps/web/src/features/qc/incoming/prints/ba-hold-print.ts:14`, `incoming-decision-forms.ts:108`; lot-inspection BR44).
- The decision service reads the replay before it saves (`incoming.decision.service.ts:166`), but the route parses the schema and
  `checkDecisionPhotos` runs before that read (`incoming.decision.service.ts:153`).
- The count service takes its business date before the locks (`incoming.count.service.ts:66`); `nextQcNumbers` reads the clock
  again (`qc.shared.ts:151`).
- The global rate limit in production is 100 requests per 15 s, then a block of 300 s (`apps/api/src/app.ts:101`).
- No code parses a BA number. The old format is in `lot-inspection/api.md:95` and `lot-inspection/ui.md:183`, `ui.md:217`.
- Practice: FRM-QC-11 "Berita Acara Pemeriksaan Barang" (the QC form that the user gave, 2026-12-19) prints
  `BA-QC-XXX-YY-MM-DD-001` below its title.
- Practice: ISO 9001:2015 §7.5.2 asks for documented information with an identification, for example a reference number. A number
  that changes after the signature breaks the link between paper and record (https://www.iso.org/standard/62085.html).
- Practice: a presigned S3 link is signed locally, without a call to the storage. One request can return many links at a low cost
  (https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html).

Weak points of this change (told to the user):

- W10: KUA and KTS are temporary codes that the agent proposed. The user changes XXX later; that change gives a third number format.
- W11: a Hold with 31–50 baris cacat could not give each line a photo, because a decision had at most 30 photos. The user lowered
  the cap to 5 photos per decision (BR53), so a Hold has at most 5 baris cacat.
- W13: a correction that keeps more than 5 earlier photos of an old decision is refused. QC removes photos before the save.
- W12: the date in the number is the server date (WIB) of the save, as the BA date. A check that ends after midnight gets the new day.

Change 2026-12-21 (batch per box line and goods without a supplier batch):

- Exists: the receive request has one row per item and batch, with its `packing_lines` (`packages/shared/src/qc/incoming/incoming.schema.ts:228-240`).
  A second row with the same item and batch is refused (`incoming.schema.ts:286`).
- Exists: two lots of one item never share a batch; empty batches are distinct (`apps/api/prisma/schema.prisma`, `qc_lots_item_supplier_batch_key`).
  The key covers one Incoming item only, so two Incomings can store the same batch text.
- Exists: the form keeps one row per batch with its box lines, the batch field below them, and "Tambah batch"
  (`apps/web/src/features/qc/incoming/components/receive-item.tsx:121-140`). `buildReceiveItems` sends a row per batch
  (`apps/web/src/features/qc/incoming/incoming-forms.ts:136-148`). A row holds at most 20 box lines (`QC_COUNT_MAX_BOX_LINES`).
- Exists: `Supplier.source` is `LOCAL` or `IMPORT` (`schema.prisma`, enum `SupplierSource`), and a PO has one supplier (`PurchaseOrder.supplier_id`).
  This gives IMP or LCL without a new field.
- Reuse: `nextInSequence` numbers a BA from the highest stored number of its head, under an advisory lock
  (`apps/api/src/modules/application/qc/internal/qc.shared.ts:168-179`). An internal batch number can use the same pattern.
- Exists: the receive sends `received_on` (`incoming.schema.ts:257`), the business date of the receipt. It gives YYMM.
- Practice: EU GMP Chapter 5 (starting materials): when one delivery has several batches, each batch is separate for sampling, testing,
  and release (https://www.gmp-compliance.org/gmp-news/handling-of-apis-and-excipients-new-guidelines-in-chapter-5-of-eu-gmp-guide). [Likely]
- Practice: SAP QM creates one inspection lot per batch of a batch split; one inspection lot holds one batch
  (https://help.sap.com/doc/bd8bbf53f106b44ce10000000a174cb4/2.6/en-US/ee87bf53f106b44ce10000000a174cb4.html,
  https://archive.sap.com/discussions/thread/3565983). [Likely]
- Practice: ISO 2859-1:2026 §6.1 "Formation of lots" asks for a homogeneous lot (https://www.iso.org/standard/85464.html; the clause text
  is paid, the heading is confirmed). [Likely]
- Practice: ICH Q7 §7.2 gives each container or grouping of containers a distinctive code, batch, or receipt number
  (https://www.hhs.gov/guidance/sites/default/files/hhs-guidance-documents/FDA/Q7-Good-Manufacturing-Practice-Guidance-for-Active-Pharmaceutical-Ingredients-Guidance-for-Industry.pdf). [Likely]
- Practice: SAP keeps the vendor batch apart from its own batch number and assigns an internal number when configured
  (https://scn.sap.com/docs/DOC-56348). [Likely]

Weak points of this change (told to the user):

- W14: BR42 and BR47 were decided on 2026-12-19. This change keeps their lot rule but removes "Tambah batch" and the "no choice for goods
  without a batch" part. The tests of AC26 and AC52 change.
- W15: more batches give more lots, and each lot gets its own AQL sampling plan. An item with 3 batches needs 3 samples. The user accepted
  this after the research (round 2).
- W16: the format `SJ-<bulan>-…` without a year repeats every year. The user accepted YYMM (round 1).
- W17: the suggestion is not reserved. Two sessions can see the same number; the second save is refused with a new suggestion (BR59).
- W18: the supplier source can change in the master after the receipt. The number keeps the source of its save.

Change 2026-12-22 (goods without a Surat Jalan number):

- Exists: the receive refuses a missing SJ number, date, or file, and a missing Packing List
  (`apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:229-258`). A stored value fills a missing request value.
- Exists: no database rule asks for `delivery_note_number` and `delivery_note_date` after a receipt, or keeps them fixed. Only the date bound stays
  (`qc_incomings_received_on_check`: not after Tanggal terima). The CHECK `qc_incomings_sj_after_receipt_check` is gone
  since migration `20261217120000_qc_receive_packing_list`, which needs one active Packing List file. Only the service asks for the SJ data.
- Reuse: the internal number of an Incoming, with its suggestion, its lock, and its unique key
  (`internal/incoming-internal-batch.shared.ts`). The number of an Incoming never changes after the first store
  (trigger `qc_incomings_internal_batch_guard`).
- Change: the contract refuses `internal_batch_number` without a row "Tidak ada batch" (`packages/shared/src/qc/incoming/incoming.schema.ts:365-371`).
- Exists: "Ubah Terima Fisik" changes only batches: `lots` has at least one line, and a Surat Jalan field answers 422 (`incoming.schema.ts:404-424`).
  Its audit event is `INCOMING_UPDATED` with a `kind` (`incoming.supplier-batch.service.ts`).
- Exists: a user adds a file of type Surat Jalan to a received Incoming with "Tambah Lampiran".
- Exists: the SJ number shows in the Incoming list, the detail, the PO coverage, "Ubah Terima Fisik", Goods Issue, the arrival print, and the
  lot documents. Search and sort of the list read the same columns (`incoming.service.ts:178-190`).
- Exists: PO Tracking changes the SJ number only before the receipt (`internal/incoming-arrival.shared.ts:437`).
- No reader: no invoice, forecast, or integration code reads `delivery_note_number` (search of `apps/api/src`, 2026-12-22).
- Practice: SAP matches an invoice with a goods receipt by the delivery note number, and it cannot process the invoice document when no
  receipt has that number (https://help.sap.com/saphelp_afs64/helpdata/en/44/f50acbea3b11d194dc0000e83dd751/content.htm) [Certain]. So a
  stand-in number must be visible as a stand-in, and the real number must be able to replace it. [Likely]
- Practice: the delivery note field is not mandatory in the SAP app F0843 "Post Goods Receipts for Purchase Order"
  (https://userapps.support.sap.com/sap/support/knowledge/en/2634437) [Certain]. No source was found for an automatic stand-in number;
  the format is the choice of the user.

Weak points of this change (told to the user):

- W19: the internal number starts with `SJ-`, so a reader can take it for a number of the supplier. The mark "Nomor internal" (BR67) answers this.
- W20: a receipt can keep the internal number for ever, because there is no reminder. The replacement has no time limit (BR68), so the
  number can always be corrected.
- W21: goods without any Surat Jalan paper still need a file (BR66, changed 2026-12-24). The warehouse attaches a photo of another delivery document.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| QC staff | Save a quantity check with its outcome; upload its signed BA | `qc:incoming:count` + PO category `read` and `receive` keys | PO categories of the role | implemented |
| QC staff | Save a quality check | `qc:incoming:decide` + PO category `read` key | PO categories of the role | implemented |
| Kepala QC, or another holder of the key | Save the final decision of a lot; release a held lot without a new check; reject a whole lot (BR36) | `qc:incoming:release` + PO category `read` key. The key needs `qc:incoming:read`, `count`, and `decide` | PO categories of the role | implemented |
| Kepala QC | Add samples to the final decision | also `qc:issue:write` | as above | implemented |
| Warehouse staff | See the `Penyerahan` of their own warehouse, and receive it (BR37–BR39) | `qc:penyerahan:receive`, which needs `qc:penyerahan:read`, and access to the destination warehouse. No PO category key | their warehouses | implemented |
| QC reader | Print the reports and the BA | `qc:incoming:read` + PO category `read` key | as above | implemented |
| Warehouse staff | "Ubah Terima Fisik": see the receipt and change the supplier batch of a lot (BR41–BR46) | `qc:incoming:receive` + PO category `read` and `receive` keys, as `Terima Fisik`. No new key | PO categories of the role | implemented |
| Warehouse staff | Batch per box line, "Tidak ada batch", and the internal batch number at `Terima Fisik` and "Ubah Terima Fisik" (BR54–BR62) | the same keys. No new key | PO categories of the role | implemented |
| Warehouse staff | "Tidak ada nomor SJ" at `Terima Fisik`, and the real SJ number and date at "Ubah Terima Fisik" (BR63–BR71) | the same keys. No new key | PO categories of the role | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |

Two new keys, `qc:incoming:release` and `qc:penyerahan:receive`. No role gets them by itself: an administrator gives the first to Kepala QC and the
second to the warehouse staff before the release, else only a system account can do that step. The final decision sends the goods without `qc:penyerahan:submit`, because the transfer is part of the decision.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | "Jumlah box dibuka" is ⌈√N⌉ + 1 of the N physical boxes, at most N. The form shows it as text with its formula; QC does not type it. When "Reject" and "Box isi lebih" hold more boxes, the number rises to them | user 2026-12-17 ("tidak dapat diinput tapi langsung muncul"; "ikut rumus, naik otomatis") | shared calculation, service, form | implemented |
| BR2 | The form has the columns Good and Reject, each with its boxes and pcs. In Reject, QC enters the boxes first, then the pcs that each box holds (BR72); Good follows. A box of 25 with 23 is 1 reject box with Reject 2, and its other 23 pcs are Good. "Box isi lebih" holds a box with too many pcs | user 2026-12-17 ("2 pcs"; "harusnya ada kolom good kemudian reject") | pure calculation, form | implemented |
| BR3 | Reject kuantitas of a lot is Jumlah diterima − Hasil hitung, and 0 for a surplus. A missing box counts too | follows BR2 and S2 BR6 | pure calculation | implemented |
| BR4 | A count with a difference needs an outcome: Cek ulang, Hold, or Release. The first entry in Reject replaces "Simpan" with three buttons: Ulangi Pengecekan, Hold, and Release. A count without a difference is a Release | user 2026-12-17 | service, form | implemented |
| BR5 | Cek ulang stores the count and moves no stock. A lot has at most 3 of them in the quantity check | user 2026-12-17 | service, form | implemented |
| BR6 | Release posts the counted quantity, as a count does today. It has a Laporan Kuantitas with the missing quantity | user 2026-12-17 | service, print | implemented |
| BR7 | Hold ends the count: it stores the count with a BA number and moves no stock, and the dialog closes. The lot stays in Gudang QC until its follow-up (BR34) | user 2026-12-17 ("kalo hold yaudah di hold"; "kalo statusnya dihold yaudah outputnya BA aja"; "ok" to the proposed flow) | service, form | implemented |
| BR8 | The quality check fills the number of units from the sampling plan. It names the number of opened boxes as the source of the sample | user 2026-12-17; S2 BR36 | form | implemented |
| BR9 | QC enters Total Reject. Good is the units to check minus Total Reject | user 2026-12-17 | form | implemented |
| BR10 | With a Total Reject above 0, lines with a quantity and a reason appear. Both are required. A line can have up to 5 photos | user 2026-12-17 | service, form | implemented |
| BR11 | The check cannot be saved while the sum of the lines differs from Total Reject. The form shows both numbers | user 2026-12-17 | service, form | implemented |
| BR12 | With a Total Reject above 0, QC chooses Cek ulang (at most 3), Hold, or Release. Without one it is a Release. A Release at or above Re, and a Hold below it, need a typed reason | user 2026-12-17 ("boleh, wajib alasan") | service, form | implemented; changed by: [special-test](../special-test/README.md) BR24 |
| BR13 | A quality Hold ends the check and has a BA. In its follow-up QC checks again, releases the lot, with sorted defects when there are any, or rejects the whole lot. A signed BA file is optional, and the form says when there is none. The rest of an older lot that is partly GOOD or issued needs its lines, so QC releases it with them | user 2026-12-17; S2 BR47, AC66; the optional file: the answer "ok" of BR7 | service, form | implemented |
| BR14 | A quality Release moves no stock. The lot waits for the final decision. Until then no Goods Issue takes its undecided goods | follows BR16 | service | implemented |
| BR15 | Card 1 is read-only: Good = Jumlah diterima (or Hasil hitung when it is higher) − Reject kuantitas − Reject kualitas, and the two rejects | user 2026-12-17 | service, form | implemented |
| BR16 | Card 2 takes samples: one line for QC, and more lines on request for Lainnya or QC. A line has its recipient, reason, and pcs. The recipient of the first line is filled in. A sample for Prodev is an added line with a typed recipient | user 2026-12-17; no Prodev line: user 2026-12-22 | service, form | implemented |
| BR17 | Total Good = Good − samples. Total Reject = Reject kuantitas + Reject kualitas + samples. The two add up to the goods of Card 1 | user 2026-12-17 | pure calculation, form | implemented |
| BR18 | The samples are at most Good. The server computes every total; the request holds only the samples | BR17, S10 | service | implemented |
| BR19 | The save posts GOOD and REJECT, the samples, and one `Penyerahan` of Total Good to the destination, all or nothing | user 2026-12-17 ("langsung otomatis") | service | implemented |
| BR20 | A sample is never a REJECT of the supplier: it makes no "Tindak Lanjut REJECT" | S2 BR55 | service | implemented |
| BR21 | The entries of the three forms stay after a close, a reload, and a lost session, on the same device and account. A save or "Mulai dari awal" removes them | user 2026-12-17 | form | implemented |
| BR22 | Terima Fisik records the boxes of the Packing List per item: lines of Jumlah box and Isi per box. Jumlah diterima is their total; QC does not type it. An item without boxes needs the mark "Item ini tidak datang" | user 2026-12-17 ("10 box @ 200pcs, 11 box @ 100pcs"; "berdasarkan packing list yang diterima"); the mark: agent | service, form | implemented |
| BR23 | The quantity check shows the boxes of BR22 as text and computes from them at once. "Jumlah box berbeda" opens the fields when the physical boxes differ. A lot without box lines shows the fields, and QC fills them once | user 2026-12-17 ("tampil, ada tombol koreksi"); the lot without lines: agent | form | implemented |
| BR24 | Terima Fisik needs at least one active Packing List file, stored or new. The SJ number, date, and at least one SJ file are required too, given there or stored before | user 2026-12-17 ("packing list wajib"; "nomor surat jalan di form terima fisik dijadikan wajib"; "wajibkan juga tanggal dan file sj") | service, DB trigger, form | implemented |
| BR25 | There is no SPK. The forms of the two checks replace the paper sheet. The Laporan Kuantitas, the Laporan Kualitas, the Berita Acara, and the Label QC stay. A lot without one of them has no "Dokumen" menu | user 2026-12-17 ("gaperlu spk lagi di uji kuantitas dan kualitas") | form | implemented |
| BR26 | QC chooses the destination warehouse in Keputusan Akhir. The warehouse of Tandai Tiba is filled in. Goods that move need one: an active STANDARD RM warehouse, or an FG warehouse for a Kertas Tester with an active paired FG. The lot then shows the warehouse of its `Penyerahan` | user 2026-12-17 ("di form keputusan akhir nanti ada ditransfer ke gudang mana") | service, form | implemented |
| BR27 | From the second check, Cek Kuantitas and Cek Kualitas show one tab per check: the earlier ones read-only, and the form last. A corrected check has no tab | user 2026-12-17 ("kalo cek ulang bisa muncul tab gitu cek 1, cek 2, cek 3") | form | implemented |
| BR28 | Cek Kuantitas and Cek Kualitas of a lot do not wait for each other. Each lot row shows the status and the button of both. Only "Keputusan Akhir" and "Tolak seluruh lot" wait for the count, because they move stock. Before the count, the sampling plan uses the received quantity | user 2026-12-17 ("cek kuantity dan kualitas bisa dilakukan bersamaan", "muncul per itemnya") | service, page | implemented |
| BR29 | In Terima Fisik, Isi per Box fills Jumlah Box: the full boxes of the reference quantity that no other line holds. The reference is the shipment quantity, or the allocation without a shipment ([receive-quantity-difference](../receive-quantity-difference/README.md) BR1). A new line with 1 box takes the rest. QC can change both, and a typed Jumlah Box stays | user 2026-12-17 ("diisi otomatis input boxnya berdasarkan dari input pcs"; "muncul kolom input baru berdasarkan rekomendasinya"); a typed count stays: agent | form | implemented |
| BR30 | The QC screens, messages, and prints say "Issue" for rejected goods, and "ISSUE" for the stock condition REJECT. The code, the API, and the database keep `reject` and `REJECT`. In these docs, "reject" names the same goods | user 2026-12-17 ("jangan pernah menggunakan kata reject ganti dengan issue di qc") | page, shared messages | implemented |
| BR31 | Cek Kuantitas shows, in this order: the total, Jumlah box dibuka, Good, and Issue. QC can type the boxes of Good or of Issue, and the other one follows, so both together are Jumlah box dibuka. The boxes that stay closed count with their stated contents, so the Good of the lot covers all boxes | user 2026-12-17 ("1. total pcs, 2. jumlah box dibuka, 3. inputan jumlah good, 4. inputan jumlah issue"; "jumlah box ini harusnya ngikutin box dari sampel"); the link of both fields: agent | form | implemented |
| BR32 | The next check starts with the entries of the check before it, and QC can change each one. The last check is the result; checks are not added up. The weights of a KG lot and the photos start empty. "Cek lagi" after a Hold starts with the entries of that Hold | user 2026-12-17 ("iya ikuti saranmu") | form | implemented |
| BR33 | Cek Kualitas shows "Rumus pengecekan" in its own card: the lot quantity with its range and level, the units to check with the units per box, the limits, and the standard. A second card shows Diperiksa − Total Issue = Good, and QC types only Total Issue | user 2026-12-17 ("buatin kan card tersendiri untuk informasi rumus pengecekan") | form | implemented |
| BR34 | A held lot has the button "Tindak Lanjut Hold" in its step, beside "Unduh BA". It offers "Cek lagi", Release, and, for quality only, "Tolak seluruh lot". Only "Cek lagi" opens the next check. That check can end in Cek ulang, Hold, or Release. In Cek Kualitas it takes a new sample, and its result replaces the Hold; the two are not added up. A held lot is not in the list of the lots to check | user 2026-12-17 ("kalo hold yaudah di hold"; "kalo statusnya dihold yaudah outputnya BA aja"; "ok" to the proposed flow); replace, not add: agent | service, form, page | implemented |
| BR35 | A Release that follows a Hold without a new result needs a typed reason: every quality Release without a new sample, and a count Release with the counted quantity of the Hold. The follow-up of a quantity Hold sends the boxes of that Hold again | user 2026-12-17 ("kalo hold yaudah di hold"; "kalo statusnya dihold yaudah outputnya BA aja"; "ok" to the proposed flow) | service, form | implemented |
| BR36 | Every lot waits for the release decision of Kepala QC. "Release" in a check only ends that check. Only a holder of `qc:incoming:release` saves the final decision, releases a held lot without a new result, or rejects the whole lot. A lot waits from a Hold of either check, or from the Release of both, until that decision. The status is "Menunggu keputusan rilis" | user 2026-12-17 ("menunggu keputusan rilis hanya bisa diupdate oleh kepala qc atau orang yang memiliki hak aksesnya"; "semua harusnya menunggu kepala qc") | route, service, form | implemented |
| BR37 | A `Penyerahan` waits for its warehouse: "Menunggu diterima gudang". Until the receipt the goods stay GOOD in Gudang QC and are reserved. A Goods Issue or a second `Penyerahan` cannot take them | user 2026-12-17 ("iya 1 kerjakan dulu") | service, page | implemented |
| BR38 | The warehouse types what arrived of each lot, from 0 to the sent quantity, and presses "Terima". Only then the received quantity moves. A difference needs a reason, and it is free GOOD in Gudang QC again. When nothing arrived, the document is "Ditolak gudang" and no stock moves | user 2026-12-17 | service, form | implemented |
| BR39 | Only a holder of `qc:penyerahan:receive` with access to the destination warehouse receives. The person who sent the goods or released one of the lots cannot, also with a system account | user 2026-12-17; warehouse transfer, the checker of a receipt | route, service | implemented |
| BR40 | "Batalkan Penyerahan" also works before the receipt. It then only frees the goods. After the receipt it takes back the received quantity | user 2026-12-17; S3 BR19 | service | implemented |
| BR41 | "Ubah Terima Fisik" shows the receipt of the Incoming in the layout of `Terima Fisik`, as text. Only the supplier batch of each lot can change. The quantities, box lines, items, and the Surat Jalan stay as received | user 2026-12-19 ("hanya data batch aja yang bisa diedit selain itu buat hanya view only") | route, service, form | implemented |
| BR42 | The supplier batch stays optional at `Terima Fisik`. A lot has one batch value. No choice says that the supplier gave none, and "Ubah Terima Fisik" cannot empty a batch | user 2026-12-19 ("diawal gaapa opsional"; design round: "gausah ada alasan supplier tidak memberi batch", the choice is removed) | contract, service, form | implemented |
| BR43 | The final decision and "Tolak seluruh lot" need the supplier batch of the lot. Without it the save is refused. The message names the lot and points to "Ubah Terima Fisik". These dialogs do not edit the batch | user 2026-12-19 ("ketika keputusan akhir batch supplier ini jadi wajib"; round 2: only in Ubah Terima Fisik; round 3: both decisions); SAP Business One "On Release Only" | service, form | implemented |
| BR44 | The batch can change while the lot has an undecided quantity: until the final decision or "Tolak seluruh lot". After it, the batch is fixed, so the `Penyerahan` and the documents keep the batch of the decision. A correction of that decision gives the quantity back and opens the lot again. An older lot with a part decision (BR13) stays open for its rest | user 2026-12-19 (round 3) | service, form | implemented |
| BR45 | A batch change needs no reason. The lot history shows the old and the new value, the account, and the time | user 2026-12-19 (round 2); SAP batch master change log, AX 2012 "Reset vendor batch details" | service, page | implemented |
| BR46 | Only a holder of `qc:incoming:receive` and the PO category `read` and `receive` keys changes the batch, as for `Terima Fisik` | user 2026-12-19 (round 1); arrival-document BR4 | route, service | implemented |
| BR47 | The batch stays on the lot, not on a box line. Two supplier batches of one item are two lots | user 2026-12-19 ("Tetap per lot"); ISO 2859-1 §6.1, ASTM E2234 | contract, form | implemented |
| BR48 | A new BA gets the number `BA-QC-<type>-YY-MM-DD-NNN`. The type is KUA for a quality Hold and KTS for a quantity Hold. YY-MM-DD is the server date (WIB) of the save. NNN starts at 001 each day for each type and has 3 digits or more | user 2026-12-19 (round 1: "jadikan seperti yang FRM berita acara itu", "Kode jenis: KUA / KTS"); FRM-QC-11 | service | implemented |
| BR49 | A BA that exists keeps its number. The BA print and the screens show it as before | user 2026-12-19 (round 1); ISO 9001:2015 §7.5.2 | service | implemented |
| BR50 | Each baris cacat of a quality Hold has at least one photo: a new file or an earlier photo. Release and Cek ulang keep the photo optional (BR10) | user 2026-12-19 (round 1, the recommendation) | contract, service, form | implemented |
| BR51 | The photo part of a baris cacat shows no "opsional" text | user 2026-12-19 (round 1: "jangan tambahkan tulisan opsional di label") | form | implemented |
| BR52 | The BA print reads the links of all photos that it prints in one request. For a held rest these are the photos of its first decision (lot-inspection BR44). The request needs the same keys as one photo link | user 2026-12-19 (scope "Endpoint batch tautan foto"); `docs/reviews/2026-12-19-qc-print-form-templates-fe-security.md` finding 1 | route, service, print | implemented |
| BR53 | A decision has at most 5 photos together, also a Release and a Cek ulang (was 30). A Hold therefore has at most 5 baris cacat. A decision that exists keeps its photos | user 2026-12-19 (round 2: "biasanya 2 foto aja di ba. paling maksimal 5"; round 3: "Semua keputusan: maks 5 foto") | contract, service, form | implemented; changed by: [special-test](../special-test/README.md) BR10 |
| BR54 | At `Terima Fisik` each box line has its own "Batch supplier" field. The box lines of one item with the same batch form one lot. Each other batch forms its own lot. The lines of one item without a batch form one lot without a batch. "Tambah batch" goes. A lot still has one batch (BR47) | user 2026-12-21 ("input batch supplier akan ada disetiap kolom box dan pcs"; round 2: "Ya, batch sama = satu lot"); EU GMP Chapter 5; SAP QM; ISO 2859-1 §6.1 | contract, form | implemented |
| BR55 | The batch stays optional at `Terima Fisik` (BR42). A box line can stay without a batch and without "Tidak ada batch". The final decision still needs a batch (BR43) | user 2026-12-21 (round 1: "Tetap opsional") | form, service | implemented |
| BR56 | Each box line has the check "Tidak ada batch". A checked line has no batch field: it shows the internal batch number of the receipt as text | user 2026-12-21 ("check tidak ada batch yang memunculkan input dengan saran input") | form | implemented |
| BR57 | One Incoming has at most one internal batch number. Its field shows once, while at least one line has "Tidak ada batch". It starts with the suggestion of the server, and the warehouse may change it. The value follows the text rules of a batch (at most 100 characters, no NUL) | user 2026-12-21 (round 1: "Satu nomor per Terima Fisik, server"; round 3: "bisa diubah dulu"; round 4: one field per Terima Fisik) | contract, service, form | implemented |
| BR58 | The suggestion is `SJ-YYMM-<IMP or LCL>-NNN`. YYMM is the year and month of Tanggal terima. IMP is for a PO supplier with source `IMPORT`, LCL for `LOCAL`. NNN is one more than the highest numeric suffix among the stored internal numbers of that head, from 001, with 3 digits or more. Only a suffix of digits counts, of any length that fits the field, compared as an exact number: `SJ-2612-IMP-GDG1` does not count, and `0009` counts as 9. When the next number would pass 100 characters, no suggestion is given and the warehouse types one | user 2026-12-21 ("SJ-bulan-(IMP/LCL)-001"; round 1: "sj bulan impor/lokal nomer urut sama seperti rekomendasi kurang lebih"); BR48 | service | implemented |
| BR59 | An internal batch number belongs to one Incoming. The server refuses a number that another Incoming stores as its internal number, also a typed one. The refusal shows at the field with "Nomor <number> sudah dipakai", and the field gets the next suggestion. Nothing is saved | user 2026-12-21 (round 3: "harusnya gaboleh sama"; "Unik di semua Incoming"; "Tolak + saran baru") | service, form | implemented |
| BR60 | A lot with the internal number has the mark "Tanpa batch supplier". The Incoming detail, the "Riwayat", "Ubah Terima Fisik", and the prints show the mark beside the number. The number counts as the batch for BR43 | user 2026-12-21 (round 2: "Ya, tandai 'Tanpa batch supplier'"); SAP vendor batch and internal batch | contract, service, page, print | implemented |
| BR61 | "Ubah Terima Fisik" has "Tidak ada batch" on an open lot without a batch. The lot takes the internal number of its Incoming: the stored one, or a new suggestion from the month of the receipt date. BR57–BR59 apply, and BR45 adds a history row | user 2026-12-21 (round 2: "Ya, sama seperti Terima Fisik") | contract, service, form | implemented |
| BR62 | "Ubah Terima Fisik" can replace the internal number of an open lot with a supplier batch. The mark then goes, and the history shows the old and the new value (BR45). After the decision of the lot the value is fixed (BR44) | user 2026-12-21 (round 2: the mark lets "Ubah Terima Fisik" put the real batch later) | service, form | implemented |
| BR63 | `Terima Fisik` has the check "Tidak ada nomor SJ" at "Nomor SJ". It is there only while the Incoming stores no SJ number. A direct request with the mark for an Incoming that stores one is refused | user 2026-12-22 ("tanpa nomer sj, isi otomatis"); ASSUMPTION (stored number) | contract, service, form | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |
| BR64 | With the check, the SJ number is the internal number of the Incoming (BR57–BR59). One field and one number serve "Tidak ada nomor SJ" and "Tidak ada batch". The field shows while at least one of them is checked | user 2026-12-22 (one number for both, one sequence) | contract, service, form | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |
| BR65 | With the check, the SJ date is Tanggal terima. The server sets it, and the form shows it as text. A date that the Incoming stores already stays | user 2026-12-22 (date follows Tanggal terima); ASSUMPTION (stored date) | service, form | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |
| BR66 | With the check, the Surat Jalan file and the Packing List stay required, stored or new, as in BR24. The check replaces only the number and the date | user 2026-12-23 ("opsional di file itu diganti wajib"); replaces user 2026-12-22 (file optional) | service, form | implemented (docs/plans/2026-12-24-qc-sj-file-required.md) |
| BR67 | An SJ number that a receipt got through "Tidak ada nomor SJ" has the mark "Nomor internal" (data.md I22). Each screen and print that shows the SJ number shows the mark | user 2026-12-22 | contract, page, print | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |
| BR68 | "Ubah Terima Fisik" can replace the internal SJ number with the real number and its date. Both are required. The file is optional and goes through "Tambah Lampiran". It is possible at any time after the receipt, also when every lot is decided. The batch of a decided lot stays fixed (BR44) | user 2026-12-22 (number and date, file optional; second round: no time limit) | contract, service, form | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |
| BR69 | Only an internal SJ number can be replaced, so a real number stays fixed. The real number of a replacement differs from the internal number, and its date is not after Tanggal terima | user 2026-12-22 (automatic number only); `STOCK_DATE_INVALID` of the receive | contract, service, form | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |
| BR70 | The replacement changes no batch. A lot with "Tanpa batch supplier" keeps the internal number, and the Incoming keeps it for a later "Tidak ada batch" (BR61) | ASSUMPTION; follows BR57, I19 | service | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |
| BR71 | The replacement needs no reason. Riwayat shows the old and the new number and date, the account, and the time. The permission is that of BR46 | user 2026-12-22 (with history); BR45, BR46 | service, page | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |
| BR72 | Cek Kuantitas and Koreksi Hitung take the actual contents of a box ("Isi Aktual per Box"), never the missing or extra pcs. The row shows its Selisih at once. The column Issue shows Jumlah isi (what its boxes hold) and "Selisih lot" (every difference of the lot). A row of Issue holds less than Isi per Box, also 0. A row of "Box isi lebih" holds more. A KG lot keeps its weights | user 2026-12-24 ("jumlah isi = actual isi box jadi nanti ada muncul selisihnya langsung") | form | implemented (docs/plans/2026-12-24-qc-count-actual-content.md) |

Example for BR38: QC sends 997 and 970 arrive. The warehouse gets 970, and 27 wait in "Siap Diserahkan" again.

Example for BR17: 1.000 received, reject 10 and 5, samples 15. Good is 985. Total Good is 970 and Total Reject is 30. Together they are 1.000.
`Good − Total Reject` would subtract the 15 rejected units twice, because Good is already without them.

## Rules that this change replaces

| Rule | Change |
|---|---|
| S2 BR2, BR10 | "Jumlah box dibuka" is computed, not typed. Fewer boxes than the minimum are refused, and the reason field goes away (BR1) |
| S2 BR39 | A Hold is no longer forced at or above Re (BR12) |
| S2 BR53 | A Hold ends without a signed BA file. The file is optional, and "Cek lagi" is a new way on (BR13, BR34) |
| S2 BR45 | The photo is optional (BR10) |
| S2 BR54, BR55 | The samples move from the quality check to the final decision (BR16) |
| S3 BR7, BR8 | The SPK goes away (BR25) |
| S3 BR17, BR19 | The stock moves at the receipt, not at the save. A reversal also works before the receipt (BR37–BR40) |
| S3 BR13, BR15 | A lot of the new flow goes out with its final decision. The `Penyerahan` screen keeps the history, the reversal, and lots without a destination |
| arrival-document BR3, BR4 | Terima Fisik needs the Packing List file and the Surat Jalan (BR24) |
| S2 ui.md D5 | "Buang perubahan?" goes away, because the entries stay (BR21) |
| BR10 (this module), S2 BR45 | A quality Hold needs a photo on each baris cacat (BR50) |
| BR10 (this module) photo cap | A decision has at most 5 photos, not 30 (BR53) |
| lot-inspection BR51, BR7 (this module) | A new BA number has the form of FRM-QC-11, not `BAH-` or `BAK-YYYYMM-00001` (BR48) |
| BR47 (this module), "not on a box line" | The batch is typed on each box line, and the lines with one batch form the lot (BR54). The lot keeps one batch |
| BR42 (this module), "No choice says that the supplier gave none" | "Tidak ada batch" gives an internal batch number (BR56–BR61). The batch stays optional |
| ui.md "Terima Fisik dialog", "Tambah batch" | Goes; the batch is on each box line (BR54) |
| AC51, "only \"Batch supplier\" is a field" | An open lot without a batch also has "Tidak ada batch" (BR61). A lot with a supplier batch has no checkbox. The read-only receipt, the permission, and the 403 assertions stay |
| AC52, "The dialog has no choice for a lot without a batch" | The dialog has "Tidak ada batch" for that lot (BR61). The 100-character, the save, and the "Batch supplier wajib diisi" assertions stay |
| AC26, "the lot keeps both lines" | The two lines of one batch form one lot; two batches form two lots (BR54). The total rule stays |
| BR24, "the SJ number, date, and at least one SJ file are required" | The number and the date: not with "Tidak ada nomor SJ" (BR63–BR65). The file and the Packing List stay required (BR66) |
| BR41, "Only the supplier batch of each lot can change" and "the Surat Jalan stay as received" | An internal SJ number can become the real one, with its date (BR68, BR69). The rest stays as text |
| BR57, "Its field shows … while at least one line has "Tidak ada batch"" | It shows also with "Tidak ada nomor SJ" (BR64) |
| AC32, "refused and names the SJ number, date, and file" | Stays for a receive without the mark. AC89 covers the mark |
| AC51, "the Surat Jalan … show as text, and only "Batch supplier" is a field" | Stays for an Incoming with a real SJ number. AC96 covers the internal number |
| AC56, "When no lot is open, the page has no "Ubah Terima Fisik"" | Stays for a real SJ number. With an internal one, AC99 covers it |
| AC78, the field label "Nomor tanpa batch" | The label is "Nomor internal" (BR64) |
| AB16, "a Surat Jalan field" answers 422 | Stays for a field at the root of the request. The new object `sj` has its own rules (AB34). A quantity, a box line, or an item still answers 422 |

## Acceptance criteria

The lot is BOX PARFUM, 1.000 Pcs received, 40 boxes of 25, n unit 80, Ac 7, Re 8, destination Gudang RM.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given 40 boxes, then Jumlah box dibuka is 8 and the form shows "√40 + 1 = 8 box" as text, without a field | Cek Kuantitas | shared test, FE UI test |
| AC2 | BR2, BR3, BR72 | Given 1 box of 25 with the actual contents 23, then its Good is 23, Hasil hitung is 998, and Reject kuantitas is 2 | Cek Kuantitas | shared test, FE UI test |
| AC3 | BR4 | Given the count of AC2 without an outcome, then the save is refused. A count of 1.000 needs none | Cek Kuantitas | API test, FE UI test |
| AC4 | BR5 | Given AC2 with Cek ulang, then Gudang QC still holds HOLD 1.000 and the lot can be counted. A fourth Cek ulang is refused | Cek Kuantitas | API test |
| AC5 | BR6 | Given AC2 with Release, then HOLD is 998, PO Open rises by 2, and the Laporan Kuantitas shows 2 missing | Incoming | API test, FE UI test |
| AC6 | BR7 | Given AC2 with Hold, then HOLD is 1.000 and the lot has a BA number. A Release of the same 998 without a reason is refused. With a reason and no BA file it is saved | Incoming | API test |
| AC7 | BR8, BR9 | Given the lot of AC5, then the form shows 80 units from 8 boxes. Total Reject 3 gives Good 77 | Cek Kualitas | FE UI test |
| AC8 | BR10 | Given Total Reject 3 and a line without a reason, then the save is refused at that field. A line without a photo is accepted for Cek ulang and Release; a Hold needs one (BR50, change 2026-12-19) | Cek Kualitas | API test, FE UI test |
| AC9 | BR11 | Given Total Reject 3 and lines of 1 and 1, then the save is refused with "Jumlah baris 2 dari 3". Lines of 2 and 1 are accepted | Cek Kualitas | API test, FE UI test |
| AC10 | BR12 | Given 3 rejects with Cek ulang, then no stock moves and the lot can be checked again. A fourth Cek ulang is refused | Cek Kualitas | API test |
| AC11 | BR12 | Given 9 rejects and Release without a reason, then it is refused. With a reason it is saved, and the Laporan Kualitas shows the reason | Cek Kualitas | API test, FE UI test |
| AC12 | BR13 | Given a Hold with 9 rejects and no BA file, then a Release with a reason and 91 sorted defects give Reject kualitas 100 | Cek Kualitas | API test |
| AC13 | BR13 | Given that Hold, when QC rejects the whole lot, then REJECT is 998 and nothing goes to Gudang RM | Cek Kualitas | API test |
| AC14 | BR14 | Given a Release with 3 rejects, then Gudang QC holds HOLD 998 and the lot shows "Menunggu keputusan rilis" (BR36) | Incoming | API test |
| AC15 | BR15 | Given AC14, then Card 1 shows Good 995, Reject kuantitas 2, and Reject kualitas 3, without an input | Keputusan Akhir | FE UI test |
| AC16 | BR16, BR17 | Given samples QC 5, an added line for Prodev of 10, and one more line of 2, then Total Good is 978 and Total Reject is 22 | Keputusan Akhir | shared test, FE UI test |
| AC17 | BR18 | Given samples of 996, then the save is refused with "Paling banyak 995 Pcs" | Keputusan Akhir | API test, FE UI test |
| AC18 | BR19 | Given AC16 is saved, then Gudang QC holds REJECT 3 and GOOD 978 that waits for Gudang RM, and one `Penyerahan` of 978 and three Goods Issues exist | Keputusan Akhir | API test |
| AC19 | BR19 | Given a destination that is archived, when QC saves AC16, then it is refused and no stock moves | Keputusan Akhir | API test |
| AC20 | BR19 | Given samples of 995, then the save makes no `Penyerahan` | Keputusan Akhir | API test |
| AC21 | BR20 | Given AC18, then "Tindak Lanjut REJECT" of the PO shows 3, not 22 | PO detail | API test |
| AC22 | BR21 | Given a half-filled form, when QC closes it or reloads the page, then the entries and photos are there when it opens again | all three | FE UI test |
| AC23 | BR21 | Given a saved form, or "Mulai dari awal", then the next open is empty. Another account on the device does not see the entries | all three | FE UI test |
| AC24 | BR19 | Given a surplus of 10 (1.010 counted) and 3 rejects, then Good is 1.007 | Keputusan Akhir | shared test, API test |
| AC25 | BR13 | Given an older lot with GOOD 600 and a held rest of 400, when QC rejects the rest without lines, then it is refused. With Release and 400 sorted defects, the final decision gives REJECT 400 | Cek Kualitas | API test, FE UI test |
| AC26 | BR22 | Given 10 boxes of 200 and 11 boxes of 100 on the Packing List, then Jumlah diterima is 3.100 and the lot keeps both lines. A request with another total is refused | Terima Fisik | shared test, API test, FE UI test |
| AC27 | BR22 | Given a second item without boxes, then the save is refused at that item. With "Item ini tidak datang" it is saved without that item | Terima Fisik | FE UI test |
| AC28 | BR23, BR1 | Given the lot of AC26, then Cek Kuantitas shows both lines as text and Jumlah box dibuka 6, from √21 + 1. QC can save without typing | Cek Kuantitas | FE UI test |
| AC29 | BR23, BR3 | Given the lot of AC26, when QC presses "Jumlah box berbeda" and enters 9 boxes of 200, then Good is 2.900 and Reject is 200. The form still shows 10 boxes of the Packing List | Cek Kuantitas | FE UI test |
| AC30 | BR1 | Given the lot of AC26 with 8 boxes in "Reject", then Jumlah box dibuka is 8, and the count stores 8 with a minimum of 6. Without those boxes it is 6 again | Cek Kuantitas | shared test, API test, FE UI test |
| AC31 | BR23 | Given a lot without box lines, when QC opens Cek Kuantitas, then the fields show and are empty. Jumlah box dibuka appears after the boxes are filled | Cek Kuantitas | FE UI test |
| AC32 | BR24 | Given an arrival with a Packing List file and no Surat Jalan, then the receive is refused and names the SJ number, date, and file. With the three, the lot is HOLD in Gudang QC | Terima Fisik | API test, FE UI test |
| AC33 | BR24 | Given an arrival with only a Surat Jalan file, then the receive is refused with "File Packing List wajib dilampirkan". With a new Packing List file it is saved | Terima Fisik | API test, FE UI test |
| AC34 | BR25 | Given a received lot before its count, then Cek Kuantitas and Cek Kualitas show no "Unduh SPK", and the lot has no "Dokumen" menu. After a released count the menu has the Laporan Kuantitas | Incoming | FE UI test |
| AC35 | BR26 | Given AC16 with another RM warehouse chosen, then that warehouse gets 978 and the lot shows it. Without a stored or chosen warehouse the form asks for one | Keputusan Akhir | API test, FE UI test |
| AC36 | BR1 | Given a received lot of 100 boxes of 300, then the lot table shows "100 box @ 300" and "11 dari 100 box" before the count. After the count it shows the number of the count | Incoming | FE UI test |
| AC37 | BR27 | Given a lot with one held check, then the tabs are "Cek 1 · Hold" and "Tindak Lanjut". After "Cek lagi" the last tab is "Cek 2 · Sekarang". "Cek 1" shows its Good, Reject, time, user, and BA without a save button. The entries of "Cek 2" stay | Cek Kuantitas, Cek Kualitas | FE UI test |
| AC38 | BR28 | Given a received lot without a check, then its row shows "Cek Kuantitas" and "Cek Kualitas". A quality Release before the count is stored and moves no stock. "Keputusan Akhir" shows only after both are released; a request for it before the count is refused | Incoming detail | FE UI test, API test |
| AC39 | BR29 | Given 5.952 Pcs sent, when QC types Isi per Box 200, then Jumlah Box is 29 and a new line shows 1 box of 152. With Jumlah Box typed as 10, it stays 10 and the line of the rest goes | Terima Fisik | FE logic test, FE UI test |
| AC40 | BR31 | Given 12 boxes of 1.000, then 5 are opened and Good shows 5. When QC types 4 in Good, then Issue has 1 box and waits for its pcs. With the actual contents 998 the lot has Good 11.998. With 6 in Good, the save is refused: "Paling banyak 5 box dibuka" | Cek Kuantitas | FE logic test, FE UI test |
| AC41 | BR32 | Given Cek 1 with 1 box of 25 that holds 23 and Cek ulang, then Cek 2 opens with 1 box and 23. When QC changes it to 1 box and 20, then the lot has Issue 5, not 7 | Cek Kuantitas, Cek Kualitas | FE logic test, FE UI test |
| AC42 | BR33 | Given a lot of 1.000 with 8 opened boxes, then the card shows 80 to check, 10 per box, accepted at 0–7, and held from 8. With Total Issue 3 the second card shows 80 − 3 = 77 | Cek Kualitas | FE UI test |
| AC43 | BR7, BR13, BR35 | Given AC2 or 9 rejects of 80, when QC presses Hold, then the dialog closes and the row shows "Hold", "Unduh BA", and "Tindak Lanjut Hold". A Release there without a reason is refused; with one it is saved without a BA file | Cek Kuantitas, Cek Kualitas | API test, FE UI test |
| AC44 | BR34 | Given a quality Hold with 9 rejects, when QC starts "Cek lagi" and releases with 2, then the final decision has Reject kualitas 2, not 11. A quantity Hold takes a new Cek ulang, Hold, or Release in "Cek 2" | Cek Kuantitas, Cek Kualitas | API test, FE UI test |
| AC45 | BR36 | Given a held lot, or a lot that both checks released, then Penyerahan shows it with "Menunggu keputusan rilis". Kepala QC presses "Putuskan" and gets the dialog of that step. QC staff without the key has no "Putuskan" and no "Keputusan Akhir", and can start "Cek lagi" | Penyerahan, Incoming | API test, FE UI test |
| AC46 | BR37, BR38 | Given 978 sent to Gudang RM, then Gudang RM holds 0 and the document waits. When the warehouse presses "Terima" with 978, then Gudang RM holds 978, Gudang QC holds GOOD 0, and the document names the receiver | Penyerahan | API test, FE UI test |
| AC47 | BR38 | Given 997 sent, when the warehouse types 970 without a reason, then it is refused. With a reason Gudang RM gets 970, and "Siap Diserahkan" shows the lot with 27 | Penyerahan | API test, FE UI test |
| AC48 | BR38 | Given 10 sent, when the warehouse types 0 with a reason, then the document is "Ditolak gudang", no stock moves, and QC can send 10 again | Penyerahan | API test, FE UI test |
| AC49 | BR40 | Given a document that waits, when Kepala QC reverses it, then it is "Dibatalkan", the goods are free, and the warehouse cannot receive it | Penyerahan | API test, FE UI test |
| AC50 | BR37 | Given a document that waits, when QC corrects the decision of its lot, then it is refused with the number of the document | Incoming | API test |
| AC51 | BR41, BR46 | Given BOX PARFUM received with its Surat Jalan, 40 boxes of 25, and no batch, when the warehouse opens "Ubah Terima Fisik", then the Surat Jalan, the files, the boxes, and 1.000 Pcs show as text, and only "Batch supplier" is a field. An account without `qc:incoming:receive` sees no "Ubah Terima Fisik", and a direct call gets 403 | Incoming | FE UI test, API test |
| AC52 | BR42 | Given the lot without a batch, when the warehouse types 101 characters, then it is refused at the field with "Batch supplier maksimal 100 karakter". With "B-2412" it is saved. The dialog has no choice for a lot without a batch. When the warehouse empties "B-2412" again, the save is refused at the field with "Batch supplier wajib diisi" | Incoming | FE UI test, API test |
| AC53 | BR43 | Given the lot released by both checks and without a batch, when Kepala QC opens "Keputusan Akhir", then a warning `Alert` names the lot code and "Ubah Terima Fisik", and "Simpan" is off. A direct request of the same final decision answers 422 `QC_SUPPLIER_BATCH_REQUIRED`, and no stock moves. After the warehouse enters "B-2412", the save passes | Keputusan Akhir | FE UI test, API test |
| AC54 | BR43 | Given two lots of one Incoming, "B-2411" and one without a batch, both released by both checks, when Kepala QC saves the final decision of the first, then it passes. The second is still refused | Keputusan Akhir | API test |
| AC55 | BR45 | Given the batch "B-2411", when the warehouse changes it to "B-2412", then no reason is asked, and the lot history shows "B-2411 → B-2412" with the account and the time | Incoming | API test, FE UI test |
| AC56 | BR44 | Given two lots of one Incoming, one with a saved final decision and "B-2411", and one open, when the warehouse opens "Ubah Terima Fisik", then the decided lot shows "B-2411" as text beside its status badge "RELEASE", and a direct change of it answers 400. Nothing changes. A lot rejected whole acts the same. When no lot is open, the page has no "Ubah Terima Fisik" | Incoming | API test, FE UI test |
| AC57 | BR47 | Given BOX PARFUM in two lots, "B-2411" and no batch, when the warehouse sets the second lot to "B-2411", then it is refused with "Item PO dan batch supplier tidak boleh duplikat". Given two lots "B-2411" and "B-2412", when the warehouse swaps them in one save, then both are saved with two history rows | Incoming | API test |
| AC58 | BR44 | Given a lot in the QC warehouse (`stock_place` QC_WAREHOUSE) with a destination, whose batch changed from "B-2411" to "B-2412" before the final decision, when Kepala QC saves it with a Total Good above 0, then the `Penyerahan` of the lot shows "B-2412" | Keputusan Akhir, Penyerahan | API test |
| AC59 | BR43 | Given a lot counted and held by the quality check, without a batch, when Kepala QC opens "Tindak Lanjut Hold", then "Tolak seluruh lot" is off and the warning `Alert` names the lot code and "Ubah Terima Fisik". A direct `REJECT_LOT` request answers 422 `QC_SUPPLIER_BATCH_REQUIRED`, and no stock moves. With the batch "B-2412" it is saved | Tindak Lanjut Hold | FE UI test, API test |
| AC60 | BR48 | Given no quality Hold on 19 December 2026 (WIB), when QC saves a Hold of a lot, then its BA number is `BA-QC-KUA-26-12-19-001`. The next quality Hold of that day gets `BA-QC-KUA-26-12-19-002` | Cek Kualitas, BA print | API test |
| AC61 | BR48 | Given `BA-QC-KUA-26-12-19-001` today, when QC saves a quantity Hold, then its number is `BA-QC-KTS-26-12-19-001` | Cek Kuantitas, BA print | API test |
| AC62 | BR48 | Given the last quality Hold `BA-QC-KUA-26-12-19-002`, when QC saves a quality Hold on 20 December 2026 (WIB), then its number is `BA-QC-KUA-26-12-20-001` | Cek Kualitas | API test |
| AC63 | BR48 | Given `BA-QC-KUA-26-12-19-999`, when QC saves the next quality Hold of that day, then its number is `BA-QC-KUA-26-12-19-1000` | – | API test |
| AC64 | BR49 | Given a decision with `BAH-202612-00001`, when QC saves a new quality Hold, then the old decision keeps `BAH-202612-00001`, and its BA print shows it | Riwayat, BA print | API test |
| AC65 | BR50 | Given Total Reject 10 in two baris cacat, the second without a photo, when QC chooses Hold, then the second line shows an error at its photo and nothing is sent. A direct request answers 422 `QC_HOLD_PHOTO_REQUIRED` at `decision_items.0.defects.1.photos`; no decision and no BA number are saved | Cek Kualitas | FE UI test, shared test, API test |
| AC66 | BR50 | Given the first check of a lot with Total Reject 5 in two lines (3 and 2), the second without a photo, when QC chooses Cek ulang, then it is saved. In a second case with the same lines, when QC chooses Release (5 is below Re 8, so no reason is asked), then it is saved | Cek Kualitas | API test |
| AC67 | BR50 | Given a corrected Hold whose baris cacat keeps only its earlier photo, when QC saves the new Hold, then it is saved | Cek Kualitas | API test |
| AC68 | BR51 | Given the quality check with Total Reject above 0, when QC sees a baris cacat, then its photo part shows no "opsional" text | Cek Kualitas | FE UI test |
| AC69 | BR52 | Given a quality Hold with 3 photos, when QC prints its BA, then the page sends one link request and prints 3 photos in "III. Dokumentasi" | BA print | FE logic test (exact call list), API test |
| AC70 | BR52 | Given an account without the PO category `read` key, or a Hold of another Incoming, when it asks the photo links, then it gets 403, or 404, and no link | – | API test |
| AC71 | BR53 | Given a check with 5 photos in the baris cacat of one test, when QC adds a sixth photo to that test, then the form refuses it with "Paling banyak 5 foto per uji" (special-test BR10). A direct request with 6 photos in several lines answers 422 `QC_DEFECT_PHOTO_LIMIT`; 6 photos in one line answer 422 `VALIDATION_ERROR` at that line, as before. Nothing is saved | Cek Kualitas | FE UI test, shared test, API test |
| AC72 | BR53 | Given a Hold with 6 baris cacat, each with one photo, when QC saves it, then it is refused as AC71 | Cek Kualitas | API test |
| AC73 | BR52 | Given a held rest whose BA prints the 2 photos of the first decision, when QC prints its BA, then the page sends one link request for the first decision and prints those 2 photos | BA print | FE logic test, API test |
| AC74 | BR48 | Given a Hold saved on 19 December 2026 (WIB), then the date in its BA number equals its check date (`occurred_on`), also when the save waits for a lock past midnight | – | API test |

Change 2026-12-21: the item is BOX PARFUM, 1.000 Pcs sent, Isi per Box 25, from a PO whose supplier has source `IMPORT`, with Tanggal
terima 21/12/2026. No internal number of December 2026 is stored unless the example says so.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC75 | BR54 | Given the lines 20 box @ 25 with "B-2411" and 20 box @ 25 with "B-2412", when the warehouse saves, then the Incoming has two lots of 500 Pcs, each with one box line and its batch. The form has no "Tambah batch" | Terima Fisik | shared test, API test, FE UI test |
| AC76 | BR54 | Given the lines 10 box @ 25 "B-2411", 10 box @ 25 "B-2412", and 20 box @ 25 "B-2411", then the lot "B-2411" has 750 Pcs with two box lines (10 and 20 boxes), and the lot "B-2412" has 250 Pcs. Jumlah diterima is 1.000 Pcs | Terima Fisik | FE logic test, API test |
| AC77 | BR54, BR55 | Given two lines of 20 box @ 25 without a batch and without "Tidak ada batch", then the save passes with one lot of 1.000 Pcs without a batch, and its final decision is still refused (BR43) | Terima Fisik | FE logic test, API test |
| AC78 | BR56, BR57, BR58 | Given no internal number of `SJ-2612-IMP-` stored, when the warehouse checks "Tidak ada batch" on a line, then the field "Nomor tanpa batch" shows once with "SJ-2612-IMP-001", and the line shows "SJ-2612-IMP-001" as text. A checked line of a second item shows the same number | Terima Fisik | API test, FE UI test |
| AC79 | BR58 | Given `SJ-2612-LCL-004` as the highest stored LCL number of December 2026, then a PO of a `LOCAL` supplier gets "SJ-2612-LCL-005". With Tanggal terima 02/01/2027 it gets "SJ-2701-LCL-001" | Terima Fisik | API test |
| AC80 | BR59 | Given "SJ-2612-IMP-001" stored as the internal number of another Incoming, when the warehouse types it and saves, then the save is refused at the field with "Nomor SJ-2612-IMP-001 sudah dipakai", the field shows "SJ-2612-IMP-002", and no lot and no stock exist | Terima Fisik | API test, FE UI test |
| AC81 | BR59 | Given two sessions that both show "SJ-2612-IMP-001" for two Incomings of two POs of `IMPORT` suppliers, when both save at the same time, then one Incoming gets the number, and the other is refused with `QC_INTERNAL_BATCH_TAKEN`; its next suggestion is "SJ-2612-IMP-002". The same holds for a receive and an "Ubah Terima Fisik" save of another Incoming with the same number | Terima Fisik, Ubah Terima Fisik | API test |
| AC82 | BR57 | Given the suggestion "SJ-2612-IMP-001", when the warehouse changes it to "SJ-2612-IMP-GDG1" and saves, then the checked lines form a lot with "SJ-2612-IMP-GDG1" and the mark. A value of 101 characters is refused at the field with "Batch supplier maksimal 100 karakter" | Terima Fisik | API test, FE UI test |
| AC83 | BR60 | Given the save of AC78, then the Incoming detail shows "SJ-2612-IMP-001" with "Tanpa batch supplier" in the cell "Lot / Batch", and the final decision of the lot is not stopped by BR43 | Incoming, Keputusan Akhir | API test, FE UI test |
| AC84 | BR61 | Given an open lot without a batch of an Incoming received on 18/12/2026 without an internal number, and "SJ-2612-IMP-001" stored on another Incoming, when the warehouse checks "Tidak ada batch" in "Ubah Terima Fisik" and saves, then the lot has "SJ-2612-IMP-002" with the mark, and the history shows "- → SJ-2612-IMP-002" | Ubah Terima Fisik | API test, FE UI test |
| AC85 | BR61 | Given an Incoming whose lot A stores "SJ-2612-IMP-001" and whose open lot B of another item has no batch, when the warehouse checks "Tidak ada batch" on lot B, then lot B shows "SJ-2612-IMP-001" as text and gets it at the save; no new number is made | Ubah Terima Fisik | API test, FE UI test |
| AC86 | BR62, BR44 | Given an open lot with "SJ-2612-IMP-001" and the mark, when the warehouse types "B-2413" and saves, then the mark goes and the history shows "SJ-2612-IMP-001 → B-2413". After the final decision of the lot, a change is refused with `QC_STATE_INVALID` | Ubah Terima Fisik | API test |
| AC87 | BR56, BR57 | Given a direct receive request with a row that has both `supplier_batch` "B-2411" and `supplier_batch_absent` true, or a root `internal_batch_number` "SJ-2612-IMP-001" and a row with its own `internal_batch_number` "SJ-2612-IMP-002", then it is refused with 422 at that row and nothing is saved | – | API test |
| AC88 | BR54 | Given 6 items with 17 batches each (102 lots), when the warehouse presses "Terima ke Gudang QC", then the form refuses before the send with "Maksimal 100 lot per Terima Fisik". With 100 lots it sends | Terima Fisik | FE logic test, FE UI test |

Change 2026-12-22: the item is BOX PARFUM, 1.000 Pcs sent, from a PO whose supplier has source `IMPORT`. Tanggal terima is 22/12/2026, and the
highest stored `SJ-2612-IMP-` number is 004. The Packing List file is there, and no SJ data is stored.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC89 | BR63, BR64, BR65, BR66 | Given the box lines with the batch "B-2411", when the warehouse checks "Tidak ada nomor SJ" and saves with an SJ file, then the Incoming has the SJ number "SJ-2612-IMP-005" and the SJ date 22/12/2026, and the lot "B-2411" is HOLD in Gudang QC | Terima Fisik | API test, FE UI test |
| AC102 | BR66 | Given "Tidak ada nomor SJ" checked, a Packing List file, and no Surat Jalan file, when the warehouse saves, then the form refuses it with "File Surat Jalan wajib diunggah". A direct request answers `QC_SJ_REQUIRED` with "File Surat Jalan wajib dilampirkan", and nothing is saved | Terima Fisik | API test, FE UI test |
| AC90 | BR64 | Given "Tidak ada nomor SJ" checked, when the warehouse also checks "Tidak ada batch" on a line, then one number field shows with "SJ-2612-IMP-005". After the save, the SJ number and the batch of the lot are both "SJ-2612-IMP-005", and the next suggestion of the head is "SJ-2612-IMP-006" | Terima Fisik | API test, FE UI test |
| AC91 | BR66 | Given "Tidak ada nomor SJ" checked and no Packing List file, when the warehouse saves, then the form refuses it with "File Packing List wajib diunggah". A direct request answers `QC_PACKING_LIST_REQUIRED` with "File Packing List wajib dilampirkan", and nothing is saved | Terima Fisik | API test, FE logic test |
| AC92 | BR63 | Given an Incoming that stores the SJ number "SJ-01" from PO Tracking, when the warehouse opens `Terima Fisik`, then "Tidak ada nomor SJ" is not there | Terima Fisik | FE UI test |
| AC93 | BR64 | Given "Tidak ada nomor SJ" checked and the number field with "SJ-2612-IMP-004", which another Incoming stores, when the warehouse saves, then it is refused at the field with "Nomor SJ-2612-IMP-004 sudah dipakai", and the field gets "SJ-2612-IMP-005" | Terima Fisik | API test, FE UI test |
| AC94 | BR65 | Given an Incoming that stores the SJ date 20/12/2026 and no SJ number, when the warehouse saves with the check, then the SJ date stays 20/12/2026 | Terima Fisik | API test, FE UI test |
| AC95 | BR67 | Given the Incoming of AC89, then the list, the detail, the PO coverage, "Ubah Terima Fisik", Goods Issue, the shipment form of PO Tracking, the arrival print, and the lot documents show "SJ-2612-IMP-005" with "Nomor internal". After the replacement of AC96 they show the real number without the mark. An Incoming with "SJ-01" shows no mark, also when its internal number is "SJ-01" | Incoming, Goods Issue, prints | API test, FE UI test, FE logic test |
| AC96 | BR68, BR71 | Given the Incoming of AC89 with one open lot, when the warehouse enters "SJ/XII/778" and 21/12/2026 in "Ubah Terima Fisik" and saves, then the Incoming shows them without the mark, and Riwayat shows "SJ-2612-IMP-005 (22/12/2026) → SJ/XII/778 (21/12/2026)" with the account and the time | Ubah Terima Fisik | API test, FE UI test |
| AC97 | BR68, BR69 | Given the Incoming of AC89, when the warehouse enters a number without a date, the number "SJ-2612-IMP-005", or the date 23/12/2026, then each is refused at its field, and nothing is saved | Ubah Terima Fisik | API test, FE logic test |
| AC98 | BR69 | Given the Incoming of AC96 with the real number, when the warehouse opens "Ubah Terima Fisik" again, then the Surat Jalan shows as text, and a direct change of it is refused | Ubah Terima Fisik | API test, FE UI test |
| AC99 | BR68, BR44 | Given the Incoming of AC89 with every lot decided, when the warehouse opens "Ubah Terima Fisik", then every batch shows as text, and the real SJ number and date can be saved. After the save the page has no "Ubah Terima Fisik". An Incoming whose whole receipt was corrected (`CANCELLED`) has no "Ubah Terima Fisik", and a direct replacement answers `QC_STATE_INVALID`. A direct batch change of a decided lot is still refused with `QC_STATE_INVALID` | Ubah Terima Fisik | API test, FE UI test |
| AC100 | BR70 | Given the Incoming of AC90, when the warehouse replaces only the SJ number, then the lot keeps "SJ-2612-IMP-005" with "Tanpa batch supplier" | Ubah Terima Fisik | API test |
| AC101 | BR68, BR45 | Given the Incoming of AC90, when the warehouse enters the real SJ number, its date, and the batch "B-2411" in one save, then all are saved. When one of them is refused, nothing is saved | Ubah Terima Fisik | API test |
| AC103 | BR72 | Given a lot of 1.000 in 40 box @ 25, when QC enters 1 box with 23 in Issue, then the row shows "Selisih −2 Pcs", Issue shows Jumlah isi 23 and Selisih lot −2, and the request holds the contents 23 | Cek Kuantitas | FE logic test, FE UI test |
| AC104 | BR72 | Given the lot of AC103, when QC enters 27 in "Box isi lebih", then the row shows "Selisih +2 Pcs" and the save is possible. With 25 or more in Issue, or 25 or less in "Box isi lebih", the row shows an error and nothing is sent. With 0 in Issue the box is empty, and the Selisih is −25 | Cek Kuantitas | FE logic test, FE UI test |
| AC105 | BR72 | Given a draft from before this change with 1 box of 25 that misses 2, when QC opens the lot, then the field shows 23 | Cek Kuantitas | FE logic test |

QA scope: report needed: black box AC1–AC59, white box BR1–BR47.

Change 2026-12-19 (BA number and defect photos): report `docs/qa/2026-12-19-qc-ba-number-photos.md`: black box AC60–AC74 and
AB23–AB26, white box BR48–BR53, plus the re-run rows of the plan note N8. AC1–AC59 and BR1–BR47 keep the evidence of
`docs/qa/2026-12-19-qc-supplier-batch.md` at `ccfb0a603`, except the re-run rows.

Change 2026-12-21 (batch per box line): report needed: black box AC75–AC88 and AB27–AB31, white box BR54–BR62, plus the re-run of
AC26, AC27, AC51, AC52, AC57 with the assertions of "Rules that this change replaces" (their form changes).

Change 2026-12-22 (goods without a Surat Jalan number): report needed: black box AC89–AC101 and AB32–AB36, white box BR63–BR71, plus the re-run
of AC32, AC51, AC75–AC88.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Own totals | The final decision sends `good_qty` or `reject_qty` | 422; the server computes them | S10, BR18 | API test | implemented |
| AB2 | Double submit | The same final decision twice, or in parallel | One decision, one `Penyerahan`, one stock posting | S11 | API test | implemented |
| AB3 | Skipped step | A final decision without a quality Release or before the count, or "Tolak seluruh lot" before the count | Refused | BR14, BR28 | API test | implemented |
| AB4 | Cross-scope | An account without the PO category key saves a check or a final decision | 403 | S05 | API test | implemented |
| AB5 | Fourth check in parallel | Two Cek ulang at the limit run at the same time | One is saved, one is refused | D12–D14 | API test | implemented |
| AB6 | Wrong warehouse | The final decision names an unknown, archived, or QC warehouse, or an FG warehouse without a paired FG | 422; no stock moves | BR26 | API test | implemented |
| AB7 | Mismatched lines | A direct request sends lines that differ from its Total Reject | 422 | BR11 | API test | implemented |
| AB8 | Goods leave before the decision | A Goods Issue takes the undecided goods of an older lot after its quality Release | Refused; no stock moves | BR14 | API test | implemented |
| AB9 | Boxes that do not add up | A direct request sends boxes with another total than `received_qty`, or replays its key with other boxes | 422; 409 `IDEMPOTENCY_CONFLICT` | S10, S11, BR22 | API test | implemented |
| AB10 | Own number of opened boxes | A direct request opens 5 or 7 of 21 boxes, also with a typed reason | 422; no count | BR1 | API test | implemented |
| AB11 | Replay with another file | The key of a saved receive comes again with a file of another type | 409 `IDEMPOTENCY_CONFLICT` | S11, BR24 | API test | implemented |
| AB12 | Release without Kepala QC | An account with `qc:incoming:decide` and `count` only sends a final decision, a Release of a held lot, or "Tolak seluruh lot" | 403; nothing is stored | S01, BR36 | API test | implemented |
| AB13 | Own goods | The person who released the lot or sent the document receives it | 409 `QC_RECEIVER_INVALID`; no stock moves | S14, BR39 | API test | implemented |
| AB14 | Another warehouse | Staff of another warehouse open, list, or receive the document | 403 on the detail, not listed, 404 on the receipt | S05, BR39 | API test | implemented |
| AB15 | Double receipt | Two receipts, or a receipt and a reversal, at the same time; the same request twice | One posting; the other is refused or replays | S11, D14 | API test | implemented |
| AB16 | Hidden fields | A direct request of "Ubah Terima Fisik" sends a quantity, a box line, an item, or a Surat Jalan field | 422; nothing changes | S10, BR41 | API test | implemented |
| AB17 | Change after the decision | A batch change after the final decision of the lot, or after "Tolak seluruh lot" | 400 `QC_STATE_INVALID`; nothing changes | BR44 | API test | implemented |
| AB18 | Lost update | Two changes of one lot, or two lots of one item set to the same batch, at the same time | One is saved; the other gets 409 `STALE_VERSION` or 400 `QC_SUPPLIER_BATCH_DUPLICATE` at its line | D12–D14, BR47 | API test | implemented |
| AB19 | Cross-scope | An account without the PO category `read` or `receive` key changes a batch | 403 | S05, BR46 | API test | implemented |
| AB20 | Gate bypass | A direct final decision or "Tolak seluruh lot" of a lot without a batch | 422; no stock moves | BR43 | API test | implemented |
| AB21 | Double submit | The same batch request twice at the same time, with one key. The same key and body sent to another Incoming, or by another account | One change and one history row; the second answer is the replay of the first, not a 409. Another path or account does not get the replay: 409 `IDEMPOTENCY_CONFLICT`, or its own result for another account | S11, BR45 | API test | implemented |
| AB22 | Bad text | A batch with a NUL character, or a body over 2 MiB | 422 at the field; 413 before the parse | S06, H02 | API test | implemented |
| AB23 | Photo bypass | A direct Hold request with a baris cacat without a photo | 422; no decision, no BA number | BR50, S10 | API test | implemented |
| AB24 | Cross-scope | Ask the photo links of a Hold of another Incoming, or without the PO category `read` key | 404 or 403; no link | S05, BR52 | API test | implemented |
| AB25 | Number race | Two Holds of one type at the same time | Two numbers, each unique; one waits for the other | D14, BR48 | API test | implemented |
| AB26 | Replay across the change | A client resends, with the same key and body, a Hold without a photo or a check with 6 photos that the server saved before this change | The first answer replays; no 422 and no second decision | S11, FS12, BR50, BR53 | API test | implemented |
| AB27 | Taken number | A direct receive or batch change sends an internal number that another Incoming stores | Refused at the field; nothing is saved | BR59 | API test | implemented |
| AB28 | Number race | Two receives of two Incomings of two POs with the same internal number at the same time (AC81). Two Incomings of one PO with the same `expected_po_version` | One stores it; the other is refused with `QC_INTERNAL_BATCH_TAKEN` and a new suggestion. With one PO the version check comes first: the second gets 409 `STALE_VERSION`; the dialog then reads the Incoming again, and the next send uses the fresh PO version (ui.md) | D12, D14, BR59 | API test | implemented |
| AB29 | Forged mark | A direct request marks a row "Tidak ada batch" and also sends a batch, or sends two internal numbers for one Incoming | 422; nothing is saved | S10, BR56, BR57 | API test | implemented |
| AB30 | Cross-scope suggestion | An account without the PO category `read` and `receive` keys, or without `qc:incoming:receive`, asks the suggestion of an Incoming | 403; no number | S05, BR58 | API test | implemented |
| AB31 | Replay after the number is taken | A client resends a saved receive, with the same key and body, after another Incoming took the next number. The same key with another `internal_batch_number` or another mark | The first answer replays; no refusal and no second lot. Another number or mark answers 409 `IDEMPOTENCY_CONFLICT`. A request from before the change keeps its hash and replays | S11, BR59 | API test | implemented |
| AB32 | Forged mark | A direct receive marks "Tidak ada nomor SJ" and also sends an SJ number or an SJ date, or marks it for an Incoming that stores an SJ number | Refused at the field; nothing is saved | S10, BR63, BR65 | API test | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |
| AB33 | Number race | Two receives of two Incomings of different POs, one with "Tidak ada nomor SJ" and one with "Tidak ada batch", send the same internal number at the same time | One stores it; the other is refused with `QC_INTERNAL_BATCH_TAKEN`. Two Incomings of one PO: the second gets 409 `STALE_VERSION`, and `QC_INTERNAL_BATCH_TAKEN` on a retry with the fresh version (AB28) | D14, BR59, BR64 | API test | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |
| AB34 | Real number changed | A direct request of "Ubah Terima Fisik" changes an SJ number that is not internal, to hide which document came with the goods | Refused; nothing changes | S13, BR69 | API test | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |
| AB35 | Double or stale replacement | The same replacement is sent twice with one key; or two users replace the number at the same time with different values | The replay gives the first answer and one history row. The second user is refused as stale; the first number stays | S11, D12 | API test | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |
| AB36 | Cross-scope replacement | An account without `qc:incoming:receive`, or without the PO category `read` and `receive` keys, replaces the number | 403; nothing changes | S01, S05, BR71 | API test | implemented (docs/plans/2026-12-22-qc-auto-sj.md) |

## SOP decisions

| Topic | Decision | Rule |
|---|---|---|
| Outcomes | New values on the count and on the decision result, not new tables. The history, the BA, and the correction then work as they do | A08 |
| Final decision | Its own endpoint. The decision endpoint keeps the checks and the rejection of a whole lot | S10 |
| Transfer | The posting of `Penyerahan` moves to `qc/internal/`, and both services call it | A04 |
| Waiting goods | `allocated_good_qty` of the lot reserves them, and no new stock place. So every balance and the forecast column "Di QC" stay correct | D13 |
| Limit of 3 | Counted under the lot lock, from the stored checks that are not corrected | D14 |
| Entries that stay | IndexedDB in the browser, per account, lot, and form. It can hold photos; `localStorage` cannot. No token or key goes in it | FS02 |
| Boxes of the Packing List | Their own table and an optional request field. An old client and a replay of an old request keep working | S11 |
| Undo | Reverse the `Penyerahan`, received or not, and the samples, then correct the final decision, as today | S3 BR20 |
| Batch change (2026-12-19) | Its own endpoint on the lots of one Incoming. The receive endpoint stays a one-time receipt | S10, A08 |
| Lost update of a batch | Compare the batch that the dialog showed, not a `version`. Neither the lot nor the Incoming `version` changes, so an open count or decision of the lot stays valid | D12 |
| Lock of a batch change | Incoming, then the lots of the items by id: a part of the module order. No PO lock: no stock or coverage changes. The key is looked up again under the Incoming lock | D14, S11 |
| Same batch twice | Unique index on the item and the batch (NULL values are distinct), plus the service check for the field message. Two writes (clear, then set) let two lots swap batches. A violation of that index at the raw write maps to 400 `QC_SUPPLIER_BATCH_DUPLICATE`, never to a replay | D13, E02 |
| Batch history | Its own table, never deleted, with a forward-only migration. The detail reads the 20 newest rows per lot with one history query for all lots of the Incoming (`LATERAL` with `LIMIT 20` per lot, BE-SEC-01) | D11, D09 |
| Audit and key of a batch change | One `INCOMING_UPDATED` event per accepted request, `source_type` `QC_SUPPLIER_BATCH`, payload `kind: "SUPPLIER_BATCH"`, holds the key and the first answer. Scope per operation and account; the hash covers the path slug and the lines with their expected values. No new enum value, so an older build still parses it. The Incoming timeline leaves these events out: the lot history shows the change, and the stored answers do not grow | S11, H06, S22 |
| Sure refusals of a batch change | `STALE_VERSION`, `QC_STATE_INVALID`, `QC_SUPPLIER_BATCH_DUPLICATE`, and `QC_SUPPLIER_BATCH_UNCHANGED` come only after the replay check; the web treats them as refusals, not as an unknown result | FS12, E01 |
| Closed lot guard | Trigger `qc_lots_closed_batch_guard` refuses a batch change of a lot with `hold_qty` = 0; the service checks first for the message | D13 |
| Shape of the stored batch | CHECK `qc_lots_supplier_batch_check`: NULL, or 1 to 100 characters that start and end with a character that is not whitespace (I17) | D13, rules/data.md client text |
| Replay race of a batch change | Only a unique violation of the audit key (`idempotency_scope`, `idempotency_key`) makes a replay. Any other unique violation of this command propagates as an error. The other QC commands keep their rule | S11, E03 |
| Activity log of a batch change | The handler writes it after a first save, not after a replay | S02, A04 |
| Read scope of the batch | The batch and its history show to every holder of `qc:incoming:read` and the PO category `read`, as the rest of the detail | S05 |
| Batch field | One shared field schema for the receive and the batch request: trimmed, 1 to 100 characters, no NUL | H02, S06 |
| Dialog with lot lines | "Ubah Terima Fisik" mirrors the `Terima Fisik` dialog: a DS-F04 deviation (`ui.md` → Known deviations) | DS-F03, DS-F04 |
| Batch gate | In the final decision and `REJECT_LOT` services, under the lot lock. The client shows the `Alert` from `lots[].supplier_batch`, and treats 422 `QC_SUPPLIER_BATCH_REQUIRED` as a sure refusal after the replay check | S10, FS12 |
| BA number (2026-12-19) | One generator for the QC numbers; the BA heads get a daily form per type, from the business date that the caller stored on the check. The advisory lock of the head serializes the sequence, and the unique key of `ba_number` guards it. Old numbers stay | D14, BR49 |
| Hold photo rule and cap | One pure function in `@erp/shared` that the service runs after the replay lookup and the form runs before the send. The service runs it under the locks, after the second replay read. The parse schema and the checks before the replay keep their structural limits (30 files, 5 per line), so a resend of a request saved before the change replays. The two new refusals have their own codes, `QC_HOLD_PHOTO_REQUIRED` and `QC_DEFECT_PHOTO_LIMIT`; the form treats them as sure refusals after a replay | H01, S10, S11, FS12 |
| Photo links of a BA | Its own read endpoint per decision, not an extra field in the detail: the links expire, and the detail stays cacheable. The print asks the decision whose lines it prints. One Incoming check, one photo query, local presign | H06, FD06, D09 |
| Old pages during the change | On a first send, a page loaded before the change treats either new 422 as a sure failure (`apps/web/src/lib/mutation-outcome.ts:15`): the form unlocks with the error. On a resend after a lost answer, it does not know the two codes and keeps the uncertain state (`use-command-outcome.ts:246`). A reload releases the attempt and its key (`apps/web/src/features/qc/use.qc-command.ts:65`). That resend got the refusal under the locks after the second replay read, so the first attempt had not saved, and a new key after the reload repeats no save. The generic resend paths are tested in `apps/web/src/test/hooks/use.command-outcome.test.tsx:282` | S11, FS12 |
| Deploy of the change | An old request that stores its photos while a resend reaches the new process first is the one case that the locks do not order. A restart does not drain: `apps/api/src/server.ts:50` calls `server.stop(true)`, which ends active requests, and exits after 5 s. The user accepts the risk (start bundle 2026-12-19, "Terima risikonya"); no drain step. Residual risk: the resend gets 422 and the old request saves; the next detail read shows the saved check | S11, D14 |
| Follow-up: hash of a count request | Out of scope of the change 2026-12-19 (CODE review be r1 F7). The request hash of a count (`incoming.count.service.ts`) leaves out `release_reason`, so a resend with the same key and another reason replays instead of 409. A fix can add the reason only when it is present (as `outcome` at `incoming.count.service.ts:47`), so a request without a reason keeps its hash. A count or a COUNT correction saved before the fix with a reason would get another hash, and its resend would answer 409 instead of the replay. That case needs its own replay compatibility design (as AB26) | S11, T08 |
| Batch per box line (2026-12-21) | The web groups the box lines into one request row per item and batch; the receive request keeps one row per lot. The API stays additive, and an old client keeps its answer. Rejected: a request of box lines that the server groups, because it changes the wire shape of every client for no new rule | H06, S11 |
| Internal batch number (2026-12-21) | One nullable unique column on `qc_incomings` (one per Incoming, one Incoming per number) and a boolean mark on `qc_lots`; the lot keeps the number in `supplier_batch`, so the gate, the unique index, and the prints read one column. A trigger keeps the copy equal (I20) | D13, BCNF note in data.md |
| Number check (2026-12-21) | Advisory lock on the number after the Incoming lock, one read, then the unique index as the backstop. A taken number is 400 at the field; the web reads the suggestion again. No reservation table: the suggestion is a read. Deviation from D14 "advisory lock as the first statement": the lock follows the QC document-number order of `nextInSequence` (`internal/qc.shared.ts:168`, taken after the domain locks). Both writers take the Incoming lock first and this lock second, and no writer takes them in the other order, so no reversed pair exists | D14, S11 |
| Lot limit (2026-12-21) | The receive request keeps at most 100 rows, so a receipt has at most 100 lots. The form counts the lots before the send (AC88). A split of one receipt into two requests is not safe: the receive consumes every allocation of the Incoming at once | H02, S10 |
| Suggestion read (2026-12-21) | Its own read endpoint with the keys of `Terima Fisik`, because the number depends on the date of the form and on the stored numbers of other Incomings | S01, S05, H06 |
| Mark of an internal SJ number (2026-12-22) | A stored column, set only by "Tidak ada nomor SJ". Equal texts cannot decide it: an older receipt could store one text as the real SJ number and as the internal number. A CHECK and a trigger guard it | D11, D13, L223 |
| Refusal of a second replacement (2026-12-22) | 400 `QC_STATE_INVALID`, the convention of this module for a state refusal, not the 409 of D12. A stale number keeps 409 | D12 |
| Replacement (2026-12-22) | The same endpoint as the batch change, because one save can hold both (AC101). It compares the number that the dialog showed, not a `version` | S10, S11, D12 |
| History of the replacement (2026-12-22) | An `INCOMING_UPDATED` audit event that the timeline reads. No new table: an Incoming has at most one replacement | S02, S22 |
| Label (2026-12-22) | "Nomor tanpa batch" becomes "Nomor internal", because the number now also serves goods without an SJ number (BR64) | DS wording |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-17 |
| C2 | Actors, permissions, scope | Clear | S2 and S3 keys |
| C3 | Scope and non-goals | Clear | user 2026-12-17 |
| C4 | Rules and examples | Clear | BR1–BR40, AC1–AC50 |
| C5 | Data, lifecycle, delete strategy | Clear | nothing is deleted; a correction reverses |
| C6 | States and transitions | Clear | [flow.md](flow.md) |
| C7 | UX flow and list mode | Clear | dialogs (S2 D1); no new list |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB15 |
| C9 | Integrations and background work | N/A | none |
| C10 | Non-functional, privacy, compliance | Clear | entries stay on the device only (BR21) |
| C11 | Impact on modules and the contract | Clear | Codebase findings |
| C12 | Terminology | Clear | S2 and S3 terms |
| C13 | Completion signal | Clear | AC1–AC50 |

Change 2026-12-19 (supplier batch and "Ubah Terima Fisik"):

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-19 |
| C2 | Actors, permissions, scope | Clear | BR46; round 1 |
| C3 | Scope and non-goals | Clear | user 2026-12-19 (only the batch changes) |
| C4 | Rules and examples | Clear | BR41–BR47, AC51–AC59 |
| C5 | Data, lifecycle, delete strategy | Clear | the batch is overwritten, the history keeps the old value; nothing is deleted |
| C6 | States and transitions | Clear | the batch changes until the final decision or "Tolak seluruh lot" (BR44) |
| C7 | UX flow and list mode | Clear | one dialog from the Incoming detail; no new list |
| C8 | Edge, failure, and abuse cases | Clear | AB16–AB22 |
| C9 | Integrations and background work | N/A | none |
| C10 | Non-functional, privacy, compliance | Clear | traceability per batch (ISO 2859-1 §6.1) |
| C11 | Impact on modules and the contract | Clear | Codebase findings; Penyerahan and the prints read the batch |
| C12 | Terminology | Clear | "Batch supplier", "Ubah Terima Fisik" |
| C13 | Completion signal | Clear | AC51–AC59 |

Change 2026-12-19 (BA number and defect photos):

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-19 (FRM-QC-11, scope round 1) |
| C2 | Actors, permissions, scope | Clear | the keys of the photo link (BR52); no new key |
| C3 | Scope and non-goals | Clear | user 2026-12-19 (scope question: number, Hold photo, batch endpoint) |
| C4 | Rules and examples | Clear | BR48–BR53, AC60–AC74; W11 closed by BR53 |
| C5 | Data, lifecycle, delete strategy | Clear | old numbers stay (BR49); nothing is deleted |
| C6 | States and transitions | N/A | no new state |
| C7 | UX flow and list mode | Clear | the existing quality check form and BA print; no new list |
| C8 | Edge, failure, and abuse cases | Clear | AB23–AB26, AC63, AC74 |
| C9 | Integrations and background work | N/A | none |
| C10 | Non-functional, privacy, compliance | Clear | rate limit (`app.ts:101`); ISO 9001 §7.5.2 |
| C11 | Impact on modules and the contract | Clear | Codebase findings; shared decision rule, one read endpoint |
| C12 | Terminology | Clear | "Berita Acara", "baris cacat", KUA, KTS |
| C13 | Completion signal | Clear | AC60–AC74 |

Change 2026-12-21 (batch per box line and goods without a supplier batch):

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-21 |
| C2 | Actors, permissions, scope | Clear | the keys of `Terima Fisik` and "Ubah Terima Fisik"; no new key (BR46) |
| C3 | Scope and non-goals | Clear | user 2026-12-21 (batch optional; one lot per batch) |
| C4 | Rules and examples | Clear | BR54–BR62, AC75–AC88 |
| C5 | Data, lifecycle, delete strategy | Clear | a new mark on the lot; the internal number is overwritten only by BR62, the history keeps it; nothing is deleted |
| C6 | States and transitions | Clear | the value changes until the decision of the lot (BR44) |
| C7 | UX flow and list mode | Clear | the existing dialogs; no new list |
| C8 | Edge, failure, and abuse cases | Clear | AB27–AB31, AC80, AC81, AC87; ASSUMPTION rows below |
| C9 | Integrations and background work | N/A | none |
| C10 | Non-functional, privacy, compliance | Clear | one batch per lot (EU GMP Chapter 5, ISO 2859-1 §6.1); a receipt number for goods without a batch (ICH Q7 §7.2) |
| C11 | Impact on modules and the contract | Clear | Codebase findings: the receive request, the batch change request, the lot response, the prints |
| C12 | Terminology | Clear | "Batch supplier", "Tidak ada batch", "Nomor tanpa batch", "Tanpa batch supplier" |
| C13 | Completion signal | Clear | AC75–AC88 |

Change 2026-12-22 (goods without a Surat Jalan number):

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-22 |
| C2 | Actors, permissions, scope | Clear | the keys of `Terima Fisik` and "Ubah Terima Fisik"; no new key (BR71) |
| C3 | Scope and non-goals | Clear | user 2026-12-22 (Packing List stays required); user 2026-12-23 (Surat Jalan file required, BR66) |
| C4 | Rules and examples | Clear | BR63–BR71, AC89–AC101 |
| C5 | Data, lifecycle, delete strategy | Clear | the internal number of the Incoming never changes (BR70); the history keeps the old SJ number (BR71); nothing is deleted |
| C6 | States and transitions | Clear | internal → real, once, at any time after the receipt (BR68, BR69) |
| C7 | UX flow and list mode | Clear | the existing dialogs; no new list |
| C8 | Edge, failure, and abuse cases | Clear | AC93, AC94, AC97, AC99; AB32–AB36 |
| C9 | Integrations and background work | N/A | no reader outside `qc` and PO Tracking (Codebase findings) |
| C10 | Non-functional, privacy, compliance | Clear | audit of the change (S02, BR71); the mark keeps a stand-in number apart from a supplier number (BR67) |
| C11 | Impact on modules and the contract | Clear | Codebase findings: the receive request, the batch change request, the readers of the SJ number, the prints |
| C12 | Terminology | Clear | "Tidak ada nomor SJ" and "Nomor internal" (user 2026-12-22) |
| C13 | Completion signal | Clear | AC89–AC101 |

## Clarifications

### Session 2026-12-17

- Q: What is the base? → A: PR #978, `feature/qc-lot-inspection` (user)
- Q: A box of 25 holds 23. What is the reject? → A: 2 pcs (user)
- Q: How do the goods move after the final decision? → A: automatically, in the same save (user)
- Q: Is Release possible at or above Re? → A: yes, with a typed reason. It replaces DEC28 of 2026-12-16 (user)
- Q: Is a photo required per defect line? → A: no. It replaces DEC14 and DEC16 of 2026-12-16 (user)
- Q: Total Good = good − total reject? → A: BR17. The literal formula subtracts the rejects twice (agent, told to the user)
- The user asked to work without approval stops: "ayo kerjakan gausah minta approval apapun tapi kalo ga jelas tanyakan".
- Q: What is the first step? → A: Terima Fisik, filled from the Surat Jalan with Jumlah box and pcs per box, for example 10 box @ 200 and
  11 box @ 100. The quantity check then computes the boxes to open from them, per item (user, after the first trial)
- Q: From which document come the boxes? → A: from the Packing List that arrives, not from the Surat Jalan (user, correction)
- Q: The boxes of Terima Fisik are known. What happens when the physical boxes differ? → A: they show as text, with a button to correct
  them (user, after the second trial)
- Q: Can QC change "Jumlah box dibuka"? → A: no. It follows the formula and rises by itself with "Box tidak sesuai" (user)
- Q: Which document does Terima Fisik need? → A: the Packing List. The Surat Jalan is optional (user). Later the same day: the SJ number, date, and file are required (user)
- Q: Is the SPK still needed? → A: no, because QC does both checks in the form. It replaces S3 BR7 (user)
- Q: Must the signed BA be uploaded before a held lot goes on? → A: no. Hold ends the check with its BA as the output, and the follow-up is its own step. It replaces DEC29 of 2026-12-16 (user)
- Q: Do only held lots wait for Kepala QC, or every lot? → A: first "hanya untuk lot hold", then "semua harusnya menunggu kepala qc" (user). The last answer applies (BR36)
- Q: May the goods move without the warehouse? → A: no. The warehouse accepts them first, with the quantity that arrived (user)
- ASSUMPTION: the warehouse gets no notification yet. It opens the tab "Menunggu Diterima" (agent, told to the user).
- ASSUMPTION: a lot without box lines needs its boxes typed once in Cek Kuantitas (agent, told to the user).
- ASSUMPTION: an item with two supplier batches has two lots, and each lot has its own number of boxes to open (agent).
- ASSUMPTION: an item without boxes is not skipped silently; it needs "Item ini tidak datang" (agent, told to the user).

### Session 2026-12-19

- Q: Where does the supplier batch sit: on the lot or on each box line? → A: on the lot, as today (user; ISO 2859-1 §6.1 and the
  batch master of SAP, Oracle, and Dynamics AX 2012 as sources)
- Q: What can "Ubah Terima Fisik" change? → A: first "Bertahap" (batch and documents until the final decision; boxes and quantity
  before the checks). Then: "hanya data batch aja yang bisa diedit selain itu buat hanya view only" (user). The last answer applies (BR41)
- Q: Is the batch required for every lot? → A: first "yes, with a choice 'Supplier tidak memberi batch' and a reason". Then, in the
  design round: "gausah ada alasan supplier tidak memberi batch" → "Hapus opsi tanpa batch" (user). The last answer applies (BR42)
- Q: Who changes the batch? → A: the holder of the `Terima Fisik` key, without a new key (user)
- Q: Where does Kepala QC fill a missing batch? → A: only in "Ubah Terima Fisik" (user)
- Q: Does a batch change need a reason? → A: no; the history records it (user)
- Q: What happens to a lot with two supplier batches? → A: the user asked for the SAP Business One rule (cancel the receipt and
  receive again). Then: out of scope now. One batch per lot; QC holds or Kepala QC rejects such a lot. "Receive again after a
  correction" is follow-up work (user)
- Q: Does "Tolak seluruh lot" also need the batch? → A: yes, as the final decision; B1 needs a batch on a goods return (user)
- Q: Until when can the batch change? → A: until the final decision or "Tolak seluruh lot"; then it is fixed (user)
- Design round: Q: How do the final decision and "Tolak seluruh lot" show a lot without a batch? → A: a warning before the save. The
  step box says "Batch supplier belum diisi". The dialog opens with an `Alert` that names the lot and "Ubah Terima Fisik", and its
  save and "Tolak seluruh lot" are off (user; DS-M01, DS-O03)

Design review r1 (2026-12-19, codex), decisions derived from the answers above, no new business rule:

- Q: Can "Ubah Terima Fisik" empty a batch? → A: No. An empty batch is the choice for no batch that the user removed (BR42).
- Q: When is a lot open for a batch change? → A: While it has an undecided quantity (`hold_qty` > 0). A corrected final decision
  gives the quantity back and opens the lot again, as its checks open again. An older lot with a part decision stays open (BR44).
- Q: May the dialog keep one field per lot? → A: Yes, as the `Terima Fisik` dialog that it mirrors (DS-F04 deviation, `ui.md`).

### Session 2026-12-19 (BA number and defect photos)

- Q: Where does the change go? → A: on `feature/qc-receiving-final-decision-rh`; the CODE review and QA run again (user)
- Q: What is XXX in `BA-QC-XXX-YY-MM-DD-001`? → A: "nanti aku iterasi lagi saat ini jadikan seperti yang FRM berita acara itu", then
  "Kode jenis: KUA / KTS" (user, BR48)
- Q: What happens to the numbers that exist? → A: they stay; only a new BA gets the new format (user, BR49)
- Q: How strict is the Hold photo? → A: each baris cacat at least one photo, "tapi jangan tambahkan tulisan opsional di label" (user,
  BR50, BR51)
- Q: What is in scope? → A: the BA number, the Hold photo, and the batch photo-link endpoint. Photos in the quantity BA are out (user)
- Q: A Hold with 31–50 baris cacat cannot have a photo on each line (30 photos per decision). What now? → A: "gausah banyak2, sejauh
  ini biasanya 2 foto aja di ba. paling maksimal 5" (user)
- Q: Is the cap of 5 only for a Hold, or for every decision? → A: "Semua keputusan: maks 5 foto" (user, BR53)
- ASSUMPTION: the total photo size per save stays at most 10 MB per photo; the design sets the total for 5 photos
- Design (no question): the total limit of 100 MB and the route body limit stay; 5 photos of 10 MB reach 50 MB at most (api.md)
- Q: Review roster? → A: codex:gpt-6.3-astra effort high for design, plan, and code; review cap 5; GitHub tracking no; finish stop
  before push; inline, this session builds (user)

Design review r1 (2026-12-19, codex), decisions derived from the answers above, no new business rule:

- The BA prints the photos of the lines that it shows. For a held rest these are the first decision's, so BR52 names "the photos that
  it prints" (AC73).
- The photo rules run after the replay lookup, so a resend of an older request replays (AB26).
- The number date is the stored check date (AC74).
- AC66 used Total Reject 10, which is at or above Re 8 and needs a reason. It now uses 5.
- The change has a shared contract, a backend track, and a frontend track: the tier is Full (flow §2). The DESIGN+PLAN review
  stays one combined loop; the CODE review runs per track and for the branch.

### Session 2026-12-21 (batch per box line and goods without a supplier batch)

- Q: Where does the change start? → A: "pull latest main, kemudian mulai iterasi modul qc" (user); branch
  `feature/qc-receipt-batch-per-row` from `origin/main` `ed062d6ff`
- Q: How do box lines become lots? → A: first "cek dulu standar best practicenya gmn"; after the research (EU GMP Chapter 5, SAP QM,
  ISO 2859-1 §6.1): "Ya, batch sama = satu lot" (user, BR54)
- Q: Does the batch become required at `Terima Fisik`? → A: "Tetap opsional" (user, BR55)
- Q: What is the format of the number for goods without a batch? → A: "sj bulan impor/lokal nomer urut sama seperti rekomendasi kurang
  lebih", so `SJ-YYMM-IMP-NNN` or `SJ-YYMM-LCL-NNN` (user, BR58)
- Q: Who gives the number, and how many per receipt? → A: "Satu nomor per Terima Fisik, server" (user, BR57)
- Q: Can the warehouse change the suggestion? → A: "bisa diubah dulu tapi harusnya gaboleh sama kan? verifikasi dulu" (user, BR57,
  BR59). The agent checked: the present unique key covers one Incoming item, so two Incomings could store the same number
- Q: Does the lot keep a mark for an internal number? → A: "Ya, tandai 'Tanpa batch supplier'" (user, BR60, BR62)
- Q: Does "Ubah Terima Fisik" get "Tidak ada batch"? → A: "Ya, sama seperti Terima Fisik" (user, BR61)
- Q: Unique against what? → A: "Unik di semua Incoming" (user, BR59)
- Q: What happens when the number is taken at the save? → A: "Tolak + saran baru" (user, BR59)
- Q: Where is the number edited when several lines have "Tidak ada batch"? → A: "Satu input per Terima Fisik" (user, BR57)
- Q: Roster? → A: pipeline on Orca; orchestrator, doc author, contract, be, and fe executors `claude:opus-5.5`; doc and code reviewer
  `codex:gpt-6.3-astra` effort high; fallback code reviewer `agy:gemini-4-neon-high`; review cap 5; stop before push; GitHub tracking
  no; execution mode 1; every position Kujangga (user)
- ASSUMPTION: BR59 compares internal numbers only. A supplier batch of another Incoming may have the same text, as today
- ASSUMPTION: a typed internal number does not have to follow the format. The next suggestion reads only the stored numbers with its head
  and a suffix of digits, so a typed `SJ-2612-IMP-050` makes the next suggestion `SJ-2612-IMP-051`, and `SJ-2612-IMP-GDG1` changes nothing
- ASSUMPTION: a box line with a typed batch equal to the internal number of the same receipt is refused at the field, so one lot never mixes
  a supplier batch and the mark
- ASSUMPTION: an older Incoming with two open lots of one item without a batch gives the internal number to one of them only. The other
  needs a supplier batch (`qc_lots_item_supplier_batch_key`, AC57)
- ASSUMPTION: an item shows at most 20 box lines in the form (`QC_COUNT_MAX_BOX_LINES`), and a lot keeps at most 20 lines. Before, each
  batch group of an item had 20
- ASSUMPTION: the suggestion follows Tanggal terima; when the warehouse changes the date, the form asks a new suggestion unless the
  warehouse changed the number
- Q: Ready? → A: "ya ready batch sama = 1 lot asal sama po nya (asumsi). intinya ini untuk catatan qc." (user). Applied: one `Terima Fisik`
  is one Incoming of one PO, so the same batch in it is one lot (BR54). A later shipment of the same PO with the same batch is its own lot,
  because a lot belongs to its Incoming. The batch is a QC record only: no batch stock in inventory (non-goal)

### Session 2026-12-22 (goods without a Surat Jalan number)

- Q: What happens without an SJ number? → A: "tanpa nomer sj, isi otomatis sj nya kayak isi batch otomatis. formatnya nomornya sama kayak
  nomor batch" (user)
- Q: Which base? → A: `main`, as an urgent `hotfix/` branch, in its own worktree. A port to `staging` follows (user)
- Q: One number for the SJ and the batch, or two? → A: one number per Incoming for both, with one sequence (user, BR64)
- Q: Can the real number replace the automatic one later? → A: yes, in "Ubah Terima Fisik", only for an automatic number, with a history of
  the old and the new value (user, BR68, BR69, BR71)
- Q: What does the replacement need? → A: the number and the date; the file is optional through "Tambah Lampiran" (user, BR68)
- Q: Until when? → A: first "while at least one lot is open"; then the user found a number that cannot change dangerous, and accepted a
  replacement at any time after the receipt (user, BR68)
- Q: SJ date and documents without an SJ number? → A: the date follows Tanggal terima; no SJ file is needed; the Packing List stays required
  (user, BR65, BR66). Changed 2026-12-23: the SJ file is required (user, BR66)
- ASSUMPTION A1: "Tidak ada nomor SJ" is not there when Purchasing stored an SJ number already (BR63)
- ASSUMPTION A2: an SJ date that Purchasing stored without a number stays; else the date is Tanggal terima (BR65)
- ASSUMPTION A3: the replacement changes only the SJ number and date. A lot without a supplier batch keeps the internal number (BR70)

## Ready

Ready: 2026-12-17, Kujangga (SA). The user waived the Ready stop and the start bundle in the message above.

Change 2026-12-19: Ready: 2026-12-19, Kujangga (SA). The user answered the Ready stop with "Ya, Ready". The design round removed the choice for no batch
(BR42, BR43), and the user answered the Ready stop again with "Ya, Ready".

Change 2026-12-19 (BA number and defect photos): Ready: 2026-12-19, Kujangga (SA). The user answered the Ready stop with "Ya, Ready".

Change 2026-12-21 (batch per box line): Ready: 2026-12-21, Kujangga (SA). The user answered the Ready stop with "ya ready" and accepted
the six ASSUMPTION rows. The change has screens, so `SA` writes the `ui.md` requirements next.
SA hand-off (2026-12-21, Kujangga): `ui.md` "Terima Fisik dialog (change 2026-12-21)", "Ubah Terima Fisik dialog (change 2026-12-21)",
the detail notes, the prints row, and the permission rows are written. Self-review part A: pass (every answer and ASSUMPTION is in the
docs; each AC75–AC87 is a black-box case; every new element names its data, endpoint, key, and AC; no empty matrix cell). Open questions
for `ARC`: none.

Change 2026-12-22 (goods without a Surat Jalan number): Ready: 2026-12-22, Kujangga (SA). The user answered the Ready stop with "oke lanjut", with
the new BR68 and the assumptions A1–A3. The removal of the destructive special test moves to its own branch
`hotfix/qc-no-destructive-test`, and the user wants it done too.

## Open questions

Change 2026-12-22: none.

Change 2026-12-21: none before Ready; the ASSUMPTION rows of the session 2026-12-21 go to the start bundle.

Change 2026-12-19: none. Follow-up work outside this change: receive a lot again after a receipt correction, to split it by batch.

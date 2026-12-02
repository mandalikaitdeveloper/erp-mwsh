# PO number format per PO category

Status: implemented ([plan](../../../plans/2026-12-02-po-number-format.md))
Owner modules: backend `apps/api/src/modules/application/purchase/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase/po` (no new endpoint)
Plans: [2026-12-02-po-number-format](../../../plans/2026-12-02-po-number-format.md)

Other files: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md).

## Purpose

The purchase order (PO) number that the ERP gives does not match the number forms that the
Purchasing users work with. The users asked for a way to edit the PO number. This change gives
every new PO the wanted form of its PO category, and lets a user change an old number to that form.

## Problem and impact

- Problem: a new PO gets `PO-YYYYMM-NNNNNN`. The users work with `POI` or `POL`, the PO date as
  `YYYYMMDD`, and a 3-digit sequence per day, for example `POI20260105001`. Fragrance oil POs use
  a prefix per organization, the PO date as `DDMMYYYY`, a hyphen, and a 3-digit sequence per
  year, for example `FOM22092026-026`. The existing number change accepts only
  `PO-YYYYMM-NNNNNN`, so a user cannot enter the wanted form.
- Who has it: Purchasing users who publish and amend POs (approve, order, and amend keys per PO
  category). The QC app reads PO numbers through the integration API.
- Outcome: every PO that becomes `ORDERED` gets a number in the format of its PO category, with
  no manual step. An old number changes to that format through the existing change action.
- Success signal: an import PO with PO date 2026-12-03 gets `POI20261203001` at approval. On a
  deployment with fragrance prefix `FOM`, a fragrance PO with PO date 2026-12-03 gets
  `FOM03122026-NNN`. The old number `PO-202611-000124` of a local PO with PO date 2026-11-26
  becomes `POL20261126001` through "Ubah PO".
- Non-goals: a free-text PO number; a migration that changes stored numbers; a number change on
  a PO with a Purchase receipt or a QC incoming; a `PRO` prefix for operational purchases; a letter
  suffix on a number; a list of organizations in the ERP; a new number form for Purchase receipts
  (`RCV-...`).
- Affected modules and data: `purchase` (approval, amend, number sequence, list sort, tracking),
  `qc` and `forecast/rm` (show `po_number`), `integration/purchase-order` (looks up a PO by
  `po_number`), the API configuration. Tables `purchase_orders`, `purchase_document_sequences`,
  `purchase_order_numbers`.

## Terms

- **Number prefix**: the first 3 letters of a PO number. `POI` for the PO category `IMPORT`,
  `POL` for `LOCAL`, and the fragrance prefix for `FRAGRANCE`.
- **Fragrance prefix**: a deployment configuration value of 3 uppercase letters, for example
  `FOM`. The ERP holds no list of organizations.
- **General format**: `<POI or POL><YYYYMMDD of the PO date><NNN>`: 14 characters, no separator.
- **Fragrance format**: `<fragrance prefix><DDMMYYYY of the PO date>-<NNN>`: 15 characters.
- **Sequence period**: the PO date for `POI` and `POL`; the year of the PO date for the
  fragrance prefix.
- **Sequence value**: the `NNN` of a number, from `001` to `999`, counted per number prefix and
  sequence period.
- **Conforming number**: a number in the format of the number prefix of its PO, whose date part
  equals the PO date.
- **Old format**: `PO-YYYYMM-NNNN` or `PO-YYYYMM-NNNNNN`.
- **Legacy number**: a stored number in another form, for example `PRO20260827001`.
- **Change action**, **retired number**: as in [po-number-edit](../po-number-edit/README.md): the
  section "Tanggal & Nomor PO" of the "Ubah PO" sheet, and a replaced number that stays a lookup alias.

## Codebase findings

- Exists: the number is given once, when the PO becomes `ORDERED` (approve, or submit when the PO
  approval is off): `PO-<YYYYMM of po_date>-<6 digits>`
  (`apps/api/src/modules/application/purchase/po/approval/approval.service.ts:71-76`,
  `apps/api/src/modules/application/purchase/internal/purchase-document-number.shared.ts:15-21`).
- Exists: one sequence row per (`document_type`, `period_key`); `period_key` is `YYYYMM` in
  `VarChar(6)`; document types `PO` and `RECEIPT` (`apps/api/prisma/schema.prisma:140-143`,
  `:2375-2383`). All PO categories share one monthly sequence. The cap is 999999
  (`purchase-document-number.shared.ts:10`; CHECK in migration `20261126111219_po_number_six_digits`).
- Exists: the change action. `PATCH /:slug/amend` takes `po_date` and `po_number`
  (`packages/shared/src/purchase/po/amend/amend.schema.ts:50-52`). A manual number must match
  `PO-YYYYMM-NNNNNN` (`packages/shared/src/purchase/po/po-date-rule.ts:90-93`) and the month of
  the PO date (`purchase/po/amend/amend.utils.ts:103-113`). The number changes automatically only
  when the month of the PO date changes (`purchase/po/amend/amend.service.ts:83-112`).
- Exists: a manual number raises the sequence to its value plus 1
  (`raisePurchaseDocumentSequence`, `purchase/internal/purchase-order.shared.ts:762-775`;
  `amend.service.ts:106`). With a cap of 999, one manual `999` would stop a sequence period.
- Exists: the change block. A date or number change runs only on status `ORDERED` with no
  Purchase receipt and no non-cancelled QC incoming
  (`purchase/internal/purchase-order.shared.ts:865-878`).
- Exists: the number registry `purchase_order_numbers`. Its primary key makes a number single-use.
  A trigger retires the old number at every change
  (`apps/api/prisma/migrations/20261125050202_purchase_order_numbers/migration.sql`). The
  integration API finds a PO by a current or a retired number.
- Exists: the PO category comes from the supplier, not from a PO column: `FRAGRANCE` when
  `is_fragrance`, else `IMPORT` or `LOCAL` from `source`; `is_fragrance` wins over `source`
  (`purchase/internal/purchase-order.shared.ts:83-88`; `docs/App/purchase/PRD.md:40-48`).
- Exists: every PO line names a raw material: `purchase_order_items.rm_id` is required
  (`schema.prisma:1960`). The ERP has no purchase without raw materials.
- Exists: deployment configuration through `envalid` (`apps/api/src/config/env.ts:10`). The PO
  print already reads the company name and address of a deployment from configuration
  (`apps/web/src/features/purchase/po/components/po-print.ts:105-108`).
- Exists: code that reads the number form. The sort key function and the equivalence guard
  trigger match `^PO-[0-9]{6}-[0-9]{4}$` (migration `20261126111219_po_number_six_digits`);
  `purchaseOrderNumberYyyymm` (`po-date-rule.ts:97`), `manualNumberSequence` and
  `fourDigitPoNumber` (`amend.utils.ts:117-126`), and the form prefix `poNumberPrefix`
  (`apps/web/src/features/purchase/po/components/actions/amend-form.ts:50`) slice fixed positions.
- Exists: the amend form shows the automatic number and a toggle "Isi nomor manual" with a
  6-digit input (`apps/web/src/features/purchase/po/components/actions/amend-po-number.tsx:58-88`).
- Exists: the stored-number schema accepts any text of 1–20 characters
  (`po-date-rule.ts:84`). `po_number` and the registry key are `VarChar(20)`
  (`schema.prisma:1826`, `:2390`). The new formats have 14 and 15 characters. No width change.
- Exists: the wanted forms are already in the data. Development database `erp_mandalika_20261027`
  (read-only, 2026-12-01, schema at migration `20261116043337_sso_provider`): 148 POs, 147 with a
  number, all with source `MANUAL`, PO dates 2025-12-15 to 2026-10-23. No number has the old
  format. Forms: `POI` + 11 digits (87), `POL` + 11 digits (38), `PRO` + 11 digits (14),
  `PRO` + 10 or 12 digits (3), a letter suffix `POI20260519001-A`, `-B`, `POL20260930005-A`,
  `-B` (4), and `ALK120260506` (1, the only numbered `FRAGRANCE` PO).
- Exists (same read): the date part equals the PO date for 85 of 87 `POI`, 38 of 38 `POL`, and
  10 of 14 `PRO` numbers. One `POI` number belongs to a `LOCAL` PO. The highest sequence value is
  `005`; no PO category has more than 2 POs on one PO date.
- Exists (same read): `POI` and `POL` values of one day are mixed. Some days count per prefix
  (`POI20260119001` and `POL20260119001`); some count across prefixes (`POI20260130001`,
  `POL20260130002`). The user decision stands: per prefix (Q6).
- Exists (same read): 17 POs carry `PRO`. All have the PO category `LOCAL` and raw material
  lines. Their 5 suppliers have no `POL` number, and their raw material categories (`TRANS
  STICKER ...`, `BOX`) appear on no `POI` or `POL` line.
- Exists (same read): each pair of suffix numbers belongs to two POs of two suppliers.
- Exists (same read): change block of the numbered POs: 62 have status `ORDERED` with no
  Purchase receipt and no QC incoming; 85 are blocked (`RECEIVED` 74, `PARTIALLY_RECEIVED` 10,
  `CANCELLED` 1).
- Not found (same read): a `FOM...`, `FOP...`, or `FOF...` number. An older clone held 7 numbers
  of the form `FOM99999999-999` ([po-number-six-digits](../po-number-six-digits/README.md),
  Codebase findings). BR4 rests on the user sample `FOM22092026-026`.
- Not read: production data. The clone has no registry table yet; the registry migration
  `20261125050202_purchase_order_numbers` gives every existing number one current row.
- Affected: sorts by PO number use `po_number_sort`: the PO list (`purchase/po/po.service.ts:466`,
  `:488`), the PO line list `listLines` (`po.service.ts:651`), and the RM forecast open PO lines
  (`forecast/rm/internal/rm-forecast.read.shared.ts:807-853`). The tracking list sorts by PO date
  and id (`purchase/tracking/tracking.service.ts:259`).
- Affected: the integration API finds a PO by its current or a retired number
  (`apps/api/src/modules/integration/purchase-order/purchase-order.service.ts:125-136`).
- Affected: these readers show `po_number` through the PO relation and follow a new number with
  no change: QC incoming (`qc/incoming/incoming.service.ts:224`), QC handover
  (`qc/handover/handover.service.ts:876`), QC lots (`qc/internal/qc.shared.ts:387`), RM forecast
  open PO lines (`forecast/rm/internal/rm-forecast.read.shared.ts:806`, `:826`), tracking
  (`purchase/tracking/tracking.shared.ts:238`), and the PO print
  (`apps/web/src/features/purchase/po/components/po-print.ts:104`).
- Exists: one response schema parses the PO detail, the list rows
  (`purchase/internal/purchase-order.mapper.shared.ts:424-427`), and the stored replay snapshots of
  approve and submit (`po/approval/decision-request.shared.ts:54-62`).
- Exists: lock order of the writers. `lockPurchaseOrder` locks the PO and its supplier
  (`purchase-order.shared.ts:611-620`); the publish checks lock the RM rows, then the work orders
  (`po/po.service.ts:1196-1205`); a moved PO with WO lines locks the RM rows of the new month
  (`po.service.ts:1333-1349`); a price sync locks `supplier_materials` (`amend.service.ts:211-218`).
- Exists: an activity log written in the transaction, with the controller logging only as a
  fallback (`po/receipt/receipt.service.ts:491`, `po/receipt/receipt.controller.ts:25`).
- Affected: the approve and submit dialogs treat every 409 as a stale version
  (`apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx:66`,
  `submit-dialog.tsx:102`). The detail page shows only a load error on a failed read
  (`po-detail-page.tsx:11-20`). They are mounted by `po-detail.tsx:291-302`; the page component
  `po-detail-page.tsx` stays mounted above the loading and error switch.
- Affected: the web amend converter builds the manual `po_number`
  (`apps/web/src/features/purchase/po/po-amend-payload.ts:46-48`, `:83-88`). The amend sheet maps a
  409 with the number-taken code to the number field and every other 409 to the stale dialog
  (`apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx:120-136`,
  `amend-form.ts:142-154`).
- Exists: lock order today. Approve and submit lock the PO, its lines, and the allocated work
  orders before the number sequence (`approval.service.ts:127-150`, `:276-297`). The amend locks
  the sequence (`amend.service.ts:94-96`) before it locks the work orders of a quantity change
  (`amend.service.ts:176-187`).
- Exists: approve and submit store a replay per idempotency key in
  `purchase_order_decision_requests` (`po/approval/decision-request.shared.ts:16-80`,
  `schema.prisma:1921-1935`); a replay writes no second activity log
  (`po/approval/approval.controller.ts:16-29`). The amend has no idempotency key; it relies on
  `expected_version` ([po-number-edit](../po-number-edit/README.md) D12).
- Exists: submit with the PO approval off needs the `order` and the `publish` keys
  (`approval.service.ts:131`, `:147`). The creator and the submitter of a PO cannot approve it
  (`approval.service.ts:284-292`).
- Exists: the shared outcome layer for a lost answer (`apps/web/src/hooks/use-command-outcome.ts`,
  ADR 0015). Only the tracking module uses it (`apps/web/src/features/purchase/tracking/use.tracking.ts`).
- Not found: a number prefix per PO category; a sequence per day or per year; an organization,
  company, or tenant model (`schema.prisma`); a writer of `POI...` numbers in `apps/api/src`
  (git history search, 2026-12-01).
- Practice: a document number sequence is defined per document type and a determinant, so each
  type counts on its own ([Oracle Fusion Cloud Procurement, "How You Define Procurement Document
  Numbering"](https://docs.oracle.com/en/cloud/saas/procurement/25b/oapro/how-you-define-procurement-document-numbering.html)).
- Practice: change a document sequence with care after go-live; existing documents keep their
  numbers ([Sage Intacct, "Document sequences for auto-numbering IDs"](https://www.intacct.com/ia/docs/en_AU/help_action/Company/Document_numbering/document-sequences-for-ids.htm)).
- Practice: a replaced number is recorded and never reused ([Oracle PeopleSoft: Changing or
  Deleting Documents with Document Sequence Numbers](https://docs.oracle.com/cd/F96358_01/fscm92pbr51/eng/fscm/fare/ChangingorDeletingDocumentswithDocumentSequenceNumbers-9f6413.html)).
- Practice: not found: a source for or against a sequence that restarts each day or each year.
  The date is a part of the number, so a restart does not repeat a number. The user decision stands.
- Recommendation: change the number generator to the format of the PO category, with one
  sequence per number prefix and sequence period. Keep the existing change action, its block, and
  the registry; make it give and accept the new formats. Read the fragrance prefix from the
  deployment configuration. Reason: new POs need no edit, the registry already keeps each old
  number as a lookup alias, and the ERP keeps no organization data.

### Weak points of the request

1. The request asks for an edit feature. The edit exists (`amend.service.ts:47-112`). The cause is
   the generator: with the old generator, every new PO needs one manual change, forever.
2. The request contradicts itself on the sequence width: the legend says `001`, the sample
   `POI202601050001` has 4 digits. The data holds 3 digits. Closed by Q2.
3. The fragrance prefixes `FOM`, `FOP`, `FOF` name organizations. The ERP has no built-in
   organization (`docs/product-context.md`), so the code cannot hold these names. Closed by Q9:
   one fragrance prefix per deployment, from configuration; no organization model.
4. "Reset per hari" names no date. Closed by Q4. The fragrance sequence does not restart per day.
   Closed by Q11: per year.
5. A PO with a Purchase receipt or a QC incoming keeps its old number, because the change block
   stays. Closed by Q5: the user accepts it.
6. A free-text number can collide with a later automatic number. Closed by Q8: the user gives
   only the sequence value.
7. With 999 values per sequence period, the existing "raise the sequence above the manual number"
   lets one manual `999` stop a day or a year. Closed by Q13: a manual number does not move the
   automatic sequence.
8. `PRO` is for operational purchases. The agent first claimed that the ERP holds no such PO.
   The data holds 17 of 147 numbers with `PRO`, on `LOCAL` POs with raw material lines. After
   this change, a new PO of that kind gets `POL...` or `POI...`, and a user cannot give it `PRO`.
   Closed by Q12 and Q18: the user keeps `PRO` out of scope with these facts.
9. The development data holds no number in the old format. BR12 then serves only the numbers
   that the ERP gave since go-live. No count of them is known here.
10. The data holds numbers with a letter suffix on one base value. Closed by Q19: legacy data
    only; the base value counts as held.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchasing approver | Approve a PO that the approver did not create or submit; the PO gets a number in the format of its PO category | `purchase:po:<fragrance\|import\|local>:approve` (existing) | The PO category of the key | implemented |
| Purchasing user | Submit a PO when the PO approval is off (it publishes at once); the PO gets its number | `purchase:po:<category>:order` and `purchase:po:<category>:publish` (existing, both needed) | The PO category of the keys | implemented |
| Purchasing user with the amend key | Change the PO date and the PO number in the change action | `purchase:po:<category>:amend` (existing) | The PO category of the key | implemented |
| Integration client (QC app) | Read a PO by its current or a retired number | Existing integration scopes | PO category per scope | unchanged |
| Deployment administrator | Set the fragrance prefix of the deployment | none (deployment configuration, outside the application) | The deployment | implemented |

No new permission key. The fragrance prefix adds no organization boundary and no data ownership:
it only names the number series of one deployment (S09). A system position passes every
permission check; the creator and submitter rule of approve still applies to it.

## Scope

In scope:
- The format of the PO category for every number that the ERP gives after the release: at
  `ORDERED`, and in the change action.
- One sequence per number prefix and sequence period.
- The fragrance prefix from the deployment configuration.
- The number change when the change action moves the PO date.
- A request in the change action that changes a non-conforming number to the format of its PO.
- A manual sequence value in the change action.
- An idempotency key and a replay for the change action, and the uncertain outcome of a lost
  answer in the "Ubah PO" sheet (BR17, DS-M07).
- The approve and submit dialogs map the new 409 codes and adopt the same outcome layer (Q24).

Out of scope:
- A migration that changes stored numbers (user Q5).
- A number change on `PARTIALLY_RECEIVED`, `RECEIVED`, or `CANCELLED` POs, or on a PO with a QC
  incoming (user Q5).
- A `PRO` prefix for operational purchases (user Q12, Q18). A new operational PO gets the
  prefix of its PO category. `PRO` needs its own discovery.
- A number with a letter suffix (user Q19). The ERP gives none.
- A deployment that buys fragrance oil for two or more organizations (ASSUMPTION A1).
- Purchase receipt numbers (`RCV-YYYYMM-NNNNNN`), other document numbers.
- A free-text PO number (user Q8).

Rules this change replaces: [po-number-edit](../po-number-edit/README.md) BR1, BR8, BR9, BR10;
[po-number-six-digits](../po-number-six-digits/README.md) BR1, BR6, BR7, and BR3 for PO numbers.
Rules that stay: the PO date rules (po-number-edit BR2–BR5), the change block (BR6), the amend key
(BR7), the retired number (BR11), the reason and history (BR12), the version check (BR14), and
the Purchase receipt number (po-number-six-digits BR2).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | At `ORDERED`, a PO gets an automatic number in the format of its number prefix. This holds for approve, and for submit when the PO approval is off. | user request 2026-12-01; Q1 | service | implemented |
| BR2 | The number prefix follows the PO category: `POI` for `IMPORT`, `POL` for `LOCAL`, and the fragrance prefix of the deployment for `FRAGRANCE`. | user request; user message 2026-12-01 (`FOM`, `FOP`, `FOF`); Q9 | service | implemented |
| BR3 | A `POI` or `POL` number has the general format `<prefix><YYYYMMDD of the PO date><NNN>`. Its sequence period is the PO date. | user request; Q2, Q4, Q6 | service + DB | implemented |
| BR4 | A fragrance number has the fragrance format `<fragrance prefix><DDMMYYYY of the PO date>-<NNN>`. Its sequence period is the year of the PO date. | user sample `FOM22092026-026`; Q10, Q11 | service + DB | implemented |
| BR5 | A sequence value runs from `001` to `999`. An automatic number takes the lowest value above the last automatic value of its prefix and sequence period that no current or retired number of that prefix and period holds. A legacy number with a letter suffix holds its base value. | Q2, Q13, Q19; po-number-edit BR11 (a number is given once) | service + DB | implemented |
| BR6 | When no value from the last automatic value plus 1 to 999 is free for a prefix and sequence period, the automatic number gets 409 and nothing changes. | Q2 (3 digits) | service + DB | implemented |
| BR7 | The fragrance prefix is a deployment configuration value of 3 uppercase letters, other than `POI` and `POL`. The ERP stores no organization name. | Q9 ("diambil dari env"); `docs/product-context.md` | configuration | implemented |
| BR8 | On a deployment with no fragrance prefix, a `FRAGRANCE` PO gets no number: approve, submit with the PO approval off, and a change action that needs a new number are rejected. Other PO categories are not affected. | Q15 | service | implemented |
| BR9 | When the change action moves the PO date of a `POI` or `POL` PO to another day and gives no manual sequence value, the PO gets the next automatic number of its prefix on the new PO date. The old number becomes a retired number. | Q7 | service | implemented |
| BR10 | When the change action moves the PO date of a fragrance PO inside one year, the number keeps its sequence value and takes the new date. It gets the next automatic number of that year instead when the stored number is not in the fragrance format of its prefix, when another PO holds that value in that year, or when the new text is a retired number of this PO. A move to another year gives the next automatic number of that year. The old number becomes a retired number. | Q14, Q21; ASSUMPTION A6 → rule (DESIGN r1 F4) | service | implemented |
| BR11 | When an amend changes neither the PO date nor the PO number, the PO number does not change. A manual sequence value that builds the current number is no number change. | derived from BR9, BR10; po-number-edit BR9 | service | implemented |
| BR12 | On request, the change action replaces a non-conforming number with the next automatic number of the PO prefix and sequence period, without a PO date change. The check compares the stored number with the stored PO date. A conforming number gets no such replacement. | Q1, Q5 | service + form | implemented |
| BR13 | For a manual number, the user gives only the sequence value, from `001` to `999`. The ERP builds the number from the number prefix of the PO and the new PO date. | Q8 | contract + service + form | implemented |
| BR14 | A manual sequence value is rejected when a current or a retired number of another PO holds that value for the same prefix and sequence period, or when the built number is a retired number of this PO. | Q8; po-number-edit BR10, BR11 | service + DB | implemented |
| BR15 | A stored number changes only through the change action, under its block: status `ORDERED`, no Purchase receipt, no non-cancelled QC incoming. No migration changes a stored number. | Q5; po-number-edit BR6 | service | implemented |
| BR16 | Every stored number stays readable where a PO number is shown or looked up: old format, legacy numbers, and retired numbers. | Q5; po-number-six-digits BR5; po-number-edit BR11 | contract + service | implemented |
| BR17 | A change action request carries an idempotency key. A repeat with the same key and the same body returns the first result and changes nothing. The same key with another body gets 409. | Q22; S11 | contract + service + DB | implemented |

## Acceptance criteria

The examples assume that the current business month is December 2026 and that the fragrance
prefix of the deployment is `FOM`, unless the row says otherwise. "Import PO", "local PO", and
"fragrance PO" mean a PO of that PO category.

Fixture of the change action examples, unless the row says otherwise: the PO is `ORDERED`, has
no Purchase receipt and no QC incoming, and has no payment term that the change would force to
resend. The request carries the current `expected_version`, a reason, and a new
`idempotency_key`. The actor holds the amend key of the PO category. "The change action sets PO
date X" means a request with `po_date` X and no `po_number_change`.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR2, BR3 | Given an import PO with PO date 2026-12-03 and no `POI` number on 2026-12-03, when the approver approves it, then its number is `POI20261203001` (14 characters) | `/purchase/po/$slug` | service test |
| AC2 | BR2, BR3 | Given AC1 is done, when the approver approves a local PO with PO date 2026-12-03, then its number is `POL20261203001` | `/purchase/po/$slug` | service test |
| AC3 | BR3 | Given the automatic numbers `POI20261203001` and `POI20261203002` exist and no `POI` number exists on 2026-12-04, when the approver approves an import PO with PO date 2026-12-04, then its number is `POI20261204001` | `/purchase/po/$slug` | service test |
| AC4 | BR1, BR3 | Given today is 2026-12-10, a local PO without WO lines has PO date 2026-11-30, and no `POL` number exists on 2026-11-30, when the approver approves it, then its number is `POL20261130001` (the PO date, not the approval day) | `/purchase/po/$slug` | service test |
| AC5 | BR1 | Given the PO approval is off and no `POL` number exists on 2026-12-04, when a user with the `order` and `publish` keys of `LOCAL` submits a local PO with PO date 2026-12-04, then the PO is `ORDERED` with number `POL20261204001` | `/purchase/po/$slug` | service test |
| AC6 | BR2, BR4 | Given a PO of a fragrance supplier with source `IMPORT`, PO date 2026-12-03, and no `FOM` number of 2026, when the approver approves it, then its number is `FOM03122026-001` (15 characters) | `/purchase/po/$slug` | service test |
| AC7 | BR4, BR5 | Given the last automatic `FOM` value of 2026 is `026` (`FOM22092026-026`) and no number holds `027`, when the approver approves a fragrance PO with PO date 2026-12-03, then its number is `FOM03122026-027` | `/purchase/po/$slug` | service test |
| AC8 | BR4 | Given the current business month is January 2027, `FOM03122026-027` exists, and no `FOM` number of 2027 exists, when the approver approves a fragrance PO with PO date 2027-01-05, then its number is `FOM05012027-001` | `/purchase/po/$slug` | service test |
| AC9 | BR5 | Given the registry holds the current numbers `POI20261003001` and `POI20261003002` and the retired number `POI20261003003`, and no automatic `POI` number was given on 2026-10-03, when the approver approves an import PO without WO lines with PO date 2026-10-03, then its number is `POI20261003004` | `/purchase/po/$slug` | service test |
| AC10 | BR5 | Given the automatic numbers `POI20261203001` and `POI20261203002`, and another PO holds the manual number `POI20261203004`, when the approver approves two import POs with PO date 2026-12-03 one after the other, then their numbers are `POI20261203003` and `POI20261203005` | `/purchase/po/$slug` | service test |
| AC11 | BR6 | Given the `POL` values `001` to `998` of 2026-12-05 are held, when the approver approves a local PO with PO date 2026-12-05, then its number is `POL20261205999` | - | service test |
| AC12 | BR6 | Given the `POL` values `001` to `999` of 2026-12-05 are held, when the approver approves a local PO with PO date 2026-12-05, then the response is 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED`, and the PO status, version, pending approval, registry rows, and sequence row are as before | - | service test |
| AC13 | BR6 | Given the `FOM` values `001` to `999` of 2026 are held, when the approver approves a fragrance PO with PO date 2026-12-20, then the response is 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED`, the PO keeps its status, and it has no number | - | service test |
| AC14 | BR7 | Given the configured fragrance prefix is `fom1`, `FO`, or `POI`, when the API starts, then the start fails with a configuration error | - | configuration test |
| AC15 | BR8 | Given the deployment has no fragrance prefix, when the approver approves a fragrance PO, then the response is 409 `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`, the PO stays `PENDING_APPROVAL`, and it has no number | `/purchase/po/$slug` | route test |
| AC16 | BR8 | Given the deployment has no fragrance prefix and no `POI` number exists on 2026-12-03, when the approver approves an import PO with PO date 2026-12-03, then its number is `POI20261203001` | `/purchase/po/$slug` | service test |
| AC17 | BR9 | Given a local PO without WO lines, number `POL20261203001`, PO date 2026-12-03, and no `POL` number on 2026-12-01, when the change action sets PO date 2026-12-01 with reason "Salah tanggal", then the number is `POL20261201001` and `POL20261203001` is a retired number | `/purchase/po/$slug` Ubah PO | service test |
| AC18 | BR9, BR16 | Given AC17 is done, when the integration client calls `GET /purchase-orders/POL20261203001`, then the response is 200 with `po_number` `POL20261201001` | - | route test |
| AC19 | BR9 | Given a local PO without WO lines, old number `PO-202611-000124`, PO date 2026-11-26, and no `POL` number on 2026-11-20, when the change action sets PO date 2026-11-20, then the number is `POL20261120001` and `PO-202611-000124` is a retired number | `/purchase/po/$slug` Ubah PO | service test |
| AC20 | BR10 | Given a fragrance PO without WO lines, number `FOM22092026-026`, PO date 2026-09-22, and no other PO holds the `FOM` value `026` of 2026, when the change action sets PO date 2026-09-20, then the number is `FOM20092026-026`, `FOM22092026-026` is a retired number, and the last automatic `FOM` value of 2026 does not change | `/purchase/po/$slug` Ubah PO | service test |
| AC21 | BR10 | Given the current business month is January 2027, a fragrance PO without WO lines has number `FOM05012027-002` and PO date 2027-01-05, the last automatic `FOM` value of 2026 is `027`, and no number holds `028`, when the change action sets PO date 2026-12-28, then the number is `FOM28122026-028` and `FOM05012027-002` is a retired number | `/purchase/po/$slug` Ubah PO | service test |
| AC22 | BR11 | Given a PO with number `POL20261203001`, when an amend changes only the expected delivery date, then the number stays `POL20261203001` and no sequence row changes | `/purchase/po/$slug` Ubah PO | service test |
| AC23 | BR12 | Given a local PO, old number `PO-202611-000124`, PO date 2026-11-26, and no `POL` number on 2026-11-26, when the user picks "Format baru" and saves with reason "Format baru", then the number is `POL20261126001`, `PO-202611-000124` is a retired number, and the detail shows "Nomor lama: PO-202611-000124" | `/purchase/po/$slug` Ubah PO | route test + QA black box |
| AC24 | BR12 | Given a fragrance PO, old number `PO-202611-000125`, PO date 2026-11-26, the last automatic `FOM` value of 2026 is `027`, and no number holds `028`, when the client sends `po_number_change` `AUTOMATIC`, then the number is `FOM26112026-028` and `PO-202611-000125` is a retired number | `/purchase/po/$slug` Ubah PO | service test |
| AC25 | BR12 | Given a local PO with number `POL20261125001`, PO date 2026-11-26 (the date part differs), and no `POL` number on 2026-11-26, when the client sends `po_number_change` `AUTOMATIC`, then the number is `POL20261126001` and `POL20261125001` is a retired number | `/purchase/po/$slug` Ubah PO | service test |
| AC26 | BR12 | Given a local PO with the conforming number `POL20261126001` and PO date 2026-11-26, when a client sends `po_number_change` `AUTOMATIC` with no other change, then the response is 422 on `po_number_change` "Nomor PO sudah sesuai format" and the number stays `POL20261126001` | - | route test |
| AC27 | BR13 | Given an import PO, number `POI20261203001`, PO date 2026-12-03, and no number holds the `POI` value `050` of 2026-12-03, when the user saves the manual sequence value `050`, then the number is `POI20261203050` and `POI20261203001` is a retired number | `/purchase/po/$slug` Ubah PO | service test |
| AC28 | BR13 | Given a fragrance PO, number `FOM03122026-027`, PO date 2026-12-03, and no number holds the `FOM` value `040` of 2026, when the user saves the manual sequence value `040`, then the number is `FOM03122026-040` | `/purchase/po/$slug` Ubah PO | service test |
| AC29 | BR13 | Given the PO of AC27, when a client sends the root field `po_number` `PO-202612-000050`, or a `MANUAL` sequence `000` or `0050`, then the response is 400 `VALIDATION_ERROR` and the number does not change | - | route test + shared test |
| AC30 | BR13 | Given the PO of AC27, when a client sends `po_number_change` with an extra field (`prefix` `POL`, or `po_number`) in mode `AUTOMATIC` or `MANUAL`, then the response is 400 `VALIDATION_ERROR` on `po_number_change` and the number does not change | - | route test + shared test |
| AC31 | BR14 | Given another PO holds the current number `POI20261203002`, when the user saves the manual sequence value `002` on the PO of AC27, then the response is 409 `PURCHASE_ORDER_NUMBER_TAKEN` "Nomor PO sudah dipakai" at the sequence field | `/purchase/po/$slug` Ubah PO | route test |
| AC32 | BR14 | Given `POI20261203007` is a retired number of another PO, when the user saves the manual sequence value `007` on the PO of AC27, then the response is 409 "Nomor PO sudah dipakai" | `/purchase/po/$slug` Ubah PO | route test |
| AC33 | BR14 | Given another PO holds `FOM22092026-026`, when the user saves the manual sequence value `026` on a fragrance PO with PO date 2026-10-01, then the response is 409 "Nomor PO sudah dipakai" (the same prefix and year, another date) | `/purchase/po/$slug` Ubah PO | route test |
| AC34 | BR15 | Given a `PARTIALLY_RECEIVED` PO with old number `PO-202611-000050`, when a client sends `po_number_change` `AUTOMATIC`, then the response is 422 with the existing blocked text and the number stays `PO-202611-000050` | - | route test |
| AC35 | BR15 | Given a PO with old number `PO-202611-000051` and one non-cancelled QC incoming, when a client sends `po_number_change` `AUTOMATIC`, then the response is 422 with the existing blocked text and the number stays | - | route test |
| AC36 | BR15 | Given stored numbers in the old format, legacy numbers, and retired numbers, when the release migrations run, then every `po_number` of `purchase_orders` and `purchase_order_numbers` equals its value before the migrations | - | migration test |
| AC37 | BR16 | Given a `RECEIVED` PO with old number `PO-202610-000050`, a PO with legacy number `PRO20260827001`, and a PO with number `FOM22092026-026`, when a user opens each PO detail and the integration client reads each number, then every response is 200 with the stored number | `/purchase/po/$slug` | route test |
| AC38 | BR5 | Given the legacy numbers `POL20260930005-A` and `POL20260930005-B` exist and the `POL` values `001` to `004` of 2026-09-30 are held, when the approver approves a local PO without WO lines with PO date 2026-09-30, then its number is `POL20260930006` | `/purchase/po/$slug` | service test |
| AC39 | BR10 | Given fragrance PO A has number `FOM22092026-026` and PO date 2026-09-22, PO B holds the legacy number `FOM01102026-026`, the last automatic `FOM` value of 2026 is `027`, and no number holds `028`, when the change action sets the PO date of A to 2026-09-20, then the number of A is `FOM20092026-028`. The pair of `026` is legacy data from before the guard: the test inserts both numbers before the migration runs, the backfill gives both rows `FOM:2026` and `26`, and the amend runs after the guard exists. A service fixture may instead insert the number of B with the guard trigger off, set `series_key` and `series_value` itself, and check both rows before the amend | `/purchase/po/$slug` Ubah PO | service test (the fixture path of this row) |
| AC40 | BR10 | Given a fragrance PO with current number `FOM20092026-026`, retired number `FOM22092026-026`, and PO date 2026-09-20, the last automatic `FOM` value of 2026 is `027`, and no number holds `028`, when the user picks 2026-09-22 in the sheet, then the outcome line shows "FOM22092026-… (nomor baru otomatis saat disimpan)"; after the save the number is `FOM22092026-028` | `/purchase/po/$slug` Ubah PO | service test + web logic test |
| AC41 | BR12 | Given a local PO with old number `PO-202611-000124` and PO date 2026-11-26, when a client sends `po_number_change` `AUTOMATIC` with `po_date` 2026-11-20, then the response is 422 on `po_number_change` "Format baru hanya bisa dipilih tanpa mengubah Tanggal PO" and nothing changes | - | route test |
| AC42 | BR14 | Given an import PO with current number `POI20261203001`, its own retired number `POI20261203007`, and PO date 2026-12-03, when the user saves the manual sequence value `007`, then the response is 409 "Nomor PO sudah dipakai" | `/purchase/po/$slug` Ubah PO | route test |
| AC43 | BR11 | Given an import PO with number `POI20261203001` and PO date 2026-12-03, when the user saves the manual sequence value `001` with a new expected delivery date, then the date is saved and the number stays `POI20261203001`; when the request has the manual sequence value `001` and no other change, then the response is 422 "Tidak ada perubahan" | `/purchase/po/$slug` Ubah PO | route test |
| AC44 | BR17 | Given AC17 was saved with idempotency key K, when the client sends the same body with key K again, then the response equals the first response, the number stays `POL20261201001`, and the PO has one version step, one `AMENDED` change row, and one activity log entry for that change, written in the amend transaction | - | route test |
| AC45 | BR17 | Given AC44, when the client sends key K with another reason, then the response is 409 `IDEMPOTENCY_CONFLICT` and nothing changes | - | route test |
| AC46 | BR17 | Given the answer of "Simpan" in "Ubah PO" is lost after the server saved the change, then the sheet stays open and read-only with the warning "Status penyimpanan belum pasti" and the primary action "Kirim Ulang"; "Kirim Ulang" sends the same key and body, and the sheet then closes with the saved number on the detail | `/purchase/po/$slug` Ubah PO | UI test + QA black box |
| AC47 | BR1 | Given the PO approval is off, when a user with only the `order` key of `LOCAL` submits a local PO, then the response is 403 and the PO stays `DRAFT` with no number | - | route test |
| AC48 | BR1 | Given an import PO in `PENDING_APPROVAL` with an active approval, created by a user who holds the `approve` key of `IMPORT`, when that user approves it with the current version, then the response is 403 and the PO has no number | - | route test |
| AC49 | BR5, BR6 | Given the last automatic `POL` value of 2026-12-05 is `002` and another PO holds the manual number `POL20261205999`, when the approver approves two local POs with PO date 2026-12-05 one after the other, then their numbers are `POL20261205003` and `POL20261205004` | - | service test |
| AC50 | BR8 | Given the deployment has no fragrance prefix and a fragrance PO without WO lines has number `FOM22092026-026` and PO date 2026-09-22, when the change action sets PO date 2026-09-20, then the response is 409 `PURCHASE_FRAGRANCE_PREFIX_NOT_SET` and nothing changes | - | route test |
| AC51 | BR8 | Given the deployment has no fragrance prefix and the PO approval is off, when a user with the `order` and `publish` keys of `FRAGRANCE` submits a fragrance PO, then the response is 409 `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`, the PO stays `DRAFT` with its version, and no approval row, no `SUBMITTED` change row, no registry row, and no sequence row is written | - | route test |
| AC52 | BR15 | Given a `PARTIALLY_RECEIVED` PO and a viewer with the amend key, when the detail opens, then the pencil is hidden and "Ubah PO" is shown; its section "Tanggal & Nomor PO" shows the blocked note, and the other sections stay editable | `/purchase/po/$slug` | UI test |
| AC53 | BR15 | Given an `ORDERED` PO with one Purchase receipt row, when a client sends `po_number_change` `AUTOMATIC`, then the response is 422 with the `HAS_RECEIPT` blocked text and the number does not change | - | route test |
| AC54 | BR3, BR4, BR5 | Given the numbers `POL20261203001`, `POL20260930005-A`, `FOM22092026-026`, `PRO20260827001`, `POL20261203000`, `FOM31022026-026`, `PRO2026051801`, `PO-202611-000124`, and `ALK120260506`, when the shared parser and the SQL series functions read them, then both give `POL:20261203` 1, `POL:20260930` 5, `FOM:2026` 26, `PRO:20260827` 1, and no series for the other five | - | shared test + migration test |
| AC55 | BR8 | Given the deployment has no fragrance prefix and a viewer with the amend key opens a fragrance PO, when the detail loads, then the pencil is hidden and the section "Tanggal & Nomor PO" of "Ubah PO" shows "Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem." | `/purchase/po/$slug` | UI test |
| AC56 | BR6 | Given the `POL` values `001` to `999` of 2026-12-01 are held, when the user moves a local PO without WO lines to PO date 2026-12-01 and saves, then the response is 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED`, nothing changes, and the sheet shows the message in its `Alert` and stays open | `/purchase/po/$slug` Ubah PO | route test + UI test |
| AC57 | BR1 | Given an import PO in `PENDING_APPROVAL` at version v with PO date 2026-12-03, no sequence row for `POI:20261203`, and no number that holds the `POI` value `001` of that day, when the approver approves it with idempotency key K, then it gets `POI20261203001` with version v + 1, one `APPROVED` change row, one activity log entry, exactly one new registry row, and `last_value` of `POI:20261203` at 1. When the approver sends the same approve with key K again, the response equals the first response, and the version, the change rows, the activity log entries, the registry rows, and `last_value` stay as after the approve. Route test through `app.request`, so the controller writes the log. The parallel and per-actor cases extend `po.flag-off-publish.test.ts:336`, `:347` | - | route test |
| AC58 | BR1 | Given the PO approval is off and a local `DRAFT` PO at version v with PO date 2026-12-04, no sequence row for `POL:20261204`, and no number that holds the `POL` value `001` of that day, when a user with the `order` and `publish` keys submits it with key K, then it gets `POL20261204001` with version v + 2, one approval row, one `SUBMITTED` and one `APPROVED` change row, one activity log entry, exactly one new registry row, and `last_value` of `POL:20261204` at 1. When the user sends the same submit with key K again, the response equals the first response and none of these values and counts change. Route test through `app.request`. The parallel and per-actor cases extend `po.flag-off-publish.test.ts:261`, `:287` | - | route test |
| AC59 | BR1 | Given the answer of "Setujui" is lost after the server approved, then the dialog stays open and read-only with "Status penyimpanan belum pasti" and "Kirim Ulang"; "Kirim Ulang" sends the same key, and the detail then shows the PO `ORDERED` with its number | `/purchase/po/$slug` | UI test + QA black box |
| AC60 | BR1 | Given the PO approval is off and the answer of the submit is lost after the server published, then the dialog shows the same uncertain state; "Kirim Ulang" sends the same key, and the detail then shows the PO `ORDERED` with its number | `/purchase/po/$slug` | UI test |
| AC61 | BR6, BR8 | Given approve or submit answers 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED` or `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`, then the dialog shows the server message in its `Alert` and offers no reload; given 409 `STALE_PURCHASE_ORDER_VERSION`, then the existing reload flow runs | `/purchase/po/$slug` | UI test |
| AC62 | BR12 | Given the user picks "Format baru" for `PO-202611-000124` and then picks another PO date, then the Select shows "Otomatis", and the request carries `po_date` and no `po_number_change` | `/purchase/po/$slug` Ubah PO | web logic test |
| AC63 | BR8 | Given a detail response without `number_series`, then the pencil is hidden, the section "Tanggal & Nomor PO" shows "Muat ulang halaman untuk mengubah tanggal dan nomor PO.", and the other sections stay editable | `/purchase/po/$slug` | UI test |
| AC64 | BR17 | Given two sends of the change action of AC17 with one key K run in parallel, then one changes the PO and the other returns the same response; the PO has one version step and one registry row for `POL20261201001` | - | route test (parallel) |
| AC65 | BR17 | Given an uncertain amend attempt and a detail refetch where the PO is now `RECEIVED`, then the page shows a warning `Alert` with "Buka Form"; "Buka Form" opens the sheet in its uncertain state | `/purchase/po/$slug` | UI test |
| AC66 | BR9, BR14 | Given a PO date change whose automatic number gets 409 `PURCHASE_ORDER_NUMBER_TAKEN` without a field, then the sheet shows "Nomor PO sudah dipakai" in its `Alert` and stays open; a manual value that is taken shows the same text at the sequence field | `/purchase/po/$slug` Ubah PO | UI test |
| AC67 | BR17 | Given user A saved the change action of AC17 with key K, when user B sends the same body with key K, then the request of B is a new command and gets 409 `STALE_PURCHASE_ORDER_VERSION` | - | route test |
| AC68 | BR17 | Given "Simpan" in "Ubah PO" is confirmed and the refresh of the detail fails, then a success toast shows, the sheet closes, and the detail shows "PO tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" | `/purchase/po/$slug` Ubah PO | UI test |
| AC69 | BR16 | Given an approve replay row and a submit replay row stored before the release, whose responses have no `number_series`, when each request is sent again with its key, then each response is 200 with the stored body | - | route test |
| AC70 | BR5, BR6 | Given the last automatic `POL` value of 2026-12-05 is `997`, the value `998` is free, and another PO holds the manual number `POL20261205999`, when the approver approves a local PO with PO date 2026-12-05, then its number is `POL20261205998`; when the approver approves a second one, then the response is 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED` | - | service test |
| AC71 | BR16 | Given four POs with the numbers `POL20261204001`, `POL20261203001`, `POI20261203001`, and `FOM03122026-027`, and a viewer with the `read` key of all three PO categories, when a client calls `GET /api/app/purchase/po?scope=all&sort_by=po_number&sort_order=asc`, then the order is `FOM03122026-027`, `POI20261203001`, `POL20261203001`, `POL20261204001` (text order, ASSUMPTION A4). The screen `/purchase/po` lists one category at a time ([flow-simplify ui.md](../flow-simplify/ui.md), user decision 2026-12-02): `?category=LOCAL&scope=all&sort_by=po_number&sort_order=asc` keeps the category and the sort, and lists `POL20261203001`, `POL20261204001` | `/purchase/po` | service test (order) + web logic test (URL mapping with the category) |
| AC72 | BR17 | Given an uncertain amend attempt and a refetch of the detail that answers 403, then the page shows "Status penyimpanan PO belum pasti." without PO data, with "Periksa Akses"; "Periksa Akses" refetches the detail | `/purchase/po/$slug` | UI test |
| AC73 | BR17 | Given an uncertain amend attempt, when the client capability check of the detail denies the PO, then the page stays mounted and shows "Status penyimpanan PO belum pasti." without PO data, with "Periksa Akses". When "Periksa Akses" gets the detail but the session permissions still deny it, the notice shows "Akses Anda berubah. Muat ulang halaman untuk melihat PO ini." with "Muat Ulang Halaman" | `/purchase/po/$slug` | UI test |
| AC74 | BR6 | Given `last_value` of `POL:20261205` is `997` and other POs hold the manual numbers `POL20261205998` and `POL20261205999`, when the approver approves a local PO with PO date 2026-12-05, then the response is 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `last_value` stays `997`, and the PO keeps its status and version and has no number | - | service test |

QA scope: report needed: black box AC1–AC74, white box BR1–BR17 (form, configuration, and number rule change).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Number squatting | A user saves the manual sequence value `999` on one prefix and sequence period | The number is saved. A manual value does not move `last_value`. Automatic numbers continue to the highest free value below `999`, then get 409. The history names the actor and the reason | BR5, BR6; po-number-edit BR12 | service test (AC49, AC70) | implemented |
| AB2 | Parallel approval | Two POs of one prefix and one sequence period are approved in parallel | Two different numbers; no duplicate; the second waits for the sequence row | BR5, D13, D14 | service test (held-lock race) | implemented |
| AB3 | Manual and automatic race | Two different POs: a manual sequence value `005` and an approval whose next free value is `005`, while `005` and `006` are free, run in parallel | Manual takes the sequence row first: it gets `005`, the approval then gets `006`. Approval first: it gets `005`, the manual gets 409 "Nomor PO sudah dipakai" | BR5, BR14, D14 | service test (held-lock race, both orders) | implemented |
| AB4 | Fragrance value on two dates | Two fragrance POs with different PO dates in one year save the manual sequence value `030` in parallel. The two number texts differ | One success; the other gets 409. One PO holds `030` in that year | BR14, D13, D14 (L321) | route test + parallel SQL test | implemented |
| AB5 | Cross-scope change | An actor with only `purchase:po:import:amend` changes the number of a PO of a fragrance supplier with source `IMPORT` | 403; nothing changes | S05; po-number-edit BR7 | route test | implemented |
| AB6 | Prefix chosen by the client | A client sends a prefix, a date, or a full number inside `po_number_change`, or the root field `po_number` | 400; the number does not change. The server alone sets the prefix and the date. The root `po_date` stays a valid field | BR2, BR13, S10 | route test (AC29, AC30) | implemented |
| AB7 | Old format by direct API | A client sends the root field `po_number` `PO-202612-000050` to the amend endpoint | 400 `VALIDATION_ERROR`; the number does not change | BR13, S10 | route test (AC29) | implemented |
| AB8 | Reuse of a retired number | A user tries the same text as a retired number of this PO, or a value that another PO holds in the series | 409 "Nomor PO sudah dipakai". A value of a retired number of this PO stays valid on another date when the text is new | BR14 | route test (AC32, AC42) | implemented |
| AB9 | Double submit and lost answer | The same change action is sent twice, or in parallel, with one idempotency key; or another user sends the same key | One effect; the repeat returns the first response (BR17). The key is scoped per actor: another user gets a new command (409 stale) | BR17, S11, D12 | route test (AC44, AC45, AC64, AC67) | implemented |
| AB10 | Lock-order deadlock | Two fragrance suppliers. PO A: `ORDERED`, a free PO with WOs of November and December 2026, PO date 2026-11-10. PO B: `PENDING_APPROVAL`, the December WO, PO date 2026-12-03. The WO has room for both allocations. The amend of A moves its PO date to 2026-11-12 (same month, so no RM lock) and changes the quantity of its December line; the approve of B runs in parallel. Both reach the sequence row `FOM:2026` | No deadlock: both take the work order rows before the sequence row, so one waits for the other | D14, T07 | service test (held-lock race: A holds the work order lock) | implemented |
| AB11 | Direct SQL around the guard | A SQL insert of `POL20260930005-A` for PO B after PO A got `POL20260930005`; a SQL update that sets `series_key` and `series_value` to null; a SQL update that changes `po_number` or `po_id`; or a SQL delete of a registry row of a PO that still exists | The insert fails with 23505. The first update keeps the columns computed from `po_number`. The identity update and the delete are refused. Deleting the PO still removes its rows by cascade | D13, L321 | parallel SQL test | implemented |
| AB12 | Direct SQL during an amend, same text | While an amend of PO A will register `POL20261201001`, a SQL insert of `POL20261201001` for A as a valid retired alias row (`current_po_id` null, `retired_at` and `retired_by` set) | The SQL insert waits on the PO row before any advisory lock. The amend commits; the insert then fails on the primary key (23505). No deadlock | D14 | held-lock SQL test | implemented |
| AB13 | Direct SQL during an amend, same value | While an amend of PO A registers `POL20261201001`, a SQL insert of `POL20261201001-A` for A as a valid retired alias row (`current_po_id` null, `retired_at` and `retired_by` set) | The SQL insert waits on the PO row, then succeeds: one PO may hold one value in two numbers. No deadlock | D14 | held-lock SQL test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| S10 | The request carries only the mode and the 3-digit sequence value (`po_number_change`). The server builds every number from the PO category, the configuration, and the PO date | A document number is an authority field; the client cannot choose a prefix or a date (AB6) |
| S11 | The change action requires an `idempotency_key`. The replay reuses `purchase_order_decision_requests` with the action `amend`; the hash covers the whole body without the key; the scope is per actor | Q22; the approve and submit pattern (`decision-request.shared.ts`) |
| H06 | Breaking change of the amend request: `po_number` is removed; `po_number_change` and a required `idempotency_key` are added. The API and the web app ship in one release. `number_series` on the detail response is additive and stays optional | BR13, BR17. The request schema is strict, so an old request gets 400 (AC29). The list rows and the stored replay snapshots parse the same response schema without the field (DESIGN r2 F1) |
| D13 | New table `purchase_order_number_sequences` with CHECKs; derived registry columns `series_key` and `series_value`; guard trigger `purchase_order_numbers_series_guard` with an advisory lock, not a unique index | One PO may hold one value in two numbers (BR10), and two legacy POs share one value (Q19). A trigger with its own lock is the repo pattern (L321, `purchase_order_numbers_equivalent_check`) |
| D14 | The sequence row of the target series is the last row lock of every number write; only the registry locks follow it, and the guard locks the owner PO row before its advisory lock. The full order per path is in [data.md](data.md#locks) | DESIGN r1 F1, r2 F2, r2 F4 (AB10, AB12) |
| D11 | The sequence table is never deleted by the application. No stored number is migrated | A counter; BR15 |
| S02 | The change action writes its activity log in the amend transaction (`logActivityForTransaction`); the controller logs only when the service did not and the call is not a replay. The `AMENDED` change row carries the old and the new number | AC44: one log per effect; the receipt pattern (`receipt.service.ts:491`, `receipt.controller.ts:25`) |
| S05 | No change: the amend key of the PO category. The number prefix gives no permission | AB5 |
| - (BR7) | The fragrance prefix is the environment value `PURCHASE_FRAGRANCE_PO_PREFIX`, checked at the API start | Q9; the pattern of `apps/api/src/config/env.ts` |
| - (BR5) | No sequence backfill. `last_value` starts at 0 and the search skips every held value | Old numbers were typed by users and have gaps and shared values (Codebase findings) |
| DS-O02 | The number choice is a `Select` with at most 3 options | Q23 (user); the existing block, no new dependency |
| DS-F04 | The edit stays in the "Ubah PO" sheet, which holds line items. This is an existing deviation that the user kept | D1 (user); `ui.md` |
| DS-M07, FS12 | The "Ubah PO" sheet and the approve and submit dialogs adopt the uncertain outcome through the shared outcome layer. One attempt slot per PO in `PurchaseOrderDetailPage` | Q22, Q24; `docs/DESIGN.md` Known Deviations: adopt when a write dialog is touched |
| DS-B05, DS-O03 | One icon-only pencil at the PO title opens the sheet; it is hidden when the viewer can never use it | `ui.md` |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user request and user message 2026-12-01; Q1 |
| C2 | Actors, permissions, scope | Clear | Existing approve, order, and amend keys per PO category (`purchase/internal/purchase-order.shared.ts:50-82`); no new key; AB5. No organization isolation: the fragrance prefix is one configuration value per deployment (Q9, S09) |
| C3 | Scope and non-goals | Clear | Q1, Q5, Q8, Q12 |
| C4 | Rules and examples | Clear | BR1–BR17, AC1–AC74 |
| C5 | Data, lifecycle, delete strategy | Clear | No migration of stored numbers (Q5); the registry keeps retired numbers; stored number forms read on 2026-12-01 (Codebase findings, L322) |
| C6 | States and transitions | Clear | No status change; the change block stays (Q5; `purchase-order.shared.ts:865-878`) |
| C7 | UX flow and list mode | Clear | The existing "Ubah PO" sheet, section "Tanggal & Nomor PO"; no new list (list mode N/A). Entry: a small pencil icon at the right of the PO title (the PO number) in the detail header (Q17) |
| C8 | Edge, failure, and abuse cases | Clear | AC12–AC16, AC26, AC29–AC35, AC38–AC74; AB1–AB13 |
| C9 | Integrations and background work | Clear | The integration API takes any `po_number` of 1–20 characters and resolves retired numbers (`po-number-six-digits` C9); no job |
| C10 | Non-functional, privacy, compliance | Clear | Cap 999 per prefix and sequence period (Q2, Q11); `VarChar(20)` fits 15 characters; the amend audit stays (S02); no personal data |
| C11 | Impact on modules and the contract | Clear | Codebase findings: `@erp/shared` manual number schema, purchase, forecast/rm sort, integration read, API configuration |
| C12 | Terminology | Clear | New terms in "Terms"; the user approved them at the Ready stop |
| C13 | Completion signal | Clear | AC1–AC74 |

## Clarifications

### Session 2026-12-01

- Q: Job type and tier → A: `feature`, tier Full: two tracks, a shared contract used by both apps, a migration, cross-module reads (agent; the user did not correct it)
- Roster (`start-feature` step 4; `feature-plan` copies it into `Execution Context`): run shape Pipeline; transport `orca`; orchestrator and doc author `claude:claude-fable-5-2` (this session); doc reviewer `codex:gpt-6.2-sol`, effort `high`; main executor (contract; solo: also `be`) `claude:opus`; `fe` executor `codex:gpt-6.1-terra`, effort `xhigh`; code reviewer `agy:gemini-4-neon-xhigh`; fallback code reviewer none; review cap 5 per stage; finish push + draft PR + CI check; GitHub tracking no; team mode `solo` (user)
- Q1: Which solution? → A: the new automatic format, and a change of old numbers through "Ubah PO" (user)
- Q2: Sequence width? The legend says `001`, the sample `POI202601050001` has 4 digits → A: 3 digits, `POI20260105001` (user)
- Q3: Prefix of a `FRAGRANCE` PO? → A: first "it follows the supplier source" (user; the default was [Guessing]). Replaced by the user message below and Q9
- Q4: Which date gives the date part? → A: the PO date (user)
- Q5: How do old numbers change, and for which POs? → A: through the UI, under the existing block: `ORDERED` without a Purchase receipt and without a QC incoming; no migration (user). The user first asked "kamu rewrite via db atau diberikan menu atau icon untuk edit nomor?"; the agent explained both ways, then the user chose the UI
- Q6: One `POI`/`POL` sequence per prefix, or one per day for all? → A: per prefix (user)
- Q7: The PO date of a numbered `POI`/`POL` PO moves to another day → A: the PO gets a new number of the new date; the old number is retired (user)
- Q8: Number input in the change action → A: the automatic number by default, and a manual 3-digit sequence value; the prefix and the date are fixed (user)
- User message: "Kode PRO untuk pembelian operasional (non Raw mat). Kode FOM, FOP, FOF untuk pembelian fragrance oil Mandalika, Performance, dan Flamboyan", samples `FOM22092026-026` and `PRO20260827001` (user)
- Q9: How does the ERP know the fragrance prefix? → A: "diambil dari env gimana jadi otomatis tahu gitu": one fragrance prefix per deployment, from the deployment configuration (user)
- Q10: Fragrance number form → A: as the sample, `<prefix><DDMMYYYY>-<NNN>` (user)
- Q11: When does the fragrance sequence restart? → A: per year (user)
- Q12: Is `PRO` in this change? → A: out of scope; operational purchases without raw materials are a separate feature (user)
- Q13: Automatic number after a manual sequence value → A: continue from the last automatic value and skip held values (user)
- Q14: A fragrance PO date moves inside one year → A: the sequence value stays, the date part follows (user)
- Q15: No fragrance prefix on a deployment → A: reject the fragrance PO only; other POs work (user; the default was [Guessing])
- Q16: Does the Purchase receipt number (`RCV-YYYYMM-NNNNNN`) change too? The user asked "nomor penerimaan ini yang mana? tapi bukannya harus disesuaikan dengan perubahan yang terjadi ya?" → A: it stays; a receipt reads the PO number through the PO relation (user)
- Q17: Entry control of the number change → A: a small pencil icon at the right corner of the PO title (the PO number) in the header (user)
- Ready stop → A: "1" (ya) (user)
- Data read after the Ready answer (`erp_mandalika_20261027`, read-only): the agent's claim "the ERP holds no operational purchase" was wrong; see Codebase findings
- Q18: How does the ERP know an operational PO (`PRO`)? 17 of 147 numbers carry `PRO` → A: `PRO` stays out of scope; a new operational PO gets `POL...` or `POI...` (user)
- Q19: What do the suffixes `-A` and `-B` mean? → A: legacy data only; the ERP gives no suffix; the base value counts as held (user)
- Q20: What is `ALK120260506`? → A: legacy data; it stays readable; no new rule (user; the default was [Guessing])
- ASSUMPTION A1: one deployment gives one fragrance prefix. A deployment that buys fragrance oil for two organizations is out of scope → default applies (shown at the Ready stop; the user did not change it). Basis: Q9
- ASSUMPTION A2: `POI`, `POL`, and both number forms are fixed in the ERP for every deployment; only the fragrance prefix is configuration → default applies (shown at the Ready stop)
- ASSUMPTION A3: the number prefix is read when the number is given. A later change of the supplier category or of the configured fragrance prefix does not change a given number; that number is then a non-conforming number (BR12) → default applies (shown at the Ready stop)
- ASSUMPTION A4: a sort by PO number orders new numbers by their stored text; fragrance numbers (`DDMMYYYY`) then do not sort by date. The numeric rule of old-format numbers stays (po-number-six-digits BR9) → default applies (shown at the Ready stop); `feature-design` may propose a sort key
- ASSUMPTION A5: a legacy number that matches the format of its PO, for example `POI20261003001`, is a conforming number. A `PRO...` number, a suffix number, and `ALK120260506` are non-conforming numbers; the user decides per PO whether to change one → default applies (shown at the Ready stop)
- ASSUMPTION A6: when BR10 would rebuild a retired number of the same PO, the PO gets the next automatic number of that year instead → default applied (shown at the Ready stop); now part of BR10 (DESIGN r1 F4, Q21)
- ASSUMPTION A7: a configured fragrance prefix with a wrong form stops the API start (AC14), as `envalid` does for every invalid value (`apps/api/src/config/env.ts:10`). `api.md` sets the error codes of AC15 and AC30 → default applies (shown at the Ready stop)

### Design session 2026-12-01

- D1: What does the pencil open? → A: the existing "Ubah PO" sheet, at the section "Tanggal & Nomor PO"; no new dialog (user)
- D2 (agent, shown in the start bundle): the number choice in the sheet has the options "Tetap" (or "Otomatis" when the date changes), "Format baru" (only for a non-conforming number on an unchanged date), and "Urutan manual". The control is a `Select` (Q23)
- D3 (agent, shown in the start bundle): the amend request changes shape (`po_number` out, `po_number_change` in). This is a breaking contract change (H06); the web app changes in the same branch
- D4 (agent): the error codes of ASSUMPTION A7 are `PURCHASE_FRAGRANCE_PREFIX_NOT_SET` and `PURCHASE_ORDER_NUMBER_EXHAUSTED`, both 409; AC30 gets 400, because the request has no field for a prefix or a date ([api.md](api.md))
- D6 (agent, DESIGN r1 F6): `po_number_change` `AUTOMATIC` with a changed PO date gets 422 (AC41). BR12 applies only on an unchanged date; a date change already gives the number of BR9 or BR10
- D5 (agent): a fragrance PO whose stored number is not in the fragrance format of its prefix gets the next automatic number when its PO date moves (BR10, second sentence); it holds no sequence value to keep ([flow.md](flow.md))

### DESIGN review r1 session 2026-12-01

- Model change: the user switched this session to `claude:claude-opus-5-5` (`/model`) after the DESIGN r1 launch. From then on, the orchestrator and doc author is `claude:claude-opus-5-5`. The family stays `anthropic`, so the doc reviewer (`codex`, `openai`) and the code reviewer (`agy`, `google`) stay independent
- Q21: A fragrance PO date moves inside one year and another PO holds its sequence value in that year (legacy data only) → A: the next automatic number of that year (user). BR10 now holds it, with ASSUMPTION A6 as a rule
- Q22: The answer of "Simpan" in "Ubah PO" is lost → A: an idempotency key and a replay for the change action, and the uncertain outcome in the sheet (user). New BR17
- Q23: Control of the number choice → A: `Select` (user); replaces the `ToggleGroup` of D2
- Review dispositions: `docs/reviews/2026-12-01-po-number-format-design-r1.md`

### DESIGN review r2 session 2026-12-01

- Q24: The approve and submit dialogs get the new 409 codes; how far do they change? → A: full adoption: they map the codes and adopt the outcome layer, as the "Ubah PO" sheet does (user)
- Review dispositions: `docs/reviews/2026-12-01-po-number-format-design-r2.md`
- DESIGN review r3: no user question; dispositions in `docs/reviews/2026-12-01-po-number-format-design-r3.md`
- DESIGN review r4: no user question; dispositions in `docs/reviews/2026-12-01-po-number-format-design-r4.md`
- DESIGN review r5 (the cap): no user question; dispositions in `docs/reviews/2026-12-01-po-number-format-design-r5.md`; one fix-only round r6 follows

## Ready

Ready: 2026-12-01, user (solo) — the Definition of Ready holds (`feature-discovery` step 7). After
the user's "ya", Q18–Q20 added one clause to BR5 and AC38; no other rule changed.

Design: `ui.md`, `api.md`, `data.md`, and `flow.md` written 2026-12-01; the DESIGN review loop runs
([r1](../../../reviews/2026-12-01-po-number-format-design-r1.md),
[r2](../../../reviews/2026-12-01-po-number-format-design-r2.md),
[r3](../../../reviews/2026-12-01-po-number-format-design-r3.md),
[r4](../../../reviews/2026-12-01-po-number-format-design-r4.md),
[r5](../../../reviews/2026-12-01-po-number-format-design-r5.md)). Next: ARC writes the plan
(`feature-plan`, solo: this session) after the DESIGN review is `APPROVED`.

## Open questions

- None.

# Forecast — Recommendation approval and automatic Draft PO

Status: designed (design 2026-12-24, DESIGN review r1 fixes applied, r2 pending)
Design: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md)
Owner modules: backend `apps/api/src/modules/application/forecast/rm/` and `apps/api/src/modules/application/purchase/po/`, contract `packages/shared/src/forecast/` and `packages/shared/src/purchase/`, frontend `apps/web/src/features/forecast/rm/` and `apps/web/src/features/purchase/`
Base path: `/api/app/forecast/rm` and `/api/app/purchase`
Plans: PENDING (`feature-plan` after design)
Replaces: the approval flow of [wo-signature](../wo-signature/README.md) BR12, BR21–BR29 and the manual "Tambah ke PO" of [wo-single-approval](../../purchase/wo-single-approval/README.md), for new units only (BR20)

## Purpose

PPIC prepares the RM Recommendation of each month. The Manager Supply Chain (Manager SC)
approves it. Today Purchase approves each Work Order (WO) and adds it to a PO by hand. This change
moves the second approval into the Recommendation, adds a Priority per WO, and creates the Draft
PO automatically at the second approval.

## Problem and impact

- Problem: the WO quantity passes three steps (maker sign-off, approval per WO, approver sign-off)
  and one manual step ("Tambah ke PO"). One unapproved WO blocks the approver sign-off of its whole
  unit (wo-signature BR26), and the unit blocks every PO of its WOs (BR28).
- Who: PPIC (prepares, signs level 1), Manager SC (approves, signs level 2), Purchase (works on the
  Draft PO after it exists).
- Outcome: one approval per unit by the Manager SC, with a signature. The approval creates the
  Draft POs in the same step. An empty unit gets a recorded confirmation instead of a rejection.
- Success signal: a unit goes from the PPIC submit to its Draft POs with two actions (submit, approve).
  No manual "Tambah ke PO" for a new unit. No duplicate Draft PO line for one WO.
- Non-goals: edit, change supplier, merge, or split of a Draft
  PO; PO commercial approval; PO tracking, delivery, and payment (request §16).
- Affected modules: `forecast/rm` (WO, sign-off, Recommendation screens and print), `purchase/po`
  (candidates, draft create, draft delete), `rbac` (new keys), `activity-log`.
- Affected data: `rm_work_orders`, `recommendation_sign_offs`, `rm_work_order_changes`,
  `purchase_orders`, `purchase_order_items`, `po_work_order_allocations`, `purchase_order_deletion_audits`.

## Codebase findings

- Exists: `RMWorkOrder` is one row per item, month, and source (`GENERAL`, `PRODEV`, `DISCONTINUE`).
  Its status is `DRAFT | APPROVED`, with `version` and an approval signature snapshot
  (`apps/api/prisma/schema.prisma:1097-1151`). It has no Priority field.
- Exists: `RecommendationSignOff` is one sign-off per unit: planning group (`FFO`, `FP_IMPORT`,
  `FP_LOCAL`, `TESTER`) and month, Prodev Projection and month, or Discontinue and month. It has the
  roles `MAKER` and `APPROVER`, a content fingerprint, and a `UserSignature` snapshot. Ended rows stay as
  history (`schema.prisma:1153-1184`, `schema.prisma:3106`).
- Exists: the stage of a unit is computed from its sign-offs: DRAFT, DIAJUKAN, DIRILIS (wo-signature
  BR21). The maker key is `forecast:rm:finalize` (`forecast/rm/sign-off/sign-off.route.ts:14`).
- Exists: approval per WO, single and bulk, with `purchase:po:<fragrance|local|import>:candidate-approve`,
  refused under act-as (`purchase/po/candidates/candidates.route.ts:47-73`). The bulk path is
  set-based and returns one result per row (`candidates.service.ts:163-279`).
- Exists: the bulk approval takes only an item with exactly one active preferred supplier of the
  route category (`candidates.service.ts:186-193`).
- Exists: "Tambah ke PO" takes the supplier from the request (`supplier_slug`), uses an idempotency
  key and a lock per supplier, and appends to an open draft of that supplier
  (`candidates.service.ts:91-118`, `candidates.service.ts:634`). It needs a DIRILIS unit (wo-signature BR28).
- Exists: `POWorkOrderAllocation` links a WO to a PO line with `allocated_qty` and `cancelled_qty`
  (`schema.prisma:2371-2385`). The approver revoke is refused while an allocation exists (BR27).
- Exists: `item_suppliers.unit_price` and `currency` are NOT NULL (`schema.prisma:5049-5053`);
  `min_buy` exists (`candidates.service.ts:354`). The draft line takes the base unit of the item
  (`candidates.service.ts:595`).
- Exists: a Draft PO is deleted with an audit row; the reason is optional
  (`packages/shared/src/purchase/po/po.schema.ts:278-281`, `purchase/po/deleted-draft/deleted-draft.route.ts:17`).
- Exists: PO cancel is per line and per quantity, for `ORDERED`, `PARTIALLY_RECEIVED`, and `RECEIVED`
  only (`purchase/internal/purchase-order.shared.ts:27-31`, `purchase/po/po.service.ts:1574`).
  A PO in `PENDING_APPROVAL` cannot be cancelled.
- Exists: a correction request on a `PENDING_APPROVAL` PO sets it back to `DRAFT`
  (`purchase/po/approval/approval.service.ts:327`).
- Exists: a sign on a unit without a WO returns 422 (wo-signature BR8).
- Affected: Prodev Work Orders use the same candidate approval keys and "Tambah ke PO" (product
  context, Prodev: "Stok dan PO tetap satu pool milik PPIC"). Prodev joins this flow (Q28).
- History: this is the third change of the approval flow. 2026-10-28 moved the quantity approval to
  the WO (wo-single-approval). 2026-11-24 added the maker and approver sign-offs and the release gate
  (wo-signature BR21–BR30, legacy cutover BR30).
- Practice: a requisition is released (approved) before a PO can be created from it; release codes
  can run in sequence, each one a prerequisite of the next. Source: SAP Help, release procedure for
  purchase requisitions (https://help.sap.com/saphelp_46C/helpdata/EN/75/ee150b55c811d189900000e8322d00/content.htm).
- Practice: the automatic PO creation from requisitions takes the supplier, price, and conditions from
  a fixed source of supply; a requisition without a source of supply fails. Source: SAP Help, automatic
  generation of POs from requisitions (https://help.sap.com/saphelp_46C/helpdata/EN/75/ee11e655c811d189900000e8322d00/content.htm);
  SAP Learning (https://learning.sap.com/courses/automating-procurement-processes/creating-purchase-orders-from-purchase-requisitions-automatically_b8ef4a72-74ae-4236-8f5f-a64a2ee52658).
- Practice: only the preparer changes a requisition during review; after approval the PO is generated
  from the approved lines. Source: Microsoft Learn, purchase requisition workflow
  (https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/purchase-requisitions-workflow).
- Recommendation: keep the unit and the sign-off rows of wo-signature. Add the Priority to the WO. Make
  the approver sign-off the one level-2 action that approves every WO of the unit and creates the Draft
  POs in one transaction. Remove the approval per WO and the manual "Tambah ke PO" for new units.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| PPIC | Set Priority, submit and sign level 1, revise | `forecast:rm:submit` (new) | every unit: General, Prodev, Discontinue (A13) | planned |
| PPIC | Edit the WO quantity (General, Discontinue) | `forecast:rm:workorder-write` (existing, unchanged, Q36) | the screen of the unit | implemented |
| PPIC | Edit the Prodev WO quantity, discard a Prodev WO, manage the Projection | `prodev:manage` (existing, unchanged, Q36) | Prodev Projection | implemented |
| Manager SC | Approve and sign level 2, bulk approve, reject, confirm empty | `forecast:rm:approve` (new) | every unit (A13) | planned |
| Purchase | Work on the Draft PO, submit it for approval, delete a Draft PO with a reason, cancel an ordered PO line | existing `purchase:po:<category>:*` keys | PO category | implemented |
| PPIC, Manager SC | Read the Kandidat WO page (purchase totals) | `forecast:rm:submit` or `forecast:rm:approve` | every unit | planned |
| Purchase (legacy) | Approve, correct, and "Tambah ke PO" for a legacy unit until BR27 closes | `purchase:po:<category>:candidate-approve` and `:candidate-correction` | legacy units only | implemented |

`forecast:rm:finalize` keeps only the period lock. The six keys `purchase:po:<fragrance|local|import>:candidate-approve`
and `:candidate-correction` serve legacy units only and close by BR27. Removing them from the registry is a later
chore (Q38). Purchase loses the Kandidat WO page for units of this flow (Q27). `prodev:manage` keeps the Projection
management and the Prodev WO quantity edit (Q36). One account may hold several keys (BR19). The two new keys are
granted to roles in the RBAC editor, not by the seed ([api.md](api.md#keys)).

## Scope

In scope:
- Priority per WO, set one by one or in bulk, with filter and totals.
- Level 1 (PPIC submit and signature) and level 2 (Manager SC approve and signature) per unit.
- Bulk approve (selected units or all ready units), bulk reject with a reason, bulk empty confirmation.
- Grouping choice Merge or Separate, with a preview of the Draft PO count.
- Automatic Draft PO at level 2, with a link from each line to its WO.
- Revision and new approval of an approved unit.
- Blocking indicators with cause, owner, and action on the list, detail, and form.
- Kandidat WO as a read-only page of purchase totals (A19), and the legacy actions for legacy units until BR27 closes them.

Out of scope:
- Edit, change supplier, merge, or split of a Draft PO; PO commercial approval; PO tracking,
  delivery, payment (request §16).
- Statuses "Generating PO" and "Generation Failed": the Draft PO is created in the approve
  transaction (BR10), so a failure stores nothing.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A Recommendation is one unit: one planning group (`FFO`, `FP_IMPORT`, `FP_LOCAL`, `TESTER`) and one month, one Prodev Projection and one month, or Discontinue and one month. Every unit uses this flow. | user 2026-12-24 (Q2, Q6, Q28; Q23 replaced) | service | planned |
| BR2 | Each WO has a Priority: `PRIORITY` or `NON_PRIORITY`. A new WO starts as `NON_PRIORITY`. The Priority belongs to the WO of that month; a new month starts again from `NON_PRIORITY`. | user 2026-12-24 (Q8) | DB default + service | planned |
| BR3 | PPIC changes the quantity and the Priority of a WO, one by one or in bulk, only while its unit is DRAFT, REVISION_REQUIRED, or CONFIRMED_EMPTY (BR14b). Otherwise 409. A change that moves a WO to another unit (a planning group change of its item) counts as a change of both units and follows the same rule (A14). Keys: Priority `forecast:rm:submit`; quantity `forecast:rm:workorder-write` (General, Discontinue) or `prodev:manage` (Prodev WO), Q36. | request §2.2, §9.1–9.2; Q36 | service | planned |
| BR4 | A unit has one approval stage: DRAFT, WAITING_APPROVAL, REVISION_REQUIRED, APPROVED, or CONFIRMED_EMPTY. The link to Draft POs is a separate fact (BR22), not a stage. | request §10 ("dicatat terpisah"); user Q5 | service | planned |
| BR5 | PPIC submit (level 1) of a unit with at least one WO with quantity > 0 needs every such WO item to have exactly one active preferred supplier. Otherwise 422 lists each blocked row with the item and the cause. | user 2026-12-24 (Q4); `candidates.service.ts:197-205` | service | planned |
| BR6 | The PPIC submit stores the signer, the time, the active signature snapshot, and the content fingerprint, as wo-signature BR4, BR9, and BR19. The unit moves to WAITING_APPROVAL. | wo-signature BR4, BR9, BR19 | service | planned |
| BR7 | Manager SC approve (level 2) of a WAITING_APPROVAL unit approves every WO of the unit with quantity > 0, stores the level-2 signature snapshot, and moves the unit to APPROVED. A changed fingerprint, or a level-1 sign-off id that is no longer the active one (BR12), returns 409 and stores nothing. | request §3.2; user Q12 | service | planned |
| BR8 | Bulk approve takes selected units or every ready unit. A unit that is not ready is not approved and gets its cause in the result. The other units are processed. The result counts approved units, confirmed empty units, created Draft POs, and skipped units. | request §4.3, §11.6; user Q9 | service + UI | planned |
| BR9 | Grouping applies to one approve action, across every unit and month in it. Merge: one Draft PO per supplier and currency. Separate: one Draft PO per supplier, currency, and Priority. The same item from two WOs of the action goes to different Draft POs (BR11). A Draft PO holds at most 100 lines (the PO limit); a larger group makes more Draft POs (A15). The screen asks the choice only when the two counts differ. | user 2026-12-24 (Q12, Q32, Q33, Q37); request §6.4; `po.schema.ts:193` | service + UI | planned |
| BR10 | The approve transaction creates new Draft POs; it never appends to an existing draft, and no legacy "Tambah ke PO" appends to a draft of this flow (A16). Each line: the WO item, the base item unit, the WO quantity above the quantity already allocated (BR16), and the unit price and currency of the preferred supplier link of that item. A draft has one currency. The approve does not change master prices. A quantity under `min_buy` is shown as information only. The `created_by` of each Draft PO is a system actor. The Manager SC is on the unit link and in the activity log. Purchase submits the Draft PO, and the Purchase approval hierarchy approves it (Q34). | user 2026-12-24 (Q5, Q13, Q32, Q34); `candidates.service.ts:595` | service | planned |
| BR11 | Each created line has exactly one allocation to its WO with the line quantity. The allocation stores the WO Priority at the time of the approve. The line keeps that Priority, also after Merge and also after a later Priority change of the WO. | request §7.2; Q33 | service + DB | planned |
| BR12 | A unit creates its Draft POs once per level-1 sign-off. The approve request carries the id of the level-1 sign-off that the user saw. Another id gets 409 (a later submit made a new sign-off). A repeat for a sign-off that is already approved returns the stored result and creates no second Draft PO. A parallel approve of the same unit creates one set. | request §4.3, §7.1; S11; A17 | service + DB unique | planned |
| BR13 | Manager SC reject of a WAITING_APPROVAL unit needs a reason (1–500 characters). The unit moves to REVISION_REQUIRED; the level-1 sign-off ends with the reason and stays in history. Bulk reject uses one reason for all selected units. | user 2026-12-24 (Q14); request §4.1 | service | planned |
| BR14 | A unit without a WO with quantity > 0 is empty and needs no PPIC submit. Manager SC confirms it one by one or in bulk for one month: the units of one request are in one month, else 400. The confirmation stores the signer, the time, the month, and the signature snapshot. It creates no Draft PO. The unit moves to CONFIRMED_EMPTY. This replaces wo-signature BR8 for new units. | user 2026-12-24 (Q3, Q18, Q24); request §5 | service | planned |
| BR14b | When a CONFIRMED_EMPTY unit later gets a WO with quantity > 0, the empty confirmation ends (history kept) and the unit is DRAFT again. | user 2026-12-24 (Q25); wo-signature BR9 precedent | service | planned |
| BR15 | PPIC may start a revision of an APPROVED unit only when every PO line that holds an allocation of a WO of the unit has open quantity 0 (the "Qty terbuka" of the PO coverage, in the unit of the PO line). A cancelled PO and a line that is fully received, cancelled, or settled as missing have open quantity 0. Otherwise 409 lists each linked PO with its number, supplier, status, and open quantity. | user 2026-12-24 (Q16, Q17, Q20, Q35) | service | planned |
| BR16 | A revision ends the level-1 and level-2 sign-offs of the unit (history kept), sets every WO of the unit back to DRAFT (its allocations stay), and moves the unit to REVISION_REQUIRED. A new WO quantity cannot be below the sum of (allocated − cancelled) over the allocations of that WO. A WO that has an allocation is never discarded or reset. The next approve approves every WO of the unit again and creates Draft PO lines only for the WO quantity above that sum. | user 2026-12-24 (Q20, Q35); request §9.4 | service | planned |
| BR17 | A delete of a Draft PO that holds a line from a Recommendation needs a reason. Other drafts keep the optional reason. | user 2026-12-24 (Q16) | service + contract | planned |
| BR18 | A PO in `PENDING_APPROVAL` is released for a revision through the existing correction request (back to `DRAFT`), then the draft delete of BR17. No new PO action. | user 2026-12-24 (Q21); `approval.service.ts:327` | none (existing) | planned |
| BR19 | Submit, approve, reject, and confirm empty are refused under act-as (403). Revise is allowed under act-as: it is not a signature. One account may hold both new keys and sign both levels; RBAC is the only control. | user 2026-12-24 (Q11, Q39); wo-signature BR16, BR26 | route | planned |
| BR20 | Cutover: a unit that has an active sign-off at the release time, or a WO that wo-signature BR30 counts as released (approved or allocated before the release time), finishes in the old flow (WO approval and "Tambah ke PO"). Every other unit uses this flow. One migration transaction stores the set of legacy units and the release time. A legacy unit never moves to this flow. | user 2026-12-24 (Q10); wo-signature BR30 | migration + service | planned |
| BR21 | The Kandidat WO page shows purchase totals only, for `forecast:rm:submit` or `forecast:rm:approve`. It has no WO approval, no correction, and no "Tambah ke PO" for units of this flow. Purchase keys no longer open it, except for legacy units under BR27. | user 2026-12-24 (Q7, Q26, Q27, Q38) | route + UI | planned |
| BR21b | The Prodev self-approval rule (the creator or the last updater never approves a Prodev WO) is replaced by the two signatures of BR6 and BR7 for new units. | user 2026-12-24 (Q28); `candidates.service.ts:229-230` | service | planned |
| BR22 | The unit panel on the Recommendation screen (RM per group, Prodev tab, Discontinue) shows the level-1 and level-2 signatures, the activity history (sign-off events, WO changes, Draft PO creation, deleted Draft POs), and the Draft POs per WO. There is no separate unit page. The PO detail shows the source unit of each line. | user 2026-12-24 (Q22, Q30) | API + UI | planned |
| BR23 | The print shows "Dibuat Oleh" = level-1 signature, "Diketahui Oleh" = level-2 signature or empty confirmation, and the box "( Direktur / CSCO )" without a signer. | user 2026-12-24 (Q15) | UI | planned |
| BR24 | Every blocked state shows its cause, its owner, and its action, as request §11.1, on the Recommendation screen and in the month approval panel. The row "Priority belum ditentukan" does not apply (BR2). A disabled button always shows its reason. The owner of a cause follows request §10 (status owner) and §13 (responsibility); a cause that the request does not list has a marked design owner in `ui.md` (A12). | request §11, §15 UI/UX; user Q8 | UI | planned |
| BR25 | Every write writes the activity log with the actor, the time, the change, the reason when there is one, and the document reference (request §14). | S02; request §14 | controller | planned |
| BR26 | Rule change of S4-1 BR11 (one active PO per item per month, `docs/modules/purchase/po-qc-items/README.md` BR11) for Recommendation lines only. A PO line that holds a WO allocation from this flow is outside that check on both sides: the check skips such a line in the PO that is being saved (create, replace, amend), and it ignores such a line when it looks for another PO that holds the item. The approve transaction does not run it. Every other PO line keeps BR11. Double buying stays blocked by the WO allocation cap (BR11, BR12). | user 2026-12-24 (Q29); `po.service.ts:1330`, `po.service.ts:1878-1883`, `amend.service.ts:176` | service | planned |
| BR27 | A legacy unit is finished when every WO of it is fully allocated: the sum of (allocated − cancelled) equals the WO quantity, and a WO with quantity 0 counts as finished. While at least one legacy unit is not finished, the old candidate keys open only the legacy units on Kandidat WO (approve, correction, "Tambah ke PO"). When no legacy unit is left unfinished, the old paths refuse with 409. Nobody sets a status; the system computes it on each request. | user 2026-12-24 (Q38) | service | planned |
| BR28 | A Draft PO of this flow is not a target of the legacy "Tambah ke PO", and Purchase cannot drop or lower a Recommendation allocation through a draft replace. Purchase deletes the whole draft with a reason (BR17). | A16, A18; `suppliers.service.ts:39-45`, `po.service.ts:1928-1937` | service | planned |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given FP_LOCAL January 2027 with 12 WOs, when PPIC submits FP_LOCAL January, then only that unit moves to WAITING_APPROVAL; FFO January stays DRAFT | Recommendation | service test |
| AC2 | BR2 | Given an RM was PRIORITY in December, when its January WO is created, then the January WO is NON_PRIORITY | Recommendation | service test |
| AC3 | BR3 | Given a DRAFT unit with 8 WOs, when PPIC sets 3 WOs to PRIORITY in bulk, then those 3 show PRIORITY and the totals show 3 Priority and 5 Non-Priority | Recommendation | service test |
| AC4 | BR3 | Given a WAITING_APPROVAL unit, when PPIC changes a WO quantity, then 409 and nothing changes | Recommendation | route test |
| AC5 | BR5 | Given a DRAFT unit where RM-005 has no active preferred supplier, when PPIC submits, then 422 lists "RM-005 — Supplier belum tersedia" and the unit stays DRAFT | Recommendation | route test |
| AC6 | BR6 | Given a DRAFT unit with complete data, when PPIC submits, then the sign-off stores the PPIC name, time, and signature, and the unit is WAITING_APPROVAL | Recommendation | service test |
| AC7 | BR7 | Given a WAITING_APPROVAL unit with 5 DRAFT WOs, when Manager SC approves it, then the 5 WOs are APPROVED with the level-2 signature and the unit is APPROVED | Recommendation | service test |
| AC8 | BR7 | Given PPIC changed the unit after the screen loaded (fingerprint differs), when Manager SC approves, then 409 and no WO or Draft PO is stored | Recommendation | route test |
| AC9 | BR8 | Given 3 units are ready, 1 is empty, and 1 is DRAFT, when Manager SC bulk approves all, then 3 are APPROVED, 1 is CONFIRMED_EMPTY when included, the DRAFT unit is skipped with "Belum diajukan PPIC", and the result shows the counts | Recommendation | service test |
| AC10 | BR9 | Given supplier A has 3 PRIORITY and 5 NON_PRIORITY IDR lines and supplier B has 2 NON_PRIORITY IDR lines in one action, when Merge, then 2 Draft POs; when Separate, then 3 Draft POs | Recommendation | service test |
| AC10b | BR9, BR10 | Given supplier A prices item X in IDR and item Y in USD, both NON_PRIORITY, in one action, when Merge, then 2 Draft POs (A in IDR, A in USD), each with one currency; when Separate, also 2 | Recommendation | service test |
| AC10c | BR9 | Given 130 NON_PRIORITY IDR lines of supplier A in one action, when Merge, then 2 Draft POs (100 and 30 lines) and the preview shows 2 | Recommendation | service test |
| AC11 | BR9 | Given FP_LOCAL January has 3 lines and TESTER January has 2 lines of supplier A in one approve action with Merge, then 1 Draft PO with 5 lines | Recommendation | service test |
| AC12 | BR9 | Given every line of the action is NON_PRIORITY, when the confirmation opens, then no grouping choice shows | Recommendation | UI test |
| AC13 | BR10 | Given supplier A already has an open Draft PO, when a unit with supplier A lines is approved, then a new Draft PO is created and the old draft is unchanged | - | service test |
| AC14 | BR10 | Given a WO of 40 kg and `min_buy` 100 kg, when approved, then the line quantity is 40 kg and the preview shows the MOQ information | Recommendation | service test |
| AC15 | BR11 | Given a PRIORITY WO of 40 kg merged with NON_PRIORITY lines, when approved, then its line has one allocation of 40 kg and Priority PRIORITY | - | service test |
| AC15b | BR11 | Given the same item X has a General WO of 30 kg and a Prodev WO of 20 kg in one action, when approved, then two Draft POs hold X, each with one line and one allocation (30 kg and 20 kg) | Recommendation | service test |
| AC15c | BR11 | Given a Draft PO line of a PRIORITY WO, when PPIC later sets that WO to NON_PRIORITY, then the PO line and the Draft PO per WO tab still show PRIORITY | PO | service test |
| AC16 | BR12 | Given two parallel approve requests for the same unit, when both run, then one creates the Draft POs and the other gets 409 or the same result; the unit has one set of Draft POs | - | race test |
| AC16b | BR12 | Given an approve request for level-1 sign-off S1, and the unit was approved, revised, and submitted again as S2 with the same content, when the old request arrives, then 409 and no Draft PO is created | - | service test |
| AC16c | BR12 | Given an approve that committed but lost its response, when the same request is sent again, then it returns the stored result with the Draft PO slugs and creates nothing | Recommendation | service test |
| AC17 | BR13 | Given a WAITING_APPROVAL unit, when Manager SC rejects it with the reason "Qty RM-003 terlalu besar", then the unit is REVISION_REQUIRED and the history shows the ended level-1 sign-off with the reason | Recommendation | service test |
| AC18 | BR13 | Given a WAITING_APPROVAL unit, when Manager SC rejects it without a reason, then 400 and nothing changes | Recommendation | route test |
| AC19 | BR14 | Given 15 empty units in January 2027, when Manager SC confirms all, then 15 units are CONFIRMED_EMPTY with the signer and time, and 0 Draft POs exist | Recommendation | service test |
| AC20a | BR14 | Given FFO February 2027 has no WO, when PPIC opens it, then it shows "Perlu konfirmasi kosong — Manager SC" and no submit action | Recommendation | UI test |
| AC20b | BR14b | Given FFO February 2027 is CONFIRMED_EMPTY, when a WO of 25 kg is created in it, then the confirmation is ended in the history and the unit is DRAFT | Recommendation | service test |
| AC20c | BR14b | Given FFO March 2027 was rejected once, then emptied and confirmed empty, when a WO of 25 kg is created in it, then the unit is DRAFT (not REVISION_REQUIRED) and PPIC can submit | Recommendation | service test |
| AC20d | BR14b | Given two WO writers save a WO in one CONFIRMED_EMPTY unit at the same time, when both commit, then the confirmation ends once, with one `ended_by` | - | race test |
| AC20e | BR14 | Given a confirm-empty request that holds units of January and February 2027, when sent, then 400 and nothing changes | Recommendation | route test |
| AC20 | BR14 | Given a unit with one WO of quantity 10, when Manager SC confirms it as empty, then 422 and the unit is unchanged | Recommendation | route test |
| AC21 | BR15 | Given an APPROVED unit whose WO is on an active Draft PO DPO-001, when PPIC starts a revision, then 409 lists "DPO-001 — Supplier A" | Recommendation | route test |
| AC22 | BR15, BR17 | Given Purchase deleted DPO-001 with a reason, when PPIC starts a revision, then the unit is REVISION_REQUIRED | Recommendation | service test |
| AC23 | BR16 | Given a WO of 100 kg with allocated 100 kg and cancelled 40 kg (the sum of allocated − cancelled is 60 kg) and every PO line has open quantity 0, when PPIC revises it to 80 kg and the unit is approved again, then every WO of the unit is approved again and one new Draft PO line of 20 kg (80 − 60) is created | Recommendation | service test |
| AC23b | BR16 | Given the same WO, when PPIC revises it to 50 kg (below the 60 kg allocated and not cancelled), then 422 "Qty tidak boleh di bawah qty yang sudah dialokasikan (60)" and nothing changes | Recommendation | route test |
| AC23c | BR16 | Given a WO with an allocation, when PPIC discards or resets it, then 409 and the allocation stays | Recommendation | route test |
| AC23d | BR16 | Given an APPROVED unit whose WO quantities do not change, when PPIC revises and submits again and Manager SC approves, then every WO is approved again with a new snapshot and no new Draft PO line is created | Recommendation | service test |
| AC24 | BR17 | Given a Draft PO with a line from a Recommendation, when Purchase deletes it without a reason, then 400 and the draft stays | PO | route test |
| AC25 | BR19 | Given an act-as session, when it approves a unit, then 403 | - | route test |
| AC26 | BR19 | Given a token without `forecast:rm:approve`, when it approves a unit, then 403; without a token, 401 | - | route test |
| AC27 | BR20, BR27 | Given FFO December 2026 was DIAJUKAN at the release time, when Purchase approves its WOs on Kandidat WO, then it works as before; FFO January 2027 without a sign-off uses this flow | Kandidat WO | service test |
| AC27b | BR20 | Given FFO November 2026 had a WO approved before the release time and no sign-off, then the migration lists FFO November 2026 as a legacy unit | - | migration test |
| AC27c | BR27 | Given every WO of every legacy unit is fully allocated, when Purchase calls the old approve or "Tambah ke PO" endpoint, then 409; while one legacy unit has an open WO, it works for that unit only | Kandidat WO | service test |
| AC28b | BR21 | Given a token with only `purchase:po:local:read`, when it opens Kandidat WO, then 403 | Kandidat WO | route test |
| AC28c | BR1, BR21b | Given a Prodev Projection unit for January 2027 submitted by PPIC, when Manager SC approves it, then its WOs are APPROVED and Draft POs exist, also when the Manager SC last updated a WO | Recommendation Prodev | service test |
| AC28 | BR21 | Given a unit of this flow, when Purchase calls the WO approve or "Tambah ke PO" endpoint for its WO, then 409 and nothing changes | Kandidat WO | route test |
| AC29 | BR22 | Given an APPROVED unit with 2 Draft POs, when PPIC opens the unit panel, then each WO shows its PO number and supplier | Recommendation | UI test |
| AC30 | BR23 | Given an APPROVED unit, when the print opens, then "Dibuat Oleh" shows the PPIC signature, "Diketahui Oleh" shows the Manager SC signature, and "( Direktur / CSCO )" has no signer | Print | visual |
| AC31 | BR24 | Given a WAITING_APPROVAL unit, when PPIC opens it, then the screen shows "Menunggu Approval Manager Supply Chain" and no enabled edit action | Recommendation | UI test |
| AC32 | BR25 | Given any submit, approve, reject, confirm, revision, or draft delete, when it succeeds, then one activity log row has the actor, time, change, and reference | - | route test |
| AC33 | BR26 | Given an active PO of January 2027 that holds item X and does not come from a Recommendation, when Manager SC approves a unit with a WO of X, then a new Draft PO line for X is created and the old PO is unchanged | Recommendation | service test |
| AC34 | BR26 | Given a Draft PO line of item X from a Recommendation, when Purchase saves another PO of the same month with item X, then the save succeeds; with an active PO that holds X and is not from a Recommendation, then 422 as before | - | service test |

| AC34b | BR26 | Given a Recommendation Draft PO with item X and an active ordinary PO of the same month that holds X, when Purchase saves the draft again (replace) or amends its date, then it succeeds | PO | service test |
| AC35 | BR19 | Given an act-as session, when it submits, rejects, or confirms empty, then 403 for each; when it starts a revision, then it works | - | route test |
| AC36 | BR18, BR17 | Given a PO in PENDING_APPROVAL from a unit, when Purchase requests a correction (back to DRAFT), deletes the draft with a reason, and PPIC revises, then the unit is REVISION_REQUIRED; when the same account that submitted the PO tries to approve it, then 403 (existing rule) | PO | service test |
| AC37 | BR10 | Given the Manager SC approves a unit, then each Draft PO has `created_by` = the system actor; the unit link and the activity log name the Manager SC; a Purchase user submits the draft and a Purchase approver approves it without a separation-of-duties error | PO | service test |
| AC38 | BR8, S10 | Given a bulk request that lists the same unit twice, when sent, then 400 and nothing changes | - | route test |
| AC39 | BR3, S05 | Given a Priority request that names a DRAFT unit and the id of a WO of a WAITING_APPROVAL unit, when sent, then 409 and no WO changes | Recommendation | route test |
| AC40 | BR3, BR14b | Given an item moves to another planning group, when the origin or destination unit is WAITING_APPROVAL or APPROVED, then 409; when the destination is CONFIRMED_EMPTY, then its confirmation ends | - | service test |
| AC41 | BR28 | Given a Recommendation Draft PO, when Purchase replaces it and drops or lowers a Recommendation allocation, then 409; when Purchase deletes it with a reason, then it works and the history shows the deleted draft | PO | service test |
| AC42 | BR9 | Given ready units of January and February 2027 in one Setujui dialog with Merge, then one Draft PO per supplier and currency holds lines of both months | Recommendation | service test |
| AC43 | BR8 | Given 201 ready units, when Manager SC chooses "Setujui Semua yang Siap", then the first 200 are approved and the dialog says that the rest need a second action | Recommendation | service test |
| AC44 | BR8, BR14 | Given a Setujui request with `include_empty` and units of two months, when sent, then 400; with one month, the empty units are confirmed | Recommendation | route test |
| AC45 | BR20, BR27 | Given a legacy unit, when a new endpoint (submit, approve, reject, confirm empty, revise) is called for it, then 409; given a new-flow unit, when an old sign or revoke endpoint is called, then 409 | - | route test |

QA scope: black box AC1–AC45 (with the lettered rows), white box BR1–BR28.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered quantity or price | Approve body carries a quantity, a price, or a supplier | 400 (strict schema); the server reads the WO and the preferred supplier | S10 | route test | planned |
| AB2 | Double approve | The same approve sent twice, or in parallel | One set of Draft POs; the second gets 409 or the stored result | S11 | race test | planned |
| AB3 | Change between view and approve | PPIC revises while Manager SC approves | The fingerprint check refuses the approve with 409 | D12–D14 | race test | planned |
| AB4 | Approve without the key | A token with only `forecast:rm:submit` approves | 403 | S01 | route test | planned |
| AB5 | Revision behind an open PO | PPIC revises a unit with an open PO allocation | 409 with the PO list | BR15 | route test | planned |
| AB6 | Silent draft delete | Purchase deletes a generated draft without a reason | 400 | BR17 | route test | planned |
| AB7 | Cross-unit Priority | A Priority request names one unit and the WO ids of another unit | 409; no WO changes | S05, S10 | route test | planned |
| AB8 | Stale approve | An old approve request is sent after revise and a new submit | 409; no Draft PO | BR12, S11 | service test | planned |
| AB9 | Bypass the delete reason | Purchase drops a Recommendation allocation through a draft replace | 409 | BR17, BR28 | service test | planned |
| AB10 | Hidden Projection | A user without `prodev:read` and without a unit key reads a Prodev unit by id | 403 | S05 | route test | planned |
| AB11 | Oversized bulk | A request with more than 200 units or more than 2000 WOs | 400 or 422 `RECOMMENDATION_BATCH_TOO_LARGE`; nothing changes | S22 | route test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | request §1; user 2026-12-24 |
| C2 | Actors, permissions, scope | Clear | Q19, Q26, Q27, Q36, Q38; A13 |
| C3 | Scope and non-goals | Clear | Q2, Q6, Q28 (Prodev in scope) |
| C4 | Rules and examples | Clear | BR1–BR28 with AC1–AC45 and the lettered rows |
| C5 | Data, lifecycle, delete strategy | Clear | sign-off history kept; draft delete with audit (Q16) |
| C6 | States and transitions | Clear | BR4, BR14, BR14b (Q24, Q25) |
| C7 | UX flow and list mode | Clear | unit panel on the existing Recommendation screens (Q22, Q30); no new list screen, so no list mode decision (Q31) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB11; BR12 |
| C9 | Integrations and background work | N/A | no queue: generate is synchronous (Q5) |
| C10 | Non-functional, privacy, compliance | Clear | per month: 4 groups + Discontinue + one unit per open Prodev Projection (BR1); audit BR25 |
| C11 | Impact on modules and the contract | Clear | Codebase findings |
| C12 | Terminology | Clear | "Priority", "Manager Supply Chain", "Confirmed Empty" come from the user request; `feature-design` adds them to `docs/product-context.md` |
| C13 | Completion signal | Clear | AC1–AC45 |

## SOP decisions

The single table of the design choices. `flow.md`, `data.md`, and `api.md` link here.

| Rule | Decision |
|---|---|
| D11 | Never delete a sign-off row or a legacy unit. A row ends. Allocations follow their Draft PO. The deletion audit keeps the sign-off ids |
| D12, D14 | The stage and sign-off checks run under the unit EXCLUSIVE lock. The global lock order is in `flow.md` → Lock order. A conditional update ends an empty confirmation once |
| D13 | Unique: the three active-row indexes of `recommendation_sign_offs`, the three legacy-unit indexes, the allocation-per-sign-off index. CHECK: end reason by role, end note bounds, empty confirmation role, approver link, allocation snapshot pair, legacy-unit shape, month, year (`data.md` → Data rules) |
| S01 | Two new keys. Every route has `requirePerm` or `requireAnyPerm` before the handler. The two keys cover every scope (A13). Keys are granted to roles in the RBAC editor |
| S02 | Every POST, PUT, PATCH, and DELETE writes the activity log, one batched call for many units (`logActivities`). The full reason is stored on the sign-off row, not only in the 255-character log text |
| S05 | A Priority or action request is checked against the unit after the lock. A WO id of another unit answers 409 |
| S10 | A strict body. The server reads the WO quantity, the Priority, the supplier, the price, and the currency |
| S11 | No `idempotency_key`. Each decision carries the sign-off id that the user saw, and the unique indexes judge a repeat (A17) |
| S14 | One account may hold both new keys and sign both levels (Q11). The Draft PO `created_by` is a system actor, so the PO creator rule never blocks Purchase (Q34) |
| S15, S22 | At most 200 units and 2000 WOs per request. A per-actor rate limit applies to preview and approve (A15) |
| H06 | Additive, except the candidates key set and the new code `RECOMMENDATION_FLOW_UNIT`. API and web deploy together |
| J02 | No queue job. The request runs in one transaction |
| A02, ADR 0030 point 5 | New edge E7: `purchase/po/recommendation-approval/` → `forecast/rm/internal/rm-work-order.shared.ts`. Edge E8: `item/` → `forecast/internal/sign-off/` for the planning group move gate (A14). `s1-allowed-edges.ts` and `slices.arch.test.ts:27` change in the plan <!-- verify with the S1 gate --> |
| BR26 | The BR11 check skips lines of this flow on both sides |

## Clarifications

### Session 2026-12-24

- Q1 (replaced by Q28): What is one Recommendation? → A: focus on the Recommendation without Prodev (user)
- Q2: The unit without Prodev? → A: planning group × month (user)
- Q3: What is an empty Recommendation? → A: a unit without a WO with quantity > 0 (user)
- Q4: Supplier of the automatic Draft PO? → A: exactly one active preferred supplier; a missing one blocks the submit (user)
- Q5: How is the Draft PO created? → A: synchronously in the approve transaction, always a new draft (user)
- Q6: Is Discontinue in the new flow? → A: yes (user)
- Q7: Kandidat WO page? → A: no approve and no "Tambah ke PO"; read-only for PPIC and Manager SC to see purchase totals (user)
- Q8: Priority default? → A: every month starts as Non-Priority; the Priority is not fixed on the RM (user)
- Q9: Bulk selection? → A: select stays, and approve all also exists (user)
- Q10: Cutover? → A: units with a sign-off at the release finish in the old flow (user)
- Q11: May one account sign both levels? → A: yes, RBAC only (user)
- Q12: Grouping scope in a bulk action? → A: per approve action, across units (user)
- Q13: Quantity under `min_buy`? → A: the approved quantity; MOQ is information only (user)
- Q14: Reject granularity? → A: the whole unit, reason required (user)
- Q15: Print boxes? → A: PPIC, Manager SC, and the "( Direktur / CSCO )" box for a wet signature (user)
- Q16: How does Purchase release a Draft PO? → A: the existing draft delete, with a required reason (user)
- Q17: Revision after the PO leaves Draft? → A: yes, through the existing PO cancel (user)
- Q18: What does the empty confirmation store? → A: a signature snapshot like level 2 (user)
- Q19: RBAC keys? → A: `forecast:rm:submit` and `forecast:rm:approve`; candidate keys retire after the cutover; `finalize` keeps the period lock (user)
- Q20 (math replaced by Q35): When does a revision open for an ordered PO? → A: when every allocation has no open quantity; a new draft only for the difference (user)
- Q21: Revision while the PO is `PENDING_APPROVAL`? → A: correction request back to Draft, then delete (user)
- Q22: Where is the trace Recommendation → WO → PO? → A: the unit panel on the existing Recommendation screen (changed 2026-12-24 from "unit detail page", see Q30); the PO detail shows the source unit (user)
- Q23 (replaced by Q28): How do Prodev WOs reach a PO? → A: the old flow stays for Prodev: WO approval and "Tambah ke PO" on Kandidat WO, `candidate-approve` kept for Prodev only (user)
- Q24: Does an empty unit need the PPIC submit? → A: no; it goes straight to the Manager SC confirmation (user)
- Q25: A CONFIRMED_EMPTY unit gets a WO with quantity > 0? → A: the confirmation ends, the unit is DRAFT again (user)
- Q26: Which key reads the Kandidat WO page? → A: `forecast:rm:submit` or `forecast:rm:approve` (user)
- Q27: Kandidat WO access for Purchase? → A: remove it; Purchase does not need the WO candidates after the simplification (user)
- Q28: How do Prodev WOs reach a PO? → A: Prodev joins this flow: PPIC submit, Manager SC approve, automatic Draft PO; Q23 is replaced (user)
- A2 (closed 2026-12-24, refined by Q36): a Prodev unit uses `forecast:rm:submit` and `forecast:rm:approve` for Priority, submit, revise, and approve. `prodev:manage` keeps the Projection management and the Prodev WO quantity edit.
- A1 (closed 2026-12-24, was an ASSUMPTION): no new list screen exists, so the list loading decision of `AGENTS.md` → Open decisions does not apply. The existing Recommendation tables keep their paged mode (take 25). See Q31.

### Session 2026-12-24 (design, user)

- Q29: Does the one-active-PO-per-item-per-month rule (S4-1 BR11) apply to Draft PO lines made by the approve? → A: no. Recommendation lines are outside the check; other lines keep it (BR26). Reason: the rule keys on the `po_date` month, so January and February units approved in one calendar month would collide.
- Q30: Is there a new page or menu entry for the unit list and the unit detail? → A: no ("gausah halaman baru, kan bisa di halaman rekomendasi"). The level-1 and level-2 actions, the bulk actions, the grouping choice, the blocking indicators, and the unit trace live on the existing Recommendation screens (RM per group, Prodev tab, Discontinue).
- Q31: List loading mode of the new screens? → A: not applicable; no new list screen. The existing tables keep paged mode, take 25.

### Session 2026-12-24 (DESIGN review r1, user decisions)

The DESIGN review r1 (`docs/reviews/2026-12-24-recommendation-approval-design-r1.md`) found rule conflicts. The user decided on 2026-12-24:

- Q32: Draft PO grouping and the currency (S1-F9, S2-F1, S3-F5)? → A: the group adds the currency. Merge = one Draft PO per supplier and currency. Separate = per supplier, currency, and Priority. The preview counts with this rule (BR9, BR10; AC10b) (user)
- Q33: The same item from two WOs in one action (replaces ASSUMPTION A5)? → A: the second goes to a separate Draft PO. BR11 keeps one allocation per line (BR9, BR11; AC15b) (user)
- Q34: Who is the creator of the automatic Draft PO (replaces ASSUMPTION A9)? → A: "yang mengajukan draft kan Purchase; WO approve langsung bentuk draft; Purchase tetap manage, approval tetap diajukan Purchase dan di-approve oleh RBAC Purchase sendiri". The `created_by` is a system actor. The Manager SC is on the unit link and in the activity log. Purchase submits the PO and the Purchase approval hierarchy approves it (BR10; AC37) (user)
- Q35: Revision math without pro rata (replaces ASSUMPTION A7)? → A: a revision opens when every PO line that holds an allocation of the unit has open quantity 0. The new WO quantity is at least the sum of (allocated − cancelled) of that WO. The next approve creates lines only for the WO quantity above that sum. ASSUMPTION A8 stays as a consequence: cancelled quantity comes back when the WO keeps its old quantity (BR15, BR16; AC23, AC23b) (user)
- Q36: Quantity edit keys (confirms ASSUMPTION A4, refines A2)? → A: no change. `forecast:rm:workorder-write` for General and Discontinue, `prodev:manage` for the Prodev WO. Priority, submit, and revise use `forecast:rm:submit`. A PPIC role holds both (BR3) (user)
- Q37: Several months in one approve? → A: yes. The approve dialog has a multi-month filter. One Draft PO per supplier and currency (and Priority on Separate) across the months of the action (BR9; AC42) (user)
- Q38: Legacy access (replaces ASSUMPTION A3)? → A: it closes by itself. A legacy unit is finished when every WO of it is fully allocated. While one is not finished, the old candidate keys open only legacy units. Then the old paths refuse. Removing the keys from the registry is a later chore (BR21, BR27; AC27c) (user)
- Q39: Revise under act-as (rejects ASSUMPTION A10)? → A: allowed. Only signed actions are refused (BR19; AC35) (user)

### Design assumptions (ARC, 2026-12-24)

These choices came up while the design turned the BR rows into API, data, and flow, and while it fixed the review findings. Each one is a design choice inside the approved rules. The start bundle confirms or changes them.

- ASSUMPTION A6: `po_date` of an approve draft is `addToPoDefaultDate(WO month)` when every WO of the draft has one month, otherwise the business today.
- ASSUMPTION A8: BR16 recreates the quantity that Purchase cancelled when the WO stays at its old quantity. PPIC lowers the WO to avoid it. Q35 keeps it.
- ASSUMPTION A11: no request has an `idempotency_key`. Each decision binds to the sign-off row that the user saw (A17), and the unique indexes judge a repeat (S11, see `flow.md` → Replay and idempotency).
- ASSUMPTION A12 (derived from the request, closed except where marked): the owner and action of each blocking cause follow request §10, §11.1, and §13 (PPIC, Manager SC, Purchase). A cause that the request does not list (supplier master, period lock, exchange rate, access) has a marked design owner in `ui.md`.
- ASSUMPTION A13: `forecast:rm:submit` and `forecast:rm:approve` cover every scope of unit (General, Prodev, Discontinue) for the actions, the preview, and the month list. The unit read of a Prodev screen still needs `prodev:read` on its own screen. The Sheet lists Prodev units for an approve holder, and its "Buka" link needs the read key of that screen.
- ASSUMPTION A14: a change of the planning group of an item (for example a preferred supplier change) moves its General WO to another unit. The change follows BR3 for the origin and the destination unit: it is refused when either is WAITING_APPROVAL or APPROVED. When the destination is CONFIRMED_EMPTY, the confirmation ends (BR14b).
- ASSUMPTION A15: a Draft PO holds at most 100 lines (`po.schema.ts:193`). A group of more lines makes more Draft POs in item order. A request holds at most 200 units and 2000 WOs, else 422 `RECOMMENDATION_BATCH_TOO_LARGE`. "Setujui Semua yang Siap" takes the first 200 ready units and says so.
- ASSUMPTION A16: a Draft PO that holds a Recommendation allocation is never a merge target of the legacy "Tambah ke PO" (`findMergeDrafts`), and the legacy flow never adds an allocation to it.
- ASSUMPTION A17: the approve, reject, and revise requests carry the id of the sign-off row that the user saw (level 1 for approve and reject, level 2 for revise). A row that is no longer active answers 409. A repeat for a row that already got the same decision answers 200 with the stored result and `replayed: true`.
- ASSUMPTION A18: a Draft PO replace keeps every Recommendation allocation unchanged (same WO, same quantity) or answers 409. Purchase deletes the draft with a reason to release them (BR28).
- ASSUMPTION A19: the "total pembelian" of Kandidat WO for a unit of this flow is per item and month: the sum of the APPROVED WO quantity, the sum of (allocated − cancelled), and the remaining quantity. It includes WOs that are fully allocated.
- ASSUMPTION A20: the deploy runs in this order: stop the API and the worker, run the migration (it fills the legacy set and the release time in one transaction), start the new API. The post-deploy check counts active sign-off rows that the legacy set misses; it must be 0.
- ASSUMPTION A21: a unit is empty only when it has no WO with quantity above 0. The empty-confirmation row stays active until a WO writer, a planning group move, or the next locked action of the unit ends it (flow.md → Stage computation).

## Ready

Ready: 2026-12-24, user (SA = mikaeladityan.99@gmail.com holder). The Definition of Ready holds: every category is Clear or N/A; the design assumptions A6, A8, A11–A21 of ARC go to the start bundle. A1 to A5, A7, A9, A10 are closed or replaced (Q32–Q39).

SA hand-off: screens exist, so `Next: SA` writes the `ui.md` requirements (`feature-design` step 6 part A), then `ARC`.
Run shape: pipeline through `orchestrator`, this session is the orchestrator only; doc and code work run in Orca worktrees (user 2026-12-24).

## Open questions

- None.

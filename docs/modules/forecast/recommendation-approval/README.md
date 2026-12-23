# Forecast — Recommendation approval and automatic Draft PO

Status: designed (design 2026-12-24, DESIGN review pending)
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
  route category (`candidates.service.ts:197-205`).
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
| PPIC | Edit WO quantity and Priority, submit and sign level 1, revise | `forecast:rm:submit` (new) | all units of the scope (BR1) | planned |
| Manager SC | Approve and sign level 2, bulk approve, reject, confirm empty | `forecast:rm:approve` (new) | all units of the scope (BR1) | planned |
| Purchase | Work on the Draft PO, delete a Draft PO with a reason, cancel an ordered PO line | existing `purchase:po:<category>:*` keys | PO category | implemented |
| PPIC, Manager SC | Read the Kandidat WO page (purchase totals) | `forecast:rm:submit` or `forecast:rm:approve` | all units | planned |

`forecast:rm:finalize` keeps only the period lock. The keys `purchase:po:<category>:candidate-approve`
and `purchase:po:<category>:candidate-correction` retire after the cutover (BR20). Purchase loses
the Kandidat WO page (Q27). ASSUMPTION A2: a Prodev unit uses the same two keys; `prodev:manage`
keeps the Projection management only. One account may hold both new keys (BR19).

## Scope

In scope:
- Priority per WO, set one by one or in bulk, with filter and totals.
- Level 1 (PPIC submit and signature) and level 2 (Manager SC approve and signature) per unit.
- Bulk approve (selected units or all ready units), bulk reject with a reason, bulk empty confirmation.
- Grouping choice Merge or Separate, with a preview of the Draft PO count.
- Automatic Draft PO at level 2, with a link from each line to its WO.
- Revision and new approval of an approved unit.
- Blocking indicators with cause, owner, and action on the list, detail, and form.
- Kandidat WO as a read-only page of purchase totals.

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
| BR3 | PPIC changes the quantity and the Priority of a WO, one by one or in bulk, only while its unit is DRAFT or REVISION_REQUIRED. Otherwise 409. | request §2.2, §9.1–9.2 | service | planned |
| BR4 | A unit has one approval stage: DRAFT, WAITING_APPROVAL, REVISION_REQUIRED, APPROVED, or CONFIRMED_EMPTY. The link to Draft POs is a separate fact (BR22), not a stage. | request §10 ("dicatat terpisah"); user Q5 | service | planned |
| BR5 | PPIC submit (level 1) of a unit with at least one WO with quantity > 0 needs every such WO item to have exactly one active preferred supplier. Otherwise 422 lists each blocked row with the item and the cause. | user 2026-12-24 (Q4); `candidates.service.ts:197-205` | service | planned |
| BR6 | The PPIC submit stores the signer, the time, the active signature snapshot, and the content fingerprint, as wo-signature BR4, BR9, and BR19. The unit moves to WAITING_APPROVAL. | wo-signature BR4, BR9, BR19 | service | planned |
| BR7 | Manager SC approve (level 2) of a WAITING_APPROVAL unit approves every WO of the unit with quantity > 0, stores the level-2 signature snapshot, and moves the unit to APPROVED. A changed fingerprint returns 409 and stores nothing. | request §3.2; user Q12 | service | planned |
| BR8 | Bulk approve takes selected units or every ready unit. A unit that is not ready is not approved and gets its cause in the result. The other units are processed. The result counts approved units, confirmed empty units, created Draft POs, and skipped units. | request §4.3, §11.6; user Q9 | service + UI | planned |
| BR9 | Grouping applies to one approve action, across every unit and month in it. Merge: one Draft PO per supplier. Separate: one Draft PO per supplier and Priority. The screen asks the choice only when the two counts differ. | user 2026-12-24 (Q12); request §6.4 | service + UI | planned |
| BR10 | The approve transaction creates new Draft POs; it never appends to an existing draft. Each line: the WO item, the base item unit, the WO quantity, and the unit price and currency of the preferred supplier. A quantity under `min_buy` is shown as information only. | user 2026-12-24 (Q5, Q13); `candidates.service.ts:595` | service | planned |
| BR11 | Each created line has one allocation to its WO with the full WO quantity. The line keeps the Priority of its WO, also after Merge. | request §7.2 | service + DB | planned |
| BR12 | A unit creates its Draft POs once per level-2 sign-off. A repeated or parallel approve of the same unit returns 409 or the stored result; it creates no second Draft PO. | request §4.3, §7.1; S11 | service + DB unique | planned |
| BR13 | Manager SC reject of a WAITING_APPROVAL unit needs a reason (1–500 characters). The unit moves to REVISION_REQUIRED; the level-1 sign-off ends with the reason and stays in history. Bulk reject uses one reason for all selected units. | user 2026-12-24 (Q14); request §4.1 | service | planned |
| BR14 | A unit without a WO with quantity > 0 is empty and needs no PPIC submit. Manager SC confirms it one by one or in bulk for one month. The confirmation stores the signer, the time, the month, and the signature snapshot. It creates no Draft PO. The unit moves to CONFIRMED_EMPTY. This replaces wo-signature BR8 for new units. | user 2026-12-24 (Q3, Q18, Q24); request §5 | service | planned |
| BR14b | When a CONFIRMED_EMPTY unit later gets a WO with quantity > 0, the empty confirmation ends (history kept) and the unit is DRAFT again. | user 2026-12-24 (Q25); wo-signature BR9 precedent | service | planned |
| BR15 | PPIC may start a revision of an APPROVED unit only when every allocation of its WOs has no open quantity (allocated − cancelled − received = 0). Otherwise 409 lists each linked PO with its number, supplier, and status. | user 2026-12-24 (Q16, Q17, Q20) | service | planned |
| BR16 | A revision ends the level-1 and level-2 sign-offs of the unit (history kept) and moves it to REVISION_REQUIRED. A new WO quantity cannot be below the received quantity of that WO. The next approve creates Draft PO lines only for the quantity above the quantity still allocated. | user 2026-12-24 (Q20); request §9.4 | service | planned |
| BR17 | A delete of a Draft PO that holds a line from a Recommendation needs a reason. Other drafts keep the optional reason. | user 2026-12-24 (Q16) | service + contract | planned |
| BR18 | A PO in `PENDING_APPROVAL` is released for a revision through the existing correction request (back to `DRAFT`), then the draft delete of BR17. No new PO action. | user 2026-12-24 (Q21); `approval.service.ts:327` | none (existing) | planned |
| BR19 | Submit, approve, reject, and confirm empty are refused under act-as (403). One account may hold both new keys and sign both levels; RBAC is the only control. | user 2026-12-24 (Q11); wo-signature BR16, BR26 | route | planned |
| BR20 | Cutover: a unit with an active sign-off at the release time finishes in the old flow (WO approval and "Tambah ke PO"). Every other unit uses this flow. The release time is stored once. | user 2026-12-24 (Q10); wo-signature BR30 precedent | migration + service | planned |
| BR21 | The Kandidat WO page shows purchase totals only, for `forecast:rm:submit` or `forecast:rm:approve`. It has no WO approval, no correction, and no "Tambah ke PO" for units of this flow. Purchase keys no longer open it. | user 2026-12-24 (Q7, Q26, Q27) | route + UI | planned |
| BR21b | The Prodev self-approval rule (the creator or the last updater never approves a Prodev WO) is replaced by the two signatures of BR6 and BR7 for new units. | user 2026-12-24 (Q28); `candidates.service.ts:240` | service | planned |
| BR22 | The unit panel on the Recommendation screen (RM per group, Prodev tab, Discontinue) shows the level-1 and level-2 signatures, the activity history, and the Draft POs per WO. There is no separate unit page. The PO detail shows the source unit of each line. | user 2026-12-24 (Q22, Q30) | API + UI | planned |
| BR23 | The print shows "Dibuat Oleh" = level-1 signature, "Diketahui Oleh" = level-2 signature or empty confirmation, and the box "( Direktur / CSCO )" without a signer. | user 2026-12-24 (Q15) | UI | planned |
| BR24 | Every blocked state shows its cause, its owner, and its action, as request §11.1, on the Recommendation screen and in the month approval panel. The row "Priority belum ditentukan" does not apply (BR2). A disabled button always shows its reason. | request §11, §15 UI/UX; user Q8 | UI | planned |
| BR25 | Every write writes the activity log with the actor, the time, the change, the reason when there is one, and the document reference (request §14). | S02; request §14 | controller | planned |
| BR26 | Rule change of S4-1 BR11 (one active PO per item per month, `docs/modules/purchase/po-qc-items/README.md` BR11) for Recommendation lines only. A PO line that holds a WO allocation from this flow is outside that check: the check ignores such a line when it looks for another PO that holds the item, and the approve transaction does not run it. Every other PO line keeps BR11. Double buying stays blocked by the WO allocation cap (BR11, BR12). | user 2026-12-24 (Q29); `po.service.ts:1330` | service | planned |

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
| AC10 | BR9 | Given supplier A has 3 PRIORITY and 5 NON_PRIORITY lines and supplier B has 2 NON_PRIORITY lines in one action, when Merge, then 2 Draft POs; when Separate, then 3 Draft POs | Recommendation | service test |
| AC11 | BR9 | Given FP_LOCAL January has 3 lines and TESTER January has 2 lines of supplier A in one approve action with Merge, then 1 Draft PO with 5 lines | Recommendation | service test |
| AC12 | BR9 | Given every line of the action is NON_PRIORITY, when the confirmation opens, then no grouping choice shows | Recommendation | UI test |
| AC13 | BR10 | Given supplier A already has an open Draft PO, when a unit with supplier A lines is approved, then a new Draft PO is created and the old draft is unchanged | - | service test |
| AC14 | BR10 | Given a WO of 40 kg and `min_buy` 100 kg, when approved, then the line quantity is 40 kg and the preview shows the MOQ information | Recommendation | service test |
| AC15 | BR11 | Given a PRIORITY WO of 40 kg merged with NON_PRIORITY lines, when approved, then its line has one allocation of 40 kg and Priority PRIORITY | - | service test |
| AC16 | BR12 | Given two parallel approve requests for the same unit, when both run, then one creates the Draft POs and the other gets 409 or the same result; the unit has one set of Draft POs | - | race test |
| AC17 | BR13 | Given a WAITING_APPROVAL unit, when Manager SC rejects it with the reason "Qty RM-003 terlalu besar", then the unit is REVISION_REQUIRED and the history shows the ended level-1 sign-off with the reason | Recommendation | service test |
| AC18 | BR13 | Given a WAITING_APPROVAL unit, when Manager SC rejects it without a reason, then 400 and nothing changes | Recommendation | route test |
| AC19 | BR14 | Given 15 empty units in January 2027, when Manager SC confirms all, then 15 units are CONFIRMED_EMPTY with the signer and time, and 0 Draft POs exist | Recommendation | service test |
| AC20a | BR14 | Given FFO February 2027 has no WO, when PPIC opens it, then it shows "Perlu konfirmasi kosong — Manager SC" and no submit action | Recommendation | UI test |
| AC20b | BR14b | Given FFO February 2027 is CONFIRMED_EMPTY, when a WO of 25 kg is created in it, then the confirmation is ended in the history and the unit is DRAFT | Recommendation | service test |
| AC20 | BR14 | Given a unit with one WO of quantity 10, when Manager SC confirms it as empty, then 422 and the unit is unchanged | Recommendation | route test |
| AC21 | BR15 | Given an APPROVED unit whose WO is on an active Draft PO DPO-001, when PPIC starts a revision, then 409 lists "DPO-001 — Supplier A" | Recommendation | route test |
| AC22 | BR15, BR17 | Given Purchase deleted DPO-001 with a reason, when PPIC starts a revision, then the unit is REVISION_REQUIRED | Recommendation | service test |
| AC23 | BR16 | Given a WO of 100 kg, allocated 100 kg, received 60 kg, cancelled 40 kg (open 0, still allocated 60 kg), when PPIC revises it to 80 kg and the unit is approved again, then one new Draft PO line of 20 kg is created | Recommendation | service test |
| AC23b | BR16 | Given the same WO, when PPIC revises it to 50 kg (below the 60 kg received), then 422 "Qty tidak boleh di bawah qty yang sudah diterima (60)" and nothing changes | Recommendation | route test |
| AC24 | BR17 | Given a Draft PO with a line from a Recommendation, when Purchase deletes it without a reason, then 400 and the draft stays | PO | route test |
| AC25 | BR19 | Given an act-as session, when it approves a unit, then 403 | - | route test |
| AC26 | BR19 | Given a token without `forecast:rm:approve`, when it approves a unit, then 403; without a token, 401 | - | route test |
| AC27 | BR20 | Given FFO December 2026 was DIAJUKAN at the release time, when Purchase approves its WOs on Kandidat WO, then it works as before; FFO January 2027 without a sign-off uses this flow | Kandidat WO | service test |
| AC28b | BR21 | Given a token with only `purchase:po:local:read`, when it opens Kandidat WO, then 403 | Kandidat WO | route test |
| AC28c | BR1, BR21b | Given a Prodev Projection unit for January 2027 submitted by PPIC, when Manager SC approves it, then its WOs are APPROVED and Draft POs exist, also when the Manager SC last updated a WO | Recommendation Prodev | service test |
| AC28 | BR21 | Given a unit of this flow, when Purchase calls the WO approve or "Tambah ke PO" endpoint for its WO, then 409 and nothing changes | Kandidat WO | route test |
| AC29 | BR22 | Given an APPROVED unit with 2 Draft POs, when PPIC opens the unit panel, then each WO shows its PO number and supplier | Recommendation | UI test |
| AC30 | BR23 | Given an APPROVED unit, when the print opens, then "Dibuat Oleh" shows the PPIC signature, "Diketahui Oleh" shows the Manager SC signature, and "( Direktur / CSCO )" has no signer | Print | visual |
| AC31 | BR24 | Given a WAITING_APPROVAL unit, when PPIC opens it, then the screen shows "Menunggu Approval Manager Supply Chain" and no enabled edit action | Recommendation | UI test |
| AC32 | BR25 | Given any submit, approve, reject, confirm, revision, or draft delete, when it succeeds, then one activity log row has the actor, time, change, and reference | - | route test |
| AC33 | BR26 | Given an active PO of January 2027 that holds item X and does not come from a Recommendation, when Manager SC approves a unit with a WO of X, then a new Draft PO line for X is created and the old PO is unchanged | Recommendation | service test |
| AC34 | BR26 | Given a Draft PO line of item X from a Recommendation, when Purchase saves another PO of the same month with item X, then the save succeeds; with an active PO that holds X and is not from a Recommendation, then 422 as before | - | service test |

QA scope: black box AC1–AC34, white box BR1–BR26.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered quantity or price | Approve body carries a quantity, a price, or a supplier | 400 (strict schema); the server reads the WO and the preferred supplier | S10 | route test | planned |
| AB2 | Double approve | The same approve sent twice, or in parallel | One set of Draft POs; the second gets 409 or the stored result | S11 | race test | planned |
| AB3 | Change between view and approve | PPIC revises while Manager SC approves | The fingerprint check refuses the approve with 409 | D12–D14 | race test | planned |
| AB4 | Approve without the key | A token with only `forecast:rm:submit` approves | 403 | S01 | route test | planned |
| AB5 | Revision behind an open PO | PPIC revises a unit with an open PO allocation | 409 with the PO list | BR15 | route test | planned |
| AB6 | Silent draft delete | Purchase deletes a generated draft without a reason | 400 | BR17 | route test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | request §1; user 2026-12-24 |
| C2 | Actors, permissions, scope | Clear | Q19, Q26, Q27; ASSUMPTION A2 (Prodev keys) |
| C3 | Scope and non-goals | Clear | Q2, Q6, Q28 (Prodev in scope) |
| C4 | Rules and examples | Clear | BR1–BR26 with AC1–AC34 and AC23b |
| C5 | Data, lifecycle, delete strategy | Clear | sign-off history kept; draft delete with audit (Q16) |
| C6 | States and transitions | Clear | BR4, BR14, BR14b (Q24, Q25) |
| C7 | UX flow and list mode | Clear | unit panel on the existing Recommendation screens (Q22, Q30); no new list screen, so no list mode decision (Q31) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB6; BR12 |
| C9 | Integrations and background work | N/A | no queue: generate is synchronous (Q5) |
| C10 | Non-functional, privacy, compliance | Clear | per month: 4 groups + Discontinue + one unit per open Prodev Projection (BR1); audit BR25 |
| C11 | Impact on modules and the contract | Clear | Codebase findings |
| C12 | Terminology | Clear | "Priority", "Manager Supply Chain", "Confirmed Empty" come from the user request; `feature-design` adds them to `docs/product-context.md` |
| C13 | Completion signal | Clear | AC1–AC34 |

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
- Q20: When does a revision open for an ordered PO? → A: when every allocation has no open quantity; the new quantity is not below the received quantity; a new draft only for the difference (user)
- Q21: Revision while the PO is `PENDING_APPROVAL`? → A: correction request back to Draft, then delete (user)
- Q22: Where is the trace Recommendation → WO → PO? → A: the unit panel on the existing Recommendation screen (changed 2026-12-24 from "unit detail page", see Q30); the PO detail shows the source unit (user)
- Q23 (replaced by Q28): How do Prodev WOs reach a PO? → A: the old flow stays for Prodev: WO approval and "Tambah ke PO" on Kandidat WO, `candidate-approve` kept for Prodev only (user)
- Q24: Does an empty unit need the PPIC submit? → A: no; it goes straight to the Manager SC confirmation (user)
- Q25: A CONFIRMED_EMPTY unit gets a WO with quantity > 0? → A: the confirmation ends, the unit is DRAFT again (user)
- Q26: Which key reads the Kandidat WO page? → A: `forecast:rm:submit` or `forecast:rm:approve` (user)
- Q27: Kandidat WO access for Purchase? → A: remove it; Purchase does not need the WO candidates after the simplification (user)
- Q28: How do Prodev WOs reach a PO? → A: Prodev joins this flow: PPIC submit, Manager SC approve, automatic Draft PO; Q23 is replaced (user)
- ASSUMPTION A2: a Prodev unit uses `forecast:rm:submit` and `forecast:rm:approve`; `prodev:manage` keeps the Projection management only.
- A1 (closed 2026-12-24, was an ASSUMPTION): no new list screen exists, so the list loading decision of `AGENTS.md` → Open decisions does not apply. The existing Recommendation tables keep their paged mode (take 25). See Q31.

### Session 2026-12-24 (design, user)

- Q29: Does the one-active-PO-per-item-per-month rule (S4-1 BR11) apply to Draft PO lines made by the approve? → A: no. Recommendation lines are outside the check; other lines keep it (BR26). Reason: the rule keys on the `po_date` month, so January and February units approved in one calendar month would collide.
- Q30: Is there a new page or menu entry for the unit list and the unit detail? → A: no ("gausah halaman baru, kan bisa di halaman rekomendasi"). The level-1 and level-2 actions, the bulk actions, the grouping choice, the blocking indicators, and the unit trace live on the existing Recommendation screens (RM per group, Prodev tab, Discontinue).
- Q31: List loading mode of the new screens? → A: not applicable; no new list screen. The existing tables keep paged mode, take 25.

### Design assumptions (ARC, 2026-12-24)

These gaps came up while the design turned the BR rows into API, data, and flow. Each one is a design choice. The start bundle confirms or changes them.

- ASSUMPTION A3: the candidates read key set is any of `forecast:rm:submit`, `forecast:rm:approve`, and the old purchase candidate keys. This satisfies AC27 (old-flow units stay reachable for Purchase) and AC28b (a read-only purchase key gets 403). An old key shows old-flow units only.
- ASSUMPTION A4: the quantity edit of a WO keeps the existing key `forecast:rm:workorder-write`. The Actors section lists `forecast:rm:submit` for it. A PPIC role holds both keys.
- ASSUMPTION A5: BR11 gives one allocation per line. When one draft holds the same item and unit from two WOs (for example General and Prodev), the design makes one line with two allocations. The line Priority is PRIORITY if any of its WOs is PRIORITY. In Separate grouping a draft holds one Priority only.
- ASSUMPTION A6: `po_date` of an approve draft is `addToPoDefaultDate(WO month)` when every WO of the draft has one month, otherwise the business today.
- ASSUMPTION A7: the service does not track the received quantity per allocation. BR15, BR16, and AC23b use the received quantity of the PO line, split over its allocations pro rata to the allocation share.
- ASSUMPTION A8: BR16 recreates the quantity that Purchase cancelled when the WO stays at its old quantity. PPIC lowers the WO to avoid it.
- ASSUMPTION A9: the Manager SC is `created_by` of the Draft POs of an approve. This can touch the separation of duties of the PO approval. The plan checks it.
- ASSUMPTION A10: Revise is refused under act-as, as submit, approve, reject, and confirm empty (an extension of BR19).
- ASSUMPTION A11: no request has an `idempotency_key`. The active-row and allocation unique indexes judge a repeat (S11, see `flow.md` → Replay and idempotency).
- ASSUMPTION A12: the owner of each blocking cause in `ui.md` is a design choice, because the text of request §11.1 is not in the repository.

## Ready

Ready: 2026-12-24, user (SA = mikaeladityan.99@gmail.com holder). The Definition of Ready holds: every category is Clear or N/A; ASSUMPTION A2 and A3–A12 (design assumptions of ARC) go to the start bundle. A1 is closed.

SA hand-off: screens exist, so `Next: SA` writes the `ui.md` requirements (`feature-design` step 6 part A), then `ARC`.
Run shape: pipeline through `orchestrator`, this session is the orchestrator only; doc and code work run in Orca worktrees (user 2026-12-24).

## Open questions

- None.

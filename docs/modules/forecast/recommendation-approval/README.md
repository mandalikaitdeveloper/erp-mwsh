# Forecast — Recommendation approval and automatic Draft PO

Status: designed (design 2026-12-24, DESIGN review r1, r2, and r3 fixes applied, r4 pending)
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
- Exists: the idempotency primitive `hashRequest` and `assertSameRequest` (`apps/api/src/lib/idempotency.ts`), and
  tables with a unique `(idempotency_scope, idempotency_key)` and a request hash (`schema.prisma:1438-1447`,
  `2107-2115`). The PO commands store the key, the hash, and the first result in one table
  (`purchase/internal/purchase-request-replay.shared.ts:1-40`). The new actions reuse this pattern (BR12).
- Exists: `POWorkOrderAllocation` links a WO to a PO line with `allocated_qty` and `cancelled_qty`
  (`schema.prisma:2371-2385`). The approver revoke is refused while an allocation exists (BR27).
- Exists, and wrong today: the allocation `cancelled_qty` has a unit conflict. `allocated_qty` is in the item unit
  (`purchase-order.shared.ts:466-474`). The PO cancel checks `item cancel_qty = sum(allocation cancel_qty) +
  manual_cancel_qty` in the line unit (`purchase-order.shared.ts:240-253`), then adds the allocation `cancel_qty` to
  `cancelled_qty` without a conversion (`po.service.ts:1634-1700`). The web cancel dialog fills each allocation bucket up
  to `active_qty`, which is in the item unit (`cancel-dialog.tsx:54-69`). No production row is wrong yet: the ratio
  column `item_unit_ratio_n` does not exist there (read-only probe 2026-12-24 on the three deployments). The defect ships
  with item release 1. The user decided to fix it on this branch (Q40, BR29).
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
| PPIC | Set Priority, submit and sign level 1, revise. The role also holds the read key of its screens | `forecast:rm:submit` (new), `forecast:rm:read` (existing) | every unit: General, Prodev, Discontinue (A13) | planned |
| PPIC | Edit the WO quantity (General, Discontinue) | `forecast:rm:workorder-write` (existing, unchanged, Q36) | the screen of the unit | implemented |
| PPIC | Edit the Prodev WO quantity, discard a Prodev WO, manage the Projection | `prodev:manage` (existing, unchanged, Q36) | Prodev Projection | implemented |
| Manager SC | Approve and sign level 2, bulk approve, reject, confirm empty. The role also holds the read key that opens the Recommendation screens and the month approval panel (the RM route guard needs `forecast:rm:read`) | `forecast:rm:approve` (new), `forecast:rm:read` (existing); `prodev:read` for the Prodev screen | every unit (A13) | planned |
| Purchase | Work on the Draft PO, submit it for approval, delete a Draft PO with a reason, cancel an ordered PO line | existing `purchase:po:<category>:*` keys | PO category | implemented |
| PPIC, Manager SC | Read the Kandidat WO page (purchase totals) | `forecast:rm:submit` or `forecast:rm:approve` | every unit | planned |
| Purchase (legacy) | Approve, correct, and "Tambah ke PO" for a legacy unit until BR27 closes | `purchase:po:<category>:candidate-approve` and `:candidate-correction` | legacy units only | implemented |

`forecast:rm:finalize` keeps only the period lock. The six keys `purchase:po:<fragrance|local|import>:candidate-approve`
and `:candidate-correction` serve legacy units only and close by BR27. Removing them is a later chore (Q38). The chore
starts when no legacy unit is unfinished. Its scope: the six keys in `permissions.ts`, the old routes and endpoints of
[api.md](api.md#legacy-endpoints), the role grants of these keys (a data-preserving migration), the legacy branch of the
unit panel, and the web route guards and the legacy actions of the Kandidat WO tab. Until then the read
`approvers` returns the boxes of unfinished legacy units only, and an empty list when none is left (R25). Purchase loses the Kandidat WO page for units of this flow (Q27). `prodev:manage` keeps the Projection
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
| BR3 | PPIC changes the quantity and the Priority of a WO, one by one or in bulk, only while its unit is DRAFT, REVISION_REQUIRED, or CONFIRMED_EMPTY (BR14b). Otherwise 409. A change that moves a WO to another unit (a planning group change of its item) counts as a change of both units and follows the same rule (A14). A move that carries a WO of a legacy unit that is not finished, or a WO that is APPROVED or holds an allocation, answers 409 (A28). Keys: Priority `forecast:rm:submit`; quantity `forecast:rm:workorder-write` (General, Discontinue) or `prodev:manage` (Prodev WO), Q36. | request §2.2, §9.1–9.2; Q36 | service | planned |
| BR4 | A unit has one approval stage: DRAFT, WAITING_APPROVAL, REVISION_REQUIRED, APPROVED, or CONFIRMED_EMPTY. The link to Draft POs is a separate fact (BR22), not a stage. | request §10 ("dicatat terpisah"); user Q5 | service | planned |
| BR5 | PPIC submit (level 1) of a unit with at least one WO with quantity > 0 needs every such WO item to have exactly one active preferred supplier. Otherwise 422 lists each blocked row with the item and the cause. | user 2026-12-24 (Q4); `candidates.service.ts:186-193` | service | planned |
| BR6 | The PPIC submit stores the signer, the time, the active signature snapshot, and the content fingerprint, as wo-signature BR4, BR9, and BR19. The unit moves to WAITING_APPROVAL. | wo-signature BR4, BR9, BR19 | service | planned |
| BR7 | Manager SC approve (level 2) of a WAITING_APPROVAL unit approves every WO of the unit with quantity > 0, stores the level-2 signature snapshot, and moves the unit to APPROVED. Three values must be equal: the fingerprint of the request, the fingerprint of the unit content now, and the fingerprint stored on the active level-1 sign-off. A level-1 sign-off id that is no longer the active one (BR12) also fails. Any difference returns 409 `SIGN_OFF_STALE` and stores nothing. | request §3.2; user Q12 | service | planned |
| BR8 | Bulk approve takes selected units or every ready unit, in two kinds of entry: a ready unit (it carries its level-1 sign-off id) and an empty unit (BR14, one month). The screen sends only these two kinds. A selected unit that is not ready (no active level-1 sign-off) shows its cause in the dialog and is not sent. A unit that changed after the screen read it is not approved and gets its cause in the result. The other units are processed. The result counts approved units, confirmed empty units, created Draft POs, and skipped units. "Setujui Semua yang Siap" reads the ready units from the server in pages, not from the page the screen shows. A ready unit is a new-flow unit in WAITING_APPROVAL with no cause that the approve would skip, also not a stale fingerprint. An empty unit for the approve is a new-flow unit with no WO above 0 and no confirmation: not a legacy unit, not a CONFIRMED_EMPTY unit. The dialog fills the ready units up to the request cap minus the empty units that it adds, and says how many wait for a second action (R24). | request §4.3, §11.6; user Q9 | service + UI | planned |
| BR9 | Grouping applies to one approve action, across every unit and month in it. Merge: one Draft PO per supplier and currency. Separate: one Draft PO per supplier, currency, and Priority. The same item from two WOs of the action goes to different Draft POs (BR11). A Draft PO holds at most 100 lines (the PO limit); a larger group makes more Draft POs (A15). The screen asks the choice only when the two counts differ. | user 2026-12-24 (Q12, Q32, Q33, Q37); request §6.4; `po.schema.ts:193` | service + UI | planned |
| BR10 | The approve transaction creates new Draft POs; it never appends to an existing draft, and no legacy "Tambah ke PO" appends to a draft of this flow (A16). Each line: the WO item, the base item unit, the WO quantity above the quantity already allocated (BR16), and the unit price and currency of the preferred supplier link of that item. A draft has one currency. The approve does not change master prices. A quantity under `min_buy` is shown as information only. The `created_by` of each Draft PO is a system actor. The Manager SC is on the unit link and in the activity log. Purchase submits the Draft PO, and the Purchase approval hierarchy approves it (Q34). | user 2026-12-24 (Q5, Q13, Q32, Q34); `candidates.service.ts:595` | service | planned |
| BR11 | Each created line has exactly one allocation to its WO with the line quantity. The allocation stores the WO Priority at the time of the approve. The line keeps that Priority, also after Merge and also after a later Priority change of the WO. | request §7.2; Q33 | service + DB | planned |
| BR12 | Every signed request (submit, approve, reject, confirm empty, revise) carries an `idempotency_key`. The server stores the key, a hash of the request, and the first result in one row, in the transaction of the action, for every success status (200 and 201). The same key and hash returns the stored result with `replayed: true` and status 200: the Draft PO slugs of the first run stay in it, also after Purchase deleted a draft. The same key with another hash answers 409 `IDEMPOTENCY_CONFLICT`. A new dialog open uses a new key. Each unit entry also carries the id of the row it saw: the active level-1 sign-off for approve and reject, the active level-2 sign-off for revise, and the lifecycle id for submit and confirm empty. The lifecycle id is the id of the active row by stage, or, with no active row, the id of the latest row of the unit in a monotonic order (never a timestamp). A request with an id that is no longer the current one answers 409 and stores nothing, so an old request never acts on a later cycle. An approve whose level-1 id is the one that the active level-2 row already approved answers `ALREADY_APPROVED`, not a stale error. The server checks the key before every bound check and every state check, then the unit. A parallel approve of the same unit creates one set. | request §4.3, §7.1; S11; A17, A22 | service + DB unique | planned |
| BR13 | Manager SC reject of a WAITING_APPROVAL unit needs a reason (1–500 characters). The unit moves to REVISION_REQUIRED; the level-1 sign-off ends with the reason and stays in history. Bulk reject uses one reason for all selected units. The reject needs the fingerprint of the request to equal the fingerprint of the unit now. It does not need it to equal the stored level-1 fingerprint, so a unit that changed after level 1 can still be rejected after a reload. | user 2026-12-24 (Q14); request §4.1 | service | planned |
| BR14 | A unit without a WO with quantity > 0 is empty and needs no PPIC submit. Manager SC confirms it one by one or in bulk for one month: the units of one request are in one month, else 400. In the approve request an empty unit is a separate kind of entry that carries no level-1 sign-off id (BR8). The confirmation stores the signer, the time, the month, and the signature snapshot. It creates no Draft PO. The unit moves to CONFIRMED_EMPTY. This replaces wo-signature BR8 for new units. | user 2026-12-24 (Q3, Q18, Q24); request §5 | service | planned |
| BR14b | When a CONFIRMED_EMPTY unit later gets a WO with quantity > 0 (a new WO, an edit above 0, or a move of a WO above 0 into the unit), the empty confirmation ends (history kept) and the unit is DRAFT again. A WO with quantity 0 does not end it. | user 2026-12-24 (Q25); wo-signature BR9 precedent | service | planned |
| BR15 | PPIC may start a revision of an APPROVED unit only when every PO line that holds an allocation of a WO of the unit has open quantity 0 (the "Qty terbuka" of the PO coverage, in the unit of the PO line). A cancelled PO and a line that is fully received, cancelled, or settled as missing have open quantity 0. Otherwise 409 lists each linked PO with its number, supplier, status, and open quantity. | user 2026-12-24 (Q16, Q17, Q20, Q35) | service | planned |
| BR16 | A revision ends the level-1 and level-2 sign-offs of the unit (history kept), sets every approved WO of the unit back to DRAFT (its allocations stay), and moves the unit to REVISION_REQUIRED. A new WO quantity cannot be below the sum of (allocated − cancelled) over the allocations of that WO. A WO that has an allocation, also one that is fully cancelled, is never discarded or reset. The next approve approves every WO of the unit with quantity above 0 again and creates Draft PO lines only for the WO quantity above that sum. The allocated and cancelled quantities are in the unit of the item (the WO unit). A PO cancel is in the unit of the PO line, so the cancel converts it with the line ratio before it compares and stores the allocation cancel (A24, BR29). | user 2026-12-24 (Q20, Q35); request §9.4 | service | planned |
| BR17 | A delete of a Draft PO that holds a line from a Recommendation needs a reason. Other drafts keep the optional reason. | user 2026-12-24 (Q16) | service + contract | planned |
| BR18 | A PO in `PENDING_APPROVAL` is released for a revision through the existing correction request (back to `DRAFT`), then the draft delete of BR17. No new PO action. | user 2026-12-24 (Q21); `approval.service.ts:327` | none (existing) | planned |
| BR19 | Submit, approve, reject, and confirm empty are refused under act-as (403). Revise is allowed under act-as: it is not a signature. One account may hold both new keys and sign both levels; RBAC is the only control. | user 2026-12-24 (Q11, Q39); wo-signature BR16, BR26 | route | planned |
| BR20 | Cutover: the legacy set is fixed at the release, per unit. A unit is legacy when it has an active sign-off, or holds a WO that wo-signature BR30 counts as released, or holds any WO that is APPROVED or has an allocation at the cutover (this covers a unit whose maker sign-off was revoked while its WOs stayed APPROVED, wo-signature BR23). A legacy unit finishes in the old flow (WO approval and "Tambah ke PO"). Every other unit uses this flow and holds no APPROVED WO at the start. One finishing step (the backfill script) stores the last legacy units and the release time together, in one transaction that takes the release setting row lock first and does nothing when the release time already exists. A second run after the release changes no row (R17). The new API answers 503 until the release time is stored. A legacy unit never moves to this flow. | user 2026-12-24 (Q10); wo-signature BR23, BR30; A27 | migration + script + service | planned |
| BR21 | The Kandidat WO page shows purchase totals only, for `forecast:rm:submit` or `forecast:rm:approve`. It has no WO approval, no correction, and no "Tambah ke PO" for units of this flow. Purchase keys no longer open it, except for legacy units under BR27. The totals count every WO that is APPROVED or holds an allocation, also a DRAFT WO of a revision (A19). | user 2026-12-24 (Q7, Q26, Q27, Q38) | route + UI | planned |
| BR21b | The Prodev self-approval rule (the creator or the last updater never approves a Prodev WO) is replaced by the two signatures of BR6 and BR7 for new units. | user 2026-12-24 (Q28); `candidates.service.ts:229-230` | service | planned |
| BR22 | The unit panel on the Recommendation screen (RM per group, Prodev tab, Discontinue) shows the level-1 and level-2 signatures, the activity history, and the Draft POs per WO. The history holds sign-off events, WO changes, and the lifecycle events of the Draft POs (created, allocated, deleted, WO moved between units). The server writes each lifecycle event as one append-only row with the unit identity at the time it happens. Each new WO change row also stores the unit identity at the time of the change, so a WO that moves to another unit leaves its earlier changes in the history of the origin unit (A29). A change row from before the deploy has no unit identity and shows under the unit that holds the WO now. A Draft PO replace, a Draft PO delete, or a later group move never changes or removes these rows. There is no separate unit page. The PO detail shows the source unit of each line. | user 2026-12-24 (Q22, Q30); A25 | API + UI | planned |
| BR23 | The print shows "Dibuat Oleh" = level-1 signature, "Diketahui Oleh" = level-2 signature or empty confirmation, and the box "( Direktur / CSCO )" without a signer. | user 2026-12-24 (Q15) | UI | planned |
| BR24 | Every blocked state shows its cause, its owner, and its action, as request §11.1, on the Recommendation screen and in the month approval panel. The row "Priority belum ditentukan" does not apply (BR2). A disabled button always shows its reason. The owner of a cause follows request §10 (status owner) and §13 (responsibility); a cause that the request does not list has a marked design owner in `ui.md` (A12). | request §11, §15 UI/UX; user Q8 | UI | planned |
| BR25 | Every write writes the activity log with the actor, the time, the change, the reason when there is one, and the document reference (request §14). | S02; request §14 | controller | planned |
| BR26 | Rule change of S4-1 BR11 (one active PO per item per month, `docs/modules/purchase/po-qc-items/README.md` BR11) for Recommendation lines only. A PO line that holds a WO allocation from this flow is outside that check on both sides: the check skips such a line in the PO that is being saved (create, replace, amend), and it ignores such a line when it looks for another PO that holds the item. The approve transaction does not run it. Every other PO line keeps BR11. Double buying stays blocked by the WO allocation cap (BR11, BR12). | user 2026-12-24 (Q29); `po.service.ts:1330`, `po.service.ts:1878-1883`, `amend.service.ts:176` | service | planned |
| BR27 | A legacy unit is finished when every WO of it is fully allocated: the sum of (allocated − cancelled) equals the WO quantity, and a WO with quantity 0 counts as finished. Every old endpoint checks the unit of its WO: it works only for a legacy unit that is not finished. The old endpoints are the WO approve (single and bulk), the correction save and delete, "Tambah ke PO", the `approvers` read, the maker and approver sign and revoke, and the Forecast RM approve and correction routes. For a new-flow unit they answer 409 (BR21). For a finished legacy unit they answer 409 `RECOMMENDATION_LEGACY_CLOSED`. The `approvers` read is a collection: it omits the boxes of new-flow and finished legacy units, answers 200, and returns an empty list when none is left. Nobody sets a status; the system computes it on each request. The old candidate keys open only unfinished legacy units on Kandidat WO. The unit read of a legacy unit carries `legacy_finished`, so the screen hides the old actions of a finished unit and shows the reason. | user 2026-12-24 (Q38) | service | planned |
| BR28 | A Draft PO of this flow is not a target of the legacy "Tambah ke PO". A Recommendation line holds exactly one allocation, on every path that changes a Draft PO. A draft that holds a Recommendation allocation accepts no allocation of any other WO on any of its lines, new or old, and no new allocation of a new-flow WO. Purchase cannot drop or lower a Recommendation allocation through a draft replace. A new line with no allocation (manual quantity) is allowed. Purchase deletes the whole draft with a reason (BR17). | A16, A18; R10, R23; `suppliers.service.ts:39-45`, `po.service.ts:1928-1937` | service | planned |
| BR29 | The allocation `cancelled_qty` is in the item unit, like `allocated_qty`. The PO cancel takes the allocation `cancel_qty` in the PO line unit and converts it with the frozen line ratio (item quantity of one line unit) before it compares with `allocated_qty` and before it stores it. A line without a ratio uses factor 1. The web cancel dialog converts `active_qty` to the line unit before it fills the buckets. A data-preserving migration repairs every stored `cancelled_qty` of an allocation on a line with a ratio other than 1: `cancelled_qty × n / d`, rounded to 2 decimals. It runs once, before the new API starts. It raises and stops when a repaired value would exceed `allocated_qty`. It keeps the old and the new value in an audit table and reports the row count. | user 2026-12-24 (Q40); `purchase-order.shared.ts:240-253, 466-474`; `po.service.ts:1634-1700` | service + migration + UI | planned |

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
| AC7b | BR7, BR25 | Given a WAITING_APPROVAL unit with a WO of 30 kg and a WO of 0 kg, when Manager SC approves it, then only the 30 kg WO is APPROVED, with the level-2 signature, `updated_by`, a new version, and an `APPROVED` change row; the 0 kg WO stays DRAFT with no change row; the unit is APPROVED | Recommendation | service test |
| AC8 | BR7 | Given PPIC changed the unit after the screen loaded (fingerprint differs), when Manager SC approves, then 409 and no WO or Draft PO is stored | Recommendation | route test |
| AC8b | BR7, BR13 | Given PPIC changed a WO of a WAITING_APPROVAL unit by a path that ignores the lock, so the unit content now differs from the level-1 fingerprint, and Manager SC reloaded (the request fingerprint equals the unit now), when Manager SC approves, then 409 `SIGN_OFF_STALE` and nothing is stored; when Manager SC rejects with the reloaded fingerprint, then the unit is REVISION_REQUIRED | Recommendation | service test |
| AC9 | BR8 | Given January 2027 holds 3 WAITING_APPROVAL units, 1 empty unit, and 1 DRAFT unit with WOs, when Manager SC selects all 5 rows and opens "Setujui (n)", then the dialog lists the DRAFT unit as "Belum diajukan PPIC", the box "Konfirmasi juga 1 unit kosong" shows unchecked, and after Manager SC ticks it the dialog sends 4 entries (3 ready, 1 empty); without the tick it sends 3 entries. With the tick, the result is 3 APPROVED and 1 CONFIRMED_EMPTY with the counts. A DRAFT unit that a stale screen sends as a ready entry is skipped with `WRONG_STAGE` | Recommendation | service test |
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
| AC16b | BR12 | Given an approve request with key K1 for level-1 sign-off S1, and the unit was approved, revised, and submitted again as S2 with the same content, when a new request with key K2 and S1 arrives, then 409 `SIGN_OFF_STALE` and no Draft PO is created; when K1 arrives again, then the stored first result returns and nothing is created | - | service test |
| AC16c | BR12 | Given an approve with key K that committed but lost its response, and Purchase then deleted one of its Draft POs, when the same request is sent again, then it returns the stored result with `replayed: true` and the slugs of all Draft POs of the first run, and creates nothing | Recommendation | service test |
| AC16d | BR12 | Given key K stored for an approve, when a request with K and another payload (another grouping) arrives, then 409 `RECOMMENDATION_IDEMPOTENCY_CONFLICT` and nothing changes | - | route test |
| AC16e | BR12 | Given a bulk approve with key K approved unit A and skipped unit B (`SUPPLIER_MISSING`), and the response was lost, and the supplier of B was then fixed, when the same request (K) is sent again, then the stored result returns with B skipped and nothing is created; when the user opens the dialog again (key K2), then B is approved | Recommendation | service test |
| AC16f | BR12 | Given PPIC submitted a unit with key K, Manager SC rejected it, and the content did not change, when the old submit request (K) arrives again, then it returns the stored first result and creates no level-1 row; when a request with a new key and the old lifecycle id arrives, then 409 `SIGN_OFF_STALE` | Recommendation | service test |
| AC16g | BR12, BR14b | Given Manager SC confirmed a unit empty with key K, a WO of 25 kg ended the confirmation, and PPIC emptied the WO again, when the old confirm request (K) arrives again, then it returns the stored result and creates no confirmation; with a new key and the old lifecycle id, then 409 | Recommendation | service test |
| AC16h | BR12 | Given PPIC submitted a unit with key K and the answer was 201 but was lost, when the same request (K) is sent again, then it answers 200 with the stored first result, `replayed: true`, the same `maker_sign_off_id`, and creates no second level-1 row | Recommendation | service test |
| AC16i | BR12 | Given a bulk approve of 3 units with key K that approved 1900 WOs in total, and a revision then raised the units to 2100 WOs, when the same request (K) is sent again, then the stored first result returns with `replayed: true`, not 422 `RECOMMENDATION_BATCH_TOO_LARGE`; given a new key and the 2100 WOs, then 422 | Recommendation | service test |
| AC16j | BR12 | Given the unit is APPROVED by the level-2 row A2 that approved level-1 row M1, when a request with a new key and `maker_sign_off_id` M1 arrives, then the unit gets the cause `ALREADY_APPROVED` with the Draft PO slugs that exist now and nothing is created; given the unit was revised and submitted again as M2 and A3 is active, when a new key with M1 arrives, then `SIGN_OFF_STALE` | Recommendation | service test |
| AC16k | BR12 | Given the MAKER and the APPROVER row of a unit have the same `signed_at` to the millisecond, when the unit is APPROVED, then its lifecycle id is the APPROVER row and an approve replay and a revise both read it; the order never depends on a timestamp or an id tie-break | - | service test |
| AC17 | BR13 | Given a WAITING_APPROVAL unit, when Manager SC rejects it with the reason "Qty RM-003 terlalu besar", then the unit is REVISION_REQUIRED and the history shows the ended level-1 sign-off with the reason | Recommendation | service test |
| AC18 | BR13 | Given a WAITING_APPROVAL unit, when Manager SC rejects it without a reason, then 400 and nothing changes | Recommendation | route test |
| AC19 | BR14 | Given 15 empty units in January 2027, when Manager SC confirms all, then 15 units are CONFIRMED_EMPTY with the signer and time, and 0 Draft POs exist | Recommendation | service test |
| AC20a | BR14 | Given FFO February 2027 has no WO, when PPIC opens it, then it shows "Perlu konfirmasi kosong — Manager SC" and no submit action | Recommendation | UI test |
| AC20b | BR14b | Given FFO February 2027 is CONFIRMED_EMPTY, when a WO of 25 kg is created in it, then the confirmation is ended in the history and the unit is DRAFT | Recommendation | service test |
| AC20c | BR14b | Given FFO March 2027 was rejected once, then emptied and confirmed empty, when a WO of 25 kg is created in it, then the unit is DRAFT (not REVISION_REQUIRED) and PPIC can submit | Recommendation | service test |
| AC20d | BR14b | Given two WO writers save a WO in one CONFIRMED_EMPTY unit at the same time, when both commit, then the confirmation ends once, with one `ended_by` | - | race test |
| AC20e | BR14 | Given a confirm-empty request, or an approve request whose `EMPTY` entries hold units of January and February 2027, when sent, then 400 and nothing changes. The `SIGNED` entries of an approve request may span months (AC42, AC44) | Recommendation | route test |
| AC20 | BR14 | Given a unit with one WO of quantity 10, when Manager SC confirms it as empty, then 422 and the unit is unchanged | Recommendation | route test |
| AC21 | BR15 | Given an APPROVED unit whose WO is on an active Draft PO DPO-001, when PPIC starts a revision, then 409 lists "DPO-001 — Supplier A" | Recommendation | route test |
| AC22 | BR15, BR17 | Given Purchase deleted DPO-001 with a reason, when PPIC starts a revision, then the unit is REVISION_REQUIRED | Recommendation | service test |
| AC23 | BR16 | Given a WO of 100 kg with allocated 100 kg and cancelled 40 kg (the sum of allocated − cancelled is 60 kg) and every PO line has open quantity 0, when PPIC revises it to 80 kg and the unit is approved again, then every WO of the unit with quantity above 0 is approved again and one new Draft PO line of 20 kg (80 − 60) is created | Recommendation | service test |
| AC23b | BR16 | Given the same WO, when PPIC revises it to 50 kg (below the 60 kg allocated and not cancelled), then 422 "Qty tidak boleh di bawah qty yang sudah dialokasikan (60)" and nothing changes | Recommendation | route test |
| AC23c | BR16 | Given a WO with an allocation, when PPIC discards or resets it, then 409 and the allocation stays | Recommendation | route test |
| AC23d | BR16 | Given an APPROVED unit whose WOs are all fully allocated (allocated − cancelled equals the quantity of each WO) and whose quantities do not change, when PPIC revises and submits again and Manager SC approves, then every WO with quantity above 0 is approved again with a new snapshot and no new Draft PO line is created | Recommendation | service test |
| AC23e | BR16 | Given a WO of 100 kg with allocated 100 kg and cancelled 40 kg, and its quantity stays 100 kg, when PPIC revises, submits again, and Manager SC approves, then one new Draft PO line of 40 kg (100 − 60) is created (A8) | Recommendation | service test |
| AC23f | BR16 | Given an allocation of 200 PCS on a PO line of 2 ROLL with the ratio 100 PCS per ROLL, when Purchase cancels 1 ROLL of the line with an allocation cancel, then the allocation cancelled quantity is 100 PCS (not 1), the floor of the WO is 100 PCS, and a cancel above the allocation (3 ROLL) answers 422. A second cancel of 1 ROLL stores 200 PCS in total, not 101 | PO | service test |
| AC23g | BR29 | Given a production-like dump with an allocation of 300 PCS on a PO line of 3 ROLL (ratio 100) whose stored `cancelled_qty` is 1 (the unconverted value of a cancel of 1 ROLL), and an allocation on a line without a ratio with `cancelled_qty` 5, when the repair migration runs, then the first stored value is 100.00 with a row in the repair audit (old 1, new 100, ratio 100/1), the second is 5 and has no audit row, and the migration reports 1 repaired row | - | migration test |
| AC23h | BR29 | Given a stored `cancelled_qty` of 4 on an allocation of 300 PCS on a line with ratio 100, when the repair migration runs, then it raises (4 × 100 = 400 is above 300), changes no row, and reports the allocation id | - | migration test |
| AC23i | BR29 | Given a PO line of 2 ROLL (ratio 100 PCS per ROLL) with an allocation whose `active_qty` is 200 PCS, when Purchase opens the cancel dialog and enters a cancel of 1 ROLL, then the dialog fills the allocation bucket with 1 ROLL (not 200) and sends `allocation_cancellations` in ROLL; the server stores 100 PCS | PO | UI test |
| AC24 | BR17 | Given a Draft PO with a line from a Recommendation, when Purchase deletes it without a reason, then 400 and the draft stays | PO | route test |
| AC25 | BR19 | Given an act-as session, when it approves a unit, then 403 | - | route test |
| AC26 | BR19 | Given a token without `forecast:rm:approve`, when it approves a unit, then 403; without a token, 401 | - | route test |
| AC27 | BR20, BR27 | Given FFO December 2026 was DIAJUKAN at the release time, when Purchase approves its WOs on Kandidat WO, then it works as before; FFO January 2027 without a sign-off uses this flow | Kandidat WO | service test |
| AC27b | BR20 | Given FFO November 2026 had a WO approved before the release time and no sign-off, then the migration lists FFO November 2026 as a legacy unit | - | migration test |
| AC27d | BR20 | Given FFO December 2026 was DIAJUKAN, its WOs were approved after the old release, and the maker then revoked (the WOs stay APPROVED, wo-signature BR23), when the migration and the backfill script run, then FFO December 2026 is a legacy unit, and the post-deploy check "APPROVED WO outside the legacy set" returns 0 | - | migration test |
| AC27c | BR27 | Given legacy unit A is fully allocated and legacy unit B has an open WO, when Purchase calls an old per-unit endpoint (WO approve, correction, "Tambah ke PO", approver sign or revoke) for a WO of A, then 409 `RECOMMENDATION_LEGACY_CLOSED`; for a WO of B, it works; for a WO of a new-flow unit, 409 `RECOMMENDATION_FLOW_UNIT` | Kandidat WO | service test |
| AC27e | BR27 | Given legacy unit A is finished, legacy unit B is not, and a new-flow unit C exists in the same category, when a holder of the read key calls the `approvers` read, then it answers 200 with the box of B only; when every legacy unit is finished, then it answers 200 with an empty list. The unit read of A carries `legacy_finished = true` | Kandidat WO | service test |
| AC27f | BR20 | Given the release time is stored and a new-flow unit was approved, when the backfill script runs again, then it changes no row (the legacy set has no new unit and `approval_released_at` stays), and exits with 0 | - | migration test |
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
| AC40 | BR3, BR14b | Given an item moves to another planning group, when the origin or destination unit of any month that holds a WO of the item is WAITING_APPROVAL or APPROVED, then 409; when the destination is CONFIRMED_EMPTY and the moved WO has quantity above 0, then its confirmation ends; when the moved WO has quantity 0, then the confirmation stays | - | service test |
| AC40b | BR3 | Given two saves move the same item from group A to group B and from group A to group C at the same time, when both run, then they run one after the other, the second re-reads the group of the item after its lock and answers 409 `RECOMMENDATION_LOCK_SET_CHANGED` (nothing changes), and a WAITING_APPROVAL unit B or C refuses its move with 409 | - | race test |
| AC40c | BR3, D14 | Given item X has WOs in January and February 2027, and the group move of X reads its months, when PPIC creates and submits a WO of X for March 2027 (unit A, March) before the mover gets the item lock, then after the item lock the mover reads the months again, finds March, and answers 409 `RECOMMENDATION_LOCK_SET_CHANGED`; the March unit is never moved without its lock. A WO writer that locked unit (A, March) and then finds that the group of the item changed rolls back and answers 409 | - | race test |
| AC40d | BR3, BR20 | Given a legacy unit A (FFO December 2026) that is not finished holds an APPROVED WO of item X (its maker revoked, wo-signature BR23), when the planning group of X changes to B, then 409 `RECOMMENDATION_LOCKED` and nothing moves; given the WO holds an allocation, the same; given a new-flow unit holds a WO of X with no allocation, the move works | - | service test |
| AC41 | BR28 | Given a Recommendation Draft PO, when Purchase replaces it and drops or lowers a Recommendation allocation, then 409; when Purchase deletes it with a reason, then it works and the history shows the deleted draft | PO | service test |
| AC41b | BR28 | Given a Recommendation Draft PO line with an allocation of 30 kg, when Purchase replaces the draft and adds an allocation of 20 kg from a legacy WO to the same line, then 409 `RECOMMENDATION_ALLOCATION_LOCKED` and the line keeps one allocation | PO | service test |
| AC41c | BR28, A16 | Given a Recommendation Draft PO, when Purchase replaces it and adds a new line that holds an allocation of a legacy WO, then 409 `RECOMMENDATION_ALLOCATION_LOCKED`; when it adds a new line with a manual quantity and no allocation, then it works | PO | service test |
| AC42 | BR9 | Given ready units of January and February 2027 in one Setujui dialog with Merge, then one Draft PO per supplier and currency holds lines of both months | Recommendation | service test |
| AC43 | BR8 | Given 201 ready units in the chosen months, when Manager SC chooses "Setujui Semua yang Siap", then the screen reads the ready units from the server, the first request holds 200 units, the dialog says that the rest need a second action, and a second action approves the last unit | Recommendation | service test |
| AC43b | BR8 | Given 200 ready units and 3 empty units of one month in the chosen months, when Manager SC chooses "Setujui Semua yang Siap" and ticks "Konfirmasi juga 3 unit kosong", then the dialog fills 197 ready units and 3 empty entries (200 in total), says "3 unit siap menunggu aksi berikutnya", and the request is accepted; given the same dialog without the tick, it fills 200 ready units | Recommendation | UI test |
| AC43c | BR8, BR14 | Given the chosen months hold a legacy unit with no WO, a CONFIRMED_EMPTY unit, and a new-flow empty unit, when the Sheet counts the tab "Kosong" and the dialog counts the empty units, then both count only the new-flow empty unit; given 200 units whose MAKER fingerprint differs from the unit content now (a stale unit), then the tab "Siap" and `counts.ready` exclude them and the next ready units still fill the first batch | Recommendation | service test |
| AC44 | BR8, BR14 | Given a Setujui request with empty entries of two months, when sent, then 400; with one month, the empty units are confirmed | Recommendation | route test |
| AC45 | BR20, BR27 | Given a legacy unit, when a new endpoint (submit, approve, reject, confirm empty, revise) is called for it, then 409; given a new-flow unit, when an old per-unit endpoint (sign, revoke, approver sign, approver revoke, WO approve, correction, "Tambah ke PO", Forecast RM approve or correction) is called for it, then 409; the `approvers` read answers 200 and omits the unit (AC27e) | - | route test |
| AC46 | BR12 | Given a Setujui request whose key row exists and whose unit is no longer WAITING_APPROVAL, when it is sent again with the same key and payload, then the stored result returns first and the stage check does not run | - | service test |
| AC47 | BR12, BR22 | Given a Draft PO that the approve created, which Purchase replaced (keeping the allocations) and then deleted with a reason, when PPIC opens "Riwayat", then it shows "Draft PO dibuat" with the original time and "Draft PO dihapus" with the reason | Recommendation | service test |
| AC48 | BR22 | Given a WO moves from FFO to FP_LOCAL in January 2027, then the history of FFO shows "WO pindah keluar" and the history of FP_LOCAL shows "WO pindah masuk", each with the time of the move | Recommendation | service test |
| AC48b | BR22 | Given a WO of FFO January 2027 had its quantity changed while it was in FFO, and then moved to FP_LOCAL and changed again, then the history of FFO shows the first change and the history of FP_LOCAL shows the second change only; a change row that was stored before the deploy (no unit identity) shows under FP_LOCAL, the unit that holds the WO now | Recommendation | service test |
| AC49 | BR21 | Given a unit in REVISION_REQUIRED whose WO is DRAFT with an allocation of 60 kg, when a holder of `forecast:rm:submit` or `forecast:rm:approve` (PPIC or Manager SC) opens Kandidat WO, then the totals still count 60 kg as allocated and approved. A Purchase user with only the candidate keys and no forecast key sees no row of this unit | Kandidat WO | service test |
| AC50 | S05 | Given a token with `forecast:rm:read` and no Prodev access, when it reads a Projection unit that exists and one that does not exist, then both answer 403 | - | route test |
| AC51 | BR7, BR24 | Given a WAITING_APPROVAL unit, when a Manager SC holder opens it, then "Setujui" is the primary action; given an APPROVED unit, when a Manager SC holder (`forecast:rm:approve` only) opens it, then "Setujui" is hidden and the panel has no action; when a PPIC holder (`forecast:rm:submit`) opens it, then "Mulai Revisi" is the only action (`outline`, no primary action on the panel); an account with both keys sees the same as PPIC | Recommendation | UI test |
| AC52 | BR16, BR24 | Given a WO with an allocation in a REVISION_REQUIRED unit, when PPIC opens the row menu, then "Reset" and "Hapus" are disabled with the reason "WO sudah punya alokasi PO"; given a WO whose allocation of 100 kg is fully cancelled (allocated 100, cancelled 100), then `has_allocation` is still true, both stay disabled, and the server answers 409 if the call is forced | Recommendation | UI test |
| AC53 | BR21 | Given the Kandidat WO tab is open, when Manager SC approves or PPIC revises a unit, then the Kandidat WO query is refetched | Kandidat WO | UI test |
| AC54 | BR8, S22 | Given a request with 3 units and 2500 WOs in total, when sent, then 422 `RECOMMENDATION_BATCH_TOO_LARGE` and nothing changes; given one unit of 2500 WOs alone, then it is approved, and each batch statement (WO update, change rows, Draft PO tables) runs in 3 chunks (ceil(2500 / 1000)), not in one statement of 2500 rows | - | route test |
| AC55 | D14 | Given Manager SC approves while the preferred supplier of an item changes to another supplier of the same category, when the approve re-reads the supplier under the item lock, then the unit is skipped with `SUPPLIER_CHANGED` and no Draft PO of the old supplier is created. The same holds when the new supplier is already in the locked set: item X moves from supplier A to B while item Y of the request already uses B | - | race test |
| AC55b | D14, BR5 | Given a single-unit approve (or a submit) meets the supplier change of AC55, then it answers 409 `RECOMMENDATION_SUPPLIER_CHANGED` and stores nothing | Recommendation | race test |

| AC56 | R25, S01 | Given a user holds `purchase:po:local:candidate-approve`, `purchase:po:local:read`, and `purchase:po:import:read` (no forecast key, no other purchase key), when the user opens the tab "Kebutuhan WO", then the category picker lists only `local` and lists no `import` (the user holds no `import` candidate key, so the call would answer 403); given a user holds `purchase:po:local:candidate-approve` and no `local` read key, then the picker lists no category; given a user holds the candidate key and the read key of `fragrance`, then `fragrance` shows and the call works; given a holder of `forecast:rm:submit`, then all three categories show for the totals | Kandidat WO | UI test |
| AC57 | BR22 | Given an APPROVED unit with 2 Draft POs, when PPIC opens "Draft PO per WO", then each row shows the WO id, the item (SKU and name), the WO `quantity`, the Priority snapshot, `allocated_qty`, `po_number` or the draft label, `po_slug`, `po_category`, `supplier_name`, and `po_status`; the response has the paged envelope with `page`, `take`, and the total | Recommendation | route test |
| AC58 | BR8, S22 | Given a multi-unit approve request that holds more than 2000 WOs, when Manager SC sends it, then the dialog shows the request error "Terlalu banyak WO dalam satu aksi. Kurangi unit yang dipilih." and no result row; given the same request with units that hold the cause `SUPPLIER_MISSING`, then the "Hasil" dialog shows a row with the cause for each unit | Recommendation | UI test |
| AC59 | BR27, BR24 | Given a legacy unit that is finished (`legacy_finished = true`), when PPIC opens its screen, then the per-WO "Setujui" and "Koreksi", the sign and revoke buttons, and "Tambah ke PO" are hidden or disabled with the reason "Unit lama sudah selesai", and no action that the server answers with `RECOMMENDATION_LEGACY_CLOSED` is offered | Recommendation | UI test |

QA scope: black box AC1–AC59 (with the lettered rows), white box BR1–BR29.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered quantity or price | Approve body carries a quantity, a price, or a supplier | 400 (strict schema); the server reads the WO and the preferred supplier | S10 | route test | planned |
| AB2 | Double approve | The same approve (same key) sent twice, or in parallel | One set of Draft POs; the second gets the stored result | S11 | race test | planned |
| AB3 | Change between view and approve | PPIC revises while Manager SC approves | The fingerprint check refuses the approve with 409 | D12–D14 | race test | planned |
| AB4 | Approve without the key | A token with only `forecast:rm:submit` approves | 403 | S01 | route test | planned |
| AB5 | Revision behind an open PO | PPIC revises a unit with an open PO allocation | 409 with the PO list | BR15 | route test | planned |
| AB6 | Silent draft delete | Purchase deletes a generated draft without a reason | 400 | BR17 | route test | planned |
| AB7 | Cross-unit Priority | A Priority request names one unit and the WO ids of another unit | 409; no WO changes | S05, S10 | route test | planned |
| AB8 | Stale approve | An old approve request (new key, old sign-off id) is sent after revise and a new submit | 409; no Draft PO | BR12, S11 | service test | planned |
| AB12 | Replay across cycles | An old submit or confirm-empty request (same key) is sent again after reject, revise, or `EMPTY_ENDED` | The stored first result returns; no new sign-off row. A new key with the old lifecycle id answers 409 | BR12, S11 | service test | planned |
| AB13 | Key reuse | The same key is sent with another payload | 409 `RECOMMENDATION_IDEMPOTENCY_CONFLICT`; nothing changes | BR12, S11 | route test | planned |
| AB14 | Legacy allocation on a Recommendation line | Purchase replaces a Recommendation draft and adds a legacy WO allocation to a Recommendation line | 409 `RECOMMENDATION_ALLOCATION_LOCKED` | BR28 | service test | planned |
| AB9 | Bypass the delete reason | Purchase drops a Recommendation allocation through a draft replace | 409 | BR17, BR28 | service test | planned |
| AB10 | Hidden Projection | A user without `prodev:read` and without a unit key reads a Prodev unit by id | 403 | S05 | route test | planned |
| AB11 | Oversized bulk | A request with more than 200 units, more than 2000 WOs in a multi-unit request, or a body above 64 KiB | 400, 422 `RECOMMENDATION_BATCH_TOO_LARGE`, or 413 `PAYLOAD_TOO_LARGE`; nothing changes. A replay of a stored request returns its first result before the 2000-WO check (AC16i) | S22 | route test | planned |
| AB15 | Group move against a WO write | Two requests at once: a group move of an item, and a WO create for another month of the same item | The mover reads the group and the months again after its locks and answers 409 `RECOMMENDATION_LOCK_SET_CHANGED`, or the WO writer rolls back and answers 409. No WO moves into a locked unit unseen | D12, D14 | race test | planned |
| AB16 | Cancel unit mismatch | Purchase cancels 1 ROLL of a line twice, and the allocation stores 1 and then 100 (101 PCS) | The cancel converts with the line ratio: the stored value is 200 PCS after two cancels (AC23f) | BR29 | service test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | request §1; user 2026-12-24 |
| C2 | Actors, permissions, scope | Clear | Q19, Q26, Q27, Q36, Q38; A13 |
| C3 | Scope and non-goals | Clear | Q2, Q6, Q28 (Prodev in scope) |
| C4 | Rules and examples | Clear | BR1–BR29 with AC1–AC59 and the lettered rows |
| C5 | Data, lifecycle, delete strategy | Clear | sign-off history kept; draft delete with audit (Q16) |
| C6 | States and transitions | Clear | BR4, BR14, BR14b (Q24, Q25) |
| C7 | UX flow and list mode | Clear | unit panel on the existing Recommendation screens (Q22, Q30); no new list screen, so no list mode decision (Q31) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB16; BR12 |
| C9 | Integrations and background work | N/A | no queue: generate is synchronous (Q5) |
| C10 | Non-functional, privacy, compliance | Clear | per month: 4 groups + Discontinue + one unit per open Prodev Projection (BR1); audit BR25 |
| C11 | Impact on modules and the contract | Clear | Codebase findings |
| C12 | Terminology | Clear | "Priority", "Manager Supply Chain", "Confirmed Empty" come from the user request; `feature-design` adds them to `docs/product-context.md` |
| C13 | Completion signal | Clear | AC1–AC59 |

## SOP decisions

The single table of the design choices. `flow.md`, `data.md`, and `api.md` link here.

| Rule | Decision |
|---|---|
| D11 | Never delete a sign-off row, a legacy unit, an action request row, a unit event row, or a cancel repair row. A row ends. Allocations follow their Draft PO. The event rows keep the Draft PO facts after a delete |
| D12, D14 | The stage and sign-off checks run under the unit EXCLUSIVE lock. The global lock order is in `flow.md` → Lock order. A conditional update ends an empty confirmation once. A group move locks every affected unit and re-reads the group and the month set of the item after the item lock, and answers 409 when either changed. The General WO writer re-reads the group after its item lock |
| D13 | Unique: the three active-row indexes of `recommendation_sign_offs`, the unique `seq` of the sign-off row, the partial unique `maker_sign_off_id`, the three legacy-unit indexes, the allocation-per-sign-off index, the action request `(scope, key)`. CHECK, four on the sign-off row: end reason by role, end note bounds, empty confirmation role, approver link. Also: allocation snapshot pair, legacy-unit shape, month, year, event unit shape and the two shapes of the event (`data.md` → Data rules), the unit shape of a WO change row |
| S01 | Two new keys. Every route has `requirePerm` or `requireAnyPerm` before the handler. The two keys cover every scope (A13). Keys are granted to roles in the RBAC editor, with the read key of the screens |
| S02 | Every POST, PUT, PATCH, and DELETE writes the activity log, one batched call for many units (`logActivities`), in the controller after the transaction. The domain change and the lifecycle event rows stay in the transaction. The full reason is stored on the sign-off row, not only in the 255-character log text |
| S05 | The scope key check runs before the unit lookup, so a missing unit and a forbidden unit answer 403 alike. A Priority or action request is checked against the unit after the lock. A WO id of another unit answers 409 |
| S10 | A strict body. The server reads the WO quantity, the Priority, the supplier, the price, and the currency |
| S11 | Every signed request carries an `idempotency_key`. The server stores the key, the request hash, and the first result (every 2xx status) in `recommendation_action_requests` in the transaction of the action. The key check runs before every bound and state check. The same key with another payload answers 409 `IDEMPOTENCY_CONFLICT`, the code of rule S11. The lifecycle id of each unit entry guards the cycle (BR12, A22) |
| S14 | One account may hold both new keys and sign both levels (Q11). The Draft PO `created_by` is a system actor, so the PO creator rule never blocks Purchase (Q34) |
| S15, S22 | At most 200 units per request, and at most 2000 WOs in a request of several units. One unit is always accepted, whatever its WO count (AC54). A body above 64 KiB answers 413. A per-actor rate limit applies to preview and approve (A15) |
| D09 | The approve runs set-based statements, never one query per unit, WO, or Draft PO. Every batch statement (the WO `UPDATE` too) runs in chunks of 1000 rows, so the query count is ceil(rows / 1000) per statement and depends only on the row count (`flow.md` → Approve algorithm) |
| H06 | Additive, except the candidates key set, the PO cancel unit conversion with its data repair, the web cancel dialog, and the new code `RECOMMENDATION_FLOW_UNIT`. API and web deploy together |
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

### Session 2026-12-24 (DESIGN review r3, user decision)

The DESIGN review r3 (`docs/reviews/2026-12-24-recommendation-approval-design-r3.md`) found that the allocation cancel stores quantities in two units. The orchestrator checked the claim in the code (README → Codebase findings). The user decided on 2026-12-24:

- Q40: The allocation cancel units (S1-R3-F11, S2-R3-F4)? → A: fix the cancel units on this branch, with a data repair migration. The user accepts that the defect reaches production when item release 1 ships first. The API converts each allocation `cancel_qty` (line unit) to the item unit with the line ratio before the compare and the store. The web cancel dialog converts `active_qty` to the line unit before it fills the buckets. A data-preserving migration repairs every stored `cancelled_qty` of a line with a ratio other than 1 (`cancelled_qty × n / d`, rounded to 2 decimals), raises when a value would exceed `allocated_qty`, and reports the row count. The plan adds a rehearsal on a production dump (BR29; AC23f–AC23i) (user)

### Design assumptions (ARC, 2026-12-24)

These choices came up while the design turned the BR rows into API, data, and flow, and while it fixed the review findings. Each one is a design choice inside the approved rules. The start bundle confirms or changes them.

- ASSUMPTION A6: `po_date` of an approve draft is `addToPoDefaultDate(WO month)` when every WO of the draft has one month, otherwise the business today.
- ASSUMPTION A8: BR16 recreates the quantity that Purchase cancelled when the WO stays at its old quantity. PPIC lowers the WO to avoid it. Q35 keeps it.
- ASSUMPTION A11 (replaced in review r2, R1): every signed request carries an `idempotency_key`, and the server stores the key, the hash, and the first result (BR12, A22). The sign-off id binding of A17 stays as the second guard against an old request in a later cycle (`flow.md` → Replay and idempotency).
- ASSUMPTION A12 (derived from the request, closed except where marked): the owner and action of each blocking cause follow request §10, §11.1, and §13 (PPIC, Manager SC, Purchase). A cause that the request does not list (supplier master, period lock, exchange rate, access) has a marked design owner in `ui.md`.
- ASSUMPTION A13: `forecast:rm:submit` and `forecast:rm:approve` cover every scope of unit (General, Prodev, Discontinue) for the actions, the preview, and the month list. The unit read of a Prodev screen still needs `prodev:read` on its own screen. The Sheet lists Prodev units for an approve holder, and its "Buka" link needs the read key of that screen.
- ASSUMPTION A14: a change of the planning group of an item (for example a preferred supplier change) moves its General WOs, in every month, to other units. The change follows BR3 for the origin and the destination unit of each month: it is refused when any of them is WAITING_APPROVAL or APPROVED. When a destination is CONFIRMED_EMPTY and the moved WO has quantity above 0, the confirmation ends (BR14b). The move takes the locks of all these units, and re-reads the group and the month set after the item lock. When either changed it rolls back and answers 409 `RECOMMENDATION_LOCK_SET_CHANGED` (`flow.md` → WO writer guards, A28).
- ASSUMPTION A15: a Draft PO holds at most 100 lines (`po.schema.ts:193`). A group of more lines makes more Draft POs in item order. A request holds at most 200 units, else 400. A request of several units holds at most 2000 WOs, else 422 `RECOMMENDATION_BATCH_TOO_LARGE`. A request of one unit has no WO bound, so a large unit always has a way through. Every batch statement runs in chunks of 1000 rows (R18): the query count is ceil(rows / 1000) per statement. The screen builds each batch from the server list: the `SIGNED` and the `EMPTY` entries together are at most 200 units and 2000 WOs, and at least one unit. "Setujui Semua yang Siap" takes the first batch and says so.
- ASSUMPTION A16: a Draft PO that holds a Recommendation allocation is never a merge target of the legacy "Tambah ke PO" (`findMergeDrafts`), and the legacy flow never adds an allocation to it.
- ASSUMPTION A17: the approve, reject, and revise requests carry the id of the sign-off row that the user saw (level 1 for approve and reject, level 2 for revise). A row that is no longer active answers 409. A new request (new key) for a row that already got the approve answers the cause `ALREADY_APPROVED` with the Draft PO slugs that exist now. A repeat with the same key answers the stored first result (BR12).
- ASSUMPTION A18: a Draft PO replace keeps every Recommendation allocation unchanged (same WO, same quantity) or answers 409. Purchase deletes the draft with a reason to release them (BR28).
- ASSUMPTION A19: the "total pembelian" of Kandidat WO for a unit of this flow is per item and month: the approved quantity, the sum of (allocated − cancelled), and the remaining quantity. The approved quantity is the WO quantity of each APPROVED WO, plus (allocated − cancelled) of each non-APPROVED WO that holds an allocation (a DRAFT WO in a revision). So the totals do not drop during a revision, and they include WOs that are fully allocated.
- ASSUMPTION A20: the deploy runs in this order: stop the API and the worker, run migrations A, B, and C (C repairs the allocation cancel values, BR29), run the backfill script, start the new API. Migration B fills the legacy units that SQL can name. The script takes the row lock of the release setting first and stops with no change when `approval_released_at` exists. Otherwise it adds the General WO units, then stores `approval_released_at` in the same transaction, and every statement keeps the guard. The new API answers 503 `RECOMMENDATION_NOT_RELEASED` until that value exists. Two post-deploy checks must return 0: active sign-off rows outside the legacy set, and APPROVED WOs outside the legacy set.
- ASSUMPTION A21: a unit is empty only when it has no WO with quantity above 0. The empty-confirmation row stays active until a WO writer, a planning group move, or the next locked action of the unit ends it (flow.md → Stage computation).
- ASSUMPTION A22: the lifecycle id of a unit is the id of its active row by stage (the MAKER row in WAITING_APPROVAL, the APPROVER row in APPROVED and CONFIRMED_EMPTY). A unit with no active row (DRAFT, REVISION_REQUIRED) takes the id of the row with the greatest `seq`, a monotonic number from a database sequence that the service reads under the unit lock (`flow.md` → Stage computation). It is null when the unit has no row. The unit read returns it. The key, hash, and first result live in `recommendation_action_requests` with the scope `recommendation:<action>:<actor id>`. The rows stay (D11). The first result is stored for every success status (200 and 201). A replay answers 200.
- ASSUMPTION A23: the approve and the submit take the supplier locks from a first read of the preferred suppliers (an item to supplier map), and read the map again under the item lock. A unit is skipped with the cause `SUPPLIER_CHANGED` when the preferred supplier of any of its items differs from the first read, also when the new supplier is already in the locked set. A single-unit approve and the submit answer 409 `RECOMMENDATION_SUPPLIER_CHANGED`. The user sends a new request.
- ASSUMPTION A24: allocation quantities are in the item unit. A PO line has its own unit and a frozen ratio (`item_unit_ratio_n/d`, `schema.prisma:2171-2173`). The PO cancel converts the allocation cancel with this ratio, and a repair migration converts the stored values once (BR29, Q40, AC23f–AC23i).
- ASSUMPTION A25: the lifecycle events that no append-only row holds with a unit identity are written to `recommendation_unit_events`: `DRAFT_PO_CREATED`, `PO_ALLOCATED`, `DRAFT_PO_DELETED`, `WO_MOVED_OUT`, `WO_MOVED_IN` (BR22, `data.md`). The sign-off rows and `rm_work_order_changes` stay the source of the other history events.
- ASSUMPTION A26: `GET units` filters by tab and pages by cursor. The Sheet appends the next page with a button "Muat lebih banyak". The tab counts come from the server and cover all pages. The start bundle may change the append mode.
- ASSUMPTION A27: the legacy set also holds every unit with an APPROVED WO or an allocation at the cutover, and the new API answers 503 until the release time exists (BR20, A20).
- ASSUMPTION A28 (R16): a planning group move of an item answers 409 `RECOMMENDATION_LOCKED` when any WO that the move would carry is in a legacy unit that is not finished, is APPROVED, or holds an allocation. Reason: such a WO cannot enter a new-flow unit, because the batch approval needs a DRAFT WO and BR20 says that no new-flow unit holds an APPROVED WO at the start. The legacy unit finishes in the old flow first. The start bundle may change this default.
- ASSUMPTION A29 (R21): each new `rm_work_order_changes` row stores the unit identity at the time of the change (`unit_scope`, `unit_planning_group`, `unit_prodev_projection_id`, nullable). The history of a unit reads the rows that carry its identity, plus the rows without identity of the WOs that are in the unit now. So the history of a WO that moved is split at the move (AC48b). A writer audit lists every `rMWorkOrderChange.create` site in the plan.

## Ready

Ready: 2026-12-24, user (SA = mikaeladityan.99@gmail.com holder). The Definition of Ready holds: every category is Clear or N/A; the design assumptions A6, A8, A11–A29 of ARC go to the start bundle. A1 to A5, A7, A9, A10 are closed or replaced (Q32–Q39). Q40 (review r3) is a user decision.

SA hand-off: screens exist, so `Next: SA` writes the `ui.md` requirements (`feature-design` step 6 part A), then `ARC`.
Run shape: pipeline through `orchestrator`, this session is the orchestrator only; doc and code work run in Orca worktrees (user 2026-12-24).

## Open questions

- None.

# Purchase — Draft PO flexibility (slice PU2)

Status: Implemented on `feature/purchase-draft-flexibility` (integration `c3dcad5d26`; T69 rehearsal passed on the three production clones; records T70), QA pending (Ready 2026-12-29; DESIGN review APPROVED r2 at `e8debb21de`; PLAN review APPROVED r2 at `4c56b5b5e1`; start bundle approved 2026-12-29, mode 1). Tier: Full. Plan: [2026-12-29-purchase-draft-flexibility](../../../plans/2026-12-29-purchase-draft-flexibility.md). Release: [Release note](#release-note).
Changed by: [draft-move-panel](../draft-move-panel/README.md) (2026-12-31). It replaces D1 for the supplier change, the merge, and the split by lines with dialogs (side panels until 2027-01-01).
Design: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md); choices in [Design choices](#design-choices).
Owner modules: backend `apps/api/src/modules/application/purchase/po/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase/po`
Source: user request 2026-12-27 "Purchase — Scope Revisi dan Pengembangan" (cited as request §n). Slice split approved by the user on 2026-12-27.
Request items of this slice: 07 Change Supplier RM, 08 Automatic Supplier Regrouping, 09 Merge Draft PO, 10 Split Draft PO,
11 Merge/Separate Priority, 12 Quantity Allocation Validation; plus the blockers (request §21) and the history rows (request §22)
of these actions. Pending items of request §26: P03, P04, P05.
Depends on: [Draft PO management (PU1)](../draft-po-management/README.md) (implemented, merged to `staging` in #1173) and
[Recommendation approval](../../forecast/recommendation-approval/README.md) (implemented). This slice changes recommendation
BR28, PU1 BR5, and the forecast "Work Order PO gap" rule (see [Rule changes](#rule-changes-of-other-modules)). The design marks each delta "Change by PU2" in the
neighbor docs (recommendation-approval README and data.md, draft-po-management README, forecast README).

## Purpose

The Recommendation approve groups the Draft POs once, per supplier, currency, and optionally Priority (recommendation BR9).
Purchase must regroup them after that: change the supplier of a draft or of one RM line, merge drafts, split a draft, and
merge or separate Priority, while the approved quantity of each WO stays the same (request §7.1, §8–§10). Terms follow
`docs/product-context.md`.

## Problem and impact

- Problem: a Draft PO cannot change its supplier (`po.service.ts:2633-2637`). Two drafts cannot merge, and one draft cannot
  split. A Recommendation allocation cannot move or change (409 `RECOMMENDATION_ALLOCATION_LOCKED`, `po.service.ts:1890-1906`;
  recommendation BR28). The only way out today is to delete the draft with a reason (recommendation BR17), which releases the
  WO and needs a new Recommendation cycle.
- Who: Purchase staff (daily work on Draft POs); the PO approver (sees the result); PPIC and Manager SC (read the WO totals and
  the unit history, recommendation BR22).
- Outcome: Purchase regroups Draft POs freely before submit. Each action shows a preview, shows every blocker at once, keeps
  each WO reference and Priority, keeps the total per WO, and writes a history row with before and after values.
- Success signal: a buyer moves the RM "Label" of a 3-line draft to another supplier, merges three drafts of one supplier into
  one "Mixed Priority" draft, and splits 10,000 pcs into 6,000 and 4,000, with no draft delete and with the WO totals of the
  unit panel unchanged.
- Non-goals (other slices): draft cancellation with WO return to PPIC, approval levels, CSCO document, PO revision after
  Ordered, also split after Ordered (PU3; P05, user 2026-12-28 Q7). Combining a WO need into the next month (a PPIC
  revision, Q5). Tracking (PU4). Payment (PU5). Purchase Request (PU6). A change of the total, the Priority,
  or the origin of a WO need (request §7.1: WO ❌) stays with PPIC (recommendation BR15, BR16; PU3).
- Affected modules: `purchase/po` (draft core, replace, delete audit, detail, list, blockers, history), `purchase/po/recommendation-approval`
  (allocation rules), `forecast/recommendation` (unit history events, unit panel totals), `item` (supplier links, read only).
- Affected data: `purchase_orders`, `purchase_order_items`, `po_work_order_allocations`, `purchase_order_changes`,
  `purchase_order_charges`, `purchase_order_payment_terms`, `purchase_order_deletion_audits`, `recommendation_unit_events`,
  `item_suppliers` (read only).

## Codebase findings

CodeGraph index: `codegraph init` in this worktree (5,427 files). Development data: not read (worker session,
`docs/conventions/discovery.md` §1.6). Line numbers are from `staging` at `a26f39deb5`.

Exists:
- Exists: a replace refuses a supplier change: "Supplier pada draft tidak dapat diubah" (`apps/api/src/modules/application/purchase/po/po.service.ts:2633-2637`).
  Edit is allowed only in `DRAFT` (`po.service.ts:2600-2601`).
- Exists: the PO lock already expects a supplier change under the PO row lock. It locks the supplier row first, then the PO row
  with the locked supplier in its condition, and retries when the supplier changed (`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:930-957`).
- Exists: the PO category and every permission key come from the supplier: `is_fragrance` → FRAGRANCE, else `source` IMPORT or
  LOCAL (`purchase-order.shared.ts:138-152`). So a supplier change can change the category, the permission keys, and the
  PO number series (`apps/api/src/modules/application/purchase/po/approval/approval.service.ts:82`).
- Exists: the PO number is assigned at approve only (`approval.service.ts:82-87`). A draft has no number, so a merge or a split
  never consumes or frees a PO number.
- Exists: `item_suppliers` holds the supplier links of an item: `unit_price` (4 decimals), `currency`, `min_buy`, `lead_time`,
  `is_preferred`; one row per item and supplier; at most one preferred row per item (`apps/api/prisma/schema.prisma:5277-5301`).
  An item has at most 5 links (`packages/shared/src/item/item-supplier.schema.ts:8`).
- Exists: a draft line does not need a link of the PO supplier. The link is needed only for `sync_master_price`
  (`po.service.ts:1427-1440`). A line without a link has no master price, so the optional `override_reason` key applies
  (`apps/api/src/modules/application/purchase/po/approval/completeness.utils.ts:53-55`).
- Exists: the draft currency falls back to the supplier currency on create (`po.service.ts:2131`). A draft has one currency
  (recommendation BR10). The submit gate refuses an exchange rate ≤ 0 or above 1,000,000 (`completeness.utils.ts:57-58`).
- Exists: one allocation table `po_work_order_allocations` with `allocated_qty`, `cancelled_qty`, `cancelled_line_qty`, and the
  pair `recommendation_sign_off_id` + `work_order_priority` (both null or both set) (`schema.prisma:2537-2563`).
- Exists: two unique keys on allocations: one per WO and PO line (`schema.prisma:2558`), and one per WO and APPROVER row
  (`po_work_order_allocations_work_order_sign_off_key`, `schema.prisma:2560`; recommendation data.md:188). The second key
  forbids one WO of one Recommendation in two PO lines, so a quantity split of a Recommendation line breaks it today.
- Exists: one line per item and unit per PO (`@@unique([po_id, item_id, unit_id])`, `schema.prisma:2344`). A merge of two drafts
  that hold the same item and unit cannot keep two lines.
- Exists: the Recommendation allocation lock: a draft with a Recommendation allocation refuses a drop, a lower value, a new
  allocation, and a higher value on any line (`po.service.ts:1884-1906`). A kept allocation keeps its sign-off id and Priority
  (`po.service.ts:1908-1926`).
- Exists: the WO cap: Σ(allocated − cancelled) of a WO plus the competing reserved quantity must not exceed the WO quantity,
  else 409 `WORK_ORDER_ALLOCATION_OVERFLOW` (`po.service.ts:1727-1747`, `:2184`, `:2717`).
- Exists: S4-1 BR11 "one active PO per item per month" runs only when the saved PO source is not `MANUAL`. It ignores other
  `MANUAL` PO and every line with a Recommendation allocation (BR26) (`po.service.ts:1788-1820`, `:2164-2170`, `:2689-2697`).
- Exists: the PO date rule: a PO whose WO lines are of exactly one month must have its PO date in that month; any other PO
  accepts a month up to the current month (`packages/shared/src/purchase/po/po-date-rule.ts:25-37`). A draft can already hold
  WOs of several months, because the Recommendation grouping runs across every unit and month of one approve (recommendation BR9).
- Exists: payment terms are stored as percent and due date per PO; the amounts come from the supplier payable
  (`schema.prisma:2400-2420`; `purchase-order.shared.ts:815`). Submit needs terms that sum to the supplier payable (PU1 BR9;
  `completeness.utils.ts:60-63`). A draft with a `PAID` term cannot change (`po.service.ts:58-71`).
- Exists: charges and discounts are rows per PO with a category snapshot (`schema.prisma:2376-2398`); the discounts of one PO are
  not more than its subtotal (po-discount BR3). The VAT choice and "no additional charges" are PO flags (`schema.prisma:2159-2160`).
- Exists: the replace uses `expected_version` and answers 409 `STALE_PURCHASE_ORDER_VERSION` (`po.service.ts:2603-2605`;
  `purchase-order.shared.ts:43-48`). It takes the shared `SUPPLIER_CATEGORY` lock first, then the unit locks of the WOs, then
  the PO row (`po.service.ts:2588-2598`).
- Exists: draft create idempotency: scope `po-draft:<actor id>`, key row with FK `ON DELETE CASCADE` to the PO
  (`schema.prisma:2217-2230`; po-draft-idempotency BR2, BR9). PU1 bulk submit uses a key table with no FK, because a later draft
  delete must not remove the stored result (`schema.prisma:2250-2265`).
- Exists: draft delete is hard, with a deletion audit snapshot (`schema.prisma:2267-2283`). A delete of a draft with a
  Recommendation line needs a reason and writes one `DRAFT_PO_DELETED` unit event per unit (`apps/api/src/modules/application/purchase/po/deleted-draft/deleted-draft.service.ts:178`, `:230`).
- Exists: the unit history events `DRAFT_PO_CREATED`, `PO_ALLOCATED`, `DRAFT_PO_DELETED`, `WO_MOVED_OUT`, `WO_MOVED_IN`
  (`schema.prisma:3353-3359`). A PO event stores `po_slug`, `po_number`, `supplier_name` copied at the event, `sign_off_id`,
  and `note` (`schema.prisma:1256-1281`). A supplier change makes the copied `supplier_name` of `DRAFT_PO_CREATED` old; the
  rows are append-only (recommendation BR22), so the change needs its own event.
- Exists: PO history types end with `DRAFT_CREATED`, `DRAFT_GENERATED`, `DRAFT_UPDATED` (PU1), one row per save with
  `po_item_id` NULL (`schema.prisma:98-115`). No type exists for a supplier change, a merge, or a split.
- Exists: amend after Ordered (`ORDERED`, `PARTIALLY_RECEIVED`): reason, `version + 1`, `AMENDED` row, no approval, no supplier
  change (`apps/api/src/modules/application/purchase/po/amend/amend.service.ts:123-149`, `:659`).
- Exists: the draft write routes allow act-as (no `forbidActAs` guard) (`apps/api/src/modules/application/purchase/po/po.route.ts:95-96`).
  Bulk submit refuses act-as (PU1 BR12).

Not found:
- Not found: a merge, a split, a supplier change, or an allocation move on any path.
- Not found: a read of compatible drafts per supplier and currency (needed for the regroup offer, request §8.2).

Reuse:
- Reuse: the PU1 blocker shape `{ cause, owners[], action }` and the strip (PU1 BR10), the bulk result shape (PU1 BR12),
  the history row per action (PU1 BR13, data.md → History row shape), the Priority and source derivation (PU1 BR3, BR4, BR19).
- Reuse: `lockPurchaseOrderSupplierFirst` for the supplier change (`purchase-order.shared.ts:938`); `lockDraftResourceSet`
  for many suppliers and items in one ordered lock set (`po.service.ts:1533`); the WO cap (`po.service.ts:1727`).
- Reuse: the deletion audit for drafts that a merge removes (user 2026-12-28 Q3, BR8), and the key table pattern of PU1 bulk submit.

Affected:
- Affected: recommendation BR28 and PU1 BR5 (allocation lock), the recommendation data rule "one allocation per WO per APPROVER row"
  (data.md:188), recommendation BR11 (Priority kept "after Merge" now also after split and supplier change), recommendation BR22
  (new unit events). See [Rule changes](#rule-changes-of-other-modules).
- Affected: every caller of `assertRecommendationAllocationsKept` and of the allocation gate; the unit panel tab "Total Pembelian"
  must read the same WO totals before and after an action.
- Affected: PU3 P06 — a merge makes more drafts with several WOs, so the cancel of one WO (request §11.2) touches more drafts.

Practice:
- Practice: a merge of purchase documents is allowed only for one vendor and documents that are still in the request or draft
  state; the other documents are cancelled or deleted into the one that stays. (Odoo Apps, Merge RFQ for Odoo 17,
  <https://apps.odoo.com/apps/modules/17.0/merge_rfq>; Oracle PeopleSoft Purchasing 9.2, Purchase Order Consolidation,
  <https://docs.oracle.com/en/applications/peoplesoft/financials-and-supply-chain-management/9.2.056/peoplesoft-purchasing/purchase-order-consolidation.html>)
  Odoo Apps listings are vendor pages: a hint only.
- Practice: one demand can be split over several vendors by quantity, and the parts add up to the demand.
  (SAP Help, Splitting Quota Arrangement, <https://help.sap.com/SAPHelp_46c/helpdata/EN/f4/7d268644af11d182b40000e829fbfe/content.htm>;
  Odoo Apps, Split Purchase Order, <https://apps.odoo.com/apps/modules/18.0/eg_split_purchase_order>; Odoo 18 docs,
  Alternative RfQs, <https://www.odoo.com/documentation/master/applications/inventory_and_mrp/purchase/manage_deals/calls_for_tenders.html>)
- Practice: a change of the source of supply determines the price again from the new source; a manual price is not carried.
  (Microsoft Learn, Dynamics AX 2012, About editing a purchase release order: "remove the link … and recalculate the price",
  <https://learn.microsoft.com/en-ca/dynamicsax-2012/appuser-itpro/about-editing-a-purchase-release-order>; Oracle NetSuite
  community, prices reset to the item purchase price after a vendor change, <https://community.oracle.com/Netsuite/english/discussion/comment/16804529>)
  The NetSuite thread is a practitioner source: a hint only.
- Practice: re-approval after a PO change is a configurable rule on chosen fields; a change before the first approval goes through
  the normal approval. (Oracle PeopleSoft, Establishing Change Options and Approval Rules,
  <https://docs.oracle.com/en/applications/peoplesoft/financials-and-supply-chain-management/9.2.056/peoplesoft-purchasing/establishing-change-options-approval-rules.html>;
  Microsoft TechNet, Set up a reapproval rule for purchase orders, <https://technet.microsoft.com/en-us/library/jj683229.aspx>)
- Practice: a write that carries a stale version is refused with 409, and the client reads again. (Elastic, Optimistic
  concurrency control, <https://www.elastic.co/guide/en/elasticsearch/guide/2.x/optimistic-concurrency-control.html>;
  Wikipedia, Optimistic concurrency control, <https://en.wikipedia.org/wiki/Optimistic_concurrency_control>)
- Practice: row locks taken in one fixed order prevent deadlocks; the server aborts one side of a deadlock. (PostgreSQL mailing
  list, Tom Lane, <https://postgresql.org/message-id/16757.1349921393%40sss.pgh.pa.us>; PostgreSQL manual, Explicit Locking,
  <https://www.postgresql.org/docs/current/explicit-locking.html>)
- Practice: a non-idempotent request carries a client key; a repeat returns the first result; the same key with another payload
  is refused. (IETF draft-ietf-httpapi-idempotency-key-header-09, <https://www.ietf.org/archive/id/draft-ietf-httpapi-idempotency-key-header-09.html>;
  Stripe API, Idempotent requests, <https://docs.stripe.com/api/idempotent_requests>)
- Practice: a change document stores the field, the old value, the new value, the user, and the time (PU1 Practice: SAP CDHDR and
  CDPOS; OWASP Logging Cheat Sheet). A disabled control explains its cause (PU1 Practice: NN/g).

Recommendation:
- Recommendation: treat change supplier per line, split by supplier, and regroup as one action: lines move to another draft of
  the new supplier. Treat Merge Priority as a merge and Separate Priority as a split by Priority. This gives three server actions:
  supplier change, merge, split.
- Recommendation: keep "one Recommendation allocation per line" and let one WO hold several lines in several drafts; replace the
  per-APPROVER unique key with the WO total check of each action (D13: the design names the constraint or the exception).
- Recommendation: one transaction per action, `expected_version` of every draft in the request, the existing lock order, and an
  idempotency key per dialog open in a key table with no FK to a draft.

## Challenge (weak points of the request)

1. A quantity split of a Recommendation line (request §10.2) conflicts with the unique key "one allocation per WO per APPROVER
   row" (`schema.prisma:2560`; recommendation data.md:188). Evidence above. → BR12 (design changes the key). No question: request
   §7.1 allows "Distribusi quantity" for WO.
2. A merge of two drafts with the same RM breaks the unique key "one line per item and unit per PO" (`schema.prisma:2344`) and the
   rule "one Recommendation allocation per line" (recommendation BR28). The request example §9.2 does not say whether the RMs
   differ. → Q5.
3. "Payment Terms kompatibel" and "Ketentuan transaksi kompatibel" (request §9.1) are not defined. Terms, ETA, charges, discounts,
   VAT choice, exchange rate, and notes are per PO. → Q4.
4. "Supplier tidak mendukung RM" (request §8.4) is a new rule: today a line does not need a supplier link (`po.service.ts:1427-1440`).
   → Q6.
5. A supplier change can move a PO to another category (`purchase-order.shared.ts:138-152`): other permission keys and another
   PO number series. → BR6 (default from S05; no question).
6. A merge removes drafts. The request does not say what happens to them, and PU3 owns draft cancellation. → Q3.
7. "Split setelah Ordered" (request §10.4) is P05; SCOPES puts PO revision after Ordered in PU3, the PU1 report maps P05 to PU2. → Q7.
8. The request asks for no extra rule on a supplier change approval; P03 is open. → Q1.
9. A merge across Recommendation periods (P04): the code already allows a draft with WOs of several months (recommendation BR9;
   `po-date-rule.ts:25-37`). → Q2.

Round 1 closed points 2–4 and 6–9 (user 2026-12-28). The Q5 answer is free text; the rule BR22 records its reading, and
ASSUMPTION-Q5 shows it at the Ready stop. No answer conflicts with another: Q2 allows a merge across periods, and Q5 refuses only
the same RM and unit from WOs of different months, so a merge across periods works when the RMs differ (AC31, AC34).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchase staff | Change the supplier of a draft or of lines, merge drafts, split a draft, merge or separate Priority | `purchase:po:<fragrance\|import\|local>:write` | PO category from the supplier; a category change needs `:write` of the old and the new category (BR6) | implemented |
| Purchase staff | Read the preview, the compatible drafts, and the history | `purchase:po:<category>:read` | PO category | implemented |
| PO approver | Sees the flag "Supplier diubah" with the supplier and price before and after and the change note (BR21); no extra approval step | `purchase:po:<category>:approve` | PO category | implemented (P03, user 2026-12-28 Q1) |
| PPIC, Manager SC | Read the unit history events and the WO totals on the unit panel | `forecast:rm:submit` or `forecast:rm:approve` with `forecast:rm:read` | every unit | implemented (BR16) |

No new permission key is proposed: request §23 gives Change Supplier and Merge/Split to Purchase. A merge removes drafts, but no WO
is released and every line stays in the merged draft, so `:delete` is not needed (default; recommendation BR17 asks a reason
only for a delete that releases a WO). The actions are allowed under act-as, like the draft replace (`po.route.ts:95`). A
system position passes every permission check.

## Scope

In scope:
- Change Supplier for a whole draft and per RM line, with preferred and candidate suppliers, supplier price, recalculation, and an
  impact preview (request §8.1).
- Automatic regrouping of moved lines into a new draft, or into a compatible draft that the preview offers (request §8.2).
- Merge Draft PO with rules, preview, and blockers (request §9).
- Split Draft PO by Priority, RM, quantity, and supplier, with the live quantity check (request §10.1–§10.3; delivery schedule:
  out of scope, user 2026-12-29).
- Merge Priority and Separate Priority on drafts (request §5.1, item 11).
- Quantity allocation validation: the total per WO stays equal; no negative part; no duplicate need (request §7.1, §10.4, §21.4).
- The blocker rows of request §21.1 for these actions: Incompatible Supplier, Unallocated Quantity, Quantity Mismatch; and the §8.4
  and §9.4 blockers.
- History rows of these actions on the PO and on the Recommendation unit (request §22; recommendation BR22).

Out of scope:
- Split or merge after Ordered: PU3, with PO Revision after Ordered, its approval, and its versions (P05, user 2026-12-28 Q7;
  request §10.4, §11.3).
- Split by delivery schedule (request §10.1 "Split berdasarkan jadwal pengiriman"): after Ordered, one PO already holds several
  shipments, each with its own ETA and quantity per PO line (`PurchaseTrackingShipment`, `PurchaseTrackingShipmentItem`,
  `schema.prisma:2686-2740`), and supplier production batches per PO line (`PurchaseTrackingProductionBatch`, `schema.prisma:2653-2680`).
  So partial delivery and production batches (PU4, tracking) serve it on one PO, not two drafts (user 2026-12-29 correction).
- Change of the total, Priority, or origin of a WO need (request §7.1 WO ❌): PPIC revision (recommendation BR15, BR16; PU3).
  This covers a move of a December need into January: PPIC decides it through a Recommendation revision (user 2026-12-28 Q5).
- Draft cancellation and WO return to PPIC (PU3, P06). Approval levels (PU3, P01).
- Merge or split of a PO with an old `rm_id` line: such a PO never shows or changes (po-qc-items BR3, `purchase-order.shared.ts:41`, L671).
- A change of `item_suppliers` (preferred flag or price) by these actions (request §8.3).
- Bulk merge of several groups in one request: one merge per request (default; request §9 describes one merge).

## Business rules

Rules after round 1 (user 2026-12-28). Every row is `implemented` on the feature branch (T70); QA (T72–T75) is pending.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Purchase changes the supplier of a whole Draft PO while it is `DRAFT`. The draft keeps its slug, lines, quantities, WO allocations, Priority snapshots, manual Priority, and history. Its currency becomes the currency of the new supplier. Each line price follows BR3. | request §8.1, §8.3; `purchase-order.shared.ts:930-957`; `po.service.ts:2131` | service + contract | implemented |
| BR2 | Purchase moves one or more lines of a draft to another supplier. The moved lines leave the draft and go to a new Draft PO of the new supplier, or to a compatible draft of that supplier that the user picks in the preview (same supplier, currency, `DRAFT`, BR7 rules). A move of every line is a BR1 change. | request §8.2 ("membentuk Draft PO terpisah atau menawarkan penggabungan"); recommendation BR10 (no silent append) | service + UI | implemented |
| BR3 | The supplier picker lists the preferred supplier of the RM first, then its other linked suppliers, with the link price and currency. A line takes the link price of the new supplier when the link currency equals the draft currency and the price is above 0. Else the price is empty (0) and the preview shows "Harga supplier belum tersedia" or "Currency membutuhkan penyesuaian". The old price never carries over. Only active suppliers that hold a link to the RM can be chosen; another supplier is refused with "Supplier tidak mendukung RM", and the user adds the link in the item master first. | request §8.1, §8.3, §8.4; user 2026-12-28 (Q6); `schema.prisma:5277-5301`; `item-supplier.schema.ts:8`; Practice (price determined again) | service + UI | implemented |
| BR4 | A supplier change, a merge, and a split never change `item_suppliers`: not the preferred flag, not the price. | request §8.3 | service | implemented |
| BR5 | A supplier change is refused, with every cause at once, when the new supplier is inactive, when the draft is not `DRAFT`, when the actor lacks a key of BR6, when the new supplier has no link to a moved RM (BR3), or when the change note is empty (BR21). A missing supplier price or a currency mismatch does not refuse the change; the submit gate refuses a price of 0 (PU1 BR9). | request §8.4, §21.5; PU1 BR9, BR10, BR11 | service + UI | implemented |
| BR6 | When the new supplier has another category (FRAGRANCE, IMPORT, LOCAL), the actor needs `:write` of the old and the new category. After the change, the PO keys and the PO number series follow the new supplier. | S05; `purchase-order.shared.ts:138-152`; `approval.service.ts:82` | service | implemented |
| BR7 | A merge takes 2 or more drafts. Every draft is `DRAFT`, has the same supplier and the same currency, has no `PAID` term, and holds only item lines. A legacy WO allocation and a Recommendation allocation never meet in one draft. The result holds at most 100 lines. Drafts of different Recommendation periods can merge (BR23). The same RM and unit in two drafts follows BR22. | request §9.1, §9.4; user 2026-12-28 (Q2, Q5); recommendation BR28; `po.service.ts:58-71`; `po-draft.schema.ts:50`; `purchase-order.shared.ts:41` | service + UI | implemented |
| BR8 | The user picks one selected draft as the main draft. The main draft keeps its slug and history and receives every line of the other drafts with its quantity, WO allocation, Priority, manual quantity, and note. The currency must be equal (BR7). Every other header value follows the main draft: exchange rate, PO date, ETA, Payment Terms (percent and due dates), charges and discounts, VAT choice, and notes. The charges and discounts of the other drafts are not carried. The term amounts are computed again from the new supplier payable. The other drafts are deleted as a draft delete: their snapshot goes to "Draft Logs" with the note "Digabung ke <draft utama>". The history of the main draft records the origin draft of each line. The source and Priority badges are derived again (PU1 BR3, BR4): Priority + Non-Priority gives "Mixed Priority". | request §9.2, §9.3, §5.4; user 2026-12-28 (Q3, Q4); PU1 BR3, BR4, BR21; recommendation BR11; `purchase-order.shared.ts:815` | service | implemented |
| BR9 | Before a merge, the preview shows the selected drafts, the supplier, the RM count, the quantity per RM and unit, the total value, the Priority, the WO references, each header difference, and the result. The preview writes nothing. | request §9.3 | API + UI | implemented |
| BR10 | A split makes one or more new drafts from one draft, by Priority, by RM (whole lines move), by quantity (a line is divided), or by supplier (BR2). The origin draft keeps the rest. The new drafts copy the origin header (Q4 does not apply). There is no split by delivery schedule (Out of scope). | request §10.1, §10.2; user 2026-12-29 (correction) | service + UI | implemented |
| BR11 | For each divided line, the parts add up to the original quantity. A part is above 0, in the precision of the item unit (whole for FG, 2 decimals for RM). The screen shows "Awal", "Draft asal", and each part, and it fills the rest by itself: an edited part changes "Draft asal", an edited "Draft asal" changes "Bagian 1", and the other parts stay. A value above the free quantity becomes the maximum. A removed part goes back to "Draft asal". The columns always add up to "Awal", so the screen has no "Sisa" column (user 2026-12-30). The finishing action is "Pisahkan" (request label "Konfirmasi", DS-W01). The server refuses a request whose parts do not add up (422) and writes nothing. | request §10.3, §10.4, §21.1; S4-1 BR15 (unit precision); user 2026-12-30 (filled rest) | service + UI | implemented |
| BR12 | An allocation of a WO moves between drafts only through BR1, BR2, a merge, or a split. For each WO, Σ(allocated − cancelled) over all PO lines is the same before and after the action. Each line holds at most one Recommendation allocation; one WO may hold lines in several drafts. A moved allocation keeps its `recommendation_sign_off_id` and `work_order_priority`. No legacy WO allocation joins a draft with a Recommendation allocation. These actions never change the total, the Priority, or the origin of a WO need. **Change by PU3** ([transaction-control, Rule changes](../transaction-control/README.md#rule-changes-of-other-modules)): kept for the PU2 actions. Three PU3 paths change a WO total on purpose and are the allowed exceptions: the WO return (PU3 BR9), the draft adjustment at the Manager SC approve (PU3 BR16), and the approved cancel of the open quantity (PU3 BR23). The split A/B (PU3 BR24) is no exception: it keeps each WO total equal. Status of this change: implemented. | request §7.1, §7.2, §10.4, §21.4; recommendation BR11, BR28 (changed, see Rule changes) | service + DB | implemented |
| BR13 | "Gabung Priority" is a merge (BR7, BR8) of a Priority draft and a Non-Priority draft of one supplier. "Pisah Priority" is a split by Priority of a "Mixed Priority" draft: the origin keeps the PRIORITY lines and one new draft takes the NON_PRIORITY lines. A line Priority never changes. | request §5.1, §5.4; recommendation BR9, BR11; PU1 BR5, BR19 | service + UI | implemented |
| BR14 | A divided WO line that also holds manual quantity (PU1 BR6) gives its allocated quantity to the parts first, in part order, and its manual quantity to the last parts. Each part with manual quantity copies the line note (`manual_reason`). | default, ASSUMPTION-1; PU1 BR6 | service | implemented |
| BR15 | Each action writes one PO history row per affected draft, in the transaction of the action, with the actor, the time, the type, before and after values, the reason, and the related draft slugs: supplier change, merge (on the merged draft and in the audit of each removed draft), split (on the origin and on each new draft). The reason is optional for a merge and a split, and required for a supplier change (BR21). | request §22; user 2026-12-28 (Q1); PU1 BR13; S02, S13 | service | implemented |
| BR16 | Each action that moves a Recommendation allocation or changes the supplier of a draft with one writes one unit event per affected unit: supplier changed, draft merged, draft split, and `DRAFT_PO_CREATED` for each new draft. Earlier events never change. | recommendation BR22; `schema.prisma:1256-1281`, `:3353-3359` | service | implemented |
| BR17 | Each action names every draft it touches with the `expected_version` the user saw. It runs in one transaction with the existing lock order (shared `SUPPLIER_CATEGORY` lock, unit locks, then PO rows in one fixed order, then item, link, and WO rows). It checks the status and the version under the lock. A stale version answers 409 `STALE_PURCHASE_ORDER_VERSION`; a draft that is no longer `DRAFT` answers with the existing "Hanya draft yang dapat diganti" refusal. Nothing is written in either case. | D12, D14; `po.service.ts:2588-2605`; Practice (optimistic concurrency, lock order) | service | implemented |
| BR18 | Each action request carries an `idempotency_key` made once per action page open (the design moved the dialogs to pages, ui.md U2). The scope holds the action and the actor id. The key, the request hash, and the first result are stored in the transaction of the action, in a table with no FK to a draft. The same key and hash returns the first result; the same key with another hash answers 409 `IDEMPOTENCY_CONFLICT`. | S11; L363, L452, L455; PU1 BR12 key table; po-draft-idempotency BR9 (a cascade removes the key with a deleted draft) | service + DB unique | implemented |
| BR19 | Every resulting draft passes the existing save rules: S4-1 BR11 (one active PO per item per month, with the BR26 skip of Recommendation lines), the PO date rule, the WO cap, and the discount bound. A refusal names the rule and the draft, and nothing is written. The rule also refuses a split that puts one item without a Recommendation allocation (a manual line or an old Work Order line) into two result drafts that are not `MANUAL`. That refusal comes from the plan, in the preview and in the write. It names the item and no PO, because the other draft does not exist yet (user 2026-12-30). | `po.service.ts:1788-1820`, `:1727-1747`; `po-date-rule.ts:25-37`; po-discount BR3 | service | implemented |
| BR20 | Blockers of these actions use the PU1 shape (cause, owners, action), show all at once, and keep the user input. New causes: "Supplier tidak aktif", "Supplier tidak mendukung RM", "Harga supplier belum tersedia", "Currency membutuhkan penyesuaian", "Incompatible Supplier", "Currency berbeda", "Unallocated Quantity", "Quantity Mismatch", "Hasil lebih dari 100 baris", "RM sama dari WO bulan berbeda", "RM sama dari WO berbeda". The owner is "Staff Purchase"; the two "RM sama" causes add the owner "PPIC" (BR22). | request §8.4, §9.4, §21.1, §21.5; PU1 BR10; user 2026-12-28 (Q5, Q6) | API + UI | implemented |
| BR21 | A supplier change (BR1, BR2) needs a change note (1–500 characters). There is no extra approval: the existing PO approval checks the new supplier. While the PO waits for approval, the approver sees the flag "Supplier diubah" with each change: the supplier and the line prices before and after, the note, the actor, and the time. A draft that a regroup creates (BR2) shows the flag too. **Change by PU3**: kept — the worklist badge stays next to the new column "Jenis", and the section "Perubahan Supplier" stays on the PO detail where the Setujui PO dialog opens ([transaction-control ui.md U5](../transaction-control/ui.md#screen-design-decisions)); implemented. | request §22; P03; user 2026-12-28 (Q1); Practice (re-approval only after approval) | service + contract + UI | implemented |
| BR22 | Two lines with the same RM and unit that hold allocations of different WOs never become one line. A merge or a regroup into a compatible draft (BR2) that would put them in one draft is refused; the regroup offer marks such a draft with the cause. For WOs of different months the cause is "RM sama dari WO bulan berbeda", with the RM and both months, and the text "Penggabungan kebutuhan ke bulan berikutnya diputuskan PPIC melalui revisi Rekomendasi". For WOs of one month (for example a General WO and a Prodev WO of one item) the cause is "RM sama dari WO berbeda". | user 2026-12-28 (Q5, free text; ASSUMPTION-Q5); recommendation BR9, BR11; `schema.prisma:2344` | service + UI | implemented |
| BR23 | A merge of drafts of different Recommendation periods is allowed when BR22 holds. Each line keeps its WO, unit, period, and Priority. View Source shows the period per line (PU1 BR14), and the draft header shows every period of its lines. | P04; user 2026-12-28 (Q2); recommendation BR9; `po-date-rule.ts:25-37` | API + UI | implemented |
| BR24 | A line without allocation (manual) and a line with the same RM and unit in another draft become one line on a merge. A manual line joins a WO line as manual quantity (PU1 BR6: the note is required at submit). Two manual lines add their quantities. The merged line takes the unit price, the note, and the manual Priority of the line in the main draft; when the main draft has no such line, it takes them from the WO line, else from the line of the first selected draft. The line Priority of a WO line stays its snapshot (PU1 BR19). The preview shows each price and Priority difference. | user 2026-12-28 (Q4, Q5 option 1 part); PU1 BR6, BR19; `schema.prisma:2344` | service + UI | implemented |
| BR25 | A WO is "belum dibelikan" (not bought yet) when all hold: it is an item General WO (`prodev_projection_id` is null) with status `APPROVED`; its period is before the current business month (Asia/Jakarta, `period-month.ts:34`) and inside the 24-month Open PO history window; its ordered quantity is below its quantity. The ordered quantity is Σ(allocated − cancelled) of its allocations on a PO with status `ORDERED`, `PARTIALLY_RECEIVED`, or `RECEIVED`. An allocation on a PO with status `DRAFT`, `PENDING_APPROVAL`, or `CANCELLED` is not ordered. The difference ("Selisih") is the quantity minus the ordered quantity. A Prodev WO never gets the mark. **Change by PU3**: kept — PU3 adds no PO status. A PO with a waiting revision keeps its status, and PO B of a split is `ORDERED`, so its allocations count as bought; implemented ([transaction-control, Rule changes](../transaction-control/README.md#rule-changes-of-other-modules)). | user 2026-12-29 (Ready stop, new requirement; round 2 Q9: `PENDING_APPROVAL` is not bought, Q11: General WO only; correction after Q8); forecast README "Work Order PO gap" (statuses, General WO); `rm-open-po.shared.ts:264-300` | read (API) | implemented |
| BR26 | The RM Recommendation row of an item with one or more BR25 WOs shows the mark "WO belum dibelikan". The tooltip lists each such WO month with three values only: the WO quantity, the ordered PO quantity, and the difference. The mark sits in the Open PO column of the RM row, before the month entries, and belongs to no month: a past month without an Open PO has no entry (`open-po-periods.ts`). The mark is a derived read: no new table, no job, no stored flag. The existing "≠ WO" mark and the unit panel tab "Total Pembelian" do not change. | user 2026-12-29 ("tanda bahwa wo bulan lalu belum dibelikan ... terkirim ke ppic rekomendasi", "solusi yang mudah"); round 2 Q8 (option A), narrowed by the correction after Q8 ("yang kurang tanda bahwa ada selisih wo dan po lalu belum di belikan") | read (API) + contract + UI | implemented |
| BR27 | Decision: no automatic zero. The mark never changes data: a WO keeps its quantity, status, and allocations, in PU2 and in later slices. The idea "otomatis jadi 0" is rejected, because the mark and the PO status already tell PPIC the state, and a zero would lose the history. The mark goes away only when the data changes: the WO is fully on ordered POs, its status is no longer `APPROVED`, or its month leaves the 24-month window. | user 2026-12-29 (round 2 Q10: "gak usah deh, kan sudah ada tanda tadi tinggal main status saja toh dan jika jadi 0 historynya akan hilang") | read (API) | implemented |

### Rule changes of other modules

Recommendation BR28, sentence by sentence (`docs/modules/forecast/recommendation-approval/README.md:173`):

| BR28 sentence | PU2 |
|---|---|
| "A Draft PO of this flow is not a target of the legacy 'Tambah ke PO'." | stays |
| "A Recommendation line holds exactly one allocation, on every path that changes a Draft PO." | stays; one WO may now hold several lines in several drafts (BR12) |
| "A draft that holds a Recommendation allocation accepts no allocation of any other WO on any of its lines, new or old, and no new allocation of a new-flow WO." | changes: it accepts a Recommendation allocation that moves in through BR1, BR2, a merge, or a split, when the WO total stays equal (BR12). A legacy WO allocation and an allocation from outside these actions stay refused |
| "Purchase cannot drop or lower a Recommendation allocation through a draft replace." | stays for the replace (`PUT /:slug`); a PU2 action moves an allocation, it never drops one |
| "A new line with no allocation (manual quantity) is allowed." | stays |
| The WO quantity bound 1,000,000,000 (`WorkOrderQuantitySchema`), the Discontinue check, and the approve skip `QUANTITY_OVER_LIMIT` | stay |
| "Purchase deletes the whole draft with a reason (BR17)." | stays |

Other rules:
- Recommendation data rule "One allocation per WO per APPROVER row" (data.md:188, key `po_work_order_allocations_work_order_sign_off_key`):
  changes; the key is dropped, a per-line partial unique replaces it, and the WO total of BR12 is a service check under the WO
  locks ([data.md → Allocation invariants](data.md#allocation-invariants-br12), D2).
- Recommendation BR11 "The line keeps that Priority, also after Merge": stays and extends to split and supplier change.
- Recommendation BR22: gains the events of BR16.
- PU1 BR5 "The allocation and its Priority do not change": changes; the allocated quantity of a line changes only by a PU2 move
  that keeps the WO total. The Priority still never changes.
- Recommendation AC41, AC41b, AC41c stay valid for the replace path.
- Forecast README "Work Order PO gap" (`docs/modules/forecast/README.md:54-64`), "No marker when the PO quantity is 0": changes
  for a WO of an earlier month; BR25 and BR26 add the mark "WO belum dibelikan" in the Open PO column of the RM row, before the month entries. The "≠ WO" cell mark stays as it is.

## Acceptance criteria

Draft examples. Numbers follow the rules above. Prices are per pcs in IDR unless named.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR3 | Given DPO-A of supplier HELICONIA (LOCAL, IDR) with 1 line Botol 30 ml 10,000 pcs at Rp1,500, allocated to WO 412 (10,000, PRIORITY), and a SINAR (LOCAL, IDR) link for Botol 30 ml at Rp1,400, when Purchase changes the supplier of DPO-A to SINAR with the note "Harga lebih murah", then DPO-A keeps its slug, the allocation 10,000, and PRIORITY; the price is Rp1,400 and the line total Rp14,000,000. | Ganti Supplier page `/purchase/po/$slug/supplier` | service test |
| AC2 | BR3, BR5 | Given DPO-A of AC1 and supplier MEKAR with no link for Botol 30 ml, when Purchase changes the supplier to MEKAR with a note, then the change is refused with "Supplier tidak mendukung RM: Botol 30 ml" and DPO-A does not change. | Ganti Supplier page | service test |
| AC3 | BR1, BR3 | Given supplier SURYA (IDR) with a Botol 30 ml link in USD at 0.0900, when Purchase changes DPO-A to SURYA, then the draft currency is IDR, the Botol 30 ml price is empty, the preview shows "Currency membutuhkan penyesuaian", and a later submit lists `items` (PU1 BR9). | Ganti Supplier page | service test |
| AC4 | BR2 | Given DPO-001 of HELICONIA with Botol, Tutup Botol, and Label (10,000 pcs each) and no SINAR draft, when Purchase moves Label to SINAR, then DPO-001 keeps Botol and Tutup Botol, and a new SINAR draft holds Label 10,000 pcs with its WO allocation and Priority. | Ganti Supplier page | service test |
| AC5 | BR2 | Given SINAR draft DPO-009 (IDR, `DRAFT`), when Purchase moves Label of DPO-001 to SINAR, then the preview offers "Gabungkan ke DPO-009" and "Buat Draft PO baru"; with "Gabungkan ke DPO-009", DPO-009 gains Label 10,000 pcs and no new draft exists. | Ganti Supplier page | service test |
| AC6 | BR4 | Given AC1 is done, when the item master of Botol 30 ml loads, then HELICONIA is still preferred and the SINAR link price is still Rp1,400. | item master | service test |
| AC7 | BR5 | Given supplier SINAR is deleted (`deleted_at` set), when Purchase changes DPO-A to SINAR, then the change is refused with "Supplier tidak aktif" and DPO-A does not change. | Ganti Supplier page | service test |
| AC8 | BR5 | Given DPO-A in `PENDING_APPROVAL`, when Purchase changes its supplier, then the change is refused with "PO sedang dalam proses Approval" (PU1 BR11) and nothing changes. | `/purchase/po/$slug` (menu item disabled), Ganti Supplier page | service test |
| AC9 | BR6 | Given a buyer with only `purchase:po:local:write` and `purchase:po:local:read`, and supplier OCEAN (IMPORT, linked to Botol 30 ml), when the buyer changes DPO-A to OCEAN with a note, then 403 and nothing changes; given the buyer also holds `purchase:po:import:write`, then the change works and DPO-A shows under the IMPORT category. | Ganti Supplier page | route test |
| AC10 | BR7, BR8, BR13 | Given three drafts of supplier A in IDR: DPO-001 (Botol 1,000 pcs, WO 501, PRIORITY), DPO-002 (Tutup Botol 2,000 pcs, WO 502, NON_PRIORITY), DPO-003 (Label 3,000 pcs, WO 503, NON_PRIORITY), when Purchase merges them with DPO-001 as the main draft, then DPO-001 holds 3 lines with 6,000 pcs in total, its badge is "Mixed Priority", each line keeps its own Priority and WO, and "Draft Logs" lists DPO-002 and DPO-003 with the note "Digabung ke DPO-001". | `/purchase/po` (selection "Gabungkan (3)"), Gabung Draft page, `/purchase/po/deleted-drafts` | service test |
| AC11 | BR7, BR20 | Given DPO-001 in IDR and DPO-005 of the same supplier in USD, when Purchase merges them, then the merge is refused with "Draft PO tidak dapat digabung", the lines "DPO-001 menggunakan currency IDR" and "DPO-005 menggunakan currency USD", and nothing changes. | Gabung Draft page | service test + UI test |
| AC12 | BR7 | Given DPO-001 of supplier A and DPO-006 of supplier B, when Purchase merges them, then the merge is refused with "Incompatible Supplier" and nothing changes. | Gabung Draft page | service test |
| AC13 | BR7, BR12 | Given DPO-007 with a legacy WO allocation and DPO-001 with a Recommendation allocation, same supplier and currency, when Purchase merges them, then 409 `RECOMMENDATION_ALLOCATION_LOCKED` and nothing changes. | Gabung Draft page | service test |
| AC14 | BR7 | Given two drafts of one supplier with 60 and 45 lines of different items, when Purchase merges them, then the merge is refused with "Hasil lebih dari 100 baris (105)" and nothing changes. | Gabung Draft page | service test |
| AC15 | BR9 | Given the drafts of AC10 at Rp1,500, Rp500, and Rp200 per pcs and no charges, when Purchase opens the merge preview, then it shows 3 drafts, supplier A, 3 RM, 1,000 / 2,000 / 3,000 pcs, a total of Rp3,100,000, "Mixed Priority", WO 501, 502, 503, and no PO row changes. | Gabung Draft page | UI test |
| AC16 | BR10, BR11 | Given manual draft DPO-010 with Botol, Tutup Botol, and Label at 10,000 pcs each, when Purchase splits each line into 6,000 (stays) and 4,000 (new draft), then DPO-010 holds 6,000 pcs of each RM, the new draft holds 4,000 pcs of each RM, and each RM still totals 10,000 pcs. | Pisah Draft page | service test |
| AC17 | BR11 | Given Botol 10,000 pcs split into 6,000 and 3,000, when a request sends these parts, then it answers 422 and nothing changes. Given the same line on the page, when Purchase types 3,000 in "Bagian 1", then "Draft asal" shows 7,000; when Purchase types 30,000, then "Bagian 1" shows 10,000 and "Draft asal" shows 0. | Pisah Draft page | UI test + service test |
| AC18 | BR11 | Given Botol 10,000 pcs, when a request sends the parts 10,500 and −500, then 400 and nothing changes. | - | route test |
| AC19 | BR12 | Given DPO-020 with a Recommendation line Botol allocated to WO 412 (10,000, PRIORITY) of unit FP_LOCAL December 2026, when Purchase splits it into 6,000 and 4,000, then two lines exist, each with one allocation of WO 412 (6,000 and 4,000), both PRIORITY with the same sign-off id, and the unit tab "Total Pembelian" still shows WO 412 allocated 10,000. | Pisah Draft page, unit panel | service test |
| AC20 | BR12 | Given DPO-020 of AC19, when a request sends the parts 6,000 and 5,000, then 422 and nothing changes (11,000 is not 10,000). | - | service test |
| AC21 | BR13 | Given DPO-030 "Mixed Priority" with Botol PRIORITY and Label NON_PRIORITY, when Purchase runs "Pisah Priority", then DPO-030 keeps Botol with badge "Priority" and a new draft holds Label with badge "Non-Priority". | `/purchase/po/$slug` (menu "Pisah Priority"), Pisah Draft page `?kind=priority` | service test |
| AC23 | BR14 | Given a Recommendation line with allocation 10,000 pcs, manual quantity 2,000 pcs (12,000 pcs), and the note "MOQ", when Purchase splits it into 7,000 and 5,000, then part 1 holds 7,000 allocated, and part 2 holds 3,000 allocated plus 2,000 manual with the note "MOQ". | Pisah Draft page | service test |
| AC24 | BR15 | Given AC16 is done, when Purchase opens View History of DPO-010, then one row shows the split with before 10,000 and after 6,000 per RM and the new draft slug; the first row of the new draft shows "Dipisah dari DPO-010". | `/purchase/po/$slug` | service test |
| AC25 | BR16 | Given AC19 is done, when PPIC opens the history of unit FP_LOCAL December 2026, then one row shows the split of DPO-020 with both draft slugs, and the earlier `DRAFT_PO_CREATED` row is unchanged. | Recommendation unit panel | service test |
| AC26 | BR17 | Given users A and B both opened a merge of DPO-001 (version 3) and DPO-002 (version 5), when both confirm in parallel, then one merge succeeds and the other answers 409 `STALE_PURCHASE_ORDER_VERSION`; no line exists twice and each WO total is unchanged. | Gabung Draft page | race test |
| AC27 | BR17 | Given user B opened the split of DPO-010 and user A then submits DPO-010 (`PENDING_APPROVAL`), when B confirms the split, then it is refused and DPO-010 does not change. | Pisah Draft page | service test |
| AC28 | BR18 | Given one merge request sent twice with one `idempotency_key`, when the second arrives, then no second merge runs and the answer is the first result; the same key with other drafts answers 409 `IDEMPOTENCY_CONFLICT`. | Gabung Draft page | service test |
| AC29 | BR19 | Given DPO-040 (Work Order source, PO date December 2026) with a manual line Label 10,000 pcs and the Recommendation lines Botol (WO 601) and Tutup Botol (WO 602), when Purchase splits Label into 6,000 (stays) and 4,000 and moves Tutup Botol with the 4,000 to a new draft, then the preview and the split refuse with "Label tidak bisa dibagi ke beberapa draft: satu item hanya boleh ada di satu PO aktif per bulan. Pindahkan seluruh jumlahnya ke satu draft." and nothing changes; when Purchase moves the whole Label line to a new draft, then it works (the new draft is `MANUAL`). | Pisah Draft page | service test |
| AC30 | BR21 | Given DPO-A of AC1, when Purchase changes the supplier to SINAR with an empty note, then 400 on the note field and DPO-A does not change. | Ganti Supplier page | route test |
| AC31 | BR21 | Given AC1 is done and DPO-A is submitted (`PENDING_APPROVAL`), when the approver opens DPO-A, then the flag "Supplier diubah" shows HELICONIA → SINAR, Botol 30 ml Rp1,500 → Rp1,400, the note "Harga lebih murah", the actor, and the time, and the approve needs no other step. | Approval PO `/purchase/po/approvals`, `/purchase/po/$slug` | UI test + service test |
| AC32 | BR8 | Given DPO-001 (main: Botol 1,000 pcs at Rp1,500, ETA 10 Jan 2027, terms 30% and 70%, supplier freight Rp100,000, no VAT choice) and DPO-002 (Tutup Botol 2,000 pcs at Rp500, ETA 20 Jan 2027, discount Rp50,000), same supplier and IDR, when Purchase merges them, then DPO-001 holds both lines, the ETA is 10 Jan 2027, the charges are only the freight Rp100,000, the supplier payable is Rp2,600,000, and the terms are Rp780,000 and Rp1,820,000; the preview showed the ETA and discount differences before the confirmation. | Gabung Draft page | service test |
| AC33 | BR8, BR15 | Given AC10 is done, when Purchase opens View History of DPO-001, then the merge row lists Tutup Botol from DPO-002 and Label from DPO-003. | `/purchase/po/$slug` | service test |
| AC34 | BR23 | Given DPO-060 (Botol 30 ml, WO 701, FP_LOCAL December 2026) and DPO-061 (Label, WO 802, FP_LOCAL January 2027), same supplier and IDR, when Purchase merges them with DPO-060 as the main draft, then the merge works, the header shows "Desember 2026, Januari 2027", and View Source shows each line with its own period. | Gabung Draft page, `/purchase/po/$slug` | service test |
| AC35 | BR22 | Given DPO-050 (Botol 30 ml, WO 701, FP_LOCAL December 2026) and DPO-051 (Botol 30 ml, WO 801, FP_LOCAL January 2027), same supplier and IDR, when Purchase merges them, then the merge is refused with "RM sama dari WO bulan berbeda: Botol 30 ml (Desember 2026, Januari 2027)", the text that PPIC decides a move to the next month, the owners "Staff Purchase" and "PPIC", and nothing changes. | Gabung Draft page | service test + UI test |
| AC36 | BR22 | Given DPO-052 (Botol 30 ml, General WO 702, December 2026) and DPO-053 (Botol 30 ml, Prodev WO 905, December 2026), same supplier and IDR, when Purchase merges them, then the merge is refused with "RM sama dari WO berbeda: Botol 30 ml" and nothing changes. | Gabung Draft page | service test |
| AC37 | BR24 | Given DPO-054 (manual line Botol 30 ml 500 pcs at Rp1,500, manual Priority PRIORITY) and DPO-055 (main: Botol 30 ml 10,000 pcs at Rp1,450, WO 703, NON_PRIORITY), same supplier and IDR, when Purchase merges them, then DPO-055 holds one Botol line of 10,500 pcs (allocation 10,000, manual 500) at Rp1,450, line total Rp15,225,000, Priority NON_PRIORITY; the preview showed the price and Priority differences; a submit without a note lists `items[<slug>].manual_reason` (PU1 BR6). | Gabung Draft page | service test |
| AC38 | BR2, BR22 | Given SINAR draft DPO-009 holds Botol 30 ml of WO 801 (January 2027), when Purchase moves Botol 30 ml of WO 701 (December 2026) from DPO-001 to SINAR, then the preview marks DPO-009 with "RM sama dari WO bulan berbeda" and offers only "Buat Draft PO baru". | Ganti Supplier page | service test + UI test |
| AC39 | BR25, BR26 | Given the current business month is January 2027 and WO 701 (General, `APPROVED`, Botol 30 ml, December 2026, 10,000 pcs) holds only 6,000 on `DRAFT` DPO-001, when PPIC opens the RM Recommendation of FP_LOCAL, then the Botol 30 ml row shows "WO belum dibelikan" and the tooltip "Desember 2026 · WO 10.000 · PO 0 · Selisih 10.000". | `/forecast/rm?group=FP_LOCAL` | service test + UI test |
| AC40 | BR25 | Given the month of AC39 and WO 701 holds 6,000 on an `ORDERED` PO and 4,000 on a `PARTIALLY_RECEIVED` PO, when PPIC opens the screen, then the row shows no "WO belum dibelikan" mark. | `/forecast/rm?group=FP_LOCAL` | service test |
| AC41 | BR25 | Given the month of AC39 and WO 801 (General, `APPROVED`, Botol 30 ml, January 2027, 5,000 pcs) with no allocation, when PPIC opens the screen, then WO 801 gives no mark, because January 2027 is the current month. | `/forecast/rm?group=FP_LOCAL` | service test |
| AC42 | BR25 | Given the month of AC39 and WO 702 (General, `APPROVED`, Label, December 2026, 3,000 pcs) holds 1,000 on a `CANCELLED` PO, 1,500 on a `PENDING_APPROVAL` PO, and 500 on an `ORDERED` PO, when PPIC opens the screen, then the tooltip shows "Desember 2026 · WO 3.000 · PO 500 · Selisih 2.500". | `/forecast/rm?group=FP_LOCAL` | service test |
| AC43 | BR25 | Given the month of AC39 and WO 703 (General, `APPROVED`, Tutup Botol, December 2026, 10,000 pcs) holds 12,000 on an `ORDERED` PO (PO date December 2026, nothing received), when PPIC opens the screen, then the row shows no "WO belum dibelikan" mark and the existing "≠ WO" mark shows "selisih 2.000" in the December 2026 Open PO cell. | `/forecast/rm?group=FP_LOCAL` | service test + UI test |
| AC44 | BR25 | Given the month of AC39 and Prodev WO 905 (Botol 30 ml, December 2026, 500 pcs) with no allocation, when PPIC opens the screen, then WO 905 gives no mark. | `/forecast/rm?group=FP_LOCAL` | service test |
| AC46 | BR27 | Given AC39 and no change to WO 701 or DPO-001, when the business month becomes February 2027, then WO 701 keeps 10,000 pcs, `APPROVED`, and the 6,000 allocation, and the row still shows the mark. | `/forecast/rm?group=FP_LOCAL` | service test |

AC22 (split by delivery schedule) was removed by the user correction of 2026-12-29. AC45 (the "Total Pembelian" split) was
removed by the user correction after Q8 (2026-12-29). The other ids keep their numbers.

QA scope: report needed — black box AC1–AC46 except AC22 and AC45, white box BR1–BR27 (money, WO quantity, permissions, and concurrency change; `docs/qa/README.md`).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Raise a WO total | A split or merge request sends parts whose WO allocations sum above the WO quantity | 422; nothing changes; the WO cap stays (`po.service.ts:1727`) | BR11, BR12, S10 | service test | implemented |
| AB2 | Forged allocation columns | The client sends `recommendation_sign_off_id`, `work_order_priority`, or a line Priority | strict schema refuses unknown keys (400); the server copies the stored values | BR12, S10 | route test | implemented |
| AB3 | Cross-category supplier change | A buyer with LOCAL keys moves a draft to an IMPORT supplier | 403; nothing changes | BR6, S05 | route test | implemented |
| AB4 | Cross-scope merge | A buyer with only LOCAL keys names an IMPORT draft slug in a merge | 404 for that draft; nothing changes | S05, S09 | route test | implemented |
| AB5 | Double merge | The same merge twice or in parallel | one effect; the replay returns the first result | BR18, S11 | race test | implemented |
| AB6 | Merge during submit | A merge and a submit of the same draft at the same time | one wins; the other is refused; no draft is both submitted and merged | BR17, D12, D14 | race test | implemented |
| AB7 | Related-party supplier swap | A buyer moves a draft to a supplier with a higher price just before submit | the change needs a note and the approver sees the flag "Supplier diubah" with the supplier and prices before and after (AC30, AC31) | BR21 | service test + UI test | implemented |
| AB8 | Legacy WO into a Recommendation draft | A move or merge puts a legacy WO allocation into a draft with a Recommendation allocation | 409 `RECOMMENDATION_ALLOCATION_LOCKED`; nothing changes | BR12, recommendation BR28 | service test | implemented |
| AB9 | Oversized request | A merge with 101 drafts or a result above 100 lines | 400 or 422; nothing changes | BR7, S22 | route test | implemented |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | request §1, §5.1, §7–§10; user 2026-12-27 |
| C2 | Actors, permissions, scope | Clear | `:write` per category (request §23, S05); category change BR6; approver sees the flag, no extra approval (user 2026-12-28 Q1, BR21); the BR26 mark uses the existing read key of the row (`forecast:rm:read`), no new key; it shows only WO and ordered PO quantities, which the Open PO column already shows |
| C3 | Scope and non-goals | Clear | SCOPES (user 2026-12-27); split after Ordered in PU3 (user 2026-12-28 Q7); split by delivery schedule out (user 2026-12-29 correction) |
| C4 | Rules and examples | Clear | BR1–BR24 with AC1–AC38 (AC22 removed), negative cases included (AC2, AC7, AC8, AC9, AC11–AC14, AC17, AC18, AC20, AC26, AC27, AC29, AC30, AC35, AC36); Q2, Q4, Q5, Q6 answered (user 2026-12-28). BR25–BR27 with AC39–AC46 (AC45 removed; negative: AC40, AC41, AC43, AC44); Q8–Q11 answered and Q8 narrowed (user 2026-12-29) |
| C5 | Data, lifecycle, delete strategy | Clear | merged drafts: hard delete with audit and note (user 2026-12-28 Q3, BR8; D11 unchanged); history and unit events append-only (BR15, BR16) |
| C6 | States and transitions | Clear | only `DRAFT` (`po.service.ts:2600`); a `PENDING_APPROVAL` draft is refused (PU1 BR11) |
| C7 | UX flow and list mode | Clear | preview and live quantity (request §9.3, §10.3; BR9, BR11); merge, split, and supplier change open from the PO list and detail; the screens come in `ui.md` at design; the PO list keeps its infinite mode (PU1 C7); no new list screen |
| C8 | Edge, failure, abuse | Clear | BR17, BR18, BR19; AB1–AB9 |
| C9 | Integrations and background work | N/A | no queue, sheet, or storage change; each action is one synchronous transaction (bounded by 100 lines and BR7); the BR26 mark is a read, no job (round 2 Q8 option A) |
| C10 | Non-functional, privacy, compliance | Clear | audit before and after (S02) BR15, BR16; bounds 100 lines (`po-draft.schema.ts:50`) |
| C11 | Impact on modules and contract | Clear | recommendation BR11, BR22, BR28, data.md:188; PU1 BR5; forecast "Work Order PO gap"; see Rule changes. BR26 touches the forecast RM read (`rm-open-po.shared.ts`) and the RM row contract (`rm-forecast.schema.ts:168`) only |
| C12 | Terminology | Clear | "Gabung Priority", "Pisah Priority", "Draft gabungan" are request terms (§5.1, §9.2); `docs/product-context.md` gets them in a plan task (L366) |
| C13 | Completion signal | Clear | AC1–AC46 (AC22 and AC45 removed), each a service, route, race, or UI test, or QA black box |

## Design choices

Each choice picks the default that the code or `docs/DESIGN.md` supports. None changes a business rule. Screen choices U1–U15 are
in [ui.md](ui.md#screen-design-decisions).

| ID | Choice | Alternatives | Reason |
|---|---|---|---|
| D1 | One object page per action (Ganti Supplier, Gabung Draft, Pisah Draft); only the merge has a confirm dialog | a dialog per action; a side panel | DS-F04 (line items → object page); DS-M03 (confirm only the removal of saved drafts). ui.md U2, U8 |
| D2 | Drop the partial unique (`work_order_id`, `recommendation_sign_off_id`); add the partial unique (`po_item_id`) where `recommendation_sign_off_id IS NOT NULL`; keep the WO total equal by a service check under the WO row locks | keep the old key (split and line move become impossible); a deferred trigger on the WO sum | BR12 lets one WO hold lines in several drafts; the new key states recommendation BR28 sentence 2 in the DB (D13); a trigger would also fire on the legal cancel and approve paths. data.md → Allocation invariants |
| D3 | New key table `purchase_order_action_requests`, row inserted first in the action transaction, response set before the commit | reuse `purchase_order_bulk_requests` (claim in its own transaction); reuse `recommendation_action_requests` | each PU2 action is one transaction, so no claim state is needed; a Purchase table keeps the module boundary (A02); L239 (one record per action) |
| D4 | The approver flag is a read of the `SUPPLIER_CHANGED` history rows; the note is the history `reason` with a CHECK | a flag column on `purchase_orders`; a new change-note table | one fact in one place: the history row already holds the actor, time, before, after, and note (BR15, BR21) |
| D5 | A merge joins two parts of the same WO on one line when the sign-off and the Priority are equal; otherwise it refuses with `SAME_ITEM_OTHER_WO` | always refuse | `schema.prisma:2344` (one line per item and unit) and `@@unique([work_order_id, po_item_id])`; BR12 keeps the WO total; it lets a buyer undo a split by a merge |
| D6 | Bounds: 2–10 drafts per merge, 1–10 parts per split, 100 lines per draft (ASSUMPTION-3) | 20 or 100 drafts | S22; a readable preview, few row locks, and a request far below the 60 s timeout (L380). data.md → Bounds |
| D7 | The other drafts of a merge use the draft delete helper with a merge option: deletion audit with "Digabung ke <main>", no `DRAFT_PO_DELETED` event, no Recommendation delete reason | a new status `MERGED`; a `CANCELLED` draft | user 2026-12-28 Q3 (hard delete with audit); no WO is released, so recommendation BR17 does not apply |
| D8 | Each action has a `POST …/preview` that runs the checks without locks and writes nothing; the write repeats every check under the locks | a `GET` with array query keys; a dry-run flag on the write | the request bodies are nested (parts, drafts); a separate path keeps the write contract clean and lets `requirePerm` stay the same |
| D9 | The split request names `keep` (the origin quantity) and `parts` per line, so the server checks `keep + Σ parts = ordered_qty` (BR11) | parts only, origin = rest | BR11 says the server refuses parts that do not add up; with an implicit rest the server could never see "Unallocated Quantity" |
| D10 | Three new unit event types (`DRAFT_PO_SUPPLIER_CHANGED`, `DRAFT_PO_MERGED`, `DRAFT_PO_SPLIT`) and `DRAFT_PO_CREATED` for new drafts | reuse `DRAFT_PO_DELETED` and `DRAFT_PO_CREATED` only | recommendation BR22 history must say what happened; a delete event would read as a released WO |
| D11 | A new draft of a line move or a split copies the origin header; a line move to another supplier drops the charges and sets the currency and rate of the new supplier. A split copies every charge row, FIXED amounts included, into each new draft (`split.service.ts`); Purchase checks them before submit ([Release note](#release-note) item 3) | an empty header | BR10 (split copies the header); charges belong to a supplier (PU1 BR8 merge rule); the terms are percents, so they fit the new total |
| D12 | The WO mark is a new sparse array `work_order_unbought` (max 24) from one statement beside `fetchItemWorkOrderPoGapMap` | extend `work_order_po_gaps` with a flag | the gap rows mean "PO above 0 and different"; a second meaning on the same array would break the "≠ WO" chip (H06) |
| D13 | Extra refusal causes for rules that BR7, BR13, and BR19 already state: `PAID_TERM`, `LEGACY_LINE`, `NOT_MIXED_PRIORITY`, `ONE_ACTIVE_PO_PER_MONTH`; new owner `PPIC` | one generic cause | BR19 "a refusal names the rule and the draft"; BR20 (all causes at once) |
| D14 | A WO set that changed between the first read and the locks answers 409 `STALE_RM_WORK_ORDER` | `RECOMMENDATION_LOCK_SET_CHANGED` | the draft delete already uses it for the same race (`deleted-draft.service.ts:223`) |
| D15 | The "≠ WO" chip and the new chip are independent; an over-ordered WO shows only "≠ WO" | one combined chip | AC43; forecast README "Work Order PO gap" stays unchanged |
| D16 | The three preview POSTs write no activity log. Each action is one feature folder under `purchase/po/` (supplier change, merge, split), and its controller exports `previewHandler`, the name that the R002 checker exempts (`r002-log-activity.ts:23-25`). The three write POSTs log once each (api.md → Activity log) | log every preview | the rule catalog S02 states no read-only POST exception; the R002 checker exempts `previewHandler` for a dry run that writes no entity, and the Recommendation approve preview uses it (`recommendation-approval.route.ts:14-22`). A preview writes nothing, no `LogActivities` value fits a dry run, and a log row per preview would hide the real writes |

## SOP decisions

| Rule | Decision |
|---|---|
| D11 (delete strategy) | Merged drafts: hard delete with the existing audit row; history rows, unit events, and key rows are never deleted |
| S05 (scope) | `:write` of the PO category for every action; `:write` of the old and the new category for a supplier change; 404 for a draft outside the read categories |
| S11 (idempotency) | `purchase_order_action_requests` per action and actor; replay before every state check |
| D12, D14 (concurrency) | `expected_version` per touched draft; global lock order of recommendation-approval flow.md |
| D13 (DB invariants) | new partial unique per line; WO total by a service check under the WO locks (documented exception) |
| J02 (job or direct call) | direct synchronous calls; no queue (bounded by D6) |
| D10, FD04 (list mode) | no new list screen; the PO list keeps infinite mode |
| H06 (contract) | additive fields; the new unit event enum values need the API and the web deployed together |

## Clarifications

### Session 2026-12-28 (round 1, answered)

Pending items of request §26 that touch PU2: P03 → Q1, P04 → Q2, P05 → Q7. P01 (approval levels, PU3) limits Q1 option 3.
P06 (cancel of a draft with several WOs, PU3) gets more cases from a merge (dependency, no question). P02, P07–P12 do not
touch PU2. Q3–Q6 are new gaps from the code.

**Q1 — C2 Actors: Apakah perubahan supplier pada Draft PO memerlukan Approval tambahan (P03)?**
Kenapa penting: perubahan supplier mengubah harga dan bisa mengubah kategori PO; hari ini Approval PO hanya satu level (`approval.service.ts:82`) dan level approval adalah PU3 (P01).
1. Tanpa Approval tambahan. Catatan perubahan wajib saat ganti supplier, dan approver PO melihat penanda "Supplier diubah" dengan supplier dan harga sebelum dan sesudah (rekomendasi) — perubahan terjadi sebelum Submit, jadi Approval PO yang ada sudah memeriksa supplier baru; praktik re-approval hanya untuk perubahan setelah approval (PeopleSoft change options, Dynamics reapproval rule).
2. Tanpa Approval tambahan dan tanpa catatan wajib; riwayat tetap mencatat sebelum dan sesudah — paling cepat, tetapi approver tidak tahu supplier pernah diganti.
3. Approval Manager SC sebelum Submit untuk setiap perubahan supplier pada draft Rekomendasi — kontrol paling ketat, tetapi menambah status dan bergantung pada level approval PU3 (P01).

**Q2 — C4 Rules: Bolehkah Merge Draft PO dari periode Recommendation yang berbeda (P04)?**
Kenapa penting: menentukan blocker merge dan isi "Periode Recommendation" di header (request §5.2).
1. Boleh. Setiap baris tetap membawa WO, unit, periode, dan Priority-nya; View Source menampilkan periode per baris; header menampilkan semua periode (rekomendasi) — Approve Rekomendasi sudah membuat draft lintas unit dan bulan dalam satu aksi (recommendation BR9), dan aturan tanggal PO sudah menangani WO beberapa bulan (`po-date-rule.ts:25-37`).
2. Hanya periode yang sama; beda periode menjadi blocker "Periode Recommendation berbeda".
3. Boleh, tetapi hanya periode yang berurutan (misalnya Desember dan Januari) — [Guessing], tanpa sumber.

**Q3 — C5 Data: Apa yang terjadi pada Draft PO lain setelah Merge?**
Kenapa penting: draft tidak punya nomor PO (`approval.service.ts:82`); hari ini hapus draft = hapus permanen + audit (PU1 BR21), dan pembatalan draft adalah PU3.
1. Draft utama yang dipilih user tetap (slug dan riwayatnya). Draft lain dihapus seperti hapus draft: snapshot masuk "Draft Logs" dengan catatan "Digabung ke <draft utama>", dan riwayat draft utama mencatat asal setiap baris (rekomendasi) — memakai audit hapus yang ada; praktik Odoo "merge on an existing order and delete the others".
2. Draft lain menjadi status CANCELLED dan tampil di tab Cancelled dengan link ke draft gabungan — jejak terlihat di daftar, tetapi tab Cancelled hari ini hanya untuk PO yang dibatalkan (PU1 BR21) dan pembatalan draft milik PU3.
3. Semua draft terpilih dihapus dan sistem membuat satu draft baru — tidak ada "draft utama", tetapi semua riwayat lama pindah ke audit.

**Q4 — C4 Rules: Jika header berbeda (Payment Terms, ETA, biaya tambahan, diskon, PPN, kurs, catatan), nilai mana yang dipakai Draft gabungan?**
Kenapa penting: request §9.1 meminta "Payment Terms kompatibel" dan "Ketentuan transaksi kompatibel" tanpa definisi; semua field ini per PO (`schema.prisma:2130-2170`, `:2376-2420`).
1. Currency wajib sama (blocker). Field lain mengikuti draft utama; preview menampilkan setiap perbedaan; biaya dan diskon draft lain tidak dibawa; termin dihitung ulang dari total baru karena disimpan dalam persen (rekomendasi) — request §9.3 meminta "Perbedaan ketentuan transaksi" ditampilkan; termin persen (`purchase-order.shared.ts:815`); gate Submit tetap mengecek total termin (PU1 BR9).
2. Semua field harus sama; perbedaan apa pun menjadi blocker — paling aman, tetapi merge sering tertolak setelah Purchase mengisi termin atau ETA.
3. Draft utama, tetapi biaya dan diskon nominal tetap dari semua draft dijumlahkan dan catatan digabung — tidak ada biaya yang hilang, tetapi biaya persen dan batas diskon (po-discount BR3) bisa berubah.

**Q5 — C4 Rules: Bolehkah Merge jika dua draft berisi RM dan satuan yang sama (misalnya Botol 30 ml dari WO Desember dan WO Januari)?**
Kenapa penting: satu PO hanya boleh satu baris per item dan satuan (`schema.prisma:2344`), dan satu baris Rekomendasi hanya satu alokasi dengan satu Priority (recommendation BR11, BR28).
1. Tidak boleh untuk dua baris yang memegang alokasi WO berbeda: blocker "RM sama dari WO berbeda" dengan daftar RM; Purchase memindahkan RM itu dulu atau memilih draft lain. Baris manual digabung ke baris WO sebagai qty manual (rekomendasi) — Approve Rekomendasi juga memisahkan item yang sama dari dua WO ke draft berbeda (recommendation BR9, BR11); tanpa perubahan schema.
2. Boleh: satu baris dengan dua alokasi WO; Priority baris = PRIORITY jika salah satunya PRIORITY (`purchase-order-priority.shared.ts:18-23`) — Priority per WO hilang di baris, dan aturan "satu alokasi per baris" berubah.
3. Boleh: dua baris dengan item dan satuan yang sama dalam satu PO — kunci unik dihapus; menyentuh penerimaan, QC, dan tracking yang memakai baris PO.

**Q6 — C4 Rules: Supplier mana yang boleh dipilih saat Change Supplier?**
Kenapa penting: request §8.4 memblokir "Supplier tidak mendukung RM", tetapi hari ini baris PO tidak wajib punya link supplier–item (`po.service.ts:1427-1440`); satu item punya maksimal 5 supplier (`item-supplier.schema.ts:8`).
1. Hanya supplier aktif yang terhubung ke RM (preferred lalu kandidat). Supplier lain ditolak dengan "Supplier tidak mendukung RM"; tambah link dulu di master item (rekomendasi) — sesuai request §8.1 dan §8.4; Rekomendasi juga bergantung pada link (recommendation BR5).
2. Semua supplier aktif. Supplier tanpa link boleh dipilih dengan peringatan, dan harga kosong — fleksibel seperti PO manual hari ini, tetapi blocker §8.4 menjadi peringatan.
3. Semua supplier aktif; sistem otomatis membuat link baru di master item — bertentangan dengan request §8.3 (master tidak berubah otomatis).

**Q7 — C3 Scope: Slice mana yang memiliki Split PO setelah Ordered (P05)?**
Kenapa penting: request §10.4 berkata split setelah Ordered memerlukan mekanisme PO Revision tersendiri; hari ini amend setelah Ordered tidak punya approval dan tidak bisa ganti supplier (`amend.service.ts:123-149`).
1. PU3, bersama PO Revision setelah Ordered dengan approval dan versi (rekomendasi) — request §10.4 dan §11.3 mengarah ke PO Revision; SCOPES menaruh PO Revision di PU3; PU2 hanya menyentuh draft.
2. PU2 menambah split setelah Ordered sekarang, memakai amend yang ada (versi + 1, tanpa approval) — lebih cepat, tetapi sebelum aturan approval PU3 (P01, P07) dikunci.
3. Tidak didukung: Purchase membatalkan sisa PO (remainder cancel) lalu membuat PO baru — tanpa fitur baru, tetapi tautan dokumen sebelum dan sesudah tidak tercatat.

Answers (user 2026-12-28, via the orchestrator; Q5 is free text):

- Q1 (P03): extra approval for a supplier change → A: option 1 — no extra approval. A change note is required on a supplier
  change. The PO approver sees the flag "Supplier diubah" with the supplier and price before and after. The existing PO approval
  checks the new supplier (user 2026-12-28). Applied: BR5, BR15, BR21; AC1, AC30, AC31; AB7.
- Q2 (P04): merge across Recommendation periods → A: option 1 — allowed. Each line keeps its WO, unit, period, and Priority.
  View Source shows the period per line; the header shows every period (user 2026-12-28). Applied: BR7, BR23; AC34.
- Q3: the other drafts after a merge → A: option 1 — the user picks the main draft; it keeps its slug and history. The other
  drafts are deleted like a draft delete: snapshot in "Draft Logs" with the note "Digabung ke <draft utama>". The main draft
  history records the origin of each line (user 2026-12-28). Applied: BR8, BR15; AC10, AC33.
- Q4: header values of the merged draft → A: option 1 — currency must match (blocker). Other header fields follow the main
  draft. The preview shows every difference. Charges and discount of the other drafts are not carried. Terms (percent) are
  recomputed from the new total (user 2026-12-28). Applied: BR7, BR8, BR9, BR24; AC11, AC32, AC37.
- Q5: same RM and unit in two drafts → A (free text, verbatim): "harusnya WO desember diproses ya desember kalau januari ya
  dijanuari, semisal ada case keterlambatan dari purchase buying harusnya tetap satu persatu atau konfirmasi dulu ke ppic apakah
  dijadikan 1 di bulan depannya sehingga PO desember jadi kosong/tidak jadi" (user 2026-12-28). Reading (ASSUMPTION-Q5): the
  same RM and unit from WOs of different months never join in one PO line, and a merge never combines them; the December need
  stays on its own line, the January need on its own. Combining the December need into the next month is a PPIC decision (a WO
  revision through Recommendation, PU3), not a Purchase action; PU2 only shows the blocker text that points to PPIC. Applied:
  BR20, BR22; AC35, AC38; Scope (out).
- Q6: suppliers for a change → A: option 1 — only active suppliers linked to the RM (preferred first, then candidates). Other
  suppliers are refused with "Supplier tidak mendukung RM"; the user adds the link in the item master first (user 2026-12-28).
  Applied: BR3, BR5; AC2.
- Q7 (P05): owner of split after Ordered → A: option 1 — PU3, with PO Revision after Ordered (approval and versions). PU2
  touches drafts only (user 2026-12-28). Applied: Problem and impact (non-goals), Scope (out), Dependencies.

### Session 2026-12-29 (user correction after round 1)

- Correction: drop "split by delivery schedule" from PU2. Verbatim: "untuk per jadwal kirim bukanya sudah ada fitur split ya
  disaat mau kirim karena bisa partial? Oiya dan pastinya di production suppliers pun bisa split atau partial juga dan nanti
  dibedakan batch produksinya" (user 2026-12-29). Facts: one PO holds several shipments with their own ETA and quantity per line
  (`schema.prisma:2686-2740`) and supplier production batches per line (`schema.prisma:2653-2680`). Applied: BR10 keeps split by
  Priority, RM, quantity, and supplier; AC22 removed; Scope (out); Dependencies (PU4).

### Session 2026-12-29 (Ready stop answers)

- Ready stop → approved: "Setuju, lanjut design" (user 2026-12-29).
- ASSUMPTION-1, ASSUMPTION-2, ASSUMPTION-3 → accepted (user 2026-12-29).
- ASSUMPTION-Q5 → confirmed: "oke sudah bener kok" (user 2026-12-29).
- New requirement with the Q5 answer, verbatim: "tapi nanti misal bulan lalu tidak ada po Open bisa otomatis jadi 0 karena tidak
  jadi dibelikan atau misal masih draft intinya saya ingin ada tanda bahwa wo bulan lalu belum dibelikan dan tanda tersebut terkirim
  ke ppic rekomendasi, cari solusi yang mudah untuk fitur ini, karena di rekomendasi sekrng hanya ada tanda ketika selisih saja".
  Reading: the core need is a mark on the Recommendation screen when a WO of an earlier month is not bought yet. "Otomatis jadi 0"
  is a side idea; the user rejected it in round 2 Q10 (BR27). Applied: BR25, BR26, BR27; AC39–AC46; round 2 below.

### Session 2026-12-29 (round 2, answered: mark "WO belum dibelikan")

Answers (user 2026-12-29):
- Q8 → A: option A — the mark "WO belum dibelikan" on the RM Recommendation row with a tooltip per month (WO quantity, ordered,
  draft, unallocated); the tab "Total Pembelian" splits "Sudah PO" and "Draft". Derived read only: no table, job, or migration.
  Applied: BR26, AC39, AC45; C9.
- Q9 → A: free text "ya sama saja kan intinya belum jadi open atau ordered berarti belum jadi toh" = option 1. A PO in
  `PENDING_APPROVAL` counts as draft quantity (not bought). Applied: BR25, AC42.
- Q10 → A: free text "gak usah deh, kan sudah ada tanda tadi tinggal main status saja toh dan jika jadi 0 historynya akan hilang".
  No automatic zero at all: not in PU2 and not later. The mark and the PO status are enough; a zero would lose the history.
  Applied: BR27 (a decision, not a PU3 dependency), AC46.
- Q11 → A: option 1 — General WO only, as the "≠ WO" rule; a Prodev WO gets no mark. Applied: BR25, AC44.
- Correction after Q8 (user 2026-12-29), verbatim: "ya ngapain ada tanda sudah po toh udah ada datanya juga di xolumn
  rekomendasi PO Open kan yang kurang tanda bahwa ada selisih wo dan po lalu belum di belikan". The Open PO column already
  shows the PO data. Applied: the "Total Pembelian" split and its count are dropped (BR26, AC45 removed); the tooltip shows
  per WO month only the WO quantity, the ordered PO quantity, and "Selisih" (BR25, BR26, AC39, AC42). The Q8 and Q9 answers
  above that name the split or a draft quantity are replaced by this correction.

The record below is the round as it was asked.

Codebase findings:
- Exists: the "≠ WO" mark. `fetchItemWorkOrderPoGapMap` (`rm-open-po.shared.ts:264-300`) reads approved General WOs of the Open
  PO window (24 months back, 12 ahead) whose ordered quantity is above 0 and differs from the WO quantity. "Ordered" counts
  `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`. The mapper sends `work_order_po_gaps` (`rm-forecast.schema.ts:120`, `:168`). The
  Open PO cell shows "≠ WO" and the tooltip "PO · WO · selisih" (`work-order-po-gap.ts`, `recommendation-columns.tsx:197-207`).
- Gap: a WO with ordered quantity 0 has no mark by design (forecast README:60, user 2026-11-06: "Perlu beli" shows it). A past
  month with no Open PO has no Open PO cell (`open-po-periods.ts`: past months come only from rows with open quantity). So a
  December WO with no PO, or with drafts only, is invisible in January. This is the user's complaint.
- Exists: the unit panel tab "Total Pembelian" (`recommendation.purchase-totals.shared.ts`). `allocated_qty` sums allocations of
  every PO status, so a `DRAFT` allocation looks bought. Its summary has `wo_count`, `fully_allocated_count`, `open_count`.
- Exists: the units list (`ResponseRecommendationUnitsSchema`) with tabs `all`, `ready`, `empty`, `not_ready`, `done` and
  `draft_po_count` per unit. A `Notification` table exists (`schema.prisma:5852`) with a self-service read
  (`me/notification/notification.service.ts`); no writer exists in the forecast or purchase modules.
- Not found: a stored "not bought" flag, or a job that checks WOs at month start.

Options for the mark (write cost per option):

| Option | What PPIC sees | Write cost |
|---|---|---|
| A (recommended) | The mark "WO belum dibelikan" on the RM Recommendation row with a tooltip per month; the tab "Total Pembelian" splits "Sudah PO" and "Draft" and counts the BR25 WOs | Derived read only: one more statement per page beside `fetchItemWorkOrderPoGapMap` (D09); one optional sparse array on the RM row (max 24); two fields and one count on purchase-totals. No migration, no table, no job, no new permission |
| B | A, plus a units-list filter "WO belum dibelikan" and a count per past-month unit | A, plus a new filter value in `RecommendationUnitsFilterSchema` and a count inside the keyset units query (heavier query on every units read). No table, no job |
| C | A bell notification to PPIC at month start for each unbought WO | A new BullMQ repeatable job with a Redis lock, writes to `Notification`, a dedupe key per WO and month, and a recipient rule for PPIC. The notice is stale when Purchase orders later; it does not go away by itself |

Questions:
- Q8: Where does PPIC see the mark? Options: A (recommended), B, C of the table above.
- Q9: Does a PO in `PENDING_APPROVAL` count as "belum dibelikan"? Options: 1 (recommended) yes, it counts as draft quantity,
  because the supplier gets no PO before the approval; 2 no, it counts as bought.
- Q10: Does "otomatis jadi 0" stay out of PU2? Options: 1 (recommended) yes, PU2 shows the mark only; PPIC lowers or closes the WO
  through the revision of PU3, because PPIC owns the WO (recommendation BR15, BR16) and an automatic change hides the decision;
  2 no, PU2 sets the remaining quantity of an unbought WO to 0 at month start (a job and a WO write).

- Q11 (asked by the orchestrator from the default below): Do only General WOs get the mark? Options: 1 (recommended) yes, as
  the "≠ WO" rule; 2 Prodev WOs too.

Defaults (each follows an existing rule; no question):
- Only General WOs get the mark; Prodev WOs do not (confirmed as Q11). Rule: the "≠ WO" mark reads General WOs only (forecast
  README:57), and Prodev supply has its own read (`fetchProdevSupplyMap`). AC44.
- "Bulan lalu" means every earlier month inside the 24-month Open PO history window, not only the month just before. Rule: the
  window of `fetchItemWorkOrderPoGapMap`. BR25.
- The current month uses the business time zone Asia/Jakarta (`period-month.ts:11`, `:34`), not the start month of the screen.
  BR25, AC41.
- An over-ordered WO keeps only the "≠ WO" mark (AC43). Rule: the existing gap mark covers a difference above the WO quantity.

### Session 2026-12-28 (coverage check after round 1, defaults)

Each default below follows an answer or an existing rule; no round 2 question was needed:
- Same RM and unit from two WOs of the same month (for example a General WO and a Prodev WO) → refused like Q5, cause "RM sama
  dari WO berbeda". Rule: the Recommendation approve already puts the same item from two WOs into different drafts
  (recommendation BR9, BR11), and one PO holds one line per item and unit (`schema.prisma:2344`). BR22, AC36.
- A manual line of the same RM and unit → joins the WO line as manual quantity, or adds to another manual line. Rule: PU1 BR6
  already lets a WO line carry manual quantity (note required at submit), PU1 BR19 keeps the WO snapshot Priority on such a line,
  and Q4 makes the main draft win with every difference in the preview. No conflict with Q5: a manual line holds no WO month.
  BR24, AC37.
- Regroup into a compatible draft that holds the same RM of another WO → that draft is marked with the BR22 cause and only "Buat
  Draft PO baru" stays (Q5 and request §8.2). BR2, BR22, AC38.
- The change note of Q1 applies to a whole-draft change and to a per-line move (both are a supplier change, request §8.1). BR21.

Defaults of round 1. Each one follows an existing rule; no question was needed:
- Regroup target → the preview offers a compatible draft or a new draft; the user picks (request §8.2 "menawarkan"; recommendation BR10 never appends silently). BR2, AC5.
- A manual draft merged with a Recommendation draft → allowed; the badge becomes "Work Order" (recommendation BR28 already allows a manual line in a Recommendation draft; PU1 BR3). BR7, BR8.
- Category change → `:write` of both categories (S05). BR6, AC9.
- Reason on a merge or a split → optional (S13: a draft is not a posted record; no WO is released, unlike recommendation BR17). BR15.
- Merge or split under act-as → allowed, as the draft replace (`po.route.ts:95`). Actors.
- S4-1 BR11 on split parts → kept; the conflict exists only when both parts land in drafts that are not `MANUAL` (`po.service.ts:1788-1820`). BR19, AC29.
- Split header → the new drafts copy the origin header; terms are percent, so they fit the new totals (`purchase-order.shared.ts:815`). BR10.
- Separate Priority → the origin keeps the PRIORITY lines (ASSUMPTION-2). BR13, AC21.

### Assumptions

| ID | Assumption | Where | Reason |
|---|---|---|---|
| ASSUMPTION-1 | A divided WO line gives its allocated quantity to the parts first and its manual quantity to the last parts; the note copies to each part with manual quantity | BR14, AC23 | the request does not divide allocation and manual quantity; this keeps each part's allocation at or below the WO need; accepted by the user 2026-12-29 |
| ASSUMPTION-2 | "Pisah Priority" keeps the PRIORITY lines in the origin draft | BR13, AC21 | the request does not say which side keeps the origin; the Priority goods usually go out first; accepted by the user 2026-12-29 |
| ASSUMPTION-3 | The design sets the bound of drafts per merge and of new drafts per split (S22) | BR7, BR10 | no source gives a number; 100 lines per draft bounds the work; accepted by the user 2026-12-29; the numbers are design D-rows |
| ASSUMPTION-Q5 | The Q5 free text means: the same RM and unit from WOs of different months never join in one line or one merge (blocker "RM sama dari WO bulan berbeda" that points to PPIC); a move of the December need into January is a PPIC revision (PU3), not a PU2 action | BR22, AC35, AC38 | confirmed by the user at the Ready stop, 2026-12-29 ("oke sudah bener kok"); the new mark requirement of that answer is BR25–BR27 |

ASSUMPTION-1, ASSUMPTION-2, and ASSUMPTION-3 were accepted by the user at the Ready stop (2026-12-29).

## Dependencies on other slices

- PU1 (implemented): reuses BR3, BR4, BR19 (badges), BR9 (submit gate), BR10 (blocker shape), BR11 (`PENDING_APPROVAL` blocker), BR12
  (result shape), BR13 (history rows). PU2 changes PU1 BR5 (allocation lock). PU1 BR6 (manual quantity above the WO need) shapes BR14.
- PU3: owns split and revision after Ordered (Q7); owns the PPIC revision that moves a WO need to the next month and the draft
  cancellation after it (Q5, request items 13, 14); draft cancellation (P06) must handle drafts with several WOs that a merge
  creates; approval levels (P01) may later show the BR21 flag per level.
- PU4: delivery schedules after Ordered are shipments (partial delivery) and supplier production batches on one PO; PU2 adds no
  split by delivery schedule (user 2026-12-29).
- PU5: terms are recomputed from the new supplier payable after a merge, split, or supplier change; PU5 reads the terms after submit.
- PU6: a Purchase Request source joins these actions later ("Sesuai Approval PR", request §7.1); no rule now.
- Recommendation module (not a slice): BR11, BR22, BR28, and data.md:188 change as listed in Rule changes; the design writes the deltas.
- Forecast RM module (not a slice): the BR26 mark changes the RM row read and contract and the forecast README "Work Order PO gap"
  rule. The unit panel tab "Total Pembelian" (PU1 BR18) does not change. The design writes these deltas.
- PU3: no dependency for the mark. The user rejected an automatic zero (BR27); a later WO revision only changes the data that
  the mark reads.

## Ready

Ready (2026-12-29). The user approved the Ready stop (BR1–BR24) and answered round 2 (Q8–Q11) for BR25–BR27. Every category is
Clear or N/A, every BR has an AC, each default names its rule, ASSUMPTION-1, -2, -3 are accepted, ASSUMPTION-Q5 is confirmed, and
the abuse cases exist. The design is written (2026-12-29); next: the DESIGN review, then `feature-plan`.

Self-review (SA and ARC, solo holder for this docs task): every user answer appears in the docs; no new business rule (the D-rows
and U-rows are design choices with a source); every AC names its screen; every screen has an `Elements` table; the permission
matrix has no empty cell; every endpoint has a consumer; each new invariant names its constraint or its documented exception.

## Release note

Read this before the release of PU2. The T69 rehearsal ran on clones of fresh production dumps (2026-12-29 05:49 WIB) of the
three organization databases. The plan ledger holds the full rows (rows "rehearsal T69 …" and "decision T69 R1").

1. **Deploy the API and the web together (H06).** The new unit event types and the new blocker causes need the new web build
   ([api.md → Contract compatibility](api.md#contract-compatibility)). A web build without them fails to parse the unit history.
2. **Reconcile the 17 QC migration names first (L657).** Production holds 17 QC migrations under their old names. The release
   owner reconciles them before `prisma migrate deploy`, else the deploy stops with P3018
   ([recommendation-approval data.md → Release prerequisites](../../forecast/recommendation-approval/data.md#release-prerequisites), item 2).
   T69 compared the 17 names and checksums to that map on each clone (17/17 equal), then marked them `--applied` on the clone only.
3. **Tell Purchase to check the charges of each new draft (money risk, D11).** A split copies the origin header into each new
   draft, the charges included. A FIXED charge then shows its full amount in the origin and in every new draft. Purchase checks
   and corrects the charges of each draft before submit. A line move to another supplier starts its new draft without charges.
4. **The two migrations** (`20261231060000_po_flexibility_enum_values`, `20261231060100_po_flexibility_core`) are
   data-preserving and run with `prisma migrate deploy` only ([data.md → Migrations](data.md#migrations)).

T69 results per organization (R1–R7 of the plan; every check passed):

| Check | mandalika | flamboyan | performance |
|---|---|---|---|
| R1 migration names | 197 production names; only the 17 L657 names are not in the folder (map and checksums 17/17 equal) | as mandalika | as mandalika |
| R2 restore as the Prisma user | exit 0 | exit 0 | exit 0 |
| R3 lines with two or more Recommendation allocations | 0 | 0 | 0 |
| R4 drafts; suppliers with 2+ drafts (max); items in several drafts; drafts with a `PAID` term | 9; 1 (2); 0; 0 | 0; –; 0; 0 | 3; 1 (2); 1; 0 |
| R5 `migrate deploy` of both migrations | exit 0, up to date | exit 0, up to date | exit 0, up to date |
| R6 rows of `po_work_order_allocations`, `purchase_order_changes`, `recommendation_unit_events` before = after | 46, 420, 0 | 0, 0, 0 | 1, 34, 0 |
| R7 time: merge of 10 drafts into 1 with 100 lines; split of 100 lines into 10 parts | 163 ms; 81 ms (limit 60 s) | measured on mandalika (largest data) | measured on mandalika |

## Open questions

None. The production data counts of the design (drafts per supplier, the same item in several drafts, `PAID` terms) are in the
[Release note](#release-note) (T69, R4).

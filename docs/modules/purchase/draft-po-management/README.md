# Purchase — Draft PO management (slice PU1)

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this file about them is history.

Status: Implemented on the branch `feature/purchase-draft-po-core` (records T63, 2026-12-28; tracks and integration merged at `1d55e143d5`). Release note: [Release note](#release-note). Ready 2026-12-27 (user). Design 2026-12-27: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md); design choices D1–D5 answered option 1 and Reopen R1 accepted (BR7 changed), user 2026-12-27. DESIGN review APPROVED r2, PLAN review APPROVED r3; design, plan, and ASSUMPTION-1..5 approved in the start bundle 2026-12-28 (user, mode 1). Plan: [2026-12-28-purchase-draft-po-core](../../../plans/2026-12-28-purchase-draft-po-core.md).
Owner modules: backend `apps/api/src/modules/application/purchase/po/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase/po`
Source: user request 2026-12-27 "Purchase — Scope Revisi dan Pengembangan" (cited as request §n). Slice split approved by the user on 2026-12-27.
Request items of this slice: 01, 02, 03 (read side), 04 (edit, preview, view source, view history, bulk action frame), 05, 06, 29 (PO blockers frame), 30 (only the actions of this slice).
Depends on: [Recommendation approval](../../forecast/recommendation-approval/README.md) (implemented). Keeps its BR11, BR21, BR22, BR27, BR28.

## Purpose

Purchase works on Draft POs that the Recommendation approve creates (recommendation BR10). Purchase also creates manual POs.
This slice makes the Draft PO the main Purchase screen: tabs per stage, a source and Priority badge, a single-page manual form,
one list of blockers per PO, a bulk action frame, and a history of draft edits. Terms follow `docs/product-context.md`.

## Problem and impact

- Problem: the PO page still opens on the tab "Kebutuhan WO" and offers "Buat PO dari WO" (request §4.1). The manual PO is a
  3-step wizard plus a separate financials sheet (request §6.3). The list shows no source and no Priority (request §5.3, §5.4).
  A blocked action shows a missing-field list only at submit, without an owner (request §21). A draft edit leaves no before and
  after values (request §22).
- Who: Purchase staff (daily work), the PO approver (reads the stage), PPIC and Manager SC (read the purchase totals today on
  the same tab, recommendation BR21).
- Outcome: Purchase sees only Draft PO work, by stage. Each PO shows its source, its Priority, and every blocker with its owner
  and action. A manual PO is one page that saves before it is complete.
- Success signal: a buyer goes from the Recommendation approve to a submitted PO with no WO pick and no "Tambah ke PO". A
  manual PO is saved with gaps, then submitted from the same page. Every disabled action shows its reason.
- Non-goals: change supplier, regroup, merge, split, allocation move (PU2). Draft cancel with WO return to PPIC, approval levels,
  CSCO document, PO revision after Ordered (PU3). PO tracking (PU4). Payment (PU5). Purchase Request source (PU6).
- Affected modules: `purchase/po` (list, detail, create, replace, submit, candidates), `forecast/rm` and `forecast/recommendation`
  (Kandidat WO totals read moves to the unit panel, Q2; the approve writes the PO creation history row, BR20), `rbac` (six legacy
  candidate keys, Q38 chore), `activity-log`.
- Affected data: `purchase_orders`, `purchase_order_items`, `po_work_order_allocations`, `purchase_order_changes`,
  `recommendation_legacy_units`.

## Codebase findings

Development data: not read (worker session, `docs/conventions/discovery.md` §1.6). The count of unfinished legacy units and of
accounts with the six candidate keys (L552) is still unknown.

Exists:
- Exists: the automatic Draft PO of the Recommendation approve, with one allocation per line, the sign-off id, and the WO Priority
  snapshot (`apps/api/prisma/schema.prisma:2481-2507`, `:2493-2495`; recommendation BR10, BR11).
- Exists: PO statuses `DRAFT`, `PENDING_APPROVAL`, `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED` (`schema.prisma:58-65`).
- Exists: list tabs "Kebutuhan WO", "Draf", "Menunggu Persetujuan", "Terbuka", "Selesai", "Dibatalkan", "Semua". The default tab is
  "Kebutuhan WO" (`apps/web/src/features/purchase/po/po-list-tabs.ts:9-17`, `:33`). "Terbuka" is `ORDERED` + `PARTIALLY_RECEIVED` (`:42`).
- Exists: "Revision" today is a flag, not a status: `correction_requested` = `DRAFT` and the latest approval decision is
  `CORRECTION_REQUESTED` (`apps/api/src/modules/application/purchase/po/po.service.ts:716`).
- Exists: the tab "Kebutuhan WO" opens for a Forecast key (`forecast:rm:submit`, `forecast:rm:approve`) in every category, or for a
  category with a candidate key and its read key (`apps/web/src/features/purchase/po/candidates/candidates.access.ts:24-27`). The
  menu "Buat PO dari WO" switches to it (`apps/web/src/features/purchase/po/components/index.tsx:178`). The old URLs
  `/purchase/candidates/*` redirect to it (`apps/web/src/app/(application)/purchase/candidates/fragrance/index.tsx:4-10`).
- Exists: the legacy endpoints approve, correction, and "Tambah ke PO" (`apps/api/src/modules/application/purchase/po/candidates/candidates.route.ts:46-79`).
- Exists: the legacy state. The legacy set is the rows of `recommendation_legacy_units` (`schema.prisma:1216-1231`). A legacy unit is
  finished when every WO has Σ(allocated − cancelled) ≥ quantity, computed on each request
  (`apps/api/src/modules/application/forecast/internal/sign-off/recommendation-legacy-guard.shared.ts:25-42`). A token with only candidate
  keys gets 403 on a category and month with no unfinished legacy unit (`candidates.service.ts:412-414`). Not found: a read that counts
  unfinished legacy units over all months, and a manual close of a legacy unit.
- Exists: the PO source is derived from quantities: `MANUAL` (no allocation), `FORECAST_WORK_ORDER` (allocated = ordered), `MIXED`
  (other) (`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:188-206`). The badge shows on the detail only:
  "Manual", "Forecast Work Order", "Campuran" (`apps/web/src/features/purchase/po/components/po-detail-summary.tsx:4-20`). The list
  shows no source and no Priority (search of `po-list-table.tsx`, `po-list-card.tsx`: no hit).
- Exists: the Priority per line comes only from a Recommendation allocation; a line with both values reads as `PRIORITY`
  (`po.service.ts:163-175`). A legacy allocation and a manual line have no Priority (`schema.prisma:2493-2495`).
- Exists: the manual PO is a wizard of 3 steps "Supplier dan Tujuan", "Item", "Ringkasan" (`apps/web/src/features/purchase/po/components/form/po-wizard-steps.ts:7-11`).
  Charges and terms live in a separate financials sheet (same file, `:4-5`). The wizard was a user decision (flow-simplify Q15).
- Exists: the create needs `supplier_slug`, `po_date`, `items`, and `idempotency_key` (`apps/api/src/modules/application/purchase/po/po.route.ts:48-63`).
  `items` has 1–100 lines (`packages/shared/src/purchase/po/po.schema.ts:195-198`). A line needs an item, a unit, and a quantity of at least
  0.01 (`po.schema.ts:29`, `:112-121`). A price of 0 is valid at save (`packages/shared/src/lib/unit-price.ts:8`).
- Exists: `purchase_orders.supplier_id` is NOT NULL (`schema.prisma:2133`). The PO category and every permission key come from the
  supplier (`is_fragrance`, `source`) (`purchase-order.shared.ts:135-147`). The PO lock reads the supplier columns (`:913-921`). The
  currency falls back to the supplier currency (`po.service.ts:1819`).
- Exists: the PO number is allocated at approve, not at save (`apps/api/src/modules/application/purchase/po/approval/approval.service.ts:79`).
  A draft without a number is normal today.
- Exists: the submit gate returns every missing key at once in 422 `PO_INCOMPLETE` (`approval.service.ts:30-41`). The detail returns
  the same list as `completeness_missing` for `DRAFT` and `PENDING_APPROVAL` (`po.service.ts:406-411`). Six keys are optional since the
  hotfix of 2026-11-04: `expected_delivery_date`, `payment_terms`, `charges`, `vat`, `manual_reason`, `override_reason`
  (`apps/api/src/modules/application/purchase/po/approval/completeness.utils.ts:34-40`).
- Exists: a line quantity is `manual_qty` + allocated (`po.service.ts:1118`). A Recommendation allocation cannot drop or grow on a
  replace (409 `RECOMMENDATION_ALLOCATION_LOCKED`, `po.service.ts:1585-1600`). So a WO line can carry extra manual quantity, and the
  PO then reads `MIXED`.
- Exists: the supplier of a draft cannot change on a replace (`po.service.ts:2306-2310`). Edit is allowed only in `DRAFT` (`po.service.ts:76`).
- Exists: the create and the replace sync master prices (`po.service.ts:1968`, `:2404`).
- Exists: submit, approve, and request correction are single-PO actions (`approval/approval.route.ts:19-22`). Submit needs
  `purchase:po:<category>:order`. Draft delete is single and hard, with an audit row (`deleted-draft/deleted-draft.route.ts:17`).
- Exists: the print "Cetak PDF" opens for every status and prints the status label (`components/po-detail-actions.tsx:80-90`, `components/po-print.ts:189`).
- Exists: the activity log of create, replace, and financials is one text line without before and after values (`po.controller.ts:43`, `:52`, `:61`).
  `purchase_order_changes` stores before, after, and reason (`schema.prisma:2534-2549`), but no change type exists for a draft create or a
  draft edit (`schema.prisma:97-111`).
- Exists: the blocker pattern of the Recommendation: `blockersOf` turns facts into `{ cause, owners[], action }` rows
  (`apps/api/src/modules/application/forecast/recommendation/recommendation.blockers.shared.ts:54-95`). `RecommendationBlockerStrip`
  renders them in one Alert (`apps/web/src/features/forecast/recommendation/components/recommendation-blocker-strip.tsx:16-43`). The
  cause, owner, and action enums and their texts are Recommendation values.

Reuse:
- Reuse: `findMissingFields` as the source of the PO submit blockers (`completeness.utils.ts:43`).
- Reuse: the `{ cause, owners[], action }` shape and the Alert strip. The strip is a second use, so its presentational part moves to
  `apps/web/src/components/ui/` with text props; the cause texts stay per feature (Coding guideline 3, `docs/conventions/discovery.md` §4).
- Reuse: `recommendation_lines` of the PO detail for "View Source" (`po.service.ts:441`), and the deletion audit list "Draft Logs" for deleted drafts.
- Reuse: the decision idempotency table for a bulk submit (`schema.prisma:2228-2241`).

Affected:
- Affected: recommendation BR21 (PPIC and Manager SC read the purchase totals on the tab "Kebutuhan WO"), BR27 and the Q38 chore.
- Affected: every caller of `derivePurchaseOrderSource` and `lockPurchaseOrder` if the supplier becomes optional (25 callers of
  `lockPurchaseOrder`, CodeGraph blast radius).

Practice:
- Practice: a draft stores incomplete data; the full validation runs when the user activates (saves) it, and errors block the activation.
  (SAP Fiori Design, Draft Handling, <https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/object-handling/draft-handling>;
  SAP Learning, Draft-enabled business objects, <https://learning.sap.com/courses/building-transactional-apps-with-the-abap-restful-application-programming-model/implementing-the-behavior-of-draft-enabled-business-objects>)
- Practice: a PO stays editable in Draft until it is submitted; a correction sets it back to Draft; statuses are Draft, In review, Approved,
  Confirmed. (Microsoft Learn, Approve and confirm purchase orders, <https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/purchase-order-approval-confirmation>;
  Odoo 18, Requests for quotation, <https://odoo.com/documentation/18.0/applications/inventory_and_mrp/purchase/manage_deals/rfq.html>)
- Practice: a PO keeps a reference to the document that created it ("Source Document"). (Odoo 18 source `purchase_order.py`, field
  `origin`, <https://sources.debian.org/src/odoo/18.0.0%2Bdfsg-2/addons/purchase/models/purchase_order.py>; Microsoft Learn, Purchase
  requisitions overview, <https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/purchase-requisitions-overview>)
- Practice: a disabled control must explain why it is disabled and what unlocks it. (NN/g, Why Disabled Buttons Hurt UX,
  <https://www.nngroup.com/videos/why-disabled-buttons-hurt-ux-and-how-to-fix-them/>; Basis Design System, Disabled buttons,
  <https://design.basis.com/patterns/disabled-buttons>)
- Practice: a mass action shows a summary first, then one message per item that failed; a full success shows a toast. (SAP Fiori Design,
  Processing Multiple Items, <https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/messaging/processing-multiple-items>;
  SAP Help, multi-select actions keep the user on the page with messages, <https://help.sap.com/saphelp_uiaddon20/helpdata/en/11/6b5d82e8c545e2a56e1b51b8b0a9bd/content.htm>)
- Practice: a PO change document stores the field, the old value, the new value, the user, and the time. (SAP Community, change documents
  CDHDR and CDPOS, <https://community.sap.com/t5/enterprise-resource-planning-blog-posts-by-members/utilizing-standard-cds-views-for-change-document-tables-cdhdr-cdpos/ba-p/13573692>;
  OWASP Logging Cheat Sheet, <https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html>)
- Practice: a PO quantity below the supplier minimum order quantity gets a warning that can be set to an error; the buyer may order above
  the requirement to reach it. (SAP Community, Minimum order qty in PO, <https://answers.sap.com/questions/4258669/minimum-order-qty-in-po.html>;
  SAP KBA 3673134, <https://userapps.support.sap.com/sap/support/knowledge/en/3673134>) Practitioner sources: a hint only.
- Practice: an old path runs beside the new one until no user needs it, then it is removed. (Martin Fowler, Strangler Fig Application,
  <https://martinfowler.com/bliki/StranglerFigApplication.html>; Microsoft Learn, Strangler Fig pattern,
  <https://learn.microsoft.com/en-us/azure/architecture/patterns/strangler-fig>)
- Practice: a create form with line items is an object page, not a side panel or a dialog (`docs/DESIGN.md` DS-F03, DS-F04). A wizard
  is optional (DS-F05).

Recommendation:
- Recommendation: keep the supplier required at save, and let lines and line values be empty until submit (Q3). This keeps the category
  scope (S05) and the schema.
- Recommendation: derive the PO blockers on the server from `findMissingFields`, the status, and the actor keys, in the Recommendation shape.
- Recommendation: write a `purchase_order_changes` row with before and after for each draft create and edit (S02, request §22).

## Challenge (weak points of the request)

1. Removing "Kebutuhan WO" also removes the purchase totals view of PPIC and Manager SC (recommendation BR21). The request lists only
   Purchase actors (§4.2). Evidence: `candidates.access.ts:24-27`. → Q2.
2. BR27 closes a legacy unit only when every WO is fully allocated. A WO that Purchase never buys in full keeps its unit open forever, so
   the Q38 removal may never start. Evidence: `recommendation-legacy-guard.shared.ts:36-41`; no manual close found. → Q2.
3. "Save before complete" (§6.2) conflicts with `supplier_id` NOT NULL and with the supplier-derived category key. Evidence: `schema.prisma:2133`,
   `purchase-order.shared.ts:135-147`. → Q3.
4. The blocking matrix (§21.1) blocks on missing Payment Terms, but the hotfix of 2026-11-04 made terms and ETA optional. Evidence:
   `completeness.utils.ts:34-40`. → Q4.
5. The request has 3 sources (§5.3); the code derives a fourth, `MIXED`. → Q5.
6. §7.1 lets Purchase change the Priority of a manual line, but a manual line has no Priority today. → Q6.
7. §7.1 forbids a change of the WO need, but today a WO line may carry extra manual quantity. → Q7.
8. The request asks a single-page form; this replaces the wizard decision flow-simplify Q15. The request is newer, so it applies.
   No question.

Round 1 closed points 1–7 (user 2026-12-27). Q4 keeps the WO qty difference note optional, and Q7 makes a note required above the
WO need. Both touch `manual_reason` (`completeness.utils.ts:49-51`), one key for a quantity above or below the open WO quantity. The
answers fit together: Q7 is the specific case (above the allocation), Q4 the general one (every other difference). The case below
the open WO quantity happens only on a legacy WO line, because a Recommendation line has quantity = manual + allocated
(`po.service.ts:1118`). No question; BR6 and BR9 record it.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchase staff | Read the PO list, detail, history, source | `purchase:po:<fragrance\|import\|local>:read` | PO category (from the supplier) | implemented |
| Purchase staff | Create and edit a Draft PO, save an incomplete manual draft, set the Priority of a manual line | `purchase:po:<category>:write` | PO category | implemented (incomplete save and manual line Priority: Q3, Q6) |
| Purchase staff | Submit one or many drafts for approval, not under act-as | `purchase:po:<category>:order` | PO category, per draft | implemented (single and bulk, Q8: `approval.route.ts:20`) |
| Purchase staff | Delete a draft (reason for a Recommendation draft, recommendation BR17) | `purchase:po:<category>:delete` | PO category | implemented |
| PO approver | Approve or request correction | `purchase:po:<category>:approve`, not the creator or submitter (receipt-flow BR11) | PO category | implemented; levels are PU3 |
| PPIC, Manager SC | Read the purchase totals of WOs on the Recommendation unit panel | `forecast:rm:submit` or `forecast:rm:approve` (with `forecast:rm:read` for the screen) | every unit | implemented on the unit panel tab "Total Pembelian" (Q2, BR18); the tab "Kandidat WO" / "Kebutuhan WO" is removed (`recommendation.route.ts:47`) |
| Purchase (legacy) | Approve, correct, "Tambah ke PO" for an unfinished legacy unit, on a separate legacy page | `purchase:po:<category>:candidate-approve` or `:candidate-correction`, plus `purchase:po:<category>:read` (`candidates.access.ts:24-27`) | unfinished legacy units only | implemented on the separate page `/purchase/candidates`; removed by the Q38 chore at 0 units (Q2, BR17) |

No new permission key is proposed. A system position passes every permission check.

## Scope

In scope:
- Purchase workspace without WO pick and without "Tambah ke PO" (request §4).
- PO list tabs of request §20.2 (Q1).
- Source and Priority badge on the list and the detail header (request §5.3, §5.4).
- Draft edit rules per source that hold without PU2 (request §7.1: price, currency, tax and charges, terms, ETA, notes).
- Single-page manual PO with "Buat Draf" / "Simpan Draf", "Pratinjau PO", "Ajukan Persetujuan" (request §6.3 Save Draft, Preview PO, Submit Approval; label split by DS-W01, user 2026-12-27 R1); incomplete save; validation at submit (request §6).
- PO blockers on the list, detail, and form (request §21.1 rows of this slice, §21.2, §21.3, §21.5).
- Bulk action frame with one result per draft (request §5.1, §21.5) (Q8).
- View Source, View History, Preview PO on the detail (request §5.1, §20.3 parts Overview, Raw Material Items, Pricing & Tax, Activity History).
- History rows for create and edit of a draft and for submit (request §22, this slice only).
- The legacy Kandidat WO path on a separate page while an unfinished legacy unit exists; the purchase totals for PPIC and Manager SC on
  the Recommendation unit panel (Q2).
- A Priority per manual line (Q6).

Out of scope:
- The Q38 chore that removes the legacy page, the six candidate keys, and their role grants at 0 unfinished legacy units (a later chore, Q2).
- Deleted drafts in the tab Cancelled, and draft cancellation (PU3, BR22).
- Change supplier, regroup, merge, split, quantity distribution, merge or separate Priority (PU2: request §7.1 rows, §8–§10). BR28 stays until PU2.
- Draft cancel with WO return to PPIC, cancel impact, approval levels, CSCO document, approval progress, PO revision after Ordered (PU3: §11, §12).
- Detail parts Approval & Signature, Related Documents, Delivery & Receiving, Payment (PU3, PU4, PU5).
- The value `PURCHASE_REQUEST` of the source (PU6). The badge set leaves room for it; no enum value is added now (no writer exists).

## Business rules

Rules after round 1 (user 2026-12-27). Every row is `implemented` after T63, except BR16 (the later Q38 chore).

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The Purchase PO page has no tab "Kebutuhan WO" and no menu "Buat PO dari WO", for every actor. "Buat PO" opens the manual PO only. The WO reference of a line opens from the Draft PO detail. | request §4.1, §4.2; user 2026-12-27 (Q2) | UI (`po-list-tabs.ts:8-14`) | implemented |
| BR2 | The PO list has five tabs: "Draft" = `DRAFT` without a correction request; "Waiting Approval" = `PENDING_APPROVAL`; "Revision" = `DRAFT` whose latest approval decision is `CORRECTION_REQUESTED`; "Ordered" = `ORDERED`, `PARTIALLY_RECEIVED`, and `RECEIVED`, with a status filter; it lists PO items of one status (default `ORDERED`) and has no "Per PO" view (user decision 2026-12-31, [plan](../../../plans/2026-12-31-po-ordered-tab-item-only.md)); "Cancelled" = `CANCELLED`. The tabs "Terbuka", "Selesai", and "Semua" are removed. "Draft" is the default tab. A tab is derived from the URL, never stored. An old link lands on its matching tab: `scope=open`, `scope=all`, and a status after order land on "Ordered" (existing rule `po-list-tabs.ts:23-34`). A draft stays in "Revision" until it is resubmitted or deleted. | request §20.2; user 2026-12-27 (Q1); `po.service.ts:716` | UI + list query (`po-list-tabs.ts:8-14`) | implemented |
| BR3 | Every PO shows one source badge on the list and the header: "Work Order" when any line holds a WO allocation (`FORECAST_WORK_ORDER` and `MIXED`), else "Manual". A line marker "Manual" shows the manual quantity of a WO line and every line without allocation. The badge set is open for "Purchase Request" (PU6); no enum value is added now. | request §5.3; user 2026-12-27 (Q5) | API + UI | implemented |
| BR4 | Every PO shows a Priority badge: "Priority" when every line is PRIORITY, "Non-Priority" when every line is NON_PRIORITY, "Mixed Priority" when both exist. A WO line keeps its snapshot Priority (recommendation BR11). A manual line uses its own Priority (BR19). A legacy WO line without a snapshot counts NON_PRIORITY at read; stored rows do not change. A PO with 0 lines shows no Priority badge (no line to count). | request §5.4; user 2026-12-27 (Q6) | API + UI (`po.service.ts:426`, `:848`) | implemented |
| BR5 | On a line with a WO allocation, Purchase changes price, currency, charges and tax, terms, ETA, and notes. The allocation and its Priority do not change (recommendation BR11, BR28). A legacy WO line follows the same Priority rule (request §7.1: WO ❌). **Change by PU2** ([draft-flexibility BR12](../draft-flexibility/README.md)): the allocated quantity of a line changes only by a PU2 supplier change, merge, or split that keeps the WO total; the replace (`PUT /:slug`) keeps this lock. The Priority still never changes. | request §7.1; `po.service.ts:1585-1600`; user 2026-12-28 (PU2) | service (`po.service.ts:1196-1198`) | implemented (allocation lock kept; Priority lock added); PU2 change implemented (`docs/plans/2026-12-29-purchase-draft-flexibility.md`) |
| BR6 | A WO line may carry quantity above its allocated quantity. The allocation stays the same. The line shows the warning "Qty melebihi kebutuhan WO", not a blocker. Submit needs a note (`manual_reason`) on such a line. A line below the open WO quantity (a legacy WO line only) needs no note (Q4). | request §7.1, §21.4, §21.5; user 2026-12-27 (Q4, Q7) | service + UI | implemented |
| BR7 | The manual PO is one page with the sections Supplier Information, Raw Material Items, Pricing & Tax, Payment & Delivery, Summary, and the actions "Buat Draf" (before the first save) or "Simpan Draf" (after it), "Pratinjau PO", "Ajukan Persetujuan". It has no nested dialog for a section. | request §6.3; DS-F03, DS-F04; DS-W01; UI text in Indonesian (`AGENTS.md` → Language); user 2026-12-27 (R1) | UI (`po-editor.tsx`) | implemented |
| BR8 | A draft save ("Buat Draf" or "Simpan Draf") needs a supplier; without one it answers 400 on `supplier_slug`. It accepts 0 lines, and a line without quantity or price. A line needs its item and unit to be stored (`purchase_order_items_owner_check`, `schema.prisma:2263-2267`); a row without an item answers 400 on that row. A refused save keeps every typed value on the page. A save never assigns a PO number (`approval.service.ts:79`). | request §6.2, §21.5; user 2026-12-27 (Q3) | contract + service + UI | implemented |
| BR9 | Submit checks every required key and returns all gaps in one answer. Required: an active supplier, at least one line, each line with quantity above 0 and price above 0, an active item per line, a valid exchange rate, Payment Terms that sum to the supplier payable, and the ETA (`expected_delivery_date`). Optional: additional charges, VAT choice, the price override note, and the WO quantity note below the open WO quantity. Required on a line above its allocation: the WO quantity note (BR6). | request §6.2, §21.1, §21.2, §21.5; user 2026-12-27 (Q4); `completeness.utils.ts:43-65` | service | implemented |
| BR10 | Each PO read returns its blockers. A blocker has a cause, at least one owner, and an action. All causes show at once. A warning is not a blocker. A disabled action always shows its cause. The submit blockers come from the BR9 keys; the BR6 warning is not a blocker. Cause, owner, and action texts are Indonesian. | request §21.5; recommendation BR24 | API + UI (`blockers.utils.ts:43`) | implemented |
| BR11 | A PO in `PENDING_APPROVAL` shows the blocker "PO sedang dalam proses Approval" on edit, with the owner "Approver PO" and the action "Lihat persetujuan". | request §21.3; `po.service.ts:76`; owner = a holder of the approve key of the category (receipt-flow BR11) | API + UI | implemented (PU3 may rename the owner per approval level, P01) |
| BR12 | The only bulk action of PU1 is "Ajukan Persetujuan" for selected drafts. Each draft runs the single submit gate, the category key `:order`, and the global approval setting on its own. A failed draft does not stop the others. The result lists each draft with its outcome and cause. One request holds at most 100 drafts (the list page bound, `take` max 100, `apps/api/docs/CONVENTIONS.md`). Bulk submit is refused under act-as, as the single submit (`approval/approval.route.ts:19`). The result row carries `message` only for `FAILED` with the code `SUBMIT_REJECTED` (a shared `superRefine`, commit `e1855c6546`). The activity log of one bulk submit pairs each slug with its outcome and code (`approval.controller.ts:32-51`, commit `6a694be8a2`). | request §5.1, §21.5; user 2026-12-27 (Q8) | service (`approval.service.ts:323-367`, route `approval.route.ts:20`) + UI | implemented |
| BR13 | Each draft create, draft edit (header, lines, prices, financials, manual line Priority), and submit stores the actor, the time, the type, the values before and after, the reason, and the PO reference. View History lists them. The reason is optional on a draft edit: the replace contract has no reason today (`po.route.ts:64-78`) and a draft is not a posted record (S13). A rule that needs a note keeps it (BR6, recommendation BR17). | request §22; S02, S13 | service (history route `history.route.ts:15`) | implemented |
| BR14 | View Source shows, per line, the source unit, the WO, and the Recommendation period, or "Manual" for a line without allocation. | request §5.1, §5.2; recommendation BR22 | API + UI | implemented (detail and list badge) |
| BR15 | "Pratinjau PO" prints the values on the page, saved or not, with the status "Draf" and no PO number. Unsaved values carry the label "Belum disimpan". The totals come from the existing preview mirror of the server formula (`po-charge-scope.ts:39`). A preview writes nothing; the server totals decide at save and submit. | request §6.3, §21.5 (keep user input); `po-print.ts:189` | UI | implemented |
| BR16 | The Q38 chore removes the legacy page, the six candidate keys, and their role grants (data-preserving migration) when the count of BR17 is 0. PU1 keeps the keys. | recommendation BR27, Q38; user 2026-12-27 (Q2) | later chore | implemented by the Estimasi Pembelian job ([purchase-estimate BR14, BR15](../../forecast/purchase-estimate/README.md)): the page, the endpoints, the six keys, and their role grants are removed; the release moves every unfinished legacy unit, so the count of BR17 is 0 |
| BR17 | The legacy Kandidat WO actions (approve, correction, "Tambah ke PO") live on a separate page outside the PO list while at least one unfinished legacy unit exists. The count reads `recommendation_legacy_units` with the BR27 finished rule (`recommendation-legacy-guard.shared.ts:25-42`). The page opens for a category with a candidate key and its read key (`candidates.access.ts:24-27`). With 0 unfinished legacy units the page shows "Tidak ada unit lama yang belum selesai". | user 2026-12-27 (Q2); recommendation BR27 | route + UI (`apps/web/src/app/(application)/purchase/candidates/index.tsx`) | removed by the Estimasi Pembelian job ([purchase-estimate BR14](../../forecast/purchase-estimate/README.md)): `/purchase/candidates` shows the not-found page; the legacy actions no longer exist |
| BR18 | PPIC and Manager SC read the purchase totals of the WOs of a unit on the Recommendation unit panel (recommendation BR22). The totals have the content of the Kandidat WO read today: every WO that is APPROVED or holds an allocation, also a DRAFT WO of a revision (recommendation BR21). This changes the screen of recommendation BR21. | user 2026-12-27 (Q2); recommendation BR21, BR22 | API (`recommendation.route.ts:47`) + UI | implemented |
| BR19 | A manual line has a Priority, `PRIORITY` or `NON_PRIORITY`, default `NON_PRIORITY`. Purchase sets and changes it while the PO is `DRAFT`. A manual line in a Recommendation draft has one too. A WO line never takes a manual Priority (BR5). | request §7.1, §5.4; user 2026-12-27 (Q6); recommendation BR2 (default) | contract + service + UI | implemented |
| BR20 | The Recommendation approve writes the first history row of each Draft PO it creates: "Dibuat otomatis dari Rekomendasi", the system actor, the Manager SC, and the unit reference. | request §22; recommendation BR10, BR22 | service | implemented |
| BR21 | The tab "Cancelled" lists `CANCELLED` PO only. A deleted draft stays in "Draft Logs" (deletion audit, `deleted-draft/deleted-draft.route.ts:15-16`). Draft cancellation and its place in "Cancelled" belong to PU3. | user 2026-12-27 (Q1); PU3 scope | UI + list query | implemented |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given a buyer with `purchase:po:local:write`, `purchase:po:local:read`, and `purchase:po:local:candidate-approve`, when the buyer opens `/purchase/po` and clicks "Buat PO", then no tab "Kebutuhan WO" exists and "Buat PO" opens `/purchase/po/new`. | `/purchase/po` | QA black box |
| AC2 | BR2 | Given 4 drafts, 1 with a correction request, and 2 PO in `PENDING_APPROVAL`, when the buyer opens Draft, Revision, and Waiting Approval, then they list 3, 1, and 2 PO. | `/purchase/po` | QA black box |
| AC3 | BR3 | Given a Draft PO from the Recommendation approve with 3 lines, all allocated, when the list loads, then its badge is "Work Order". | `/purchase/po` | QA black box |
| AC4 | BR3 | Given a manual draft with 2 lines and no allocation, when the list loads, then its badge is "Manual". | `/purchase/po` | QA black box |
| AC5 | BR4 | Given a draft with 2 PRIORITY lines and 1 NON_PRIORITY line, when the detail loads, then the header badge is "Mixed Priority" and each line keeps its own label. | `/purchase/po/$slug` | QA black box |
| AC6 | BR5 | Given a Recommendation draft line with an allocation of 10,000 pcs at Rp1,500, when the buyer saves the price Rp1,450, then the save succeeds, the allocation stays 10,000, and the line total is Rp14,500,000. | `/purchase/po/$slug/edit` | service test |
| AC7 | BR5 | Given the same line, when a replace sends the allocation 9,000, then 409 `RECOMMENDATION_ALLOCATION_LOCKED` and nothing changes. | - | service test (exists) |
| AC8 | BR7 | Given a buyer on the new manual PO page, when the page loads, then the 5 sections and the 3 actions show on one page with no step control. | `/purchase/po/new` | visual |
| AC9 | BR8 | Given supplier HELICONIA chosen and 0 lines on the new PO page, when the buyer clicks "Buat Draf", then a `DRAFT` without a PO number exists and the page keeps the supplier. | `/purchase/po/new` | service test |
| AC10 | BR8 | Given no supplier chosen and notes "Urgent" on the new PO page, when the buyer clicks "Buat Draf", then 400 on `supplier_slug` and the notes "Urgent" stay on the page. | `/purchase/po/new` | service test + UI test |
| AC11 | BR9 | Given a manual draft with 3 lines at price 0, no terms, and no ETA, when the buyer submits, then 422 `PO_INCOMPLETE` lists `items`, `expected_delivery_date`, and `payment_terms` together, and the status stays `DRAFT`. | `/purchase/po/$slug/edit` | service test |
| AC12 | BR10 | Given the draft of AC11, when the detail loads, then the strip shows 3 blockers, each with an owner "Staff Purchase" and an action, and "Ajukan Persetujuan" shows the reason "3 persyaratan belum terpenuhi". | `/purchase/po/$slug` | UI test |
| AC13 | BR11 | Given a PO in `PENDING_APPROVAL`, when the buyer opens it, then the edit action is disabled with "PO sedang dalam proses Approval" and the action "Lihat persetujuan". | `/purchase/po/$slug` | UI test |
| AC14 | BR12 | Given 5 selected drafts, 2 incomplete, and PO approval on, when the buyer runs bulk "Ajukan Persetujuan", then 3 move to `PENDING_APPROVAL`, 2 stay `DRAFT`, and the result names each of the 2 with its missing keys. | `/purchase/po`, Ajukan dialog, Hasil dialog | service test |
| AC15 | BR12 | Given the same bulk request sent twice with one key, when the second arrives, then no draft is submitted twice and the second answer is the stored result. | Ajukan dialog ("Kirim Ulang") | service test |
| AC16 | BR13 | Given a draft line price Rp1,500, when the buyer saves Rp1,450, then View History shows one row with the actor, the time, before Rp1,500, and after Rp1,450. | `/purchase/po/$slug` | service test |
| AC17 | BR14 | Given a Recommendation draft line of WO 412 of FP_LOCAL December 2026, when the buyer opens View Source, then the line shows "FP_LOCAL · Desember 2026 · WO 412". | `/purchase/po/$slug` | QA black box |
| AC18 | BR15 | Given an unsaved form with supplier HELICONIA (IDR) and 2 lines of 5 pcs at Rp1,000 and no charge, when the buyer clicks "Pratinjau PO", then the print shows "Draf", "Belum disimpan", subtotal Rp10,000, and an empty PO number, and no PO row exists. | Print host (from `/purchase/po/new`) | UI test + visual |
| AC19 | BR16 | Given 0 unfinished legacy units and the Q38 chore merged, when a token with only `purchase:po:local:candidate-approve` calls `GET /purchase/po/candidates/general/local`, then 403. **Changed by the Estimasi Pembelian job:** the key no longer exists (purchase-estimate BR15, AC21) and the route is removed, so the call answers 404 (purchase-estimate AC20); a role save that sends the removed key answers 422. | - | route test (purchase-estimate AC20, AC21) |
| AC20 | BR2 | Given 2 `ORDERED` PO with one item each, 1 `PARTIALLY_RECEIVED` PO, and 1 `RECEIVED` PO with one item, when the buyer opens "Ordered" with the stored view "Per PO", then it lists 2 items and shows no "Per PO" / "Per Item" choice; with the status filter `RECEIVED` it lists 1 item. | `/purchase/po` | QA black box |
| AC21 | BR2 | Given an old link `/purchase/po?scope=all`, when the buyer opens it, then the tab "Ordered" is active. | `/purchase/po` | logic test |
| AC22 | BR3 | Given a Recommendation draft line with allocation 10,000 pcs and quantity 12,000 pcs, when the list loads, then the PO badge is "Work Order" and the line shows the marker "Manual 2.000". | `/purchase/po` (badge), `/purchase/po/$slug` (line marker) | QA black box |
| AC23 | BR4, BR19 | Given a manual draft with 2 lines and no Priority chosen, when the detail loads, then both lines are NON_PRIORITY and the badge is "Non-Priority"; after line 1 is set to PRIORITY, the badge is "Mixed Priority". | `/purchase/po/$slug` | service test |
| AC24 | BR4 | Given a draft with a legacy WO line without a Priority snapshot and a manual line set to PRIORITY, when the detail loads, then the badge is "Mixed Priority" and the stored allocation still has no Priority. | `/purchase/po/$slug` | service test |
| AC25 | BR8 | Given supplier HELICONIA and 1 line of item TS110E-HOL with no quantity and no price on the new PO page, when the buyer clicks "Buat Draf", then the draft saves, the button then reads "Simpan Draf", and `completeness_missing` holds `items`. | `/purchase/po/new` | service test |
| AC26 | BR8 | Given a second row with no item on the new PO page, when the buyer clicks "Buat Draf", then 400 on that row's item and both rows stay on the page. | `/purchase/po/new` | service test + UI test |
| AC27 | BR9 | Given a manual draft with 2 lines at Rp1,000 × 5 pcs, terms 30% and 70% (Rp3,000 and Rp7,000), an ETA, and no charge and no VAT choice, when the buyer submits, then it moves to `PENDING_APPROVAL`. | `/purchase/po/$slug/edit` | service test |
| AC28 | BR6 | Given a Recommendation line with allocation 10,000 pcs, no other PO on the WO, quantity 12,000 pcs, and no note, when the buyer submits, then 422 `PO_INCOMPLETE` lists `items[<slug>].manual_reason`, and the detail shows the warning "Qty melebihi kebutuhan WO", not a blocker. With a note, that key is gone and the allocation stays 10,000. | `/purchase/po/$slug/edit`, `/purchase/po/$slug` (warning) | service test |
| AC29 | BR12 | Given 101 selected drafts, when the bulk submit is sent, then 400 and no draft changes. | Ajukan dialog (action disabled above 100) | route test |
| AC30 | BR12 | Given a session under act-as, when it sends a bulk submit of 2 drafts, then 403 and no draft changes. | `/purchase/po` (action hidden under act-as) | route test |
| AC31 | BR13 | Given a draft, when the buyer changes the ETA from 10 Jan 2027 to 15 Jan 2027 without a reason, then the save succeeds and View History shows one row with before 10 Jan 2027, after 15 Jan 2027, and an empty reason. | `/purchase/po/$slug` | service test |
| AC32 | BR17 | Given 1 unfinished legacy unit (LOCAL, November 2026), when a buyer with `purchase:po:local:candidate-approve` and `purchase:po:local:read` opens the legacy page, then the unit shows with "Tambah ke PO"; given 0 such units, the page shows "Tidak ada unit lama yang belum selesai". | `/purchase/candidates` | QA black box |
| AC33 | BR18 | Given unit FP_LOCAL December 2026 with 3 APPROVED WOs, when a PPIC with `forecast:rm:submit` and `forecast:rm:read` opens its unit panel, then the panel shows the purchase totals of the 3 WOs. | Recommendation unit panel, tab "Total Pembelian" | QA black box |
| AC34 | BR19 | Given a Recommendation draft line with the snapshot PRIORITY, when a replace sends NON_PRIORITY for that line, then the save is refused and the Priority stays PRIORITY. | `/purchase/po/$slug/edit` (Priority cell) | service test |
| AC35 | BR20 | Given a Recommendation approve of unit FP_LOCAL December 2026 that creates 2 Draft PO, when the buyer opens View History of each, then the first row is "Dibuat otomatis dari Rekomendasi" with the Manager SC and the unit FP_LOCAL Desember 2026. | `/purchase/po/$slug` | service test |
| AC36 | BR21 | Given a manual draft deleted with a reason, when the buyer opens "Cancelled", then the draft is not listed, and "Draft Logs" lists it. | `/purchase/po` | QA black box |
| AC37 | BR6, BR9 | Given a legacy WO line with an open WO quantity of 10,000 pcs, quantity 6,000 pcs, no note, and every other key complete, when the buyer submits, then it moves to `PENDING_APPROVAL`. | `/purchase/po/$slug/edit` | service test |

QA scope: report needed — black box AC1–AC37, white box BR1–BR21 (UI and permissions change, `docs/qa/README.md`). AC37 covers the case below the open WO quantity.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Forged source or WO Priority | Client sends `source`, or a Priority on a line with a WO allocation | `source` is ignored or 400 (strict schema) and the server derives it; a WO line Priority change is refused and the snapshot stays (AC34) | BR3, BR5, BR19, S10 | route test + service test | implemented |
| AB2 | Double bulk submit | The same bulk submit twice or in parallel | Each draft is submitted once; the replay returns the stored result | BR12, S11 | race test | implemented |
| AB3 | Bulk across categories | Bulk submit with one draft of a category without `:order` | That draft fails with 403 in its result; the others continue; no draft of the foreign category changes | BR12, S05 | service test | implemented |
| AB4 | Cross-category read | A buyer with only `purchase:po:local:read` asks the detail or history of an IMPORT PO | 403; the PO is not in the list | S05, S09 | route test | implemented |
| AB5 | Incomplete draft as a back door | An incomplete draft is submitted while the global approval setting is off | Submit with the setting off runs the same gate; 422 `PO_INCOMPLETE`; no PO number | BR9 | service test | implemented |
| AB7 | Oversized bulk | A bulk submit with 101 or more drafts | 400; no draft changes | BR12 | route test | implemented |
| AB8 | Legacy page on a new-flow WO | "Tambah ke PO" on the legacy page for a WO of a new-flow unit | 409 `RECOMMENDATION_FLOW_UNIT`; a finished legacy unit gives 409 `RECOMMENDATION_LEGACY_CLOSED` (recommendation BR27) | BR17 | route test (exists) | implemented |
| AB6 | Edit during approval | A replace on a `PENDING_APPROVAL` PO | 422 "Hanya draft yang dapat diganti"; no history row | BR11 | service test (exists) | implemented |
| AB9 | Empty price into the supplier master | A save sends `sync_master_price: true` on a line with an empty or 0 price | 400 on that row's price; the master price does not change | BR8, S10 | service test | implemented |
| AB10 | Forged history | A client sends `before`, `after`, `type`, or an actor in a save body | the strict schema refuses unknown keys (400); the server writes the history row from the locked state (S10, S17) | BR13 | route test | implemented |
| AB11 | Bulk key reuse across actors | Actor B replays the `idempotency_key` of actor A's bulk request | the scope holds the actor id, so B's request runs as a new request under B's keys; A's stored result never returns to B | BR12, S11 | service test | implemented |

## SOP decisions

Only rules where the design makes a choice. Status of each: implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`).

| Rule | Decision | Reason |
|---|---|---|
| S01 | `POST /bulk-submit`: `requireAnyPerm` of the three `:order` keys and `forbidActAs`. `GET /:slug/history`: `requireAnyPerm` of the three read keys. `GET unit/purchase-totals`: `requireAnyPerm(forecast:rm:submit, forecast:rm:approve)`. No new permission key | each route names its keys; the service narrows them (S05) |
| S05 | Every PO read and write checks the PO category against the actor keys. In a bulk request, a PO outside every read category fails as `NOT_FOUND`; a readable PO without `:order` fails as `FORBIDDEN` (AB3) | IDOR: an unreadable PO looks like a missing one; AB3 fixes the 403 of a readable one |
| S10 | The server derives the source badge input, every line Priority, `priority_summary`, `blockers[]`, totals, and the history rows. A WO line Priority from the client is refused when it differs (409 `PO_LINE_PRIORITY_LOCKED`) | BR3, BR4, BR5, BR19; AB1, AB10 |
| S11 | Create: existing `purchase_candidate_draft_requests`. Submit and approve: existing `purchase_order_decision_requests`. Bulk: new `purchase_order_bulk_requests` (scope `po-bulk-submit:<actor id>`, key, `request_hash`, result) plus one decision row per submitted draft. Replace and financials: `expected_version` (D12) | each write that can be resent names where the first attempt lives ([api.md](api.md#idempotency-and-resend)) |
| S02, S17 | One `purchase_order_changes` row per create, generate, and changing save, in the transaction of the change. No update or delete path is added; the existing draft delete copies the rows to the deletion audit first | BR13, BR20; `deleted-draft.service.ts:101-118`, `:251` |
| S13 | The draft edit reason (`change_reason`) is optional | a draft is not a posted record; user default 2026-12-27 |
| S22, S26 | Bulk: 1–100 unique slugs. `change_reason`: at most 500 characters, control characters removed. History `take` at most 100 | bounded request cost; log-safe text |
| D03, D12 | Each draft of a bulk request runs the single submit transaction with the version guard; the history row shares the transaction of its PO change | BR12 independence; one effect per change |
| D09, C05 | `blocker_count` reads the page rows with `in` lists. The bulk loop runs one draft at a time; it is bounded by 100 and needs one transaction per draft (BR12), so it is not a per-row query in one transaction | D09 (bounded set), C05 (no unbounded `Promise.all`) |
| D10 | `GET /:slug/history` and `GET unit/purchase-totals` use page and take (max 100) with the list window and a stable tie-break | D10 |
| D11 | Draft delete: hard with audit (unchanged). History rows: never deleted except through the existing audited draft delete. Bulk request rows: never deleted | [data.md](data.md#delete-strategy-d11) |
| D13 | Widened `purchase_order_items_quantity_check` (`ordered_qty >= 0`); new `purchase_order_changes_draft_row_check`; unique keys of the bulk table. Exception: "a WO line takes no manual Priority" crosses two tables and holds by the read rule ([data.md](data.md#line-priority)) | `backend-dev-flow/references/rules.md:126` (D13: enforced by test + review) |
| H01, G12 | New draft line request schema (nullable quantity and price, `priority`); new wire enums for tab, Priority summary, blocker cause, owner, action, and bulk outcome in `packages/shared/src/purchase/po/` | a real shape difference (L155); no free-text status |
| H06 | Additive response keys on the non-strict PO object; `timeline` leaves out the new types. Breaking: the strict line `ordered_qty` bound becomes nonnegative, and the gate keys change; deploy API and web together. Create and replace stay tolerant of three old keys: `destination_warehouse_slug`, `idempotency_key` on PUT, and the server-computed `total_amount`, `supplier_payable_amount`, `po_number`. The server accepts and ignores them (T21 decision, because older modules still send them); unknown keys in a line row are stripped | [api.md](api.md#contract-compatibility) |
| A02 | No new cross-feature edge: the recommendation approve already calls the draft core through its declared edge (ADR 0030); the purchase totals read stays in the recommendation module | `s1-allowed-edges.ts` unchanged |
| J01 | No job: bulk submit is a synchronous request (design choice D4) | README C9; design choice D4 |
| DS-F03, DS-F04, DS-M07 | Manual PO = object page for create and edit; bulk dialog adopts DS-M07 | [ui.md](ui.md#screen-design-decisions) |
| Coding guideline 3 | The blocker strip moves to `apps/web/src/components/ui/` with text props (second use) | Recommendation and Purchase both use it |
| T07, T08, T11 | Bulk: a parallel and a replay test (one effect per draft, stored result); each abuse case AB1–AB11 becomes a test | rules T07, T08, T11 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | request §1, §4, §5; user 2026-12-27 |
| C2 | Actors, permissions, scope | Clear | existing keys `permissions.ts:154-164`; no new key; legacy page keys `candidates.access.ts:24-27`; totals readers Q2 (user 2026-12-27) |
| C3 | Scope and non-goals | Clear | SCOPES.md (user 2026-12-27); Q38 chore and PU3 draft cancel named out of scope |
| C4 | Rules and examples | Clear | BR1–BR21 with AC1–AC37, negative cases included (AC7, AC10, AC26, AC29, AC30, AC34); Q1–Q8 (user 2026-12-27) |
| C5 | Data, lifecycle, delete strategy | Clear | draft delete hard + audit (implemented, kept); incomplete draft Q3; manual line Priority Q6 (stored, data-preserving; legacy rows unchanged); legacy keys removal by the Q38 chore |
| C6 | States and transitions | Clear | statuses `schema.prisma:58-65`; tabs Q1 (BR2, BR21); Revision until resubmit or delete (`po.service.ts:716`) |
| C7 | UX flow and list mode | Clear | object page DS-F03, DS-F04; PO list keeps infinite mode (`index.tsx:123`, FD04); the legacy page moves the existing Kandidat WO list with its mode; preview BR15 |
| C8 | Edge, failure, abuse | Clear | AB1–AB8; bulk Q8 (BR12) |
| C9 | Integrations and background work | N/A | no queue, sheet, or storage change |
| C10 | Non-functional, privacy, compliance | Clear | audit before and after (S02) BR13, BR20; draft edit reason optional (replace contract, S13); bulk bound 100 (BR12) |
| C11 | Impact on modules and contract | Clear | recommendation BR21 screen moves (BR18), approve writes BR20; contract: manual line Priority, bulk submit, blockers, history rows (design names them) |
| C12 | Terminology | Clear | "Priority" now also on a manual line (user 2026-12-27, Q6); `product-context.md:42` gets the update in a plan task (L366, L549) |
| C13 | Completion signal | Clear | AC1–AC37, each a service, route, logic, or UI test, or a QA black-box case |

## Clarifications

### Session 2026-12-27 (round 1, answered)

Pending items of request §26 and this slice: no P item belongs to PU1. P01 (approval levels) sets the owner text of BR11 (PU3).
P03, P04, P05 belong to PU2. P06, P07 belong to PU3. P10 belongs to PU6 and leaves room in BR3. P08 is PU4, P09 is PU5.
P11, P12 are not planned. Q1–Q8 are new gaps from the code.

**Q1 — C6 States: Bagaimana tab daftar PO setelah revisi, dan ke mana tab Terbuka, Selesai, dan Semua?**
Kenapa penting: menentukan filter status tiap tab dan apakah riwayat PO yang sudah diterima tetap terlihat di halaman PO.
1. Lima tab permintaan (rekomendasi): Draft = DRAFT tanpa permintaan koreksi; Waiting Approval = PENDING_APPROVAL; Revision = DRAFT dengan permintaan koreksi; Ordered = ORDERED + PARTIALLY_RECEIVED + RECEIVED dengan filter status; Cancelled = CANCELLED. Terbuka, Selesai, dan Semua dihapus — sesuai request §20.2; Revision hari ini memang flag `correction_requested` (`po.service.ts:716`).
2. Lima tab permintaan, plus tab "Semua" tetap ada — pencarian lintas status tetap satu klik.
3. Lima tab permintaan, tetapi Ordered hanya ORDERED + PARTIALLY_RECEIVED, dan tab "Selesai" (RECEIVED) tetap ada — PO selesai tidak bercampur dengan PO berjalan.

**Q2 — C2 Actors: Kapan Kandidat WO lama dan "Tambah ke PO" dihapus, dan di mana PPIC serta Manager SC membaca total pembelian WO?**
Kenapa penting: unit legacy hanya selesai jika setiap WO teralokasi penuh (BR27); tanpa jalan lain, Q38 mungkin tidak pernah mulai. Tab yang sama juga dipakai PPIC dan Manager SC (BR21).
1. Tab "Kebutuhan WO" dan "Buat PO dari WO" langsung hilang untuk Purchase di PU1. Jalan legacy tetap hidup di halaman terpisah selama masih ada unit legacy belum selesai (dihitung dari `recommendation_legacy_units`, `recommendation-legacy-guard.shared.ts:25-42`). Chore Q38 menghapusnya saat jumlahnya 0. Total pembelian untuk PPIC dan Manager SC pindah ke panel unit Rekomendasi yang sudah menampilkan Draft PO per WO (BR22) (rekomendasi) — pola Strangler Fig: jalan lama hidup sampai tidak dipakai.
2. Hapus jalan legacy sekarang di PU1, termasuk enam key kandidat (migrasi yang menjaga data). Sisa WO legacy yang belum teralokasi dibeli lewat PO manual tanpa link WO — cepat, tetapi kehilangan jejak WO legacy.
3. Hapus sekarang, dan tambah aksi "Tutup unit legacy" untuk Manager SC dengan alasan — jejak tetap ada, tetapi menambah aksi baru.

**Q3 — C5 Data: Data apa yang boleh kosong saat "Simpan Draf" PO manual?**
Kenapa penting: `supplier_id` wajib di database (`schema.prisma:2133`), dan kategori serta key permission PO berasal dari supplier (`purchase-order.shared.ts:135-147`). Nomor PO tidak terdampak: nomor dibuat saat approve (`approval.service.ts:79`).
1. Supplier wajib saat simpan; baris boleh 0, dan qty serta harga baris boleh kosong. Semua dicek saat Submit (rekomendasi) — scope kategori (S05) dan schema tetap; harga 0 sudah boleh hari ini (`unit-price.ts:8`).
2. Supplier juga boleh kosong; draft menyimpan kategori yang dipilih di "Buat PO Manual". Butuh kolom baru dan jalan tanpa supplier di 25 pemanggil `lockPurchaseOrder`.
3. Tetap seperti hari ini: supplier dan minimal satu baris valid wajib saat simpan. Hanya form yang menjadi satu halaman.

**Q4 — C4 Rules: Field mana yang wajib saat Submit Approval?**
Kenapa penting: request §21.1 dan §21.2 memblokir Submit jika Payment Terms kosong, tetapi hotfix 2026-11-04 membuat terms, ETA, biaya, PPN, dan dua catatan menjadi opsional (`completeness.utils.ts:34-40`). PU5 (pembayaran) membaca termin.
1. Payment Terms dan ETA wajib lagi; biaya tambahan, PPN, catatan qty beda WO, dan catatan override harga tetap opsional (rekomendasi) — sesuai request §21.1, §21.2, §5.2.
2. Keenam field wajib lagi — dokumen paling lengkap, tetapi menambah langkah setiap PO.
3. Semua tetap opsional; kekurangannya tampil sebagai peringatan, bukan blokir — alur cepat, tetapi PO bisa terbit tanpa termin.

**Q5 — C12 Terminology: Badge sumber apa untuk PO yang berisi baris WO dan qty manual (`MIXED`, hari ini "Campuran")?**
Kenapa penting: request §5.3 hanya punya tiga sumber; kode menurunkan nilai keempat (`purchase-order.shared.ts:188-206`).
1. "Work Order" untuk setiap PO yang punya alokasi WO, termasuk `MIXED`; qty manual tampil sebagai penanda "Manual" di baris (rekomendasi) — sumber = asal dokumen (Odoo "Source Document").
2. Empat badge: "Work Order", "Manual", "Campuran", dan nanti "Purchase Request".
3. Sumber disimpan saat draft dibuat (Rekomendasi atau manual) dan tidak dihitung dari qty — sumber tidak berubah saat qty berubah.

**Q6 — C12 Terminology: Apakah baris PO manual punya Priority?**
Kenapa penting: request §7.1 membolehkan Purchase mengubah Priority di PO manual, tetapi hari ini Priority hanya ada di alokasi Rekomendasi (`schema.prisma:2493-2495`). Ini menentukan badge BR4.
1. Ya: Purchase memilih Priority per baris manual, bawaan NON_PRIORITY seperti WO (BR2 Rekomendasi). Baris WO legacy tanpa Priority dihitung NON_PRIORITY (rekomendasi) — sesuai request §7.1 dan §5.4. [Guessing: tanpa sumber luar]
2. Tidak: baris manual tanpa Priority; badge dihitung dari baris WO saja; PO tanpa baris WO tampil "Non-Priority".
3. Tidak: baris manual tanpa Priority; PO tanpa baris WO tidak punya badge Priority.

**Q7 — C4 Rules: Bolehkah Purchase menambah qty di atas kebutuhan WO pada baris WO (misalnya untuk minimum order)?**
Kenapa penting: request §7.1 melarang mengubah total kebutuhan WO dan §21.4 memblokir kelebihan qty. Hari ini baris WO boleh membawa qty manual tambahan (`po.service.ts:1118`), dan alokasi WO tetap (BR28).
1. Boleh, dengan catatan wajib; tampil sebagai peringatan "Qty melebihi kebutuhan WO", bukan blokir. Alokasi WO tetap sama (rekomendasi) — kebutuhan WO tidak berubah, hanya qty beli; praktik minimum order quantity (SAP).
2. Tidak boleh: qty baris WO harus sama dengan alokasinya. Kebutuhan tambahan masuk PO manual terpisah.
3. Boleh tanpa catatan, seperti hari ini sejak hotfix 2026-11-04.

**Q8 — C8 Edge: Aksi massal apa yang ada di PU1?**
Kenapa penting: request §5.1 meminta Bulk Action dan §21.5 meminta hasil per draft. Merge ada di PU2, pembatalan di PU3. Hari ini submit dan hapus hanya satu per satu (`approval.route.ts:19`, `deleted-draft.route.ts:17`).
1. Submit Approval massal saja, dengan hasil per draft (rekomendasi) — aksi harian terbanyak; pola Fiori Processing Multiple Items.
2. Submit massal dan Hapus massal dengan satu catatan — hapus massal menyentuh draft Rekomendasi yang wajib catatan (BR17).
3. Hanya kerangka (pilih baris dan panel hasil); aksi pertama datang di PU2 (Merge).

Answers (user 2026-12-27, via the orchestrator; every answer is option 1):

- Q1: tabs → A: five request tabs only: Draft = DRAFT without a correction request, Waiting Approval = PENDING_APPROVAL, Revision = DRAFT with a correction request, Ordered = ORDERED + PARTIALLY_RECEIVED + RECEIVED with a status filter, Cancelled = CANCELLED; Terbuka, Selesai, and Semua are removed (user 2026-12-27). Applied: BR2, BR21; AC2, AC20, AC21, AC36.
- Q2: legacy path and totals → A: tab "Kebutuhan WO" and "Buat PO dari WO" leave Purchase in PU1; the legacy path lives on a separate page while an unfinished legacy unit exists (counted from `recommendation_legacy_units`); the Q38 chore removes it at 0; the purchase totals for PPIC and Manager SC move to the Recommendation unit panel (BR22) (user 2026-12-27). Applied: BR1, BR16, BR17, BR18; AC1, AC19, AC32, AC33.
- Q3: incomplete save → A: supplier required on save; 0 lines allowed; line quantity and price may be empty; everything is checked at Submit (user 2026-12-27). Applied: BR8; AC9, AC10, AC25, AC26.
- Q4: required at Submit → A: Payment Terms and ETA required again; additional charges, VAT, the WO qty difference note, and the price override note stay optional (user 2026-12-27). Applied: BR9; AC11, AC27, AC37.
- Q5: source badge → A: "Work Order" for every PO with a WO allocation, `MIXED` included; manual quantity shows as a "Manual" marker on the line (user 2026-12-27). Applied: BR3; AC3, AC4, AC22.
- Q6: manual line Priority → A: Purchase chooses a Priority per manual line, default NON_PRIORITY; a legacy WO line without Priority counts NON_PRIORITY (user 2026-12-27). Applied: BR4, BR19; AC5, AC23, AC24, AC34.
- Q7: quantity above the WO need → A: allowed with a required note; shown as the warning "Qty melebihi kebutuhan WO", not a block; the WO allocation stays the same (user 2026-12-27). Applied: BR6; AC28.
- Q8: bulk → A: bulk Submit Approval only, with a result per draft (user 2026-12-27). Applied: BR12; AC14, AC15, AC29, AC30.

### Session 2026-12-27 (coverage check after round 1, defaults)

Each default below follows an existing rule; no question was needed.

- Q4 and Q7 together → default: the note is required only on a line above its allocation (Q7, the specific case); every other quantity difference keeps the note optional (Q4). Only a legacy WO line can be below the open WO quantity (`po.service.ts:1118`). BR6, BR9, AC28, AC37.
- Reason on a draft edit → default: optional. Rule: the replace contract has no reason today (`po.route.ts:64-78`), and a draft is not a posted record (S13). A rule that already needs a note keeps it (BR6, recommendation BR17). BR13, AC31.
- Preview of unsaved values → default: "Pratinjau PO" prints the values on the page, saved or not, with "Belum disimpan" and no write. Rule: request §21.5 (never drop user input) and the existing preview mirror of the server totals (`po-charge-scope.ts:39`). BR15, AC18.
- Deleted drafts in "Cancelled" → dependency, not a question: draft cancellation belongs to PU3. Until PU3, "Cancelled" lists `CANCELLED` PO and a deleted draft stays in "Draft Logs". BR21, AC36.
- Line without an item at save → default: refused on that row, values kept. Rule: `purchase_order_items_owner_check` needs an item on a line (`schema.prisma:2263-2267`); Q3 lets only quantity and price be empty. BR8, AC26.
- Bulk bounds → default: at most 100 drafts per request, refused under act-as. Rule: `take` max 100 (`apps/api/docs/CONVENTIONS.md`) and `forbidActAs` on submit (`approval/approval.route.ts:19`). BR12, AC29, AC30.
- Approver owner text → default: "Approver PO" = a holder of the approve key of the category (receipt-flow BR11). PU3 may change it with approval levels (P01). BR11.
- Totals content on the unit panel → default: the content of the Kandidat WO read today (recommendation BR21). BR18, AC33.
- Automatic generation in the PO history → default: the approve writes the first history row. Rule: request §22 lists "Automatic Draft PO Generation"; recommendation BR10 names the system actor and the Manager SC. BR20, AC35.
- UI text → Indonesian (`AGENTS.md` → Language): "Simpan Draf" (changed by R1, user 2026-12-27: "Buat Draf" before the first save, "Simpan Draf" after it), "Pratinjau PO", "Ajukan Persetujuan", "Belum disimpan", "Qty melebihi kebutuhan WO", "Tidak ada unit lama yang belum selesai". Tab names keep the request labels of §20.2.

### Session 2026-12-27 (Ready stop)

The user said "Ready" for PU1 on 2026-12-27 and accepted three defaults: an optional draft edit reason (`change_reason`,
[api.md](api.md#create-and-replace-post--put-slug)), a preview of unsaved values (BR15, [ui.md](ui.md#print-host-pratinjau-po)),
and deleted drafts stay in "Draft Logs" until PU3 (BR21).

### Design choices (round 1)

Speed rule of the dispatch: each choice below took its recommended default (option 1), and the design files are written
with it. Answers (user 2026-12-27, via the orchestrator): every choice is option 1, and R1 option 1 (below).

**D1 — Ke mana total pembelian untuk PPIC dan Manager SC di panel unit Rekomendasi?**
Kenapa penting: tab "Kebutuhan WO" hilang dari `/purchase/po` (BR1); total harus tetap terbaca (BR18). Endpoint lama per kategori tidak cocok untuk unit TESTER, Prodev, dan Discontinue yang tidak punya satu kategori (recommendation ui.md, baris "Link Total Pembelian").
1. Tab ketiga "Total Pembelian" di panel unit, dengan endpoint baca baru per unit (rekomendasi) — panel unit sudah punya tab "Draft PO per WO" dan "Riwayat"; keputusan Q22/Q30 Rekomendasi: tanpa halaman baru.
2. Perluas tab "Draft PO per WO" dengan WO tanpa alokasi dan kolom sisa — tanpa tab baru, tetapi baris per alokasi dan baris per WO bercampur.
3. Hanya angka ringkas di panel (jumlah WO, teralokasi penuh, terbuka), tanpa tabel per WO.
Answer: option 1 (user 2026-12-27) — third tab "Total Pembelian" in the unit panel with a new read endpoint per unit. Applied: ui.md → tab "Total Pembelian"; api.md → Purchase totals; recommendation BR21, BR22 deltas.

**D2 — Baris riwayat edit draft: satu baris per simpan, atau satu baris per baris PO?**
Kenapa penting: replace menghapus lalu membuat ulang baris PO (`po.service.ts:2419`), dan `purchase_order_changes.po_item_id` memakai FK Restrict, jadi baris riwayat per `po_item_id` akan memblokir replace.
1. Satu baris per simpan draf ("Buat Draf" atau "Simpan Draf") dengan daftar field yang berubah, sebelum dan sesudah, kunci baris = slug baris (rekomendasi) — pola change document SAP (satu header, banyak item); slug baris tetap untuk item dan satuan yang sama (`po.service.ts:2414-2418`).
2. Satu baris per baris PO yang berubah plus satu baris header — lebih rinci, tetapi butuh kunci baris selain `po_item_id` dan lebih banyak baris.
Answer: option 1 (user 2026-12-27) — one history row per save with the list of changed fields, row key = line slug. Applied: data.md → History row shape; CHECK `purchase_order_changes_draft_row_check`.

**D3 — Qty dan harga baris yang kosong disimpan sebagai apa?**
Kenapa penting: CHECK `purchase_order_items_quantity_check` menolak `ordered_qty = 0` (`20260825090000_add_purchase_order_list_indexes/migration.sql:12-16`), dan kolom `ordered_qty` serta `unit_price` NOT NULL. BR8 mengizinkan qty dan harga kosong.
1. Simpan 0; CHECK dilonggarkan menjadi `ordered_qty >= 0`; gate submit tetap menolak qty atau harga 0 (rekomendasi) — tanpa kolom nullable; penerimaan, QC, dan tracking hanya membaca PO setelah submit; harga 0 sudah boleh hari ini.
2. Kolom `ordered_qty` dan `unit_price` menjadi nullable — "kosong" dan "0" bisa dibedakan, tetapi setiap pembaca PO harus menangani null.
Answer: option 1 (user 2026-12-27) — empty quantity and price are stored as 0, the CHECK widens to `ordered_qty >= 0`, the submit gate refuses 0. Applied: data.md → Migrations; api.md → Write rules. Consequence: the strict line `ordered_qty` response bound becomes nonnegative (deploy API and web together).

**D4 — Bagaimana submit massal sampai 100 draft dijalankan?**
Kenapa penting: setiap draft butuh transaksi sendiri (BR12), dan request Hono punya timeout 60 detik (`src/app.ts`).
1. Satu request sinkron; draft diproses satu per satu; hasil disimpan untuk replay (rekomendasi) — pola bulk approve Rekomendasi; batas 100; plan mengukur 100 draft di klon produksi terhadap timeout (L380).
2. Job BullMQ dengan progres dan polling — aman untuk proses lama, tetapi menambah queue, worker, lock, dan layar progres untuk aksi yang biasanya beberapa draft.
Answer: option 1 (user 2026-12-27) — one synchronous request, drafts one by one, result stored for replay; the plan measures 100 drafts on a production clone against the 60 s timeout. Applied: flow.md → Bulk submit. Limit: a crash before the bulk row is written makes a resend run the loop again (submitted drafts replay, failed drafts run the gate again).

**D5 — PO yang sudah PENDING_APPROVAL sebelum deploy dan belum punya termin, ETA, atau catatan qty di atas alokasi: bagaimana saat approve?**
Kenapa penting: approve memakai gate yang sama dengan submit (`completeness.utils.ts:33`: "optional at submit and approve"). BR9 mewajibkan kembali termin dan ETA.
1. Gate yang sama: approve ditolak 422 sampai approver meminta koreksi dan Purchase melengkapi (rekomendasi) — satu aturan; plan menghitung jumlah PO ini dari dump produksi sebelum rilis (flow.md → Deploy checks).
2. Approve melewati key baru untuk PO yang diajukan sebelum waktu deploy — tidak ada PO tertahan, tetapi ada dua aturan dan PO bisa terbit tanpa termin.
Answer: option 1 (user 2026-12-27) — same gate; approve answers 422 until the correction; the plan counts these PO from a production dump. Applied: api.md → Endpoints (approve); flow.md → Deploy checks 1 and 2.

### Reopen

**R1 — BR7: label aksi simpan di halaman PO baru.** BR7 menetapkan "Simpan Draf". DS-W01 (`docs/DESIGN.md:720-728`) meminta form buat diselesaikan dengan kata kerja buat ("Buat"), dan "Simpan" untuk objek yang sudah ada. Layar lama memakai "Buat Draf / Simpan Draf" (`docs/modules/purchase/flow-simplify/ui.md:13`). DS-W01 tidak punya cek mesin: `"enforcement": "review"` (`docs/design.rules.json:551-556`).
1. "Buat Draf" sebelum simpan pertama, "Simpan Draf" sesudahnya (rekomendasi) — sesuai DS-W01 dan layar lama; tanpa deviasi.
2. Tetap "Simpan Draf" di kedua mode, seperti BR7 — sesuai label permintaan §6.3; plan menambah baris Known Deviations DS-W01 di `docs/DESIGN.md`.
Answer: option 1 (user 2026-12-27) — reopen accepted: a user-approved change of BR7. The create page shows "Buat Draf" before the first save and "Simpan Draf" after it (DS-W01). Applied: BR7, BR8, AC9, AC10, AC25, AC26, Scope, the UI text default; ui.md (Create and edit, Footer actions, Screen flow, Screens, wireframe, Elements); flow.md (Draft save). The ui.md row "Known deviations kept" for DS-W01 is removed: no deviation remains.

### Assumptions of the design

| ID | Assumption | Where | Reason |
|---|---|---|---|
| ASSUMPTION-1 | The tab "Total Pembelian" lists one row per WO of the unit (a unit holds one WO per item), not one row per item and month as the old Kandidat WO card | ui.md, api.md → Purchase totals | the unit panel is per unit and month; recommendation BR21 names the WO set, not the row form |
| ASSUMPTION-2 | Every submit cause has the owner "Staff Purchase", also "Supplier tidak aktif" (the fix is a new draft with an active supplier, because a replace cannot change the supplier) | api.md → Blockers | `po.service.ts:2306-2310`; recommendation BR24 asks a marked design owner for a cause the request does not list |
| ASSUMPTION-3 | The legacy "Tambah ke PO" writes `DRAFT_CREATED` or `DRAFT_UPDATED` rows | flow.md → History rows | BR13 covers each draft create and edit; the legacy add is one |
| ASSUMPTION-4 | The page "Kandidat WO Lama" has a sidebar item gated by the candidate keys; it shows the empty state at 0 units | ui.md → Kandidat WO Lama | BR17 names the page and its empty text, not its entry point |
| ASSUMPTION-5 | `PATCH /:slug/financials` stays for deployed web builds and writes `DRAFT_UPDATED`; the plan decides its removal | api.md → Endpoints | Coding guideline 6 (remove only what the change made unused) against H06 (deployed builds still call it) |

## Dependencies on other slices

- PU2: change supplier, merge, split, and quantity distribution replace recommendation BR28. PU2 needs the PU1 contract lock: source and
  Priority derivation (BR3, BR4, BR19), the blocker shape (BR10), the bulk result shape (BR12), and the history rows (BR13). BR6 sets
  the quantity rule that PU2 distributes; a split must keep the manual quantity and its note.
- PU3: approval levels (P01) may rename the Waiting Approval owner (BR11). Draft cancellation decides whether a cancelled draft shows
  in "Cancelled" (BR21). "Revision" in PU1 means a correction request on a draft only; PO revision after Ordered is PU3.
- PU4: the "Ordered" tab (BR2) and the PO Tracking list must not show two different "active PO" sets.
- PU5: required Payment Terms at submit (BR9) feed the payment schedule.
- PU6: the source value "Purchase Request" (BR3).
- Recommendation module (not a slice, changed by PU1): the unit panel gets the purchase totals (BR18), which changes the screen of
  recommendation BR21; the approve writes the PO creation history row (BR20). BR11, BR22, BR27, BR28 stay. The Q38 chore follows BR16.

## Ready

Ready: 2026-12-27, user. The Definition of Ready held: every category is Clear or N/A, every BR has an AC, Q1–Q8 are answered,
each default names its rule, and the abuse cases exist.

### Self-review (feature-design step 6, 2026-12-27, SA and ARC in one session)

Part A — requirement files (README, ui.md requirements):

- [x] Every user answer appears in the docs (Q1–Q8 in BR and AC; the three Ready defaults in Clarifications → Session Ready stop), and every Clarifications entry still holds.
- [x] No business rule or term is invented. Design assumptions are the rows ASSUMPTION-1 to ASSUMPTION-5. The new UI terms ("Kandidat WO Lama", "Total Pembelian" tab, the blocker texts) stay in the module docs; `docs/product-context.md` changes in a plan task (L366, L549).
- [x] Each AC is a test or a QA black-box case (column "Covered by").
- [x] Every screen has its Screen flow entry and an `Elements` table; every row names its data; the Permission matrix has no empty cell.
- [x] `ui.md` has the Screen design decisions table before the first `Elements` table (L326).
- [x] BR3 and BR4 name list columns: ui.md lists the screens (list columns "Sumber" and "Priority", detail and form header badges). The plan must add a UI test that asserts these list headers (L525).

Part B — technical files and the whole folder:

- [x] Permission keys (none new), delete strategy (data.md → Delete strategy), and contract compatibility (api.md) are decided. No endpoint is renamed (L516 n/a).
- [x] data.md names the constraint of each new invariant. The widened CHECK cannot be scoped by a flag column, because the status lives on `purchase_orders` (L223); the gate holds the stricter rule. The history snapshot bounds are named (L458).
- [x] No cancel or reversal is designed in PU1. The one new resendable write (bulk submit) has scope, key, and `request_hash` (S11, L452).
- [x] Every resend names where the first attempt lives (api.md → Idempotency and resend, L455).
- [x] Grep of the permission keys and status names in this folder: every hit agrees (L224).
- [x] Consumer rule: every `Elements` data name has a source in api.md or data.md, or is an existing response field (`source`, `correction_requested`, `status`, `recommendation_lines`).
- [x] SOP decisions lists every choice with its rule ID.
- [x] Content fingerprint (L267): the bulk `request_hash` is SHA-256 of canonical JSON (items sorted by slug), not a delimited text. No other fingerprint is designed.
- [x] Each cited rule row was read (S01, S02, S05, S10, S11, S13, S17, S22, S26, D03, D09, D10, D11, D12, D13, H01, H06, G12, A02, C05, J01, T07, T08, T11); the docs cover each clause or name the exception (D13 → data.md → Line priority).
- [x] Locks before side effects (L233): each bulk draft takes the lock of the single submit; the bulk row claims the key (`request_hash`, `response` null) before the loop, and a P2002 on the claim compares the hash first, so another body gets 409 with no draft effect (PLAN review r1 S2-F1, 2026-12-28); the response write is a conditional update where `response` is null; the crash-after-claim case and its resend are named (flow.md → Bulk submit). The plan adds the race and replay tests (T07, T08).
- [x] Restated rules and deviations quote path:line: DS-W01 (`docs/DESIGN.md:720-728`; no machine check, `docs/design.rules.json:551-556` `"enforcement": "review"`), D13 (`backend-dev-flow/references/rules.md:126`, enforced by test + review). Polarity checked: the gate refuses `ordered_qty <= 0` (`completeness.utils.ts:46`).
- [x] "Previous run" reads (L368): the bulk replay reads `purchase_order_bulk_requests`, which nothing deletes; its `response` changes only once, from null to the first result. A per-draft decision row goes with its PO on a draft delete (FK Cascade, `schema.prisma:2237`); the bulk row keeps the first result.
- [x] module-documentation checklist (design part): every file is needed, each item has a status, no Zod field or column type is copied, keys exist, each BR has an AC, each AC names its screen or `-`, SOP decisions exist, abuse cases name rule and test, the QA scope is recorded, the Normalization table exists, and the links resolve.

Unchecked or partial items: none. Two notes for the reviewer: (1) BR12 cites the `take` maximum 100 of `apps/api/docs/CONVENTIONS.md`, while the PO list allows `take` up to 500 (`packages/shared/src/purchase/po/po.schema.ts:309`); the bulk bound stays 100 (a closed value). (2) One file edit of this session used `sed -i` (error code names in ui.md and api.md) against the dispatch rule "Edit or Write only"; the result was checked by grep.

## Open questions

- ASSUMPTION-1 to ASSUMPTION-5 — owner: user, shown in the start bundle; blocks: nothing in the design.
- Closed 2026-12-28 (T62): the development data counts and the deploy checks ran on fresh production dumps of the three deployments. The results are in Release note → T62 counts.

## Release note

Deploy the API and the web build together (H06). The API widens `ordered_qty` to nonnegative, changes the gate keys of submit and
approve, and adds response keys. An old web build breaks on a draft line with quantity 0 and on the new gate keys. A new web
build calls the three new endpoints (`GET /:slug/history`, `POST /bulk-submit`, `GET unit/purchase-totals`).

Both migrations of the slice run with `prisma migrate deploy` only. The production database is never reset
([data.md](data.md#migrations)). Row counts of `purchase_order_items` and `purchase_order_changes` must be equal before and
after.

T62 counts (rehearsal on clones of the production dumps of 2026-12-28 12:54 WIB, deployments Mandalika, Flamboyan, and
Performance; read-only on production, N11). `prisma migrate deploy` applied 98 migrations on each clone, a second deploy
answered "No pending migrations":

| Check | Count | Effect |
|---|---|---|
| 1. `PENDING_APPROVAL` PO without ETA or payment terms | 0 in each deployment (no `PENDING_APPROVAL` PO exists) | approve answers 422 `PO_INCOMPLETE` until a correction (D5) |
| 2. `PENDING_APPROVAL` PO with a WO line above its allocation and no `manual_reason` | 0 in each deployment | same as 1 |
| 3. Unfinished legacy units, and accounts with the six candidate keys | `recommendation_legacy_units` has 0 rows after the deploy. Open legacy WOs (DRAFT or APPROVED): Mandalika 355 (months 2026-10 to 2026-12), Flamboyan 0, Performance 328 (months 2026-04 to 2026-12). Accounts per candidate key: Mandalika 3 to 4, Flamboyan 0 to 1, Performance 4. The Q38 chore cannot start yet | decides when the Q38 chore can start (BR16) |
| 4. Rows of `purchase_order_items` and `purchase_order_changes`, before and after | Equal before and after. Mandalika 728 items, 420 changes (162 PO); Flamboyan 0, 0, 0; Performance 88, 34 (87 PO) | must be equal |
| Bulk submit of 100 drafts on the clone | 1.41 s (100 submitted, 0 failed; Mandalika QA clone, approval active) | must stay below the 60 s timeout (D4, L380) |

A count above 0 in check 1 or 2 goes to the user before release.

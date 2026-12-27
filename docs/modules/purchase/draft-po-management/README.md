# Purchase — Draft PO management (slice PU1)

Status: discovery (round 1, 2026-12-27). Not ready. No design, no plan.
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
- Affected modules: `purchase/po` (list, detail, create, replace, submit, candidates), `forecast/rm` (Kandidat WO totals read,
  legacy keys), `rbac` (six legacy candidate keys), `activity-log`.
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

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchase staff | Read the PO list, detail, history, source | `purchase:po:<fragrance\|import\|local>:read` | PO category (from the supplier) | implemented |
| Purchase staff | Create and edit a Draft PO, save an incomplete manual draft | `purchase:po:<category>:write` | PO category | implemented; incomplete save planned (Q3) |
| Purchase staff | Submit one or many drafts for approval | `purchase:po:<category>:order` | PO category | single implemented; bulk planned (Q8) |
| Purchase staff | Delete a draft (reason for a Recommendation draft, recommendation BR17) | `purchase:po:<category>:delete` | PO category | implemented |
| PO approver | Approve or request correction | `purchase:po:<category>:approve`, not the creator or submitter (receipt-flow BR11) | PO category | implemented; levels are PU3 |
| PPIC, Manager SC | Read the purchase totals of WOs | `forecast:rm:submit` or `forecast:rm:approve` | every category | implemented; home after the tab removal → Q2 |
| Purchase (legacy) | Approve, correct, "Tambah ke PO" for an unfinished legacy unit | `purchase:po:<category>:candidate-approve`, `:candidate-correction` | legacy units only | implemented; removal → Q2 |

No new permission key is proposed. A system position passes every permission check.

## Scope

In scope:
- Purchase workspace without WO pick and without "Tambah ke PO" (request §4).
- PO list tabs of request §20.2 (Q1).
- Source and Priority badge on the list and the detail header (request §5.3, §5.4).
- Draft edit rules per source that hold without PU2 (request §7.1: price, currency, tax and charges, terms, ETA, notes).
- Single-page manual PO with Save Draft, Preview PO, Submit Approval; incomplete save; validation at submit (request §6).
- PO blockers on the list, detail, and form (request §21.1 rows of this slice, §21.2, §21.3, §21.5).
- Bulk action frame with one result per draft (request §5.1, §21.5) (Q8).
- View Source, View History, Preview PO on the detail (request §5.1, §20.3 parts Overview, Raw Material Items, Pricing & Tax, Activity History).
- History rows for create and edit of a draft and for submit (request §22, this slice only).
- Removal of the legacy Kandidat WO path when its condition holds (Q2).

Out of scope:
- Change supplier, regroup, merge, split, quantity distribution, merge or separate Priority (PU2: request §7.1 rows, §8–§10). BR28 stays until PU2.
- Draft cancel with WO return to PPIC, cancel impact, approval levels, CSCO document, approval progress, PO revision after Ordered (PU3: §11, §12).
- Detail parts Approval & Signature, Related Documents, Delivery & Receiving, Payment (PU3, PU4, PU5).
- The value `PURCHASE_REQUEST` of the source (PU6). The badge set leaves room for it; no enum value is added now (no writer exists).

## Business rules

Draft rules. Status `proposed` until the round named in Source is answered.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The Purchase PO page shows no WO list and no "Buat PO dari WO". The WO reference of a line opens from the Draft PO detail. | request §4.1, §4.2; recommendation BR21 | UI | proposed (Q2) |
| BR2 | The PO list has the tabs of request §20.2. Each tab maps to one status filter of Q1. A tab is derived from the URL, never stored. | request §20.2; `po-list-tabs.ts:5` | UI + list query | proposed (Q1) |
| BR3 | Every PO shows one source badge on the list and the header: "Work Order" or "Manual" (mapping of `MIXED` per Q5). The set is open for "Purchase Request" (PU6). | request §5.3 | API + UI | proposed (Q5) |
| BR4 | Every PO shows a Priority badge: "Priority" when every line is PRIORITY, "Non-Priority" when every line is NON_PRIORITY, "Mixed Priority" when both exist. A line keeps its snapshot Priority (recommendation BR11). | request §5.4 | API + UI | proposed (Q6 for manual lines) |
| BR5 | On a line with a Recommendation allocation, Purchase changes price, currency, charges and tax, terms, ETA, and notes. The allocation and its Priority do not change (recommendation BR11, BR28). | request §7.1; `po.service.ts:1585-1600` | service | implemented (kept) |
| BR6 | Extra quantity above the WO allocation on a WO line follows Q7. | request §7.1, §21.4 | service + UI | proposed (Q7) |
| BR7 | The manual PO is one page with the sections Supplier Information, Raw Material Items, Pricing & Tax, Payment & Delivery, Summary, and the actions Save Draft, Preview PO, Submit Approval. It has no nested dialog for a section. | request §6.3; DS-F03, DS-F04 | UI | proposed |
| BR8 | Save Draft accepts the gaps that Q3 allows and keeps every typed value. A save never assigns a PO number (`approval.service.ts:79`). | request §6.2 | contract + service | proposed (Q3) |
| BR9 | Submit checks every required key and returns all gaps in one answer. The required keys follow Q4. | request §6.2, §21.2, §21.5; `approval.service.ts:30-41` | service | proposed (Q4) |
| BR10 | Each PO read returns its blockers. A blocker has a cause, at least one owner, and an action. All causes show at once. A warning is not a blocker. A disabled action always shows its cause. | request §21.5; recommendation BR24 | API + UI | proposed |
| BR11 | A PO in `PENDING_APPROVAL` shows the blocker "PO sedang dalam proses Approval" on edit, with the owner "Approver PO" and the action "Lihat persetujuan". | request §21.3; `po.service.ts:76` | API + UI | proposed (owner text depends on PU3, P01) |
| BR12 | A bulk action processes each selected draft on its own. A failed draft does not stop the others. The result lists each draft with its outcome and cause. | request §5.1, §21.5 | service + UI | proposed (Q8) |
| BR13 | Each draft create, draft edit, and submit stores the actor, the time, the type, the values before and after, the reason, and the PO reference. View History lists them. The reason is optional on a draft edit [Guessing]. | request §22; S02 | service | proposed |
| BR14 | View Source shows, per line, the source unit, the WO, and the Recommendation period, or "Manual" for a line without allocation. | request §5.1, §5.2; recommendation BR22 | API + UI | implemented (detail); planned (list badge) |
| BR15 | Preview PO prints the saved draft with the status "Draf" and no PO number. | request §6.3; `po-print.ts:189` | UI | proposed [Guessing: preview of unsaved values is round 2] |
| BR16 | The legacy Kandidat WO actions and the six candidate keys leave the product when the condition of Q2 holds. | recommendation BR27, Q38 | route + data migration | proposed (Q2) |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given a buyer with `purchase:po:local:write` and no Forecast key, when the buyer opens `/purchase/po`, then no tab "Kebutuhan WO" and no menu "Buat PO dari WO" exist. | `/purchase/po` | QA black box |
| AC2 | BR2 | Given 4 drafts, 1 with a correction request, and 2 PO in `PENDING_APPROVAL`, when the buyer opens Draft, Revision, and Waiting Approval, then they list 3, 1, and 2 PO (per Q1 option 1). | `/purchase/po` | QA black box |
| AC3 | BR3 | Given a Draft PO from the Recommendation approve with 3 lines, all allocated, when the list loads, then its badge is "Work Order". | `/purchase/po` | QA black box |
| AC4 | BR3 | Given a manual draft with 2 lines and no allocation, when the list loads, then its badge is "Manual". | `/purchase/po` | QA black box |
| AC5 | BR4 | Given a draft with 2 PRIORITY lines and 1 NON_PRIORITY line, when the detail loads, then the header badge is "Mixed Priority" and each line keeps its own label. | `/purchase/po/:slug` | QA black box |
| AC6 | BR5 | Given a Recommendation draft line with an allocation of 10,000 pcs at Rp1,500, when the buyer saves the price Rp1,450, then the save succeeds, the allocation stays 10,000, and the line total is Rp14,500,000. | form | service test |
| AC7 | BR5 | Given the same line, when a replace sends the allocation 9,000, then 409 `RECOMMENDATION_ALLOCATION_LOCKED` and nothing changes. | - | service test (exists) |
| AC8 | BR7 | Given a buyer on the new manual PO page, when the page loads, then the 5 sections and the 3 actions show on one page with no step control. | `/purchase/po/new` | visual |
| AC9 | BR8 | Given supplier HELICONIA chosen and 0 lines (per Q3 option 1), when the buyer clicks Save Draft, then a `DRAFT` without a PO number exists and the page keeps the supplier. | `/purchase/po/new` | service test |
| AC10 | BR8 | Given no supplier chosen (per Q3 option 1), when the buyer clicks Save Draft, then 400 on `supplier_slug` and every typed value stays on the page. | `/purchase/po/new` | service test + UI test |
| AC11 | BR9 | Given a draft with 3 lines at price 0, no terms, and no ETA (per Q4 option 1), when the buyer submits, then 422 `PO_INCOMPLETE` lists `items`, `payment_terms`, and `expected_delivery_date` together, and the status stays `DRAFT`. | form | service test |
| AC12 | BR10 | Given the draft of AC11, when the detail loads, then the strip shows 3 blockers, each with an owner "Staff Purchase" and an action, and "Ajukan Persetujuan" shows the reason "3 persyaratan belum terpenuhi". | `/purchase/po/:slug` | UI test |
| AC13 | BR11 | Given a PO in `PENDING_APPROVAL`, when the buyer opens it, then the edit action is disabled with "PO sedang dalam proses Approval" and the action "Lihat persetujuan". | `/purchase/po/:slug` | UI test |
| AC14 | BR12 | Given 5 selected drafts, 2 incomplete, when the buyer runs bulk submit (per Q8 option 1), then 3 move to `PENDING_APPROVAL`, 2 stay `DRAFT`, and the result names each of the 2 with its missing keys. | `/purchase/po` | service test |
| AC15 | BR12 | Given the same bulk request sent twice with one key, when the second arrives, then no draft is submitted twice and the second answer is the stored result. | - | service test |
| AC16 | BR13 | Given a draft line price Rp1,500, when the buyer saves Rp1,450, then View History shows one row with the actor, the time, before Rp1,500, and after Rp1,450. | `/purchase/po/:slug` | service test |
| AC17 | BR14 | Given a Recommendation draft line of WO 412 of FP_LOCAL December 2026, when the buyer opens View Source, then the line shows "FP_LOCAL · Desember 2026 · WO 412". | `/purchase/po/:slug` | QA black box |
| AC18 | BR15 | Given a saved incomplete draft, when the buyer clicks Preview PO, then the print shows "Draf" and an empty PO number field. | print | visual |
| AC19 | BR16 | Given the condition of Q2 holds, when a token with only `purchase:po:local:candidate-approve` calls `GET /purchase/po/candidates/general/local`, then 403 (key removed). | - | route test |

QA scope: report needed — black box AC1–AC19, white box BR1–BR16 (UI and permissions change, `docs/qa/README.md`). Numbers in AC2, AC9–AC11, AC14 depend on Q1, Q3, Q4, Q8.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Forged source or Priority | Client sends `source` or a line Priority in the body | Ignored or 400 (strict schema); the server derives both | BR3, BR4, S10 | route test | proposed |
| AB2 | Double bulk submit | The same bulk submit twice or in parallel | Each draft is submitted once; the replay returns the stored result | BR12, S11 | race test | proposed |
| AB3 | Bulk across categories | Bulk submit with one draft of a category without `:order` | That draft fails with 403 in its result; the others continue; no draft of the foreign category changes | BR12, S05 | service test | proposed |
| AB4 | Cross-category read | A buyer with only `purchase:po:local:read` asks the detail or history of an IMPORT PO | 403; the PO is not in the list | S05, S09 | route test | proposed |
| AB5 | Incomplete draft as a back door | An incomplete draft is approved through the global approval switch off | Submit with the switch off runs the same gate; 422 `PO_INCOMPLETE` | BR9 | service test | proposed |
| AB6 | Edit during approval | A replace on a `PENDING_APPROVAL` PO | 422 "Hanya draft yang dapat diubah"; no history row | BR11 | service test (exists) | implemented |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | request §1, §4, §5; user 2026-12-27 |
| C2 | Actors, permissions, scope | Partial | existing keys `permissions.ts:154-164`; totals readers → Q2 |
| C3 | Scope and non-goals | Clear | SCOPES.md (user 2026-12-27) |
| C4 | Rules and examples | Partial | BR1–BR16 drafted; Q1–Q8 open |
| C5 | Data, lifecycle, delete strategy | Partial | draft delete hard + audit (implemented); incomplete draft → Q3; legacy keys removal → Q2 |
| C6 | States and transitions | Partial | statuses `schema.prisma:58-65`; tab mapping → Q1 |
| C7 | UX flow and list mode | Partial | object page DS-F03; list mode infinite today (`index.tsx:123`, FD04) kept; tabs → Q1 |
| C8 | Edge, failure, abuse | Partial | AB1–AB6; bulk → Q8 |
| C9 | Integrations and background work | N/A | no queue, sheet, or storage change |
| C10 | Non-functional, privacy, compliance | Partial | audit before/after (S02) BR13; draft edit reason [Guessing] |
| C11 | Impact on modules and contract | Partial | recommendation BR21, BR27; `lockPurchaseOrder` callers if Q3 option 2 |
| C12 | Terminology | Partial | "Priority" is a WO term (`product-context.md:42`); Priority on a manual line → Q6 |
| C13 | Completion signal | Partial | AC1–AC19, numbers pending Q1, Q3, Q4, Q8 |

## Clarifications

### Session 2026-12-27 (round 1, open)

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

Round 2 candidates (not asked yet): reason on a draft edit (BR13), Preview of unsaved form values (BR15), deleted drafts in the tab Cancelled (depends on PU3).

## Dependencies on other slices

- PU2: change supplier, merge, split, and quantity distribution replace recommendation BR28. PU2 needs the PU1 contract lock: source and
  Priority derivation (BR3, BR4), the blocker shape (BR10), the bulk result shape (BR12), and the history rows (BR13). Q7 sets the
  quantity rule that PU2 distributes.
- PU3: approval levels (P01) set the Waiting Approval owner (BR11). Draft cancel decides whether a deleted draft shows in Cancelled.
  "Revision" in PU1 means a correction request on a draft only; PO revision after Ordered is PU3.
- PU4: the Ordered tab (Q1) and the PO Tracking list must not show two different "active PO" sets.
- PU5: required Payment Terms at submit (Q4) feed the payment schedule.
- PU6: the source value "Purchase Request" (BR3).
- Recommendation module (not a slice): BR21 totals readers and BR27 / Q38 chore (Q2); BR11, BR22, BR28 stay.

## Ready

Not ready. Round 1 questions Q1–Q8 are open.

## Open questions

- Q1–Q8 above — owner: user, blocks: BR1–BR4, BR6, BR8, BR9, BR12, BR16 and their AC rows.
- Development data: count unfinished legacy units and the accounts with the six candidate keys — owner: the session that talks to the user (psql), blocks: Q2 option choice.
- This folder has no `docs/prd/README.md` row and no `docs/modules/README.md` line yet: the task allows writes in this folder only — owner: orchestrator.

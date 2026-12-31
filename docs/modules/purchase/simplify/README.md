# Purchase — Simplify screens, language, and code

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented ([plan](../../../plans/2026-10-27-purchase-simplify.md))
Owner modules: backend `apps/api/src/modules/application/purchase/`, contract `packages/shared/src/purchase/`, frontend `apps/web/src/features/purchase/`
Base path: `/api/app/purchase`
Related: [approval hierarchy](../README.md) (unchanged by this change)

## Purpose

The Purchase screens use mixed English and Indonesian, split one list into six menus, and show
up to 11 buttons on the PO detail. The code keeps unreachable writers, test-only routes, and
four copies of the same helpers. This change makes the screens plain Indonesian and fewer, and
removes the dead and duplicated code. Business behavior of a PO does not change.

## Codebase findings

- Exists: six category list routes that differ only in the category string:
  `apps/web/src/app/(application)/purchase/{draft,po}/{fragrance,import,local}/index.tsx`. Draft
  routes use `scope: "draft"` (DRAFT + PENDING_APPROVAL); PO routes use one lifecycle status
  (`apps/web/src/features/purchase/po/components/lifecycle-route.tsx:16-36`).
- Exists: the list endpoint already filters by `category`, `status`, and `scope` with `page` and
  `take` (`packages/shared/src/purchase/po/po.schema.ts:232-249`). The per-item endpoint
  `GET /po/lines` accepts only the four lifecycle statuses and no `scope`
  (`po.schema.ts:549-565`); today the "Per Item" toggle shows only on lifecycle tabs
  (`apps/web/src/features/purchase/po/components/index.tsx:189-194`). The combined list keeps that
  split, so it needs no contract change.
- Exists: a category the actor cannot read returns an empty list, not 403
  (`apps/api/src/modules/application/purchase/po/po.service.ts:1590-1595`); the route guard
  `requirePurchaseOrderCapability` blocks the screen before the request.
- Exists: mixed language in menus and labels: "Purchase Draft", "Draft Logs", "Approval PO",
  "Ordered", "Amend", "Cancel Sisa", "Receipt History", "Missing QTY"
  (`apps/web/src/components/layout/sidebar.config.ts:449-560`, `po-status-badge.tsx:13-19`,
  `po-detail.tsx:161-247`). Two status-label maps disagree (`po-status-badge.tsx:13` vs `po-status-radio.tsx:6`).
- Exists: the PO detail header has up to 11 buttons and mounts about 9 dialogs
  (`po-detail.tsx:161-380`). "Kelola Biaya" and "Kelola Termin" open `po-subform-drawer.tsx`,
  which overlaps with the draft editor drawer (`po-editor.tsx:175`).
- Dead (frontend): `receipt/components/receipt-dialog.tsx` is imported only by its test; the
  detail uses the QC incoming dialog. `purchase/po/$slug/edit.tsx` has no link in the UI. The
  redirect routes `candidates/*`, `purchase/draft/index.tsx`, `purchase/po/create.tsx` exist only for old URLs and tests.
- Dead (backend): `createReceipt`, `postLegacyReceipt`, `postReceiptTransaction`,
  `assertWithinCorrectionWindow`, and the `reverseReceipt` wrapper are called only by tests
  (`receipt.service.ts:91,262,701,735,1124`; deleted by FU3, 2026-10-27). Four routes return 404 on purpose (`po.route.ts:100-108`).
  `derivePurchaseOrderStatus` is test-only (`po.service.ts:214-235`).
- Hidden: "Laporan Selisih Terima" is commented out in the sidebar, but the route, the endpoint
  (`purchase.route.ts:7`), the shared schema, and tests remain. QC incoming invalidates its query
  keys (`apps/web/src/features/qc/incoming/use.incoming.ts:5,17`), and test QC-06 reads it
  (`apps/api/src/test/qc/incoming/incoming.count.test.ts:103-107`). It has no Prisma model and no permission key of its own.
  The legacy plan lists "Delivery discrepancy dapat dilaporkan"
  (`docs/App/purchase/Purchase_Module_V1.5_Adjustment_Plan.md:784`).
- Duplicated (backend): receipt number SQL is written three times beside
  `nextPurchaseReceiptNumber` (`receipt.service.ts:537,1007`, `internal/purchase.coverage.shared.ts:215`).
  Category-to-supplier mapping is copied in `po.service.ts:169,1617`, `candidates.service.ts:40-52`,
  `discrepancy.service.ts:43`. `round2` is redefined (`amend.utils.ts:4`). Idempotency hash and
  conflict check are written twice with different messages (`candidates.service.ts:80-127`, `receipt.service.ts:118-145`).
- Size: `po.service.ts` has 3834 lines in 11 concerns; the split plan is in [flow.md](flow.md#service-split).
- English messages: "Candidate access is not permitted" (`candidates.service.ts:34`),
  "Exchange rate tidak valid" (`po.service.ts:495`), "Reversal …", "Receipt item …".
- Reuse: `useInfiniteQuery` with page-based `getNextPageParam` exists in
  `apps/web/src/features/inventory/issuance/rm/use.issuance.ts:94`; TanStack Virtual is in the stack.
- Recommendation: one combined PO list with category and status tabs, one term list, a detail
  header with the next action and a "⋯" menu, removal of the dead code and the hidden report,
  and a split of `po.service.ts` into a shared internal file plus three feature folders.

## Actors and permissions

No permission key changes. Every screen and endpoint keeps its current keys.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchasing staff | See the PO list tab of a category | `purchase:po:<category>:read` | categories the actor holds | implemented |
| Purchasing staff | Create, edit, submit, cancel | existing write and order keys | per category | implemented |
| Approver | Approve, request correction | `purchase:po:<category>:approve` | hierarchy BR1 in [../README.md](../README.md) | implemented |

## Scope

In scope:
- One PO list screen with category and status tabs; old category URLs redirect to it.
- One Indonesian term list for menus, statuses, actions, and columns ([ui.md](ui.md#terms)).
- PO detail header: next action buttons plus a "⋯" menu.
- Removal: dead frontend files, the legacy receipt writer, the 404 stub routes, the edit route,
  the "Laporan Selisih Terima" report (route, endpoint, shared schema, web feature, tests), and
  the "Panduan Purchase" page. The legacy receipt writer stays as a test fixture (user decision 2026-10-27, follow-up).
- Backend: the `po.service.ts` split, the duplicated helpers, a `src/lib/` idempotency helper,
  and Indonesian messages for errors thrown by purchase services.

Out of scope:
- QC screens and services. Two QC lines change: `use.incoming.ts` stops invalidating the removed
  report keys, and test QC-06 drops its discrepancy assertion (the PO detail assertion beside it stays).
- A receiving-discrepancy report. It belongs to QC, a separate module, and gets its own design later (user decision 2026-10-27).
- The global message `Permission required: …` in `apps/api/src/middleware/permission.ts` (user decision 2026-10-27).
- PO business rules, statuses, approval, Prisma schema, permission keys.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | A PO keeps every current rule; each existing purchase test passes unchanged except import paths and removed legacy tests. | tests | implemented |
| BR2 | The list shows only the category tabs whose `read` key the actor holds. A URL category without the key shows the 403 state through the route guard; the API keeps its empty-list answer. | route guard (FA) | implemented |
| BR3 | The "Draf" tab lists DRAFT and PENDING_APPROVAL (`scope=draft`) per PO only; every other tab lists one status and offers "Per PO" / "Per Item". Since PU1 and 2026-12-31: "Ordered" lists PO items only, and only "Cancelled" offers "Per PO" / "Per Item" (user decision, [plan](../../../plans/2026-12-31-po-ordered-tab-item-only.md)). | route search | implemented |
| BR4 | An old category URL redirects to `/purchase/po` with the same category, status, and search. | route | implemented |
| BR5 | The detail header shows at most two primary actions, chosen by status and permission; the other allowed actions are in "⋯". | component | implemented |
| BR6 | A repeated idempotency key with a different payload returns 409 with one Indonesian message for candidates and receipt. | `src/lib` helper | implemented |
| BR7 | Each user-facing message thrown by a purchase service is Indonesian; the error `code` does not change. Exception: the `Permission required: <key>` 403 text stays, as in the global middleware; the web client tells it apart from the inactive-account 403 by this text (`apps/web/src/lib/api.ts:68`; user decision 2026-10-27). | service | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given an actor with only `purchase:po:local:read`, when the list opens, then only the "Lokal" tab shows; when the URL says `category=IMPORT`, then the 403 state shows. | UI test + route guard test |
| AC2 | Given `/purchase/po/fragrance?status=RECEIVED`, when it opens, then the URL becomes `/purchase/po?category=FRAGRANCE&status=RECEIVED`. | route test |
| AC3 | Given the "Draf" tab, then the list shows DRAFT and PENDING_APPROVAL rows and the WO needs card. | UI test |
| AC4 | Given a long list, when the user scrolls to the end, then the next page loads and only visible rows render. | logic test + visual |
| AC5 | Given an ORDERED PO and all keys, then the header shows "Terima Barang" and "Ubah PO", and "⋯" holds "Cetak PDF" and "Batalkan Sisa". | UI test |
| AC6 | Each term in [ui.md](ui.md#terms) replaces its old label on every Purchase screen. | grep in `frontend-verify` + visual |
| AC7 | `GET /api/app/purchase/discrepancy` returns 404; the sidebar has no "Panduan Purchase" link. Sidebar labels follow `main` (PR #175). | route test + sidebar test |
| AC8 | The full API and web suites pass; no purchase test changes its assertions except removed legacy tests and translated messages. | gates |

## Abuse cases

The change touches money and stock code paths, so it keeps the existing guards.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Category tab without key | Actor edits the URL to `category=IMPORT` without `purchase:po:import:read` | 403 state on screen; the API returns an empty list | S05, BR2 | existing list service test + route guard test | implemented |
| AB2 | Idempotency replay with a new payload | Same key, changed lines | 409, no second record | S11, BR6 | `idempotency` lib test + existing receipt and candidates tests | implemented |
| AB3 | Legacy writer | A caller posts a receipt without QC incoming | The writer is deleted (FU3, #179). SEC-QC-03 fails a definition or call in `src/modules/**` and any export other than the two HTTP entries | S01 | `receipt-legacy-writer.arch.test.ts` | implemented (writer deleted) |
| AB4 | Cross-scope read | Actor without the category key requests a PO slug | 403 or 404 as today | S09 | existing `po.routes.test.ts` | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Remove `@erp/shared/purchase/discrepancy` and the endpoint (breaking). No client outside this repo is known [Likely] | User decision 2026-10-27: the report belongs to QC, not Purchase |
| H06 | List contract unchanged; the web uses existing `category`, `status`, `scope`, `page`, `take` | No contract work for the combined list |
| FD04 | PO list: infinite scroll + virtualization (user decision 2026-10-27) | Long lists; page size 25 |
| A01 | `po.service.ts` split into `internal/purchase-order.shared.ts` and `po/{approval,payment-term,deleted-draft}/` feature folders | Approved suffixes only; no cross-feature service import |
| A08 | Idempotency helper in `apps/api/src/lib/idempotency.ts`, business-agnostic | Second use moves to the shared place |
| D11 | No data deletion; only code and routes are removed | No Prisma model changes |

## Follow-ups

Found in the CODE review of 2026-10-27. Each existed before this change; this change only moved the code (user decision 2026-10-27: separate issues).

| ID | Item | Where | Issue | Status |
|---|---|---|---|---|
| FU1 | Approval updates each PO item with one query (`Promise.all` over items) and each correction outcome with one query (D09) | `po/approval/approval.service.ts` (was `po.service.ts:2980`) | #177 | done: one `UPDATE ... FROM unnest(...)` each ([plan](../../../plans/2026-10-27-purchase-followups.md) T1) |
| FU2 | Receipt idempotency is unique per PO and key, not per actor (S11); a fix needs a migration | `prisma/schema.prisma:1479`, `po/receipt/receipt.service.ts` | #178 | done: scope kept by decision, see [FU2 decision](#fu2-decision) (plan T2) |
| FU3 | Delete the legacy receipt writer after the receipt fixtures seed through QC incoming (T6 reduced) | `po/receipt/receipt.service.ts`, `src/test/purchase/receipt/receipt.fixtures.ts` | #179 | done: writer deleted; tests seed pre-cutover receipts with `seedLegacyReceipt` (plan T3) |

### FU2 decision

The receipt and reversal idempotency key stays unique per PO and key, not per actor (user decision
2026-10-27). No migration. Reasons:

- The key is a client UUID v4. Another actor cannot guess it.
- Every replay checks the category key of the actor again before it returns the stored result
  (`createReceiptWithReplayInfo`, `postReversalTransaction` in `receipt.service.ts`).
- The request hash covers the full payload. A changed body is a 409 `PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT`.
- A replay creates no row and no activity log. It returns the first result with its `created_by`.
- The other idempotent tables also scope the key by document or scope, not by actor
  (`schema.prisma`: `stock_movements`, `stock_document_attachments`, `qc_attachments`).

Test: `receipt.routes.test.ts` → "a reversal key replays across actors only with the reverse key and the same body".

## Open questions

- ASSUMPTION: old category URLs and the `candidates/*` redirects stay as redirects for one release, then go. Owner: user. Blocks: nothing.
- ASSUMPTION: `purchase/po/create.tsx` and `$slug/edit.tsx` are removed; their tests are removed with them. Owner: user. Blocks: nothing.
- ASSUMPTION: the legacy plan line "Delivery discrepancy dapat dilaporkan" is superseded for Purchase; QC owns it. Owner: user. Blocks: nothing.

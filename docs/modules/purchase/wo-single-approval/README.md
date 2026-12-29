# Purchase — One approval at the Work Order, PO completeness gate

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented ([plan](../../../plans/2026-10-28-wo-single-approval.md)); bulk WO approval from the selection toolbar and the Purchase print host: implemented ([plan](../../../plans/2026-11-13-wo-bulk-approve-selection.md))
Owner modules: backend `apps/api/src/modules/application/purchase/` and `apps/api/src/modules/application/forecast/rm/`, contract `packages/shared/src/purchase/`, frontend `apps/web/src/features/purchase/` and `apps/web/src/features/forecast/rm/`
Base path: `/api/app/purchase`
Related: [approval hierarchy](../README.md) (kept, can be switched off), [simplify](../simplify/README.md)

## Purpose

Today the same Position approves the RM Work Order (WO) quantity and then approves the PO again.
The quantity is decided twice. This change makes the WO approval the one quantity decision, adds
bulk WO approval, and lets the deployment switch off the PO approval step with an env flag.
Without a second approver, a PO must be complete before it is published, and only a holder of a
new amend key can change it after.

## Codebase findings

- Exists: `RMWorkOrder.status` is `DRAFT | APPROVED`, with `version`, `approved_by`, and an
  exchange-rate snapshot (`apps/api/prisma/schema.prisma:849-875`). One WO per RM per month.
- Exists: WO approval is one row per call: `approveWorkOrderWithClient`
  (`apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts:47`), called by
  `POST /po/candidates/<category>/:rm_slug/work-order/approve` with
  `purchase:po:<category>:candidate-approve` (`po/candidates/candidates.route.ts:40,47,54`). The
  Recommendation table calls the same endpoints (plan `2026-10-23-recommendation-approval`).
- Exists: a WO allocation needs an APPROVED WO, and the sum of allocations cannot pass the WO
  quantity (`WORK_ORDER_ALLOCATION_OVERFLOW`, `po/po.service.ts:1150-1172`). Extra quantity goes to
  `PurchaseOrderItem.manual_qty`, so `ordered_qty = Σ allocated + manual_qty`
  (`po.service.ts:909-919`).
- Gap: `manual_reason` exists on the item and in the contract (`packages/shared/src/purchase/po/po.schema.ts:109`),
  but no service makes it required. A WO-sourced line with extra manual quantity can be saved without a reason.
- Gap: `manual_reason` is not in the PO detail item payload (`po/po.service.ts:207-215`,
  `internal/purchase-order.mapper.shared.ts:220-236`), and the candidate add-to-draft rebuild drops
  it (`po/candidates/candidates.service.ts:443-457`). A stored reason never reaches the detail or the
  print, and a rebuild loses it.
- Exists: submit sets `PENDING_APPROVAL` (`po/approval/approval.service.ts:122`); approve runs the
  hierarchy BR1, the commitment checks, the line snapshots, the exchange-rate lock, the PO number,
  and `ORDERED` (`approval.service.ts:169-230`).
- Exists: amend (delivery date, unit price, currency, charges, terms) is gated by the `order` key
  (`po/amend/amend.route.ts:14`). Amend has no re-approval; a reason is required (legacy
  `docs/App/purchase/business-flow.md:270`). **Changed by PU3 (implemented):** an amend after Ordered now has a
  re-approval where it changes a price, quantity, unit, currency, rate, charge, VAT, PO date, or PO number
  ([transaction-control BR20, BR21](../transaction-control/README.md#business-rules)). An amend of only the ETA, notes,
  or payment terms without a payable change still applies at once, with a revision number.
- Exists: Role permissions are a `String[]` on `Role` (`schema.prisma:183`). A new key reaches
  existing Roles only through a data migration or an admin edit.
- Exists: `ValidationError` returns 422 with `details` (`apps/api/src/lib/errors.ts:39`).
- Missing: no completeness check at submit. A PO can be submitted with no payment terms or no
  delivery date, because the approver was the check. The warehouse is already required at submit
  (`po/approval/approval.service.ts:37-38`); the gate reports it with the other missing fields.
- Recommendation: keep the PO approval code, and add an env switch that makes submit run the
  approve path in one transaction. Put a server completeness gate in front of both paths. Make
  `manual_reason` required at the gate for a WO line whose quantity differs from the open WO quantity. Add one set-based bulk WO endpoint
  that shares the period and snapshot rules of `approveWorkOrderWithClient`
  ([flow.md](flow.md#bulk-wo-approval)). Add an `amend` key per category.

Bulk selection UI (2026-11-13):

- Exists: the bulk endpoint `POST /po/candidates/<category>/work-order/approve-bulk` and its web
  service and hooks (`useActionBulkApproveWorkOrders`, `useBulkApproveSelection` in
  `apps/web/src/features/purchase/po/candidates/use.candidates.ts`) still run. No API or contract change is needed.
- Hidden: commit `a1c90231` (2026-11-10) removed three parts of Recommendation. Commit `74ee3a29` holds the
  last working version: the dialog `apps/web/src/features/forecast/rm/components/recommendation-bulk-approve-dialog.tsx:18-123`,
  the hook call `forecast/rm/components/index.tsx:154`, the toolbar slot `index.tsx:319`, and
  `planning-toolbar.tsx:6,21` (`approvalAction`).
- Hidden: the Purchase Draft panel keeps its bulk column behind `enableBulkApprove`, default `false`
  (`apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx:60`); the bar renders only
  with the flag (`candidates-list.tsx:172`). The panel has no shared selection column and no toolbar.
- Exists: `DataTable` has a multi-select column (`enableMultiSelect`, `rowSelection`, `selectedCount`;
  `apps/web/src/components/ui/table/data.tsx:40-56`). `useTableReportSelection`
  (`apps/web/src/hooks/use-table-report-selection.ts:5-25`) holds a selection that resets when its context
  changes. Recommendation uses both (`apps/web/src/features/forecast/rm/components/index.tsx:121,316,343`).
- Gap (print): the two Purchase prints open a sized popup window with `document.write`:
  `printCandidates` (`apps/web/src/features/purchase/po/candidates/candidates-print.ts:236-244`,
  `width=1200,height=800`) and `printPurchaseOrder` (`apps/web/src/features/purchase/po/components/po-print.ts:314-321`,
  `width=1024,height=720`). The browser opens a new window, while the Forecast RM print opens a new tab
  through the noopener print host (`apps/web/src/features/forecast/components/print-host.ts:63`). The user
  sees the two behaviors as inconsistent (2026-11-13). The popup also breaks L057.
- Exists: the print host page (`apps/web/public/print-host.html:54-59`) accepts any HTML in a `report`
  message. Only the ERP-side helper `printTableReportInHost` is typed to a server table report.
- Recommendation: restore the `74ee3a29` dialog and hook for Recommendation. Give Purchase Draft the
  same shared selection column and the same dialog, fed by the candidate rows. Remove the separate
  `enableBulkApprove` column, so each screen has one selection column. Move the print host helper to
  `apps/web/src/lib/` with an HTML loader, and send both Purchase prints through it.
- Exists: the helper falls back to the popup `printTableReport` when `BroadcastChannel` or
  `crypto.randomUUID` is missing (`print-host.ts:49,64`; `apps/web/src/lib/utils/table-report.ts:23-37`).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Planner / approver | Approve one WO or many WOs | `purchase:po:<category>:candidate-approve` | RM bucket of the category | implemented |
| Purchasing staff | Create and edit a draft; submit it for approval when the flag is on | `purchase:po:<category>:write`, `purchase:po:<category>:order` | category | implemented |
| Approver | Approve or request a correction of a PO | `purchase:po:<category>:approve` | hierarchy BR1 in [../README.md](../README.md) | implemented; when off, hidden unless a PO is still pending (BR4, BR9) |
| Publisher | Submit a PO when the PO approval is off (publish without approval) | `purchase:po:<category>:publish` (new) and `purchase:po:<category>:order` | category | implemented |
| PO editor | Amend a published PO ("Ubah PO") | `purchase:po:<category>:amend` (new) | category | implemented |
| Purchasing staff | Cancel the remainder | `purchase:po:<category>:order` | category | implemented, unchanged |

## Scope

In scope:
- Bulk WO approval for the selected rows, from the shared selection toolbar of the Recommendation table and the
  Purchase Draft candidate panel ([ui.md](ui.md)). Both screens keep single WO approval.
- "Cetak terpilih" in the Purchase Draft candidate panel: the candidates print, selected rows only.
- Every Purchase print (candidates list and PO document) opens a new tab through the noopener print host, and the
  print dialog opens there by itself (user request 2026-11-13). The print host helper moves to `apps/web/src/lib/`;
  Forecast RM keeps its behavior through the moved helper.
- Env flag `PURCHASE_PO_APPROVAL_ENABLED` (default `true`). When `false`, submit publishes the PO.
- The PO completeness gate at submit and at approve.
- A required reason per line when the PO quantity differs from the open WO quantity (BR6); the
  reason shows on the PO detail and in the PO print.
- The `amend` key per category; amend moves from `order` to `amend`.
- The `SUPPLIER_CATEGORY` advisory lock in every supplier-category and preferred-link writer, including the import workers (BR18; suppliers and inventory modules).
- `manual_reason` in the PO detail (`item_extras`, [api.md](api.md)), the mapper, the candidate add-to-draft rebuild, and the web editor defaults. Today the editor reads `item.manual_reason` (`apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts:42`), which the response never has, and sends `null` (`po-form-payload.ts:55`); a save from the editor clears a stored reason.

Out of scope:
- Removing the PO approval code, `PurchaseApproval`, the inbox, or hierarchy BR1.
- A UI or database setting for the flag (user decision 2026-10-28: env flag, change by deploy).
- Editing quantity, items, supplier, or warehouse after publish. Remainder cancel stays the
  only quantity reduction.
- WO correction rules and WO creation.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | The WO approval is the quantity decision. A PO allocation still needs an APPROVED WO and cannot pass its quantity. | service (existing guard) | implemented |
| BR2 | Bulk approve takes 1–100 rows of one category, each with `work_order_id` and `expected_version`. Each row is checked with the single-row rules, in one set-based pass. A failed row is not written and does not stop the others; the response lists the result per row. | service | implemented |
| BR3 | When `PURCHASE_PO_APPROVAL_ENABLED=false`, submit runs the gate (BR5), then the approve path in the same transaction: snapshots, rate lock, PO number, `ORDERED`. The approval row is written with `auto_published = true`, `decision = APPROVED`, and the submitter as decider at the same time; the timeline shows "Terbit tanpa approval". | service | implemented |
| BR4 | A PO already in `PENDING_APPROVAL` when the flag turns off stays decidable by an approver, with BR1 of [../README.md](../README.md). Nothing changes it automatically. | service | implemented |
| BR5 | Submit and approve refuse an incomplete PO with 422 `PO_INCOMPLETE` and the list of all missing fields, including an inactive supplier and a missing warehouse. Checks and error order: see [flow.md](flow.md#completeness-gate). | service | implemented |
| BR6 | A line with at least one WO allocation needs `manual_reason` when its `ordered_qty` differs from the open WO quantity: Σ over its WOs of (WO quantity − quantity reserved by other active POs). This covers extra manual quantity (120 of 100) and a partial take (80 of 100). A line with no allocation (source `MANUAL`) keeps today's rule. User decision 2026-10-28. Checked by the completeness gate at submit and approve, not at draft save, so "Tambah ke PO" with a partial quantity keeps working. | service (gate) | implemented |
| BR7 | Amend needs `purchase:po:<category>:amend`. The `order` key no longer allows amend. The amend states do not change: `ORDERED` and `PARTIALLY_RECEIVED`. | route + service | implemented |
| BR11 | `no_additional_charges = true` with any charge row, or `vat_exempt = true` with an `INPUT_VAT` charge, is refused with 422 at draft save and charges-terms edit. | service + deferred DB trigger ([data.md](data.md)) | implemented |
| BR13 | Submit and approve need an `idempotency_key` (UUID). Scope is the PO, the action, and the actor; the key, the request hash, and the PO are stored in the same transaction as the status change. A replay returns the stored first response, also after later PO changes; another payload with the same key returns 409 `IDEMPOTENCY_CONFLICT`. | service + unique constraint | implemented |
| BR14 | Amend accepts `no_additional_charges` and `vat_exempt` with the charges, and applies them in the same transaction; BR11 is checked on the result. An amend that adds a charge and leaves its flag `true` is refused with 422. | service | implemented |
| BR15 | Deploy 1 is stop-start: stop every old API instance and drain and stop every old worker, check that none runs, migrate, then start the new API and worker with the flag `true`. The flag turns `false` only in a later deploy. | runbook (data.md) | implemented |
| BR16 | With the flag off, submit needs `purchase:po:<category>:publish` in addition to the route key `order`; without it, 403 `FORBIDDEN` and the PO stays DRAFT. With the flag on, `publish` is not checked. The migration grants `publish` to each Role with `order` (user decision 2026-10-28). | service | implemented |
| BR17 | Amend that changes a flag writes the flag before and after into its `AMENDED` change row and the activity summary. The strict amend audit schema does not change; the detail exposes the flag changes in `amend_choice_changes` ([api.md](api.md)). | service | implemented |
| BR18 | One transaction-scoped advisory lock `SUPPLIER_CATEGORY` serializes the candidate category with bulk WO approval. Every writer of `Supplier.source`, `Supplier.is_fragrance`, `Supplier.deleted_at`, or `SupplierMaterial.is_preferred` takes it exclusive as its first statement; bulk WO approval, draft create, and draft replace take it shared as their first statement. Writers: `suppliers/supplier.service.ts` and `suppliers/fragrance/fragrance.service.ts` (update, delete, restore, clean trash), `suppliers/import/bulk/bulk.upsert.ts` and `suppliers/fragrance/import/bulk/bulk.upsert.ts` (import workers), `inventory/shared/supplier-resolve.shared.ts` (create), `inventory/shared/rm-write.shared.ts` and `inventory/rm/import/bulk/bulk.upsert.ts` (preferred link). The key lives beside the RBAC keys (`src/lib/rbac/locks.ts` pattern). | service (suppliers, inventory, purchase) | implemented |
| BR12 | Every writer that changes a WO allocation on an existing PO (replace, delete, remainder cancel, submit, approve) locks the affected WO rows `FOR UPDATE` in id order after the PO row lock. Draft create locks the WO rows before it inserts the new PO (SOP D14). | service | implemented |
| BR10 | The PO header `expected_delivery_date` is required at submit (temporarily optional since 2026-11-04, see User decisions). A line date stays optional and overrides the header for that line. | service (gate) | implemented |
| BR8 | The migration adds `purchase:po:<category>:amend` to each Role that holds `purchase:po:<category>:order`. User decision 2026-10-28. | data migration | implemented |
| BR9 | The approval controls, the inbox menu, and the "Menunggu persetujuan" step are hidden when the flag is off and no PO is pending. The API reads the flag; the web app gets it from a read endpoint, never from a `VITE_` variable. | API + UI | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given 3 selected DRAFT WOs of the local category, when "Approve terpilih" runs, then all 3 become APPROVED and each has an `APPROVED` change row. | service + route test |
| AC2 | Given 2 selected rows where one has a stale version, then one becomes APPROVED and the other returns `STALE_RM_WORK_ORDER` in its result row. | service test |
| AC3 | Given a selection with a row of another category bucket, then that row returns `status = FAILED` and `code = NOT_FOUND` with the message of a missing id, and the others still run. | service test |
| AC4 | Given the flag off and a complete DRAFT PO, when submit runs, then the PO is `ORDERED` with a PO number, its approval row has `auto_published = true`, `decision = APPROVED`, `decided_by` = submitter, and `decided_at` set; the approval inbox does not list it; and the timeline shows "Terbit tanpa approval". | service + route test, UI test |
| AC5 | Given the flag off and a PO in `PENDING_APPROVAL`, when an eligible approver approves, then it becomes `ORDERED`. | service test |
| AC6 | Given a DRAFT PO with no payment term and no delivery date, when submit runs, then 422 `PO_INCOMPLETE` lists `payment_terms` and `expected_delivery_date`; nothing changes. | service + route test |
| AC7 | Given an approved WO of 100 and no other PO, when the PO is submitted with a line of 120 (manual 20) or 80 and no `manual_reason`, then 422 `PO_INCOMPLETE` lists `items[<slug>].manual_reason`; with 100 it passes. The draft save itself succeeds. | service test |
| AC13 | Given a bulk call with one row for each `code` of [api.md](api.md) and one valid row, then the valid row is `APPROVED` and each other row returns its `code` and `message`. | service test |
| AC14 | Given `no_additional_charges = true` with one charge row, or `vat_exempt = true` with an `INPUT_VAT` charge, when the draft is created, replaced, or its charges and terms are edited, then 422 in each of the three paths; each flag alone saves. A direct SQL insert of the conflict fails at commit (trigger). Two parallel transactions, one that sets the flag and one that adds the conflicting charge on the same PO: one commits, the other fails (both conflicts). | service test + DB race test |
| AC15 | For each BR12 writer (draft create, replace, delete, remainder cancel, submit, approve) holding the WO lock on another PO, when this PO submits, then the submit waits and its gate reads the reservation after that commit. One held-lock race test per writer. Draft create (`po/po.service.ts:1108`) and the commitment check (`:1152`) already lock; their tests prove it. | race test |
| AC16 | Given a flag-off submit that committed, when the client repeats it with the same key and payload, then the same `ORDERED` PO and PO number return and no second change row exists; with another payload, 409 `IDEMPOTENCY_CONFLICT`; two parallel calls with one key give one effect. Same three checks for approve. A replay after a later amend still returns the first response (its version and status). A replay returns `replayed: true` from the service and writes no activity log. The same key from another actor is a new request and fails on the status or version guard, with no second effect. | service + race test |
| AC17 | Given an ORDERED PO with `no_additional_charges = true`, when amend adds a charge and sends `no_additional_charges = false`, then it succeeds; without the flag change, 422. Same for `vat_exempt` and an `INPUT_VAT` charge. | service test |
| AC18 | The submit and approve dialogs make one `idempotency_key` per open, a new key when the payload (`expected_version`) changes, and a new key after a success; a retry after a network error reuses the key. | logic test (hook) |
| AC19 | Given a `PENDING_APPROVAL` PO that became incomplete (for example its payment terms no longer match), when an eligible approver approves, then 422 `PO_INCOMPLETE`; the PO stays `PENDING_APPROVAL` with no PO number, the approval row stays `PENDING`, and no decision request row exists. | service + route test |
| AC20 | Route tests for every new or changed path in [api.md](api.md): 401 without a token, 403 without its route permission, the success status, and each error row of the error table for that path. Paths: the three bulk paths, `GET /po/settings`, `GET /po`, `GET /po/:slug`, `GET /po/approvals`, submit, approve, amend (403 with `order` only), draft create, draft replace, and financials. The success case of `GET /po` and `GET /po/:slug` parses the response with `ResponsePurchaseOrderSchema` and checks the new fields of [api.md](api.md) (detail-only fields `null` on the list). | route test |
| AC21 | With the flag off and no pending PO: the PO detail has no approve or correction control and no "Menunggu persetujuan" step, the sidebar has no approval inbox, and the submit button says "Terbitkan PO". With the flag off and one pending PO: the inbox shows, and an eligible approver sees the approve and correction controls on it. With the flag on: today's screens. | UI test |
| AC22 | Given the flag off, a Role with `order` but without `publish` submits a complete PO, then 403 and the PO stays DRAFT; with `publish`, it becomes `ORDERED`. With the flag on, `publish` is not needed. | route + service test |
| AC23 | A submit and an approve by actors with UUID ids store their decision request rows (scope length up to 84). | service test |
| AC24 | Bulk requests contain up to 100 eligible WO from one category. In Recommendation, select materials in the shared left column; the dialog lists up to 100 WO of the current page and of one chosen category. In Purchase Draft, select candidates in the shared left column across pages (a search, status filter, sort, or period change clears the selection); the dialog lists up to 100 WO. In both screens the button says "Setujui n WO" for 1–100 eligible WO of one category and "Tinjau persetujuan WO" otherwise; with 101 eligible WO selected in Purchase Draft, the button says "Tinjau persetujuan WO" and the dialog sends 100 and lists 1 above the limit. Both dialogs list the skipped selections with their reason. After approval, Recommendation keeps the whole selection for reports and planning; Purchase Draft removes the approved rows and keeps the failed rows and the rows that were not sent. | UI test (both screens) + logic test |
| AC25 | Only users with `candidate-approve` for the category see "Setujui n WO" and can confirm. Single approval through "Review" and "Detail" stays. For two successes and one failure, the toast says "2 disetujui, 1 gagal" and the failed row shows its message. A WO that changes while the dialog is open disables submit until the user reviews again. | UI test (both screens) + logic test (hook) |
| AC46 | In Purchase Draft, select 3 candidates and click "Cetak terpilih": the print lists those 3 rows only, with their totals. The panel has no separate "Pilih Approve" column. | UI test + logic test |
| AC47 | "Cetak / PDF" and "Cetak terpilih" of the candidate panel and the print buttons of the PO detail open `print-host.html` in a new tab with `noopener`, never a sized popup window, and the print dialog opens there. A blocked popup shows the host's blocked message. When the browser has no `BroadcastChannel` or `crypto.randomUUID`, a Purchase print opens nothing and shows "Browser tidak mendukung cetak. Perbarui browser lalu coba lagi." The Forecast RM print keeps its behavior, including its popup fallback. | logic test (print calls) + browser check |
| AC26 | Omitted flags, per endpoint. Financials on a DRAFT with `no_additional_charges = true`: only a new charge → 422 `PO_CHARGE_CHOICE_CONFLICT`, flag stays `true`; only new terms → saves, flag stays `true`. Replace on that DRAFT with a full payload that adds a charge and omits the flags → 422; the same full payload without a charge → saves, flag stays `true`. Amend on an ORDERED PO with `no_additional_charges = true` that adds a charge and omits the flags → 422. Financials with only `vat_exempt = true` on a DRAFT that has a stored `INPUT_VAT` charge → 422. Create with omitted flags → both `false`. | service + route test |
| AC27 | Given a DRAFT whose supplier became inactive, no warehouse, and no payment term, when submit runs, then one 422 `PO_INCOMPLETE` lists `supplier`, `destination_warehouse`, and `payment_terms`. | service test |
| AC28 | Given WO 100 and another PO holding 30, `item_extras[<slug>].wo_open_qty = 70` on the detail; the line editor shows "Catatan qty beda WO" for 80 and not for 70, and the checklist matches `completeness_missing` of the detail. | service test + UI test |
| AC29 | Given a flag-off publish, the detail has `published_without_approval = true` and the timeline row of the `APPROVED` change shows "Terbit tanpa approval". | service + UI test |
| AC30 | Given a line saved with `manual_reason`, then `GET /po/:slug` returns it in `item_extras`; after a candidate add-to-draft on the same draft, it is still stored and returned; the print shows it. | service + route test, print test |
| AC31 | Given a non-IDR DRAFT with a negotiated rate inside the valid bounds and no master snapshot, when it is submitted with the flag off, then it becomes `ORDERED` with `exchange_rate_history_id = null`. Given the same PO in `PENDING_APPROVAL`, when an eligible approver approves, then the same. | service test |
| AC32 | A new detail, list, approvals inbox, and save response parses with the `@erp/shared` schema of `main` before this change (old web build) and with the new one. | shared contract test |
| AC33 | A flag-only request is valid: financials with only `no_additional_charges = true` on a DRAFT without charges saves; amend with only `vat_exempt = true` on an ORDERED PO with `vat_exempt = false` and no `INPUT_VAT` charge saves and is not refused as "Tidak ada perubahan". The same flag-only request against a stored conflicting charge returns 422 `PO_CHARGE_CHOICE_CONFLICT`, not 400. Amend that sends only `vat_exempt = true` when it is already `true` stays 422 "Tidak ada perubahan pada PO". | service + route test |
| AC34 | Given an ORDERED PO with `vat_exempt = false` and no `INPUT_VAT` charge, when amend sets it `true` (with or without a price change), then the `AMENDED` change row and the activity log hold before `false` and after `true`, and the detail lists it in `amend_choice_changes`. | service test |
| AC35 | Given a DRAFT with items A and B where the detail lists B first and A has the lower id, when only A misses `manual_reason`, then the 422 names `items[<A slug>].manual_reason` and the form marks row A. | service + UI test |
| AC36 | Given a DRAFT line with a stored `manual_reason`, when the user opens the editor, changes only a field other than the reason (for example the PO notes), and saves, then the reason is still stored and returned in `item_extras`. | UI test + route test |
| AC37 | Bulk races, held-lock tests. Two bulk calls with overlapping WO ids: each WO gets one `APPROVED` transition and one change row; the other call reports `STALE_RM_WORK_ORDER` or `NOT_DRAFT` for it. Single-row approve against bulk on one WO: the same. Period finalize first, then bulk: the rows of that period report `RM_PERIOD_FINALIZED` and get no approval. Bulk first, then finalize: one approval and one change row, and the finalize may succeed. No deadlock, including two RMs whose forecast ids run opposite to their `rm_id` order. | race test |
| AC38 | Given a complete PO submitted in month M and still `PENDING_APPROVAL` after month M closes, when an eligible approver approves, then it becomes `ORDERED`; a DRAFT dated in M submitted after M closes returns 422. | service test |
| AC39 | Given a DRAFT line whose RM is deactivated after the draft, when submit runs, then 422 `PO_INCOMPLETE` lists `items[<slug>].rm`; the same for approve of a pending PO. | service test |
| AC40 | Given a DRAFT whose destination warehouse is moved to trash after the draft, when submit runs, then 422 `PO_INCOMPLETE` lists `destination_warehouse`; the same for approve of a pending PO. | service test |
| AC41 | Held-lock races against a LOCAL bulk call on one RM, one per BR18 writer kind: supplier update of `source` to IMPORT, supplier deactivation, supplier import chunk that changes `source`, and preferred-link change of the RM. If the writer takes `SUPPLIER_CATEGORY` first, the row reports `NOT_FOUND`; if the bulk call takes it first, the WO is approved under LOCAL and the writer commits after. Two bulk calls run together (shared lock). No deadlock. | race test |
| AC42 | Given a `PENDING_APPROVAL` PO to an FG warehouse whose RM lost its FG pair after submit, when an eligible approver approves, then 422 `PO_FG_DESTINATION_ITEM`; the PO stays `PENDING_APPROVAL` with no PO number and the approval row stays `PENDING`. | service test |
| AC43 | Held-lock races, no deadlock: a bulk call over WOs of two suppliers against a draft create, a draft replace, and a submit that share those suppliers and RMs; a submit of a PO of supplier B against a draft create of supplier A that share an RM and a warehouse (MANUAL line, `po/po.service.ts:940-950`); the same against a draft replace. Every call finishes; the later one sees the committed state. | race test |
| AC44 | Held-lock race: an FG soft delete against a submit, and against an approve, of a PO to an FG warehouse whose line RM pairs with that FG. If the delete commits first, 422 `PO_FG_DESTINATION_ITEM`; if the publish commits first, the PO is `ORDERED` and the delete then succeeds. | race test |
| AC45 | In the amend drawer of an ORDERED PO with `no_additional_charges = true`: adding a charge turns the switch off and the payload sends the charge and `no_additional_charges = false`; turning only the "Non-PPN" switch on enables save and sends only `vat_exempt = true`; an unchanged switch is not sent. | UI test + logic test (converter) |
| AC12 | Given an approved WO of 100 and another active PO holding 30, when a line of 70 without a reason is submitted, then the gate passes. | service test |
| AC8 | Given a Role with `order` but not `amend`, when it calls amend, then 403. | route test |
| AC11 | Given a `PARTIALLY_RECEIVED` PO and a Role with the amend key, when it amends the price of an open line, then it succeeds. | route test |
| AC9 | The PO detail and the print show the manual-quantity reason for each line that has one. | UI test + visual |
| AC10 | The submit dialog shows the completeness checklist; "Terbitkan PO" is disabled while an item is missing. | UI test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test |
|---|---|---|---|---|---|
| AB1 | Cross-scope bulk | Send a WO of another category in a bulk call | That row `FAILED` with `NOT_FOUND`, the same as a missing id; no change to it. HTTP 403 only without the route key. | S05, BR2 | bulk service test |
| AB2 | Oversized bulk | Send 10 000 rows | 400 from the schema (max 100) | H02, S22 | route test |
| AB3 | Incomplete publish | Call submit by API, bypassing the UI checklist | 422 `PO_INCOMPLETE` | BR5 | route test |
| AB4 | Quantity padding or split | On a line with a WO allocation, save a quantity that differs from the open WO quantity without a reason, then submit or approve | The draft saves; submit and approve return 422 `PO_INCOMPLETE`. A `MANUAL` line keeps today's rule | BR6 | service test |
| AB5 | Amend with old key | A Role with only `order` amends a published PO | 403 | BR7 | route test |
| AB6 | Self publish without control | With the flag off, the submitter publishes alone | Allowed by design; the gate, the reason rules, the timeline, and the activity log are the controls | BR3 | accepted risk (see SOP decisions) |
| AB8 | Stale or forged selection | Keep a selection while another user approves or corrects a WO, or send a hand-made bulk body | The dialog blocks a changed WO; the server checks `expected_version` per row and returns `STALE_RM_WORK_ORDER` or `NOT_DRAFT`. The selection is UX only | BR2, S05 | logic test (hook) + existing bulk service test |
| AB7 | Double submit | Two submits at the same time with the flag off | Same key: one effect, both get the first result. Different keys: one `ORDERED`, the other 409 `PURCHASE_ORDER_INVALID_STATUS` (status is checked before version) | S11, D12, D14 | race test (AC16) |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| S14 (SoD) | With the flag off, the PO has no second person (user decision 2026-10-28). Controls: a dedicated permission key `purchase:po:<category>:publish` (BR16), the completeness gate (BR5), required reasons for quantity and price differences (BR6, existing override rule), and the `SUBMITTED` + `APPROVED` history rows with `auto_published`. No separate reason at publish (user decision 2026-10-28): the other reasons and the history already record it. | Same Position approved WO and PO; the WO approval is the decision. An admin can revoke `publish` without revoking `order`. |
| D12 | Submit and approve return 409 `PURCHASE_ORDER_INVALID_STATUS` on a wrong status, not 422. | Rule D12; both paths are rewritten here. The web app shows the message; it does not branch on 422 for this case. |
| H06 | Additive response fields and a new bulk endpoint. Two request changes are breaking: `idempotency_key` is required on submit and approve, and amend needs the new permission key `purchase:po:<category>:amend`. | An old web build can read and save drafts, but cannot submit or approve (400). API and web deploy together (BR15). |
| D11 | No delete change. | — |
| S11 | Submit and approve get an `idempotency_key`, because both can publish a PO (a document with a number). Storage: a new `PurchaseOrderDecisionRequest` table, unique on scope + key, with `apps/api/src/lib/idempotency.ts`. | Replay after a lost response must return the first result, not a version conflict. |
| D14 | One lock order for every WO allocation writer on an existing PO: PO row → WO rows `FOR UPDATE` in id order (BR12). Draft create is the exception: the new PO row is invisible to other transactions until commit, so no one can wait on it; it locks the WO rows first (`po/po.service.ts:1409`), then inserts the PO (`:1464`). It holds no other PO lock, so it cannot form a cycle. Global order: PO row with its supplier → RM rows (id) → destination warehouse → paired FG rows (id) → period rows `FOR SHARE` (`rm_id`, the order of period finalize and reopen) → WO rows (id). Every writer takes a subset in this order. Publish: PO → RM → warehouse → FG → WO. Bulk WO approval: RM → period → WO, the single-row order, with no supplier lock ([flow.md](flow.md#bulk-wo-approval)). Draft create and replace lock only the draft's own supplier, not the other suppliers of the RMs; they read those under `SUPPLIER_CATEGORY` shared (2026-10-29: the old other-supplier lock let create and replace deadlock, AC43, L061). The advisory lock `SUPPLIER_CATEGORY` is always the first statement of its transaction, before any row lock, so it forms no cycle (BR18). | A fixed order prevents deadlocks; the WO lock makes the gate's reserved quantity stable until commit. |
| T08 | The decision idempotency scope includes the actor id. | New table, so no migration cost; the receipt FU2 decision (per PO, not per actor) stays for receipts only. |
| S05 | Out-of-scope bulk rows return `NOT_FOUND`, the same code and message as a missing id. | A caller cannot tell that a WO of another category exists. |
| D13 | BR11 has a deferred constraint trigger in addition to the service check ([data.md](data.md)). | The invariant spans two tables, so a `CHECK` cannot hold it. |
| D09 | Bulk approval is set-based: one locked read per table, one `UPDATE … FROM unnest`, one `createMany` ([flow.md](flow.md#bulk-wo-approval)). Max 100 rows, in the request, no queue. | No query per row; 100 rows fit one request. |
| FU10, DS-F01 | One selection column per screen. Purchase Draft drops the `enableBulkApprove` column and uses the `DataTable` multi-select column, like Recommendation. The confirmation dialog is shared by both screens. | Two checkbox columns on one table confuse the user; one dialog keeps one approval rule. |
| - (list mode) | No new list screen; both lists keep their mode. Purchase Draft selection works across pages because the bucket loads at once. | The panel already pages on the client. |
| - (print, L057) | Every Purchase print goes through the noopener print host. The helper moves from `features/forecast/components/print-host.ts` to `apps/web/src/lib/` and takes an HTML loader; the table report print wraps it. | Second use of the host moves it to the shared place (`AGENTS.md` → Coding guidelines 3). One print behavior: a new tab, and the print dialog opens there. The HTML path has no popup fallback, so a Purchase print never pauses the ERP tab (L057); the table report path keeps its fallback to avoid a Forecast RM change. |
| - (config) | `PURCHASE_PO_APPROVAL_ENABLED` in `src/config/env.ts` (envalid `bool`, default `true`) and `.env.example`. | User decision: deploy-time switch. |
| - (data migration) | Permission migration is SQL on `Role.permissions`, idempotent (`array_append` only when absent). | Existing Roles keep the amend ability. |

## Decisions

User decisions 2026-10-28, from the design questions and review r1–r2:

- BR8: every Role with `order` gets `amend` in the migration.
- Charges and VAT are explicit choices: "Tanpa biaya tambahan" and "Non-PPN" flags on `PurchaseOrder`.
- BR10: the header delivery date is required at submit.
- BR2: bulk approval continues per row; it is not all-or-nothing.
- BR6: the reason is required whenever the line quantity differs from the open WO quantity.

User decisions 2026-11-04 (hotfix `hotfix/po-draft-date-optional-fields`):

- BR5, BR10: until further notice, the gate does not list `expected_delivery_date`, `payment_terms`, `charges`, or `vat`.
  The checks stay in `completeness.utils.ts` (`TEMPORARILY_OPTIONAL_KEYS`). Terms that are given must still equal the supplier payable.
- The submit dialog hides those four checklist rows unless the server lists the key.
- The closed-month PO date rule is off at draft save and at submit (round 2, same day).
- Round 2 also makes `manual_reason`, `override_reason`, and an unset `destination_warehouse` optional at draft
  save and in the gate. A warehouse in trash or without a destination kind is still refused.
- Quantity amend on an open PO (`ORDERED`, `PARTIALLY_RECEIVED`): the amend drawer can change a line quantity.
  The quantity cannot go below cancelled + received + Incoming. A cut lowers `manual_qty` first, then the PO
  allocations from the newest Work Order. The Work Order rows never change. Terms follow the amend price rule.
  Contract: `apps/api/docs/application/purchase/po/frontend-integration.md` → Quantity amend.
- BR16: publishing with the flag off needs a new `publish` key; the migration grants it to `order` holders; no separate reason.

User decisions 2026-11-06 (plan [`2026-11-06-po-wo-qty-gap`](../../../plans/2026-11-06-po-wo-qty-gap.md)), implemented:

- A draft line can order less than its Work Order allocation. The PO form no longer shows "Qty Pesan tidak
  boleh lebih kecil dari total alokasi Work Order". On save, the form cuts the line allocations down to
  `ordered_qty`, newest Work Order first, and drops an allocation that reaches 0 (`toPurchaseOrderRequest`).
  The form shows the hint "Alokasi Work Order dipotong menjadi <qty>. Sisa Work Order tetap terbuka."
- The PO keeps its own quantity and the Work Order rows never change, so the change log stays clear. The rest of
  the Work Order stays open and appears again as a PO candidate. BR6 still asks for `manual_reason` (optional
  since 2026-11-04).
- The server rule `ordered_qty = Σ allocated + manual_qty` and BR1 (an allocation cannot pass its Work Order) stay.
- Forecast RM marks the gap on the Open PO cell: [`../../forecast/README.md`](../../forecast/README.md) → Decisions.
- Fix: the create and replace routes no longer require `destination_warehouse_slug`. The 2026-11-04 round 2
  made it optional in the service, the web form, and `@erp/shared`, but `po.route.ts` still refused it (400).

User decisions 2026-11-13 (plan [`2026-11-13-wo-bulk-approve-selection`](../../../plans/2026-11-13-wo-bulk-approve-selection.md)), implemented:

- Bulk WO approval returns in Recommendation and Purchase Draft. This reverses commit `a1c90231` of 2026-11-10;
  the user confirmed the owner of that decision approved it.
- Purchase Draft gets one shared selection column with "Cetak terpilih", "Setujui n WO", and "Batal pilih".
- The Purchase Draft selection works across pages.
- Recommendation restores the behavior of commit `74ee3a29`: the category choice, the list of WO, the skipped
  rows, and the version check before the call.
- Every Purchase print (candidates and PO document) opens in a new tab through the print host, like Forecast RM.
  Term document files keep their current open behavior.

## Open questions

None.

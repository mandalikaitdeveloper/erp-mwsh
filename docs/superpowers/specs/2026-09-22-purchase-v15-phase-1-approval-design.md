# Purchase V1.5 Phase 1 — Core Approval, Correction & Warehouse

**Date:** 22 September 2026
**Status:** Design approved in conversation; pending written-spec review
**Branch:** `feature/purchase-v15-phase1`
**Tracking:** [Trello — Purchase V1.5 Phase 0/1](https://trello.com/c/hIueWbWS/40-purchase-v15phase-0-contract-freeze-impact-analysis)
**References:** `docs/App/purchase/Purchase_Module_V1.5_Adjustment_Plan.md` §10 Phase 1,
`docs/superpowers/specs/2026-09-22-purchase-v15-phase-0-contract-freeze-design.md`

## 1. Starting state — what Phase 0 already shipped

PR #49 merged more of Phase 1 than its plan checkboxes suggest. Verified by
inspection of the current branch:

| Already implemented | Evidence |
| --- | --- |
| `PENDING_APPROVAL` status | `apps/api/prisma/schema.prisma:36` |
| `PurchaseApproval` / `PurchaseApprovalCorrection` models + enums | `schema.prisma:43,49,56,1010,1031` |
| `destination_warehouse_id` + index | `schema.prisma:854,879,889` |
| `manual_reason` | `schema.prisma:911` |
| Category approve permissions | `packages/shared/src/rbac/permissions.ts` |
| Shared approval request/response schemas | `packages/shared/src/purchase/approval/approval.schema.ts` |
| `submit` / `approve` / `request-correction` service + routes | `po.service.ts:2263,2270,2292`, `po.route.ts:108-110` |
| Separation of duties on approve | `po.service.ts:2283` |
| FE transport for the three actions | `po.service.ts:83,90,94`, `use.po.ts:283,290,294` |

**Therefore Phase 1's remaining work is:** move PO-number issuance from submit
to approve, expose approval history on the PO detail, add a dedicated
cross-category approval inbox endpoint, and build the frontend that Phase 0
left entirely unbuilt.

**The Phase 1 database gate is a verified no-change.** No Prisma migration is
required; the models merged in PR #49 already cover every Phase 1 need.

## 2. Contradiction resolved — number issues at approve

`Adjustment_Plan.md` D-03 ("Nomor PO hanya diterbitkan ketika approval
berhasil") and DoD §12 ("PO number hanya terbit setelah approval") conflict
with Phase 0 spec §2.2 and the merged code, which issue the number at submit.

**Decision: the business document wins.** The number is issued at approve.

Consequence accepted: while `PENDING_APPROVAL`, a PO has no number. The reason
this matters operationally is the inverse — issuing at submit burns a document
sequence number on every submit that is later corrected and abandoned, leaving
permanent gaps in the PO number series with no auditable record of what
consumed them.

Phase 0 spec §2.2 is superseded by this section for the numbering rule only.
Every other Phase 0 contract clause stands unchanged.

## 3. Backend & shared contract

### 3.1 Number issuance moves submit → approve

- `transitionDraftPurchaseOrder` (`po.service.ts:2073`) stops calling
  `lockPurchaseDocumentSequence` when `targetStatus === "PENDING_APPROVAL"`.
  `po_number` stays `null` through submit and through every resubmit.
- `approvePurchaseOrder` (`po.service.ts:2270`) issues the number inside its
  existing transaction, after `lockPurchaseOrder`, preserving the deterministic
  lock order:
  ```
  periodKey = formatPeriodKey(po.po_date)
  seq       = await lockPurchaseDocumentSequence(tx, "PO", periodKey)
  po_number = formatPurchaseDocumentNumber("PO", periodKey, seq)
  ```
- The number is issued exactly once, at the first successful approve, and is
  immutable afterwards.
- `SubmittedAfterSchema` (`po.service.ts:891`) and the shared `SUBMITTED`
  timeline variant (`po.schema.ts:302-305`) drop `po_number` from `after`. This
  is a breaking `@erp/shared` change, handled at the shared-schema gate before
  either track forks.
- `orderPurchaseOrder` (`po.service.ts:2256`) is dead — no route reaches it —
  and is deleted. Its ~12 tests in `po.service.test.ts` are redirected to the
  submit → approve path with a different approving actor.

### 3.2 Approval history on the PO detail

- `ResponsePurchaseOrderSchema` gains
  `approvals: z.array(ResponsePurchaseApprovalSchema).optional()` — a
  detail-only field alongside `items` / `receipts` / `timeline` / `charges` /
  `payment_terms`.
- No new schema is authored; `ResponsePurchaseApprovalSchema` already exists in
  `packages/shared/src/purchase/approval/approval.schema.ts` and already carries
  its `corrections` array.
- `resolveDetail` hydrates `purchaseApproval` with its `corrections`, ordered
  `submission_no asc`. The list endpoint omits the field, so its aggregate-only
  SQL is untouched.
- No separate approval-history endpoint. History is part of the PO it belongs
  to.

### 3.3 Approval inbox endpoint

`GET /purchase/po/approvals`, registered **before** `/:slug` so the literal
segment is not swallowed by the slug param.

- Guard: `requireAnyPerm(purchase.fragranceApprove, purchase.importApprove,
  purchase.localApprove)` — the endpoint is scoped on `approve`, not `read`.
- Validation: `validate("query", QueryPurchaseOrderApprovalSchema, 400)`.
- Service scoping reuses the existing helpers:
  `purchaseOrderCategoriesForAction(actor, "approve")` +
  `supplierCategoryWhere(...)`.
- `where`: `status: "PENDING_APPROVAL"`, restricted to the actor's approve-scoped
  categories, excluding POs whose `PENDING` approval has
  `submitted_by = actorEmail` (separation of duties, enforced at the query, not
  only at the decision).
- Response: the existing list shape plus
  `pending_submission: { submitted_by, submitted_at, submission_no } | null`.

New shared schema `QueryPurchaseOrderApprovalSchema`:

| Field | Type |
| --- | --- |
| `search` | optional string, trimmed, max 100 |
| `category` | optional `PurchaseOrderCategory`, further validated against the actor's approve scope |
| `page` | `zQueryNumber` → positive int, default 1 |
| `take` | `zQueryNumber` → positive int max 100, default 25 |
| `sort_by` | `"submitted_at" \| "po_date" \| "total_amount"`, default `submitted_at` |
| `sort_order` | `"asc" \| "desc"`, default `desc` |

There is no `status` field — the endpoint serves `PENDING_APPROVAL` only.

**Sorting note.** Prisma cannot `orderBy` a field on a to-many relation, and
`approvals` is to-many, so `sort_by: "submitted_at"` is implemented as an order
on `purchase_order.updated_at`. While a PO is `PENDING_APPROVAL` its
`updated_at` was written by the submit transition itself, so the two timestamps
are the same instant. The wire contract keeps the domain name; only the
implementation reads a different column.

**Why a dedicated endpoint rather than `GET /purchase/po?status=PENDING_APPROVAL`:**
`listPurchaseOrders` scopes on the `read` permission
(`po.service.ts:1333`). Reusing it would show approvers a queue containing POs
they cannot act on, and would show non-approvers the queue at all — the
"BE wired, FE-only gating" failure that `rbac-permissions` Checklist B forbids.

### 3.4 Backend files touched

- `packages/shared/src/purchase/po/po.schema.ts`
- `apps/api/src/modules/application/purchase/po/po.service.ts`
- `apps/api/src/modules/application/purchase/po/po.controller.ts`
- `apps/api/src/modules/application/purchase/po/po.route.ts`

No Prisma schema or migration change.

## 4. Frontend

### 4.1 PO number label — one helper, no scattered fallbacks

Moving issuance to approve makes the existing
`po.po_number ?? "Draft"` fallback lie: a `PENDING_APPROVAL` PO is not a draft.
The fallback appears in five places (`po-detail.tsx:33,115`,
`po-list-table.tsx:41`, `po-list-card.tsx:22`, `po-print.ts:30`,
`po-subform-drawer.tsx:144`).

New `features/purchase/po/po-number-label.ts`:

```ts
export function purchaseOrderNumberLabel(
  po: Pick<ResponsePurchaseOrderDTO, "po_number" | "status" | "slug">,
): string
```

- `po_number` present → that number.
- `status === "PENDING_APPROVAL"` → `"Menunggu Approval"`.
- otherwise → `"Draft"` (or `` `Draft ${slug}` `` where the call site already
  used that form).

All five call sites route through the helper. Nothing else in those files
changes.

### 4.2 Status badge

`po-status-badge.tsx` gains a `PENDING_APPROVAL` entry in `STATUS_STYLES` and
`STATUS_LABELS` — label `"Menunggu Approval"`, amber/warning tone, visually
distinct from neutral `DRAFT` and success `ORDERED`.

### 4.3 Draft action relabelled: `order-dialog.tsx` → `submit-dialog.tsx`

The dialog is titled "Terbitkan PO" / "Terbitkan draft PO ini dan beri nomor
resmi" but calls `submit`. After §3.1 the label is wrong twice over — no number
is issued. Renamed to `submit-dialog.tsx`, titled "Ajukan Approval",
described "Ajukan draft PO ini ke Kepala Purchasing. Nomor PO terbit setelah
approval." Request body stays `{ expected_version }`.

The submit control is disabled with a visible reason when
`destination_warehouse` is null: "Pilih gudang tujuan sebelum mengajukan
approval." The backend already rejects this; the disabled state is UX, not a
gate.

### 4.4 Approver dialogs

`features/purchase/po/components/actions/approve-dialog.tsx` — confirmation
with a summary (supplier, total, item count), body `{ expected_version }`, uses
`approve` from `useActionPurchaseOrder()` and `use-conflict-reload.ts` for 409.
On success the toast shows the newly issued PO number from the response; this
is where the user sees the number for the first time.

`features/purchase/po/components/actions/request-correction-dialog.tsx` —
mandatory `reason` textarea plus an optional "Saran perbaikan" section that
appends `corrections[]` rows (`scope`, `target_id?`, `field?`,
`previous_value?`, `suggested_value?`, `reason?`). Validation runs against
`RequestPurchaseOrderCorrectionSchema` imported directly from `@erp/shared` —
no FE mirror.

### 4.5 Read-only detail while PENDING_APPROVAL

`po-detail.tsx` currently derives only `const editable = po.status === "DRAFT"`.
It gains:

- `const pendingApproval = po.status === "PENDING_APPROVAL";`
- Approve / Minta Koreksi controls rendered only when `pendingApproval`, each
  wrapped in `<Can perm={poPermission(po.category, "approve")}>`;
- a read-only banner while `pendingApproval`: "PO sedang menunggu approval.
  Tidak dapat diubah.";
- the submit control rendered only when `editable`.

**Separation of duties is not hidden client-side.** If the viewer is the
submitter, the Approve control still renders and the backend returns 403. Hiding
it would require comparing the viewer's email to `submitted_by` in the client,
which puts an authorization decision in the frontend — exactly what
`rbac-permissions` treats as UX-only territory. The backend check at
`po.service.ts:2283` remains the boundary.

### 4.6 Approval & correction history panel

New `features/purchase/po/components/po-approval-history.tsx`, fed by the
detail-only `approvals` field from §3.2. Per submission it renders
`#submission_no`, `po_version`, submitter and timestamp, decision
(PENDING / APPROVED / CORRECTION_REQUESTED), decider and timestamp, `reason`,
then the correction rows with their OPEN / ADDRESSED status. Append-only,
read-only, no actions.

### 4.7 Indonesian timeline labels

`po-timeline.tsx` renders `entry.type` raw. It gains a label map: SUBMITTED →
"Diajukan approval", APPROVED → "Disetujui", CORRECTION_REQUESTED → "Diminta
koreksi", ORDERED → "Diterbitkan", AMENDED → "Diubah", REMAINDER_CANCELLED →
"Sisa dibatalkan", PAYMENT_TERMS_AMENDED → "Termin diubah",
PAYMENT_TERM_PAID → "Termin dibayar". The `SUBMITTED` renderer must stop
reading `after.po_number`, which §3.1 removes.

### 4.8 Approval inbox route

`apps/web/src/app/(application)/purchase/approval/index.tsx`:

- `beforeLoad`: `requirePermission(context.store, [fragranceApprove,
  importApprove, localApprove])` (any-of), via a new
  `anyPurchaseApprovePermission()` helper in `po-permissions.ts`.
- `validateSearch`: `normalizePurchaseOrderApprovalSearch`, parsing through
  `QueryPurchaseOrderApprovalSchema` with defaults
  `{ page: 1, take: 25, sort_by: "submitted_at", sort_order: "desc" }`.
- `loader`: `poQueries.approvals(deps.search)` — new query key
  `purchasePoKeys.approvals(query)` and new `poService.listApprovals(query)`
  hitting `GET /purchase/po/approvals`.
- Page: one cross-category table with columns Kategori, Supplier, Tanggal PO,
  Total, Diajukan oleh, Diajukan pada (the last two from `pending_submission`).
  Filters: search, optional category (limited to the actor's approve scope),
  pagination. No status filter.
- A row navigates to the PO detail, where the Approve / Minta Koreksi actions
  live. No bulk actions.

### 4.9 Sidebar

`apps/web/src/components/layout/sidebar.config.ts` gains an "Approval PO" entry
in the Purchase group with `perm:` set to the array of the three approve keys
(any-of). Users holding none of them do not see the entry; an empty branch is
pruned automatically.

### 4.10 Frontend files touched

New: `po-number-label.ts`, `components/actions/approve-dialog.tsx`,
`components/actions/request-correction-dialog.tsx`,
`components/po-approval-history.tsx`, the inbox page component under
`features/purchase/po/components/`, and
`app/(application)/purchase/approval/index.tsx`.

Modified: `po.service.ts`, `po.queries.ts`, `use.po.ts`, `po-permissions.ts`,
`po-status-badge.tsx`, `po-timeline.tsx`, `po-detail.tsx`,
`order-dialog.tsx` (renamed to `submit-dialog.tsx`), `po-list-table.tsx`,
`po-list-card.tsx`, `po-print.ts`, `po-subform-drawer.tsx`,
`sidebar.config.ts`.

## 5. Testing

### 5.1 Backend (TDD mandatory — RED → GREEN → REFACTOR)

| # | Scenario | Expected |
| --- | --- | --- |
| 1 | Submit a draft | `po_number` is `null`, status `PENDING_APPROVAL` |
| 2 | Approve a pending PO | `po_number` issued, status `ORDERED` |
| 3 | Submit → correction → resubmit → approve | exactly one number, issued at approve |
| 4 | Correction then draft delete | no gap in the PO document sequence |
| 5 | `SUBMITTED` timeline entry | `after` carries no `po_number` |
| 6 | `GET /purchase/po/approvals` without token | 401 |
| 7 | Same endpoint, token with `is_system: false` and no approve key | 403 |
| 8 | Inbox as an approver who also submitted one of the POs | own submission absent |
| 9 | Inbox for an actor holding only `fragranceApprove` | no import/local rows |
| 10 | PO detail response | `approvals` present, ordered `submission_no asc` |
| 11 | PO list response | `approvals` absent |

Every 403 fixture is minted with `is_system: false` — an `is_system: true`
claim bypasses `requirePerm` and would make the assertion vacuous.

### 5.2 Frontend (per `docs/conventions/testing-policy.md`)

Required tests: `purchaseOrderNumberLabel` (all three branches),
`normalizePurchaseOrderApprovalSearch`, `poService.listApprovals` (URL shape and
response parsing), and the approval-list hook.

Dialogs, the inbox table, the history panel, the badge, and the timeline labels
are presentation; they are verified in the browser (loading, error, empty,
responsive, keyboard/focus, contrast) with recorded visual evidence, without
mandatory component unit tests.

## 6. Execution order

1. Shared schema gate — `po.schema.ts` (`approvals` field, `SUBMITTED` variant,
   `QueryPurchaseOrderApprovalSchema`) committed first. Database gate: verified
   no-change, recorded.
2. Backend and frontend tracks fork in parallel from that commit.
3. Integration, security/code review, fresh gates, PR.

## 7. Out of scope

Everything in `Adjustment_Plan.md` Phase 2 and later: payment-term unpay,
delivery discrepancy report, deleted-draft audit snapshot, the broader
stale-version error normalization sweep, and the Phase 3 receipt-payload
warehouse removal. Phase 1 touches receipts only insofar as existing behavior
must not break.

## 8. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | `QueryPurchaseOrderApprovalSchema` and the `approvals` field are authored in `packages/shared/src/purchase/po/po.schema.ts`; the BE module schema file only re-exports. No `z.object` is added under `apps/api`. |
| Schema 4-pair + Iron Law (R005) | Yes | Only `Query*`/`Response*` pairs are touched. No derived `RequestCreate*`/`RequestUpdate*` export is introduced; the inbox query is a first-class `Query…Schema` + DTO pair. |
| Mutation handler logActivity (R002) | Yes | The inbox endpoint is a GET and needs none. `approve` / `submit` / `request-correction` already call `logActivity`; §3.1 changes only the number-issuance step inside `approvePurchaseOrder` and leaves the existing activity call in place. |
| ≥2 mutations → $transaction (R003) | Yes | The sequence lock and the `po_number` write join `approvePurchaseOrder`'s existing `prisma.$transaction`, after `lockPurchaseOrder`, preserving deterministic lock ordering. |
| Single mutation try/catch (R007) | Yes | No new standalone `update`/`delete`/`upsert` is added; all writes run inside the existing guarded transaction with its current P2025/P2002 mapping. |
| ApiResponse not c.json (R004) | Yes | The new inbox controller returns `sendSuccess(c, data, 200)`, matching the existing PO list handler. |
| Route default export (R006) | Yes | `po.route.ts` keeps its single `export default` Hono instance; the new route is registered on it, before `/:slug`. |
| DB-isolation — only service touches prisma (D1) | Yes | All Prisma access for the inbox and for detail hydration stays in `po.service.ts`; the controller receives typed DTOs. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Changes stay within `modules/application/purchase/po/{schema,service,controller,route}.ts`; direction remains route → controller → service → schema. No new cross-feature service import, no new `lib` → `modules` edge, no new file. |
| Index design (backend-database) | Yes | No new column is introduced, so no new index is required. The inbox filters POs on `status` and excludes own submissions through a correlated `approvals: { none: { decision: PENDING, submitted_by } }`, which resolves per `purchase_order_id` on the existing `@@index([purchase_order_id, created_at])` (`schema.prisma:1026`); the `@@unique([purchase_order_id, submission_no])` covers detail hydration. Ordering uses `purchase_order.updated_at`, not a relation field. |
| Raw SQL safety (backend-service §B) | Yes | The inbox uses Prisma query builder, not raw SQL. `lockPurchaseDocumentSequence` is existing parametrized code and is reused unchanged. |
| HTTP status codes (backend-controller-routes) | Yes | Inbox 200 on read, 400 on query validation, 401 unauthenticated, 403 without an approve key. Approve keeps 200 / 409 (`STALE_PURCHASE_ORDER_VERSION`) / 403 (separation of duties). |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | New service/controller code is typed from the shared DTOs; the transaction client is `Prisma.TransactionClient`. No `any`, no `as any`, no `Record<string, any>`. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | Yes | `QueryPurchaseOrderApprovalSchema` uses `zQueryNumber` piped into int constraints for `page`/`take`, mirroring `QueryPurchaseOrderSchema`. No `z.coerce.*` anywhere. |
| Testing — unit + integration (backend-testing) | Yes | §5.1 rows 1-5 and 10-11 are service unit tests; rows 6-9 are route integration tests via `app.request`, with `is_system: false` 403 fixtures. |
| Import pipeline (backend-import-pipeline) | N/A | Phase 1 adds no BullMQ job, Redis lock, or bulk import path. |
| Export CSV (backend-export-csv) | N/A | Phase 1 adds no export endpoint. The approval inbox is a paginated read only. |

## 9. Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | Every new component and helper types its props and payloads from shared DTOs (`ResponsePurchaseOrderDTO`, `RequestPurchaseOrderCorrectionDTO`). Correction form controls use `Control<FormType>` from react-hook-form, not an `any` escape. |
| Return type `unknown` — use specific DTO (F006) | Yes | `purchaseOrderNumberLabel` returns `string`; `poService.listApprovals` returns the paginated approval-list DTO; `normalizePurchaseOrderApprovalSearch` returns the query DTO. No exported signature returns `unknown`. |
| Mutation-hook naming (F002) | Yes | The existing `useActionPurchaseOrder` already owns `approve` / `requestCorrection` / `submit`. The new inbox hook is read-only (`useQuery`) and is named accordingly; no bare `use[X]` wraps a `useMutation`. |
| Component ≤400 lines (F003, advisory) | Yes (advisory) | The inbox page, the two dialogs, and the history panel are separate files; `po-detail.tsx` gains only derived flags, a banner, and two gated controls. The plan must re-check `po-detail.tsx`'s line count after the edit and split if it crosses 400. |
| useMutation explicit generic (F004) | Yes | No new `useMutation` is added — `approve` and `requestCorrection` already carry `<ResponsePurchaseOrderDTO, ApiClientError, …>` generics in `use.po.ts`. Both dialogs consume those existing mutations. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | The correction dialog validates against `RequestPurchaseOrderCorrectionSchema` and the inbox route against `QueryPurchaseOrderApprovalSchema`, both imported from `@erp/shared`. No local `z.object` for any wire contract. Label maps (status, timeline) are UI constants, which the rule explicitly permits. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | Yes | `normalizePurchaseOrderApprovalSearch` parses URL strings through the shared `zQueryNumber`-based schema. Dialog bodies carry `expected_version` as an already-numeric value from the loaded DTO. No coercion is introduced. |
| No cross-feature .service.ts import (FS1) | Yes | All new code lives in `features/purchase/po/`. The inbox calls `features/purchase/po/po.service.ts`; nothing imports another feature's service. |
| Layer direction (FL1-FL3) | Yes | New flow is schema (shared) → `po.service.ts` → `po.queries.ts` → hook → inbox component. `po-number-label.ts` is a leaf helper importing only the shared DTO type. |
| Leaf-prefix naming (FN1) | Yes | New filenames — `po-number-label.ts`, `approve-dialog.tsx`, `request-correction-dialog.tsx`, `po-approval-history.tsx`, `submit-dialog.tsx` — use no dotted compound repeating an ancestor folder. |

## 10. Exit criteria (from `Adjustment_Plan.md` Phase 1)

- Staff Purchase can create → submit; the PO has no number while pending.
- A Kepala Purchasing with the matching category `approve` key can approve from
  a cross-category inbox, and the number is issued at that moment.
- Request Correction with a mandatory reason returns the PO to `DRAFT`; optional
  structured suggestions are recorded.
- Staff can edit and resubmit; open corrections become `ADDRESSED`.
- Every submission attempt is visible and immutable in the approval history
  panel.
- The PO is read-only in the UI while `PENDING_APPROVAL`.
- The warehouse remains required before submit and immutable after `ORDERED`
  (already enforced; Phase 1 does not regress it).

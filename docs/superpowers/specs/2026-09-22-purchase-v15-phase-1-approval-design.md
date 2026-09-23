# Purchase V1.5 Phase 1 — Core Approval, Correction & Warehouse

**Date:** 22 September 2026 (revised 23 September 2026)
**Status:** Design approved and implemented; verification evidence recorded in the Phase 1 plan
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
| `submit` / `approve` / `request-correction` service + routes | `po.service.ts:2262,2269,2288`, `po.route.ts:108-110` |
| Separation of duties on approve (submitter only) | `po.service.ts:2282` |
| FE transport for the three actions | `po.service.ts:83,90,94`, `use.po.ts:282,289,294` |

**Therefore Phase 1's remaining work is:** move PO-number issuance from submit
to approve, widen separation of duties to the creator, expose approval history
on the PO detail, add a dedicated cross-category approval inbox endpoint, and
build the frontend that Phase 0 left entirely unbuilt.

**The Phase 1 database gate is reopened for index verification.** The models
merged in PR #49 cover the data shape, but the new inbox adds `where` and
`orderBy` paths that must satisfy `backend-database`: `PurchaseOrder.status`,
`PurchaseOrder.updated_at`, `PurchaseOrder.created_by`, and the pending
approval exclusion (`purchase_order_id`, `decision`, `submitted_by`). Task 1
must run the bounded query plans and either record a justified no-change result
or add only the indexes required by the evidence. A no-change conclusion must
not be assumed from the absence of new columns.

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

Phase 0 spec §2.2 is superseded by this section **for the numbering rule only**.
Every other Phase 0 contract clause stands unchanged.

## 3. Backend & shared contract

### 3.1 Number issuance moves submit → approve

- `transitionDraftPurchaseOrder` (`po.service.ts:2073`) stops calling
  `lockPurchaseDocumentSequence` when `targetStatus === "PENDING_APPROVAL"`.
  `po_number` stays `null` through submit and through every resubmit.
- `approvePurchaseOrder` (`po.service.ts:2269`) issues the number inside its
  existing transaction, after `lockPurchaseOrder`, preserving the deterministic
  lock order (po → supplier → sequence):
  ```
  periodKey = formatPeriodKey(po.po_date)
  seq       = await lockPurchaseDocumentSequence(tx, "PO", periodKey)
  po_number = formatPurchaseDocumentNumber("PO", periodKey, seq)
  ```
- The number is issued exactly once, at the first successful approve, and is
  immutable afterwards.
- `orderPurchaseOrder` (`po.service.ts:2255`) is dead — no route reaches it —
  and is deleted. Its ~12 tests in `po.service.test.ts` are redirected to the
  submit → approve path with a different approving actor.

### 3.2 Timeline payload corrections (shared, breaking)

Both changes are breaking `@erp/shared` edits and land at the shared-schema
gate before either track forks.

- **`SUBMITTED` variant** (`po.schema.ts:302-305`): `after` drops `po_number`.
  After §3.1 there is no number to report at submit.
  `SubmittedAfterSchema` (`po.service.ts:891`) follows.
- **`APPROVED` variant** (`po.schema.ts:307-310`): `after.po_number` is
  `z.string()`, which today accepts the `po.po_number ?? ""` the service writes
  (`po.service.ts:2283`). That fallback is unreachable only because the number
  always pre-exists at approve time; after §3.1 it becomes the normal path for
  any bug in issuance. The service must emit the **newly issued** number, and
  the schema tightens from `z.string()` to `z.string().min(1)` so an empty
  string fails the contract instead of being recorded as history.
- **`ORDERED` variant** (`po.schema.ts:315-329`): its `DRAFT → ORDERED`
  transition is only ever written by `orderPurchaseOrder`, which §3.1 deletes.
  The variant is removed from the union together with its writer. Existing rows
  are not a concern — Purchase transactional data may be reset (Phase 0 §8) —
  but the plan must confirm no seeded fixture emits it before the removal lands.

### 3.3 Separation of duties widened to the creator

Phase 0 §3 is explicit: "the user who created **or** submitted a PO may not
approve that same PO." The merged code checks only
`approval.submitted_by === actorEmail` (`po.service.ts:2282`), so a Kepala
Purchasing who **created** a draft that a colleague submitted could approve it.

`approvePurchaseOrder` gains the second arm:

```
const actor = actorEmail.toLowerCase();
if (approval.submitted_by.toLowerCase() === actor) throw ForbiddenError(...)
if (po.created_by.toLowerCase()         === actor) throw ForbiddenError(...)
```

The existing error message — "Pembuat atau pengaju PO tidak dapat menyetujui PO
yang sama" — already claims both arms, so only the second arm and the casing
normalization are new; the message is unchanged.

`purchase_orders.created_by` is non-null (`schema.prisma`, `created_by String
@db.VarChar(100)`), so the check is total. The same predicate is applied as an
exclusion in the inbox query (§3.5) so the two surfaces cannot disagree.

### 3.4 Approval history on the PO detail

- `ResponsePurchaseOrderSchema` gains
  `approvals: z.array(ResponsePurchaseApprovalSchema).optional()` — a
  detail-only field alongside `items` / `receipts` / `timeline` / `charges` /
  `payment_terms`.
- No new response schema is authored; `ResponsePurchaseApprovalSchema` already
  exists in `packages/shared/src/purchase/approval/approval.schema.ts` and
  already carries its `corrections` array.
- `resolveDetail` hydrates `purchaseApproval` with its `corrections`, ordered
  `submission_no asc`. The list endpoint omits the field, so its aggregate-only
  SQL is untouched.
- No separate approval-history endpoint. History is part of the PO it belongs
  to.

### 3.5 Approval inbox endpoint

`GET /purchase/po/approvals`, registered **before** `/:slug`.

> **Live-verified hazard.** On the current branch, requesting a literal
> collection segment under `/api/app/purchase/po/` that is not registered before
> `/:slug` returns
> `404 {"error":"NotFoundError","message":"Purchase Order tidak ditemukan"}` —
> the segment is consumed by the `/:slug` detail route and treated as a PO slug.
> Reproduced on 23 September 2026 against `/api/app/purchase/po/approval`.
> Registration order is not a theoretical concern; it is a reproducible failure.
> The existing `/supplier-options` and `/candidates` registrations show the
> required pattern (`po.route.ts:99-106`).

- Guard: `requireAnyPerm(purchase.fragranceApprove, purchase.importApprove,
  purchase.localApprove)` — the endpoint is scoped on `approve`, not `read`.
- Validation: `validate("query", QueryPurchaseOrderApprovalSchema, 400)`.
  The route imports it from the BE module re-export
  (`./po.schema.js`), not from `@erp/shared` directly, per the BE module
  contract boundary. (`po.route.ts:32` already imports
  `RequestPurchaseOrderCorrectionSchema` straight from `@erp/shared`; that
  pre-existing drift is out of scope and is not touched here.)
- Service scoping reuses the existing helpers:
  `purchaseOrderCategoriesForAction(actor, "approve")` +
  `supplierCategoryWhere(...)`.
- `where`: `status: "PENDING_APPROVAL"`, restricted to the actor's
  approve-scoped categories, excluding POs where `created_by = actorEmail`
  **or** whose `PENDING` approval has `submitted_by = actorEmail` — the §3.3
  predicate, enforced at the query, not only at the decision. Both comparisons
  are case-insensitive (`mode: "insensitive"`), matching §4.7.
- **Response shape:** `PaginatedResponse<ResponsePurchaseOrderDTO,
  QueryPurchaseOrderApprovalDTO>` from `@erp/shared`. No bespoke wrapper. The
  submitter/queue metadata rides on the existing item schema as an optional
  field (below), so one response schema still covers detail and every list.

`ResponsePurchaseOrderSchema` therefore also gains:

```ts
pending_submission: z.object({
  submitted_by: z.string(),
  submitted_at: zDate,
  submission_no: z.number().int().positive(),
}).nullable().optional(),
```

Optional, so the existing list and detail responses are unaffected; the inbox
populates it.

New shared schema `QueryPurchaseOrderApprovalSchema`, authored in
`packages/shared/src/purchase/po/po.schema.ts` next to `QueryPurchaseOrderSchema`
(the inbox is a PO list view, not an approval-entity list — it returns
`ResponsePurchaseOrderDTO` items):

| Field | Type |
| --- | --- |
| `search` | `z.string().trim().max(100).optional()` |
| `category` | `z.enum(PurchaseOrderCategory).optional()`, further validated against the actor's approve scope |
| `page` | `zQueryNumber.pipe(z.number().int().positive()).default(1).optional()` |
| `take` | `zQueryNumber.pipe(z.number().int().positive().max(100)).default(25).optional()` |
| `sort_by` | `z.enum(["submitted_at","po_date","total_amount"]).default("submitted_at").optional()` |
| `sort_order` | `z.enum(["asc","desc"]).default("desc").optional()` |

`QueryPurchaseOrderApprovalDTO = z.infer<typeof QueryPurchaseOrderApprovalSchema>`
— validated output, matching `QueryPurchaseOrderDTO`. No `z.coerce.*`.

The object is `.strict()`: the endpoint rejects unknown query keys with 400.
This prevents a caller from smuggling a `status` filter (or an unrecognized
sort/filter key) that the service would silently ignore.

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

### 3.6 `sort_by: "po_number"` with null numbers

`QueryPurchaseOrderSchema.sort_by` already accepts `"po_number"`
(`po.schema.ts:208-211`). After §3.1 every `DRAFT` and `PENDING_APPROVAL` PO
carries `po_number: null`, so that ordering silently changes behavior: Postgres
defaults to `NULLS LAST` on `ASC` and `NULLS FIRST` on `DESC`, which would put
unnumbered POs at the top of a descending list.

**Decision:** the PO list query builder pins `NULLS LAST` explicitly for
`po_number` in both directions, so unnumbered POs always sort after numbered
ones. This is a behavior decision, not an incidental one, and gets its own test.

### 3.7 Backend files touched

- `packages/shared/src/purchase/po/po.schema.ts`
- `apps/api/src/modules/application/purchase/po/po.service.ts`
- `apps/api/src/modules/application/purchase/po/po.controller.ts`
- `apps/api/src/modules/application/purchase/po/po.route.ts`
- `apps/api/src/modules/application/purchase/po/po.schema.ts` (re-export only, if
  the `export *` surface needs no edit this file is untouched)

No Prisma schema or migration change.

## 4. Frontend

### 4.0 Phase 1 / Phase 3 boundary

`Adjustment_Plan.md` Phase 3 also lists "approval/correction UI", "update FE
state machine", "permission-based action visibility", and "stale version
recovery UX", which overlap Phase 1's frontend list. The agreed boundary:

- **Phase 1 = exactly the eleven items in `Adjustment_Plan.md` §Phase 1
  Frontend** (warehouse selector on Draft, Submit for Approval, approval queue,
  Approve, Request Correction form, correction reason, optional structured
  suggestions, correction history, resubmit, read-only PENDING_APPROVAL, source
  + manual-reason visibility).
- **Phase 3 keeps:** timeline UI as a project in its own right, the discrepancy
  report UI, and confirmation dialogs for non-approval destructive actions.

Phase 1 touches the timeline only to stop reading a field §3.2 removes and to
label the approval events — not to redesign it.

### 4.1 PO number label — one helper, no scattered fallbacks

Moving issuance to approve makes the existing
`po.po_number ?? "Draft"` fallback lie: a `PENDING_APPROVAL` PO is not a draft.
The fallback appears six times across five files — `po-detail.tsx:33,115`,
`po-list-table.tsx:41`, `po-list-card.tsx:22`, `po-print.ts:30`,
`po-subform-drawer.tsx:144` — in three different spellings (`"Draft"`,
`` `Draft ${po.slug}` ``, `` `Draft ${String(po.slug).toUpperCase()}` ``).

New `features/purchase/po/po-number-label.ts`:

```ts
export function purchaseOrderNumberLabel(
  po: Pick<ResponsePurchaseOrderDTO, "po_number" | "status" | "slug">,
): string
```

- `po_number` present → that number.
- `status === "PENDING_APPROVAL"` → `"Menunggu Approval"`.
- otherwise → `"Draft"`.

The `slug` suffix stays a call-site concern: the helper returns the label, and
the two sites that want `` `Draft ${slug}` `` compose it themselves. Folding
three spellings into one is a behavior change for the print header and the
drawer title, and is accepted deliberately rather than preserved by a
variant-returning helper.

All six call sites route through the helper. Nothing else in those files
changes.

**Deliberately excluded:** `candidates/components/rm-supplier-compare-dialog.tsx`
falls back to `po.slug` (not `"Draft"`) for a PO it has just created, which is
always `DRAFT` — the label is correct there and the file is left untouched.
`features/forecast/rm/components/open-po-dialog.tsx` renders a different DTO in
another feature and is out of scope.

### 4.2 Status badge

`po-status-badge.tsx` gains a `PENDING_APPROVAL` entry in `STATUS_STYLES` and
`STATUS_LABELS` — label `"Menunggu Approval"`, amber/warning tone, visually
distinct from neutral `DRAFT` and success `ORDERED`.

### 4.3 Warehouse selector on Draft

The Draft create/edit form gains a destination-warehouse selector bound to
`destination_warehouse_slug` (already in `RequestPurchaseOrderSchema`,
`po.schema.ts:143`), sourced from the existing raw-material warehouse options.
It is editable in `DRAFT`, read-only in `PENDING_APPROVAL`, and absent from
edit surfaces after `ORDERED`. The backend remains the gate; the UI only
prevents the obvious mistake.

### 4.4 Source + manual-reason visibility

Phase 1's FE list includes "source + manual reason visibility", which the
previous revision of this spec omitted.

- The PO detail header shows `source` (`MANUAL` / `FORECAST_WORK_ORDER` /
  `MIXED`) as a labelled badge; `ResponsePurchaseOrderSchema.source` already
  carries it (`po.schema.ts:410`).
- Each PO item row shows `manual_qty` and, when `manual_qty > 0`, its
  `manual_reason` (`po.schema.ts:268`) — inline on desktop, in the item drawer
  on mobile. Read-only in every state; the value is captured on the Draft form,
  which already collects it.

### 4.5 Draft action relabelled: `order-dialog.tsx` → `submit-dialog.tsx`

The dialog is titled "Terbitkan PO" / "Terbitkan draft PO ini dan beri nomor
resmi" but calls `submit`. After §3.1 the label is wrong twice over — no number
is issued. Renamed to `submit-dialog.tsx`, titled "Ajukan Approval",
described "Ajukan draft PO ini ke Kepala Purchasing. Nomor PO terbit setelah
approval." Request body stays `{ expected_version }`.

The submit control is disabled with a visible reason when
`destination_warehouse` is null: "Pilih gudang tujuan sebelum mengajukan
approval." The backend already rejects this; the disabled state is UX, not a
gate.

### 4.6 Approver dialogs

`features/purchase/po/components/actions/approve-dialog.tsx` — confirmation
with a summary (supplier, total, item count), body `{ expected_version }`, uses
`approve` from `useActionPurchaseOrder()` and the existing 409 conflict reload.
On success the toast shows the newly issued PO number from the response; this
is where the user sees the number for the first time.

`features/purchase/po/components/actions/request-correction-dialog.tsx` —
mandatory `reason` textarea plus an optional "Saran perbaikan" section that
appends `corrections[]` rows (`scope`, `target_id?`, `field?`,
`previous_value?`, `suggested_value?`, `reason`). Validation runs against
`RequestPurchaseOrderCorrectionSchema` imported directly from `@erp/shared` —
no FE mirror. The shared schema caps `corrections` at 100 entries.

### 4.7 Read-only detail while PENDING_APPROVAL, and the 403-button trap

`po-detail.tsx` currently derives only `const editable = po.status === "DRAFT"`.
It gains:

- `const pendingApproval = po.status === "PENDING_APPROVAL";`
- a read-only banner while `pendingApproval`: "PO sedang menunggu approval.
  Tidak dapat diubah.";
- the submit control rendered only when `editable`;
- Approve / Minta Koreksi controls rendered only when `pendingApproval` **and**
  the separation-of-duties predicate passes.

**Why the SoD predicate is evaluated client-side.** Every seeded Kepala
Purchasing holds `read` on all three categories, so it can open the detail of a
PO it created or submitted itself. `<Can perm={approve}>` alone would render an
Approve button that always returns 403 — precisely the "buttons that always
403" failure `rbac-permissions` calls out. The controls therefore render only
when all of:

```
<Can perm={poPermission(po.category, "approve")}> passes
&& po.created_by !== currentUser.email
&& po.pending_submission?.submitted_by !== currentUser.email
```

This is **visibility, not authorization**. The backend check (§3.3) remains the
only boundary; the client predicate merely avoids showing a control that cannot
succeed. The inbox already excludes these POs (§3.5), so the detail page is the
only surface where the situation arises.

Three consequences the plan must carry:

- **The detail response must populate `pending_submission`.** §3.5 introduced
  the field for the inbox, but the predicate reads it here too, so
  `resolveDetail` fills it from the `PENDING` approval whenever the PO is
  `PENDING_APPROVAL`, and leaves it `null` otherwise.
- **Email comparison is case-insensitive.** The auth contract lowercases
  `email` on the way in (`auth.schema.ts:4`), but `purchase_orders.created_by`
  and `purchase_approvals.submitted_by` are free-form `VarChar` written from
  the token. Both sides of each comparison are lowercased, backend and
  frontend, so a casing difference cannot silently defeat either the check or
  the button.
- **A super-admin still gets a 403.** `<Can>` and the route guard both short
  through `isSuperAdminAtom`, and `requirePerm` is bypassed for
  `is_system: true` — but separation of duties is a business rule inside the
  service, not a permission check, so it applies to everyone. The predicate is
  therefore evaluated independently of the super-admin bypass: a system user
  who created the PO sees no Approve control.

### 4.8 Approval & correction history panel

New `features/purchase/po/components/po-approval-history.tsx`, fed by the
detail-only `approvals` field from §3.4. Per submission it renders
`#submission_no`, `po_version`, submitter and timestamp, decision
(PENDING / APPROVED / CORRECTION_REQUESTED), decider and timestamp, `reason`,
then the correction rows with their OPEN / ADDRESSED status. Append-only,
read-only, no actions. `ADDRESSED` is labelled "Sudah ditindaklanjuti", with a
tooltip stating it means the PO was resubmitted, not that the suggestion was
accepted.

### 4.9 Approval-event labels on the timeline

`po-timeline.tsx` renders `entry.type` raw. Phase 1 adds a label map for the
approval events only: SUBMITTED → "Diajukan approval", APPROVED → "Disetujui",
CORRECTION_REQUESTED → "Diminta koreksi". The remaining event types keep their
current rendering (Phase 3 owns the timeline redesign). The `SUBMITTED`
renderer must stop reading `after.po_number`, which §3.2 removes.

### 4.10 Approval inbox route

`apps/web/src/app/(application)/purchase/po/approvals/index.tsx` — the FE route
path mirrors the BE module path `purchase/po`, per `frontend-dev-flow`, and its
leaf matches the endpoint segment so the two cannot drift.

- `beforeLoad`: `requirePermission(context.store, [fragranceApprove,
  importApprove, localApprove])` (any-of), via a new
  `anyPurchaseApprovePermission()` helper in `po-permissions.ts`.
- `validateSearch`: `normalizePurchaseOrderApprovalSearch`, parsing through
  `QueryPurchaseOrderApprovalSchema` with defaults
  `{ page: 1, take: 25, sort_by: "submitted_at", sort_order: "desc" }`.
- `loader`: `poQueries.approvals(deps.search)` — new query key
  `purchasePoKeys.approvals(query)` and new `poService.listApprovals(query)`
  hitting `GET /purchase/po/approvals`, mirroring the existing `list` exactly:
  one `apiFetch` returning
  `PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderApprovalDTO>`
  with `ResponsePurchaseOrderSchema.array().parse(response.items)`.
- Read hook `usePurchaseOrderApprovalQuery(query)` shaped after the existing
  `usePurchaseOrderQuery`; table state after `usePurchaseOrderTableState`. The
  loader and the hook share one `queryOptions` factory.
- Page: one cross-category table with columns Kategori, Supplier, Tanggal PO,
  Total, Diajukan oleh, Diajukan pada (the last two from `pending_submission`).
  Filters: search, optional category (limited to the actor's approve scope),
  pagination. No status filter.
- A row navigates to the PO detail, where the Approve / Minta Koreksi actions
  live. No bulk actions.

### 4.11 Sidebar

`apps/web/src/components/layout/sidebar.config.ts` gains an "Approval PO" entry
in the Purchase group with `perm:` set to the array of the three approve keys
(any-of). Users holding none of them do not see the entry; an empty branch is
pruned automatically.

### 4.12 Frontend files touched

New: `po-number-label.ts`, `components/actions/approve-dialog.tsx`,
`components/actions/request-correction-dialog.tsx`,
`components/po-approval-history.tsx`, the inbox page component and its column
definitions under `features/purchase/po/components/approval/` and
`components/table/`, and
`app/(application)/purchase/po/approvals/index.tsx`.

Modified: `po.service.ts`, `po.queries.ts`, `use.po.ts`, `po-permissions.ts`,
`po-status-badge.tsx`, `po-timeline.tsx`, `po-detail.tsx`,
`order-dialog.tsx` (renamed to `submit-dialog.tsx`), `po-list-table.tsx`,
`po-list-card.tsx`, `po-print.ts`, `po-subform-drawer.tsx`, the Draft form
(warehouse selector), the PO item row/drawer (source + manual reason), and
`sidebar.config.ts`.

## 5. Testing

### 5.1 Backend (TDD mandatory — RED → GREEN → REFACTOR)

| # | Scenario | Expected |
| --- | --- | --- |
| T1 | Submit a draft | `po_number` is `null`, status `PENDING_APPROVAL` |
| T2 | Approve a pending PO | `po_number` issued, status `ORDERED` |
| T3 | Submit → correction → resubmit → approve | exactly one number, issued at approve |
| T4 | Correction then draft delete | no gap in the PO document sequence |
| T5 | Approve by the submitter | 403 |
| T6 | Approve by the creator (a third party submitted) | 403 |
| T7 | Approve by a different, permitted actor | 200 |
| T8 | `APPROVED` timeline entry | `after.po_number` is the issued number, never `""` |
| T9 | Inbox as an approver who created or submitted one of the POs | own PO absent |
| T10 | Inbox for an actor holding only `fragranceApprove` | no import/local rows |
| T11 | `GET /purchase/po/approvals` route registration | resolves to the inbox handler, not the `/:slug` 404 |
| T12 | PO detail response | `approvals` present, ordered `submission_no asc`; list response omits it |
| T13 | `SUBMITTED` timeline entry | `after` carries no `po_number` |
| T14 | List `sort_by=po_number` both directions | unnumbered POs sort last |
| T15 | Two concurrent approves of the same PO | one 200, one 409 `STALE_PURCHASE_ORDER_VERSION`, exactly one number issued |
| T16 | Timeline union after the `ORDERED` variant is removed | every persisted `purchase_order_change` row still parses; no writer emits `type: "ORDERED"` |

Every 403 fixture is minted with `is_system: false` — an `is_system: true`
claim bypasses `requirePerm` and would make the assertion vacuous.

### 5.2 Frontend (per `docs/conventions/testing-policy.md`)

Required tests: `purchaseOrderNumberLabel` (all three branches),
`normalizePurchaseOrderApprovalSearch`, `poService.listApprovals` (URL shape and
response parsing), the approval-list hook, and the §4.7 separation-of-duties
visibility predicate as a pure function.

Dialogs, the inbox table, the history panel, the badge, the warehouse selector,
and the timeline labels are presentation; they are verified in the browser
(loading, error, empty, responsive, keyboard/focus, contrast) with recorded
visual evidence, without mandatory component unit tests.

### 5.3 E2E and security probes (planned, executed during implementation)

Harness: Playwright (Python, sync API) driven through
`.claude/skills/webapp-testing/scripts/with_server.py` with both servers
(API :3000, web :3001). Chromium headless, `sync_playwright()`, browser closed
in every path. This is the only browser harness for Phase 1 — TestSprite is
explicitly declined, and the `frontend-testing` gate records it as
`TestSprite: skipped — not requested`. After the scenarios pass, clean the
artifacts: `rm -rf apps/web/node_modules/.vite /tmp/erp-browser-evidence
/tmp/playwright*`.

**Three environment prerequisites, each a real blocker found during design:**

1. **No account is bound to `staff-purchasing` or `kepala-purchasing`.**
   `apps/api/prisma/seed.ts` creates both positions (lines 646, 656) but calls
   `prisma.account.upsert` exactly once (line 667), for the developer account.
   A repository-wide search for those two slugs matches only `seed.ts`. The
   two-account scenarios below cannot run until the seeder creates one account
   per position, with `is_system: false`.
2. **`browser-session.py` cannot log in against the Vite dev server.** The
   committed helper (`.agents/skills/frontend-testing/assets/`, mirrored under
   `.claude/skills/`) calls `page.wait_for_load_state("networkidle")` twice;
   Vite's HMR websocket keeps the connection open, so it never settles and the
   call times out at 30 s. The E2E harness must wait on
   `domcontentloaded` plus an explicit selector instead. Fixing the shared
   helper is worth doing but is not Phase 1 scope.
3. **Browser runs must not target `flamboyan_test`.** `bun test`'s preload
   wipes that database. Browser verification uses the dev database, reset when
   needed through the guarded `bun run db:reset-purchase-v15`
   (`NODE_ENV !== "production"` + `ALLOW_PURCHASE_V15_RESET=1`), which must
   never point at production. Credentials come from `E2E_EMAIL` / `E2E_PASSWORD`
   in the environment; the helper ships no defaults. **Never commit these,
   never paste them into a report or commit message.**

**Functional scenarios (two accounts):**

| ID | Scenario | Key evidence |
| --- | --- | --- |
| E2E-1 | Staff: create Draft → pick warehouse → submit | the PO heading shows "Menunggu Approval", not a number |
| E2E-2 | Kepala: inbox → open PO → request correction with one structured suggestion | PO returns to `DRAFT`; reason visible in the history panel |
| E2E-3 | Staff resubmits → Kepala approves | the number appears for the first time; submissions #1 and #2 both listed; the correction shows ADDRESSED |
| E2E-4 | Kepala creates and submits its own PO | that PO is absent from its own inbox, and the detail page renders no Approve control |

**Security probes.** Authenticated probes must be issued against `:3000` with a
real Bearer token, not through the `:3001` Vite proxy — the proxy returns the
SPA shell for unmatched paths, which makes a failed probe look like a 404
instead of a rejection. The access token is held in memory (verified: not in
`localStorage`), so a token must be captured from the app's own network traffic
or minted for the test.

| ID | Probe | Expected |
| --- | --- | --- |
| S1-S5 | No token: list, inbox, submit, approve, request-correction | 401 — **verified on the current branch** |
| S6 | Forged bearer → approve | 401 `Invalid or expired access token` — **verified** |
| S7 | Token without any approve key, `is_system: false` → inbox and approve | 403 |
| S8 | Token with `read` only → submit | 403 |
| S9 | `search=' OR 1=1--` on the inbox | 200, parameterized, no leakage |
| S10 | `sort_by=total_amount; DROP TABLE x` | 400 (enum rejects) |
| S11 | `take=100000`, `page=-1`, `page=abc` | 400 |
| S12 | `status=HACKED`, `category=../../etc/passwd` | 400 |
| S13 | Slug traversal `..%2F..%2Fadmin` | 404, no path disclosure |
| S14 | `corrections` with 999 entries (shared cap is 100) | 400 |
| S15 | `<script>` payload in `reason` | stored literally, escaped on render |
| S16 | Fragrance-only approver approves an Import PO | 403 |
| S17 | Two concurrent approves of one PO | one 200, one 409, exactly one number |

S1-S6 are already green on the current branch and are carried forward as
regression guards. S7-S17 are unverified and must pass before the branch
merges. S16 and S17 carry the most weight: they test the authorization boundary
and number integrity in ways unit tests alone cannot.

## 6. Execution order

1. **Database gate:** verified no-change, recorded in §1. No migration.
2. **Shared schema gate:** `po.schema.ts` (`approvals` field,
   `pending_submission` field, the `SUBMITTED` / `APPROVED` timeline variants,
   removal of the `ORDERED` variant, `QueryPurchaseOrderApprovalSchema` + DTO)
   with its contract tests, committed first.
3. Backend and frontend tracks fork in parallel from that commit. Frontend is
   never gated behind the backend service/route work.
4. Seeder update for the two E2E accounts (§5.3) lands with the backend track.
5. Integration, `backend-security-review` / `frontend-security-review`,
   `backend-code-review` / `frontend-code-review`, E2E + security probes, PR.

## 7. Out of scope

Everything in `Adjustment_Plan.md` Phase 2 and later: payment-term unpay,
delivery discrepancy report, deleted-draft audit snapshot, the broader
stale-version error normalization sweep, and the Phase 3 receipt-payload
warehouse removal, timeline redesign, and discrepancy report UI. Phase 1
touches receipts only insofar as existing behavior must not break. Fixing
`browser-session.py`'s `networkidle` defect and the pre-existing
`po.route.ts:32` direct `@erp/shared` import are both noted, not done.

## 8. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | `QueryPurchaseOrderApprovalSchema`, the `approvals` field, the `pending_submission` field, and both timeline-variant edits are authored in `packages/shared/src/purchase/po/po.schema.ts`. The BE module schema file only re-exports; the route imports the new query schema through that re-export. No `z.object` is added under `apps/api`. |
| Schema 4-pair + Iron Law (R005) | Yes | Only `Query*` / `Response*` pairs are touched. No derived `RequestCreate*` / `RequestUpdate*` export is introduced, and no `.partial()` / `.pick()` / `.omit()` is applied inside a schema file; the inbox query is a first-class `Query…Schema` + `Query…DTO` pair via `z.infer`. |
| Mutation handler logActivity (R002) | Yes | The inbox endpoint is a GET and needs none. `approve` / `submit` / `request-correction` already call `logActivity`; §3.1 and §3.3 change only logic inside `approvePurchaseOrder` and leave the existing activity call in place. |
| ≥2 mutations → $transaction (R003) | Yes | The sequence lock and the `po_number` write join `approvePurchaseOrder`'s existing `prisma.$transaction`, after `lockPurchaseOrder`, preserving deterministic lock ordering (po → supplier → sequence). T15 covers concurrent approves. |
| Single mutation try/catch (R007) | Yes | No new standalone `update` / `delete` / `upsert` is added; all writes run inside the existing guarded transaction with its current P2025/P2002 mapping. |
| ApiResponse not c.json (R004) | Yes | The new inbox controller returns the shared success helper with 200, matching the existing PO list handler. |
| Route default export (R006) | Yes | `po.route.ts` keeps its single `export default` Hono instance; `GET /approvals` is registered on it, before `/:slug`, alongside `/supplier-options` and `/candidates`. |
| DB-isolation — only service touches prisma (D1) | Yes | All Prisma access for the inbox, for the SoD creator check, and for detail hydration stays in `po.service.ts`; the controller receives typed DTOs. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Changes stay within `modules/application/purchase/po/{schema,service,controller,route}.ts`; direction remains route → controller → service → schema. No new cross-feature service import, no new `lib` → `modules` edge, no new backend file. |
| Index design (backend-database) | Yes | Task 1 verifies the new inbox `where`/`orderBy` paths with `EXPLAIN (ANALYZE, BUFFERS)` against the bounded dev/test dataset. The expected candidate indexes are `PurchaseOrder(status, updated_at, id)`, `PurchaseOrder(created_by)`, and `PurchaseApproval(purchase_order_id, decision, submitted_by)`; the final migration is created only if the query-plan evidence requires them. The existing `@@unique([purchase_order_id, submission_no])` remains sufficient for detail hydration. §3.6's `NULLS LAST` is an ordering semantic and must be covered in both Prisma and raw-SQL paths. |
| Raw SQL safety (backend-service §B) | Yes | The inbox uses the Prisma query builder, not raw SQL. `lockPurchaseDocumentSequence` is existing parameterized code, reused unchanged. Where the existing list builder composes ordering as SQL, the `NULLS LAST` clause in §3.6 is a fixed literal chosen by an internal whitelist branch, never interpolated from user input — S10 asserts the enum rejects anything else. |
| HTTP status codes (backend-controller-routes) | Yes | Inbox: 200 read, 400 query validation, 401 unauthenticated, 403 without an approve key. Approve: 200 / 409 `STALE_PURCHASE_ORDER_VERSION` / 403 separation of duties. Detail slug miss stays 404. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | New service/controller code is typed from the shared DTOs; the transaction client is `Prisma.TransactionClient`. No `any`, no `as any`, no `Record<string, any>`. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | Yes | `QueryPurchaseOrderApprovalSchema` uses `zQueryNumber` piped into int constraints for `page` / `take`, mirroring `QueryPurchaseOrderSchema`; `pending_submission.submitted_at` uses shared `zDate`. No `z.coerce.*` anywhere. |
| Testing — unit + integration (backend-testing) | Yes | §5.1 T1-T8, T12-T15 are service unit tests; T9-T11 and S7-S17 are route integration tests via `app.request`, with every 403 fixture minted `is_system: false`. |
| Import pipeline (backend-import-pipeline) | N/A | Phase 1 adds no BullMQ job, Redis lock, or bulk import path. |
| Export CSV (backend-export-csv) | N/A | Phase 1 adds no export endpoint. The approval inbox is a paginated read only. |

## 9. Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | Every new component and helper types its props and payloads from shared DTOs (`ResponsePurchaseOrderDTO`, `RequestPurchaseOrderCorrectionDTO`, `QueryPurchaseOrderApprovalDTO`). Correction form controls use `Control<FormType>` from react-hook-form, not an `any` escape. |
| Return type `unknown` — use specific DTO (F006) | Yes | `purchaseOrderNumberLabel` returns `string`; `poService.listApprovals` returns `Promise<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderApprovalDTO>>`; `normalizePurchaseOrderApprovalSearch` returns `QueryPurchaseOrderApprovalDTO`. No exported signature returns `unknown`. |
| Mutation-hook naming (F002) | Yes | The existing `useActionPurchaseOrder` already owns `approve` / `requestCorrection` / `submit`. The new inbox hook is read-only and named `usePurchaseOrderApprovalQuery`; no bare `use[X]` wraps a `useMutation`. |
| Component ≤400 lines (F003, advisory — not yet blocking) | Yes (advisory) | The inbox page, its columns, the two dialogs, and the history panel are separate files; `po-detail.tsx` gains only derived flags, a banner, and gated controls. Advisory status noted: the plan must re-check `po-detail.tsx`'s line count after the edit and split via `component-refactoring` if it crosses 400 — not treated as a hard failure at design time. |
| useMutation explicit generic (F004) | Yes | No new `useMutation` is added — `approve` and `requestCorrection` already carry `<ResponsePurchaseOrderDTO, ApiClientError, { slug; body }>` generics in `use.po.ts:289,294`. Both dialogs consume those existing mutations, including their 409 conflict-refresh path. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | The correction dialog validates against `RequestPurchaseOrderCorrectionSchema` and the inbox route against `QueryPurchaseOrderApprovalSchema`, both imported from `@erp/shared`. No local `z.object` for any wire contract, and no FE re-export file whose only content would be a shared re-export. Label maps (status, timeline, correction status) are UI constants, which the rule explicitly permits. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | Yes | `normalizePurchaseOrderApprovalSearch` parses URL strings through the shared `zQueryNumber`-based schema. Dialog bodies carry `expected_version` as an already-numeric value from the loaded DTO. The warehouse selector submits a slug string. No coercion is introduced. |
| No cross-feature .service.ts import (FS1) | Yes | All new code lives in `features/purchase/po/`. The inbox calls `features/purchase/po/po.service.ts`; nothing imports another feature's service. |
| Layer direction (FL1-FL3) | Yes | New flow is shared schema → `po.service.ts` → `po.queries.ts` → hook → inbox component, with the route loader and the hook consuming one `queryOptions` factory. `po-number-label.ts` is a leaf helper importing only the shared DTO type. |
| Leaf-prefix naming (FN1) | Yes | New filenames — `po-number-label.ts`, `approve-dialog.tsx`, `request-correction-dialog.tsx`, `po-approval-history.tsx`, `submit-dialog.tsx`, `approval-columns.tsx` — use no dotted compound repeating an ancestor folder. The route path `app/(application)/purchase/po/approvals/index.tsx` mirrors the BE module path `purchase/po`. |
| External browser check (`frontend-testing` confirmation gate) | Yes — Playwright, TestSprite declined | TestSprite: skipped — not requested. The user declined it explicitly and chose the `webapp-testing` Playwright harness instead. Browser verification is therefore §5.3: Playwright (Python, sync API) driven through the project-owned Phase 1 evidence scripts and `scripts/with_server.py`, plus the §5.2 logic tests. |

## 10. Risks and mitigations

| # | Risk | Impact | Mitigation |
| --- | --- | --- | --- |
| R1 | Moving the sequence lock into the approve transaction changes lock ordering | deadlock between concurrent approves | Lock order stays po → supplier → sequence; T15 covers two concurrent approves in one period |
| R2 | Existing tests assert a number at submit | ~12 `orderPurchaseOrder` tests plus submit assertions break | Counted as legitimate RED work, not regression; T1-T3 replace them |
| R3 | `sort_by=po_number` now spans null numbers | list ordering changes silently | §3.6 pins `NULLS LAST`; T14 asserts both directions |
| R4 | `/approvals` registered after `/:slug` | 404 `NotFoundError` — reproduced live on this branch | T11 route-order test |
| R5 | Approve button rendered for the creator/submitter | a control that always 403s | §4.7 visibility predicate plus §3.5 inbox exclusion; backend stays authoritative |
| R6 | Phase 1 / Phase 3 scope creep | unbounded frontend work | §4.0 boundary |
| R7 | `APPROVED` timeline writes `""` | an empty PO number recorded as immutable history | §3.2 tightens the schema to `z.string().min(1)`; T8 |
| R8 | Injection and boundary validation unproven | undetected gap | §5.3 S7-S17 must pass before merge |
| R9 | E2E accounts do not exist | the four browser scenarios cannot run | §5.3 prerequisite 1: seeder adds one account per purchasing position |

## 11. Exit criteria (from `Adjustment_Plan.md` Phase 1)

| Exit criterion | Verified by |
| --- | --- |
| Staff Purchase can create → submit; no number while pending | T1, E2E-1 |
| Kepala Purchasing can approve; the number is issued at that moment | T2, E2E-3 |
| Correction with a mandatory reason returns the PO to `DRAFT` | request-correction tests, E2E-2 |
| Staff can edit and resubmit; open corrections become `ADDRESSED` | resubmit tests, E2E-2/E2E-3 |
| Every submission attempt is tracked and immutable | T12, E2E-3 |
| The PO number appears only after approval | T1, T2, T3 |
| The warehouse cannot change after `ORDERED` | existing tests, preserved |
| Creator and submitter cannot approve | T5, T6, T7, E2E-4 |
| The PO is read-only in the UI while `PENDING_APPROVAL` | §4.7, browser evidence |
| All security probes return their expected status | S1-S17 |

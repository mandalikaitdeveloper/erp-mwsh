# Purchase Pending-Approval Commitment Guards Design

**Date:** 2026-09-28
**Branch:** `bugfix/po-pending-approval-guards`
**Scope:** Purchase Order backend guards, approval revalidation, canonical query contract, Draft-list UI, tests, and Purchase documentation

## 1. Purpose

Fix the Purchase Order commitment gap introduced when `PENDING_APPROVAL` was
added between `DRAFT` and `ORDERED`.

Today a submitted PO stops participating in three guards because each guard
still hard-codes `DRAFT`, `ORDERED`, and `PARTIALLY_RECEIVED`. Its RM can return
to the candidate list, its Work Order allocation can appear free, and a second
PO can pass the active-PO checks. Approval also issues the PO number and commits
the order without revalidating external state that may have changed after
submit.

The same omission exists in the UI: PO detail already treats
`PENDING_APPROVAL` as belonging to the Draft workflow, but the Draft list only
requests `DRAFT`, so returning from pending detail lands on a list that no
longer contains the PO.

This design makes commitment status explicit, revalidates drift-prone state at
approval, and keeps pending POs visible in the Draft workflow.

## 2. Verified Current Behavior

### 2.1 Reservation and candidate guards

Three independent guards use the same incomplete status list:

1. `po.service.ts:1775` — `fetchReservedByWorkOrder` counts allocations only
   from `DRAFT`, `ORDERED`, and `PARTIALLY_RECEIVED` POs.
2. `po.service.ts:2073` — `assertNoActivePoLineForRm` checks the same three
   statuses.
3. `candidates.service.ts:95` — candidate filtering excludes RM rows only when
   a Work Order-backed PO has one of those three statuses.

`transitionDraftPurchaseOrder` changes a submitted PO from `DRAFT` to
`PENDING_APPROVAL`. The PO therefore disappears from all three guards for the
entire approval window.

### 2.2 Validation location

Submit currently validates:

- PO date is not in a past month;
- destination warehouse exists;
- supplier remains active;
- every RM remains active;
- exchange rate and totals are valid;
- related Work Orders remain `APPROVED`; and
- current allocation plus reservations from other POs does not exceed the WO
  quantity.

Approval currently checks permission, status, version, separation of duties,
and numbering, but does not repeat the drift-prone checks. Validation is
therefore present, but it is no longer at the commitment point. Number issuance
and the transition to `ORDERED` make approval the commitment point after the
approval workflow was introduced.

### 2.3 Concrete gap not covered by the RM/month guard

The active-PO RM guard is scoped by PO month. A Work Order is uniquely scoped
by RM, month, and year, but `validateDraftItems` only verifies that an allocation
references a Work Order for the correct RM. It does not require the WO period to
equal the PO date period.

Consequently, before the status-list fix, a January PO can reserve a January WO
and wait for approval while a February PO allocates the same January WO. The
per-PO-month active-RM guard does not connect those rows; only the WO reservation
query connects them. Restoring `PENDING_APPROVAL` to that query blocks the second
submit through normal service paths. Approval-time quota validation remains a
defence-in-depth commitment check for legacy rows, direct database repair, or a
future mutation path that bypasses normal draft/submit guards.

### 2.4 Draft-list inconsistency

`po-detail.tsx` already sends both `DRAFT` and `PENDING_APPROVAL` POs back to the
category-specific Draft route. The Draft table query still pins
`status: "DRAFT"`, so a pending PO disappears from the destination list. The
list table itself exposes only a Detail action and already renders a dedicated
`PENDING_APPROVAL` badge, so pending rows can be shown read-only without adding
new row actions.

## 3. Design Decisions

### 3.1 Commitment statuses

Define one exported backend constant next to the existing
`MUTABLE_ORDERED_PO_STATUSES`:

```ts
export const RESERVING_PO_STATUSES: readonly PurchaseOrderStatus[] = [
    "DRAFT",
    "PENDING_APPROVAL",
    "ORDERED",
    "PARTIALLY_RECEIVED",
];
```

These statuses mean that the PO holds a purchasing commitment for candidate,
active-RM, and WO-reservation purposes. `RECEIVED` and `CANCELLED` do not hold an
open reservation.

Use this constant in:

- `fetchReservedByWorkOrder`;
- `assertNoActivePoLineForRm`; and
- the candidate exclusion query.

`candidates.service.ts` already imports the PO service namespace and can consume
the exported constant without creating another status list.

For the raw SQL reservation query, values must be explicitly cast to the
PostgreSQL `PurchaseOrderStatus` enum. The implementation must verify the final
query with `EXPLAIN (ANALYZE, BUFFERS)`. It must not cast the indexed column to
`text`, because that can prevent index use. If a parameterized enum-list shape
does not preserve the expected plan, retain an explicit SQL enum list and add a
comment tying it to `RESERVING_PO_STATUSES` rather than degrading the query.

### 3.2 Approval-time revalidation

Extract one shared function:

```ts
async function assertCommitmentPreconditions(
    tx: Prisma.TransactionClient,
    po: LockedPurchaseOrderRow,
    items: readonly LockedPurchaseOrderItemRow[],
): Promise<POWorkOrderAllocation[]>
```

The function performs the four checks that can drift while a PO is read-only in
`PENDING_APPROVAL`:

1. supplier remains active;
2. all referenced RMs remain active;
3. all allocated Work Orders remain `APPROVED`; and
4. this PO's allocation plus reservations from other POs does not exceed each
   WO quantity.

It reads and returns the PO allocations. Submit already needs those rows to
derive `source`, so returning them avoids a duplicate query. The helper always
excludes `po.id` when reading reservations; otherwise a pending PO would count
its own allocations as competing reservations during approval.

Both submit and approve call the same helper. This is intentionally one shared
entry point rather than two independent helpers that every commitment path must
remember to pair.

The helper does **not** repeat:

- the closed-month check, because a PO submitted at month end must remain
  approvable in the next month;
- destination warehouse validation;
- exchange-rate validation; or
- totals validation.

The last three depend only on PO data that cannot be edited while the PO is
pending and therefore cannot drift between submit and approval.

### 3.3 Approval failure behavior

If revalidation fails:

- reject approval using the existing `ValidationError` or `ConflictError`;
- preserve existing messages and `WORK_ORDER_ALLOCATION_OVERFLOW` where
  applicable;
- leave the PO in `PENDING_APPROVAL`;
- do not increment its version;
- do not decide the approval attempt;
- do not allocate a PO number; and
- require the approver to use the existing Request Correction flow to return
  the PO to `DRAFT`.

No new lifecycle state or error-code contract is introduced.

### 3.4 Lock and numbering order

Approval performs revalidation after permission, status, version, and
separation-of-duties checks, but before `lockPurchaseDocumentSequence`.

The lock order becomes:

```text
purchase order + supplier
→ PO items
→ raw materials
→ work orders
→ document sequence
```

This extends the existing submit order without reversing it. Keeping the
document sequence last avoids taking the sequence lock or performing numbering
work for a PO that already fails commitment validation. Transaction rollback
also protects the persisted counter if a later operation fails.

### 3.5 Submit validation ordering

The current submit implementation places totals and exchange-rate validation
between the active-RM checks and the WO checks. Extracting the four external
checks into one helper moves the WO checks before totals validation.

If a malformed draft simultaneously exceeds its total bound and its WO quota,
it will report the WO quota error first. Both failures remain valid and atomic.
No existing test or public contract promises an ordering between those two
independent errors, so this ordering change is accepted and will not be locked
with a brittle test.

## 4. Draft List Query Contract

### 4.1 Canonical schema

Add an optional field to `QueryPurchaseOrderSchema` in `@erp/shared`:

```ts
scope: z.enum(["draft", "lifecycle"]).optional(),
```

`status` remains an optional single Purchase Order status. It is not redefined
to mean multiple statuses and does not become an array.

Backend filter precedence is:

| Input | Resulting filter |
|---|---|
| `status` is present | exact requested status |
| no `status`, `scope=draft` | `DRAFT` or `PENDING_APPROVAL` |
| no `status`, no scope | all statuses except `DRAFT` and `PENDING_APPROVAL` |

If both `status` and `scope` are present, exact `status` wins. This is documented
behavior, not a validation error. It preserves a truthful exact-status contract
for API consumers and avoids adding an unnecessary query error case.

`scope=lifecycle` is accepted as canonical vocabulary but does not override an
exact status. Without a status it uses the same non-draft, non-pending default.

The Prisma path and raw-SQL search path must implement identical precedence and
status sets.

### 4.2 Frontend query normalization

The category-specific Draft routes normalize query state to:

```ts
{ category, scope: "draft", ...paginationAndSort }
```

They explicitly discard any `status` supplied by an old bookmark or edited URL.
This prevents stale `?status=DRAFT` URLs from silently restoring the old
single-status list.

The Draft table-state hook and fallback state also emit `scope: "draft"` rather
than `status: "DRAFT"`.

Lifecycle routes continue to emit an exact lifecycle status. They are therefore
unaffected by the new scope field and never show `PENDING_APPROVAL`.

### 4.3 Draft UI behavior

The Draft list displays both `DRAFT` and `PENDING_APPROVAL` rows.

- Existing status badges distinguish the two states.
- Pending rows expose only the existing Detail action.
- Pending detail remains read-only under the already implemented status guards.
- The Create Draft button and Candidates card remain available on the page.
- Empty-state copy becomes “Belum ada draft atau PO menunggu approval.”
- Returning from pending detail lands on a Draft list that includes the PO.

No edit/delete action is added for pending rows. Backend `replaceDraft` and
`deleteDraft` continue to accept `DRAFT` only.

## 5. Deliberate Non-Goals

### 5.1 Forecast semantics

Do not add `PENDING_APPROVAL` to Forecast open-PO calculations. Forecast defines
an open PO as an issued commitment (`ORDERED` or later according to the specific
query), while Purchase reservation guards include drafts and pending approvals
to prevent duplicate purchasing work.

Accepted consequence: a pending PO does not reduce the Forecast purchasing
recommendation. This remains consistent with existing `DRAFT` treatment.

### 5.2 Work Order lifecycle changes

Do not redesign Work Order mutation rules. The approve-time `APPROVED` check is
defensive: approved WO quantity cannot normally be edited, and reset is already
blocked whenever PO allocations exist. Keeping the check protects the Purchase
commitment invariant against direct database writes, migrations, or future WO
workflow changes.

### 5.3 New approval states or automated corrections

Do not auto-return an invalid PO to `DRAFT`, create system-authored corrections,
or introduce cause-specific approval error codes. The existing manual correction
flow remains the recovery mechanism.

## 6. Documentation Updates

Update the Purchase product documentation with the delivered behavior:

- `business-flow.md` candidate rules include `PENDING_APPROVAL`;
- the publish section describes `DRAFT → PENDING_APPROVAL → ORDERED` rather than
  the retired direct transition;
- approval is documented as the commitment point and the location of external
  state revalidation;
- the operation matrix records approval revalidation; and
- `PRD.md` includes `PENDING_APPROVAL` in the lifecycle.

The documentation must state that the closed-month check is not repeated at
approval and that Forecast semantics remain unchanged.

## 7. Testing Strategy

Backend, shared contract, and frontend state changes follow mandatory
RED → GREEN → REFACTOR. Presentation-only copy uses browser verification rather
than a new component test.

### 7.1 Reservation and candidate tests

1. A pending WO-backed PO blocks creation of a second same-month PO for the RM.
2. A pending WO-backed PO blocks replacing another draft with that RM.
3. A pending PO's allocation contributes to WO quota and produces
   `WORK_ORDER_ALLOCATION_OVERFLOW` for a competing allocation.
4. An RM on a pending Work Order-backed PO is absent from candidates.
5. Returning the pending PO to `DRAFT` through Request Correction preserves the
   same reservation protection.
6. A MANUAL PO remains intentionally non-blocking for candidate visibility,
   including when its status is pending.

The existing candidate-service test for active Work Order-backed POs should be
parameterized to cover both `DRAFT` and `PENDING_APPROVAL` instead of creating a
parallel fixture pattern.

### 7.2 Approval revalidation tests

1. Supplier soft-deleted after submit causes approval to fail atomically.
2. RM soft-deleted after submit causes approval to fail atomically.
3. A WO forced back to `DRAFT` through a direct test DB write causes approval to
   fail defensively.
4. A target PO submitted normally, followed by a competing cross-period
   allocation inserted directly by the test to represent legacy/bypass drift,
   causes approval to fail with `WORK_ORDER_ALLOCATION_OVERFLOW`.
5. Failed approval leaves status, version, pending approval decision, and number
   unchanged.
6. A failure before numbering does not consume a sequence number; the next
   healthy approval receives the next contiguous number.
7. Healthy approval still transitions to `ORDERED` and issues a number.

The cross-period quota test and sequence-preservation test are mandatory. They
prove respectively that approval defends against persisted drift that bypassed
the normal status-list guard and that a failed approval leaves numbering state
unchanged. Code review additionally verifies that revalidation is ordered before
the sequence lock; the sequence test alone cannot prove call order because the
transaction also rolls back sequence updates.

### 7.3 List and shared-contract tests

1. `scope=draft` returns `DRAFT` and `PENDING_APPROVAL` only.
2. Exact `status` overrides scope and returns only that status.
3. Default list excludes both `DRAFT` and `PENDING_APPROVAL`.
4. Raw-SQL search and normal Prisma pagination apply identical status rules.
5. Category permissions remain enforced for draft scope.
6. Shared schema accepts `draft` and `lifecycle`, rejects other scope values,
   treats scope as optional, and accepts scope with exact status.
7. Route integration accepts `?scope=draft`.

### 7.4 Frontend logic tests

1. Draft route normalization forces `scope=draft` and removes incoming status.
2. Draft table state sends `scope=draft` and no exact status.
3. Frontend service forwards scope as the canonical query parameter.
4. Lifecycle routes continue to send their exact lifecycle status.

### 7.5 Browser verification

Verify all three category-specific Draft pages:

- pending rows appear with the “Menunggu Approval” warning badge;
- pending rows expose Detail only;
- returning from pending detail preserves traceability;
- pending rows also appear in the approval inbox but not lifecycle lists;
- candidate rows no longer reappear while a PO is pending; and
- relevant loading, error, and empty states remain coherent.

## 8. Verification Gates

Run the affected package tests first, followed by repository package gates:

- canonical shared Purchase schema tests;
- backend PO service, candidate service, and route tests;
- frontend PO route, hook/state, and service tests;
- `bun run gate` in `apps/api`;
- `bun run gate` in `apps/web`; and
- the relevant shared-package gate or root command defined by repository
  scripts.

Capture `EXPLAIN (ANALYZE, BUFFERS)` evidence for the reservation query and
report browser verification separately from automated test success.

## 9. Acceptance Criteria

The change is complete when:

1. `PENDING_APPROVAL` participates in all three Purchase reservation guards.
2. A pending PO cannot release its RM or WO quota to a competing PO.
3. Approval revalidates supplier, RM, WO status, and WO quota atomically before
   sequence allocation.
4. Failed approval leaves the PO and number sequence unchanged.
5. Submit and approve share one commitment-precondition implementation.
6. Draft list queries return both `DRAFT` and `PENDING_APPROVAL` through the
   canonical `scope=draft` contract.
7. Default and lifecycle lists do not accidentally include pending approvals.
8. Pending POs remain visible and read-only in the Draft UI with an accurate
   status badge.
9. Forecast calculations remain unchanged.
10. Purchase documentation and required automated/browser verification agree
    with the delivered behavior.

## 10. SOP Compliance

### 10.1 Backend

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | `scope` is added only to `packages/shared/src/purchase/po/po.schema.ts`; no backend wire-schema mirror is created. |
| Schema 4-pair + Iron Law (R005) | Yes | The existing `QueryPurchaseOrderSchema`/`QueryPurchaseOrderDTO` pair is extended in place; no derived request/query export is introduced. |
| Mutation handler logActivity (R002) | N/A | No controller or mutation-handler shape changes; existing submit/approve activity and timeline behavior remains in the service transaction. |
| ≥2 mutations → `$transaction` (R003) | Yes | Submit and approve already run in `prisma.$transaction`; revalidation is inserted inside those existing transactions before mutation/numbering. |
| Single mutation try/catch (R007) | N/A | No new standalone single-mutation service is added. |
| ApiResponse not `c.json` (R004) | N/A | No controller response changes. |
| Route default export (R006) | N/A | No route registration or export changes. |
| DB-isolation — only service touches prisma (D1) | Yes | Reservation, list filtering, and approval revalidation remain in Purchase service files; frontend and shared code do not access Prisma. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Existing Purchase files are modified in place; no repository layer, cross-feature service import, or reverse dependency is introduced. |
| Index design (backend-database) | Yes — no schema change | Existing status, PO-item, allocation, RM, and WO fields already support these queries. The raw-SQL status-list change receives `EXPLAIN (ANALYZE, BUFFERS)` evidence; a migration is not invented. |
| Raw SQL safety (backend-service §B) | Yes | Status values remain parameterized and explicitly cast to `PurchaseOrderStatus`; `$queryRawUnsafe`, column-to-text casts, and untyped rows are prohibited. |
| HTTP status codes (backend-controller-routes) | N/A | Existing `ValidationError`/`ConflictError` mappings remain unchanged; no endpoint or status mapping is added. |
| Type safety — no `any`, `Record<string, any>`, bare `Function` (R001) | Yes | New constants, helper parameters, Prisma rows, and return values use existing `PurchaseOrderStatus`, `Prisma.TransactionClient`, locked-row, and allocation types. |
| No `z.coerce.*` — strict contract + shared validated boundary helpers (R009/F007) | Yes | `scope` is a strict `z.enum`; no coercion is required. |
| Testing — unit + integration (backend-testing) | Yes | Real-DB service tests cover reservation and approval invariants; route tests cover `scope=draft` parsing and response query echo. |
| Import pipeline (backend-import-pipeline) | N/A | No import, BullMQ, or Redis pipeline behavior. |
| Export CSV (backend-export-csv) | N/A | No export endpoint or file format behavior. |

### 10.2 Frontend

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no `any`, `as any`, `Record<string, any>`, bare `Function` (F001) | Yes | Draft scope uses the canonical `QueryPurchaseOrderDTO`; no escape-hatch type is introduced. |
| Return type `unknown` — use specific DTO (F006) | Yes | Existing typed table-state and service contracts remain; no exported `unknown` return is introduced. |
| Mutation-hook naming (F002) | N/A | No mutation hook is added or renamed. |
| Component ≤400 lines (F003, advisory) | Yes | Only small copy/fallback edits occur in the existing list component; no component expansion or new complex component is introduced. |
| `useMutation` explicit generic (F004) | N/A | No mutation is added or changed. |
| No schema mirror — import from `@erp/shared` (F005, BLOCKING) | Yes | Routes, service, and hooks continue importing `QueryPurchaseOrderSchema`/DTO directly from `@erp/shared`. |
| No `z.coerce.*` — strict contract, FE converts at form boundary (F007, BLOCKING) | Yes | Scope is already parsed by the shared strict enum; no FE schema or coercion is added. |
| No cross-feature `.service.ts` import (FS1) | Yes | All frontend changes remain inside `features/purchase/po`; no cross-feature transport dependency is introduced. |
| Layer direction (FL1-FL3) | Yes | Shared query schema feeds route normalization, service query params, table state, then components; no lower layer imports a component. |
| Leaf-prefix naming (FN1) | Yes | Existing file names are retained; no new submodule file is created. |

# Purchase Pending-Approval Commitment Guards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep `PENDING_APPROVAL` Purchase Orders reserved and visible, and revalidate drift-prone supplier/RM/WO state atomically before approval commits and issues a PO number.

**Architecture:** Add one canonical shared query scope and one backend reservation-status constant. Complete the database and shared-contract gates first, then implement backend reservation/approval behavior and frontend Draft-list consumers as parallel tracks. Preserve existing routes and error contracts; approval failures remain pending and number allocation stays last.

**Tech Stack:** Bun 1.3, TypeScript 6, Hono, Prisma 7/PostgreSQL, Zod 4 in `@erp/shared`, TanStack Start/Router/Query, React 19, Vitest/RTL, Bun test.

**Approved spec:** `docs/superpowers/specs/2026-09-28-purchase-pending-approval-commitment-guards-design.md`

---

## Execution Context

- Execution mode: `FULL EXECUTION` — user selected `1` on 2026-09-28
- Executor: `Codex inline` — current checkout explicitly selected by user; delegated workers were unavailable in this session
- Branch: `bugfix/po-pending-approval-guards`
- Base branch: `main`
- Database gate: `NO CHANGE` — Prisma schema at `06601a5`; existing enum/relations/indexes inspected, `bunx prisma validate` passed, schema diff empty
- Shared-contract commit: `5466fb7` — scope RED/GREEN and shared check passed; commit hooks passed
- Spec/plan commit: `06601a5` — includes the approved spec/plan and the parity allowlist repair; commit hooks passed
- K6: skipped unless the user explicitly answers the backend-testing confirmation gate with `yes`
- TestSprite: skipped unless the user explicitly answers the frontend-testing confirmation gate with `yes`

## Dependency Order And Ownership

```text
Task 0 baseline + spec/SOP repair
  → Task 1 database no-change gate
  → Task 2 shared query contract (commit handoff)
  → parallel consumer fork:
       Backend track: Task 3 → Task 4 → Task 5
       Frontend track: Task 6
  → Task 7 domain documentation + integration
  → Task 8 security/code reviews
  → Task 9 final verification and completion evidence
```

- Tasks 3–5 own `apps/api` Purchase files and backend tests.
- Task 6 owns `apps/web` Purchase files and frontend tests.
- Task 7 owns domain documentation only after both consumer tracks are green.
- No two workers may edit `po.service.ts`, `po.service.test.ts`, or the shared schema concurrently.
- Frontend work starts after Task 2's contract commit; it does not wait for a running backend or Tasks 3–5.

## File Map

| File | Responsibility |
|---|---|
| `apps/api/prisma/schema.prisma` | Inspection only: verify enum, relations, and indexes; no planned edit |
| `packages/shared/src/purchase/po/po.schema.ts` | Canonical `scope: "draft" | "lifecycle"` query contract |
| `packages/shared/src/purchase/po/po.schema.test.ts` | Contract validation and boundary tests |
| `apps/api/src/modules/application/purchase/po/po.service.ts` | Reservation statuses, shared commitment preconditions, approval revalidation, list-scope filters |
| `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts` | Consume canonical reservation statuses for candidate exclusion |
| `apps/api/src/test/purchase/po/po.service.test.ts` | Real-DB reservation, approval, numbering, and list-scope regressions |
| `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts` | Candidate exclusion for `DRAFT` and `PENDING_APPROVAL` |
| `apps/api/src/test/purchase/po/po.routes.test.ts` | `scope=draft` integration and echoed-query contract |
| `apps/web/src/features/purchase/po/components/lifecycle-route.tsx` | Normalize Draft routes to canonical scope and strip status |
| `apps/web/src/features/purchase/po/use.po.ts` | Draft table query state emits `scope=draft` |
| `apps/web/src/features/purchase/po/components/index.tsx` | Draft fallback query and empty-state copy |
| `apps/web/src/test/purchase/po/routes.test.ts` | Route normalization regression |
| `apps/web/src/test/purchase/po/use.po.test.tsx` | Draft table-state regression |
| `apps/web/src/test/purchase/po/po.service.test.ts` | Transport forwards canonical scope |
| `docs/App/purchase/business-flow.md` | Candidate/commitment/approval workflow source of truth |
| `docs/App/purchase/PRD.md` | PO lifecycle source of truth |

## Global Constraints

1. **Branch/hook integrity:** stay on `bugfix/po-pending-approval-guards`; never use `--no-verify`. Resolve or explicitly report the unrelated parity baseline before any commit.
2. **TDD:** backend, shared contract, frontend service/state/route logic require RED → GREEN → REFACTOR. Presentation-only empty-state copy uses browser evidence, not a placeholder component test.
3. **Database gate:** do not create a migration to satisfy process. Record existing `PurchaseOrderStatus`, `PurchaseOrder(status, po_date)`, `PurchaseOrder(status, updated_at, id)`, `PurchaseOrderItem(rm_id, po_id)`, and allocation indexes; use query-plan evidence for the raw SQL change.
4. **Shared contract first:** author `scope` only in `@erp/shared`; no backend/frontend mirror, no `z.coerce.*`, no derived DTO export. Commit this task before BE/FE consumers.
5. **Backend transaction/lock order:** preserve `PO + supplier → PO items → RM → WO → document sequence`. Revalidation runs inside existing transactions and before sequence allocation.
6. **Backend SQL/type safety:** use tagged `Prisma.sql`, explicit enum casts and row types, no `$queryRawUnsafe`, no `any`, no column `::text` cast.
7. **Error/lifecycle contract:** reuse current errors/messages; failed approval remains `PENDING_APPROVAL`, leaves version/decision/number unchanged, and uses Request Correction for recovery.
8. **Frontend architecture:** consume `QueryPurchaseOrderDTO` directly; no local schema, new mutation, auth/permission change, cross-feature service import, or query-key duplication.
9. **Forecast non-goal:** do not alter Forecast open-PO calculations or tests except to confirm no diff touches that module.
10. **Reviews:** complete backend/frontend security gates, layer code reviews, then whole-branch `requesting-code-review`; process findings through `receiving-code-review`.

## Skill Routing Decisions

| Layer/trigger | Required skill or decision |
|---|---|
| Context | `feature-context-load` before execution; approved spec, shared contract, Purchase neighbors, and current blocker are the context record. |
| Backend orchestrator | `backend-dev-flow`; Tasks 1–5 preserve database → schema → service → testing order. |
| Database | `backend-database`; Task 1 records a no-change decision rather than inventing a migration. |
| Shared contract | `backend-schema-dto` + `frontend-schema-dto`; Task 2 is the serialized handoff. |
| Backend service | `backend-service` + continuous `backend-type-safety`; Tasks 3–5. |
| Backend controller/routes | N/A — no handler or route registration changes; the existing query validator consumes the updated shared schema automatically. |
| Backend testing | `backend-testing`; real PostgreSQL/Redis, focused service and route tests. |
| Frontend service | `frontend-service`; Task 6 verifies existing transport forwards the new DTO field without changing endpoint logic. |
| Frontend query/route state | `frontend-query-hooks` + continuous `frontend-type-safety`; Task 6. |
| Frontend UI | `frontend-ui-design`; presentation change is copy-only and reuses the existing status badge/table. |
| Frontend testing | `frontend-testing`; logic TDD plus browser evidence for presentation. |
| Permissions/RBAC | N/A — no permission key, route guard, sidebar item, or action authorization changes. |
| Import/export/sheet sync | N/A — no file, queue, CSV, or Google Sheets behavior. |
| Component refactoring | N/A — no component approaches the 400-line trigger due to this change. |
| Security gates | `backend-security-review` and `frontend-security-review`; Task 8. |
| Code review | `backend-code-review`, `frontend-code-review`, then `requesting-code-review`; Task 8. |

## SOP Compliance

### Backend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Schema in `@erp/shared` only (R005/CS1) | Yes | Task 2 is the only query-schema writer; API consumes the DTO. |
| Schema 4-pair + Iron Law (R005) | Yes | Extend existing Query pair; no derivative export. |
| Mutation activity (R002) | N/A | No controller/mutation handler change. |
| ≥2 mutations transaction (R003) | Yes | Task 4 stays inside existing submit/approve transactions. |
| Single mutation mapping (R007) | N/A | No new standalone mutation. |
| ApiResponse/route default/status codes (R004/R006) | N/A | No controller/route shape change. |
| DB isolation (D1) | Yes | Prisma changes remain in service files. |
| Layer/naming/cycles (L1-L3, N1/N2, B1, C1/C2, S1) | Yes | Existing files only; candidate service already imports PO service namespace. |
| Index design | Yes, no-change expected | Task 1 records schema evidence; Task 3 records `EXPLAIN`. |
| Raw SQL safety | Yes | Task 3 uses parameterized enum values and typed rows. |
| Type safety (R001) | Yes | Tasks 3–5 load `backend-type-safety`; no escape casts. |
| No coercion (R009/F007) | Yes | Task 2 uses strict enum. |
| Unit + integration testing | Yes | Tasks 3–5 use real DB and route integration. |
| Import/export pipelines | N/A | No file/queue/export behavior. |

### Frontend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Strict typing (F001/F006) | Yes | Task 6 uses shared DTO and explicit existing service return contract. |
| Mutation hooks/generics (F002/F004) | N/A | No mutation change. |
| Component ≤400 lines (F003 advisory) | Yes | Only small edits in existing component; no extraction needed. |
| No schema mirror (F005) | Yes | Task 6 imports shared Query DTO/schema only. |
| No coercion (F007) | Yes | No local parser/coercion. |
| No cross-feature service import (FS1) | Yes | Purchase-local files only. |
| Layer direction (FL1-FL3) | Yes | Shared schema → route/table state → component. |
| Leaf-prefix naming (FN1) | Yes | No new frontend file. |

### Task 0: Establish Baseline And Unblock Documentation Commits

**REQUIRED SKILL:** `feature-context-load`, `systematic-debugging`

**Files:**
- Inspect: `docs/superpowers/specs/2026-09-28-purchase-pending-approval-commitment-guards-design.md`
- Inspect: `scripts/check-parity.ts` and its module-parity configuration
- Inspect: current working tree and staged diff

**Verification:** `bun run check:parity` from repository root → either PASS, or the same two pre-existing orphan errors are reproduced and resolved as an explicitly approved separate fix before commits.

- [x] **Step 1: Confirm branch and staged scope**

Run:

```bash
git symbolic-ref HEAD --short
```

Expected: branch is `bugfix/po-pending-approval-guards`; only approved spec/plan docs are staged before implementation; diff check is clean.

- [x] **Step 2: Reproduce the parity baseline**

Run:

```bash
bun run check:parity
```

Initial non-strict parity reported two Purchase docs-orphan warnings; pre-commit's strict mode reproduced them as errors. Root cause: static guide route/component are intentionally FE-only but missing from `scripts/parity/allowlist.ts`.

- [x] **Step 3: Resolve the blocker decision**

User approved the parity fix (`oke`). Added `(application)/purchase/docs` and `features/purchase/docs` to the documented FE-only allowlist. `bun run check:parity -- --strict` exits 0; `bun test scripts/__tests__/check-parity.integration.test.ts` passes 2/2; `git diff --check` exits 0.

- [x] **Step 4: Commit the approved spec once hooks pass**

```bash
git add docs/superpowers/specs/2026-09-28-purchase-pending-approval-commitment-guards-design.md
```

Expected: commit succeeds with hooks enabled.

Evidence: commit `06601a5` includes the approved spec and plan together with the narrowly scoped parity allowlist correction. Lefthook pre-commit strict parity/check-affected and commit-msg all passed. Non-strict baseline initially produced two warnings; strict pre-commit produced two errors before the allowlist correction.

### Task 1: Record The Database No-Change Gate

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`

**Files:**
- Inspect only: `apps/api/prisma/schema.prisma:34-41,731-748,851-901,923-953,995-1011`
- Update evidence: this plan's Execution Context/database-gate record

**Verification:** `bunx prisma validate` from `apps/api` → schema valid; `git diff -- apps/api/prisma/schema.prisma` → empty.

- [x] **Step 1: Inspect the existing contract and indexes**

Record that `PurchaseOrderStatus` already contains `PENDING_APPROVAL`; `RMWorkOrder` is unique by `(rm_id, month, year)`; Purchase Order status/date/list indexes, item RM/PO indexes, and allocation keys already exist.

- [x] **Step 2: Validate Prisma without editing it**

```bash
bunx prisma validate
```

Expected: Prisma reports the schema valid and the diff is empty. Set database gate to `NO CHANGE — existing enum/relations/indexes cover scope` with the inspected commit SHA.

Evidence: `bunx prisma validate` passed in `apps/api`. `PurchaseOrderStatus` already includes `PENDING_APPROVAL`; `RMWorkOrder` has unique `(rm_id, month, year)` and `(year, month, status)` index; `PurchaseOrder` has `(status, po_date)` and `(status, updated_at, id)`; `PurchaseOrderItem` has unique `(po_id, rm_id)` and `(rm_id, po_id)`; allocation has unique `(work_order_id, po_item_id)` and `(po_item_id)` index. `git diff -- apps/api/prisma/schema.prisma` is empty. No migration or generation needed.

### Task 2: Add And Commit The Shared Draft-Scope Contract

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `test-driven-development`

**Files:**
- Modify: `packages/shared/src/purchase/po/po.schema.ts:205-221`
- Modify: `packages/shared/src/purchase/po/po.schema.test.ts:257-266`

**Verification:** `bun test src/purchase/po/po.schema.test.ts && bun run check` from `packages/shared` → tests and type/convention checks pass.

- [x] **Step 1: Write the failing scope-contract test**

Add assertions beside the existing query-schema test:

```ts
test("accepts only canonical Purchase Order list scopes", () => {
  expect(QueryPurchaseOrderSchema.parse({ scope: "draft" })).toMatchObject({
    scope: "draft",
    page: 1,
    take: 25,
  });
  expect(QueryPurchaseOrderSchema.parse({ scope: "lifecycle", status: "ORDERED" }))
    .toMatchObject({ scope: "lifecycle", status: "ORDERED" });
  expect(QueryPurchaseOrderSchema.safeParse({ scope: "pending" }).success).toBe(false);
  expect(QueryPurchaseOrderSchema.safeParse({}).success).toBe(true);
});
```

- [x] **Step 2: Run RED**

```bash
bun test src/purchase/po/po.schema.test.ts --test-name-pattern "canonical Purchase Order list scopes"
```

Expected: FAIL because `scope` is stripped and the first result does not contain `scope`.

Observed: exactly the expected failure; parser stripped `scope: "draft"`.

- [x] **Step 3: Add the canonical field**

In `QueryPurchaseOrderSchema`, add:

```ts
scope: z.enum(["draft", "lifecycle"]).optional(),
```

Keep `status` as its existing optional exact enum. Do not add a local FE/BE mirror or derived DTO.

- [x] **Step 4: Run GREEN and shared gate**

```bash
bun test src/purchase/po/po.schema.test.ts
bun run check
```

Expected: both commands PASS.

Observed: `bun test src/purchase/po/po.schema.test.ts` 55 pass / 0 fail; `bun run check` passes conventions and TypeScript (`tsc --noEmit`).

- [x] **Step 5: Commit the contract handoff**

```bash
git add packages/shared/src/purchase/po/po.schema.ts packages/shared/src/purchase/po/po.schema.test.ts
```

Expected: commit succeeds. Record this SHA as `Shared-contract commit`; only now may Tasks 3–6 start.

Evidence: shared contract was committed as `5466fb7` before consumer work began.

### Task 3: Make Pending POs Hold RM And WO Reservations

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:50-54,1762-1780,2047-2085`
- Modify: `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:85-99`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts`
- Modify: `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts:79-111`

**Verification:** `bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/candidates/candidates.service.test.ts` from `apps/api` → reservation/candidate regressions pass against real PostgreSQL.

- [x] **Step 1: Write RED tests for pending reservations**

Add service scenarios that call `submitPurchaseOrder` without approving:

```ts
test("keeps pending approval allocations reserved across PO periods", async () => {
  const first = await createDraft({
    supplier_slug: "po-svc-supplier",
    po_date: inMonth(0, 11),
    items: [{
      rm_slug: RM_SLUG,
      ordered_qty: 60,
      manual_qty: 0,
      unit_price: 1000,
      allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }],
    }],
  }, ACTOR);
  await submitPurchaseOrder(first.slug, { expected_version: first.version }, ACTOR);

  await expect(createDraft({
    supplier_slug: "po-svc-supplier",
    po_date: inMonth(1, 11),
    items: [{
      rm_slug: RM_SLUG,
      ordered_qty: 50,
      manual_qty: 0,
      unit_price: 1000,
      allocations: [{ work_order_id: workOrderId, allocated_qty: 50 }],
    }],
  }, ACTOR))
    .rejects.toMatchObject({ statusCode: 409, code: "WORK_ORDER_ALLOCATION_OVERFLOW" });
});

test("blocks the same RM while another PO is pending approval", async () => {
  const first = await createDraft({
    supplier_slug: "po-svc-supplier",
    po_date: inMonth(0, 11),
    items: [{
      rm_slug: RM_SLUG,
      ordered_qty: 40,
      manual_qty: 0,
      unit_price: 1000,
      allocations: [{ work_order_id: workOrderId, allocated_qty: 40 }],
    }],
  }, ACTOR);
  await submitPurchaseOrder(first.slug, { expected_version: first.version }, ACTOR);

  await expect(createDraft({
    supplier_slug: "po-svc-supplier",
    po_date: inMonth(0, 11),
    items: [{
      rm_slug: RM_SLUG,
      ordered_qty: 10,
      manual_qty: 0,
      unit_price: 1000,
      allocations: [{ work_order_id: workOrderId, allocated_qty: 10 }],
    }],
  }, ACTOR))
    .rejects.toThrow("sudah masuk PO aktif");
});
```

Use existing fixture helpers/fields rather than introducing duplicate global setup. Add the equivalent `replaceDraft` assertion and a correction-to-`DRAFT` assertion.

Parameterize the candidate regression:

```ts
test.each(["DRAFT", "PENDING_APPROVAL"] as const)(
  "excludes an RM reserved by a %s Work Order-backed PO",
  async (status) => {
    // Existing FORECAST_WORK_ORDER fixture, with `status` supplied here.
    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(rows.map((row) => row.rm_slug)).not.toContain(rm.slug);
  },
);
```

Retain the MANUAL-PO visibility test and extend it to include pending status if fixture reuse stays clear.

- [x] **Step 2: Run RED**

```bash
bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/candidates/candidates.service.test.ts
```

Expected: new pending-status cases FAIL because the three hard-coded status lists omit `PENDING_APPROVAL`.

- [x] **Step 3: Add the reservation constant and consumers**

Add beside `MUTABLE_ORDERED_PO_STATUSES`:

```ts
export const RESERVING_PO_STATUSES: readonly PurchaseOrderStatus[] = [
  "DRAFT",
  "PENDING_APPROVAL",
  "ORDERED",
  "PARTIALLY_RECEIVED",
];
```

Use `[...RESERVING_PO_STATUSES]` in Prisma filters and `poService.RESERVING_PO_STATUSES` in candidates. For raw SQL, use parameterized enum expressions:

```ts
const reservingStatuses = Prisma.join(
  RESERVING_PO_STATUSES.map((status) => Prisma.sql`${status}::"PurchaseOrderStatus"`),
);
// ... AND po.status IN (${reservingStatuses})
```

Do not cast `po.status` to text.

- [x] **Step 4: Run GREEN**

```bash
bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/candidates/candidates.service.test.ts
bun run typecheck
```

Expected: focused tests and typecheck PASS.

- [x] **Step 5: Capture query-plan evidence**

Run `EXPLAIN (ANALYZE, BUFFERS)` against the generated reservation-query shape on the development/test dataset, with representative WO IDs. Record the plan and confirm no new column `::text` cast and no avoidable full-table scan. If the parameterized enum list degrades the plan, keep the explicit enum SQL list and add a comment tying it to `RESERVING_PO_STATUSES`; rerun tests and EXPLAIN.

Evidence: `NODE_ENV=development bun scripts/po-reservation-explain.tmp.ts` ran the parameterized query using representative ID `1`. PostgreSQL used `po_work_order_allocations_work_order_id_po_item_id_key`, `purchase_order_items_id_po_id_key`, and `purchase_orders_pkey`; the status predicate remains an enum-array filter (no column `::text` cast). The query completed in 0.051 ms with 2 shared-buffer hits and no sequential table scan. The local dataset returned no allocation rows for ID 1, so the plan confirms access paths but not populated-table selectivity.

- [x] **Step 6: Commit the reservation fix**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts \
  apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts \
  apps/api/src/test/purchase/po/po.service.test.ts \
  apps/api/src/test/purchase/po/candidates/candidates.service.test.ts
```

### Task 4: Revalidate Commitment Preconditions Before Approval Numbering

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:2306-2503`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts:2164-2289` and approval test section

**Verification:** `bun test --serial src/test/purchase/po/po.service.test.ts --test-name-pattern "approval|pending|sequence|commitment"` from `apps/api` → all new approval regressions pass.

- [x] **Step 1: Write RED tests for external-state drift**

Add tests with the existing create/submit/approve helpers:

```ts
test("rejects approval when the supplier was deactivated after submit", async () => {
  const draft = await createDraft(draftPayload(), ACTOR);
  const pending = await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, ACTOR);
  await prisma.supplier.update({ where: { id: supplierId }, data: { deleted_at: new Date() } });

  await expect(approvePurchaseOrder(pending.slug, { expected_version: pending.version }, `${ACTOR}.approver`))
    .rejects.toThrow("Supplier tidak ditemukan atau tidak aktif");
  expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: pending.slug } }))
    .toMatchObject({ status: "PENDING_APPROVAL", version: pending.version, po_number: null });
});
```

Repeat for RM deactivation and a directly forced WO `DRAFT`. Assert the pending `PurchaseApproval.decision` remains `PENDING`.

- [x] **Step 2: Write the mandatory cross-period quota RED test**

Submit the target PO normally. Then use Prisma only inside the test to insert a
competing cross-period PO item/allocation in a reserving status, representing a
legacy row or direct repair that bypassed the normal create/submit guards.
Approving the target must reject:

```ts
await expect(
  approvePurchaseOrder(
    pending.slug,
    { expected_version: pending.version },
    `${ACTOR}.approver`,
  ),
).rejects.toMatchObject({
  statusCode: 409,
  code: "WORK_ORDER_ALLOCATION_OVERFLOW",
});
```

Assert the target stays pending with no number. This test proves defence against
persisted drift; normal service creation of the competing PO is already blocked
by Task 3 and must not be used as setup.

- [x] **Step 3: Write the sequence-preservation RED test**

Seed/read the period sequence, trigger a failed approval, then approve a healthy
pending PO in the same period. Assert the failed PO receives no number, the
persisted counter is unchanged after its rolled-back transaction, and the
healthy PO receives the exact next number. This verifies preserved numbering
state; code inspection/review separately verifies that revalidation appears
before `lockPurchaseDocumentSequence`.

- [x] **Step 4: Run RED**

```bash
bun test --serial src/test/purchase/po/po.service.test.ts --test-name-pattern "approval|pending|sequence|commitment"
```

Expected: drift/quota tests FAIL because approval currently jumps directly to numbering; healthy approval regression remains green.

- [x] **Step 5: Extract one typed commitment helper**

Import the generated allocation model type if needed and add a private helper:

```ts
async function assertCommitmentPreconditions(
  tx: Prisma.TransactionClient,
  po: LockedPurchaseOrderRow,
  items: readonly LockedPurchaseOrderItemRow[],
): Promise<POWorkOrderAllocation[]> {
  // Move the existing supplier-active, RM-active, allocation, WO-status,
  // and competing-reservation checks here without changing messages/codes.
  // Always call fetchReservedByWorkOrder(tx, workOrderIds, po.id).
}
```

Use sorted unique RM/WO IDs and existing lock helpers. Do not include the closed-month, warehouse, exchange-rate, or totals checks.

- [x] **Step 6: Replace submit's duplicated external checks**

After locking items, call the helper and use its returned allocations for source/quota-dependent calculations. Retain submit-only checks and recalculation. Do not query allocations a second time.

- [x] **Step 7: Insert approval revalidation before numbering**

After SoD passes:

```ts
const items = await lockPurchaseOrderItems(tx, po.id);
await assertCommitmentPreconditions(tx, po, items);
const periodKey = formatPeriodKey(po.po_date);
```

Sequence allocation remains after this call. Do not mutate status, approval decision, or version on failure.

- [x] **Step 8: Run GREEN and regression tests**

Evidence: approval drift/quota/sequence regression tests pass; the complete focused Purchase PO service/candidate/route run passed 190/190, and API typecheck passed.

```bash
bun test --serial src/test/purchase/po/po.service.test.ts
bun run typecheck
```

Expected: all service tests and typecheck PASS; cross-period drift is rejected,
numbering state is preserved, and source inspection confirms revalidation is
before sequence locking.

- [x] **Step 9: Commit approval revalidation**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts \
  apps/api/src/test/purchase/po/po.service.test.ts
```

### Task 5: Implement Backend Draft Scope In Prisma And Search Paths

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:1364-1477`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts:1478-1546`
- Modify: `apps/api/src/test/purchase/po/po.routes.test.ts:290-323`

**Verification:** `bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts` from `apps/api` → normal/search/route scope behavior passes.

- [x] **Step 1: Write RED list-scope tests**

Create one PO per relevant status and assert:

```ts
const draftScope = await list({ scope: "draft", page: 1, take: 25 });
expect(new Set(draftScope.items.map((item) => item.status)))
  .toEqual(new Set(["DRAFT", "PENDING_APPROVAL"]));

const exact = await list({ scope: "draft", status: "DRAFT", page: 1, take: 25 });
expect(exact.items.every((item) => item.status === "DRAFT")).toBe(true);

const lifecycleDefault = await list({ page: 1, take: 25 });
expect(lifecycleDefault.items.some((item) =>
  item.status === "DRAFT" || item.status === "PENDING_APPROVAL",
)).toBe(false);
```

Repeat the scope/default assertions with a non-empty `search` so the raw-SQL branch is exercised.

- [x] **Step 2: Update the route test to RED**

Change the request to `?category=FRAGRANCE&scope=draft&page=1&take=25`, include both Draft and Pending fixtures, and expect echoed query:

```ts
expect(body.query).toMatchObject({
  category: "FRAGRANCE",
  scope: "draft",
  page: 1,
  take: 25,
});
```

- [x] **Step 3: Run RED**

```bash
bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts
```

Expected: scope tests FAIL because service ignores `scope` and defaults still include pending.

- [x] **Step 4: Implement one precedence calculation used by both paths**

Derive the effective status filter once:

```ts
const statusFilter: Prisma.PurchaseOrderWhereInput["status"] = query.status
  ?? (query.scope === "draft"
    ? { in: ["DRAFT", "PENDING_APPROVAL"] }
    : { notIn: ["DRAFT", "PENDING_APPROVAL"] });
```

Use it in the Prisma `where`. In raw SQL preserve exact precedence:

```ts
const statusSql = query.status
  ? Prisma.sql`po.status = ${query.status}::"PurchaseOrderStatus"`
  : query.scope === "draft"
    ? Prisma.sql`po.status IN ('DRAFT', 'PENDING_APPROVAL')`
    : Prisma.sql`po.status NOT IN ('DRAFT', 'PENDING_APPROVAL')`;
```

Use `AND ${statusSql}`. Preserve category, date, supplier, RM, payment, pagination, and sorting behavior.

- [x] **Step 5: Run GREEN**

Evidence: API list/search/route tests are included in the 190/190 focused run; it covers draft scope, exact status precedence, lifecycle default, raw search path, and route echo. API typecheck passed.

```bash
bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts
bun run typecheck
```

Expected: tests and typecheck PASS for exact/default/draft scope in both query branches.

- [x] **Step 6: Commit backend list scope**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts \
  apps/api/src/test/purchase/po/po.service.test.ts \
  apps/api/src/test/purchase/po/po.routes.test.ts
```

### Task 6: Move The Frontend Draft List To Canonical Scope

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`, `test-driven-development`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/lifecycle-route.tsx:16-34`
- Modify: `apps/web/src/features/purchase/po/use.po.ts:229-243`
- Modify: `apps/web/src/features/purchase/po/components/index.tsx:26-35,179-183,214-218`
- Modify: `apps/web/src/test/purchase/po/routes.test.ts:161-183`
- Modify: `apps/web/src/test/purchase/po/use.po.test.tsx:305-338`
- Modify: `apps/web/src/test/purchase/po/po.service.test.ts:160-169`

**Verification:** `bunx vitest run src/test/purchase/po/routes.test.ts src/test/purchase/po/use.po.test.tsx src/test/purchase/po/po.service.test.ts` from `apps/web` → frontend scope logic passes.

- [x] **Step 1: Write RED route-normalization assertions**

Replace the old Draft exact-status assertion with:

```ts
expect(validateSearch({ status: "RECEIVED", category: "LOCAL" })).toMatchObject({
  scope: "draft",
  category,
  page: 1,
});
expect(validateSearch({ status: "RECEIVED", category: "LOCAL" }).status).toBeUndefined();
```

- [x] **Step 2: Write RED table-state assertions**

Replace the three `status === "DRAFT"` tests with one parameterized expectation that incoming `undefined`, `ORDERED`, or `DRAFT` produces:

```ts
expect(result.current.queryParams.scope).toBe("draft");
expect(result.current.queryParams.status).toBeUndefined();
```

- [x] **Step 3: Write the RED transport assertion**

Call:

```ts
await poService.list({ page: 1, take: 25, scope: "draft", category: "IMPORT" });
```

and assert `searchParams` contains `scope: "draft"`, `category: "IMPORT"`, and no `status`.

- [x] **Step 4: Run RED**

```bash
bunx vitest run src/test/purchase/po/routes.test.ts src/test/purchase/po/use.po.test.tsx src/test/purchase/po/po.service.test.ts
```

Expected: route/table tests FAIL because Draft still pins exact `DRAFT`; transport assertion exposes old call shape.

- [x] **Step 5: Normalize Draft routes and table state**

In `normalizePurchaseOrderDraftSearch`, override any incoming status with
`undefined` before parsing:

```ts
return QueryPurchaseOrderSchema.parse({
  ...DEFAULT_QUERY,
  ...search,
  status: undefined,
  category,
  scope: "draft",
});
```

In `usePurchaseOrderTableState`, build Draft query params with `scope: "draft"` and `status: undefined`. Update the component fallback to `{ category, scope: "draft", page: 1, take: 25 }`.

- [x] **Step 6: Update presentation copy only**

Change Draft copy to describe both states and set the empty title to:

```text
Belum ada draft atau PO menunggu approval
```

Do not modify the existing status badge or row actions; both already satisfy the design.

- [x] **Step 7: Run GREEN and frontend typecheck**

Evidence: focused frontend Purchase PO route/query/service tests passed 51/51; `bun run typecheck` passed in `apps/web`.

```bash
bunx vitest run src/test/purchase/po/routes.test.ts src/test/purchase/po/use.po.test.tsx src/test/purchase/po/po.service.test.ts
bun run typecheck
```

Expected: focused tests and typecheck PASS.

- [x] **Step 8: Commit frontend scope consumption**

```bash
git add apps/web/src/features/purchase/po/components/lifecycle-route.tsx \
  apps/web/src/features/purchase/po/use.po.ts \
  apps/web/src/features/purchase/po/components/index.tsx \
  apps/web/src/test/purchase/po/routes.test.ts \
  apps/web/src/test/purchase/po/use.po.test.tsx \
  apps/web/src/test/purchase/po/po.service.test.ts
```

### Task 7: Update Purchase Domain Documentation And Integrate Tracks

**REQUIRED SKILL:** `module-documentation`, `backend-service`, `frontend-query-hooks`

**Files:**
- Modify: `docs/App/purchase/business-flow.md:42,71,180-212,434`
- Modify: `docs/App/purchase/PRD.md:91`
- Inspect: all files changed by Tasks 2–6

**Verification:** `git diff --check && rg -n "PENDING_APPROVAL|titik komitmen|scope=draft" docs/App/purchase docs/superpowers/specs` from root → docs contain the approved lifecycle/guard semantics and diff is clean.

- [x] **Step 1: Update lifecycle and candidate rules**

Document `DRAFT → PENDING_APPROVAL → ORDERED → PARTIALLY_RECEIVED → RECEIVED`, with `CANCELLED` as applicable terminal behavior. Candidate/active-PO commitment statuses become `DRAFT`, `PENDING_APPROVAL`, `ORDERED`, `PARTIALLY_RECEIVED` for Work Order-backed/MIXED POs.

- [x] **Step 2: Rewrite the commitment-point section**

Split submit from approval:

- submit validates current draft and creates a pending approval attempt;
- approval revalidates supplier, RM, WO status, and competing WO reservations under locks;
- closed-month is not rerun so month-boundary approval remains possible;
- number issuance occurs only after successful revalidation.

State explicitly that Forecast open-PO calculations remain unchanged.

Evidence: business-flow now documents that the closed-month check runs at submit only; Forecast open-PO calculations are unchanged.

- [x] **Step 3: Update the operation matrix**

Record approve permission/status/version/SoD and external-state revalidation. Do not claim a new permission, endpoint, or error code.

- [x] **Step 4: Integration diff review**

Check that both consumer tracks use the Task 2 DTO, no Forecast file changed, and no hard-coded three-status reservation list remains in Purchase code:

```bash
rg -n 'DRAFT.*ORDERED.*PARTIALLY_RECEIVED' apps/api/src/modules/application/purchase/po
git diff --name-only main...HEAD
git diff --check
```

Expected: intentional lifecycle-only lists are explained; the three reservation guards share the new constant; no Forecast production file appears.

- [x] **Step 5: Commit documentation**

```bash
git add docs/App/purchase/business-flow.md docs/App/purchase/PRD.md
```

### Task 8: Run Security And Code Review Gates

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `receiving-code-review`

**Files:**
- Review: complete diff from merge base to HEAD
- Update only files implicated by verified findings

**Verification:** review evidence records zero unresolved blocking findings and cites the reviewed commit range.

- [x] **Step 1: Backend security gate**

Review raw SQL parameterization, exact-status/scope input validation, transaction boundaries, lock order, authorization unchanged, and response exposure. Record findings. Stop for explicit go-ahead before applying security-review fixes, even in FULL mode.

Evidence: `scope` is parsed by the shared Zod query schema and existing query validation middleware; every new SQL value is parameterized with `Prisma.sql`/`Prisma.join`, enum statuses stay typed, and no indexed status column is cast to text. Submit/approve use the existing transaction and lock order, approval revalidation occurs before sequence locking, and route authorization/response DTOs are unchanged. No upload/worker surface was added. Findings: none.

- [x] **Step 2: Frontend security gate**

Confirm no token storage, redirects, untrusted HTML, permission changes, or `VITE_*` variables were introduced. Record N/A items with reasons. Stop for explicit go-ahead before applying security-review fixes.

Evidence: changes only normalize/list query state and copy. No token storage, redirect, HTML rendering, permission or route changes, or `VITE_*` configuration were added. Existing API service and server authorization remain the trust boundary. Findings: none.

- [x] **Step 3: Layer code reviews**

Run backend and frontend pending-change review after focused tests are green. Verify SOP evidence, TDD coverage, type safety, raw SQL, route normalization, and no dead/duplicate status logic.

Backend pending-change review completed against `docs/conventions/sop-design-rules.md` and the SQL/repository/architecture references after the security and testing gates. Findings: none. Frontend pending-change review found no functional, type-safety, security, or contract issues. Its optional indentation nit at `apps/web/src/test/purchase/po/use.po.test.tsx:308-320` was explicitly approved to remain.

- [x] **Step 4: Whole-branch review**

Run `requesting-code-review` over `git merge-base main HEAD..HEAD`. Process every finding via `receiving-code-review`; verify technically before changing code. Rerun affected focused tests after fixes.

Evidence: reviewed base `0c803b682d6440791c4dd962e5adf6e1777b07c7` through the current worktree, including uncommitted consumer and documentation changes. One required test-coverage gap was found: replacement with an RM held by a pending PO, and reservation after Request Correction, lacked explicit regressions. Added both real-DB cases in `apps/api/src/test/purchase/po/po.service.test.ts`; focused rerun passed. No production-code change was needed. No other feature findings remained. An independent reviewer dispatch failed because the collaboration service returned a permission error, so the whole-branch review was completed manually. The user approved leaving the optional formatting nit unchanged.

### Task 9: Execute Fresh Final Verification And Browser Evidence

**REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `webapp-testing`, `verification-before-completion`

**Files:**
- Verify only, except fixes for reproducible failures
- Evidence: plan/verification report entries for commands, SHAs, results, browser matrix, and remaining risks

**Verification:** all commands below exit 0; browser matrix passes or blocked cases are reported without a completion claim.

- [x] **Step 1: Run shared and backend focused suites fresh**

```bash
# packages/shared
bun test src/purchase/po/po.schema.test.ts
bun run gate

# apps/api
bun test --serial src/test/purchase/po/po.service.test.ts \
  src/test/purchase/po/candidates/candidates.service.test.ts \
  src/test/purchase/po/po.routes.test.ts
bun run gate
```

Expected: all PASS against the canonical test DB/Redis. If localhost is sandbox-blocked, rerun the same command in an allowed terminal; never substitute mocks.

Evidence: `bun test src/purchase/po/po.schema.test.ts` passed 55/55 and `bun run gate` passed 303 shared tests plus conventions/typecheck. `bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/candidates/candidates.service.test.ts src/test/purchase/po/po.routes.test.ts` passed 192/192 against the real test DB/Redis, including both added review regressions. `bun run gate` passed API conventions, 21 architecture assertions, and typecheck.

- [x] **Step 2: Run frontend suites fresh**

```bash
# apps/web
bunx vitest run src/test/purchase/po/routes.test.ts \
  src/test/purchase/po/use.po.test.tsx \
  src/test/purchase/po/po.service.test.ts
bun run gate
bun run test:ui
```

Expected: focused tests, logic gate, and existing UI suite PASS.

Evidence: the three focused Purchase PO files passed 51/51; `bun run gate` passed conventions, architecture, typecheck, and 677 logic tests; `bun run test:ui` passed 640 tests.

- [x] **Step 3: Run root gates**

```bash
bun run check:workflow
bun run check:parity
bun run check:security
```

Expected: all checks PASS; working tree contains only intended evidence changes, or is clean after final commit.

Evidence: `bun run check:workflow` reported 0 errors; `bun run check:parity` reported 0 errors and 0 warnings; `bun run check:security` passed (5 changed files, 0 security scopes).

- [x] **Step 4: Prepare the browser case matrix before launching servers**

Record these cases with actor permission, exact fixture, read/write scope, expected UI/API, viewport/accessibility checks, and cleanup:

| ID | Case | Expected |
|---|---|---|
| UI-1 | Category Draft list with DRAFT + pending fixtures | both visible; pending badge says “Menunggu Approval” |
| UI-2 | Pending row actions | Detail only; no edit/delete action |
| UI-3 | Open pending detail then Back | returns to category Draft list containing the same PO |
| UI-4 | Approval inbox cross-check | pending PO appears in inbox and Draft list |
| UI-5 | Lifecycle lists | pending PO absent from ORDERED/PARTIALLY_RECEIVED/RECEIVED/CANCELLED lists |
| UI-6 | Candidate list | RM allocated by pending Work Order-backed PO absent |
| UI-7 | Empty/error/loading and responsive/keyboard checks | copy coherent; badge contrast and Detail focus usable |

Do not create or mutate dev fixtures without explicit confirmation of data safety.

Disposition: browser verification was explicitly declined by the user in favor of backend and frontend automated tests only. No browser server or fixture was started/created/changed.

- [x] **Step 5: Run browser verification in one lifecycle**

Use the `webapp-testing` skill and frontend-testing browser helper against the authenticated app on port 3001. Capture screenshots and console/request errors. If fixtures/credentials are unavailable, mark exact cases blocked; do not claim visual completion.

Not run per the user's instruction: “jangan menjalankan $webapp-testing cukup unit test BE dan FE”. Visual/browser acceptance criteria remain unverified.

- [x] **Step 6: Clean browser caches**

```bash
rm -rf apps/web/node_modules/.vite /tmp/erp-browser-evidence /tmp/playwright*
```

Not applicable: no browser session or new browser artifacts were created; existing caches/artifacts were left untouched.

- [x] **Step 7: Final evidence and commit**

Invoke `verification-before-completion`, map each acceptance criterion to fresh evidence, then inspect status/diff/log before committing any review/evidence fixes. Never claim ready for PR while parity/security/gates or browser-required evidence are unresolved.

Commit scope follows the user's explicit request to commit all current uncommitted changes, including the intentional deletions under `apps/api/k6/`, `apps/web/docs/superpowers/`, and `scripts/e2e/`. Removed the four `test:k6:*` package scripts because their target files were among those intentional deletions. Browser verification was omitted by user instruction, so this commit does not establish visual completion or Ready-for-PR status.

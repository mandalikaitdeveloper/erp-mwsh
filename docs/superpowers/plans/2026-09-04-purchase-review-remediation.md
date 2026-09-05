# Purchase Review Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix Purchase review findings 1–8: prevent financial data loss, enforce candidate-scope authorization consistently, correct audit/type/error handling, remove sequential master-price writes, expand route coverage, and eliminate frontend wire-schema mirrors.

**Architecture:** The existing shared Purchase schemas remain the contract source. Backend and frontend are independent tracks because the contract is already committed; backend changes stay in Purchase services/controllers/tests, while frontend dialogs consume shared schemas directly. Candidate draft replacement remains the existing locked `replaceDraft` flow, with current charges and payment terms explicitly carried forward.

**Tech Stack:** Bun, Hono, Prisma 7/PostgreSQL, Redis, Zod, React 19, TanStack Query, React Hook Form, Vitest/RTL.

---

## File Map

### Backend

- Modify `apps/api/src/modules/application/purchase/po/candidates/candidate-draft.service.ts` — preserve financial children during candidate merge; keep the existing candidate scope assertion.
- Modify `apps/api/src/modules/application/purchase/po/candidates/general-local/general-local.service.ts` — validate Local supplier-comparison scope in a transaction.
- Modify `apps/api/src/modules/application/purchase/po/candidates/general-import/general-import.service.ts` — validate Import supplier-comparison scope in a transaction.
- Modify `apps/api/src/modules/application/purchase/po/po.service.ts` — concrete timeline input type, Prisma error mapping, and batched master-price updates.
- Modify `apps/api/src/modules/application/purchase/po/receipt/receipt.controller.ts` — classify reversal audit as `UPDATE`.
- Modify `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts` — Local/Import scope and financial-preservation route regressions.
- Modify `apps/api/src/test/purchase/po/candidates/general-local/general-local.service.test.ts` — Local comparison scope regression.
- Modify `apps/api/src/test/purchase/po/candidates/general-import/general-import.service.test.ts` — Import comparison scope regression.
- Modify `apps/api/src/test/purchase/po/po.service.test.ts` — concrete timeline, error mapping, and master-price regressions.
- Modify `apps/api/src/test/purchase/receipt/receipt.routes.test.ts` — reversal audit action assertion and receipt route status coverage.
- Modify or add focused route tests under `apps/api/src/test/purchase/po/` only where existing suites do not cover the exact endpoint.

### Frontend

- Modify `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx` — derive cancel form contract from shared `RequestPurchaseOrderSchema`.
- Modify `apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx` — derive amend request fields from shared contract; retain only form/UI-specific state locally.
- Modify `apps/web/src/features/purchase/po/receipt/components/receipt-dialog.tsx` — keep shared receipt request schema as the wire contract and remove duplicate request-shape declarations.
- Modify `apps/web/src/test/purchase/po/components/po-actions.test.tsx` — preserve existing valid payload assertions after schema migration.
- Modify `apps/web/src/test/purchase/po/receipt/receipt-dialog.test.tsx` — verify shared-schema-compatible receipt submission.

### Documentation

- Create and commit this plan at `docs/superpowers/plans/2026-09-04-purchase-review-remediation.md`.

## Global Constraints

- Use Bun commands only: `bun test`, `bun run check`, `bun run typecheck`, and `bunx turbo run gate`.
- Production code must not add `any`, `as any`, lazy domain `unknown`, `z.coerce.*`, or untyped raw SQL rows.
- Shared Purchase schemas remain the only wire-contract source; no new local Request/Response/Query/Param mirror is allowed.
- Every mutation remains inside the existing transaction boundary when it changes multiple rows/tables.
- Every mutating controller continues to call `logActivity` after service success and before `sendSuccess`.
- Prisma duplicate/not-found/FK errors must use existing `apps/api/src/lib/prisma-errors.ts` predicates where the reviewed operation can raise them.
- No raw SQL string concatenation; use Prisma tagged templates and `Prisma.join`/`unnest`.
- Route tests must use the real test database/Redis and `app.request()`, with `TEST_STAFF_ID`/`TEST_SUPERADMIN_ID` tokens.
- Backend and frontend tracks may run in parallel. Tests that must precede implementation remain sequential within their own task.
- Findings 9–18 are explicitly out of scope for this plan.

## Backend Track

### Task 1: Add failing candidate-preservation regression

**REQUIRED SKILL:** `backend-testing`, `backend-service`, `backend-type-safety`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts`

- [ ] **Step 1: Add one failing route test** to the existing `fragrance candidate scoped workflow` suite. Seed/create a draft with one charge and two payment terms before the second `add()` call, then assert the response still contains both children and the recalculated total. Use the existing `body()` and `add()` helpers. The assertions must be explicit:

```ts
test("adding a candidate preserves existing charges, payment terms, and total", async () => {
  const created = await add(fragranceRm, body(fragranceSupplier, 2));
  expect(created.status).toBe(201);
  const first = PoEnvelopeSchema.parse(await created.json()).data;

  await prisma.purchaseOrderCharge.create({
    data: {
      slug: `${prefix}charge`, po_id: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: first.slug } })).id,
      label: "Handling", charge_type: "FIXED", amount: 25, amount_idr: 25, sort_order: 0,
    },
  });
  await prisma.purchaseOrderPaymentTerm.createMany({
    data: [
      { slug: `${prefix}term-1`, po_id: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: first.slug } })).id, percent_of_total: 50, due_date: new Date("2026-09-10"), amount: 12.5, amount_idr: 12.5, sort_order: 0 },
      { slug: `${prefix}term-2`, po_id: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: first.slug } })).id, percent_of_total: 50, due_date: new Date("2026-09-20"), amount: 12.5, amount_idr: 12.5, sort_order: 1 },
    ],
  });

  const merged = await add(fragranceRm, body(fragranceSupplier, 3));
  expect(merged.status).toBe(201);
  const second = PoEnvelopeSchema.parse(await merged.json()).data;
  expect(second.charges).toHaveLength(1);
  expect(second.payment_terms).toHaveLength(2);
  expect(second.total_amount).toBe(2025);
});
```

Use fixture values consistent with the actual current total/rounding if the test fixture exposes a different persisted amount; the required behavior is child preservation and total = subtotal + preserved charge.

- [ ] **Step 2: Run the focused test and verify the expected failure**

Run from `apps/api`:

```bash
bun test src/test/purchase/po/candidates/buckets.routes.test.ts --test-name-pattern="preserves existing charges"
```

Expected: FAIL because `addCandidateToDraft` calls `replaceDraft` without `charges` and `payment_terms`.

### Task 2: Implement candidate financial preservation

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/candidates/candidate-draft.service.ts:125-134`

- [ ] **Step 1: Pass existing financial inputs into `replaceDraft`**. Map `detail.charges` into `ChargeInput` values and `detail.payment_terms` into `{ percent_of_total, due_date }` values. Use the existing `PurchaseOrderDraftInput` type and import the concrete input types from `po.service.ts` if needed. Do not pass response-only fields such as child slugs, computed amounts, status, or `paid_at`.

```ts
charges: detail.charges?.map((charge) => charge.percent_value === null
  ? { label: charge.label, charge_type: "FIXED", fixed_amount: charge.amount }
  : { label: charge.label, charge_type: "PERCENT", percent_value: charge.percent_value }),
payment_terms: detail.payment_terms?.map((term) => ({
  percent_of_total: term.percent_of_total,
  due_date: term.due_date,
})),
```

The existing `replaceDraft` calculation remains authoritative and recalculates amounts against the new total.

- [ ] **Step 2: Run the regression and the existing candidate suite**

```bash
bun test src/test/purchase/po/candidates/buckets.routes.test.ts --test-name-pattern="preserves existing charges"
bun test src/test/purchase/po/candidates/buckets.routes.test.ts
```

Expected: PASS, including concurrent candidate tests.

- [ ] **Step 3: Commit**

```bash
```

### Task 3: Add failing Local/Import scope tests

**REQUIRED SKILL:** `backend-testing`, `backend-security-review`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts`

- [ ] **Step 1: Add Local and Import comparison requests** using the existing seeded `local` and `import` RMs. Assert:
  - Local token requesting the Import RM returns 403.
  - Import token requesting the Local RM returns 403.
  - The matching category path remains 200.

```ts
test("supplier comparison enforces Local and Import candidate scope", async () => {
  const localToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: actor });
  const importToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:import:read"], is_system: false, email: actor });

  expect((await app.request(`/api/app/purchase/po/candidates/general/local/${prefix}import/suppliers`, { headers: auth(localToken) })).status).toBe(403);
  expect((await app.request(`/api/app/purchase/po/candidates/general/import/${prefix}local/suppliers`, { headers: auth(importToken) })).status).toBe(403);
});
```

- [ ] **Step 2: Run the focused test before implementation**

```bash
bun test src/test/purchase/po/candidates/buckets.routes.test.ts --test-name-pattern="Local and Import candidate scope"
```

Expected: FAIL because Local/Import comparison services currently only filter supplier rows and do not assert candidate scope.

### Task 4: Implement shared candidate scope enforcement

**REQUIRED SKILL:** `backend-service`, `backend-security-review`, `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/candidates/general-local/general-local.service.ts`
- Modify: `apps/api/src/modules/application/purchase/po/candidates/general-import/general-import.service.ts`

- [ ] **Step 1: Wrap Local comparison in a transaction**:

```ts
export const listGeneralLocalSuppliers = (rmSlug: string): Promise<ResponsePurchaseRmSupplierCompareDTO> =>
  prisma.$transaction(async (tx) => {
    await assertCandidateScope(tx, rmSlug, { is_fragrance: false, source: "LOCAL" });
    return listSuppliersForRmWithClient(tx, rmSlug, { is_fragrance: false, source: "LOCAL" });
  });
```

- [ ] **Step 2: Apply the identical pattern to Import** with `{ is_fragrance: false, source: "IMPORT" }`.
- [ ] **Step 3: Run scope tests and existing candidate suites**

```bash
bun test src/test/purchase/po/candidates/buckets.routes.test.ts
bun test src/test/purchase/po/candidates/general-local/general-local.service.test.ts
bun test src/test/purchase/po/candidates/general-import/general-import.service.test.ts
```

Expected: PASS, including existing 401/403/category-isolation coverage.

- [ ] **Step 4: Commit**

```bash
```

### Task 5: Correct reversal audit classification

**REQUIRED SKILL:** `backend-controller-routes`, `backend-testing`, `backend-security-review`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/receipt/receipt.controller.ts:45-49`
- Modify: `apps/api/src/test/purchase/receipt/receipt.routes.test.ts:153-174`

- [ ] **Step 1: Change only the reversal audit action from `"CREATE"` to `"UPDATE"`**. Keep the description explicit (`Reversed purchase receipt line...`) and keep the endpoint’s 201 response because it creates a reversal document.
- [ ] **Step 2: Strengthen the existing reversal test** to query the activity row and assert `activity: "UPDATE"`, not merely count rows:

```ts
const logged = await prisma.loggingActivity.findFirstOrThrow({
  where: { email: ACTOR, description: { contains: "Reversed purchase receipt line" } },
});
expect(logged.activity).toBe("UPDATE");
```

- [ ] **Step 3: Run**

```bash
bun test src/test/purchase/receipt/receipt.routes.test.ts --test-name-pattern="reversal"
```

Expected: PASS.

### Task 6: Replace timeline `unknown` with concrete JSON input

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:615-622,838-923`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts:30-60`

- [ ] **Step 1: Define concrete input aliases** near the timeline schemas. Use `Prisma.JsonValue` for raw persisted JSON fields and keep the narrowing at the existing Zod parse boundary:

```ts
type TimelineChangeRow = {
  type: PurchaseOrderChangeType;
  reason: string | null;
  before: Prisma.JsonValue;
  after: Prisma.JsonValue;
  created_by: string;
  created_at: Date;
};
export type TimelinePayload = TimelineChangeRow[];
```

This is an input type, not an exported response type; `mapPurchaseOrderTimeline` still returns `ResponsePurchaseOrderDTO["timeline"]`.

- [ ] **Step 2: Add a compile/regression assertion** that malformed JSON continues to fail through the existing parser and valid payment timeline data remains schema-compatible.
- [ ] **Step 3: Run**

```bash
bun test src/test/purchase/po/po.service.test.ts --test-name-pattern="mapPurchaseOrderTimeline"
```

Expected: PASS, with no `unknown` in `TimelinePayload`.

### Task 7: Add explicit Prisma error mapping to reviewed mutations

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Modify: `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts` only if a reviewed single-record operation is confirmed to be reachable outside an invariant.
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts` or the relevant existing service test.

- [ ] **Step 1: Review each target operation** (`updateDraftFinancials`, payment-term update, draft delete, and receipt stock/reversal upsert) against its preceding lock/ownership checks.
- [ ] **Step 2: For operations where Prisma can still raise P2025/P2002/P2003, import `isPrismaNotFoundError`, `isPrismaUniqueError`, and/or `isPrismaForeignKeyError` and wrap only the operation/transaction boundary:

```ts
try {
  await tx.purchaseOrderPaymentTerm.update({ ... });
} catch (error) {
  if (isPrismaNotFoundError(error)) throw new NotFoundError("Termin pembayaran tidak ditemukan");
  if (isPrismaUniqueError(error)) throw new BadRequestError("Termin pembayaran sudah digunakan");
  if (isPrismaForeignKeyError(error)) throw new ConflictError("Data terkait masih digunakan");
  throw error;
}
```

- [ ] **Step 3: For operations proven impossible to fail after a lock**, leave the code unchanged and record that decision in a nearby comment only when the invariant is non-obvious. Do not add noisy catch blocks to every Prisma call.
- [ ] **Step 4: Add at least one focused test per newly mapped branch using the real DB or a narrowly justified external-boundary test; do not mock Prisma.**
- [ ] **Step 5: Run the complete Purchase backend service suite**:

```bash
bun test src/test/purchase/po/po.service.test.ts src/test/purchase/receipt/receipt.service.test.ts
```

### Task 8: Batch master-price updates

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:1834-1848`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts`

- [ ] **Step 1: Add a regression test** with at least two `sync_master_price: true` items and assert both `supplierMaterial.unit_price` values change after draft create/replace.
- [ ] **Step 2: Run the test before changing production code** and verify it passes or fails only for an intentionally missing test fixture; the test must exercise the current loop and establish the expected behavior.
- [ ] **Step 3: Replace the sequential update loop with one parameterized `UPDATE ... FROM (VALUES ...)` statement** inside the current transaction. Build rows with `Prisma.sql` and `Prisma.join`; include `id` and numeric price values, and preserve the existing missing-ID validation before SQL execution:

```ts
const writes = items.filter((item) => item.syncMasterPrice).map((item) => {
  if (!item.supplierMaterialId) throw new ValidationError("Supplier belum terdaftar untuk RM ini");
  return Prisma.sql`(${item.supplierMaterialId}, ${item.unitPrice.toFixed(2)}::numeric)`;
});
if (writes.length === 0) return;
await tx.$executeRaw(Prisma.sql`
  UPDATE supplier_materials AS sm
  SET unit_price = v.unit_price, updated_at = NOW()
  FROM (VALUES ${Prisma.join(writes)}) AS v(id, unit_price)
  WHERE sm.id = v.id
`);
```

- [ ] **Step 4: Run focused and full PO service tests**

```bash
bun test src/test/purchase/po/po.service.test.ts
```

- [ ] **Step 5: Commit backend core changes**

```bash
```

### Task 9: Complete Purchase route integration matrix

**REQUIRED SKILL:** `backend-testing`, `backend-controller-routes`, `backend-security-review`

**Files:**
- Modify: existing `apps/api/src/test/purchase/po/po.routes.test.ts`
- Modify: existing `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts`
- Modify: existing `apps/api/src/test/purchase/receipt/receipt.routes.test.ts`

- [ ] **Step 1: Add explicit status assertions for any missing endpoint cases** from the review matrix: draft replace/delete, add-candidate financial preservation, receipt idempotency retry, stale version 409, reversal authorization, and expected 400/401/403/404/409/201/200 statuses.
- [ ] **Step 2: Use existing fixture builders and auth tokens. Do not add a second token helper or Prisma mock.**
- [ ] **Step 3: Run all Purchase route suites**

```bash
bun test src/test/purchase/po/po.routes.test.ts src/test/purchase/po/candidates/buckets.routes.test.ts src/test/purchase/po/candidates/candidates.routes.test.ts src/test/purchase/receipt/receipt.routes.test.ts
```

Expected: all route tests pass with explicit `res.status` assertions.

## Frontend Track

### Task 10: Migrate cancel dialog to shared schema

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`, `test-driven-development`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:20-52`
- Modify: `apps/web/src/test/purchase/po/components/po-actions.test.tsx`

- [ ] **Step 1: Add/retain a test** that the cancel dialog submits the same valid `{ expected_version, reason, cancellations }` payload and rejects an empty reason.
- [ ] **Step 2: Replace the manually duplicated `CancelForm` wire shape and local `cancelSchema` base with shared imports:**

```ts
import {
  RequestPurchaseOrderSchema,
  type RequestPurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";

const cancelSchema = RequestPurchaseOrderSchema.pick({
  reason: true,
  cancellations: true,
}).required({ reason: true, cancellations: true });
type CancelForm = Pick<Extract<RequestPurchaseOrderDTO, object>, "reason" | "cancellations">;
```

Keep only the cross-field distribution refinement if it is not already enforced by the shared contract; prefer extending/combining the picked shared schema rather than redefining nested request objects.
- [ ] **Step 3: Run**

```bash
bunx vitest run src/test/purchase/po/components/po-actions.test.tsx
```

Expected: PASS and no local wire-contract mirror remains.

### Task 11: Migrate amend dialog to shared schema

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx:18-24`
- Modify: `apps/web/src/test/purchase/po/components/po-actions.test.tsx`

- [ ] **Step 1: Import `RequestPurchaseOrderSchema` and derive the form base with `.pick({ reason, expected_delivery_date })` at the component consumer.**
- [ ] **Step 2: Keep `AmendTerm` as UI state only** because `locked` is not a wire field. Construct the request payment-term array from shared payment-term input fields at submit time; do not create a replacement shared schema.
- [ ] **Step 3: Preserve the existing assertion that `items` and `notes` are absent from the amendment payload.**
- [ ] **Step 4: Run**

```bash
bunx vitest run src/test/purchase/po/components/po-actions.test.tsx --testNamePattern="amend"
```

### Task 12: Migrate receipt dialog wire contract

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/receipt/components/receipt-dialog.tsx:20-28`
- Modify: `apps/web/src/test/purchase/po/receipt/receipt-dialog.test.tsx`

- [ ] **Step 1: Keep `RequestPurchaseReceiptSchema` as the only wire request schema.** Derive the selected subset at the component boundary with `.pick()`/`.required()`; do not redeclare `warehouse_slug`, `receipt_date`, `notes`, or item fields.
- [ ] **Step 2: Keep `ReceiptVisualForm` only for UI state if needed**, but ensure the submitted object is parsed by the shared schema before `receipt.create.mutate`.
- [ ] **Step 3: Preserve the existing valid submission test and schema parse assertion.** Do not implement findings 9/10 in this task.
- [ ] **Step 4: Run**

```bash
bunx vitest run src/test/purchase/po/receipt/receipt-dialog.test.tsx
```

### Task 13: Frontend contract/convention verification

**REQUIRED SKILL:** `frontend-code-review`, `frontend-schema-dto`, `frontend-type-safety`

**Files:**
- Review only the three modified dialogs and their tests.

- [ ] **Step 1: Confirm no local Request/Response/Query/Param `z.object` mirror remains.** Consumer `.pick()`, `.required()`, and UI-only state are allowed.
- [ ] **Step 2: Confirm no `z.coerce.*`, `any`, `as any`, or new unchecked casts were introduced.**
- [ ] **Step 3: Run**

```bash
cd apps/web
bun run typecheck
bun run check
bunx vitest run src/test/purchase/po/components/po-actions.test.tsx src/test/purchase/po/receipt/receipt-dialog.test.tsx
```

## Final Verification

### Task 14: Run focused backend and shared gates

**REQUIRED SKILL:** `verification-before-completion`, `backend-testing`, `backend-security-review`

- [ ] **Step 1: Run the complete backend Purchase suite**

```bash
cd apps/api
bun test src/test/purchase
```

Expected: zero failures.

- [ ] **Step 2: Run shared tests**

```bash
cd packages/shared
bun test
```

### Task 15: Run frontend Purchase and full monorepo gates

**REQUIRED SKILL:** `verification-before-completion`, `frontend-code-review`

- [ ] **Step 1: Run all frontend Purchase tests**

```bash
cd apps/web
bunx vitest run src/test/purchase
```

- [ ] **Step 2: Run the full gate with a timeout longer than the prior 5-minute limit**. Use the repository’s normal command and allow at least 15 minutes:

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN
timeout 900 bunx turbo run gate
```

If macOS lacks the `timeout` utility, run `bunx turbo run gate` from a terminal with an external 15-minute command timeout; report the exact result rather than claiming the gate is green after SIGTERM.

- [ ] **Step 3: Run `git diff --check`, inspect `git status`, and review all changed files.**
- [ ] **Step 4: Commit any remaining verification-only test changes** using a Conventional Commit message.

## SOP Compliance Carried into Implementation

| Rule | Implementation constraint |
|---|---|
| R001 / F001 | No `any`, `as any`, `Record<string, any>`, or bare `Function`; concrete timeline and DTO types only. |
| R002 | All mutation handlers retain `logActivity`; reversal is logged as `UPDATE` with an explicit correction description. |
| R003 | Candidate replacement, scope reads, and bulk master-price update remain transaction-safe. |
| R004 / R006 | Existing `sendSuccess` and route default exports remain unchanged. |
| R005 / F005 | Shared schemas stay in `packages/shared`; FE consumers derive subsets locally without mirrors or named derivative DTO exports. |
| R007 | Reachable single-record Prisma failures map through `prisma-errors.ts`; invariant-protected calls are explicitly reviewed. |
| R008 | Exported service/domain functions return concrete DTOs; persisted timeline JSON is narrowed before response mapping. |
| R009 / F007 | No `z.coerce.*`; JSON request schemas remain strict. |
| D1 / B1 / S1 | Prisma remains service-only; no new cross-feature service imports or lib-to-module imports. |
| L1–L3 / FL1–FL3 / N1–N2 / FN1 | Existing layer direction and file naming are preserved. |
| Raw SQL safety | Parameterized `Prisma.sql` with explicit row/value types; no unsafe SQL or string concatenation. |
| Testing | Real DB/Redis backend service + `app.request()` route tests; Vitest/RTL frontend tests. |

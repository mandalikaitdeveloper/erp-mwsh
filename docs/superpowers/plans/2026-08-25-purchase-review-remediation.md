# Purchase Review Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate every actionable Purchase review finding with strict shared
contracts, transactional server invariants, and tested frontend behavior.

**Architecture:** The shared package owns all wire validation changes. Backend
services enforce lifecycle and race invariants under existing PO transactions;
the frontend only adapts UX, query state, and strict form-boundary conversion.
No endpoint, permission, package, or architectural layer is added.

**Tech Stack:** Bun, TypeScript, Zod, Prisma 7/PostgreSQL, Hono, React 19,
TanStack Query/Router, React Hook Form, Vitest, Bun test.

**Execution order:** Shared contract and Prisma indexes are the fork point.
After their tests are green, backend service remediation and frontend remediation
are file-disjoint and may run in parallel. Do not wait for backend service work
before beginning frontend work.

**Global constraints:** Preserve `missing_qty` as audit-only history: it must
never generate a stock movement or adjust stock. Use strict `z.number()` JSON
contracts and boundary conversion only—never `z.coerce`. Keep raw SQL tagged and
parameterized; keep all Purchase mutations in their current transactions; add
no dependencies; add a test before each production behavior change.

---

## File map

- `packages/shared/src/purchase/po/po.schema.ts` — PO quantity, price, response,
  filter, and cancellation contract corrections.
- `packages/shared/src/purchase/receipt/receipt.schema.ts` — receipt tolerance
  and strict shared form contract.
- `apps/api/prisma/schema.prisma` + new migration — indexes supporting confirmed
  PO list search/order paths.
- `apps/api/src/modules/application/purchase/po/po.service.ts` — amend/order/
  cancel/candidate/list/detail invariants and response parsing.
- `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts` —
  atomic stock row creation, receipt bounds, and documented reversal behavior.
- `apps/api/src/modules/application/purchase/po/{candidates,open-by-rm,suppliers}`
  — open commitment filtering, pagination/DTO parsing, nullable contract fixes.
- `apps/web/src/features/purchase/po/**` — cancel, receipt, delete, list search,
  filter, editor, and loading behavior.
- Purchase test files under `apps/api/src/test/purchase/**`,
  `apps/web/src/test/purchase/**`, and `packages/shared/src/purchase/**` —
  focused regression tests.

### Task 1: Shared contract and schema regressions

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `test-driven-development`

**Files:**
- Modify: `packages/shared/src/purchase/po/po.schema.ts`
- Modify: `packages/shared/src/purchase/receipt/receipt.schema.ts`
- Modify: `packages/shared/src/purchase/po/po.schema.test.ts`
- Modify: `packages/shared/src/purchase/receipt/receipt.schema.test.ts`

- [ ] **Step 1: Write failing shared tests**

Add cases that establish the corrected wire rules:

```ts
test("accepts a zero-price sample line and rejects a three-decimal manual quantity", () => {
  expect(RequestPurchaseOrderSchema.safeParse(validLine({ unit_price: 0 })).success).toBe(true);
  expect(RequestPurchaseOrderSchema.safeParse(validLine({ manual_qty: 1.001 })).success).toBe(false);
});

test("rejects duplicate cancellation item and allocation targets", () => {
  expect(RequestPurchaseOrderSchema.safeParse(validCancel({
    cancellations: [sameItem(), sameItem()],
  })).success).toBe(false);
});
```

Run: `bun test src/purchase/po/po.schema.test.ts src/purchase/receipt/receipt.schema.test.ts`

Expected: FAIL because price uses `PurchaseQuantitySchema`, manual quantity lacks
the decimal refinement, and cancellation uniqueness is not validated.

- [ ] **Step 2: Implement the minimal shared schemas**

In `po.schema.ts`, define separately named non-exported primitives next to
`PurchaseQuantitySchema`:

```ts
const PurchaseNonnegativeDecimalSchema = z.number().min(0).max(1_000_000_000)
  .refine((value) => Number.isInteger(value * 100), "Maksimal 2 angka desimal");
const PurchaseUnitPriceSchema = PurchaseNonnegativeDecimalSchema;
```

Use the positive quantity schema only for ordered quantity; use the nonnegative
decimal schema for `manual_qty` and `unit_price`. Add `superRefine` to the
cancellation array that records an issue at each duplicate `item_slug` and each
duplicate `work_order_id` inside one item. Keep action shapes derived through
the existing base request schema. Make `supplier_code` non-nullable in its
shared response schema, remove the unused receipt-list query schema, and make
the `open-by-rm` PO number invariant explicit (nullable contract only if the
endpoint can legitimately return it).

In `receipt.schema.ts`, preserve `qty = 0` only through the existing
`ReceiptQuantitySchema`; keep missing quantity optional and nonnegative.

- [ ] **Step 3: Run the shared regression tests**

Run: `bun test src/purchase/po/po.schema.test.ts src/purchase/receipt/receipt.schema.test.ts`

Expected: PASS.

### Task 2: Database indexes for confirmed list predicates

**REQUIRED SKILL:** `backend-database`, `test-driven-development`

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/<timestamp>_add_purchase_order_list_indexes/migration.sql`

- [ ] **Step 1: Write the migration assertion or schema test first**

Extend the existing Purchase database test with a query-plan/schema assertion
that identifies the expected indexes by name, or add a small migration-content
test if this repository's migration convention does not expose schema metadata.

Run: `NODE_ENV=test bun test --serial src/test/purchase/po/po.database.test.ts`

Expected: FAIL because the indexes are absent.

- [ ] **Step 2: Add minimal indexes and migration**

Add the Prisma b-tree declarations corresponding to:

```prisma
@@index([total_amount])
@@index([created_at, id])
```

on `PurchaseOrder`. Add PostgreSQL `gin_trgm_ops` indexes in the migration for
`purchase_order_items.rm_code_snapshot` and `.rm_name_snapshot`, using explicit
index names. Do not add a Prisma index declaration for operator-class indexes
that Prisma cannot model. Run Prisma generation after the migration is present.

- [ ] **Step 3: Verify the database regression**

Run: `NODE_ENV=test bun test --serial src/test/purchase/po/po.database.test.ts`

Expected: PASS.

### Task 3: PO document and response invariants

**REQUIRED SKILL:** `backend-service`, `backend-schema-dto`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Modify: `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts`
- Modify: `apps/api/src/modules/application/purchase/po/open-by-rm/open-by-rm.service.ts`
- Modify: `apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts`
- Modify: `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts`
- Modify: `apps/api/src/test/purchase/po/open-by-rm/open-by-rm.service.test.ts`
- Modify: `apps/api/src/test/purchase/po/suppliers/suppliers.service.test.ts`

- [ ] **Step 1: Write failing service tests**

Add isolated behavioral tests for:

```ts
test("amend rejects an item list that omits an existing PO line", async () => {
  await expect(amend(po.slug, bodyWithOnlyFirstLine, actor)).rejects.toMatchObject({ statusCode: 422 });
});
test("cancel rejects duplicate PO item targets without partial writes", async () => { /* real DB */ });
test("a received RM is eligible for a later-period candidate and draft", async () => { /* real DB */ });
test("order rejects a supplier or RM soft-deleted after draft creation", async () => { /* real DB */ });
test("detail rejects an invalid generated timeline instead of returning it", async () => { /* real DB fixture */ });
```

Also add list tests for contradictory `open_only` + status, stable receipt order,
and response mapper parsing for list, suppliers, and open-by-RM.

Run: `NODE_ENV=test bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/candidates/candidates.service.test.ts src/test/purchase/po/open-by-rm/open-by-rm.service.test.ts src/test/purchase/po/suppliers/suppliers.service.test.ts`

Expected: FAIL on the unfixed behaviors.

- [ ] **Step 2: Implement PO service invariants**

Make the following minimal changes in the owning services:

```ts
if (new Set(body.items.map((item) => item.item_slug)).size !== existingItems.length
    || body.items.length !== existingItems.length) {
  throw new ValidationError("Amend harus menyertakan setiap item PO tepat satu kali");
}
```

Place the assertion after locking PO items and before totals/status calculation.
Build timeline before calling `ResponsePurchaseOrderSchema.parse`; never spread an
unvalidated timeline onto an already parsed result. If historical nullable reason
rows are legal, represent that legally in the shared timeline DTO; otherwise
raise a controlled data-integrity error rather than synthesizing `""`.

Restrict commitment blockers to `DRAFT`, `ORDERED`, and
`PARTIALLY_RECEIVED`, and include candidate month/year in the predicate. During
`order`, lock/fetch the supplier and all item RMs with `deleted_at: null` and
reject if their count differs from the locked document references. Resolve
`open_only`/status contradictions in the shared query schema, add receipt
`orderBy: { created_at: "asc" }`, and parse mapper outputs using their relevant
shared response schemas. Throw for an impossible ordered PO with null number
rather than replacing it with an empty string.

- [ ] **Step 3: Verify PO service regressions**

Run the command from Step 1.

Expected: PASS.

### Task 4: Receipt stock, bounds, and reversal safety

**REQUIRED SKILL:** `backend-service`, `backend-security-review`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts`
- Modify: `apps/api/src/test/purchase/receipt/receipt.service.test.ts`
- Modify: `apps/api/src/test/purchase/receipt/receipt.routes.test.ts`

- [ ] **Step 1: Write failing receipt tests**

Use real concurrent transactions/fixtures to add:

```ts
test("receipt succeeds when another writer creates the target stock row", async () => { /* Promise.all */ });
test("receipt rejects an over-receipt above the configured tolerance", async () => { /* reason supplied */ });
test("fully missing receipt records audit quantity but no stock movement", async () => { /* qty 0 */ });
test("reversal posts in the current period by documented correction policy", async () => { /* old original period */ });
test("receipt route response asserts the system bypass behavior, not either error", async () => { /* exact code/status */ });
```

Add exact-boundary tests for `qty + missing_qty === remainder` and for all
invalid missing/over-receipt combinations.

Run: `NODE_ENV=test bun test --serial src/test/purchase/receipt/receipt.service.test.ts src/test/purchase/receipt/receipt.routes.test.ts`

Expected: FAIL on the unique race/tolerance/under-specified behavior.

- [ ] **Step 2: Implement receipt transaction corrections**

Keep the current row locks, but replace the missing-target raw insert with a
tagged atomic upsert that adds only the current receipt delta when a row appears
concurrently. Do not use untrusted raw identifiers. Define one module-local
named tolerance constant with the selected policy (`10%` of remaining quantity)
and reject `qty > remainder * 1.1` even when a reason is present. Preserve the
reason-required check for any overage.

Keep missing-only receipt behavior as implemented: `preparedItems` persist with
`stock_movement_id: null`; stock balance/movement arrays include only `qty > 0`.
Add a short policy comment at reversal period selection stating reversals are
current-period corrections, or enforce the correction window on that selected
period. Do not silently mix historical-period and current-period semantics.

- [ ] **Step 3: Verify receipt regressions**

Run the command from Step 1.

Expected: PASS.

### Task 5: List aggregation and bounded reads

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Modify: `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts`
- Modify: `apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts`
- Modify: `apps/api/src/modules/application/purchase/po/open-by-rm/open-by-rm.service.ts`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts`

- [ ] **Step 1: Write failing behavior tests**

Assert the PO list aggregates remain correct for receipt/reversal/cancellation
fixtures and that each naturally unbounded read is bounded by the documented
maximum without altering its expected ordering.

Run: `NODE_ENV=test bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/candidates/candidates.service.test.ts src/test/purchase/po/suppliers/suppliers.service.test.ts src/test/purchase/po/open-by-rm/open-by-rm.service.test.ts`

Expected: FAIL after adding the bounded-size expectation.

- [ ] **Step 2: Make the smallest performance correction**

Replace list nested receipt hydration with one aggregate query keyed by the
page's PO IDs, then merge typed aggregate rows into the already fetched PO page.
Use the existing open-by-RM aggregate pattern; do not introduce a generic
repository. Add a fixed `take` cap only to candidate/supplier/open-by-RM
endpoints where no pagination contract exists, and document the operational
ceiling in code. Preserve response DTO shape.

- [ ] **Step 3: Verify behavior**

Run the command from Step 1.

Expected: PASS.

### Task 6: Receipt and destructive-action frontend regressions

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `test-driven-development`

**Files:**
- Modify: `apps/web/src/features/purchase/po/receipt/components/receipt-dialog.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-detail.tsx`
- Modify: `apps/web/src/test/purchase/po/receipt/receipt-dialog.test.tsx`
- Modify: `apps/web/src/test/purchase/po/components/po-detail.test.tsx`

- [ ] **Step 1: Write failing frontend tests**

Add tests that assert the visible receipt default is Jakarta's calendar date,
the receipt form delegates shared item constraints, and draft delete requires a
confirmation before mutation and exposes a rejected mutation error.

Run: `bunx vitest run src/test/purchase/po/receipt/receipt-dialog.test.tsx src/test/purchase/po/components/po-detail.test.tsx`

Expected: FAIL because UTC date/default and direct delete behavior remain.

- [ ] **Step 2: Implement minimal UI changes**

Derive receipt item validation from `RequestPurchaseReceiptSchema` with
`.pick()`/`.extend()` for visual-only date rather than duplicating its item
`z.object`. Format today's value with `Intl.DateTimeFormat("en-CA", {
timeZone: "Asia/Jakarta" })`. Change deletion to the project's existing
confirmation dialog primitive/pattern; call the mutation only on confirm and
render `remove.error` as an accessible alert. Do not add a modal library.

- [ ] **Step 3: Verify frontend regressions**

Run the command from Step 1.

Expected: PASS.

### Task 7: Cancel, filters, and table query UX

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `test-driven-development`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-filter-dialog.tsx`
- Modify: `apps/web/src/features/purchase/po/components/index.tsx`
- Modify: `apps/web/src/features/purchase/po/po.queries.ts`
- Modify: `apps/web/src/features/purchase/po/use.po.ts`
- Modify: `apps/web/src/test/purchase/po/components/po-actions.test.tsx`
- Modify: `apps/web/src/test/purchase/po/components/po-filters.test.tsx`
- Modify: `apps/web/src/test/purchase/po/po.queries.test.ts`

- [ ] **Step 1: Write failing frontend behavior tests**

```tsx
it("submits only the one positive cancellation among zero default rows", async () => { /* assert mutate payload */ });
it("does not fetch suppliers until the filter dialog opens", async () => { /* assert queryFn */ });
it("retains list rows during a refetch instead of replacing them with skeleton", async () => { /* query state */ });
it("commits text search after debounce, reset to page one", async () => { /* fake timers */ });
```

Run: `bunx vitest run src/test/purchase/po/components/po-actions.test.tsx src/test/purchase/po/components/po-filters.test.tsx src/test/purchase/po/po.queries.test.ts`

Expected: FAIL on current direct URL updates, eager query, and zero-row schema.

- [ ] **Step 2: Implement minimal query/UI corrections**

Make cancel row quantity nonnegative, filter `cancel_qty > 0` in the submit
handler, and use a single array-level error if no row remains. Render the
corresponding field error. Gate supplier query with `open && canReadSupplier`.
Use the existing `useDebounce` utility in table state for a local controlled
search input, commit the debounced value through the current router patch, and
reset page only at commit. Add `placeholderData: keepPreviousData` to the list
query and show its skeleton only for initial `isLoading`, not every
`isFetching`.

- [ ] **Step 3: Verify frontend behavior**

Run the command from Step 1.

Expected: PASS.

### Task 8: PO editor, lazy modules, and dead-code cleanup

**REQUIRED SKILL:** `component-refactoring`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `test-driven-development`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`
- Modify: `apps/web/src/features/purchase/po/components/{po-create-lazy.tsx,po-detail-lazy.tsx,po-edit-lazy.tsx,index.tsx}`
- Modify: `apps/web/src/app/(application)/purchase/po/{index.tsx,create.tsx,$slug/index.tsx,$slug/edit.tsx}`
- Modify: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`
- Delete: unused production-only PO search/type/open-by-RM wrappers confirmed by compiler/reference search

- [ ] **Step 1: Write failing editor/lazy tests**

Add a source-mode transition test proving forecast allocations cannot survive a
switch to manual. Add a stable-row test that removes a middle field-array row
and asserts the remaining controlled values stay attached to their original
line. Add a route/module import test if the existing Vite test setup can observe
the dynamic boundary.

Run: `bunx vitest run src/test/purchase/po/components/po-editor.test.tsx src/test/purchase/po/routes.test.ts`

Expected: FAIL for stale mode state/stable key behavior.

- [ ] **Step 2: Implement focused cleanup**

Use `useFieldArray`'s `fields` and `field.id` as keys; avoid repeated
`form.watch("items")` in the parent render. On forecast-to-manual switch clear
work-order selection and replace form items with one manual default line.

Either make the three existing `*-lazy` files true `React.lazy` wrappers with
`Suspense` at their route boundary, or rename them to remove the false claim—use
the latter if route-level dynamic import would require broader router changes.
Delete only symbols with zero production references, including the duplicated
search component after its sole markup is retained in `po-filters.tsx`.

- [ ] **Step 3: Verify editor and route tests**

Run the command from Step 1, then `bun run typecheck` from `apps/web`.

Expected: PASS.

### Task 9: Cross-package verification and review

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`

**Files:**
- Verify only; update tests/docs only if a gate exposes a real regression.

- [ ] **Step 1: Run focused Purchase suites**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase
cd apps/web && bunx vitest run src/test/purchase
cd packages/shared && bun test src/purchase
```

Expected: all pass, with no unexpected warning/error output.

- [ ] **Step 2: Run convention and architecture gates**

```bash
cd apps/api && bun run check:conventions && bun run check:arch && bun run typecheck
cd apps/web && bun run gate
cd packages/shared && bun run gate
bunx turbo run gate
bun run check:parity --strict
git diff --check
```

Expected: all commands exit 0.

- [ ] **Step 3: Perform manual review checklist**

Verify no response bypasses its shared parser; no new raw SQL interpolates user
input; every write still has its audit handler; no `z.coerce`, `any`, unsafe
cast, unbounded request array, or cross-layer/cross-feature service import was
introduced. Re-run the exact failed test first if any fix changes during review.

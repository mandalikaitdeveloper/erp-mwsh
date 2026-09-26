# PO Draft Sync Harga Supplier Master Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a buyer explicitly synchronize a draft PO line's price to an existing SupplierMaterial master relation in the same atomic save, without opening an RM master dialog.

**Architecture:** `sync_master_price` is a strict, transient shared request-item command. The PO service validates every selected supplier/RM relation, then updates selected `SupplierMaterial.unit_price` inside its existing create/replace draft transaction. The PO form exposes price editing explicitly per line, compares it with a transient master-price baseline, and presents the command as a checkbox inside that edit state. Only `sync_master_price` is sent through the typed PO mutation; neither transient field is persisted on a PO item or returned in a PO response.

**Tech Stack:** Bun, TypeScript, Zod (`@erp/shared`), Prisma/PostgreSQL, Hono, React 19, React Hook Form, TanStack Query, Vitest, `bun:test`.

---

## Global constraints and execution order

- The shared schema change in Task 1 is the contract-first fork point. Commit it before dispatching Tasks 2 and 3. Tasks 2 (API) and 3 (web) then modify disjoint files and may run in parallel.
- Do not add a Prisma model/column/migration: `sync_master_price` is a request command only.
- Do not create a SupplierMaterial relation. A selected sync requires the existing `(supplier_id, raw_material_id)` relation and updates only `unit_price` plus `updated_at`.
- Do not reintroduce `EditRMDialog`, `EditRMBody`, a route redirect, a Sheet, or a Dialog in PO lines. The PO editor already lives in a Sheet; nested modal/popover UI is intentionally removed.
- All PO and SupplierMaterial writes remain inside the same existing Prisma transaction. No new endpoint, controller, route, permission, activity log, service, or UI-level master mutation is introduced.
- `override_reason` is the sole reason. A checked sync does not bypass existing price-override validation.
- JSON schemas use strict `z.boolean().optional()`; never use `z.coerce.*`.

## Files and responsibilities

- Modify `packages/shared/src/purchase/po/po.schema.ts`: add the transient request-item boolean and contract regression coverage in its existing test file.
- Modify `apps/api/src/modules/application/purchase/po/po.service.ts`: preserve SupplierMaterial identity when resolving draft items, validate selected relations, and update selected prices inside both draft transactions.
- Modify `apps/api/src/test/purchase/po/po.service.test.ts`: real-Postgres tests for create/replace sync, no-sync, missing relation, rollback, and reason enforcement.
- Modify `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts`: make `sync_master_price: false` explicit for newly constructed form lines and PO-detail edit defaults.
- Modify `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`: remove the prior RM master shortcut/dialog and render a selected-RM-only `CheckboxForm`.
- Modify `apps/web/src/features/purchase/po/components/form/po-editor.tsx`: include the form-only checkbox command in the existing request item mapping.
- Modify `apps/web/src/test/purchase/po/components/po-editor.test.tsx`: replace shortcut tests/mocks with checkbox visibility, request payload, and transient-reset coverage.
- Modify `apps/web/src/lib/utils/error.ts` plus its existing test file only if the API's validation status/details response requires a narrow status expansion to map `items.N.sync_master_price`; do not change unrelated HTTP error behavior.

### Task 1: Commit the shared transient request contract

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `test-driven-development`

**Files:**
- Modify: `packages/shared/src/purchase/po/po.schema.ts:44-74`
- Test: `packages/shared/src/purchase/po/po.schema.test.ts`

- [ ] **Step 1: Write failing contract tests**

Add a valid request item containing the new command and assert it parses as a boolean. Add a rejection case for a non-boolean JSON value so the boundary stays strict.

```ts
const item = {
  rm_slug: "rm-kain",
  ordered_qty: 10,
  manual_qty: 10,
  unit_price: 1500,
  allocations: [],
  sync_master_price: true,
};

expect(RequestPurchaseOrderSchema.safeParse({ items: [item] }).success).toBe(true);
expect(RequestPurchaseOrderSchema.safeParse({
  items: [{ ...item, sync_master_price: "true" }],
}).success).toBe(false);
```

- [ ] **Step 2: Run the shared contract test and verify it fails**

Run:

```bash
bun test packages/shared/src/purchase/po/po.schema.test.ts
```

Expected: the strict-boolean case fails because `sync_master_price` is not yet part of `PurchaseOrderItemInputSchema`.

- [ ] **Step 3: Add the strict request-only command**

Add exactly this property beside the other item input fields:

```ts
sync_master_price: z.boolean().optional(),
```

Do not add it to a response schema, Prisma model, cancel schema, or a new DTO type. `RequestPurchaseOrderDTO` automatically derives the new input property from the existing base request schema.

- [ ] **Step 4: Run the shared contract test and package typecheck**

Run:

```bash
bun test packages/shared/src/purchase/po/po.schema.test.ts && bun run typecheck
```

Expected: test exits 0 and the monorepo typecheck reports no errors.

- [ ] **Step 5: Commit the contract fork point**

```bash
git add packages/shared/src/purchase/po/po.schema.ts packages/shared/src/purchase/po/po.schema.test.ts
git commit -m "feat(shared): add PO master price sync command"
```

### Task 2: Atomically synchronize selected SupplierMaterial prices in PO drafts

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:1104-1241,1375-1478,1952-2096`
- Test: `apps/api/src/test/purchase/po/po.service.test.ts`

- [ ] **Step 1: Add failing real-DB service tests**

Use existing PO service fixtures and their `supplierMaterial` rows. Add these independently named tests:

```ts
test("createDraft syncs selected supplier material price", async () => {
  await createDraft({
    ...draftPayload(),
    items: [{ ...draftPayload().items[0], unit_price: 1500,
      override_reason: "Harga supplier terbaru", sync_master_price: true }],
  }, ACTOR);

  const material = await prisma.supplierMaterial.findUniqueOrThrow({
    where: { supplier_id_raw_material_id: { supplier_id: SUPPLIER_ID, raw_material_id: RM_ID } },
  });
  expect(Number(material.unit_price)).toBe(1500);
});
```

Also assert: unchecked/absent command leaves price unchanged; replaceDraft syncs with a fresh expected version; a selected missing relation rejects and leaves PO/master unchanged; a two-line selected request with one missing relation leaves the other material unchanged; and sync without the existing price-difference `override_reason` rejects.

- [ ] **Step 2: Run the focused API service test and verify it fails**

Run:

```bash
bun test src/test/purchase/po/po.service.test.ts
```

from `apps/api`.

Expected: the selected-sync test fails because the service currently never updates SupplierMaterial.

- [ ] **Step 3: Preserve resolved SupplierMaterial identity for selected lines**

In `resolveSupplierAndRms`, replace the price-only map with a map retaining both the relation id and its master price, keyed by `raw_material_id`:

```ts
type SupplierMaterialPrice = {
    id: string;
    unitPrice: Prisma.Decimal;
};

const supplierMaterialsByRmId = new Map<string, SupplierMaterialPrice>(
    supplierMaterials.map((material) => [material.raw_material_id, {
        id: material.id,
        unitPrice: material.unit_price,
    }]),
);
```

Update `validateDraftItems` context to consume this map. Preserve the existing comparison semantics: missing relation or a changed price without `override_reason` still raises the current draft validation error. Extend `ValidatedDraftItem` with the optional selected master relation id and `syncMasterPrice` boolean:

```ts
syncMasterPrice: item.sync_master_price === true,
supplierMaterialId: supplierMaterial?.id,
```

For `syncMasterPrice === true && supplierMaterial === undefined`, throw a project validation error with detail path `['items', index, 'sync_master_price']` and an Indonesian message stating that the supplier is not registered for that RM. Use the existing API error-response detail convention; do not make a generic 500 or silently skip it.

- [ ] **Step 4: Add one transaction helper and call it only from draft writes**

Near the existing PO batch-write helpers, add a typed helper that receives the transaction client and validated items:

```ts
async function syncMasterPrices(
    tx: Prisma.TransactionClient,
    items: readonly ValidatedDraftItem[],
): Promise<void> {
    await Promise.all(items
        .filter((item) => item.syncMasterPrice)
        .map((item) => tx.supplierMaterial.update({
            where: { id: item.supplierMaterialId! },
            data: { unit_price: item.unitPrice },
        })));
}
```

The preceding validation guarantees `supplierMaterialId` exists for every selected item. If project type rules reject the non-null assertion, narrow with a local `if (!item.supplierMaterialId) throw new ValidationError(...)` before assembling the update instead.

Call `await syncMasterPrices(tx, validated)` inside both `createDraft` and `replaceDraft` transactions, after `validateDraftItems` and before their transaction callback returns. Do not call it from order/amend/cancel paths. Prisma automatically updates `updated_at` only if the Prisma model has `@updatedAt`; otherwise set `updated_at: new Date()` in this one update payload after confirming the model field convention.

- [ ] **Step 5: Run focused service tests and full PO API tests**

Run from `apps/api`:

```bash
bun test src/test/purchase/po/po.service.test.ts && bun test src/test/purchase/po
```

Expected: all focused sync tests and existing PO API tests pass, demonstrating no partial price update after a failing selected line.

- [ ] **Step 6: Commit backend draft-sync behavior**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.service.test.ts
git commit -m "feat(purchase): sync selected PO prices to supplier master"
```

### Task 3: Replace the PO master dialog shortcut with a transient sync checkbox

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`, `test-driven-development`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts:5-67`
- Modify: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx:175-207`
- Modify: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`

- [ ] **Step 1: Replace shortcut tests with failing checkbox/payload tests**

Delete tests and mocks specific to `EditRMBody`, `EditRMDialog`, the `Update RM ↔ Supplier` button, dialog close, and RM edit cache invalidation. Add these tests to the existing PO editor suite:

```tsx
expect(screen.queryByRole("checkbox", {
    name: /update harga master supplier baris 1/i,
})).toBeNull();

await chooseCombobox(/^rm baris 1$/i, /RM A/i);
fireEvent.click(screen.getByRole("button", {
    name: /edit harga baris 1/i,
}));
expect(await screen.findByRole("checkbox", {
    name: /update harga master supplier baris 1/i,
})).toBeDefined();

fireEvent.click(screen.getByRole("checkbox", {
    name: /update harga master supplier baris 1/i,
}));
fireEvent.click(screen.getByRole("button", { name: "Simpan Draft" }));
await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
expect(createDraftMock.mock.calls[0]?.[0].items[0].sync_master_price).toBe(true);
```

Add an unchecked payload assertion (`false`) and an edit-default assertion that `buildDefaultValues(initial).items[0].sync_master_price` is false even when the returned PO item has no such response property.

- [ ] **Step 2: Run the focused frontend test and verify it fails**

Run from `apps/web`:

```bash
bun run test -- src/test/purchase/po/components/po-editor.test.tsx
```

Expected: tests fail because the old shortcut remains and no checkbox/payload property exists.

- [ ] **Step 3: Remove nested modal composition and add the checkbox**

In `po-line-editor.tsx`:

1. Delete imports of `EditRMDialog` and `EditRMBody`.
2. Delete `rmEditOpen` state and all button/dialog JSX.
3. Re-add the existing `CheckboxForm` import.
4. Add a compact read-only price summary plus an `Edit Harga` button. Keep the
   numeric input and checkbox inside a semantic-token surface hidden until that
   button is activated. Render the checkbox only when both `rm` and
   `selectedRm` are present:

```tsx
<CheckboxForm
    name={`items.${index}.sync_master_price`}
    control={control}
    label={`Update harga master supplier baris ${index + 1}`}
/>
```

Keep it inside a compact semantic-token surface if a wrapper is needed, e.g.
`rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground`.
Do not add Dialog/Sheet/Popover or direct master service calls.

In `po-editor-defaults.ts`, add `sync_master_price: false` and the FE-only
`master_unit_price: null` comparison baseline to `defaultLine` and each item
constructed by `buildDefaultValues`. Populate the baseline from the resolved
supplier/RM master row, but never serialize it.

Preserve the persisted price on initial edit hydration. When the buyer changes
RM, autofill the new master price unless `unit_price` is already dirty. Extend
the form `superRefine` so a price differing from `master_unit_price` requires
`override_reason` at `items.<index>.override_reason`.

In the existing explicit `values.items.map` submit mapping in `po-editor.tsx`, add:

```ts
sync_master_price: item.sync_master_price,
```

This is required because that mapping deliberately projects only approved item request properties.

- [ ] **Step 4: Run focused frontend tests and verify they pass**

Run from `apps/web`:

```bash
bun run test -- src/test/purchase/po/components/po-editor.test.tsx
```

Expected: the shortcut is absent, checkbox visibility is correct, checked and unchecked payloads are explicit, and edit defaults reset the command to false.

- [ ] **Step 5: Commit the frontend replacement**

```bash
git add apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts \
  apps/web/src/features/purchase/po/components/form/po-line-editor.tsx \
  apps/web/src/features/purchase/po/components/form/po-editor.tsx \
  apps/web/src/test/purchase/po/components/po-editor.test.tsx
git commit -m "feat(purchase): add PO master price sync checkbox"
```

### Task 4: Surface missing-relation sync errors at the checkbox

**REQUIRED SKILL:** `frontend-testing`, `frontend-type-safety`, `backend-testing`, `test-driven-development`

**Files:**
- Modify if required by API status convention: `apps/web/src/lib/utils/error.ts:63-113`
- Test: `apps/web/src/test/lib/error.test.ts`
- Modify/Test: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`
- Test: `apps/api/src/test/purchase/po/po.routes.test.ts` if the existing route suite is the project location for JSON validation-details assertions

- [ ] **Step 1: Add a failing nested-error mapping test**

Create an `ApiClientError` matching the actual API validation status/body emitted by Task 2 and assert the form setter receives the nested checkbox path:

```ts
const error = new ApiClientError(422, "Supplier belum terdaftar", {
    details: [{
        path: ["items", 0, "sync_master_price"],
        message: "Supplier belum terdaftar untuk RM ini",
    }],
});

expect(handleApiFormError(error, setError)).toBe(true);
expect(setError).toHaveBeenCalledWith("items.0.sync_master_price", {
    type: "server",
    message: "Supplier belum terdaftar untuk RM ini",
});
```

Also add an editor test that rejects the create mutation with this shape and renders the message under the checkbox.

- [ ] **Step 2: Run the focused error-mapping test and verify it fails**

Run from `apps/web`:

```bash
bun run test -- src/test/lib/error.test.ts src/test/purchase/po/components/po-editor.test.tsx
```

Expected: the mapping fails because `handleApiFormError` currently accepts only status 400.

- [ ] **Step 3: Narrowly support project validation-details statuses**

Update only the initial status guard in `handleApiFormError` to accept the backend validation statuses that carry a valid `details` array:

```ts
const isValidationStatus = error.status === 400 || error.status === 422;
if (!(error instanceof ApiClientError) || !isValidationStatus || !hasValidationDetails(error.body)) {
    return false;
}
```

Do not map arbitrary 422 errors without `details`, change global error messages, or loosen issue path validation. Confirm the API route test asserts a 422 body containing the same `details` path used by the form.

- [ ] **Step 4: Run route, mapper, and editor tests**

Run:

```bash
bun test src/test/purchase/po/po.routes.test.ts
```

from `apps/api`, then from `apps/web`:

```bash
bun run test -- src/test/lib/error.test.ts src/test/purchase/po/components/po-editor.test.tsx
```

Expected: the API returns the field-addressable validation detail and the frontend displays it at `items.0.sync_master_price`.

- [ ] **Step 5: Commit field-error mapping**

```bash
git add apps/web/src/lib/utils/error.ts apps/web/src/test/lib/error.test.ts \
  apps/web/src/test/purchase/po/components/po-editor.test.tsx \
  apps/api/src/test/purchase/po/po.routes.test.ts
git commit -m "fix(purchase): map master price sync validation errors"
```

### Task 5: Full verification and security/quality review

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`

**Files:**
- Inspect: all files changed in Tasks 1–4

- [ ] **Step 1: Run complete affected backend tests and typecheck**

Run from repository root:

```bash
bun --cwd apps/api test src/test/purchase/po && bun --cwd apps/api run typecheck
```

Expected: PO API tests and API typecheck exit 0.

- [ ] **Step 2: Run complete affected frontend tests and checks**

Run from repository root:

```bash
bun --cwd apps/web run test -- src/test/purchase/po && bun --cwd apps/web run typecheck && bun --cwd apps/web run check:conventions && bun --cwd apps/web run check:arch
```

Expected: all commands exit 0.

- [ ] **Step 3: Run shared and repository checks**

Run from repository root:

```bash
bun test packages/shared/src/purchase/po/po.schema.test.ts && bun run check && git diff --check
```

Expected: all commands exit 0 and `git diff --check` has no output.

- [ ] **Step 4: Review final behavior against the approved spec**

Inspect the final diff and verify each condition explicitly:

```bash
git diff HEAD~4..HEAD -- packages/shared/src/purchase/po apps/api/src/modules/application/purchase/po apps/api/src/test/purchase/po apps/web/src/features/purchase/po apps/web/src/lib/utils/error.ts apps/web/src/test/purchase/po
rg -n "EditRMDialog|EditRMBody|Update RM ↔ Supplier|sync_master_price" apps/web/src/features/purchase/po apps/api/src/modules/application/purchase/po packages/shared/src/purchase/po
```

Confirm: no nested dialog shortcut remains; no PO database column or response field exists; no automatic sync occurs without the checkbox; a missing relation prevents all writes; only create/replace DRAFT paths call the sync helper; and no sync bypasses `override_reason` validation.

## Self-review

- **Spec coverage:** Task 1 creates the strict shared command; Task 2 implements atomic DRAFT-only master updates, existing-relation rejection, rollback, and audit-reason enforcement; Task 3 replaces the conflicting UI with the one-shot checkbox; Task 4 maps missing-relation detail errors; Task 5 verifies all SOP, UI, type, test, and security requirements.
- **Placeholder scan:** paths, names, commands, payloads, and expected outcomes are concrete; `apps/web/src/test/lib/error.test.ts` is the existing mapper test harness, so no duplicate test harness is created.
- **Type consistency:** every layer uses the same spelling, `sync_master_price`; the service-level camelCase field is `syncMasterPrice`; nested form/API error path is `items.<index>.sync_master_price`.

# PO Line RM/Supplier Master Shortcut Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the unused PO override checkboxes and let buyers open the existing RM master edit form inline from a selected PO line without losing the PO form state.

**Architecture:** Keep PO and `SupplierMaterial` data flows independent. `PoLineEditor` owns a small local dialog-open state and composes the existing `EditRMDialog`/`EditRMBody`; saving continues through the existing RM mutation and cache invalidation. The PO line price is never changed automatically.

**Tech Stack:** React 19, React Hook Form, TanStack Query, Vitest + React Testing Library, TypeScript, Bun.

---

## Files and responsibilities

- Modify `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`: remove dead checkbox UI and add the conditional inline RM master shortcut/dialog.
- Modify `apps/web/src/features/purchase/po/components/form/po.form.schema.ts`: remove the two form-only checkbox fields and retain only Work Order allocation mismatch validation for the client-side override reason rule.
- Modify `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts`: stop adding the removed fields to new, forecast, and edit line defaults.
- Modify `apps/web/src/test/purchase/po/components/po-editor.test.tsx`: update fixtures and assertions for the new form shape and shortcut behavior, or add focused tests there using the existing PO test harness.
- Inspect `apps/web/src/features/inventory/rm/use.rm.ts` and existing RM tests only to verify that the reused update mutation invalidates the RM query family; no RM service/API changes are planned.

## Task 1: Update the form contract and defaults

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/form/po.form.schema.ts:8-24,51-60`
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts:5-14,18-27,44-61`
- Test: `apps/web/src/test/purchase/po/components/po-editor.test.tsx` (fixtures containing line defaults)

- [ ] **Step 1: Add/update the failing schema/default regression assertions**

Use the existing test style and form fixture. Assert that a valid item no longer needs `supplier_overridden` or `price_overridden`, and that the allocation mismatch still produces an `override_reason` issue. Remove those properties from every PO editor fixture so the tests describe the new input shape.

```tsx
const line = {
    rm_slug: "rm-1",
    ordered_qty: 5,
    manual_qty: 5,
    unit_price: 100,
    allocations: [],
    override_reason: null,
};

expect(PurchaseOrderFormSchema.safeParse({
    supplier_slug: "supplier-1",
    po_date: new Date().toISOString(),
    items: [line],
}).success).toBe(true);
```

If the existing component test does not import the schema, put the focused assertions in the existing PO form-schema test location rather than creating a duplicate harness.

- [ ] **Step 2: Run the focused test and verify it fails for the old contract**

Run:

```bash
bun --cwd apps/web run test -- src/test/purchase/po/components/po-editor.test.tsx
```

Expected: FAIL because the current schema requires both removed boolean fields and the current `superRefine` references them.

- [ ] **Step 3: Remove the two fields and simplify the client refinement**

In `PurchaseOrderFormItemSchema`, delete:

```ts
supplier_overridden: z.boolean(),
price_overridden: z.boolean(),
```

Change the `changed` expression to:

```ts
const changed = item.allocations.length > 0 && item.ordered_qty !== allocated;
```

Keep the existing `override_reason` issue for that allocation mismatch and keep the shared item schema as the source of all wire fields. In `defaultLine`, `lineFromWorkOrder`, and the edit mapping in `buildDefaultValues`, delete both `false` properties and make no other default changes.

- [ ] **Step 4: Run the focused test and verify it passes**

Run:

```bash
bun --cwd apps/web run test -- src/test/purchase/po/components/po-editor.test.tsx
```

Expected: PASS for the updated form fixtures and the retained allocation validation.

- [ ] **Step 5: Commit the contract cleanup**

```bash
git add apps/web/src/features/purchase/po/components/form/po.form.schema.ts \
  apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts \
  apps/web/src/test/purchase/po/components/po-editor.test.tsx
git commit -m "refactor: remove unused PO override flags"
```

## Task 2: Add the inline RM master shortcut to each PO line

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx:1-139`
- Test: `apps/web/src/test/purchase/po/components/po-editor.test.tsx` (or a focused line test if the current harness supports it)

- [ ] **Step 1: Add failing UI tests for visibility and dialog opening**

Mock the existing RM query data with one selected RM and render the PO editor/line using the same providers already used by the PO component tests. Verify:

```tsx
expect(screen.queryByRole("button", { name: /update rm.*supplier/i })).not.toBeInTheDocument();

// after selecting an RM in the line combobox:
expect(screen.getByRole("button", { name: /update rm.*supplier/i })).toBeInTheDocument();

await user.click(screen.getByRole("button", { name: /update rm.*supplier/i }));
expect(screen.getByRole("dialog")).toBeInTheDocument();
expect(screen.getByText("Ubah Raw Material")).toBeInTheDocument();
```

Use an accessible name that includes the line number, such as `Update RM ↔ Supplier baris ${index + 1}`. Also assert that the old labels `Supplier diganti baris` and `Harga diganti baris` are absent. Mock `EditRMBody` only if the existing test providers cannot supply its unit/category/RM queries; the production component must use the real component.

- [ ] **Step 2: Run the focused UI test and verify it fails**

Run:

```bash
bun --cwd apps/web run test -- src/test/purchase/po/components/po-editor.test.tsx
```

Expected: FAIL because the old checkbox block is still rendered and no shortcut/dialog exists.

- [ ] **Step 3: Implement the smallest line-local dialog composition**

In `po-line-editor.tsx`:

1. Remove the `CheckboxForm` import.
2. Import `useState` (retaining the existing `useEffect` import), `EditRMDialog`, and `EditRMBody`.
3. Add `const [rmEditOpen, setRmEditOpen] = useState(false);` near the existing selected RM state.
4. Remove the checkbox wrapper from the returned JSX.
5. Render this block only when the selected RM has a slug:

```tsx
{selectedRm && (
    <>
        <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => setRmEditOpen(true)}
        >
            Update RM ↔ Supplier baris {index + 1}
        </Button>
        <EditRMDialog
            open={rmEditOpen}
            onOpenChange={setRmEditOpen}
        >
            <EditRMBody
                slug={selectedRm.slug}
                onSuccess={() => setRmEditOpen(false)}
                onCancel={() => setRmEditOpen(false)}
            />
        </EditRMDialog>
    </>
)}
```

Place the button near the RM selector, before the quantity/price fields. Keep it `type="button"` so it cannot submit the outer PO form. The dialog uses the existing Radix dialog portal, so the existing RM form remains a separate submitted form rather than a nested DOM submission target. Do not pass PO values into the RM form and do not call `setValue` for `unit_price` after save.

- [ ] **Step 4: Verify the UI behavior and cache boundary**

Run:

```bash
bun --cwd apps/web run test -- src/test/purchase/po/components/po-editor.test.tsx
```

Expected: PASS. Confirm in the test that cancelling closes the dialog and leaves the PO form visible, and that the line's `unit_price` value remains unchanged after the mocked successful RM save. The reused `useFormInventoryRM.update` invalidates the `inventory.rm` query family; no new API or service call is needed. Supplier master list invalidation is unnecessary because the RM edit changes `SupplierMaterial`, not the supplier record itself.

- [ ] **Step 5: Commit the shortcut UI**

```bash
git add apps/web/src/features/purchase/po/components/form/po-line-editor.tsx \
  apps/web/src/test/purchase/po/components/po-editor.test.tsx
git commit -m "feat: add PO shortcut to RM supplier master"
```

## Task 3: Full frontend verification and review

**Files:**
- Inspect: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`
- Inspect: `apps/web/src/features/purchase/po/components/form/po.form.schema.ts`
- Inspect: `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts`

- [ ] **Step 1: Run the PO test suite**

```bash
bun --cwd apps/web run test -- src/test/purchase/po
```

Expected: all purchase-order frontend tests pass.

- [ ] **Step 2: Run frontend typecheck**

```bash
bun --cwd apps/web run typecheck
```

Expected: exit code 0 with no TypeScript errors, especially no missing form-field properties and no dialog prop errors.

- [ ] **Step 3: Run frontend convention/architecture checks**

```bash
bun --cwd apps/web run check:conventions && bun --cwd apps/web run check:arch
```

Expected: both commands exit 0.

- [ ] **Step 4: Review the final diff against the design**

```bash
git diff HEAD~2..HEAD --stat
git diff HEAD~2..HEAD -- apps/web/src/features/purchase/po apps/web/src/test/purchase/po
```

Confirm there is no new API/service/schema wire field, no automatic PO price overwrite, no remaining `supplier_overridden`/`price_overridden` reference in active PO frontend code, and the shortcut is absent until an RM is selected.

## Self-review

- **Spec coverage:** checkbox removal is Task 1; simplified client validation is Task 1; inline shortcut and hidden-until-selected behavior are Task 2; save/cancel return and no price overwrite are Task 2; cache behavior and no backend scope are Tasks 2–3; tests and SOP checks are Task 3.
- **Placeholder scan:** no TODO/TBD or unspecified implementation steps are used; commands, paths, and snippets are concrete.
- **Type consistency:** the shortcut uses the existing `selectedRm.slug`, `EditRMBody`'s existing `slug/onSuccess/onCancel` props, and the existing `PurchaseOrderFormValues` shape after the two fields are removed.

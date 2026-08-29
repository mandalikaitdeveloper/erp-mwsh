# PO Client Duplicate RM Prevention Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent buyers from selecting the same Raw Material more than once in a PO draft, with inline fallback validation before submission.

**Architecture:** The local PO form schema extends the shared request contract and repeats its duplicate-RM invariant for client-side submission feedback. `PurchaseOrderEditor` watches the field-array values and supplies selected RM slugs to each existing `PoLineEditor`; each line filters its existing RM query result, retaining only its own current selection among otherwise-selected slugs. API validation and the database `(po_id, rm_id)` unique constraint remain the authoritative backstops.

**Tech Stack:** React 19, React Hook Form, Zod 4, Vitest + React Testing Library, TanStack Query, Bun.

---

## File structure

- Modify `apps/web/src/features/purchase/po/components/form/po.form.schema.ts` — add form-level duplicate `rm_slug` validation.
- Modify `apps/web/src/features/purchase/po/components/form/po-editor.tsx` — watch PO item values and pass selected RM slugs to each line editor.
- Modify `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx` — filter RM combobox options that belong to other PO lines.
- Modify `apps/web/src/test/purchase/po/components/po-editor.test.tsx` — test the picker prevention and form-submit fallback.

### Task 1: Add client-side form validation

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/form/po.form.schema.ts:14-53`
- Test: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`

- [ ] **Step 1: Write the failing schema test in the existing editor suite**

  Import `PurchaseOrderFormSchema` and add this test before the component-render tests:

  ```tsx
  test("rejects a raw material duplicated across PO form lines", () => {
      const result = PurchaseOrderFormSchema.safeParse({
          supplier_slug: "sup-a",
          po_date: new Date("2026-08-11T00:00:00.000Z").toISOString(),
          items: [
              {
                  rm_slug: "rm-a", ordered_qty: 10, manual_qty: 10, unit_price: 1000,
                  allocations: [], supplier_overridden: false, price_overridden: false,
              },
              {
                  rm_slug: "rm-a", ordered_qty: 20, manual_qty: 20, unit_price: 1000,
                  allocations: [], supplier_overridden: false, price_overridden: false,
              },
          ],
      });

      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["items", 1, "rm_slug"]);
  });
  ```

- [ ] **Step 2: Verify the test fails for the intended missing validation**

  Run:

  ```bash
  bun run test -- src/test/purchase/po/components/po-editor.test.tsx
  ```

  Expected: FAIL because `PurchaseOrderFormSchema.safeParse(...)` currently succeeds for duplicate `rm_slug` values.

- [ ] **Step 3: Add the minimal duplicate-RM refinement to the local form schema**

  At the start of the existing `.superRefine((value, ctx) => { ... })` callback in `po.form.schema.ts`, add:

  ```ts
  const seenRmSlugs = new Set<string>();
  value.items.forEach((item, index) => {
      if (seenRmSlugs.has(item.rm_slug)) {
          ctx.addIssue({
              code: "custom",
              path: ["items", index, "rm_slug"],
              message: "Raw Material tidak boleh duplikat dalam satu PO",
          });
      }
      seenRmSlugs.add(item.rm_slug);
  });
  ```

  Do not modify the shared schema, server validation, or database migration in this task: those protections already exist.

- [ ] **Step 4: Verify the schema test passes**

  Run:

  ```bash
  bun run test -- src/test/purchase/po/components/po-editor.test.tsx
  ```

  Expected: the new duplicate-RM test passes; existing editor tests may still expose the picker behavior work in Task 2.

### Task 2: Exclude RMs selected by other PO lines

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx:69-71,297-305`
- Modify: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx:10-18`
- Test: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`

- [ ] **Step 1: Write the failing picker regression test**

  Change `listRmMock` in `beforeEach` to return both `rm-a` and `rm-b`. Add this test:

  ```tsx
  test("does not offer an RM already selected on another PO line", async () => {
      render(<PurchaseOrderEditor />, { wrapper });

      await chooseCombobox(/^rm$/i, /RM A/i);
      fireEvent.click(screen.getByRole("button", { name: /tambah baris/i }));

      const secondRmCombobox = screen.getAllByRole("combobox", { name: /^rm$/i })[1]!;
      fireEvent.click(secondRmCombobox);

      expect(screen.queryByRole("option", { name: /RM A/i })).toBeNull();
      expect(await screen.findByRole("option", { name: /RM B/i })).toBeDefined();
  });
  ```

- [ ] **Step 2: Verify the picker test fails**

  Run:

  ```bash
  bun run test -- src/test/purchase/po/components/po-editor.test.tsx
  ```

  Expected: FAIL because the second RM picker still renders `RM A`.

- [ ] **Step 3: Pass selected slugs from the editor to each line editor**

  In `po-editor.tsx`, watch the item array after the existing `currency` watcher:

  ```tsx
  const items = form.watch("items");
  ```

  In the `fields.map` block, pass the selected RM values:

  ```tsx
  <PoLineEditor
      key={field.id}
      index={index}
      selectedRmSlugs={items.map((item) => item.rm_slug)}
      onRemove={fields.length > 1 ? () => removeLine(index) : undefined}
  />
  ```

- [ ] **Step 4: Filter only other lines' selected RMs in the line editor**

  Change the component props and RM option construction in `po-line-editor.tsx` to:

  ```tsx
  export function PoLineEditor({
      index,
      selectedRmSlugs,
      onRemove,
  }: {
      index: number;
      selectedRmSlugs: string[];
      onRemove?: () => void;
  }) {
      const { control, watch, formState } = useFormContext<PurchaseOrderFormValues>();
      const errors = formState.errors.items?.[index];
      const rm = watch(`items.${index}.rm_slug`);
      const { data: rms, isLoading, isError, refetch } = useInventoryRMQuery({ take: 50 });
      const selectedByOtherLines = new Set(
          selectedRmSlugs.filter((slug, itemIndex) => itemIndex !== index && slug),
      );
      const rmOptions = rms
          .filter((item) => !selectedByOtherLines.has(item.slug))
          .map((item) => ({
              value: item.slug,
              label: [item.barcode, item.name].filter(Boolean).join(" - "),
          }));
  ```

  Keep the current line's RM in the list by filtering only values from indexes other than `index`. Do not add a new picker component, client-side cache, or automatic quantity merge.

- [ ] **Step 5: Verify picker prevention and all PO editor behavior**

  Run:

  ```bash
  bun run test -- src/test/purchase/po/components/po-editor.test.tsx
  ```

  Expected: PASS, including duplicate schema test, new picker test, create, field-array removal, and Forecast Work Order tests.

### Task 3: Run frontend quality gates

**REQUIRED SKILL:** `frontend-testing`, `frontend-type-safety`, `verification-before-completion`

**Files:**
- Verify: `apps/web/src/features/purchase/po/components/form/po.form.schema.ts`
- Verify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx`
- Verify: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`
- Verify: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`

- [ ] **Step 1: Run the focused regression suite**

  ```bash
  bun run test -- src/test/purchase/po/components/po-editor.test.tsx
  ```

  Expected: all tests pass with no failures.

- [ ] **Step 2: Run the frontend project check**

  ```bash
  bun run check
  ```

  Expected: conventions, architecture tests, and TypeScript typecheck pass.

- [ ] **Step 3: Inspect the working diff**

  ```bash
  git diff --check
  git diff -- apps/web/src/features/purchase/po/components/form/po.form.schema.ts apps/web/src/features/purchase/po/components/form/po-editor.tsx apps/web/src/features/purchase/po/components/form/po-line-editor.tsx apps/web/src/test/purchase/po/components/po-editor.test.tsx
  ```

  Expected: no whitespace errors; diff contains only the duplicate-RM form guard, per-line picker filtering, and regression tests.

## Plan self-review

- **Spec coverage:** Task 1 covers fallback form validation and its error path. Task 2 covers manual-line picker prevention, preserves the current line selection, and remains compatible with Forecast Work Order-generated lines. Task 3 verifies focused behavior and project quality gates. No server/API/automatic merge scope is added.
- **Placeholder scan:** No TBD/TODO or unspecified test/implementation steps remain.
- **Type consistency:** `selectedRmSlugs` is a `string[]`; `PurchaseOrderFormValues` remains the single form-value type; `rm_slug` remains the shared string identifier in all tasks.

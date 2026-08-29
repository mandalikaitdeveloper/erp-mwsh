# Purchase Order Form Usability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make PO drafting and lifecycle actions usable and safe by exposing values and units, searching master data, using master FX data, retaining field errors, and recovering stale mutations.

**Architecture:** Keep the shared PO request contract unchanged. Form components derive presentation values locally, reuse existing supplier/RM/exchange-rate query hooks, and preserve server validation as the authoritative boundary. PO action hooks own invalidation/refetch on conflict while dialogs own the buyer-visible reload state.

**Tech Stack:** React 19, TanStack Start/Router/Query, React Hook Form, Zod, Vitest + RTL, Bun.

---

## File Map

- `apps/web/src/components/ui/form/input.tsx` — preserve blank numeric form values and provide localized field errors.
- `apps/web/src/components/ui/form/text.area.tsx` — normalize optional blank text to `null`.
- `apps/web/src/lib/utils/error.ts` — map nested API validation paths to React Hook Form accurately.
- `apps/web/src/features/purchase/po/components/form/po-editor.tsx` — PO totals, master FX snapshot, server search inputs, submit feedback.
- `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx` — UoM, line subtotal, accessible line-specific labels, remove debug output.
- `apps/web/src/features/purchase/po/components/form/po.form.schema.ts` — Indonesian PO form messages for quantity/optional values.
- `apps/web/src/features/purchase/po/components/po-edit.tsx` — DRAFT-only edit display.
- `apps/web/src/app/(application)/purchase/po/$slug/edit.tsx` — create-only route guard.
- `apps/web/src/features/purchase/po/use.po.ts` — invalidate plus fetch latest PO detail after lifecycle conflicts.
- `apps/web/src/features/purchase/po/components/actions/{amend-dialog,order-dialog,cancel-dialog}.tsx` — visible 409 recovery and reload action.
- `apps/web/src/test/purchase/po/components/po-editor.test.tsx` — editor regressions.
- `apps/web/src/test/purchase/po/components/po-actions.test.tsx` — lifecycle dialog and conflict regressions.
- `apps/web/src/test/lib/error.test.ts` — nested server-error mapping regression (create if absent).
- `apps/web/src/test/components/form/input.test.tsx` / `apps/web/src/test/components/form/text-area.test.tsx` — primitive normalization regressions.

## Global Constraints

- **REQUIRED SKILL:** `frontend-type-safety`, `frontend-testing`, `frontend-ui-design`.
- Keep request/response schemas sourced from `@erp/shared`; do not add local wire-schema mirrors or `z.coerce.*`.
- Do not add dependencies. Reuse `useSupplierQuery`, `useInventoryRMQuery`, and `useExchangeRates`.
- A non-IDR PO rate comes only from the master snapshot; no manual override UI.
- A non-DRAFT PO never renders `PurchaseOrderEditor` from the edit route.
- 409 recovery invalidates and refetches before buyer clicks the explicit reload action.

### Task 1: Form primitive normalization and nested backend errors

**REQUIRED SKILL:** `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/components/ui/form/input.tsx:8-96`
- Modify: `apps/web/src/components/ui/form/text.area.tsx:7-67`
- Modify: `apps/web/src/lib/utils/error.ts:63-87`
- Create: `apps/web/src/test/components/form/input.test.tsx`
- Modify: `apps/web/src/test/components/form/text-area.test.tsx`
- Create: `apps/web/src/test/lib/error.test.ts`

- [ ] **Step 1: Write failing primitive/error tests**

```tsx
test("keeps a cleared numeric field empty", () => {
  render(<TestNumberForm />);
  fireEvent.change(screen.getByLabelText("Qty"), { target: { value: "" } });
  expect(readFormValue()).toBeUndefined();
});

test("normalizes a cleared optional textarea to null", () => {
  render(<TestTextareaForm />);
  fireEvent.change(screen.getByLabelText("Alasan"), { target: { value: "" } });
  expect(readFormValue()).toBeNull();
});

test("maps nested API issue paths without dropping the item index", () => {
  const setError = vi.fn();
  expect(handleApiFormError(apiValidationError([{
    path: ["items", 0, "override_reason"], message: "Alasan wajib diisi",
  }]), setError)).toBe(true);
  expect(setError).toHaveBeenCalledWith("items.0.override_reason", expect.any(Object));
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bunx vitest run src/test/components/form/input.test.tsx src/test/components/form/text-area.test.tsx src/test/lib/error.test.ts`

Expected: failures show numeric input becomes `0`, textarea retains `""`, and nested error uses only `override_reason`.

- [ ] **Step 3: Implement minimal normalization**

```tsx
// InputForm numeric boundary
const parsedValue = props.type === "number"
  ? val === "" ? undefined : Number(val)
  : val;

// TextareaForm optional boundary
onChange(e.target.value === "" ? null : e);

// handleApiFormError
const path = issue.path.join(".") as Path<T>;
setError(path, { type: "server", message: issue.message });
```

If React Hook Form requires the raw event for registered text fields, replace the textarea line with `onChange(e.target.value === "" ? null : e.target.value)` and retain `props.onChange?.(e)`.

- [ ] **Step 4: Add unmapped-path fallback**

Update `handleApiFormError` to accept an optional `onUnmappedIssue(message: string): void`. In `PurchaseOrderEditor`, pass `message => setError({ message })`; continue returning `true` only if at least one issue was mapped.

- [ ] **Step 5: Run tests to verify they pass**

Run: `bunx vitest run src/test/components/form/input.test.tsx src/test/components/form/text-area.test.tsx src/test/lib/error.test.ts`

Expected: all focused tests pass.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/ui/form/input.tsx apps/web/src/components/ui/form/text.area.tsx apps/web/src/lib/utils/error.ts apps/web/src/test/components/form/input.test.tsx apps/web/src/test/components/form/text-area.test.tsx apps/web/src/test/lib/error.test.ts
git commit -m "fix(web): normalize PO form values and nested errors"
```

### Task 2: PO line context, totals, and accessible controls

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx:10-104`
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx:69-179,296-358`
- Modify: `apps/web/src/features/purchase/po/components/form/po.form.schema.ts:12-70`
- Modify: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`

- [ ] **Step 1: Write failing editor tests**

```tsx
test("shows UoM and line/grand totals before saving", async () => {
  render(<PurchaseOrderEditor />, { wrapper });
  // select RM with unit KG; set qty 10 and unit price 1500
  expect(screen.getByText("KG")).toBeDefined();
  expect(screen.getByText(/subtotal.*15\.000/i)).toBeDefined();
  expect(screen.getByText(/total po.*15\.000/i)).toBeDefined();
});

test("uses line-specific accessible names", () => {
  render(<PurchaseOrderEditor />, { wrapper });
  expect(screen.getByRole("combobox", { name: /rm baris 1/i })).toBeDefined();
  expect(screen.getByRole("button", { name: /hapus baris 1/i })).toBeDefined();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bunx vitest run src/test/purchase/po/components/po-editor.test.tsx --testNamePattern="UoM|line-specific"`

Expected: totals/UoM/contextual accessible controls are absent.

- [ ] **Step 3: Implement PO display helpers and line UI**

Add a local `formatPoAmount(amount: number, currency: "IDR" | "USD" | "CNY" | "EUR")` helper in the PO form folder or reuse the existing PO currency formatter if present. Pass the selected RM object or resolved UoM and calculated subtotal into `PoLineEditor`.

```tsx
<EnhancedCreatableCombobox
  name={`items.${index}.rm_slug`}
  label={`RM baris ${index + 1}`}
  ...
/>
<Button aria-label={`Hapus baris ${index + 1}`} ...>Hapus</Button>
<p className="text-xs text-muted-foreground">{selectedRm?.unit ?? "-"}</p>
<p className="font-mono text-sm font-bold">Subtotal: {formatPoAmount(subtotal, currency)}</p>
```

Remove the `Selected RM` paragraph. Add a header/footer total card that sums `Number(item.ordered_qty) * Number(item.unit_price)`.

- [ ] **Step 4: Localize PO form messages**

Ensure the form extension reports Indonesian messages for invalid number/quantity fields rather than shared default English messages. Do this with `.refine()`/`.superRefine()` over the shared form extension; do not duplicate the shared request object or use `z.coerce`.

- [ ] **Step 5: Run test to verify it passes**

Run: `bunx vitest run src/test/purchase/po/components/po-editor.test.tsx --testNamePattern="UoM|line-specific|quantity"`

Expected: focused tests pass and existing duplicate/negative allocation tests remain green.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/purchase/po/components/form/po-editor.tsx apps/web/src/features/purchase/po/components/form/po-line-editor.tsx apps/web/src/features/purchase/po/components/form/po.form.schema.ts apps/web/src/test/purchase/po/components/po-editor.test.tsx
git commit -m "feat(purchase): show PO form totals and line context"
```

### Task 3: Searchable master data and read-only master exchange rates

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx:43-88,209-288`
- Modify: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx:19-28`
- Modify: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`

- [ ] **Step 1: Write failing tests for search and rate snapshot**

```tsx
test("searches supplier and RM masters beyond the initial page", async () => {
  render(<PurchaseOrderEditor />, { wrapper });
  fireEvent.click(screen.getByRole("combobox", { name: /supplier/i }));
  fireEvent.change(screen.getByPlaceholderText(/cari/i), { target: { value: "Supplier 51" } });
  await waitFor(() => expect(listSuppliersMock).toHaveBeenLastCalledWith(expect.objectContaining({ search: "Supplier 51" })));
});

test("fills a foreign PO rate from the master snapshot and does not render an editable rate input", async () => {
  // choose USD supplier and resolve exchange snapshot { USD: 16000, fetched_at }
  expect(screen.getByText(/kurs USD.*16\.000/i)).toBeDefined();
  expect(screen.queryByRole("spinbutton", { name: /kurs/i })).toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bunx vitest run src/test/purchase/po/components/po-editor.test.tsx --testNamePattern="initial page|master snapshot"`

Expected: list queries remain `take: 50` without search and the rate is editable/manual.

- [ ] **Step 3: Wire debounced server search**

Use component-local search state plus `useDebounce` and pass it to existing `useSupplierQuery({ take: 50, search })` and `useInventoryRMQuery({ take: 50, search })`. Pass `onSearchChange` into `EnhancedCreatableCombobox`; keep the currently selected supplier/RM in options when a filtered page excludes it.

- [ ] **Step 4: Wire master exchange-rate snapshot**

Consume `useExchangeRates()` in `PurchaseOrderEditor`. When selected supplier currency is IDR, keep rate `undefined` and date `null`. For USD/CNY/EUR with a valid positive snapshot value, set `exchange_rate` and `exchange_rate_date` through `form.setValue`; show a read-only summary, stale notice, or unavailable-rate validation message. Do not render editable `InputForm`/date inputs for rate fields.

- [ ] **Step 5: Extend totals test for foreign currency**

Assert foreign line/grand totals retain original currency and show `≈ IDR` based on the master snapshot.

- [ ] **Step 6: Run focused tests**

Run: `bunx vitest run src/test/purchase/po/components/po-editor.test.tsx`

Expected: all editor tests pass.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/purchase/po/components/form/po-editor.tsx apps/web/src/features/purchase/po/components/form/po-line-editor.tsx apps/web/src/test/purchase/po/components/po-editor.test.tsx
git commit -m "feat(purchase): search PO masters and source FX rates"
```

### Task 4: Draft-only edit route and save feedback

**REQUIRED SKILL:** `rbac-permissions`, `frontend-ui-design`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/app/(application)/purchase/po/$slug/edit.tsx:8-20`
- Modify: `apps/web/src/features/purchase/po/components/po-edit.tsx:5-22`
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx:130-179,330-358`
- Modify: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`
- Modify: `apps/web/src/test/purchase/po/components/po-actions.test.tsx`

- [ ] **Step 1: Write failing route/editor tests**

```tsx
test("renders an ordered PO edit URL as read-only instead of mounting the draft editor", () => {
  mockDetail({ status: "ORDERED" });
  render(<PurchaseOrderEditPage />);
  expect(screen.getByText(/tidak dapat diedit/i)).toBeDefined();
  expect(screen.queryByRole("button", { name: /simpan draft/i })).toBeNull();
});

test("disables the save button and announces saving while the draft mutation is pending", async () => {
  createDraftMock.mockReturnValue(new Promise(() => undefined));
  // fill valid form then submit
  expect(screen.getByRole("button", { name: /menyimpan/i })).toHaveProperty("disabled", true);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bunx vitest run src/test/purchase/po/components/po-editor.test.tsx src/test/purchase/po/components/po-actions.test.tsx --testNamePattern="read-only|saving"`

Expected: ordered PO mounts editor and save button remains a normal enabled button.

- [ ] **Step 3: Apply route permission and status UI**

Change the route `beforeLoad` to require only `PERMISSIONS.purchase.poCreate`. In `PurchaseOrderEditPage`, render a bordered read-only state for non-DRAFT data, including a semantic link/button to `/purchase/po/$slug`; do not redirect or destroy browser navigation state.

- [ ] **Step 4: Add saving/success feedback**

Use `notificationAtom` through `useSetAtom` after successful create/replace. Disable the form submit button while `create.isPending || replace.isPending` and render `Menyimpan...`.

- [ ] **Step 5: Run focused tests**

Run: `bunx vitest run src/test/purchase/po/components/po-editor.test.tsx src/test/purchase/po/components/po-actions.test.tsx`

Expected: route and submit-feedback tests pass.

- [ ] **Step 6: Commit**

```bash
git add "apps/web/src/app/(application)/purchase/po/$slug/edit.tsx" apps/web/src/features/purchase/po/components/po-edit.tsx apps/web/src/features/purchase/po/components/form/po-editor.tsx apps/web/src/test/purchase/po/components/po-editor.test.tsx apps/web/src/test/purchase/po/components/po-actions.test.tsx
git commit -m "fix(purchase): guard draft editing and save feedback"
```

### Task 5: Lifecycle 409 recovery with invalidate and refetch

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/use.po.ts:216-257`
- Modify: `apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx:19-93`
- Modify: `apps/web/src/features/purchase/po/components/actions/order-dialog.tsx:6-54`
- Modify: `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:69-259`
- Modify: `apps/web/src/test/purchase/po/use.po.test.tsx`
- Modify: `apps/web/src/test/purchase/po/components/po-actions.test.tsx`

- [ ] **Step 1: Write failing conflict tests**

```tsx
test("refetches the latest PO detail after an order conflict", async () => {
  orderPurchaseOrderMock.mockRejectedValue(new ApiClientError(409, "Stale", null));
  render(<OrderDialog open onOpenChange={vi.fn()} slug="po-a" version={1} />);
  fireEvent.click(screen.getByRole("button", { name: /terbitkan/i }));
  await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") })));
  expect(fetchQuerySpy).toHaveBeenCalledWith(poQueries.detail("po-a"));
  expect(screen.getByRole("button", { name: /muat ulang data/i })).toBeDefined();
});
```

Repeat the expectation for amend and cancel; test the reload action resets/copies the refreshed PO version before another mutation.

- [ ] **Step 2: Run tests to verify they fail**

Run: `bunx vitest run src/test/purchase/po/use.po.test.tsx src/test/purchase/po/components/po-actions.test.tsx --testNamePattern="conflict|Muat Ulang"`

Expected: invalidation happens without a fetch and dialogs expose no recovery control.

- [ ] **Step 3: Expose typed conflict refresh from action hook**

In `useActionPurchaseOrder`, replace fire-and-forget conflict invalidation with an async helper that awaits `invalidateQueries` and `fetchQuery(poQueries.detail(slug))`. Return a `refreshAfterConflict(slug): Promise<ResponsePurchaseOrderDTO>` function alongside `order`, `amend`, and `cancel`.

- [ ] **Step 4: Add dialog stale state**

Each dialog catches `ApiClientError` status 409 in its mutation `onError`, calls `refreshAfterConflict`, retains the dialog, and stores the result in local state. Render an alert plus `Muat Ulang Data`; clicking it applies the result’s version/default field values (or closes and lets detail rerender only after explicitly acknowledging).

```tsx
{stale && (
  <div role="alert" className="rounded-md border border-warning/25 bg-warning/10 p-3 text-sm text-warning">
    PO telah berubah oleh proses lain.
    <Button type="button" onClick={reload}>Muat Ulang Data</Button>
  </div>
)}
```

- [ ] **Step 5: Run focused tests**

Run: `bunx vitest run src/test/purchase/po/use.po.test.tsx src/test/purchase/po/components/po-actions.test.tsx`

Expected: all lifecycle actions invalidate/refetch on 409 and present the reload path.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/purchase/po/use.po.ts apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx apps/web/src/features/purchase/po/components/actions/order-dialog.tsx apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx apps/web/src/test/purchase/po/use.po.test.tsx apps/web/src/test/purchase/po/components/po-actions.test.tsx
git commit -m "fix(purchase): recover lifecycle dialogs from stale PO conflicts"
```

### Task 6: Final validation and review

**REQUIRED SKILL:** `frontend-security-review`, `frontend-code-review`, `verification-before-completion`

**Files:**
- Verify: all files modified by Tasks 1–5

- [ ] **Step 1: Run the PO focused suites**

Run: `bunx vitest run src/test/purchase/po/components/po-editor.test.tsx src/test/purchase/po/components/po-actions.test.tsx src/test/purchase/po/use.po.test.tsx src/test/components/form/input.test.tsx src/test/components/form/text-area.test.tsx src/test/lib/error.test.ts`

Expected: all tests pass.

- [ ] **Step 2: Run static validation**

Run: `bun run typecheck && bun run check`

Expected: both commands exit 0.

- [ ] **Step 3: Run focused security and code review**

Confirm no token storage, unsafe redirects, `dangerouslySetInnerHTML`, new secret `VITE_*` variable, new `any`, `as any`, or `z.coerce.*` were introduced. Confirm the edit route’s `poCreate` UX guard matches backend update permission requirements.

- [ ] **Step 4: Inspect diff hygiene**

Run: `git diff --check && git status --short`

Expected: no whitespace errors; status lists only intended PO usability files plus the pre-existing uncommitted PO fixes.

## Execution Amendments

- **Task 1 scope tightened:** `InputForm`/`TextareaForm` primitives are NOT modified. Blanket `""→0` removal would change semantics for 45 existing numeric call sites, and blanket `""→null` on textareas would break required-textarea dialogs whose Zod schemas expect strings (e.g., amend reason loses its Indonesian message). Empty-value normalization plus localized Indonesian messages are implemented at the **PO form schema boundary** instead (`po.form.schema.ts`, Task 2) using strict `z.preprocess` + explicit messages — no `z.coerce`. Task 1 therefore covers only `lib/utils/error.ts` nested-path mapping (+ its regression test); primitive test files listed in Task 1 are dropped, and the two normalization tests move into the PO editor/schema suite (Task 2).
- **Test matcher note:** the web Vitest environment has no jest-dom matchers (`toBeDisabled`/`toHaveAttribute` throw "Invalid Chai property"). Use native assertions (`toHaveProperty("disabled", true)`, `ariaChecked`) matching existing suite style.

## Plan Self-Review

- **Spec coverage:** Task 1 covers #18, #19, #21. Task 2 covers #14, #17, #23, #24. Task 3 covers #15, #16. Task 4 covers #20, #22. Task 5 covers #25. Existing #9 supplier/WO guard is preserved and extended by the spec’s single-supplier constraint.
- **Placeholder scan:** No deferred behavior or unspecified error handling remains; each task states exact tests, commands, and implementation target.
- **Type consistency:** All mutation flows retain `ApiClientError`; PO detail refresh returns `ResponsePurchaseOrderDTO`; form paths use `Path<T>` joined as dot notation.

# Purchase Candidate IDR Conversion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show original-currency and IDR-equivalent unit/quantity totals in the RM candidate supplier drawer, while persisting the exact displayed exchange-rate snapshot for a new non-IDR draft.

**Architecture:** The existing `exchangeRateQueries.rates()` TanStack Query source is read by `RmSupplierCompareDialog`. Supplier rows derive their two original-currency values and, for non-IDR rows with a usable rate, their two IDR equivalents. The dialog passes the loaded non-IDR rate and fetched-at timestamp to `useActionAddRmCandidateToPo`; the action uses that snapshot only for a new draft, while existing draft replacement continues preserving its stored rate fields.

**Tech Stack:** React 19, TypeScript, TanStack Query, Vitest + React Testing Library, existing `@erp/shared` PO/exchange-rate DTOs, semantic Tailwind tokens.

---

## File Structure

| File | Change | Responsibility |
|---|---|---|
| `apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx` | Modify | Fetch rate snapshot, derive/display original and IDR price/total values, surface rate state, and block non-IDR additions without a rate. |
| `apps/web/src/features/purchase/po/candidates/use.candidates.ts` | Modify | Accept the dialog snapshot in the typed Add-to-PO input and persist it for a new foreign-currency draft without fetching rates again. |
| `apps/web/src/test/purchase/po/candidates/components/rm-supplier-compare-dialog.test.tsx` | Modify | Cover IDR totals, foreign-currency conversion, stale warning, and unavailable-rate disabled state. |
| `apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx` | Modify | Cover use of the supplied snapshot for new drafts and retention of stored fields for existing drafts. |

No shared schema, endpoint, migration, service wrapper, or new file is required.

### Task 1: Specify Snapshot Persistence in the Candidate Action

**Files:**
- Modify: `apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx:116-150`
- Modify: `apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx:152-230`
- Modify: `apps/web/src/features/purchase/po/candidates/use.candidates.ts:29-75`

- [ ] **Step 1: Write the failing test for a supplied foreign-exchange snapshot**

  Replace the existing “latest exchange rate” test with a test that gives the mutation its snapshot explicitly. The mock sequence must contain only the draft-list GET and draft-create POST; a third exchange-rate GET would prove the old behavior remains.

  ```tsx
  test("creates a non-IDR draft with the exchange snapshot supplied by the drawer", async () => {
      apiFetchMock
          .mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 1, query: {} })
          .mockResolvedValueOnce(fullDraftPoFixture);

      const { result } = renderHook(() => useActionAddRmCandidateToPo(), { wrapper });
      await result.current.mutateAsync({
          supplier_slug: "sup-usd",
          rm_slug: "rm-a",
          qty: 50,
          unit_price: 5,
          currency: "USD",
          exchange_rate: 16000,
          exchange_rate_date: "2026-08-15T00:00:00.000Z",
      });

      expect(apiFetchMock).toHaveBeenCalledTimes(2);
      expect(apiFetchMock).toHaveBeenNthCalledWith(
          2,
          "/purchase/po",
          expect.objectContaining({
              method: "POST",
              json: expect.objectContaining({
                  exchange_rate: 16000,
                  exchange_rate_date: "2026-08-15T00:00:00.000Z",
                  items: [expect.objectContaining({ rm_slug: "rm-a", unit_price: 5 })],
              }),
          }),
      );
  });
  ```

- [ ] **Step 2: Write the failing test that appending preserves an existing draft snapshot**

  Create an existing USD draft fixture from `fullDraftPoFixture` with its own historical rate, then pass a newer supplied rate to the action. The PUT body must retain the draft detail values, not the supplied values.

  ```tsx
  test("keeps an existing non-IDR draft exchange snapshot when appending", async () => {
      const existingUsdDraft = {
          ...fullDraftPoFixture,
          currency: "USD" as const,
          exchange_rate: 15500,
          exchange_rate_date: new Date("2026-08-14T00:00:00.000Z"),
          items: [],
      };
      apiFetchMock
          .mockResolvedValueOnce({ items: [{ ...existingDraftListRow, currency: "USD" }], total: 1, page: 1, take: 1, query: {} })
          .mockResolvedValueOnce(existingUsdDraft)
          .mockResolvedValueOnce(fullDraftPoFixture);

      const { result } = renderHook(() => useActionAddRmCandidateToPo(), { wrapper });
      await result.current.mutateAsync({
          supplier_slug: "sup-usd",
          rm_slug: "rm-b",
          qty: 10,
          unit_price: 5,
          currency: "USD",
          exchange_rate: 16000,
          exchange_rate_date: "2026-08-15T00:00:00.000Z",
      });

      expect(apiFetchMock).toHaveBeenNthCalledWith(
          3,
          "/purchase/po/po-existing",
          expect.objectContaining({
              method: "PUT",
              json: expect.objectContaining({
                  exchange_rate: 15500,
                  exchange_rate_date: "2026-08-14T00:00:00.000Z",
              }),
          }),
      );
  });
  ```

- [ ] **Step 3: Run the action tests to verify they fail**

  Run:

  ```bash
  bunx vitest run src/test/purchase/po/candidates/use.candidates.test.tsx
  ```

  Expected: TypeScript/test failure because `AddRmCandidateToPoInput` does not yet accept `exchange_rate` or `exchange_rate_date`; the old test also still expects `/master/exchange-rates`.

- [ ] **Step 4: Make the action input a discriminated currency union and remove its rate refetch**

  In `use.candidates.ts`, import `ResponseExchangeRateDTO` from the shared exchange-rate schema and replace the current flat input with these types:

  ```ts
  type CandidatePoBaseInput = {
      supplier_slug: string;
      rm_slug: string;
      qty: number;
      unit_price: number;
  };

  type CandidateIdrPoInput = CandidatePoBaseInput & { currency: "IDR" };
  type CandidateForeignPoInput = CandidatePoBaseInput & {
      currency: Exclude<NonNullable<RequestPurchaseOrderDTO["currency"]>, "IDR">;
      exchange_rate: ResponseExchangeRateDTO["rates"][Exclude<NonNullable<RequestPurchaseOrderDTO["currency"]>, "IDR">];
      exchange_rate_date: string;
  };

  export type AddRmCandidateToPoInput = CandidateIdrPoInput | CandidateForeignPoInput;
  ```

  Remove the `exchangeRateQueries` import and `resolveExchangeFields`. At the new-draft branch, derive fields only from the discriminated input:

  ```ts
  const exchangeFields = input.currency === "IDR"
      ? {}
      : {
            exchange_rate: input.exchange_rate,
            exchange_rate_date: input.exchange_rate_date,
        };

  return create.mutateAsync({
      supplier_slug: input.supplier_slug,
      po_date: new Date().toISOString(),
      ...exchangeFields,
      items: [{
          rm_slug: input.rm_slug,
          ordered_qty: input.qty,
          manual_qty: input.qty,
          unit_price: input.unit_price,
          allocations: [],
      }],
  });
  ```

  Use `input` through the rest of the mutation instead of destructuring the old flat argument. Do not change the existing-draft `replace.mutateAsync` body: it deliberately retains `detail.exchange_rate` and `detail.exchange_rate_date`.

- [ ] **Step 5: Run the action tests to verify they pass**

  Run:

  ```bash
  bunx vitest run src/test/purchase/po/candidates/use.candidates.test.tsx
  ```

  Expected: all candidate action tests pass, including no extra exchange-rate request for a new foreign draft and preservation of an existing draft snapshot.

- [ ] **Step 6: Commit the action snapshot change**

  ```bash
  git add apps/web/src/features/purchase/po/candidates/use.candidates.ts apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx
  git commit -m "fix(purchase): persist candidate rate snapshot"
  ```

### Task 2: Display Original and IDR Totals in the Supplier Drawer

**Files:**
- Modify: `apps/web/src/test/purchase/po/candidates/components/rm-supplier-compare-dialog.test.tsx:34-105`
- Modify: `apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:1-218`

- [ ] **Step 1: Add deterministic exchange-rate fixtures and route-aware API mocking**

  The dialog now starts supplier and rate queries together, so stop using request-order-dependent `mockResolvedValueOnce` for its read data. Add this reusable fixture and helper below `apiFetchMock`:

  ```tsx
  const currentRates = {
      id: "00000000-0000-4000-8000-000000000001",
      base: "IDR" as const,
      rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 },
      fetched_at: "2026-08-15T00:00:00.000Z",
      stale: false,
  };

  function mockCompareData(
      suppliers: Array<{
          supplier_slug: string;
          supplier_code: string | null;
          supplier_name: string;
          currency: "IDR" | "USD" | "CNY" | "EUR";
          unit_price: number;
          min_buy: number | null;
          lead_time: number | null;
          is_preferred: boolean;
      }>,
      rates: typeof currentRates | Error = currentRates,
  ) {
      apiFetchMock.mockImplementation((path) => {
          if (path === "/purchase/po/candidates/rm-a/suppliers") {
              return Promise.resolve({ rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", suppliers });
          }
          if (path === "/master/exchange-rates") {
              return rates instanceof Error ? Promise.reject(rates) : Promise.resolve(rates);
          }
          return Promise.reject(new Error(`Unexpected request: ${path}`));
      });
  }
  ```

  Keep POST-specific tests using their explicit request mocks after this helper is applied, so their full Add-to-PO request sequence stays covered.

- [ ] **Step 2: Write failing display and availability tests**

  Add the following tests. They make the requested data visible and lock the rate-gating behavior.

  ```tsx
  test("shows original and IDR unit and quantity totals for a foreign supplier", async () => {
      mockCompareData([
          { supplier_slug: "sup-usd", supplier_code: "SUP-USD", supplier_name: "Supplier USD", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: false },
      ]);

      render(<RmSupplierCompareDialog rmSlug="rm-a" defaultQty={10} open onOpenChange={() => {}} />, { wrapper });

      expect(await screen.findByText("USD 5")).toBeDefined();
      expect(screen.getByText("Total USD 50")).toBeDefined();
      expect(screen.getByText("≈ Rp80.000 / unit")).toBeDefined();
      expect(screen.getByText("≈ Rp800.000 total")).toBeDefined();
      expect(screen.getByRole("button", { name: /add to po/i })).not.toHaveProperty("disabled", true);
  });

  test("keeps a stale rate usable and labels its freshness", async () => {
      mockCompareData(
          [{ supplier_slug: "sup-usd", supplier_code: null, supplier_name: "Supplier USD", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: false }],
          { ...currentRates, stale: true },
      );

      render(<RmSupplierCompareDialog rmSlug="rm-a" defaultQty={10} open onOpenChange={() => {}} />, { wrapper });

      expect(await screen.findByText(/kurs terakhir diperbarui/i)).toBeDefined();
      expect(screen.getByRole("button", { name: /add to po/i })).not.toHaveProperty("disabled", true);
  });

  test("disables foreign Add to PO when its exchange rate is unavailable", async () => {
      mockCompareData(
          [{ supplier_slug: "sup-usd", supplier_code: null, supplier_name: "Supplier USD", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: false }],
          new Error("rate service unavailable"),
      );

      render(<RmSupplierCompareDialog rmSlug="rm-a" defaultQty={10} open onOpenChange={() => {}} />, { wrapper });

      expect(await screen.findByText("Kurs tidak tersedia")).toBeDefined();
      expect(screen.getByRole("button", { name: /add to po/i })).toBeDisabled();
  });
  ```

  Update the existing IDR test fixture with `mockCompareData` and add assertions for `Rp1.000` plus `Total Rp30.000` after changing Qty to 30. Keep its Add-to-PO request assertion unchanged.

- [ ] **Step 3: Run the dialog tests to verify they fail**

  Run:

  ```bash
  bunx vitest run src/test/purchase/po/candidates/components/rm-supplier-compare-dialog.test.tsx
  ```

  Expected: the new original/IDR total text is missing and the unavailable-rate test finds an enabled button because the dialog does not yet query rates.

- [ ] **Step 4: Implement display helpers, rate-state gating, and snapshot forwarding**

  In `rm-supplier-compare-dialog.tsx`:

  1. Import `useQuery` from `@tanstack/react-query` and `exchangeRateQueries` from `@/features/master/exchange-rate/exchange-rate.queries`. Query the existing source only while a concrete RM drawer is open:

     ```ts
     const rateQuery = useQuery({
         ...exchangeRateQueries.rates(),
         enabled: open && rmSlug !== null,
     });
     const rateSnapshot = rateQuery.data;
     const isRateLoading = rateQuery.isLoading;
     ```

  2. Add two local pure formatters above the component. Keep the original price formatter at two decimal places and IDR rounding at zero decimal places:

     ```ts
     const formatOriginal = (amount: number, currency: string): string =>
         `${currency} ${amount.toLocaleString("id-ID", { maximumFractionDigits: 2 })}`;

     const formatIdr = (amount: number): string =>
         `Rp${amount.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
     ```

  3. Change `handleAddToPo` so it receives the selected supplier row and its row-derived rate. Guard the missing-snapshot case inside the handler as well as through the disabled button, then build one of the discriminated `AddRmCandidateToPoInput` values before calling `mutateAsync`:

     ```ts
     const handleAddToPo = async (supplier: (typeof sortedSuppliers)[number], rate: number | null) => {
         if (!rmSlug || qty <= 0) return;
         if (supplier.currency !== "IDR" && (rate == null || !rateSnapshot)) return;

     const input = supplier.currency === "IDR"
         ? { supplier_slug: supplier.supplier_slug, rm_slug: rmSlug, qty, unit_price: supplier.unit_price, currency: "IDR" as const }
         : {
               supplier_slug: supplier.supplier_slug,
               rm_slug: rmSlug,
               qty,
               unit_price: supplier.unit_price,
               currency: supplier.currency,
               exchange_rate: rate,
               exchange_rate_date: rateSnapshot.fetched_at.toISOString(),
           };
     const po = await addToPo.mutateAsync(input);
     ```

     Invoke it as `handleAddToPo(supplier, rate)`, only after calculating a positive finite `rate` for foreign currency. `IDR` does not need the exchange-rate query to stay enabled.

  4. Replace each single-line price cell with a compact, right-aligned stack:

     ```tsx
     <TableCell className="text-right font-mono tabular-nums">
         <p className="text-sm font-bold text-foreground">
             {formatOriginal(supplier.unit_price, supplier.currency)}
         </p>
         <p className="text-[10px] text-muted-foreground">
             Total {formatOriginal(qty * supplier.unit_price, supplier.currency)}
         </p>
         {supplier.currency !== "IDR" && rate != null && (
             <>
                 <p className="mt-1 text-[10px] font-bold text-foreground">≈ {formatIdr(supplier.unit_price * rate)} / unit</p>
                 <p className="text-[10px] text-muted-foreground">≈ {formatIdr(qty * supplier.unit_price * rate)} total</p>
             </>
         )}
         {supplier.currency !== "IDR" && isRateLoading && <p className="mt-1 text-[10px] text-muted-foreground">Memuat kurs…</p>}
         {supplier.currency !== "IDR" && !isRateLoading && rate == null && <p className="mt-1 text-[10px] text-destructive">Kurs tidak tersedia</p>}
         {supplier.currency !== "IDR" && rate != null && rateSnapshot.stale && (
             <p className="mt-1 text-[10px] text-warning">Kurs terakhir diperbarui {rateSnapshot.fetched_at.toLocaleString("id-ID")}</p>
         )}
     </TableCell>
     ```

     Calculate `rate` with a positive-finite check over `rateSnapshot?.rates[supplier.currency]`; treat `rateError`, a missing snapshot, an absent currency entry, zero, and non-finite values as unavailable. Rename the table heading from `Harga` to `Harga & Total`.

  5. Extend the button disabled condition for foreign rows:

     ```tsx
     disabled={
         pendingSupplier === supplier.supplier_slug ||
         qty <= 0 ||
         (supplier.currency !== "IDR" && (isRateLoading || rate == null))
     }
     ```

     The existing permission behavior remains unchanged: users without `purchase:po:create` do not see the button.

- [ ] **Step 5: Run focused frontend tests to verify they pass**

  Run:

  ```bash
  bunx vitest run src/test/purchase/po/candidates/use.candidates.test.tsx src/test/purchase/po/candidates/components/rm-supplier-compare-dialog.test.tsx
  ```

  Expected: all action and drawer tests pass. Foreign price/total conversions, stale warning, unavailable-rate guard, existing native totals, and draft persistence are covered.

- [ ] **Step 6: Run typecheck and palette architecture checks**

  Run from `apps/web`:

  ```bash
  bun run check
  ```

  Expected: convention checks report `0 error, 0 warn`; all architecture tests pass; `tsc --noEmit` exits 0.

- [ ] **Step 7: Commit the drawer conversion UI**

  ```bash
  git add apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx apps/web/src/test/purchase/po/candidates/components/rm-supplier-compare-dialog.test.tsx
  git commit -m "feat(purchase): show candidate totals in IDR"
  ```

### Task 3: Review the Complete Change Set

**Files:**
- Review: `apps/web/src/features/purchase/po/candidates/use.candidates.ts`
- Review: `apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx`
- Review: `apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx`
- Review: `apps/web/src/test/purchase/po/candidates/components/rm-supplier-compare-dialog.test.tsx`

- [ ] **Step 1: Inspect the final diff for unintended scope**

  Run:

  ```bash
  git diff main...HEAD -- apps/web/src/features/purchase/po/candidates apps/web/src/test/purchase/po/candidates
  ```

  Expected: only candidate hook/dialog and their focused tests changed; no backend, shared-schema, migration, endpoint, or dependency update appears.

- [ ] **Step 2: Re-run the exact focused regression suite**

  Run from `apps/web`:

  ```bash
  bunx vitest run src/test/purchase/po/candidates/use.candidates.test.tsx src/test/purchase/po/candidates/components/rm-supplier-compare-dialog.test.tsx
  ```

  Expected: all tests pass.

- [ ] **Step 3: Confirm a clean working tree**

  Run:

  ```bash
  git status --short
  ```

  Expected: no output after Task 2’s commit.

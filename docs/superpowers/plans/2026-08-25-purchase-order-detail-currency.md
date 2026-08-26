# Purchase Order Detail Currency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Display the PO's persisted currency, exchange-rate snapshot, original-currency line amounts, and conditional IDR equivalent on the purchase-order detail view.

**Architecture:** Keep the change in the two existing presentation components. `PurchaseOrderDetail` formats PO-level metadata and passes `po.currency` into `PurchaseOrderLinesTable`; the table formats persisted `unit_price` and `line_total` without recalculating from a live rate. The existing shared `ResponsePurchaseOrderDTO` remains the only contract.

**Tech Stack:** React 19, TypeScript, TanStack Start, Vitest, React Testing Library, `Intl`/`Number.prototype.toLocaleString`

---

## File Structure

- Modify `apps/web/src/features/purchase/po/components/po-detail.tsx`: render currency/rate/date metadata, original-currency total, conditional total IDR, and pass currency to the lines table.
- Modify `apps/web/src/features/purchase/po/components/po-lines-table.tsx`: accept the typed PO currency and format unit price plus line subtotal.
- Modify `apps/web/src/test/purchase/po/components/po-detail.test.tsx`: cover non-IDR display, IDR non-duplication, and missing rate-date fallback.

No production file is created. This is the smallest boundary that preserves the persisted PO snapshot and avoids a new formatting abstraction for only two consumers.

### Task 1: Add PO Detail Currency Presentation

**REQUIRED SKILL:** `frontend-testing`, `frontend-ui-design`, `frontend-type-safety`, `test-driven-development`

**Files:**
- Modify: `apps/web/src/test/purchase/po/components/po-detail.test.tsx:145-152`
- Modify: `apps/web/src/features/purchase/po/components/po-detail.tsx:76-97,164-170`
- Modify: `apps/web/src/features/purchase/po/components/po-lines-table.tsx:1-37`

- [ ] **Step 1: Write failing tests for a non-IDR PO and the IDR fallback**

Add these focused tests after `renders header, line balances, and typed timeline` in `apps/web/src/test/purchase/po/components/po-detail.test.tsx`:

```tsx
    test("shows the persisted foreign-currency snapshot and IDR equivalent", () => {
        const usdPo: ResponsePurchaseOrderDTO = {
            ...po,
            currency: "USD",
            exchange_rate: 16_250,
            exchange_rate_date: new Date("2026-08-10T00:00:00.000Z"),
            total_amount: 1_000,
            total_amount_idr: 16_250_000,
            items: po.items?.map((item) => ({
                ...item,
                unit_price: 100,
                line_total: 1_000,
                line_total_idr: 16_250_000,
            })),
        };

        render(<PurchaseOrderDetail po={usdPo} />, { wrapper });

        expect(screen.getByText("Currency").nextSibling?.textContent).toBe("USD");
        expect(screen.getByText("Kurs ke IDR").nextSibling?.textContent).toBe("Rp16.250");
        expect(screen.getByText("Tanggal Kurs").nextSibling?.textContent).toBe("10/8/2026");
        expect(screen.getByText("USD 100")).toBeDefined();
        expect(screen.getAllByText("USD 1.000").length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText("Total IDR").nextSibling?.textContent).toBe("Rp16.250.000");
    });

    test("shows rate one for IDR without duplicating an IDR-equivalent total", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });

        expect(screen.getByText("Currency").nextSibling?.textContent).toBe("IDR");
        expect(screen.getByText("Kurs ke IDR").nextSibling?.textContent).toBe("1");
        expect(screen.getByText("Tanggal Kurs").nextSibling?.textContent).toBe("-");
        expect(screen.getByText("Rp100")).toBeDefined();
        expect(screen.getAllByText("Rp1.000").length).toBeGreaterThanOrEqual(2);
        expect(screen.queryByText("Total IDR")).toBeNull();
    });
```

These assertions intentionally inspect each metadata label's adjacent value so repeated currency text elsewhere on the page cannot produce a false positive.

- [ ] **Step 2: Run the focused tests and confirm the new behavior fails**

Run from `apps/web`:

```bash
bun run test --run src/test/purchase/po/components/po-detail.test.tsx
```

Expected: FAIL in the two new tests because `Currency`, `Kurs ke IDR`, `Tanggal Kurs`, `Subtotal`, and `Total IDR` are not rendered, and line prices are still raw numbers.

- [ ] **Step 3: Pass currency into the existing line table**

In `apps/web/src/features/purchase/po/components/po-detail.tsx`, replace the current line-table call with:

```tsx
          <PurchaseOrderLinesTable
            items={po.items ?? []}
            currency={po.currency}
          />
```

This uses the PO-level currency snapshot; do not query current exchange rates or infer currency from the supplier master.

- [ ] **Step 4: Format unit prices and add original-currency subtotals**

Replace `apps/web/src/features/purchase/po/components/po-lines-table.tsx` with:

```tsx
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

type PurchaseOrderLinesTableProps = {
    items: ResponsePurchaseOrderDTO["items"];
    currency: ResponsePurchaseOrderDTO["currency"];
};

const formatAmount = (
    amount: number,
    currency: ResponsePurchaseOrderDTO["currency"],
): string =>
    currency === "IDR"
        ? `Rp${amount.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`
        : `${currency} ${amount.toLocaleString("id-ID", { maximumFractionDigits: 2 })}`;

export function PurchaseOrderLinesTable({
    items,
    currency,
}: PurchaseOrderLinesTableProps) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
                <thead>
                    <tr className="border-b border-border text-[10px] uppercase tracking-wide text-muted-foreground">
                        <th className="py-2 pr-2 font-semibold">RM</th>
                        <th className="py-2 pr-2 font-semibold">Order</th>
                        <th className="py-2 pr-2 font-semibold">Terima</th>
                        <th className="py-2 pr-2 font-semibold">Batal</th>
                        <th className="py-2 pr-2 font-semibold">Open</th>
                        <th className="py-2 pr-2 font-semibold">Harga</th>
                        <th className="py-2 pr-2 font-semibold">Subtotal</th>
                        <th className="py-2 pr-2 font-semibold">Manual</th>
                    </tr>
                </thead>
                <tbody>
                    {(items ?? []).map((item) => (
                        <tr key={item.slug} className="border-b border-border/60">
                            <td className="py-2 pr-2">
                                <span className="text-xs font-medium">{item.rm.name}</span>
                                <span className="block text-[10px] text-muted-foreground">{item.rm.code}</span>
                            </td>
                            <td className="py-2 pr-2 font-mono text-xs">{item.ordered_qty}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{item.net_received_qty}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{item.cancelled_qty}</td>
                            <td className="py-2 pr-2 font-mono text-xs font-semibold">{item.open_qty}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{formatAmount(item.unit_price, currency)}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{formatAmount(item.line_total, currency)}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{item.manual_qty}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
```

This deliberately formats persisted `line_total`; do not recompute it from quantity and price.

- [ ] **Step 5: Render the PO currency snapshot and conditional IDR total**

In `apps/web/src/features/purchase/po/components/po-detail.tsx`, add these local formatters below the receipt type aliases:

```tsx
const formatAmount = (
  amount: number,
  currency: ResponsePurchaseOrderDTO["currency"],
): string =>
  currency === "IDR"
    ? `Rp${amount.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`
    : `${currency} ${amount.toLocaleString("id-ID", { maximumFractionDigits: 2 })}`;

const formatIdr = (amount: number): string =>
  `Rp${amount.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
```

Then replace the metadata grid at current lines 76-97 with:

```tsx
          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div>
              <p className="text-muted-foreground">Tanggal PO</p>
              <p className="font-mono">
                {new Date(po.po_date).toLocaleDateString("id-ID")}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Currency</p>
              <p className="font-mono">{po.currency}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Kurs ke IDR</p>
              <p className="font-mono">
                {po.currency === "IDR" ? "1" : formatIdr(po.exchange_rate)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Tanggal Kurs</p>
              <p className="font-mono">
                {po.exchange_rate_date
                  ? new Date(po.exchange_rate_date).toLocaleDateString("id-ID")
                  : "-"}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Total</p>
              <p className="font-mono">
                {formatAmount(po.total_amount, po.currency)}
              </p>
            </div>
            {po.currency !== "IDR" && (
              <div>
                <p className="text-muted-foreground">Total IDR</p>
                <p className="font-mono">{formatIdr(po.total_amount_idr)}</p>
              </div>
            )}
            <div>
              <p className="text-muted-foreground">Sumber</p>
              <p className="font-mono">{po.source}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Status</p>
              <p className="font-mono">{po.status}</p>
            </div>
          </div>
```

Do not add a live exchange-rate query: detail must show the immutable saved PO rate and date.

- [ ] **Step 6: Run the focused component tests**

Run from `apps/web`:

```bash
bun run test --run src/test/purchase/po/components/po-detail.test.tsx
```

Expected: all tests in `po-detail.test.tsx` PASS, including both new currency cases and all existing lifecycle/RBAC behavior.

- [ ] **Step 7: Run frontend type and convention checks**

Run from the repository root:

```bash
bun run --cwd apps/web check
```

Expected: command exits with status 0; TypeScript and frontend convention checks report no errors.

- [ ] **Step 8: Review the final diff for scope**

Run from the repository root:

```bash
git diff --check && git diff -- apps/web/src/features/purchase/po/components/po-detail.tsx apps/web/src/features/purchase/po/components/po-lines-table.tsx apps/web/src/test/purchase/po/components/po-detail.test.tsx
```

Expected: `git diff --check` produces no output. The diff contains only the approved metadata, line formatting/subtotal, conditional total-IDR display, and focused tests; it contains no backend, schema, dependency, or live-rate-query change.

- [ ] **Step 9: Commit the implementation**

```bash
git add apps/web/src/features/purchase/po/components/po-detail.tsx apps/web/src/features/purchase/po/components/po-lines-table.tsx apps/web/src/test/purchase/po/components/po-detail.test.tsx
git commit -m "feat(purchase): show currency in PO detail"
```

Expected: commit succeeds after the repository's affected-package checks pass.

## Plan Self-Review

- Spec coverage: metadata currency/rate/date, line unit price/subtotal, original total, non-IDR total equivalent, IDR rate `1`, and null date fallback are all covered by Task 1.
- Scope: one test file and the two existing display components only; no independent subsystem or contract work exists.
- Type consistency: both components use `ResponsePurchaseOrderDTO["currency"]`; the table call and prop signature match.
- Placeholder scan: no deferred implementation steps, undefined helpers, or unspecified edge-case handling remain.

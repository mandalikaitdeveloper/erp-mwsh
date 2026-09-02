# PO Print to PDF Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Cetak PDF" action to the Purchase Order detail page (`purchase/po/{detail}`) that renders the formal PO document (header, line items, total, signature block) in a new window and auto-triggers the browser print dialog, so the user can save it as a PDF.

**Architecture:** Pure client-side. `PurchaseOrderDetail` already holds the full `ResponsePurchaseOrderDTO` — no new query, no BE endpoint. A new module builds a self-contained HTML string for the document and writes it into a `window.open()` popup, mirroring the existing `printFGList`/`printRMList` mechanism (not `renderCanonicalPrintHtml`, which is a flat list renderer with no header metadata / total row).

**Tech Stack:** React 19 (TanStack Start), TypeScript, Vitest + Testing Library, `@erp/shared` Zod DTOs.

**Spec:** `docs/superpowers/specs/2026-09-02-po-print-pdf-design.md`

---

## Global Constraints (Frontend SOP gates — carried from the approved spec)

- **F005 (BLOCKING):** No local schema mirror. `po-print.ts` and its test import `ResponsePurchaseOrderDTO` directly from `@erp/shared/purchase/po/po.schema` — never re-declare it.
- **F007 (BLOCKING):** No `z.coerce.*` anywhere touched by this plan (N/A — no schema/form code is added).
- **F001:** No `any`, `as any`, `Record<string, any>`, or bare `Function` in `po-print.ts` or `po-detail.tsx`. Test files may use `as any` only where the existing test suite already does (mocking `globalThis.window.open`), matching `fg-print.test.ts`'s established pattern.
- **F006:** `printPurchaseOrder` returns `boolean`, never `unknown`.
- **F003 (advisory):** Keep `po-detail.tsx` under 400 lines (currently ~303; this plan adds ~10 lines).
- **FS1:** No cross-feature `.service.ts` import — `po-print.ts` only imports `@/lib/utils` and `@erp/shared`.
- **FL1-FL3:** `po-print.ts` sits at component layer, consumed by `po-detail.tsx`; no upward imports.
- **FN1:** File is named `po-print.ts` (leaf-prefix, not `po/po.print.ts`).

---

## File Structure

- **Create:** `apps/web/src/features/purchase/po/components/po-print.ts` — `printPurchaseOrder(po)` + internal `renderPurchaseOrderPrintHtml(po)` HTML builder.
- **Create:** `apps/web/src/test/purchase/po/components/po-print.test.ts` — unit tests for the above.
- **Modify:** `apps/web/src/features/purchase/po/components/po-detail.tsx` — add "Cetak PDF" button + popup-blocked inline alert.
- **Modify:** `apps/web/src/test/purchase/po/components/po-detail.test.tsx` — cover the new button.

---

### Task 1: `po-print.ts` — PO document HTML builder + print trigger

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing` (cross-cutting: `frontend-type-safety`)

**Files:**
- Create: `apps/web/src/features/purchase/po/components/po-print.ts`
- Test: `apps/web/src/test/purchase/po/components/po-print.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/test/purchase/po/components/po-print.test.ts`:

```ts
import { describe, expect, test, vi } from "vitest";
import { printPurchaseOrder } from "@/features/purchase/po/components/po-print";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

const mockPo: ResponsePurchaseOrderDTO = {
    slug: "po-a",
    po_number: "PO-202609-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier Aroma" },
    category: "LOCAL",
    source: "MANUAL",
    status: "ORDERED",
    currency: "USD",
    exchange_rate: 16000,
    exchange_rate_date: new Date("2026-09-01T00:00:00.000Z"),
    version: 2,
    po_date: new Date("2026-09-01T00:00:00.000Z"),
    expected_delivery_date: new Date("2026-09-10T00:00:00.000Z"),
    notes: "Kirim pagi hari",
    total_amount: 500,
    total_amount_idr: 8_000_000,
    ordered_by: "buyer@test.local",
    ordered_at: new Date("2026-09-01T00:00:00.000Z"),
    cancelled_by: null,
    cancelled_at: null,
    created_by: "buyer@test.local",
    updated_by: "buyer@test.local",
    created_at: new Date("2026-09-01T00:00:00.000Z"),
    updated_at: new Date("2026-09-01T00:00:00.000Z"),
    item_count: 1,
    ordered_qty: 5,
    net_received_qty: 0,
    missing_qty: 0,
    cancelled_qty: 0,
    open_qty: 5,
    items: [{
        slug: "item-1",
        rm: { slug: "rm-a", code: "RM-A", name: "Rose Absolute", uom: "KG" },
        ordered_qty: 5,
        net_received_qty: 0,
        missing_qty: 0,
        cancelled_qty: 0,
        open_qty: 5,
        manual_qty: 0,
        unit_price: 100,
        line_total: 500,
        line_total_idr: 8_000_000,
        expected_delivery_date: null,
        estimated_arrival_date: new Date("2026-09-10T00:00:00.000Z"),
        notes: null,
        override_reason: null,
        allocations: [],
    }],
};

function mockPopup() {
    let writtenHtml = "";
    const mockWin = {
        document: {
            open: vi.fn(),
            write: vi.fn((html: string) => { writtenHtml = html; }),
            close: vi.fn(),
        },
    };
    const originalOpen = globalThis.window?.open;
    if (!globalThis.window) (globalThis as any).window = {};
    globalThis.window.open = vi.fn().mockReturnValue(mockWin) as any;
    return { mockWin, getHtml: () => writtenHtml, restore: () => { if (originalOpen) globalThis.window.open = originalOpen; } };
}

describe("po-print (Purchase Order document print)", () => {
    test("returns false when the popup is blocked", () => {
        const originalOpen = globalThis.window?.open;
        if (!globalThis.window) (globalThis as any).window = {};
        globalThis.window.open = vi.fn().mockReturnValue(null) as any;

        expect(printPurchaseOrder(mockPo)).toBe(false);

        if (originalOpen) globalThis.window.open = originalOpen;
    });

    test("opens window and writes the PO document with header, items, total, and signatures", () => {
        const { mockWin, getHtml, restore } = mockPopup();

        const result = printPurchaseOrder(mockPo);
        expect(result).toBe(true);
        expect(mockWin.document.open).toHaveBeenCalled();
        expect(mockWin.document.write).toHaveBeenCalled();
        expect(mockWin.document.close).toHaveBeenCalled();

        const html = getHtml();
        expect(html).toContain("PO-202609-0001");
        expect(html).toContain("Supplier Aroma");
        expect(html).toContain("Rose Absolute");
        expect(html).toContain("TOTAL");
        expect(html).toContain("Subtotal IDR");
        expect(html).toContain("Dibuat Oleh:");
        expect(html).toContain("( PPIC )");
        expect(html).toContain("Disetujui Oleh:");
        expect(html).toContain("( Direktur / COO )");

        restore();
    });

    test("omits the IDR column for an IDR-denominated PO", () => {
        const idrPo = { ...mockPo, currency: "IDR" as const };
        const { getHtml, restore } = mockPopup();

        printPurchaseOrder(idrPo);
        expect(getHtml()).not.toContain("Subtotal IDR");

        restore();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bun test src/test/purchase/po/components/po-print.test.ts`
Expected: FAIL — `Cannot find module '@/features/purchase/po/components/po-print'`

- [ ] **Step 3: Write the implementation**

Create `apps/web/src/features/purchase/po/components/po-print.ts`:

```ts
import { formatCurrencyAmount, formatIdr } from "@/lib/utils";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

function escapeHtml(s: string | number | null | undefined): string {
    if (s == null) return "";
    return String(s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatPrintDate(value: Date | string | null | undefined): string {
    if (!value) return "-";
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "-";
    return date.toLocaleDateString("id-ID", { dateStyle: "long" });
}

/**
 * Bangun dokumen PO formal (header + baris item + total + tanda tangan) sebagai
 * HTML siap cetak. BUKAN varian dari renderCanonicalPrintHtml — helper itu
 * renderer list generik (kolom/baris flat, tanpa header metadata / total row)
 * yang dipakai 5+ caller lain; PO detail adalah dokumen, bukan list.
 */
function renderPurchaseOrderPrintHtml(po: ResponsePurchaseOrderDTO): string {
    const items = po.items ?? [];
    const showIdr = po.currency !== "IDR";
    const poLabel = po.po_number ?? `Draft ${po.slug}`;
    const now = new Date().toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short" });

    const infoRows: Array<[string, string]> = [
        ["No. PO", poLabel],
        ["Tanggal PO", formatPrintDate(po.po_date)],
        ["Status", po.status],
        ["Supplier", `${po.supplier.name} (${po.supplier.code})`],
        ["Mata Uang", po.currency],
    ];
    if (showIdr) infoRows.push(["Kurs", po.exchange_rate.toLocaleString("id-ID")]);
    if (po.expected_delivery_date) infoRows.push(["Estimasi Kirim", formatPrintDate(po.expected_delivery_date)]);
    if (po.notes) infoRows.push(["Catatan", po.notes]);

    const infoHtml = infoRows
        .map(([label, value]) => `<div class="info-row"><span class="info-label">${escapeHtml(label)}</span><span class="info-value">${escapeHtml(value)}</span></div>`)
        .join("");

    const idrHeaderCell = showIdr ? "<th>Subtotal IDR</th>" : "";
    const tbody = items
        .map((item, i) => {
            const idrCell = showIdr ? `<td class="num">${escapeHtml(formatIdr(item.line_total_idr))}</td>` : "";
            return `<tr>
                <td class="num">${i + 1}</td>
                <td>${escapeHtml(item.rm.name)}<span class="rm-code">${escapeHtml(item.rm.code ?? "-")}</span></td>
                <td>${escapeHtml(item.rm.uom ?? "-")}</td>
                <td class="num">${escapeHtml(item.ordered_qty)}</td>
                <td>${escapeHtml(formatPrintDate(item.estimated_arrival_date))}</td>
                <td class="num">${escapeHtml(formatCurrencyAmount(item.unit_price, po.currency))}</td>
                <td class="num">${escapeHtml(formatCurrencyAmount(item.line_total, po.currency))}</td>
                ${idrCell}
            </tr>`;
        })
        .join("");

    const totalIdrCell = showIdr ? `<td class="num">${escapeHtml(formatIdr(po.total_amount_idr))}</td>` : "";

    return `<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8" />
    <title>${escapeHtml(poLabel)} - ERP SYSTEM</title>
    <style>
        * { box-sizing: border-box; }
        html, body {
            margin: 0;
            padding: 0;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            color: #0f172a;
            background: #fff;
        }
        body { padding: 24px; font-size: 11px; }

        .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            margin-bottom: 20px;
            padding-bottom: 16px;
            border-bottom: 2px solid #0f172a;
        }
        .header-left h1 {
            margin: 0 0 4px;
            font-size: 20px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: -0.025em;
        }
        .header-left p.subtitle { margin: 0; font-size: 10px; color: #64748b; font-weight: 500; }
        .header-right { text-align: right; }
        .header-right p.print-date { margin: 0 0 2px; font-size: 11px; font-weight: 700; }
        .header-right p.stamp {
            margin: 0;
            font-size: 10px;
            color: #64748b;
            text-transform: uppercase;
            font-weight: 700;
            letter-spacing: -0.05em;
        }

        .info-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 4px 24px;
            margin-bottom: 20px;
            font-size: 11px;
        }
        .info-row { display: flex; justify-content: space-between; border-bottom: 1px dotted #cbd5e1; padding-bottom: 2px; }
        .info-label { color: #64748b; font-weight: 700; text-transform: uppercase; font-size: 9px; letter-spacing: 0.05em; }
        .info-value { font-weight: 600; text-align: right; }

        table { width: 100%; border-collapse: collapse; font-size: 11px; border: 1px solid #cbd5e1; }
        thead th {
            background: #f1f5f9;
            color: #0f172a;
            text-align: left;
            font-weight: 900;
            font-size: 9px;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            padding: 6px 8px;
            border: 1px solid #cbd5e1;
        }
        tbody td, tfoot td { padding: 5px 8px; border: 1px solid #cbd5e1; vertical-align: top; }
        tbody tr:nth-child(even) td { background: #f8fafc; }
        td.num { text-align: right; font-variant-numeric: tabular-nums; }
        .rm-code { display: block; font-size: 9px; color: #64748b; }
        tfoot .total-row td { font-weight: 900; background: #f1f5f9; }
        .total-label { text-transform: uppercase; font-size: 10px; letter-spacing: 0.05em; }

        .signature-area {
            margin-top: 32px;
            width: 100%;
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            break-inside: avoid;
            page-break-inside: avoid;
        }
        .sig-box { text-align: center; width: 200px; }
        .sig-title {
            font-weight: 700;
            font-size: 10px;
            margin: 0 0 56px 0;
            text-transform: uppercase;
            letter-spacing: 0.1em;
            color: #1e293b;
            text-decoration: underline;
            text-underline-offset: 4px;
        }
        .sig-line { border-top: 1px solid #0f172a; margin: 0 auto 4px auto; width: 180px; }
        .sig-role { margin: 0; font-size: 9px; color: #64748b; font-weight: 700; text-transform: uppercase; font-style: italic; }

        .toolbar { display: flex; gap: 8px; margin-bottom: 16px; }
        .toolbar button {
            font-family: inherit;
            font-size: 12px;
            font-weight: 600;
            padding: 6px 14px;
            border: 1px solid #cbd5e1;
            background: #fff;
            border-radius: 4px;
            cursor: pointer;
        }
        .toolbar button.primary { background: #0f172a; color: #fff; border-color: #0f172a; }

        @media print {
            @page { size: A4 portrait; margin: 15mm 12mm; }
            body { padding: 0; font-size: 10px; }
            .toolbar { display: none !important; }
            thead { display: table-header-group; }
            tr { break-inside: avoid !important; page-break-inside: avoid !important; }
            table, th, td {
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
                border-collapse: collapse;
            }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <button class="primary" onclick="window.print()">Cetak / Simpan PDF</button>
        <button onclick="window.close()">Tutup</button>
    </div>

    <div class="header">
        <div class="header-left">
            <h1>Purchase Order - ERP SYSTEM</h1>
            <p class="subtitle">${escapeHtml(poLabel)}</p>
        </div>
        <div class="header-right">
            <p class="print-date">Tanggal Cetak: ${escapeHtml(now)}</p>
            <p class="stamp">ERP SYSTEM - AUTO GENERATED</p>
        </div>
    </div>

    <div class="info-grid">${infoHtml}</div>

    <table>
        <thead>
            <tr>
                <th style="width:32px">#</th>
                <th>RM</th>
                <th>UOM</th>
                <th>Qty Order</th>
                <th>Estimasi Tiba</th>
                <th>Harga Satuan</th>
                <th>Subtotal</th>
                ${idrHeaderCell}
            </tr>
        </thead>
        <tbody>${tbody}</tbody>
        <tfoot>
            <tr class="total-row">
                <td colspan="6" class="total-label">TOTAL</td>
                <td class="num">${escapeHtml(formatCurrencyAmount(po.total_amount, po.currency))}</td>
                ${totalIdrCell}
            </tr>
        </tfoot>
    </table>

    <div class="signature-area">
        <div class="sig-box">
            <p class="sig-title">Dibuat Oleh:</p>
            <div class="sig-line"></div>
            <p class="sig-role">( PPIC )</p>
        </div>
        <div class="sig-box">
            <p class="sig-title">Diketahui Oleh:</p>
            <div class="sig-line"></div>
            <p class="sig-role">( Head Dept / Manager )</p>
        </div>
        <div class="sig-box">
            <p class="sig-title">Disetujui Oleh:</p>
            <div class="sig-line"></div>
            <p class="sig-role">( Direktur / COO )</p>
        </div>
    </div>

    <script>
        window.addEventListener("load", () => {
            setTimeout(() => window.print(), 200);
        });
    </script>
</body>
</html>`;
}

/**
 * Cetak dokumen PO formal di window baru (window.open + auto window.print()),
 * mekanisme sama dengan printFGList/printRMList. Kembalikan false kalau popup
 * blocker aktif agar caller bisa tampilkan warning inline.
 */
export function printPurchaseOrder(po: ResponsePurchaseOrderDTO): boolean {
    const win = window.open("", "_blank", "width=1024,height=720");
    if (!win) return false;

    win.document.open();
    win.document.write(renderPurchaseOrderPrintHtml(po));
    win.document.close();
    return true;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bun test src/test/purchase/po/components/po-print.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components/po-print.ts apps/web/src/test/purchase/po/components/po-print.test.ts
git commit -m "feat(purchase): add PO detail print-to-PDF document builder"
```

---

### Task 2: Wire "Cetak PDF" button into `po-detail.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-detail.tsx:1-20` (imports), `:25-56` (state), `:86-152` (action bar + alert)
- Test: `apps/web/src/test/purchase/po/components/po-detail.test.tsx`

- [ ] **Step 1: Write the failing tests**

In `apps/web/src/test/purchase/po/components/po-detail.test.tsx`, add a mock for the new module near the existing `vi.mock` calls (after the `jotai` mock, before `import { PurchaseOrderDetail } ...`):

```ts
const printMock = vi.fn();
vi.mock("@/features/purchase/po/components/po-print", () => ({
    printPurchaseOrder: (...args: unknown[]) => printMock(...args),
}));
```

Add `printMock.mockReset();` inside the existing `beforeEach` block, alongside the other `.mockReset()` calls:

```ts
    beforeEach(() => {
        heldPermissions.clear();
        heldPermissions.add("purchase:po:local:write");
        heldPermissions.add("purchase:po:local:order");
        heldPermissions.add("purchase:po:local:receive");
        heldPermissions.add("purchase:po:local:reverse");
        heldPermissions.add("warehouse:read");
        createReceiptMock.mockReset();
        reverseReceiptMock.mockReset();
        deleteDraftMock.mockReset();
        navigateMock.mockReset();
        printMock.mockReset();
    });
```

Add three new `test(...)` blocks at the end of the `describe("PurchaseOrderDetail", ...)` body, right before the final closing `});`:

```ts
    test("prints the PO document when Cetak PDF is clicked", () => {
        printMock.mockReturnValue(true);
        render(<PurchaseOrderDetail po={po} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Cetak PDF" }));

        expect(printMock).toHaveBeenCalledWith(po);
        expect(screen.queryByText(/Popup diblokir/i)).toBeNull();
    });

    test("shows an inline alert when the print popup is blocked", () => {
        printMock.mockReturnValue(false);
        render(<PurchaseOrderDetail po={po} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Cetak PDF" }));

        expect(screen.getByText(/Popup diblokir/i)).toBeDefined();
    });

    test("shows Cetak PDF for a DRAFT PO too", () => {
        const draft = { ...po, status: "DRAFT" as const, po_number: null };
        render(<PurchaseOrderDetail po={draft} />, { wrapper });
        expect(screen.getByRole("button", { name: "Cetak PDF" })).toBeDefined();
    });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bun test src/test/purchase/po/components/po-detail.test.tsx`
Expected: FAIL — `Unable to find an accessible element with the role "button" and name "Cetak PDF"`

- [ ] **Step 3: Implement the button**

In `apps/web/src/features/purchase/po/components/po-detail.tsx`, change line 3 from:

```tsx
import { ArrowLeft, Send } from "lucide-react";
```

to:

```tsx
import { ArrowLeft, Printer, Send } from "lucide-react";
```

Add a new import after line 16 (`import { ReversalDialog } from "../receipt/components/reversal-dialog";`):

```tsx
import { printPurchaseOrder } from "./po-print";
```

Add a new state declaration after line 31 (`const [receiptOpen, setReceiptOpen] = useState(false);`):

```tsx
  const [printBlocked, setPrintBlocked] = useState(false);
```

In the action bar (the `<div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">` block), add the print button as the first child, right after the opening `<div>` tag (before the `{editable && canEdit && (...)}` block):

```tsx
            <Button
              size="sm"
              variant="outline"
              onClick={() => setPrintBlocked(!printPurchaseOrder(po))}
            >
              <Printer className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              Cetak PDF
            </Button>
```

Right after the existing `{remove.error && (...)}` alert block (currently lines 148-152), add a second alert:

```tsx
          {printBlocked && (
            <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.
            </p>
          )}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bun test src/test/purchase/po/components/po-detail.test.tsx`
Expected: PASS (all tests, including the 3 new ones)

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components/po-detail.tsx apps/web/src/test/purchase/po/components/po-detail.test.tsx
git commit -m "feat(purchase): add Cetak PDF button to PO detail action bar"
```

---

### Task 3: Manual browser verification

**REQUIRED SKILL:** none (manual QA — no code written)

- [ ] **Step 1: Start the FE dev server**

Run: `cd apps/web && bun run dev`

- [ ] **Step 2: Verify in browser**

Open a PO detail page (`/purchase/po/local` → click any PO, or a `DRAFT` one from `/purchase/draft/local`). Confirm:
- "Cetak PDF" button appears in the action bar for every status, including `DRAFT`.
- Clicking it opens a new window/tab showing the PO document (masthead, info-grid with No. PO/Tanggal PO/Status/Supplier/Mata Uang, item rows, bold TOTAL row, 3-column signature block) and the OS print dialog appears automatically.
- For a foreign-currency PO, the "Subtotal IDR" column and "Kurs" info row appear; for an IDR PO they don't.
- Disable popups for `localhost` in the browser, click "Cetak PDF" again, and confirm the inline "Popup diblokir browser..." message appears instead of a crash.

- [ ] **Step 3: Stop the dev server**

Kill the `bun run dev` process (Ctrl+C).

---

## Self-Review Notes

- **Spec coverage:** Header info-grid fields ✓ (Task 1), line item columns ✓ (Task 1, excludes Terima/Missing/Batal/Open/Manual), total row ✓, signature block ✓, button visibility for all statuses including DRAFT ✓ (Task 2, test), popup-blocked inline alert reusing the existing pattern ✓ (Task 2).
- **Placeholder scan:** No TBD/TODO; every step has runnable code and exact commands.
- **Type consistency:** `printPurchaseOrder(po: ResponsePurchaseOrderDTO): boolean` — same signature used in the spec, `po-print.ts`, and both test files. `renderPurchaseOrderPrintHtml` is internal (not exported), matching the spec's "dedicated, non-shared template function" decision.
- **No new BE work, no new dependency** — consistent with the approved spec's chosen approach.

---

## Next: Review

After Tasks 1-2 land and Task 3's manual check passes, run the code review the user requested at kickoff:
- `frontend-code-review` (or `requesting-code-review` for the whole-branch pass) before `finishing-a-development-branch` opens the PR to `main`.

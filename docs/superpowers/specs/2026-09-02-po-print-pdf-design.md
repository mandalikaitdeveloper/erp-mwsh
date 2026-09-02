# Purchase Order Detail — Print to PDF

**Date:** 2026-09-02
**Branch:** `feature/po-print-pdf`
**Scope:** `apps/web/` only (frontend, no backend changes)

## Problem

`purchase/po/{detail}` has no way to produce a printable/shareable document of a
Purchase Order. Users need a "Cetak PDF" action that renders a formal PO
document (not a screen snapshot) and lets the browser's native print dialog
save it as a PDF.

## Precedent

Two existing print flows already exist in the codebase: `printFGList` and
`printRMList` (`apps/web/src/features/inventory/{fg,rm}/components/*-print.ts`).
Both are **list** printers: they take `columns`/`rows` shaped identically to
the module's CSV export, open a new window, write a self-contained HTML
document via `renderCanonicalPrintHtml` (`apps/web/src/lib/utils/print-report.ts`),
and auto-trigger `window.print()`. The user picks "Save as PDF" as the print
destination in the browser dialog — no server-side PDF generation, no new
dependency.

A PO detail page is not a list — it's a single **document** (header metadata +
line items + totals + signatures), and `usePurchaseOrderDetail`/`poQueries.detail`
already loads the full `ResponsePurchaseOrderDTO` client-side (items, supplier,
totals, receipts, timeline). Nothing needs to be fetched fresh for printing.

## Approaches Considered

1. **Browser print-to-PDF (chosen).** Pure client-side, reusing the loaded
   detail DTO. Zero new dependency, zero new BE endpoint/module.
2. **Server-generated PDF file.** A BE endpoint returning an `application/pdf`
   binary, following `backend-export-csv`-style response conventions. Rejected:
   requires adding a PDF-rendering dependency (none is installed — no
   `pdfkit`/`puppeteer`/`@react-pdf/renderer` in the repo) and a full BE module
   surface (schema/service/controller/route) for data the client already has.
   `backend-export-csv`'s endpoint pattern exists because bulk lists don't ship
   every row to the client; a PO detail page already does.

## Design

### Data flow

No new query, no new BE surface. `PurchaseOrderDetail` already receives
`po: ResponsePurchaseOrderDTO` as a prop. A new print function takes that same
object and renders it into a new window.

### New file: `apps/web/src/features/purchase/po/components/po-print.ts`

```ts
export function printPurchaseOrder(po: ResponsePurchaseOrderDTO): boolean
```

- Builds a **dedicated** print HTML template — not a call into
  `renderCanonicalPrintHtml`. That helper is a generic flat list renderer
  (columns/rows, no metadata block, no total row) already shared by 5+
  callers; bolting document-specific concerns (info-grid header, grand-total
  row) onto it for a single new caller would be an unrequested abstraction.
  Instead `po-print.ts` owns its own template function
  (`renderPurchaseOrderPrintHtml`), reusing the same visual language (border
  style, `@media print` A4 rules, 3-column signature block) by copying the
  relevant CSS — presentation duplication, not logic duplication.
- Uses the same `window.open("", "_blank", "width=1024,height=720")` →
  `document.write(html)` → auto `window.print()` mechanism as
  `printFGList`/`printRMList`. Returns `false` (caller shows an inline error)
  when the popup is blocked, mirroring the existing contract.

### Document content

**Header info-grid** (2-column label/value grid, between the masthead and the
item table):
- No. PO — `po.po_number ?? "Draft " + po.slug`
- Tanggal PO — `po.po_date`, `id-ID` long date
- Status — `po.status`
- Supplier — `${po.supplier.name} (${po.supplier.code})`
- Mata Uang — `po.currency`
- Kurs — `po.exchange_rate`, only shown when `po.currency !== "IDR"`
- Estimasi Kirim — `po.expected_delivery_date`, only shown when present
- Catatan — `po.notes`, only shown when present

**Line items table** — one row per `po.items[]`:
- RM (code + name)
- UOM
- Qty Order
- Estimasi Tiba (`estimated_arrival_date`)
- Harga Satuan (`unit_price`, currency-formatted)
- Subtotal (`line_total`, currency-formatted)
- Subtotal IDR (`line_total_idr`) — only shown when `po.currency !== "IDR"`

Internal fulfillment-tracking columns (Terima/Missing/Batal/Open/Manual, as
shown in `PurchaseOrderLinesTable` on-screen) are **excluded** — this document
is meant to be sent to/archived for the supplier, not to track receiving
status.

**Total row** — bold row at the end of the table: `po.total_amount`
(+ `po.total_amount_idr` when foreign currency).

**Signature block** — the existing canonical 3-column block (Dibuat Oleh /
Diketahui Oleh / Disetujui Oleh), same roles as `print-report.ts`.

### UI change: `apps/web/src/features/purchase/po/components/po-detail.tsx`

- Add a "Cetak PDF" `Button` (`variant="outline"`, `size="sm"`, `Printer`
  icon from `lucide-react`) to the existing action-bar `flex flex-wrap` row,
  alongside Edit/Order/Amend/Cancel/Receive.
- **Visible for every PO status**, including `DRAFT` — useful for internal
  review before a PO is issued (draft label falls back to `"Draft " + slug`,
  matching how the on-screen title already handles unissued POs).
- `onClick`: `const ok = printPurchaseOrder(po); if (!ok) setPrintBlocked(true)`.
- Reuses the existing inline-alert pattern already in this component
  (`remove.error` renders a `<p role="alert">…</p>` styled with
  `border-destructive/25 bg-destructive/10`) for the popup-blocked case — no
  new toast/notification system.
- No new permission check: printing is available to anyone who can already
  view the detail page (existing `poPermission(category, "read")` gate on the
  route).

### Error handling

The only failure mode is the browser popup blocker (`window.open` returning
`null`), handled identically to `printFGList`/`printRMList`: the function
returns `false`, the caller surfaces an inline message. No new async state —
the data is already on the page, so there's no loading state to manage.

### Testing

New file: `apps/web/src/test/purchase/po/components/po-print.test.ts`,
mirroring `apps/web/src/test/inventory/fg/fg-print.test.ts`:
- Mocks `window.open`, asserts the written HTML contains the PO number,
  supplier name, an item row, the TOTAL row, and the signature block.
- Asserts `printPurchaseOrder` returns `false` when `window.open` returns
  `null` (popup blocked).

## SOP Compliance

This change touches `apps/web/` only — no `apps/api/` changes, so the
**Backend SOP** (`docs/conventions/sop-design-rules.md`) does not apply.
`backend-export-csv` specifically is N/A: its BE `/export/print` endpoint
pattern exists to shape bulk-list rows for the client; a PO detail page
already has its full DTO loaded, so no endpoint is needed.

**Frontend SOP** (`docs/conventions/frontend-sop-design-rules.md`):

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | `po-print.ts` is typed against `ResponsePurchaseOrderDTO` from `@erp/shared`; no `any`/`Record<string, any>` needed — HTML is built via typed template literals over known fields. |
| Return type `unknown` — use specific DTO (F006) | Yes | `printPurchaseOrder` returns `boolean`, not `unknown`. |
| Mutation-hook naming (F002) | N/A | No `useMutation` involved — no network call, no hook added. |
| Component ≤400 lines (F003, advisory) | Yes | `po-detail.tsx` gains one `Button` + a few lines of state; stays well under 400. `po-print.ts` is a new, single-purpose file. |
| useMutation explicit generic (F004) | N/A | No mutation. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | Uses `ResponsePurchaseOrderDTO` imported directly from `@erp/shared/purchase/po/po.schema`; no local schema declared. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | N/A | No schema/form involved; purely a read-only render of already-typed data. |
| No cross-feature .service.ts import (FS1) | Yes | `po-print.ts` only imports from within `features/purchase/po/` and shared/component-level utilities; no other feature's `.service.ts`. |
| Layer direction (FL1-FL3) | Yes | `po-print.ts` sits at the component layer, consumed by `po-detail.tsx` (a component); it does not import from `schema.ts`→`service.ts`→`queries.ts` in the wrong direction — it only consumes the already-fetched DTO type. |
| Leaf-prefix naming (FN1) | Yes | `po-print.ts` — no dotted-compound repeating the ancestor folder name (`po/po.print.ts` would violate; `po-print.ts` doesn't). |

## Out of Scope

- Server-generated PDF binaries (see Approaches Considered).
- Printing receipts/timeline history (explicitly excluded per scoping
  decision — this prints the formal PO document only).
- CSV/Excel export for PO (not requested; no existing precedent for POs).

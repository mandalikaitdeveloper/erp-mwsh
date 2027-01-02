# Frontend security review: PO arrival estimate display revision (T10)

Plan: `docs/plans/2027-01-02-po-eta-display.md`. Self-review by the builder (FE). It never closes the CODE gate.

Scope: apps/web/src/features/purchase/po, range aff8dd79f..1ac49ca6d
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: first pass; no security fix was necessary, and the scan output of `check:security` is in the task report
Status: PASS

## Entry points reviewed: 3 reads (no route, service, query, or hook file changed)

- `/purchase/po/$slug` → `PoDetailItems` → `usePurchaseOrderDetail` → `GET /api/app/purchase/po/:slug` (`requireAnyPerm` of the three category read keys)
- `/purchase/po`, view `Item PO` → `PurchaseOrderItemViewTable` (label only; the existing lines read)
- `Cetak` and the revision print → `po-print.ts` (client side, from the same detail response; no request)

The route guards and the permission keys are unchanged. The change adds no request.

### Coverage (owasp.md)
- Idempotency: n/a: the change adds no mutation
- Race conditions: n/a: read only
- N+1: not found: the strip renders from the one detail response; the toggle sends no request
- A01 Access control / API1 / API5 / API7: not found: guard and backend keys unchanged; no new control that writes, no route, no redirect
- A02 Misconfiguration / API8: n/a: no environment or header change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a: no token or secret
- A05 Injection: not found: React renders every text and `aria-label`; the print passes the detail text through `escapeHtml` (`po-print.ts`, `renderProducts`); no `dangerouslySetInnerHTML`
- A06 Insecure design / API6: not found: the print holds no segment, source name, or comparison (BR9, test AC18)
- A07 Authentication / API2: n/a: session code is unchanged
- A08 Data integrity: n/a: read only; the web picks between two server values and computes no date or sum (FA10)
- A09 Logging and alerting: n/a: no log call
- A10 Exceptional conditions: not found: `null` segments show a note; an absent `arrival_segments` shows no toggle
- API3 Object properties: not found: no new field; no client-set value
- API4 Resource consumption: not found: one strip per open line of the loaded PO
- API9 Inventory: n/a: no new route
- API10 Third-party APIs: n/a: none

## Checked, no issue

- Tokens and Web Storage (FS02): not touched. The open state of the strips is component state only.
- URL data (FS11): no new search parameter.
- Redirects, uploads, exports, env values: not touched.

## Elements and states check (L230)

| `ui.md` row | Component | Result |
|---|---|---|
| `Estimasi Tiba` date and basis | `po-arrival-estimate.ts`, `po-arrival-segments.tsx` (`PurchaseOrderArrivalDate`) | match |
| Toggle `Tahapan` | `PurchaseOrderArrivalToggle`, `useArrivalStrips` | match (`aria-expanded`, `aria-controls`, accessible name) |
| Segments `Approval`, `Menunggu Pembayaran`, `Produksi`, `Pengiriman` | `PurchaseOrderArrivalSegments`, `po-arrival-segment-text.ts` | match (labels, `—`, muted note) |
| Total and comparison line | same | match |
| No toggle without `arrival_segments` | `po-detail-items.tsx`, `po-lines-table.tsx` | match |
| List view `Item PO` cell | `po-item-view-table.tsx` | match (`LT global`; no label without a date) |
| Print date, lead time, header, revision print | `po-print.ts` (`printArrivalOf`) | match |
| States: closed at open, draft, no history, partial, complete, arrived, no master lead time | tests in `po-arrival-segments.test.tsx` and `po-print-preview.test.ts` | match |
| State: loading, error | existing detail page states | unchanged |
| Permission matrix | route guard and detail read | unchanged |

## Open point (not a security finding)

- `ui.md` → Screen design decisions, row 2, names the list items dialog for "the same cell and the same toggle".
  `ui.md` → Elements ("compact list views"), BR11, and the 2027-01-01 decision give that dialog no strip.
  The dialog is unchanged. Proposed fix if the row is right: pass `showArrival` in `po-items-dialog.tsx` and change its test.

Visual check on desktop and at 390 px: pending, it runs in the QA live check (T13).

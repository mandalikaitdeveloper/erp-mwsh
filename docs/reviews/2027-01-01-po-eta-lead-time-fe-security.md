# Frontend security review: PO arrival estimate by lead time segments (T13)

Plan: `docs/plans/2027-01-01-po-eta-lead-time.md`. Self-review by the builder (FE). It never closes the CODE gate.

Scope: apps/web/src/features/purchase/po, apps/web/src/app/(application)/purchase/po, range b360c0392..f8f39dda1
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: first pass; no security fix was necessary, and the scan output of `check:security` is in the task report
Status: PASS

## Entry points reviewed: 2 reads (no route, service, query, or hook file changed)

- `/purchase/po/$slug` → `PoDetailItems` → `usePurchaseOrderDetail` → `GET /api/app/purchase/po/:slug` (`requireAnyPerm` of the three category read keys)
- `Cetak` on the detail → `po-print.ts` (client side, from the same detail response; no request)

The route guard `requireAnyPurchaseOrderCapability(store, "read")` is unchanged.
Verify after merge: the `be` track fills `lead_time_days` and `arrival_segments` with the category scope of the detail read.

### Coverage (owasp.md)
- Idempotency: n/a: the change adds no mutation
- Race conditions: n/a: read only
- N+1: not found: the strip renders from the one detail response; no request per line
- A01 Access control / API1 / API5 / API7: not found: guard and backend keys unchanged; no new control, route, or redirect
- A02 Misconfiguration / API8: n/a: no environment or header change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a: no token or secret
- A05 Injection: not found: React renders every strip text; the print joins the new parts and passes the result through `escapeHtml` (`po-print.ts`, `renderProducts`); no `dangerouslySetInnerHTML`
- A06 Insecure design / API6: not found: the print holds no segment and no source name (BR9, test AC18)
- A07 Authentication / API2: n/a: session code is unchanged
- A08 Data integrity: n/a: read only
- A09 Logging and alerting: n/a: no log call
- A10 Exceptional conditions: not found: `null` segments show a note; an absent `arrival_segments` shows no strip
- API3 Object properties: not found: the strict `@erp/shared` schema holds the new fields; no client-set value
- API4 Resource consumption: not found: one strip per line of the loaded PO
- API9 Inventory: n/a: no new route
- API10 Third-party APIs: n/a: none

## Elements and permission matrix check (L230)

| `ui.md` row | Component | Result |
|---|---|---|
| `Estimasi Tiba` cell, `LT <n> hari` | `po-detail-items.tsx`, `po-lines-table.tsx` | match; see note N1 for the date format of the wide table |
| Segment `Approval`, `Menunggu Pembayaran` | `po-arrival-segments.tsx`, `po-arrival-segment-text.ts` | match (labels per source) |
| Segment `Produksi`, `Pengiriman` | same | match (labels, `—`, and note) |
| Total | same | match (`Total <n> hari` or `Total —`) |
| `Estimasi Tiba Rinci` | same | match (date, or `—` with "Belum lengkap") |
| Strip absent | `showArrival` off in the dialog and the open list row; `null` or absent segments | match (tests) |
| Print parts 1–3 | `po-print.ts` | match (`19 Feb 2027 · LT 45 hari · Rinci 23 Feb 2027`) |
| Print header `Estimated Arrival Date` | `po-print.ts` | unchanged (long month) |
| Permission: read detail with strip | route guard and `requireAnyPerm` read keys | match: every reader of the PO |
| Permission: print the PO | same read | match |
| Permission: enter estimates | PO Tracking, no change here | match |

## Notes (not security findings)

- N1: `Lihat Rincian` keeps its numeric date (`19/2/2027`), as before; the summary shows `19 Feb 2027`. `po-detail.test.tsx` locks the numeric form. Proposed fix, if `ui.md` wants one form: use `poDetailDate` in `po-lines-table.tsx` and change that assertion.
- N2: on a phone the summary table shows the strip between `Estimasi Tiba` and `Jumlah Pesan` (phone wireframe). From `md` up it is a row under the item. The DOM holds both; CSS shows one.
- N3: the print text under the item name now uses the short month (AC18). `po-print.test.ts` changed its expected text from `12 September 2026` to `12 Sep 2026`.
- Visual check at 1440 px and 368 px: pending, it runs in the QA live QA (T17).

## Checked, no issue

- Tokens and Web Storage (FS02): not touched.
- URL data (FS11): no new search parameter.
- Redirects, uploads, exports, env values: not touched.

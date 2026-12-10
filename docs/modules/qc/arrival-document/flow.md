# QC Incoming — arrival document and forecast Open PO — Flows

The receipt flow states stay ([receipt-flow/flow.md](../../purchase/receipt-flow/flow.md)). This
file shows where the SJ data and the documents enter, and where each forecast value moves.

## Arrival and receive

```mermaid
sequenceDiagram
  actor P as Purchasing
  actor W as Warehouse (QC)
  participant T as PO Tracking (arrival)
  participant Q as QC Incoming
  participant S as Object storage
  participant DB as Postgres
  P->>T: Tandai Tiba (payload: SJ no/date optional; files: SJ and/or PL, 1–5)
  T->>T: counts, sizes, permission, PO category
  T->>S: store files
  T->>DB: tx: incoming AWAITING_RECEIPT, sj_* may be NULL, attachments
  DB-->>T: commit; trigger I2: ≥1 active SJ or PL
  W->>Q: Terima Fisik (payload: SJ no/date required; sj_files 0–5)
  Q->>Q: counts, sizes, permission, PO category, replay
  Q->>S: store new SJ files
  Q->>DB: tx: lock incoming, set sj_*, flag true, attachments, ≥1 SJ, receive, HOLD, QUANTITY_CHECK
  DB-->>Q: commit; CHECK I1 and trigger I3
  Q-->>S: on refusal: delete stored objects (best effort)
```

States of the SJ data:

| Incoming status | `sj_number`, `sj_date` | Required document | Who changes it |
|---|---|---|---|
| `AWAITING_RECEIPT` | optional | ≥1 active SJ or PL | Purchasing at `Tandai Tiba`; `PATCH` (unchanged, `qc:incoming:create`); the warehouse at `Terima Fisik` |
| `QUANTITY_CHECK` and later | required (I1) | ≥1 active SJ (I3) | nobody (S13) |
| `CANCELLED` | as before the cancel | ≥1 active SJ or PL | nobody |

## Forecast Open PO and Di QC per moment

Example PO-A of the README (ordered 100 kg, shipment 60 kg).

| Moment | PO Open (Purchase, BR7) | Forecast Open PO (BR6) | Di QC | Operational stock delta |
|---|---|---|---|---|
| Shipment marked arrived | 100 | 100 | 0 | 0 |
| `Terima Fisik` 60 kg | 100 | 40 | 60 | 0 |
| QC count 58 kg | 42 | 42 | 58 | 0 |
| `Penyerahan RM` 58 kg | 42 | 42 | 0 | +58 |

At each moment, forecast Open PO + Di QC + stock delta = 100 kg until the count, and 100 kg − the
2 kg short after it. No quantity is counted twice and none is lost.

Readers of the forecast Open PO: the RM Recommendation (list, detail, report), the monthly Open PO,
the anchor-group member cover, and Discontinue (material view, loss check). Discontinue adds Di QC
(BR8); the RM Recommendation already adds it (handover-to-fg BR10).

## Cross-module calls

| Caller | Callee | What | Change |
|---|---|---|---|
| `purchase/tracking` service | `qc/incoming/internal/incoming-arrival*.shared.ts` | arrival create and file rule | file rule BR1; optional SJ fields |
| `qc/incoming` receive | `qc/incoming/internal/incoming-arrival-files.shared.ts` (file checks), `src/lib/s3.ts` | SJ files at receive | new call |
| `forecast/rm`, `forecast/discontinue` | `purchase/internal/purchase.coverage.shared.ts` | Open PO coverage and the uncounted fragment | new fragment export |
| `forecast/discontinue` | `forecast/internal/forecast.stock.shared.ts` (`loadQcRmStock`) | Di QC | new call |

## Object page layers (BR11)

`ObjectPageHeader` is `sticky z-20` in the page. Each `DataTable` box gets `isolation: isolate`
(Tailwind `isolate`), so its sticky head (`z-30`) and pinned cells layer only inside the table
box. The page header then paints above every table that scrolls under it. [Likely] cause, from
the CSS: the table box is `relative overflow-hidden` without a z-index, so it makes no stacking
context, and the head's `z-30` competes with the page header's `z-20`
(`apps/web/src/components/ui/table/data.tsx:386`, `data-table-grid.tsx:185`,
`components/layout/object-page.tsx:40`). The fix task first reproduces it in the browser
(screenshot before) and then checks AC25 and AC26 (screenshot after).

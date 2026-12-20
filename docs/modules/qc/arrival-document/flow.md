# QC Incoming — arrival document and forecast Open PO — Flows

The receipt flow states stay ([receipt-flow/flow.md](../../purchase/receipt-flow/flow.md)). This
file shows where the SJ data and the documents enter, and where each forecast value moves.

## Arrival and receive (part A; the receive posting shown is the old flow, `COUNT` incomings received before the part B release — part B below replaces it, BR20)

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
  W->>Q: Terima Fisik (payload: SJ no/date optional; packing_list_files, sj_files 0–5 each)
  Q->>Q: counts, sizes, permission, PO category, replay
  Q->>S: store new files
  Q->>DB: tx: lock incoming, set sj_*, flag true, attachments, ≥1 Packing List, receive, HOLD, QUANTITY_CHECK
  DB-->>Q: commit; trigger final-decision I8
  Q-->>S: on refusal: delete stored objects (best effort)
```

States of the SJ data:

| Incoming status | `sj_number`, `sj_date` | Required document | Who changes it |
|---|---|---|---|
| `AWAITING_RECEIPT` | optional | ≥1 active SJ or PL | Purchasing at `Tandai Tiba`; `PATCH` (unchanged, `qc:incoming:create`); the warehouse at `Terima Fisik` |
| `QUANTITY_CHECK` and later | required (I1) | ≥1 active SJ (I3) | nobody (S13) |
| `CANCELLED` | as before the cancel | ≥1 active SJ or PL | nobody |

## Forecast Open PO and Di QC per moment (old flow `COUNT`, BR20; part B table below for `DIRECT`)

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

## Part B — direct receipt

```mermaid
sequenceDiagram
  actor P as Purchasing
  actor W as Warehouse (QC)
  participant T as PO Tracking
  participant Q as QC Incoming
  participant L as Stock ledger
  P->>T: Tandai Tiba (Gudang tujuan RM; KT item → FG)
  T->>Q: incoming DIRECT, items with destination
  W->>Q: Terima Fisik (may change destination per item)
  Q->>L: +GOOD on each destination (FG = paired FG for KT)
  Q-->>T: PO Open falls (receipt item = coverage)
  W->>Q: QC count (delta)
  Q->>L: ±GOOD on the destination (refused when short: stock opname first)
  W->>Q: QC decision REJECT
  Q->>L: GOOD → REJECT on the destination; Purchasing follow-up
```

| Moment | PO Open (all screens) | Stock at the destination | Di QC (forecast) |
|---|---|---|---|
| Arrived (`Tandai Tiba`) | 100 | 0 | 0 |
| `Terima Fisik` 60 kg | 40 | GOOD 60 | 0 |
| Count 58 kg | 42 | GOOD 58 | 0 |
| REJECT 5 kg | 42 (follow-up decides replace or close short) | GOOD 53, REJECT 5 | 0 |

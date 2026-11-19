# Sales Analytics — Flow

No status, no job, no business write. Each report writes one activity log row. One synchronous read path, shared by the list, the summary, and
the reports. Rules: [README.md](README.md). Endpoints: [api.md](api.md).

## Read path

```mermaid
sequenceDiagram
  participant W as Web /forecast/sales-analytics
  participant R as sales-analytics.route (requirePerm forecast:read, validate)
  participant S as sales-analytics.service
  participant DB as Postgres (inventory tables)
  W->>R: GET list / summary (tab, period, channel_codes, ...)
  R->>S: parsed query
  S->>S: resolve window (BR4) and check range (BR5)
  S->>DB: resolve channel_codes → ids (422 on unknown, BR6)
  S->>DB: Σ qty per FG and month, window + 1 previous month, tab scope (BR1–BR3)
  S->>S: MoM per month (BR7), total (BR9) / monthly totals (BR8)
  S-->>W: rows + periods + meta, or summary
```

## Cross-module reads

`forecast/sales-analytics` reads `inventory` and `master` tables directly through Prisma in its
own service (no import of an `inventory` service, A-rules: no cross-feature service import). It
reuses only business-agnostic helpers:

| Helper | Path | Use |
|---|---|---|
| `latestClosedPeriod`, period math | `packages/shared/src/lib/period-month.ts` | window and range (BR4, BR5) |
| `resolveDefaultIssuanceRange` rule | `apps/api/src/modules/application/inventory/issuance/internal/issuance-period.shared.ts:16-25` | same 7-month rule; the design copies the rule through the shared period helpers, not an import of the inventory internal file |
| `assertReportSize`, `assertSelectedMembership` | `apps/api/src/lib/table-report.ts` | report caps and SELECTED membership (BR12) |

## Report path

The CSV and print endpoints run the list query without `page` and `take` on the same scope,
check the FG row count (≤ 50,000) and the `SELECTED` membership, compute the TOTAL ALL row from
the summary, and return CSV (TOTAL ALL as the last line) or the table report JSON (TOTAL ALL in
`total_row`) (`docs/modules/table-reports.md`). The route runs `rateLimiter` (30 per minute per
account) before validation. The controller writes `logActivity` after the service succeeds.

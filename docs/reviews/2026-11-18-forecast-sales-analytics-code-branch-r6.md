# Review — forecast sales analytics — CODE branch r6

Reviewed commit: 0bcf16363 (delta `d15fcf6cb..0bcf16363`: QA Q1 fix; round above the cap of 5, approved by the user at the end stop 2026-11-18)
Reviewer: AGY CLI 1.5.7, model gemini-4-hydrogen-high, effort high, `--mode plan --sandbox`
Verification by the orchestrator: `test:ui src/test/forecast/sales-analytics` 24 pass on 0bcf16363.

## Reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] The round-6 delta resolves QA Q1 cleanly by moving the total card title and table footer label into `SALES_ANALYTICS_TOTAL_LABELS` keyed by `SalesAnalyticsTab` (`all` and `hampers`), wiring `table.tab` into `TotalCards` and `salesAnalyticsColumns`, and updating `SalesAnalyticsPage` tests to fail if either tab shows the wrong label. No other behavior or rule violation was found in the changed files.

Findings:
None.

Coverage:
- Read full delta [branch-r6.delta.diff](file:///tmp/forecast-sales-analytics/branch-r6.delta.diff) (lines 1–160).
- Read [sales-analytics.labels.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/sales-analytics.labels.ts) (`SALES_ANALYTICS_TOTAL_LABELS` typed `Record<SalesAnalyticsTab, { totalTitle: string; footerLabel: string }>` from shared `SALES_ANALYTICS_TABS`, rule FU07; `totalTitle`/`footerLabel` removed from `SALES_ANALYTICS_COPY`).
- Read [columns.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/components/columns.tsx), [total-cards.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/components/total-cards.tsx), and [index.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/components/index.tsx) (verified `table.tab` is passed to `TotalCards` and `salesAnalyticsColumns` with `table.tab` in the `useMemo` dependency array, and no unrelated behavior changed).
- Read [sales-analytics-columns.test.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/test/forecast/sales-analytics/components/sales-analytics-columns.test.tsx) and [sales-analytics-page.test.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/test/forecast/sales-analytics/components/sales-analytics-page.test.tsx#L79-L94) (verified explicit assertions on both `all` and `hampers` tabs for card region label, footer label, and absence of the opposite tab's labels).
- Cross-checked [sales-analytics.report.service.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.report.service.ts#L32), [sales-analytics.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts#L8), [use.sales-analytics-table-state.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/use.sales-analytics-table-state.ts), [2026-11-18-forecast-sales-analytics.md](file:///Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/docs/qa/2026-11-18-forecast-sales-analytics.md#L86), and [rules.md](file:///Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/.agents/skills/frontend-dev-flow/references/rules.md).

Limitations:
- Shell commands were disallowed by the review tool rule, so `git diff d15fcf6cb..0bcf16363` could not be verified directly against git objects (relied on `/tmp/forecast-sales-analytics/branch-r6.delta.diff` matching the workspace files read), and `typecheck`, `check:conventions`, `check:arch`, and `vitest` (`test:ui`) were not executed.
```

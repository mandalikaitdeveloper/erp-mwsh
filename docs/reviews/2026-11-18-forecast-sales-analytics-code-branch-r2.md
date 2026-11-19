# Review — forecast sales analytics — CODE branch r2

Reviewed commit: 17a9fd2fc (delta `6315080c6..17a9fd2fc`, review records excluded)
Reviewer: AGY CLI 1.5.7, model gemini-4-hydrogen-high, effort high, `--mode plan --sandbox`
Verdict: APPROVED (0 findings)
Verification by the orchestrator: shared `bun test src/forecast/sales-analytics` 32 pass; web `test:logic src/test/forecast/sales-analytics` 83 pass; `check:security` PASS (72 files, 2 scopes); `check-parity --strict` 0 error.

## Reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] Every accepted round 1 finding (`s1 F1`, `s7 F1`, `s8 F1`–`F3`, and `s9 F1`–`F2`) is resolved in commit `17a9fd2fc` (`code-branch-r2.delta.diff`), and the 7-file delta introduces no new defects.

Findings:
None.

Coverage:
- Round 1 findings verified fixed:
  - `s1 F1` (`S22`, medium): `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts:26-39` adds `.max(SALES_ANALYTICS_MAX_CHANNEL_CODES * 41, "Daftar kode channel terlalu panjang")` (line 31) on `channelCodes` before `.transform((value) => value.split(",").map((code) => code.trim()))` (line 32), bounding `QuerySalesAnalyticsSchema` (line 76), `QuerySalesAnalyticsSummarySchema` (line 98), and `QuerySalesAnalyticsReportSchema` (line 226) while allowing 100 codes of 40 characters plus 99 commas (4,099 chars). `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.test.ts:140-157` tests exact cap acceptance (`cap = 4100`), rejection at `cap + 1` across all three query schemas, `",".repeat(10_000)` rejection, and 4,099-character `longCodes` acceptance.
  - `s7 F1` (`FQ01`, low): `apps/web/src/test/forecast/sales-analytics/use.sales-analytics-table-state.test.tsx:85-92` tests `result.current.setTab("hampers")` from `tab: "all"` (`base`) and asserts `{ ...base, tab: "hampers", page: 1 }`, matching `use.sales-analytics-table-state.ts:69`.
  - `s8 F1` (low): `docs/modules/forecast/sales-analytics/README.md:144` updates AC15 `Covered by` to `web components/sales-analytics-columns.test.tsx (footer from the summary)`, matching `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-columns.test.tsx:91-100`.
  - `s8 F2` (low): `docs/plans/2026-11-16-forecast-sales-analytics.md:170` replaces `c5312a783 → records commit` with `c5312a783 → cbd844ba7`, matching line 171 (`cbd844ba7 → 5d6424968`).
  - `s8 F3` (low): `docs/modules/table-reports.md:80` removes the stale `contains 24 POST requests` count and references the dataset report POST requests and `Sales Analytics: folder Forecast → Sales Analytics`.
  - `s9 F1` & `s9 F2` (`H03`, medium): `apps/api/docs/postman/erp-flamboyan.postman_collection.json` removes `&search=` from `List` `url.raw` (line 8161) and marks `search` `"disabled": true` (lines 8192–8196), and removes `&channel_codes=` from `Summary` `url.raw` (line 8229) and marks `channel_codes` `"disabled": true` (lines 8245–8249).
- Files actually checked:
  - `/tmp/forecast-sales-analytics/code-branch-r2.delta.diff` (lines 1–152, full)
  - `docs/reviews/2026-11-18-forecast-sales-analytics-code-branch-r1.md` (lines 1–496, full)
  - `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts` (lines 1–100, 200–270)
  - `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.test.ts` (lines 100–165)
  - `apps/web/src/test/forecast/sales-analytics/use.sales-analytics-table-state.test.tsx` (lines 1–120)
  - `apps/web/src/features/forecast/sales-analytics/use.sales-analytics-table-state.ts` (lines 1–89, full)
  - `docs/modules/forecast/sales-analytics/README.md` (lines 125–170)
  - `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-columns.test.tsx` (lines 1–121, full)
  - `docs/plans/2026-11-16-forecast-sales-analytics.md` (lines 140–175)
  - `docs/modules/table-reports.md` (lines 70–110)
  - `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (lines 8150–8300)

Limitations:
- Per the read-only file-view tool rule, no shell commands were executed (`bun test`, `vitest`, `postman:validate`, `check:conventions`, `check:arch`, `check:parity`, `check:security`, or `typecheck`), so test execution and JSON/schema validation at commit `17a9fd2fc` were not observed directly.
- Unchanged sections of the large files (`erp-flamboyan.postman_collection.json`, `sales-analytics.schema.ts` lines 101–199, `sales-analytics.schema.test.ts` outside lines 100–165, and `docs/` files outside the delta hunks) were not re-read in full in this round.
```

The CODE branch loop is closed at r2. Next: O7b QA final review.

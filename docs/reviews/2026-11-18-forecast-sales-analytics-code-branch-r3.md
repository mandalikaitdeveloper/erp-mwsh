# Review — forecast sales analytics — CODE branch r3

Reviewed commit: 1cf52fad0 (delta after the approved 17a9fd2fc: second merge of origin/main 76b9fa85f, migration rename for L138)
Reviewer: AGY CLI 1.5.7, model gemini-4-hydrogen-high, effort high, `--mode plan --sandbox`
Verdict: APPROVED (0 findings)

## Reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] The migration folder rename (`20261116163028_finish_goods_search_trgm` → `20261118080000_finish_goods_search_trgm`) preserves the exact SQL (`similarity index 100%`) and sorts after `main`'s newest migration in the delta (`20261117085533_act_as_grant_divisions`). [Certain] Merged changes from `main` do not break the sales-analytics shared schema imports, `forecast.route.ts` route ordering, `sidebar.config.ts` entry/filtering, or `FinishGood` GIN trigram indexes in `schema.prisma`, and no feature code or test outside the rename and docs/QA records changed.

Findings:
None.

Coverage:
- Delta and diff stats: `/tmp/forecast-sales-analytics/branch-r3.code-delta.diff` (lines 1–512, full), `/tmp/forecast-sales-analytics/branch-r3.before.stat` (lines 1–73, full), `/tmp/forecast-sales-analytics/branch-r3.after.stat` (lines 1–77, full). Confirmed all 72 prior files keep identical diff counts except `docs/plans/2026-11-16-forecast-sales-analytics.md` (+9 ledger lines), the 4 new QA/review doc files (`docs/qa/2026-11-18-forecast-sales-analytics.md`, `docs/reviews/2026-11-18-forecast-sales-analytics-code-branch-r2.md`, `docs/reviews/2026-11-18-forecast-sales-analytics-qa-r1.md`, `docs/reviews/2026-11-18-forecast-sales-analytics-qa-r2.md`), and the migration folder rename.
- Migration rename and `schema.prisma`: `apps/api/prisma/migrations/20261118080000_finish_goods_search_trgm/migration.sql` (lines 1–5, full; `finish_goods_name_trgm_idx` and `finish_goods_code_trgm_idx` unchanged) and `apps/api/prisma/schema.prisma` (lines 400–550; `FinishGood` GIN `gin_trgm_ops` indexes intact at lines 445–446).
- Backend routing and shared contract imports: `apps/api/src/modules/application/forecast/forecast.route.ts` (lines 1–183, full; `/sales-analytics` mounted at line 49 before `/:fg_slug` at line 169), `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.route.ts` (lines 1–25, full), `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.schema.ts` (lines 1–2, full), `packages/shared/package.json` (lines 1–19, full), `packages/shared/src/index.ts` (lines 1–21, full), `packages/shared/src/forecast/sales-analytics/index.ts` (line 1, full), and `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts` (lines 1–30).
- Frontend sidebar, route, and service imports: `apps/web/src/components/layout/sidebar.config.ts` (lines 151–300, 301–600, 720–831; `Sales Analytics` entry at lines 183–189, `options: SidebarFilterOptions = {}` backwards-compatible in `filterSidebarItems` and `filterSidebarGroups`), `apps/web/src/app/(application)/forecast/sales-analytics.tsx` (lines 1–29, full), `apps/web/src/features/forecast/sales-analytics/sales-analytics.service.ts` (lines 1–36, full), `apps/web/src/features/forecast/sales-analytics/sales-analytics-search.schema.ts` (lines 1–15, full), `apps/web/src/test/forecast/sales-analytics/sidebar.test.ts` (lines 1–41, full), and `apps/web/src/test/layout/sidebar.permissions.test.ts` (lines 1–150).
- Review/QA records: `docs/reviews/2026-11-18-forecast-sales-analytics-code-branch-r2.md` (lines 1–43, full), `docs/reviews/2026-11-18-forecast-sales-analytics-qa-r2.md` (lines 1–20, full), `docs/qa/2026-11-18-forecast-sales-analytics.md` (lines 1–97, full), and `docs/plans/2026-11-16-forecast-sales-analytics.md` (lines 140–184).

Limitations:
- Per the file-view-only tool rule, no shell commands were executed (`git diff`, `git show`, directory listings of `apps/api/prisma/migrations/`, `prisma migrate status`, `bun test`, `vitest`, `typecheck`, `check:parity`, or `check:security`), so commit SHAs (`17a9fd2fc`, `76b9fa85f`, `1cf52fad0`), the complete list of pre-existing migration folders on `main`, and runtime/test pass status were not directly verified beyond the supplied diff/stat files and current working tree files.
- Unread sections: `docs/reviews/2026-11-18-forecast-sales-analytics-qa-r1.md`, `apps/api/prisma/schema.prisma` outside lines 400–550, `apps/web/src/components/layout/sidebar.config.ts` lines 1–150 and 601–719, `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts` lines 31–270, and `apps/web/src/test/layout/sidebar.permissions.test.ts` lines 151–705.
```

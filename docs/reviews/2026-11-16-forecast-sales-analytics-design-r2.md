# Review — forecast sales analytics — DESIGN r2

Reviewed commit: 982803988 (module docs of 77300b6e6)
Reviewer: AGY CLI 1.5.7, model gemini-4-hydrogen-high, effort high, `--mode plan --sandbox`
Author: Claude Code (claude-opus-5-5)
Verdict: APPROVED (0 high, 0 medium, 1 low)
Delta: `git diff 0394cba86..77300b6e6 -- docs/modules`

## Reviewer reply

```text
Verdict: APPROVED
Summary: All seven round 1 findings (F1–F7) are resolved in the delta and align with the referenced shared schemas, middleware, Prisma schema/migrations, sidebar config, `table-reports.md`, `DESIGN.md`, and backend rules. Only one minor documentation discrepancy remains (`AB1–AB4` instead of `AB1–AB5` in the Coverage table), with no high or medium defects introduced.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/modules/forecast/sales-analytics/README.md:187
  evidence: Round 2 added abuse case `AB5` (`Export flood`) at `README.md:160` and updated `C4` (`README.md:183`) and `C13` (`README.md:192`) to `AC1–AC18`, but `C8` (`Edge, failure, abuse`) at `README.md:187` still cites `AB1–AB4; BR5, BR6`.
  fix: Update `README.md:187` from `AB1–AB4` to `AB1–AB5`.

Coverage:
- Delta and dispositions checked: `/tmp/forecast-sales-analytics/design-r2.delta.diff` (all 291 lines), `docs/reviews/2026-11-16-forecast-sales-analytics-design-r1.md` (F1–F7 and dispositions).
- Module docs checked: `docs/modules/forecast/sales-analytics/README.md` (lines 155–223 and delta lines), `api.md` (lines 1–75), `data.md` (lines 1–34), `ui.md` (lines 1–119), `flow.md` (delta lines).
- Source and rule files verified:
  - F1: `packages/shared/src/report/report.schema.ts:4, 40-49`, `packages/shared/src/inventory/issuance/fg/issuance.schema.ts:121-134` (`ResponseTableReportSchema.safeExtend(...)`, `total_row` outside `rows`, `<= 50,000` FG rows).
  - F2: `packages/shared/src/types.ts:1-7` (`PaginatedResponse` fields `items`, `total`, `page`, `take`, `query` plus `periods`).
  - F3: `docs/modules/table-reports.md:136, 141` (`400` for unavailable period columns vs `422` for schema validation; `unit_name` and `mom_*` cell formats).
  - F4: `docs/DESIGN.md:557-560, 626-633, 695-696` (`DS-F02` filter row above total cards, `DS-B02` toolbar layout/counts/scope labels, `DS-W05` empty state headline and `Reset filter` action).
  - F5: `apps/api/prisma/schema.prisma:364, 1884-1885`, `apps/api/prisma/migrations/20260708062748_outlet_crud/migration.sql:74` (`gin_trgm_ops` form matching `units_name_trgm_idx`, `pg_trgm` extension, `fg_issuances` index lines), `.agents/skills/backend-dev-flow/references/rules.md:108, 159` (`D02`, `S22`).
  - F6: `apps/api/src/modules/application/inventory/issuance/fg/issuance.controller.ts:53-76` (`logActivity` on report POSTs), `apps/api/src/modules/application/forecast/discontinue/material/material.route.ts:19` (`rateLimiter` 30/min), `apps/api/src/middleware/rate.limit.ts:110-111, 163` (`NODE_ENV === "test"` skip, `429 RATE_LIMIT_EXCEEDED`), `.agents/skills/backend-dev-flow/references/rules.md:139, 152, 155` (`S02`, `S15`, `S18`).
  - F7: `packages/shared/src/inventory/issuance/fg/issuance.schema.ts:44-45`, `apps/api/src/modules/application/inventory/fg/fg.service.ts:115-120`, `apps/web/src/components/layout/sidebar.config.ts:156-179`, `apps/api/prisma/schema.prisma:392-394, 1884-1885`.

Limitations:
- Shell commands were prohibited by the review tool rules, so the git diff range `0394cba86..77300b6e6` and commit `982803988` were not independently re-generated via `git` (verified using the provided `/tmp/forecast-sales-analytics/design-r2.delta.diff` and working tree docs).
- Lines 1–154 of `docs/modules/forecast/sales-analytics/README.md` and `flow.md` outside the delta were not re-read in full per the round 2 delta-only instruction.
```

## Dispositions

- F1 (low) — accepted. Coverage C8 now cites AB1–AB5. One-cell text fix after the approval; the PLAN review reads the module docs and covers it.

The DESIGN loop is closed at r2. PRD row set to `designed`, Next ARC.

# L355 — An export cap reuses assertReportSize

Date: 2026-11-30 · Area: backend · Source: review · Status: active
Keywords: S18, REPORT_MAX_ROWS, assertReportSize, export cap, template, count, 400

## Symptom

CODE review r1 s03-F1 of the item UI revisions found it on 2026-11-30. The design of the issuance import template wrote its own cap: read `REPORT_MAX_ROWS` + 1 rows and answer 422. S18 already names the pattern: count first with `assertReportSize` (`apps/api/src/lib/table-report.ts:4-8`), which answers 400 with a filter hint.

## Cause

The design cited S18 in AB3 and api.md but did not read the S18 row of `.agents/skills/backend-dev-flow/references/rules/security.md`. The plan review then sharpened the invented design instead of the rule. The guard of L226 (read each cited rule row) existed and was skipped.

## Rule

Implement a cited export cap with assertReportSize after a count(); never write a new cap.

## Guard

`feature-design` step 6 part B already holds "For each rule ID the docs cite, read its rule row" (L226). This lesson adds the S18 case to the rule row of S18 through `assertReportSize`, and the template test (`apps/api/src/test/item/issuance/import/import.template.test.ts`) asserts the count before the row read.

## Evidence

`docs/reviews/2026-11-30-item-ui-revisions-code-branch-r1.md` (s03-F1); fix on `feature/item-ui-revisions-be`.

# Review — forecast sales analytics — CODE branch r4

Reviewed commit: 3f354a690 (lessons L187–L192)
Reviewer: AGY CLI 1.5.7, model gemini-4-hydrogen-high, effort high, `--mode plan --sandbox`
Verdict: APPROVED (0 high, 0 medium, 2 low)

## Reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] All six new lessons (`L187`–`L192`) and their index rows in `docs/lessons/README.md` satisfy the one-sentence, <=20-word command rule, have factual Symptom/Cause/Guard/Evidence sections with existing cited files and lines, and do not duplicate any existing lesson (`L001`–`L186`). Two low-severity metadata/template nits remain (truncated `Keywords` in `L192`, and three titles exceeding five words).

Findings:
- id: F1
  severity: low
  rule: lessons-learned/references/template.md
  path: docs/lessons/L192-qa-screen-states.md:4
  evidence: `docs/lessons/L192-qa-screen-states.md:4` and `docs/lessons/README.md:222` record `Keywords: QA, black`. `"black"` is a truncated fragment of `"black box"` and omits searchable terms expected by `references/template.md:9` (`states`, `loading`, `error`, `ui.md`).
  fix: Update `Keywords` in `docs/lessons/L192-qa-screen-states.md:4` and `docs/lessons/README.md:222` to include full search terms such as `QA, black-box, states, loading, error, ui.md`.
- id: F2
  severity: low
  rule: lessons-learned/references/template.md
  path: docs/lessons/L187-csv-bom-escape.md:1
  evidence: `.agents/skills/lessons-learned/references/template.md:6` specifies `# L0NN — <Title: the rule in five words or fewer>`. Three titles exceed five words: `L187` (`Write the BOM as an escape`, 6 words), `L189` (`Report total row in its own field`, 7 words; `docs/lessons/L189-report-total-row-field.md:1`), and `L190` (`Plan 429 as a QA case`, 6 words; `docs/lessons/L190-rate-limit-qa-only.md:1`).
  fix: Shorten those three titles to five words or fewer (for example `Write BOM as \uFEFF escape`, `Put total row in total_row`, `Plan 429 as QA case`) if strict template length is desired.

Coverage:
- Delta and lesson files read in full: `/tmp/forecast-sales-analytics/branch-r4.delta.diff` (lines 1–194), `docs/lessons/L187-csv-bom-escape.md` (1–24), `docs/lessons/L188-postman-empty-query.md` (1–24), `docs/lessons/L189-report-total-row-field.md` (1–24), `docs/lessons/L190-rate-limit-qa-only.md` (1–24), `docs/lessons/L191-hook-components-cycle.md` (1–24), `docs/lessons/L192-qa-screen-states.md` (1–24), and `docs/lessons/README.md` (1–222, twin check against `L001`–`L186` and exact rule-text parity).
- Rules and templates checked: `.agents/skills/lessons-learned/SKILL.md` (1–167), `.agents/skills/lessons-learned/references/template.md` (1–76), `.agents/skills/lessons-learned/scripts/lessons.ts` (1–454), and `docs/conventions/writing-standard.md` (1–101).
- Cited evidence, guards, and code paths verified directly:
  - `L187`: `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.report.service.ts:144` (raw U+FEFF), `apps/api/src/modules/application/inventory/issuance/fg/issuance.service.ts:541` (`\uFEFF`), `docs/reviews/2026-11-17-forecast-sales-analytics-code-be-r1.md:44-49` (src F5), `docs/reviews/2026-11-18-forecast-sales-analytics-code-be-r2.md:15-20,52` (F1, accepted risk).
  - `L188`: `docs/reviews/2026-11-18-forecast-sales-analytics-code-branch-r1.md:433-451,490` (s9 F1, F2 and `f83091544` fix note), `apps/api/docs/postman/erp-flamboyan.postman_collection.json:8473-8477,8526-8530` (disabled empty `search` and `channel_codes`), `docs/plans/2026-11-16-forecast-sales-analytics.md:175`.
  - `L189`: `packages/shared/src/report/report.schema.ts:40-49`, `packages/shared/src/report/report.schema.test.ts:28-34`, `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.test.ts:298-305`, `docs/reviews/2026-11-16-forecast-sales-analytics-design-r1.md:16-21,95`, `docs/plans/2026-11-16-forecast-sales-analytics.md:156` (`203b64b76`).
  - `L190`: `apps/api/src/middleware/rate.limit.ts:110-111` (note: line 110 is the comment and line 111 is the `if (env.NODE_ENV === "test")` return), `apps/api/src/test/forecast/sales-analytics/sales-analytics.route-guard.test.ts:17-36`, `docs/reviews/2026-11-16-forecast-sales-analytics-design-r1.md:100`, `docs/qa/2026-11-18-forecast-sales-analytics.md:38` (BB20).
  - `L191`: `apps/web/src/features/forecast/sales-analytics/use.sales-analytics-report.ts:13` (`./sales-analytics-print` at feature root), `apps/web/src/features/forecast/sales-analytics/components/index.tsx:14`, `docs/reviews/2026-11-18-forecast-sales-analytics-code-fe-r1.md:69-74,270` (b F2), `docs/plans/2026-11-16-forecast-sales-analytics.md:167` (`747eb3c28`).
  - `L192`: `docs/reviews/2026-11-18-forecast-sales-analytics-qa-r1.md:14-19,39` (F1), `docs/qa/2026-11-18-forecast-sales-analytics.md:44-46` (BB26–BB28), `docs/qa/README.md:30`, `docs/qa/template.md:18-24`, `docs/modules/forecast/sales-analytics/ui.md:109-118`.

Limitations:
- Per the file-view-only tool rule, no shell commands were executed, so `bun .agents/skills/lessons-learned/scripts/lessons.ts check`, `git show 3f354a690` (or cited SHAs `f83091544`, `203b64b76`, `747eb3c28`), and directory listing of `docs/lessons/` for active file-slug checks could not be run directly.
- This round reviewed only `/tmp/forecast-sales-analytics/branch-r4.delta.diff` (`L187`–`L192` and `docs/lessons/README.md` lines 189–194 of the diff); other metadata edits in `3f354a690` were out of scope per the prompt.
```

## Dispositions

- F1 (low) — accepted. L192 keywords in the entry and the index row: `QA, black-box, states, loading, error, ui.md`.
- F2 (low) — accepted. Titles of L187, L189, L190 shortened to five words or fewer.

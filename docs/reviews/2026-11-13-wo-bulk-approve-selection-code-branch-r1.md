# CODE review r1 — wo-bulk-approve-selection, whole branch (be + fe seams)

Reviewed commit: 86fa2cdf
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only` (fresh session)
Author: Claude Code (claude-opus-5-5)
Author evidence: `bun scripts/check-parity.ts --strict` → 0 error, 0 warn.

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Filter changes clear the row selection, but they do not change the Recommendation view key. An open approval dialog or its previous result can therefore persist into the new filter view.

Findings:
- id: F1
  severity: medium
  rule: FD04
  path: apps/web/src/features/forecast/rm/planning-state.ts:4
  evidence: `planningSelectionKey` omits `category_slugs`. The Recommendation page uses this key to close dialogs and scope approval results (`components/index.tsx:112-122`), so changing the category filter leaves the key unchanged.
  fix: Include `query.category_slugs` in `planningSelectionKey` and add coverage for changing categories while an approval dialog or result is present.
- id: F2
  severity: low
  rule: -
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:44
  evidence: T13’s verification says malformed category lists return 400 on both report POSTs. The route uses the default 422 status for those requests (`rm-forecast.route.ts:56-57`); the API docs and T13 ledger record 422.
  fix: Update T13’s verification text to specify 400 for GETs and 422 for report POSTs.
- id: F3
  severity: low
  rule: -
  path: docs/testing/purchase-wo-single-approval-fe-uit.md:4
  evidence: The UIT identifies commit `522bfd09` on `feature/wo-single-approval` as the source of its controls, while this branch adds the selection and bulk approval controls described by U-13–U-19. Those cases are marked not run.
  fix: Update the source reference to the reviewed branch commit, or state that the cited commit is only the baseline for unchanged controls.

Coverage: Shared RM query and report schemas; web RM parameter mapping, planning report builder, bulk materials query, URL state and route search validation; actual RM API routes and validation status; purchase bulk approval routes, web service and review hooks; Recommendation bulk approval view key and result display; module README/API/UI docs, plan tasks/Execution Context/ledger, both UIT docs, PRD rows, Postman request, and lessons L159–L161.

Limitations: Read the saved diff and workspace files only. Did not run git, tests, or gates, as requested.
## Dispositions

- F1 accepted. `planningSelectionKey` includes `category_slugs` (`planning-state.ts`). RED first: `planning-state.test.ts` with a `category_slugs` change failed, then GREEN (18 pass). `use.recommendation-bulk.test.tsx` adds a key change after approval (5 pass). Forecast RM components 172 pass. The T15 ledger claim was wrong; a correction row records it. Lesson L162.
- F2 accepted. T13 Verification says 400 on the GETs and 422 on the report POSTs.
- F3 accepted. The purchase UIT names `b6ba0079` on this branch as the source for U-13–U-19.

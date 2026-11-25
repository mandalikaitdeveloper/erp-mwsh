# PLAN review r2 — activity log bounded list count (#441)

- Reviewed commit: `07d04066a` (delta `13a84cd9e..07d04066a`)
- Reviewer: Codex CLI under Orca (dispatch `ctx_df36901cbeb7`), model `gpt-6-luna`, effort `high`
- Author: Claude Code (`claude-opus-5-5`). Review worktree `git status` clean before and after.

## Reply (as received)

Verdict: REVISE
Summary: [Certain] F1 round 1 is fixed: AC26 adds separate service cases for `search`, `email`, and the date range, each checking matching rows and the count. T7 does not explicitly require those cases to assert `total_capped` is false, as AC26 requires.

Findings:
- id: F1
  severity: medium
  rule: Testing policy — List and detail queries
  path: docs/plans/2026-11-25-activity-log-bounded-count.md:48
  evidence: T7 says each AC26 case asserts rows and `total`, while AC26 at `docs/plans/2026-11-25-activity-log-bounded-count.md:235` also requires `total_capped` to be false. The current service uses one `where` for `findMany` and `count` (`apps/api/src/modules/application/activity-log/activity-log.service.ts:20-42`), so the new cases cover BR12 filter parity; however, a regression that returns `total: 30` with `total_capped: true` would pass the verification as written.
  fix: State that each AC26 case asserts matching returned rows, `total === 30`, and `total_capped === false`.

Coverage: Read the supplied delta, the round 1 finding and disposition, BR12 and AC26 in the module README, AC26 and T7 in the plan, and the activity-log service's filter and list/count code.
Limitations: Did not run tests or gates, as instructed. Reviewed only the delta and the specified evidence.

## Dispositions

- F1 (medium): **accepted**. T7 Verification now names all three AC26 assertions per case: every returned row matches the filter, `total` is 30, `total_capped` is false.

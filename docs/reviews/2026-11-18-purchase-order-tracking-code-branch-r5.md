# Purchase Order Tracking integrated branch CODE review, round 5

- Stage: CODE branch, fix-only (QA finding Q8)
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, read-only sandbox
- Author: Claude Sonnet BE worker
- Delta: `e4e27cd3b..16293bfff`
- Prompt and output: `.design-board/qa/purchase-tracking/review-r5/` (`prompt.md`, `out.md`, exit 0)

## Change

UAT BB41 found that a production save with no change raised the revision and wrote a journal row with identical values. The user chose to fix it. `executeCommand` now accepts `change: null`. `runSetProduction` and `runUpdateShipment` return the current record without a revision bump or a journal row when no stored value changes. All checks run first.

## Finding

| ID | Severity | Rule | Finding | Disposition |
|---|---|---|---|---|
| R5-F1 | medium | S11, T08 | A no-op stores no hash or response for its key. A reused key with a different body after a no-op is a new request, and a retry after another change can get `STALE_VERSION`. The reviewer found no double write, lost update or check bypass. | Accepted as documented semantics, under the user's go-ahead to fix (2026-11-20). Locked by the test `Q8: a no-op save reserves no idempotency key` (`330f571f0`). Documented in `docs/modules/purchase/tracking/api.md` and in the BE security evidence F7. |

The reviewer confirmed that both new BR21 tests fail when the no-op branch is removed.

## Verdict

`REVISE`. Round 6 reviews the disposition delta.

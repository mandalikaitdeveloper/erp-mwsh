# PLAN review r5 — issuance-mode (review cap)

- Reviewed commit: ffdb4f860 (delta 40ff7afe9..ffdb4f860)
- Reviewer: Codex CLI (Orca worker, dispatch `ctx_153269fb6dfb`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code (`claude-opus-5-5`)
- Review worktree `git status --short` before and after: empty (review valid)

Verdict: APPROVED
Summary: [Certain] N8 sets one filter set for every Others sort path while FG Forecast is active. T19 keeps the target role's RM Issuance keys when the copy answer arrives after a mode change. One test strengthening remains.

Previous findings (reviewer): P30, P31 fixed.

## Findings and dispositions

- P32 low (D10) `plan:57` — comparing the id sets of two sorts passes even when both include a hidden RM; the filter requires `base.hidden = false` (`rm-planning.scope.shared.ts:204-209`).
  - Disposition: **accepted, carried into the T10 worker spec** (assert the expected visible ids and count per sort; the hidden RM and the excluded barcode are absent). The plan text stays at the approved SHA ffdb4f860.

# PLAN review r1 — item S8 Forecast FG on items

Reviewed commit: 71b85942a
Reviewer: Codex CLI via Orca (run run_eaab10d133cc, dispatch ctx_78b0a478482b), model gpt-6-luna, effort medium
Author: Claude Code (claude-opus-5-5)
Note: the first turn stopped with a broken worker_done call (BLOCKED on `/tmp/nope`, SHA matched); one guidance message resumed it.
Review worktree `git status` before and after: clean

## Reply

Verdict: REVISE
Summary: [Certain] The plan has a dependency-order defect: T7 baseline is ordered after the contract lock task T4, although T7 must capture the old wire before T4 changes it. The task table also omits T7 from T4's declared dependencies, so the stated order is not enforced.

Findings:
- id: F1
  severity: high
  rule: feature-plan Task rules; BR15
  path: docs/plans/2026-12-08-item-s8-forecast-fg.md: task table T4–T7
  evidence: T4 contract lock is listed before T7 baseline; T4 lists T5, T7 as dependents, while T7 lists T6 as a dependency. The plan's own note says “T7 runs before it on the base code” and the requirement says the S0.1 baseline must be saved before service changes.
  fix: Order T7 before T4 and make T4 depend on T7, while preserving T7's base-code execution and the baseline test's old-wire assertions.
- id: F2
  severity: medium
  rule: feature-plan Full plan step 5; docs/team.md Position boundary
  path: docs/plans/2026-12-08-item-s8-forecast-fg.md: Execution Context
  evidence: `Execution mode: PENDING` is correct at plan stage, but the per-position table says “Start bundle approved” and executor rows prefill `be = claude:sonnet; fe = claude:sonnet`; clarify that implementation waits for start-bundle approval and the mode choice. Current plan review itself is prior to that approval, so this is a gate condition rather than a request to fill it now.
  fix: Keep PENDING values and explicitly maintain the start-bundle approval gate before implementation; do not treat prefilled executor labels as approved selections.

Coverage: HEAD 71b85942a; AGENTS.md, CLAUDE.md, feature-plan skill, plan-checks, relevant flow/team instructions, full plan task table, forecast fg-items README, API, data, flow, UI, and ADR 0029. Checked BR/AC references and task verifications, mixed-row handling, item_id error/404 cases, forecast-field permissions, ownership groups, and contract-before-FE ordering. Reviewed named path examples and searched plan references.
Limitations: Did not run tests or gates, as instructed. Could not exhaustively verify every repository caller or each task path against the tree within this review pass.


## Dispositions

- F1: rejected with evidence. The table already orders T7 before T4 (row order T3, T7, T4) and T4 `Depends` = `T5, T7`
  (plan task table, row T4, last cell); T7 `Depends` = `T3`, not T6. The reviewer read the Depends cell as dependents.
  Clarified anyway: the note under the table now states the order T3 → T7 → T4.
- F2: accepted as a clarification (low cost). The be and fe executors are the user's roster answer (start-feature step 4,
  2026-12-08), so they stay. Execution Context now says no task starts before the start bundle records the mode.

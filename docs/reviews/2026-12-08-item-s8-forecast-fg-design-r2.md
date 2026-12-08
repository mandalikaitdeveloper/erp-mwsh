# DESIGN review r2 — item S8 Forecast FG on items

Reviewed commit: 5dd14a164 (delta from a952e7ef1)
Reviewer: Codex CLI via Orca (run run_eaab10d133cc, dispatch ctx_d547b493a00a), model gpt-6-luna, effort medium
Author: Claude Code (claude-opus-5-5)
Review worktree `git status` before and after: clean

## Reply

Verdict: APPROVED
Summary: [Certain] F1 is fixed: flow.md explicitly scopes the legacy stock helper to remaining recipe and RM consumers. F2 is fixed: the integration query migration and legacy-row behavior are documented, with AC20c coverage.

Findings:
- None

Coverage: HEAD 5dd14a164; delta of docs/modules and docs/architecture from a952e7ef1; round 1 dispositions; README AC20c, QA scope, and flow.md reader inventory and legacy helper scope.
Limitations: Statically reviewed the delta only; did not inspect implementation beyond allowed files, run tests, or run gates.

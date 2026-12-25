# CODE review r1 — Recommendation approval, track be-approve

- Reviewed commit: 789d3104a4 (range 635ad3cbfe..789d3104a4, apps and packages, branch feature/recommendation-approval-v3-be-approve)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 3 parallel slices (A1 preview and approve write T35 T36; A2 POST approve T37; A3 Purchase side T38 T39 T40)
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L655)
- Author: Claude Code (claude-sonnet-5-5), Orca workers
- Verdict: REVISE (A1: 1 high, 6 medium, 3 low; A2: 6 medium, 7 low; A3: 6 medium, 3 low)
- Round: 1
- Review checkout: detached scratch checkout at 789d3104a4; `git status --short` empty before and after

## Slice A1 A2 A3



## Dispositions (orchestrator, ARC)

All findings are accepted with the fix line of each finding as the direction. The fix owner is the be-approve track. Lows are fixed on this branch too. If a finding is wrong when the fix owner reads the code, the owner rejects it with path:line evidence in the report instead of changing the code.

- A1-R1-F1 (high, design D14): accepted. The Projection rows join the global lock order: take `FOR KEY SHARE` on every relevant Projection, in id order, before the item and WO locks, in the approve path (and in every path of this track that inserts a row with a foreign key to a Projection). Add the January and February concurrency test of the finding. The orchestrator updates flow.md → Lock order at the records task (T81/T82).

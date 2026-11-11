# DESIGN review r6 (scope: fix-only) — rm-supplier-currency

- scope: fix-only
- Reviewed commit: b20a306f80d6c294185536d3fa1d581507282079 (diff a05abe90..b20a306f -- docs/modules)
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only
- Author: claude-opus-5-5 (orchestrator)

Verdict: REVISE  
Summary: [Certain] Fixes F1 and F3 close their findings. F2’s race table overstates what the amend path guarantees when a link is deleted concurrently.

Findings:
- id: F1
  severity: medium
  rule: D14
  path: docs/modules/inventory/rm-supplier-currency/flow.md:88
  evidence: The amend path locks existing link rows with `FOR UPDATE`, but it does not lock the RM row. If the creator has locked the RM and deleted the link without yet committing, the amend query may wait on the deleted row and then return no row; the service throws the missing-link error. The table says the amend waits and that the delete then removes the link if amend commits first, but it does not establish that this race always follows those outcomes. The proposed race-test claim also has no evidence in this fix diff.
  fix: State the result for both lock orderings based on the actual transaction behavior, and make the race test verify both orderings before documenting the result as guaranteed.

Coverage: F1 closed — Rollout step 1 stops old API and worker instances before migration, preventing legacy conflict updates from overlapping new writers. F2 not closed — the flow distinguishes creators and updaters and covers the missing-link race, but its delete race outcome is not fully supported by the inspected locking path. F3 closed — the README adds the RM edit currency default and amend drawer sync guard, with the required changes identified.

Limitations: Reviewed only the specified fix diff and the cited current code paths. Did not run tests or gates, as instructed.
## Dispositions

- r5 F1, F3: closed (reviewer confirmed).
- r6 F1 (r5 F2 remainder): rejected with evidence, open for the user (cap reached). PostgreSQL READ COMMITTED: `SELECT ... FOR UPDATE` that meets a row locked by another transaction waits for it to end, then re-checks the row; a row deleted by that committed transaction is skipped (PostgreSQL docs, 'Transaction Isolation' → Read Committed, and 'SELECT' → The Locking Clause). So: delete commits first → amend finds no link → missing-link error (the reviewer's own scenario, flow.md race row 4 first branch); amend locks first → the delete waits and removes the link after the amend commits (second branch). The race test list belongs in the plan (L062); feature-plan names a test per race row.

## User decision (2026-11-11)

- The user accepted the rejection of r6 F1. The plan requires a race test for both lock orders of each race row in flow.md; if a test shows another result, the docs are fixed during the build.
- The user approved the module docs as a whole at commit 05879484.

# CODE review r1 — purchase-draft-po-core, verify fix (AC17 needle)

- Reviewed commit: `c2ed03cdc4` (diff `a6a1818561..c2ed03cdc4 -- apps packages`, delta, test only)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; slice pu1-ac17-c1 in a detached review worktree; `git status --short` empty after the run
- Author: claude:sonnet (Orca worker)
- Verdict: APPROVED (0 findings)

## Reply — pu1-ac17-c1

Verdict: APPROVED  
Summary: [Certain] The narrowed needle preserves the intended guard: it checks `blocker_note` while allowing PU1’s legitimate `blockers` and `blocker_count` fields. The surrounding test also checks tracking keys and seeded production and shipment values across standard PO responses.

Findings:
- None.

Coverage: Read AGENTS.md, product context, the purchase draft PO README (including BR, AC, and AB rows), API and UI docs, plan T61 and integration ownership/ledger rows, integration security evidence, testing policy, backend rule catalog, backend code review and auth checklists, the full saved diff, and the changed test file. Checked AC17/AB5 behavior, the `blocker_note` needle, and the adjacent M6 response-key assertions. Idempotency, concurrent writes, and N+1 are not implicated by this test-only diff.

Limitations: Did not run tests or gates, as instructed.
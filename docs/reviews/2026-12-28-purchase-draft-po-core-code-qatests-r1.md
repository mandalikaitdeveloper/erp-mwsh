# CODE review — purchase-draft-po-core, QA final r1 test fixes

- Reviewed commit: `cde4bdc15b` (diff `192c82d0e8..cde4bdc15b -- apps packages`: test files only)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; slice pu1-qatests in a detached review worktree; `git status --short` empty after the run
- Verdict: APPROVED (0 findings)

## Reply — pu1-qatests

Verdict: APPROVED  
Summary: [Certain] The changed assertions address all three QA findings. They strengthen the existing AC14 check and add direct coverage for the AB9 empty-string case and BB70 URL cleanup; I found no weakened assertions.

Findings:
- None.

Coverage: Read `AGENTS.md`, `docs/product-context.md`, the draft PO README, `api.md`, and `ui.md`; checked the be-draft plan task, Ownership row, and ledger entries; read the QA dispositions, full saved diff, and all four changed test files. Checked AC14, AB9, BB70, the relevant backend and frontend review skills and rule catalogs, `docs/DESIGN.md`, and `docs/conventions/testing-policy.md`. Reviewed the changed tests against their expected cases, plus existing idempotency and concurrent-write scenarios in the bulk service test.

Limitations: Did not run tests or gates, as requested. N+1 behavior is outside this test-only diff’s changed paths.

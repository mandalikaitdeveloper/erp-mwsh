# CODE review r3 — S12f migration guard for PostgreSQL before 18

- Stage: CODE (Bug tier), round 3 (delta only)
- Reviewed commit: 899afe2c64e6735c703b43b7c97fc53ea4451f54
- Delta: `git diff 63259200e..899afe2c6` (the CI fix b2b7cf658, the ledger rows, and L639)
- Reviewer: codex:gpt-6-luna, effort medium, `codex exec -s read-only`, new session
- Verdict: **APPROVED**

## Why this round

PR #1058 CI run 51023253169 on postgres:16 applied every migration and passed `backend-integration`. `backend-migration`
failed 1 of 1249 tests: the pre-18 test expected the row `pre18_pj_required`, which PostgreSQL 16 does not store.

## Findings and dispositions

- None. The reviewer confirmed the expectation for 16 and 18, the `attnotnull` check, and that the test still fails on 18 without the migration guard.

## Candidate lessons

- L639 updated: expect a named NOT NULL row in a test only on PostgreSQL 18.

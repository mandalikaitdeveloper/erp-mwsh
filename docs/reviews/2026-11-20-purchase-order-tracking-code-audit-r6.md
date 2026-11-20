# Purchase Order Tracking — CODE audit r6 (PR #378)

scope: fix-only

- Stage: CODE, audit round 6, fix-only delta after the cap (`orchestrator/references/review-loop.md` step 7; user decision 2026-11-20)
- Reviewed commit: `516d54459`; last reviewed: `58b31e66b`; delta A14 (`215b322ba`) and evidence
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Builder: Claude Code `sonnet`; coordinator Claude Code `opus`

Verdict: APPROVED. r5-g1-F1 fixed; no new finding. The audit loop closes here.

## Reviewer reply

```text
Verdict: APPROVED  
Summary: [Certain] r5-g1-F1 is fixed. The repair is scoped to the authentic token’s own, unexpired family; a rotated token leaves a live family unchanged.

Round 5 findings: [r5-g1-F1: fixed — the early path repairs only when the owned token is unexpired and the family has no unrevoked row; under the account lock, the retry rechecks ownership and expiry, then repairs when the update count is zero. The race test verifies the retry writes the marker and the refreshed access token returns 401.]

Findings: none

Coverage: Read the r5 record, r6 delta, A14 plan row, logout implementation, new tests, logout controller, and the backend security, data, and auth checklists. Confirmed the race test synchronizes through `pg_locks` waiters, and the retry path skips a second LOGOUT log and touches only the token’s family.

Limitations: Tests and gates were not run, as instructed.
```

## Approval binding (whole audit)

| Slice | Last round | Reviewed commit | Covers |
|---|---|---|---|
| s01–s12 | r1 | `4541ff4db` | PR #378 diff |
| d1, d4 | r2 | `25c41fd9f` | A1–A3, A6 |
| e2 | r3 | `9b4f2b263` | A8, A9 |
| f2 | r4 | `64c6abacc` | A7 (via A11 delta), A11 |
| g1 | r5 | `58b31e66b` | A13 (F2–F4) |
| h1 | r6 fix-only | `516d54459` | A14 (r5-g1-F1) |

Rejected with user decision: s05-F1 (r1, covered by a machine gate), r3-e1-F1 (r3). Later commits after `516d54459` are metadata only (review records, ledger rows, QA report).

# CODE review be r2 — QC batch per box line and internal batch number

- Reviewed commit: `f33d595bd` (delta `8ed97f34d..f33d595bd`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) workers, track be
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-be-r1.md`

## Reply

Verdict: APPROVED
Summary: [Certain] I reviewed the six files in 8ed97f34d..f33d595bd against the round 1 dispositions. The delta fixes the six accepted scenarios and introduces no high or medium defect. Two low-priority test improvements remain.

Findings:
- id: F1
  severity: low
  rule: T06
  path: apps/api/src/test/qc/incoming/incoming.internal-batch.test.ts:113-114
  evidence: If the holder transaction fails at commit, release() rejects because fixtures/race.ts:41 awaits that transaction. This skips await settled. The blocked receive or PATCH can then resume after rollback while afterEach at line 29 cleans its fixtures.
  fix: Wrap await holder.release() in a nested try and await settled in its finally. Preserve the release error.
- id: F2
  severity: low
  rule: T01
  path: apps/api/src/test/qc/incoming/incoming.internal-batch.test.ts:175-177
  evidence: The new missing-number test asserts 422, path and message only. A different error code with those same values passes. ValidationError defaults to VALIDATION_ERROR at apps/api/src/lib/errors.ts:39. The corresponding PATCH test checks this code at incoming.supplier-batch.test.ts:334.
  fix: Add code: "VALIDATION_ERROR" to the existing rejection matcher.

Coverage: Round 1 F1 moves equality after locked replay, both versions and PO eligibility. F2 now exercises the unique-index conflict and rollback for receive and PATCH. F4 preserves both lot scopes with a named union. F5 handles acquisition failures and waiter timeouts using the shared fixture. F6 rejects an omitted number before the database writes. F7 reuses dateOnly and QC_SUPPLIER_BATCH_MAX_LENGTH. Checked plan N3–N6, final-decision flow, tests and security evidence.
- Idempotency: no new issue found. Replay still precedes the new checks. Round 1 F3 remains outside the delta per disposition.
- Race conditions: found F1 in test cleanup only. Checked lock order, stale versions, uncommitted owner and loser state.
- N+1: not found. The new row scan is in memory. Lot reads remain batched.
- A01 Access control / API1 / API5 / API7: no new issue found. Checked route permissions, PO category checks and lot scoping. No outbound URL. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Body limits remain in place.
- A03 Supply chain: n/a, no dependency changes.
- A04 Cryptography: n/a, no credential or primitive changes.
- A05 Injection: not found. Test SQL binds the wait event and lock values.
- A06 Insecure design / API6: not found. Checked stale requests and duplicate numbers.
- A07 Authentication / API2: n/a, no authentication changes.
- A08 Data integrity: no new issue found. Checked rollback and the unchanged batch history on refusal.
- A09 Logging and alerting: not found. Both handlers still log successful first saves. No alerting changes.
- A10 Exceptional conditions: found F1 and F2 in tests only. Checked the 422, 409 and 400 paths and file cleanup.
- API3 Object properties: not found. Request schemas and response fields remain unchanged.
- API4 Resource consumption: no new issue found. The suggestion retains its length cap and existing aggregate scan.
- API9 Inventory: n/a, no route changes.
- API10 Third-party APIs: n/a, no integration changes.
Limitations: Static review only. No tests, gates or repository writes. The author reports 1,411 passing QC tests at a50dc8e86. Only the security record changed afterward. The previously reported unrelated migration failure remains outside this delta.

## Dispositions (orchestrator, 2026-12-21)

- Verdict APPROVED; the be track CODE loop closes at `f33d595bd`.
- F1, F2 (low, test-only): accepted and fixed (Orca ctx_d6412f6a66eb). The whole-branch CODE review covers that delta.

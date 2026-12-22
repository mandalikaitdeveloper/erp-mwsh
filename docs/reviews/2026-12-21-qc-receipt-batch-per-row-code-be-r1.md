# CODE review be r1 — QC batch per box line and internal batch number

- Reviewed commit: `8ed97f34d` (track diff `66ba6706f..8ed97f34d`, branch `feature/qc-receipt-batch-per-row-be`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) workers, track be
- Review worktree `git status --short`: empty before and after

## Reply

Verdict: REVISE
Summary: [Certain] The ownership check follows both version checks, but the receive service checks same-request batch equality too early. The tests miss the unique-index error mapping and receive key isolation between actors. The PATCH lock helper also violates G09.

Findings:
- id: F1
  severity: medium
  rule: D12, D14, T9 N3
  path: apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:171-195
  evidence: assertBatchesApartFromInternal runs at line 174 before the transaction, locked replay, status, versions and assertReceivablePo. With a stale version and a typed batch equal to the root number, a direct service call returns 422 before STALE_VERSION. The service order in flow.md:123-132 puts this check first inside the locked number block. The route independently rejects that malformed body with 422 as specified.
  fix: Move the service check immediately before assertInternalBatchFree at line 194. Keep the shared schema check. Test the combined stale and equal-text case directly for each version, and retain the valid-version 422 tests.

- id: F2
  severity: medium
  rule: T01, T07, E03, docs/conventions/testing-policy.md:14,26-27
  path: apps/api/src/modules/application/qc/incoming/internal/incoming-internal-batch.shared.ts:59-65
  evidence: All TAKEN cases use a committed owner or two cooperating writers on the same advisory lock. The loser stops at line 32. Removing the catch in storeInternalBatch would leave AC80, both AC81 races and AB27 green. The migration test at qc-internal-batch.migration.test.ts:154 asserts only SQLSTATE 23505. A missed P2002 mapping can surface as STOCK_POSTING_CONFLICT on receive or a 500 on PATCH.
  fix: Hold an uncommitted update of another Incoming to the requested number without the advisory lock. Start the command, wait for its unique-index write to block, then commit the holder. Assert 400 QC_INTERNAL_BATCH_TAKEN at internal_batch_number and unchanged loser state. Exercise the shared write through both settlement paths.

- id: F3
  severity: medium
  rule: S11, T08
  path: apps/api/src/test/qc/incoming/incoming.internal-batch.test.ts:284-343
  evidence: All receive replay tests here use SYSTEM_ACTOR. The existing parallel receive at incoming.receive.test.ts:495 also uses one actor. PATCH tests another account at incoming.supplier-batch.test.ts:549. The receive scope matters because incoming.receive.service.ts:158 scopes the audit by actor, but line 284 stores the raw key under the existing PO-wide unique constraint at apps/api/prisma/schema.prisma:2455. Two actors receiving separate Incomings of one PO with fresh versions, distinct numbers and the same key can hit STOCK_POSTING_CONFLICT at incoming-lock.shared.ts:142. This constraint predates the diff.
  fix: Add a two-actor receive test with one key and distinct Incomings and numbers. Assert independent effects and replays. Cover the same-PO collision explicitly and reconcile the receipt key with the actor-scoped audit through ARC if needed. Preserve existing replay records.

- id: F4
  severity: high
  rule: G09
  path: apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts:253-258
  evidence: The fourth positional parameter wholeIncoming: boolean switches the query between all lots and requested items. The caller passes number.first at line 140. G09 explicitly forbids boolean behavior switches. This is a mandatory catalog violation. The current first-number branch does lock all items.
  fix: Pass a named scope such as "incoming" or "requested-items", or use a named options object. Keep the closed-lot duplicate and lock-order cases.

- id: F5
  severity: medium
  rule: T06, T07, AGENTS.md Coding guidelines 3
  path: apps/api/src/test/qc/incoming/incoming.internal-batch.test.ts:90-111
  evidence: The local holdLock waits only for lockTaken. If transaction start or take rejects, taken() never runs and the test hangs until timeout. The repository helper at apps/api/src/test/fixtures/race.ts:29-41 already races acquisition against holder failure. At lines 194, 220 and 257 a waiter timeout also skips release and can leave calls running during cleanup.
  fix: Reuse holdLock and waitUntil from fixtures/race.ts, retaining only the advisory-specific predicate. Release in finally and settle the calls before fixture cleanup, including on setup failure.

- id: F6
  severity: low
  rule: G07
  path: apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:330
  evidence: internalBatch! hides a possible undefined value in ReceiveIncomingInput. The route validates the pair, but the exported service accepts a marked row without a number. That call can proceed to the lot write and fail on I20 instead of returning a field error.
  fix: Narrow the number when resolving a marked row before writes. Return the shared required-number validation error for missing input and remove the assertion.

- id: F7
  severity: low
  rule: AGENTS.md Coding guidelines 3
  path: apps/api/src/modules/application/qc/incoming/internal/incoming-internal-batch.shared.ts:36
  evidence: INTERNAL_BATCH_MAX_LENGTH duplicates QC_SUPPLIER_BATCH_MAX_LENGTH from packages/shared/src/qc/incoming/incoming.schema.ts:48. The suggestion can drift from the field validator. incoming.service.ts:232 also duplicates dateOnly from qc/internal/qc.shared.ts:128.
  fix: Import the shared length through incoming.schema.js and use dateOnly for a non-null stored date.

Coverage: Reviewed 66ba6706f..8ed97f34d, contract 66ba6706f, T29 at 933530de6 and its T12 replacement, T8-T12, N3-N6, BR54-BR62, the BE clauses of AC75-AC87, the AC88 shared boundary, AB27-AB31, I17-I21, and the security evidence. The main races assert the exact loser codes and rollback. The numeric suggestion, 100-character boundary, two PATCH writes, history marks, three duplicate paths and detail mappings match the documented behavior.
- Idempotency: found F3. Checked optional hash fields, old hashes, replay order and keyed audit writes.
- Race conditions: found F1, F2, F5. Checked PO, shipment, Incoming, ordered lot and advisory locks, both versions and rollback assertions.
- N+1: not found. Reviewed bulk writes, lateral history, existing statement counts and the single aggregate.
- A01 Access control / API1 / API5 / API7: no new issue. Checked explicit route keys, category grants, lot ownership and AB30. Global number scope is accepted in BE-SEC-02. No outbound URL. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Body limits retained and no public route added.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no credential or cryptographic primitive change.
- A05 Injection: not found. Checked tagged SQL and bound arrays and text.
- A06 Insecure design / API6: no further issue. Checked AB27-AB31 and server-derived marks.
- A07 Authentication / API2: not found. Checked application identity and missing and malformed token tests.
- A08 Data integrity: found F3. Checked transaction boundaries, append-only history and migration guards.
- A09 Logging and alerting: not found. Both mutations log first saves only. No alerting change.
- A10 Exceptional conditions: found F1, F2, F6. Checked ValidationError paths, named unique errors and settlement.
- API3 Object properties: not found. Checked strict lines, forged fields and mapped responses.
- API4 Resource consumption: accepted BE-SEC-01 aggregate scan. Checked input caps and bounded history.
- API9 Inventory: not found. New route documented. Postman belongs to T23.
- API10 Third-party APIs: n/a, no new external integration.
Limitations: Static review only. No tests, gates or repository writes. The author reports a passing API gate, 1,406 QC tests and nine focused migration tests. The full migration suite reports one failure outside this diff at shipment-arrival.migration.test.ts:264. FE-only clauses including AC88 submission behavior are outside this track.

## Dispositions (orchestrator, 2026-12-21)

- F1, F2, F4, F5, F6, F7: accepted with the reviewer's fix; fix dispatch Orca ctx_82c52abf4ac7.
- F3: rejected in part. The PO-wide unique constraint on the receipt key (`apps/api/prisma/schema.prisma:2455`) predates this diff
  and this change does not touch it. The web app makes one UUID key per dialog open (FS10), so a key of another actor on the same PO
  needs a forged key, and the outcome is a refused write (`STOCK_POSTING_CONFLICT`), not wrong data. A change of the key scope is a
  contract change (ARC) outside this plan. Reported to the user as a pre-existing item.

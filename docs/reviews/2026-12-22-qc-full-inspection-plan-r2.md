# PLAN review of QC full inspection, round 2

- Reviewed commit: `bf8bb6570` (delta `fa8099fe5..bf8bb6570`)
- Reviewer: codex (Orca worker, detached review worktree), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run

Verdict: REVISE
Summary: [Certain] T6 now defines one shared contract and N2 isolates BR15 correctly. T7 still precedes the permitted BE hand-off, and its production change makes the FE security check fail on the proposed branch history.

Findings:
- id: F1
  severity: medium
  rule: L111, L247, flow §6.2
  path: docs/plans/2026-12-22-qc-full-inspection.md:63-64,154-155,174-177,216-219
  evidence: Open for setup.ts only. The single SHA, final typechecks and ARC ownership are fixed. N14 correctly explains why an unconditional TRUNCATE before table creation fails. However, docs/ai-development-flow.md:326 and origin/staging:docs/ai-development-flow.md:409 exclude all apps/api/src/ writes from the lock. ARC owns setup.ts under §6.3, which establishes authorship. N8 says ordinary tests create no order before T10.
  fix: Give ARC a separately ordered reset commit with a probe after deployment and before order-dependent tests, and specify how BE receives it. Alternatively, explicitly resolve the lock exception before execution. Keep the reset in ARC ownership.

- id: F7
  severity: medium
  rule: T05, L234
  path: docs/plans/2026-12-22-qc-full-inspection.md:67,123-137
  evidence: Open in part. The five replacements work for their named cases. Other positive RECHECKs still rely on failures at Re 1. In AT/qc/incoming/incoming.special-test-issue.test.ts:76-80,194-209 two failing tests must post two issues with one allocation. incoming.special-test-followup.test.ts:511-529 needs three successful checks for its query-count proof. incoming.special-test.routes.test.ts:165-195,265-269 needs successful permission and photo controls. incoming.special-test.test.ts:150-162,318-327 and WT/incoming/incoming-decision-form.schema.test.ts:303-317 preserve line and photo order. Dropping those failures would remove the lines being tested.
  fix: Extend N4 with grouped replacements. Use passing destructive tests plus one below-Re visual issue for repeatable checks. For tests requiring failed special lines, preserve the lines and photos with a reasoned Release where allowed. Retain each positive control, allocation, ordering and query-count assertion. Limit the T7 reason change in incoming.count-outcome.test.ts to its quality decision at line 224.

- id: F10
  severity: medium
  rule: L007, L217, L268
  path: docs/plans/2026-12-22-qc-full-inspection.md:77,178-180,207-210
  evidence: Open in part. N15 adds AC24 and AC33. N19 adds BA snapshots, both reports, move details and final proposals. AC6 in README.md:114 is the quality step only. The revised matrix still lacks the quantity wait badge and actions, and both result-history lines required by ui.md:76-78,121-122. All listed print and proposal tests could pass with those lines absent.
  fix: Add T20 rendered checks for Menunggu hitung 100%, Unduh BA and Isi Hasil, including reopening after reversal alone. Assert Hasil sortir: 991 diperiksa and Hasil hitung 100% in their histories.

- id: F13
  severity: medium
  rule: D13, T05, L268
  path: docs/plans/2026-12-22-qc-full-inspection.md:66,181-191
  evidence: Open in part. N16 accepts one owner with a reason without distinguishing at_check. data.md:79 forbids a reason on an at-check order. I7 also forbids adding recheck_reason to an ordinary check without turning it into a result (data.md:85). The table misses that update. An order DELETE is absent from I2. A blank deviation_reason already fails qc_decisions_deviation_reason_check (20261216094251_qc_lot_quality/migration.sql:132-135), even without I6.
  fix: Separate move and at-check reason cases. Cover order deletion and ordinary-row updates of all three protected fields. Use NULL to isolate the new RECHECK constraint and attribute whitespace rejection to the actual guard. Keep the existing deferred and corrected-owner tests.

- id: F15
  severity: medium
  rule: FS10, FS12, FQ08
  path: docs/plans/2026-12-22-qc-full-inspection.md:162-170
  evidence: Open in part. N12.1 always expects a new key after a first refusal. apps/web/src/hooks/use-command-outcome.ts:305-320 adopts the original key for unchanged input following an ordinary first refusal. WT/incoming/use.incoming-decide.test.tsx:370-385 proves that behavior. WT/issue/use.issue.test.tsx:197-207 changes expected_version before expecting a new key. N12.5 also conflates waiting offline with a change of account.
  fix: Test same payload and key after an ordinary confirmed first refusal, and a fresh key for changed input or a release code. Distinguish an offline pause from an identity change while paused. Assert zero sends after reconnection under the changed identity.

- id: F17
  severity: low
  rule: L227
  path: docs/plans/2026-12-22-qc-full-inspection.md:66-68,138-139,160-161,171-173,193-202
  evidence: Open only for traceability. The explicit commands are present. T11 omits N5 and N18, T12 omits N17, and T10 omits N13 in its own row. N11 names the migration without the guard line.
  fix: Add the task-to-note links and cite apps/api/prisma/migrations/20261221152205_qc_special_test/migration.sql:147 for N11.

- id: F18
  severity: high
  rule: L111, docs/team.md §Position boundary
  path: docs/plans/2026-12-22-qc-full-inspection.md:44-45,54,62-65,174-177,217
  evidence: T5 leaves the row planned. T7 starts a BE production task on the integration branch before T6 creates the contract-locked hand-off. docs/team.md:127-143,334-344 and origin/staging:docs/team.md:128-130,141-145,422-423 require that SHA even for a holder of multiple positions. T7 is also before the fork, so the BE track CODE diff excludes its service change (orchestrator/references/review-loop.md:17).
  fix: Make the necessary backwards-compatible preparation a separately approved and reviewed prerequisite on the staging base, or explicitly resolve this sequencing exception with the user and include the preparation in the review scope. Preserve the T7-before-I6 technical dependency.

- id: F19
  severity: high
  rule: flow §7, security evidence
  path: docs/plans/2026-12-22-qc-full-inspection.md:63-65,71,78,217-218
  evidence: T21 compares FE HEAD to the staging merge base. That range contains T7 incoming.decision.service.ts from before the fork and FE production code. The T15 BE evidence exists only on the sibling BE branch. origin/staging:scripts/check-security-quality.ts:39-42,58-65,241-245,287-288,318-334 requires both scopes and returns 1 without backend evidence. Finishing T15 first does not change FE history.
  fix: Land the reviewed prerequisite in the base, or run each track check against its recorded fork with separate evidence for the preparation. Require the complete staging-base comparison on the integrated branch with both evidence files.

Coverage: Reviewed the plan delta fa8099fe5..bf8bb6570, the R1 dispositions, changed task graph and ownership, N2, N4, N6, N8-N19, and their referenced code, tests and design clauses. Plan line numbers below refer to docs/plans/2026-12-22-qc-full-inspection.md. AT and WT follow plan lines 51-52.

Round 1 disposition:
- F1 open, lines 63-64,174-177. The setup exception remains.
- F2 closed, lines 63,65-66. Both reason probes precede I6 and the reset command names both tests. F18 addresses workflow separately.
- F3 closed, lines 65,152-155,217. Historical labels stay exact, live labels follow Prisma, and both base lengths are recorded.
- F4 closed, lines 63,65,67,73,116-120,174-177. T7 persists reasons before I6. T6 preserves existing validator behavior. T11 and T17 activate BR15 separately.
- F5 closed, lines 70,73,80. T14 isolates the known label error and T23 checks integrated types.
- F6 closed, line 70. Current-version duplicate, stale, exact replay and payload conflict are distinct.
- F7 open, lines 123-137. Additional at-Re controls remain unmapped.
- F8 closed, lines 73-76,209. T8 owns the page entry, release without receive, lock and closed-dialog recovery.
- F9 closed, lines 93-110,207-210. The requested screen clauses now have UI tasks, and T20 carries the history and final proposal proofs.
- F10 open, lines 178-180,210. Quantity waiting and result-history proofs remain incomplete.
- F11 closed, lines 67-70,197-202. Both roles, result states, category scope, changed counts and replacement rollback are covered.
- F12 closed, lines 67-70,110,171-173,193-196. N17 covers per-field hashing, actor isolation, parallel replay and older stored requests.
- F13 open, lines 181-191. I1, I2 and I7 still have uncovered cases.
- F14 closed, lines 68,140-147,210. N6 separates submitted lines, reads in bulk and covers ordinary issue details and precedence.
- F15 open, lines 162-170. Key and offline expectations need correction.
- F16 closed, lines 23-24,62,80-85,156-157. Predecessor pointers, QA proofs and release notice are assigned.
- F17 open, lines 66-68,138-139,160-161. Only minor note links and source location remain.

### Coverage (owasp.md)
- Idempotency: found F15. Checked T14 and N17 replay, scope and hashes.
- Race conditions: not found in the delta. Checked T12-T14, N6, N13, N17 and N18.
- N+1: found F7 for preservation of the existing query-count proof. N6 covers batched reads.
- A01 Access control / API1 / API5 / API7: not found in the product delta. Checked T8 and N18 for role and lot scope. No URL input.
- A02 Misconfiguration / API8: found F19 on security gate scope.
- A03 Supply chain: n/a, no dependency changes.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: not found. Checked strict schemas and migration scope.
- A06 Insecure design / API6: found F7, F10 and F18 on behavior coverage and review sequencing.
- A07 Authentication / API2: not found. Checked protected move response and identity coverage.
- A08 Data integrity: found F1, F13 and F15 on reset sequencing, database proofs and key reuse.
- A09 Logging and alerting: not found. T14 checks audit and activity writes.
- A10 Exceptional conditions: found F15 on first refusal and offline recovery.
- API3 Object properties: found F13 on order reason and update protection. N17 covers payload changes.
- API4 Resource consumption: not found in the changed limits and batched guards. Checked N6, N15 and N19.
- API9 Inventory: not found. T23 retains Postman and integrated parity checks.
- API10 Third-party APIs: n/a, no external consumer change.

Limitations: Read-only static delta review. No files changed and no tests, builds or gates ran. The future back-merge is unavailable. Staging checks use local origin/staging 50e233fcc.

## Disposition

| ID | Decision | Fix |
|---|---|---|
| F1 | accepted | the reset is its own ARC commit T7 after the lock; that commit is the fork SHA of both tracks |
| F7 | accepted | N4 has a row per group of cases, with what each test keeps |
| F10 | accepted | N19, T20: both wait steps, their actions, and both result lines |
| F13 | accepted | N16: `at_check`, delete, the three protected fields alone, and the guard that refuses a blank reason today |
| F15 | accepted | N12 items 1 and 5 |
| F17 | accepted | task links and the line of the CHECK |
| F18, F19 | accepted, another fix | no BE work before the lock. The reason guard moves to T29, after both tracks are merged, and BE tests it in T30 (N14). The FE range then holds no BE production file. One BE-owned `staging` test fails from T6 to T10; N8 names it |

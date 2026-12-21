# PLAN review r10 — back-merge QC final decision (#995): T6f and N9

Reviewed SHA: fd16aa13b (delta 07923e09a..fd16aa13b) · Reviewer: codex:gpt-6-luna, effort medium (Orca worker) · Date: 2026-12-21

## Reply

Verdict: REVISE
Summary: T6f is API-test-only and shares no file with FE. Verification has runnable failure conditions, but N9 evidence does not meet test-first policy; new ledger rows duplicate existing numbers.

Findings:
- id: P14
  severity: medium
  rule: TDD
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:351
  evidence: N9 treats RED evidence from main history as sufficient for tests ported after implementation checkpoints. History proves tests existed, but does not show each ported test failed against the new implementation before the fix; testing-policy.md:12 and :24-26 require RED → GREEN, with mutation check for tests written after code.
  fix: Require per-port red-run evidence against the ported implementation before fixes, or document and perform required mutation checks for tests added after implementation.
- id: P15
  severity: medium
  rule: -
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:426
  evidence: New ledger records repeat identifiers 22, 23, and 24 already assigned at lines 417-419; rows 31-41 continue after the duplicate block, so ledger identifiers are not unique.
  fix: Renumber new ledger rows consecutively from 31 and shift current rows 31-41 accordingly.

Coverage: Checked exact HEAD fd16aa13b; r10 diff only; T6f file scope, dependencies, and runnable suite/typecheck checks; N9 against testing policy; BR and AC task mapping; Per position edit; T11 dependency change; ledger delta.
Limitations: Tests not run, per instruction; no claim about runtime outcomes.

## Dispositions



- P14 accepted. N9 and T6f now require a mutation check per ported test group once the graph loads (testing-policy: a test written after its code).

- P15 accepted. The ledger rows are renumbered in order.

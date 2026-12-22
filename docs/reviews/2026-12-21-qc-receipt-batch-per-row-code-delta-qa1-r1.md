# CODE review of the QA r1 test delta, round 1 — QC batch per box line

- Reviewed commit: `5a3e6a161` (delta `0176465c1..5a3e6a161`, test-only commits `5839f9794`, `cbf33e336`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) be and fe workers
- Review worktree `git status --short`: empty before and after

## Reply

Verdict: REVISE
Summary: [Certain] The AC26 dialog test closes QA F1. The AC84 route test detects use of the current month, but its fixture expires and cannot distinguish the receipt month from the SJ month.

Findings:
- id: F1
  severity: medium
  rule: T06
  path: apps/api/src/test/qc/incoming/incoming.internal-batch-suggestion.routes.test.ts:171-178
  evidence: The test reads the real Jakarta clock and receives on 2026-11-18. From 2027-06-01 WIB, that receipt is seven months back. incoming.receive.service.ts:184 calls resolveBusinessDate, which rejects more than six months with STOCK_DATE_INVALID at qc/internal/qc.shared.ts:103,112-120. The test fails before the GET even with correct production code.
  fix: Pin the Bun clock to January 2027 before setup and restore it in finally. Keep the receipt within the correction window.
- id: F2
  severity: low
  rule: L235, AC84, BR58, BR61
  path: apps/api/src/test/qc/incoming/incoming.internal-batch-suggestion.routes.test.ts:177-198
  evidence: Both sj_date (November 17) and received_on (November 18) yield 2611. A suggestion using the SJ month would pass every new assertion. docs/modules/qc/final-decision/README.md:454 specifies a December 18 receipt, SJ-2612-IMP-001 elsewhere and SJ-2612-IMP-002 in the lot and history.
  fix: Keep the November SJ date, receive on 2026-12-18 and seed SJ-2612-IMP-001. Expect SJ-2612-IMP-002 throughout, with January as the current month.

Coverage: Reviewed both files in 0176465c1..5a3e6a161 against QA r1 F1 and F4. Verified both B-1 inputs, the one-lot display, one send, both packing lines and 3100 Pcs. Traced the real GET without received_on, PATCH, stored number, lot mark, history and reread. Neither test mocks its unit or relies on type-only assertions.
Limitations: Static read-only review. Tests, gates and reported mutations were not rerun per instructions.

## Dispositions (QA, 2026-12-21)

- F1 (medium), F2 (low): accepted; BE fixes the AC84 test (a pinned January 2027 clock, receipt 2026-12-18, SJ-2612-IMP-002; Orca ctx_606d35007059).
- The AC26 dialog test closes QA final review r1 F1.

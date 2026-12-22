# PLAN review r2 — QC batch per box line and internal batch number

- Reviewed commit: `451f8cb59` (delta `914da9e9f..451f8cb59`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-5)
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-plan-r1.md`

## Reply

Verdict: REVISE
Summary: [Certain] The task order now permits the contract hand-off and mixed race. Round 1 F2, F10, and F12 still have verification gaps. T12 also broadens the duplicate rule to an ordinary unchanged supplier batch.

Findings:
- id: F1
  severity: medium
  rule: T07, T11, L543, AC81, AB28
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:51
  evidence: T9 and line 90 accept any 400 for the loser of two receives on different POs. Only the mixed race at lines 54 and 91 checks rollback and a fresh GET. A QC_STATE_INVALID refusal would pass T9, despite README.md:451,500 requiring QC_INTERNAL_BATCH_TAKEN and the next suggestion.
  fix: Assert the exact losing code and zero receipt, lot, stock and shipment changes for the loser. In T10 or T12, repeat the two-receive case and GET SJ-2612-IMP-002 for the loser.
- id: F2
  severity: medium
  rule: BR42, AC57
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:54
  evidence: T12 lists equality with the stored lot text as a separate reason for 400 at lots.<i>.supplier_batch. api.md:184–186 limits that exception to internal numbers. incoming.supplier-batch.test.ts:151–164 accepts an unchanged B-2413 alongside a swap. Lines 172–179 expect QC_SUPPLIER_BATCH_UNCHANGED at lots when all ordinary lines match.
  fix: Specify a marked lot whose internal number is resubmitted as supplier text. Keep both existing ordinary unchanged-line cases green.
- id: F3
  severity: medium
  rule: FS12, FQ08
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:57
  evidence: T15 puts both TAKEN and FIXED in both command lists. api.md:138–140,176–177,221 defines FIXED only for PATCH. use-command-outcome.ts:246–249 treats every listed resend code as confirmed failure. A receive resend with an unexpected FIXED would unlock the form without proof of failure.
  fix: Add TAKEN to both lists and FIXED only to PATCH. Test that FIXED leaves a lost receive uncertain and unlocks a lost PATCH.
- id: F4
  severity: medium
  rule: AB30, FQ01
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:57
  evidence: T15 verifies suggestion keys by slug and date only. incoming-scope.ts:13–19 cancels outgoing detail queries using the session scope at queryKey[3]. A slug and date key can reuse a stored number after an account or grant change, before a fresh GET answers 403.
  fix: Nest both suggestion keys under qcIncomingKeys.scopedDetail(slug, scope) and use scopedRead from incoming.queries.ts:14–36. Test a scope change with the same slug and date, including a late answer from the old scope.
- id: F5
  severity: low
  rule: L228
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:163
  evidence: The docs grant covers docs/reviews/ except the two security files. Line 164 also grants QA its review records in that directory. A QA final review record still has two named writers.
  fix: Exclude QA review records from the docs grant or list the review stages that ARC owns.

Coverage: Checked 914da9e9f..451f8cb59 against all 18 dispositions. Round 1 F1, F3–F9, F11 and F14–F18 are addressed. F2, F10, F12 and F13 are partially addressed. Checked T29, the T11/T12 swap, AC mappings, flow and UI edits, PRD status, ownership and ledger against the named callers, tests and rules.
Limitations: Static delta review only. No tests, gates or writes. The review worktree has no CodeGraph index.

## Dispositions (author, 2026-12-21)

All 5 findings accepted.

- F1: T9 asserts the exact losing code and zero changes; T10 adds the losing Incoming's GET `-002`.
- F2: T12 limits the extra duplicate to a marked lot sent with its own number as text; the ordinary unchanged-line cases stay green.
- F3: TAKEN in both sure-refusal lists, FIXED only in the PATCH list; T15 tests the lost receive with FIXED as uncertain.
- F4: the suggestion keys nest under `qcIncomingKeys.scopedDetail(slug, scope)` and use `scopedRead`; T15 tests a scope change.
- F5: the docs row owns only the DESIGN, PLAN, and CODE review records; QA owns the `-qa-*` records.

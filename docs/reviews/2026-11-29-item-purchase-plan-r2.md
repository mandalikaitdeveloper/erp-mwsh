# Item purchase data (S2) — PLAN review r2

Reviewed commit: 78ffa18b6 (delta ede32ac0e..78ffa18b6 -- docs/plans)
Reviewer: Codex CLI 0.172.0 on Orca 1.4.279, model gpt-6-luna, effort high
Dispatch: ctx_f5ff57a5422f, run run_803c9d2c6f34. Review worktree detached at 78ffa18b6; `git status --short` empty before and after.
Previous round: [r1](2026-11-29-item-purchase-plan-r1.md)

## Reply

Verdict: REVISE
Summary: [Certain] Q1 is fixed, and the evidence supports rejecting P1 and P2. The delta misses a fourth importer of the moved picker: an RM test.

Findings:
- id: R2-1
  severity: medium
  rule: L102, L120
  path: docs/plans/2026-11-29-item-purchase-data.md:42
  evidence: T13 names the three production importers and the rm-supplier-table test, but apps/web/src/test/inventory/rm/supplier-options.test.ts:5 also imports SupplierOption and mergeSupplierOptions directly from the old supplier-picker path.
  fix: Add supplier-options.test.ts to T13 Files and update its import during the move; include it in Verification if it exercises the moved helper.

Coverage: Checked the plan delta, Q1 disposition, T4/T5 template rows, feature-plan step 8, API scoped-test runner, the cited earlier plan lines, and importer references in apps/web/src. P1 is correctly rejected because the template says T5 runs before T4; P2 is correctly rejected because the runner documents the exact bun run test <path> form used in the plan.
Limitations: Did not run tests, as instructed; review was limited to the requested delta and cited supporting evidence.
### Dispositions

- R2-1 (medium): **accepted.** `grep -rln -e supplier-picker -e supplier-currency-select apps/web/src` lists four importers; the plan named three. T13 Files, its Verification (`test:logic src/test/inventory/rm/supplier-options.test.ts`), and N8 now name `apps/web/src/test/inventory/rm/supplier-options.test.ts:5`. The `rm-supplier-table.test.tsx` entry moved from Files to Verification only: it does not import the moved files.
- P1, P2: the reviewer confirmed both rejections.

## Candidate lessons

- The r1 fix named importers from a production-only grep and missed a test importer. Existing lesson L311 (grep every variant) covers it; no new lesson.

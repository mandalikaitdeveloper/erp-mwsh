# DESIGN+PLAN review r7 — back-merge QC final decision (#995): revision R

Reviewed SHA: 10257cb21 (delta ffe567436..10257cb21) · Reviewer: codex:gpt-6-luna, effort medium (Orca worker) · Date: 2026-12-21

## Reply

Verdict: REVISE
Summary: R3 matches the unique receipt movement column. R1 leaves contract scope incomplete, and R4 ownership plus T15b coverage need sharper boundaries.

Findings:
- id: R1
  severity: high
  rule: -
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:174
  evidence: R1 promises replacement of every QC wire rm/fg/paired_fg field, but its cited replacement is only the lot-reference spread at packages/shared/src/qc/incoming/incoming.schema.ts:99-119. QCIncomingItemResponseSchema still has rm and paired_fg at incoming.schema.ts:515-531, while penyerahan schemas still expose rm and fg at packages/shared/src/qc/penyerahan/penyerahan.schema.ts:130-164. T2c therefore does not name the complete contract surface or how paired_fg is removed under BR13.
  fix: Enumerate and replace all affected schemas, including incoming item, lot, and Penyerahan references; remove paired_fg where BR13 requires it; add exact contract test coverage and T2c file scope.
- id: R2
  severity: medium
  rule: -
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:177
  evidence: R4 assigns qc/incoming/internal helpers broadly to T6c and T6d, while T6d also claims "the other read helpers" at line 311. Existing files such as incoming-count-view.shared.ts, incoming-lock.shared.ts, and incoming-receive-correction.shared.ts fall into potentially overlapping or unassigned helper scopes; work can repeat or leave a main RM/FG helper unported.
  fix: List every incoming helper file under one of T6b, T6c, or T6d, and assign each once with explicit dependency edges.
- id: R3
  severity: medium
  rule: -
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:323
  evidence: T15b covers QC and purchase/tracking UI, but excludes apps/web/src/features/forecast/rm even though T15 includes forecast components and contract R1 changes item identity. The forecast/rm test is run in verification, but no task owns adapting any forecast UI still consuming RM/FG fields.
  fix: Add forecast/rm RM/FG consumer files to T15b or state and verify they need no item-contract adaptation.

Coverage: Checked plan delta and R1–R4, shared QC schemas and purchaseItemLineFields, BE branch imports against staging primitives, receipt movement uniqueness in Prisma schema, T6 task split and dependencies, T15/T15b sequence, and outside-QC forecast/tracking/purchase task coverage. No tests run.
Limitations: Did not execute tests or inspect generated runtime behavior.

## Dispositions

- R1 accepted. R1 now lists each RM/FG field by schema and line (grep of `packages/shared/src/qc`), turns `rm` into `purchaseItemLineFields`, removes `fg` and `paired_fg` (BR13), removes the two reference schemas, and T2c names both files and the tests.
- R2 accepted. R4 assigns every file of `qc/incoming/` and `qc/internal/` (listed from the be branch) to one task.
- R3 accepted. `apps/web/src/features/forecast/rm` imports no `@erp/shared/qc` schema (grep 2026-12-21), so it needs no R1 change; R4 states it. The QC contract consumers outside qc are named: API purchase tracking and reject follow-up (T8b), web `purchase/tracking` and `purchase/po/po.service.ts` (T15b).

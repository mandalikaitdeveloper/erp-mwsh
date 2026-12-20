# DESIGN+PLAN review r8 — back-merge QC final decision (#995)

Reviewed SHA: e30131b26 (delta 10257cb21..e30131b26) · Reviewer: codex:gpt-6-luna, effort medium (Orca worker) · Date: 2026-12-21

## Reply

Verdict: REVISE
Summary: R2 and R3 dispositions hold. R1 schema inventory has Penyerahan schema names reversed against HEAD.

Findings:
- id: R1
  severity: medium
  rule: -
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:174
  evidence: R1 assigns QCPenyerahanItemResponseSchema.rm/.fg to lines 130/132 and ResponseQCPenyerahanLotSchema.rm/.fg to 162/164; HEAD has ResponseQCPenyerahanLotSchema at 121 with rm/fg at 130/132, and QCPenyerahanItemResponseSchema at 157 with rm/fg at 162/164. The inventory therefore names the wrong affected schema for both pairs.
  fix: Swap the two schema labels to match HEAD.

Coverage: Checked exact HEAD e30131b26; compared R1/R2/R3 dispositions and delta; inspected shared QC schema declarations; compared R4 ownership against requested be-branch tree listing; ran be-branch git grep for @erp/shared/qc under apps/web/src/features/forecast and found no matches.
Limitations: No tests run, as requested; review limited to delta plus required R1, R4, and forecast checks.

## Dispositions



- R1 accepted. The two Penyerahan schema labels are swapped back to match HEAD (`penyerahan.schema.ts` :121 and :157).

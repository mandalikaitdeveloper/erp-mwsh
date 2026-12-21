# PLAN review r11 — back-merge QC final decision (#995)

Reviewed SHA: 435f3e0c3 (delta fd16aa13b..435f3e0c3) · Reviewer: codex:gpt-6-luna, effort medium (Orca worker) · Date: 2026-12-21

## Reply

Verdict: REVISE
Summary: P14 fixed: T6f and N9 require mutation checks per ported test group after QC graph loads. P15 numbering is unique and sequential, but ledger repeats three prior entries at rows 31–33.

Findings:
- id: P16
  severity: medium
  rule: -
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:426
  evidence: Rows 31–33 repeat the O5 fan-out, T5 questions, and T5 result already recorded at rows 22–24. Renumbering removed duplicate row numbers but retained duplicate ledger events, making history ambiguous.
  fix: Remove duplicate rows 31–33, or replace them with distinct events and keep ledger numbering sequential.

Coverage: Verified HEAD 435f3e0c3; reviewed plan delta from fd16aa13b; checked P14 mutation-check requirement and full ledger numbering/content.
Limitations: Tests not run, per instruction; no runtime claims.

## Dispositions



- P16 accepted. The three repeated ledger events (O5 fan-out, T5 questions, T5 result) are removed; rows are renumbered.

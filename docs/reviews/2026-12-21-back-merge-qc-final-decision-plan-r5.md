# PLAN review r5 — back-merge QC final decision (#995): QC English names delta

Reviewed SHA: c30544f6d (delta 16e23c895..c30544f6d) · Reviewer: codex:gpt-6-luna, effort medium (Orca worker) · Date: 2026-12-21

## Reply

Verdict: REVISE
Summary: BR15 matches QC rows in data.md §10 at 1425db521; T2b uses rename-only scope, and N8(a) plus N8(b) match schema and migration evidence. QA plan still caps acceptance and business-rule coverage at AC12 and BR14, leaving new BR15/AC13 outside final sign-off.

Findings:
- id: P12
  severity: medium
  rule: -
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:314-315
  evidence: T18 requires one black-box case per AC1–AC12 and T19 one white-box row per BR1–BR14; new AC13/BR15 therefore receive no required QA coverage despite T9 defining migration tests.
  fix: Extend T18 coverage to AC13 and T19 coverage to BR15; update QA report scope and any linked ledger wording.

Coverage: Checked requested delta BR15 and AC13, T2b/T8c/T4/T9/T10/T13/T15, N8, ledger rows 15–16; compared QC names with data.md §10 at 1425db521; checked main and HEAD QCLotReferenceSchema and audit migration against qc_audit_events_owner_check. Verified owner tasks cover contract/shared, API residuals, migration tests, and web code.
Limitations: Did not run tests or database catalog scan; migration approach and catalog checks reviewed as plan commitments only.

## Dispositions



- P12 accepted. T18 covers AC1–AC13, T19 covers BR1–BR15, and the QA report scope in Execution Context names them.

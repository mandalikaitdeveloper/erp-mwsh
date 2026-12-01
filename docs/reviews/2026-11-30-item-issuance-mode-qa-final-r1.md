# QA final review r1 — item issuance mode

Reviewed SHA: d6ef775fb · Reviewer: codex:gpt-6-luna, effort medium (Orca worker ctx_c185da08f1c1) · QA report author: claude:claude-opus-5-5

Verdict: BLOCKED
Summary: QA final review is blocked because the required report and ledger identify a different head than the reviewed commit.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/qa/2026-11-30-item-issuance-mode.md:4
  evidence: Report states head 1928bb7ad, "unchanged since e5998dce5", while the assigned reviewed commit is d6ef775fb.
  fix: Reconcile the QA report and the requested review commit before approval.
  disposition: accepted (wording). The report now names the tested code commit e5998dce5 and states that every later commit adds docs only (`git diff --stat e5998dce5..HEAD -- apps packages` is empty). Fix commit 2491fc8f8.

Coverage (reviewer): HEAD SHA, README and QA report excerpts.
Limitations (reviewer): stopped at the head mismatch.

Candidate lesson: a QA report names the tested code commit, not the report head; the report commit is always later.

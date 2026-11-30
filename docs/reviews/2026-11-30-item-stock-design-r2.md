# DESIGN review r2 — item stock (S7a, S7b, S7d)

- Reviewed commit: 573342891 (delta `git diff 7a96c5353..573342891`, 216 lines)
- Reviewer: codex:gpt-6-luna, effort high, Orca worker, detached review worktree, `git status` clean before and after
- Previous round: docs/reviews/2026-11-30-item-stock-design-r1.md
- Verdict: REVISE (A-F1 and C-F1 fixed; B-F1 partly fixed)

- id: F1
  severity: medium
  rule: S11
  path: docs/modules/warehouse/item-stock/data.md:67
  evidence: the `ITEM_STOCK_DOCUMENT_ATTACHMENT` ERD lists only `id`, `document_id`, `file_key` (lines 67-71). The delta adds `idempotency_key` and `request_hash` to the model row (line 89) and the column note (line 104), but not to the ERD, as the accepted B-F1 disposition required.
  fix: add `uuid idempotency_key` and `string request_hash` to the attachment ERD.
  Disposition: ACCEPTED. Checked data.md:66-72: the ERD block has three fields. Fix: add the two fields to the ERD.

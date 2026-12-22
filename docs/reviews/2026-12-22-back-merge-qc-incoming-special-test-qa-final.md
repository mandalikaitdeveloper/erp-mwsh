# QA final review: back-merge of QC Incoming and the QC special test

Date: 2026-12-22
Reviewer: codex:gpt-6-luna, effort medium, `codex exec -s read-only`
Report: docs/qa/2026-12-22-back-merge-qc-incoming-special-test.md (code head `900b1ea3b`)
Prompts and replies: /tmp/qc-back-merge-1027/review/qa1/ and qa2/ (not committed)

Result: APPROVED in round 2. No finding is open.

## Round 1: REVISE

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | The Result line counted 13 BB rows; the report has 16. | Fixed: 16 BB and 7 WB. |
| F2 | medium | BB9 cited no run that proves the empty-database deploy. | Fixed: a new Test runs row (fresh empty `_test` database, `migrate deploy` 234 applied, `migrate status` up to date, dropped) and a row for ledger T0/T2. |
| F3 | medium | BB7 did not prove 201 and the notification. | Rejected with evidence, now cited in the row: `incoming.routes.test.ts:494` asserts `[201, 200]`, `:499` asserts one receipt, one stock posting, and one `QC_RECEIVE_DIFFERENCE` row; `sendReceive` sends the delivery note fields and an `sj_files` part (`incoming.routes.fixture.ts:31-38`). |
| F4 | medium | BB2 used 1.000 HOLD where AC2 says 10. | Fixed: the row states that 13 is the special-test sample of a 1.000 lot, so 10 and 3 cannot form a plan; the rule is the same. |
| F5 | low | The environment notes had no status. | Fixed: each note starts with its status. |

## Round 2: APPROVED

"VERDICT: APPROVED. No findings."

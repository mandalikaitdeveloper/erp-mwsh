# CODE review rounds 2 to 5: back-merge of QC Incoming and the QC special test

Date: 2026-12-22
Reviewer: codex:gpt-6-luna, effort medium, `codex exec -s read-only`, parallel slices
Reviewed commit: 0b205633c0 (round 1 commit 447af1e60 plus the S6-F2 docs fix `0b205633c`)
Round 1: docs/reviews/2026-12-22-back-merge-qc-incoming-special-test-code-r1.md
Prompts and replies: /tmp/qc-back-merge-1027/review/code2/ to code6/ (not committed)

Result: APPROVED. Every slice has an APPROVED verdict on 0b205633c0, and no high or medium finding is open.

| Slice | Scope | Rounds | Final verdict |
|---|---|---|---|
| S1 | port of the source after the merge (api, shared, web) | r1 BLOCKED, r2 | APPROVED |
| S2 + S6 | API test port; migration tests and docs; the r1 dispositions | r1 REVISE, r2 delta | APPROVED (S2-F1, S3-F1, S6-F1 rejections hold; S6-F2 fixed) |
| S3a, S3b, S3c | merge resolution, API source (13 chunks in 3 sub-slices) | r2 BLOCKED, r3, r4 | S3a APPROVED (r4); S3b REVISE low F1 (r4), S3c REVISE medium F1 (r3); both rejections hold (check round) |
| S4a, S4b | merge resolution, API tests | r3, r4, r5 | S4b APPROVED (r3); S4a APPROVED (r5) |
| S5a, S5b, S5c | merge resolution, shared and web source | r3 to r5, r5b | S5b, S5c APPROVED (r3); S5a APPROVED (r5b, per-file diffs against main for its nine files) |
| S7 | merge resolution, web tests | r1 | APPROVED |

## New findings of rounds 2 to 5 and their dispositions

- S3c-F1 (medium) `apps/api/src/modules/application/qc/internal/goods-issue.shared.ts:92`: `lines.get(lot.po_item_id)!` could miss a PO line.
  Rejected. The line is unchanged from the merge base `50e233fcc` (`goods-issue.shared.ts:92`). `qc_lots.po_item_id` is a required foreign key to `purchase_order_items`, and `readItemLines` reads those rows by id. The reviewer confirmed the rejection.
- S3b-F1 (low) `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-rules.shared.ts:156`: `SPECIAL_TESTS_PATH` names index 0.
  Rejected. `decision_items` has exactly one item (`packages/shared/src/qc/incoming/incoming-decision.schema.ts:217`, `.length(1)`); the code is main's (BR1). The reviewer confirmed the rejection.

## Process note

Rounds 1 to 4 of the merge-resolution slices were BLOCKED: the reviewer read several large files in one command and the tool output was cut off.
Existing lessons L101 and L513 cover it (chunk files, one read per file). This run applied them late: chunks of 140 lines in round 2, 70-line halves and one file per command in rounds 3 and 4. no new lesson.

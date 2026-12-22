# CODE review r1: back-merge of QC Incoming and the QC special test

Date: 2026-12-22
Reviewer: codex:gpt-6-luna, effort medium, `codex exec -s read-only`, 7 parallel slices
Reviewed commit: 447af1e60f
Plan: docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md (T10, T13; the docs of T14 are in the same head)
Prompts and replies: /tmp/qc-back-merge-1027/review/code1/ (not committed)

| Slice | Scope | Verdict |
|---|---|---|
| S1 | port of the source after the merge (api, shared, web) | BLOCKED (the diff read was cut off) |
| S2 | port of the API tests after the merge | REVISE (F1) |
| S3 | merge resolution, API source | BLOCKED (read cut off; F1 given) |
| S4 | merge resolution, API tests | BLOCKED (read cut off) |
| S5 | merge resolution, shared and web source | BLOCKED (read cut off) |
| S6 | migration tests and docs | REVISE (F1, F2) |
| S7 | merge resolution, web tests | APPROVED |

## Findings and dispositions

- S2-F1 (medium, T06) `apps/api/src/test/me/notification/notification.routes.test.ts:312`: `allocatedOnly` would not keep main's "allocated 100, SJ 150" scenario.
  Rejected. The shipment save of 100 and 50 sets `allocated_qty` 100 and 50; `unlinkFromShipment` cuts the link and sets item A `delivery_note_qty` 150.
  The case at `notification.routes.test.ts:404-406` asserts `reference_qty: 100` for item A with SJ 150, the same value as main. The case passes (T6 run, 3192 pass).
- S3-F1 (medium, D09) `apps/api/src/modules/application/me/notification/notification.service.ts:109`: `receiptItems.filter` per Incoming item.
  Rejected. The line is main's code unchanged (`63743280d` `notification.service.ts:95`, BR1). It is an in-memory filter over the rows of one receipt; it runs no query (D09 covers queries in a loop).
- S6-F1 (medium, BR4) `docs/modules/qc/final-decision/data.md:154`: old names read as active.
  Rejected. The table sits under "Names of the delivery note objects (BR15)" with the columns Old and New and the migration name above it.
- S6-F2 (medium) `docs/modules/qc/final-decision/README.md:112`: `lockLots` at `qc.shared.ts:307-320`.
  Accepted and fixed: `lockItemLots` at `qc.shared.ts:331-345`. no lesson (a pre-existing staging citation).

The BLOCKED slices run again in round 2 with smaller diffs and a fixed read command per 150 lines.
Candidate lesson: a reviewer that reads a large diff in one command gets a cut-off output; name the exact read command and the line count in the prompt.

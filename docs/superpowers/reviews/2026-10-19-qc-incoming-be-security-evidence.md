# QC Incoming BE track — security evidence (Q12R)

Scope: apps/api QC Incoming, Goods Issue, handover, and attachment APIs; QC shared helpers; Purchase supplier coverage readers (PO, receipt cutover, discrepancy, forecast open-PO); warehouse QC guards (Q03–Q12)
Skills: backend-security-review, rbac-permissions, backend-testing
Findings: 9 findings (0 high, 1 medium, 8 low). Q12R Langkah 1 recorded them with a proposed fix. The continuation launch fixed the 7 accepted findings. SEC-QC-05 and SEC-QC-09 are accepted risks.
Remediation: CLOSED. Each finding with the decision "Accept, fix" or "Partial" has a fix commit and a RED → GREEN test (see Remediation record). SEC-QC-05 and SEC-QC-09 are accepted risks.
Re-review: Done in the continuation launch on the code at 265326e9. The scanner reports 0 code findings, and the BE gate passes (see Re-review result).
Status: PASS

## Context

| Item | Value |
| --- | --- |
| Plan | [QC incoming plan](../plans/2026-10-16-qc-incoming-plan.md), TASK Q12R Langkah 1 |
| Owner | BE executor claude:claude-opus-5-5, Orca task task_f5e1df588836, dispatch ctx_e286b27bf6d3 |
| Execution mode | 1 (FULL), executor orchestrated-pipeline |
| Reviewed range | b682d580..662be381 (contract commit ebf5e014) |
| Commits | d510ebea (Q03), 8a293a8e (Q04), 36007028 (Q05), 10749984 (Q06), 4b5996e4 (Q08), e34045ab (Q07), f3c6805f (Q09), 51dbd00d (Q10), 9fd95517 (Q11), 662be381 (Q12) |
| Continuation launch | BE executor claude:claude-opus-5-5, Orca task task_2bb9905fff9c, dispatch ctx_8a37b273f7a8; base 064f421e; fixes 5869856e..265326e9 |
| Review method | Manual checklist review of the diff with backend-security-review and rbac-permissions Checklist B/C; automated scan `bun scripts/check-security-quality.ts --base b682d580 --head HEAD` |

## Automated scan

Command (cwd root): `bun scripts/check-security-quality.ts --base b682d580 --head HEAD`.
Result: exit 1, 0 code findings and 1 evidence error ("Security evidence file is required for changed backend/frontend scope").
This file resolves the evidence error only after the status becomes PASS.
Log: `.superpowers/pipeline/qc/reports/logs/q12r-security-scan.log`.

## Checklist result

| Area | Result |
| --- | --- |
| §1 Authorization per route | Every QC route has an inline permission check: Incoming (read, create, cancel, receive, count, decide, correct), Goods Issue (read, write, return, settle, reverse), handover (read, write, submit, approve-qc, approve-rm, cancel, receive, reverse; print-data needs read and print; reject admits either stage key and the service requires the key of the active stage), attachment (any owner key of the access level at the route; the service requires the key of the owner type). No route inherits authorization from the QC router. Route tests prove 401 and 403 with `is_system: false`. QC keys never grant Purchase access: the services require the Purchase category key (read; receive for create/edit/cancel/receive/count; reverse for RECEIVE/COUNT corrections), and list endpoints filter by readable categories. |
| §2 Database safety | All raw SQL uses tagged templates with parameters and typed rows. `Prisma.raw` occurs only for constant identifiers: the coverage CTE name, the QC number tables in `NUMBER_TARGETS`, and the attachment owner tables in `OWNER_TABLES` keyed by the validated owner type. Sort keys come from `z.enum`. Array parameters use `Prisma.join` or `::uuid[]` casts. Multi-statement work runs in one `$transaction` with ReadCommitted and a 30 s timeout. |
| §3 Input validation | Every route uses `validate()`. Routes pick and require the fields of one operation from the strict shared base and apply the shared `validate*` helper, so server-owned fields (status, actors, revision, owner id, received_qty on create) return 422. The multipart upload parses fields with the strict shared schema in the controller. |
| §4 Data exposure | Responses do not contain `file_key`, prices, or internal ids other than the actor account ids the contract defines (approval actor, surrenderer, receiver). Actor emails appear where the contract defines them (created_by, uploaded_by, approvals, print signatures). Unknown errors return the generic 500 envelope. |
| §5 File upload | The body limit (50 MiB + 1 MiB) applies before parsing. Size, MIME, and magic bytes are checked before S3. The S3 key is `qc-attachments/<owner type>/<owner id>/<uuid>.<detected extension>`, not the file name. The upload runs outside the owner lock; the lock re-checks the owner version and the limit; a failed or replayed metadata write deletes the object. The download uses a presigned URL with an RFC 5987 file name. |
| §6 Queue and worker | Not applicable: Q03–Q12 add no queue or worker. |
| Idempotency and concurrency | Scopes include the server actor id, so a key never replays another actor's result. Replay lookups run before version and balance checks and again after the locks. A concurrent identical request resolves as a replay through the unique (scope, key). Lock order on every path: PO, Incoming, lots, document, number lock, warehouse share lock, item, balances. Stock changes use `lib/stock-ledger.ts` only. |
| Business guards | is_system skips permission keys only; maker-checker, stage order, balances, and versions apply to it (handover.approval.test.ts). Ledger guards roll back the whole transaction (QC-21 tests in incoming.count.test.ts and handover.receive.test.ts). |

## Findings

| ID | Severity | Category | File:line | Finding | Proposed fix |
| --- | --- | --- | --- | --- | --- |
| SEC-QC-01 | Medium | Authorization (maker-checker) | apps/api/src/modules/application/qc/handover/handover.service.ts:554 | The maker-checker guard compares the approver only with `created_by_id`. A user with `qc:handover:write` and `qc:handover:approve-qc` can make a material revision of another user's draft (new quantities or lots, revision + 1) and then approve that revision as the QC stage. The author of the approved revision is then also its checker (spec §10, A7). | In `decide`, read the actor of the current revision from the audit trail: the latest `HANDOVER_REVISED` event with `payload.material = true`, or `HANDOVER_CREATED` for revision 1. Refuse approve and reject by that actor with `QC_APPROVAL_ACTOR_INVALID`. Add a RED test: user B revises user A's draft, B approves QC → 400; user C approves → 200. |
| SEC-QC-02 | Low | Authorization (stale grant on replay) | apps/api/src/modules/application/qc/incoming/incoming.service.ts:514, :583 (and every `replayBeforeTransaction` call in incoming, issue, and handover services) | An identical retry returns the stored result before the Purchase category check. The scope includes the actor id, so only the same actor gets the result of an earlier own request. If the actor lost the category key after the first request, the replay still returns the document (the route permission check still applies). | Run the category check on the replay path too: load the owner suppliers of the replayed aggregate and call `assertPurchaseCategory` (or `assertLotCategories`) before the replay returns. Add a test: create as a LOCAL user, remove the category key, retry → 403. |
| SEC-QC-03 | Low | Defense in depth (cutover bypass) | apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:699-731 | The HTTP receipt entry (`createReceiptWithReplayInfo`) enforces the QC cutover (`QC_RECEIPT_REQUIRED`). The exported legacy writer `createReceipt` still posts a direct GOOD receipt without QC. No route calls it today; Purchase test fixtures (outside this ownership) use it. A future internal caller could bypass QC. | Rename the legacy writer to a name that states its fixture purpose and add an architecture test that forbids an import of it from `src/modules/**` (tests only). Alternatively add an explicit `{ legacyFixture: true }` option that the fixtures pass, and refuse the call without it. |
| SEC-QC-04 | Low | Resource use (upload before owner check) | apps/api/src/modules/application/qc/attachment/attachment.route.ts:26-32; attachment.service.ts:117 | The upload route admits any QC write key, then parses the multipart body (up to 51 MiB), and only then the service checks the key of the owner type. A user with only `qc:issue:write` can make the server buffer large bodies for INCOMING or HANDOVER owners before the 403. | Add a small middleware after the param validation and before `bodyLimit`: map `owner_type` to its write key (and its read key for download) and call the permission check there. Keep the service check as the authority. |
| SEC-QC-05 | Low | Resource abuse (storage) | apps/api/src/modules/application/qc/attachment/attachment.service.ts:96-98, :185-223 | The limit of 30 counts active attachments only. A user with the owner write key can repeat upload and delete without limit; each cycle keeps the object in S3 because the tombstone keeps it (same pattern as SEC-BE-06 of the stock track). | Count tombstones toward a hard cap per owner (for example 90), or add a rate limit on the upload route. Record the S3 retention job that removes objects of tombstoned attachments. |
| SEC-QC-06 | Low | Error handling | apps/api/src/modules/application/warehouse/warehouse.service.ts:279-293 | Q04 lets a QC warehouse go to the trash after its QC documents end. `clean()` then hard-deletes trashed warehouses; a QC Incoming, issue, or handover row references the warehouse with `ON DELETE RESTRICT`, so the delete fails with a raw foreign key error and a 500 instead of a 409. | Before the delete, find trashed warehouses that QC rows (qc_incomings, qc_issues, qc_handovers) reference and return `ConflictError` (409) with their slugs, the same as the outlet reference check. Add a service test. |
| SEC-QC-07 | Low | Availability | apps/api/src/modules/application/qc/internal/qc.shared.ts:110-122 | `nextQcNumbers` takes a transaction advisory lock per prefix and month and keeps it until the transaction ends, so one slow posting delays all QC documents of that prefix and month. The `ORDER BY number DESC` also compares text, so after 99,999 numbers in one month the next number repeats and every create fails with 409. | Allocate numbers from a counter row with `INSERT … ON CONFLICT … RETURNING` (pattern of `purchase_document_sequences`) in a later schema-owned migration, or order by the numeric suffix and set a 6-digit suffix. Record the accepted risk if volume stays low. |
| SEC-QC-08 | Low | Performance (SOP index rule, non-security) | apps/api/src/modules/application/qc/issue/issue.service.ts:259-285; apps/api/src/modules/application/qc/handover/handover.service.ts:291-313 | The issue and handover lists filter and sort by `occurred_on`, and sort by `created_at` without a status filter. `qc_issues` and `qc_handovers` have no index that starts with `occurred_on` or `created_at`. | Add `@@index([occurred_on])` and `@@index([created_at])` on both models in a later migration owned by the schema owner (apps/api/prisma is outside this track after the contract commit). |
| SEC-QC-09 | Low | Information disclosure | apps/api/src/modules/application/qc/incoming/incoming.service.ts:494; qc/issue/issue.service.ts:287-292; qc/handover/handover.service.ts:315-319 | A detail request for a QC document of a Purchase category that the actor cannot read returns 403, and an unknown slug returns 404. The difference shows that the slug exists. Slugs contain random UUIDs, so guessing is not practical. | Return 404 `QC_DOCUMENT_NOT_FOUND` when the category check fails on a detail or print-data read, or accept the risk because the Purchase PO detail uses the same 403 behavior. |

## Out of scope and notes

- The FE track (apps/web) has its own evidence file (Q16R).
- Code review note (not a security finding): a count uses `expected_qty = lot.received_qty`, so "sesuai SJ" means "equal to the quantity received for the lot". The contract says `matches_sj` records actual = SJ; one lot per item with received = SJ gives the same result. The coordinator can confirm the interpretation in Q12R Langkah 4.
- The Q12R Langkah 1 scanner run and review used the committed content at 662be381. The continuation launch changed source files after 662be381 (see Remediation record).

## Coordinator disposition (receiving-code-review, 19 October 2026)

| ID | Decision | Reason and scope for the continuation launch |
|---|---|---|
| SEC-QC-01 | Accept, fix | Spec §10 A7 needs the author of the approved revision to differ from the checker. Read the revision author from the audit trail as proposed. Add the RED test (B revises A's draft, B approves → 400; C approves → 200). Apply the same guard to the RM stage if the RM approver can also author a material revision. |
| SEC-QC-02 | Accept, fix | Cheap and inside the track. Run the category check on every replay path before the stored result returns. Add the 403 retry test. |
| SEC-QC-03 | Accept, fix (arch test only) | Add an architecture test that forbids an import of the legacy `createReceipt` from `src/modules/**` except its own module. Do not rename it; Purchase fixtures outside this track use it. |
| SEC-QC-04 | Accept, fix | Add the owner-type permission middleware before `bodyLimit` for upload, and the read check before download. The service check stays the authority. |
| SEC-QC-05 | Accept risk | Same pattern as the stock track (#136). The S3 retention job is tracked there; add QC attachments to #136. |
| SEC-QC-06 | Accept, fix | Return 409 with the referenced slugs before the hard delete. Add a service test. |
| SEC-QC-07 | Partial | Fix the overflow: order by the numeric suffix (or compare as integer) so numbers never repeat; add a test past 99,999. Accept the lock contention risk for the current volume. |
| SEC-QC-08 | Accept, fix | SOP index rule. Add `@@index([occurred_on])` and `@@index([created_at])` on `QCIssue` and `QCHandover` in a new migration `20261019110000_qc_list_indexes`. The coordinator extends ownership to `apps/api/prisma/schema.prisma` and that migration only. Indexes do not change the shared contract. |
| SEC-QC-09 | Accept risk | Slugs hold random UUIDs, and the Purchase PO detail uses the same 403 behavior. Consistency wins. |
| Note: count `expected_qty` | Accept the interpretation | Receive records the received quantity per SJ, so received = SJ for a lot created from the SJ line. Keep it. The whole-branch review can challenge it. |

## Remediation record (continuation launch, Q12R Langkah 3)

Each fix started with a failing test (RED), then the fix made it pass (GREEN). Logs are in `.superpowers/pipeline/qc/reports/logs/` (gitignored).

| ID | Decision | Commit | Test (file › name) | RED → GREEN |
| --- | --- | --- | --- | --- |
| SEC-QC-01 | Accept, fix | 5869856e | handover.approval.test.ts › "the author of a material revision cannot decide that revision at the QC or the RM stage (SEC-QC-01)"; boundary: "a notes-only revision keeps the revision and its author; that actor can still decide" | RED: the reviser's approveQc resolved. GREEN: 400 QC_APPROVAL_ACTOR_INVALID for the reviser at the QC stage (approve and reject) and the RM stage; another actor approves. |
| SEC-QC-02 | Accept, fix | 73de1001 | incoming.service.test.ts, issue.service.test.ts, handover.service.test.ts › "a retry after the actor lost the category key is refused, not replayed (SEC-QC-02)" | RED: the retry without the category key resolved as a replay (3 fail). GREEN: 403; the same actor with the key still replays. The check covers the replay before the transaction and the replay after a concurrent unique violation. |
| SEC-QC-03 | Accept, fix (arch test only) | a40e7a6d | src/test/arch/receipt-legacy-writer.arch.test.ts › "SEC-QC-03: src/modules/** does not use the legacy createReceipt writer outside its service" | RED: a temporary probe file under src/modules imported createReceipt and the test failed; the probe was deleted. GREEN: 0 offenders. The test allows only receipt.service.ts. |
| SEC-QC-04 | Accept, fix | 3793f8d2 | attachment.routes.test.ts › "upload and download check the key of the owner type before the body limit and the owner lookup (SEC-QC-04)" | RED: an issue writer got 413 for a 52 MiB upload to an INCOMING owner. GREEN: 403 before bodyLimit and before the owner lookup (upload and download); the owner key holder still gets 413 and 404. |
| SEC-QC-05 | Accept risk | — | — | Tracked with the stock track retention job (#136). |
| SEC-QC-06 | Accept, fix | bd457f73 | warehouse.service.test.ts › "clean returns 409 with the slugs of trashed warehouses that QC documents reference (SEC-QC-06)" | RED: raw PrismaClientKnownRequestError from deleteMany. GREEN: ConflictError 409 with the slug; the warehouse stays in the trash. |
| SEC-QC-07 | Partial | 08612e5b | handover.service.test.ts › "document numbers keep increasing past 99,999 in one month (SEC-QC-07)" | RED: 409 STOCK_POSTING_CONFLICT on the number after 99999. GREEN: 100000, then 100001. The lock contention is an accepted risk. |
| SEC-QC-08 | Accept, fix | 77fcf336; 5d0812e8 (migration order test) | src/test/qc/qc.list-indexes.test.ts › "qc_issues and qc_handovers have list indexes on occurred_on and created_at (SEC-QC-08)" | RED: no index found. GREEN after migration 20261019110000_qc_list_indexes on the test slot (prisma migrate deploy with the validated test DATABASE_URL; bunx prisma generate). |
| SEC-QC-09 | Accept risk | — | — | Same 403 behavior as the Purchase PO detail. |

The coordinator extended the ownership to one assertion in `apps/api/src/test/migration/qc-incoming.migration.test.ts`. The QC migration must now sort before the QC list index migration (5d0812e8).

## Re-review result

The automated scan and the BE gate ran again after the fixes. The commands, exit codes, and results are in the continuation report `.superpowers/pipeline/qc/reports/p2-be-cont-report.md`.

- Scanner (track range): `bun scripts/check-security-quality.ts --base b682d580 --head HEAD` reports 0 code findings and no evidence error.
- Scanner (default range `main..HEAD`): 0 code findings. The frontend evidence error comes from the apps/web files of the contract commit ebf5e014. The FE evidence file (Q16R) closes it.
- The Q12R code review found two more defects. Both are fixed with a test: 2e81f0bb (a COUNT correction on a lot with a RECEIVE correction) and 265326e9 (lot changes of one Goods Issue with two conditions of one lot).

## Checkpoint

Outcome: closed. Stopped row: Q12R Langkah 3.
The continuation launch fixed every accepted finding and ran the BE testing gate and backend-code-review.

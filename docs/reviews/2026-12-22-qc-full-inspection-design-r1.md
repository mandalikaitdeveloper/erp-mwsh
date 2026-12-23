# DESIGN review of QC full inspection, round 1

- Reviewed commit: `f29e279b0`
- Reviewer: codex (Codex CLI 0.179.0, Orca worker, detached review worktree), model `gpt-6.3-astra`, effort high (user, 2026-12-22: Codex)
- Author: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run

Verdict: REVISE
Summary: [Certain] DESIGN round 1 at f29e279b0 has open authorization, order integrity, and stock coverage gaps. The numerical splits work as projections under specific preconditions. The current lifecycle and print rules do not support all stated acceptance criteria.

Findings:
- id: F1
  severity: high
  rule: S01, S05, BR9
  path: docs/modules/qc/full-inspection/README.md:43,58-65,81 and ui.md:65,105-107,136-144 and flow.md:31
  evidence: Count writes require count plus category read and receive. COUNT corrections use those same grants, while DECISION corrections require correct plus read. See incoming.count.service.ts:64-72, incoming.service.ts:449-455 and qc/internal/qc.shared.ts:75-79. A count operator can correct a count today. A correct-only actor cannot. Release implies the check keys but does not grant category receive (permission-dependencies.ts:165). The current count entry also gates the follow-up on canCount (incoming-detail.tsx:84-111).
  fix: Split the matrix by operation and correction kind. Preserve receive on count postings and replacements. Expose the release-plus-read move independently of posting access. Cover non-system actors with and without receive, correct and release.
  disposition: accepted. The count and its correction need `receive`. Actors, Elements, and the matrix are split.

- id: F2
  severity: high
  rule: BR8-BR10, S05, S10
  path: docs/modules/qc/full-inspection/api.md:18-22,44-46 and flow.md:27-30
  evidence: While waiting, an ordinary count and an override can both look like RELEASED. After an ordered HOLD of 998, staff can submit 40 × 25, eight opened, without outcome or full_count. The existing path treats that as RELEASED and only checks release for the same quantity (incoming-count-posting.shared.ts:110-130). Quality uses sampling_plan_key to restart and skip the override check (incoming.decision.service.ts:264-273). The same path also requires a deviation reason for an ordinary HOLD release (decision-calculation.ts:167-173).
  fix: Define disjoint cases under the lock for both writes and replacements. Allow the staff exception only for the matching open order and a validated complete result. Apply it to both the permission and release-reason checks. Refuse restarts, mixed result and new-sample fields, and partial recounts. Require release and the reason for a no-result override. Specify responses for result flags without any HOLD. Add direct-request cases and retain ordinary A2 counts.
  disposition: accepted. api.md has one table of disjoint cases. AC25, AB10.

- id: F3
  severity: high
  rule: BR6, D14, S10
  path: docs/modules/qc/full-inspection/README.md:78,119,134,172-176 and api.md:47 and flow.md:60
  evidence: A5 covers destructive tests only. A counted non-DIRECT lot can issue 10 HOLD units from 1,000. With nine defects, staff sort 981 and find zero more. Reversing a manual issue or returning a loan restores 10 HOLD. Final computation now gives 991 GOOD, including ten unsorted units. See goods-issue.shared.ts:25-30,157-159,175-188, issue.service.ts:506-512,546-555,574-580 and decision-calculation.ts:159-165. The existing waiting guard covers outgoing units.
  fix: Specify how all HOLD credits preserve an active sort, including legacy returns and manual reversals. Guard the affected lots under lock or explicitly exclude unsupported cases. Test both transaction orders and correction. Give LOT_DECIDED precedence when final correction must come first. Keep A5 identified as provisional.
  disposition: accepted. A5 covers every credit to the undecided quantity. AB8. A5 stays a default for the user.

- id: F4
  severity: high
  rule: D13, D14, BR9
  path: docs/modules/qc/full-inspection/data.md:13-14,45-47,82-83
  evidence: I4 cannot prove sample ownership with a row CHECK. The existing composite FK proves same lot only (20261216094251_qc_lot_quality/migration.sql:93,125-129). I5 accepts an uncorrected historical ordered HOLD even after a result or override closed it. An order on the other check also satisfies a same-lot-only lookup. A second result can pass that predicate. The count has no result-to-order reference.
  fix: Validate the newest unreversed predecessor of the same check before inserting the result, under the lot lock. Require that exact open order and the correct sample owner. Keep only row-local checks in I4. Specify one active result per order and test wrong sample, wrong check, closed order and repost after correction.
  disposition: accepted. I4 is row-local. I5 checks the newest check of the same kind and the sample owner.

- id: F5
  severity: medium
  rule: D13, S13
  path: docs/modules/qc/full-inspection/data.md:79-84
  evidence: Freezing the order leaves its owner and result headers mutable. Existing frozen guards cover box lines, findings, defects and photos (20261216074827_qc_lot_count/migration.sql:111-117 and 20261216094251_qc_lot_quality/migration.sql:149-155). A zero-delta HOLD count changed to RECHECK with a null BA still satisfies 20261217090100_qc_check_outcome/migration.sql:26-30. I2 would then be false. Setting full_count on an existing RELEASED count skips the I5 insert trigger. Eight opened out of 40 also satisfies I3 and the current minimum CHECK.
  fix: Protect relevant header fields against later changes or revalidate their dependencies. Specify the all-box comparison against summed box lines on both posting paths. Separate service guarantees from database guarantees. A database aggregate check must see the lines inserted after the header (incoming-count-posting.shared.ts:141-168).
  disposition: accepted. I3 compares with the box lines in a deferred trigger. I7 protects the header fields.

- id: F6
  severity: medium
  rule: BR8, BR17, A1, A2, A4
  path: docs/modules/qc/full-inspection/data.md:13-14 and flow.md:5-19,31 and api.md:10,46 and ui.md:107
  evidence: Done → Waiting is unconditional. A reversal alone exposes the ordered HOLD. The web correction always sends count_items and the API posts its replacement in the same transaction (incoming-count.schema.ts:123-133, incoming-count-correction-dialog.tsx:33-40, incoming-count-posting.shared.ts:316-371). A successful full replacement ends Done. The shared diagram also applies a reason and Re to quantity Cek ulang, contrary to A2.
  fix: Show separate transitions for reversal alone, atomic replacement, correction of the source HOLD and correction of a sort after any final reversal. Derive waiting from the committed history. Add criteria for successful replacement, rollback, reopening and the A1 block on both COUNT paths. Restrict the Re guard to quality.
  disposition: accepted. Separate transitions in flow.md. AC26, AC27, AC28.

- id: F7
  severity: medium
  rule: D14, T07, S11
  path: docs/modules/qc/full-inspection/flow.md:26,54-60 and api.md:26,48
  evidence: The move lists an insert, audit and activity only. Locks serialize requests but leave expected versions valid unless a write increments them. If the move wins, Cek lagi can reach the state guard instead of STALE_VERSION. See incoming-lock.shared.ts:52-61,69-83 and qc.shared.ts:412-434. Goods Issue reversal locks Incoming, lots and issue, without a PO lock (issue.service.ts:61,292-299).
  fix: Specify atomic lot and Incoming version increments for a move. Check authorized replay before stale checks, then reread current history under lock. Document each lock path and test both winners for move versus restart, result versus correction and reversal versus sort. Distinguish an identical retry from a competing request.
  disposition: accepted. The move raises both versions. The lock paths and winners are in flow.md.

- id: F8
  severity: high
  rule: S11, T08, H06
  path: docs/modules/qc/full-inspection/api.md:18-26,31,52 and README.md:117,129,194
  evidence: Optional response fields do not preserve request identity. countItemHash explicitly selects fields and also serves COUNT replacements (incoming.count.service.ts:38-49,62 and incoming.service.ts:442-446). Omitting full_inspection lets a changed ordinary HOLD replay as an order request. Adding false or null defaults changes old hashes. decisionHash serializes the parsed item and photos (incoming.decision.service.ts:185-194). AC21 only reads history. The existing release_reason omission is recorded in final-decision/README.md:537.
  fix: Specify conditional hashing of new inputs when present, preserving old absent keys and legacy reason-bearing hashes. Include check, target, reason and versions in the actor-scoped move hash. Keep new contextual rules after both replay lookups. Cover saved reasonless RECHECK at Re, Cek lagi, counts and replacements, identical concurrent retries and changed-payload 409s.
  disposition: accepted. Conditional hash rules in api.md. AB9.

- id: F9
  severity: high
  rule: BR2, BR6, BR7, BR14, S10
  path: docs/modules/qc/full-inspection/README.md:74,78-79,86,113 and flow.md:25 and ui.md:57,113
  evidence: The blanket no-movement rule conflicts with special-test BR11, BR13, BR14 and BR18. The check posts a Goods Issue per destructive test for every outcome (incoming.decision.service.ts:283-307). For 1,000 counted, three visual defects and one failure in 13 destroyed units, HOLD is 987 and the sort base is 984. Subtracting that failure again gives 983. AC17 only covers refusal. The move row specifies a reason but omits the warning.
  fix: Exempt existing destructive postings from BR2. Define the base with startDecisionQuantities and rejectDefects, including non-destructive issues once. Add a successful destructive case with one posting, BA quantity, warning and reason on both entry paths. Moving or saving the result must never post the test again.
  disposition: accepted. BR2 exempts the Goods Issue of destructive tests. AC24 holds the numbers.

- id: F10
  severity: medium
  rule: BR11, BR12, BR17
  path: docs/modules/qc/full-inspection/README.md:93,103-111,117-118 and flow.md:42-49 and ui.md:79,125
  evidence: The splits 900/100, 991/9 and 830/170 work as projections with 1,000 still undecided before defects. AC10 correctly gives a shortage of five. RELEASED stores 0/0 and no posting (20261217090100_qc_check_outcome/migration.sql:33-42). AC7 closes the HOLD but leaves quality_status null until DECIDED (decision-calculation.ts:220-224). The print menu requires RELEASE or an open HOLD (lot-documents-menu.tsx:38-45,69). AC15 therefore has no report action at AC7. AC14 shows a different badge without a supplier batch (incoming-lot-work.tsx:33-36).
  fix: Set the finished count to 1,000, the batch present and other movements to zero. Distinguish preview, saved check and final posting with zero final samples. Place the report assertion after final release or specify an earlier preview. Name the printable documents in the legacy AC21 fixture. Show the completed count before the sequence saves the sort.
  disposition: accepted. AC7, AC9, AC14, AC15, AC21, and AC22 name their preconditions and moment.

- id: F11
  severity: medium
  rule: BR12, BR13, BR17
  path: docs/modules/qc/full-inspection/README.md:84-85,89 and data.md:49 and ui.md:124
  evidence: at_check freezes only the action. The print reads the current supplier batch (prints/lot-document.ts:25) and excludes reversed destructive issues (prints/ba-hold-print.ts:52-54,74-86). Reversing the 13-unit issue before sorting removes a line from the saved BA on reprint. A batch edit before finalization also changes the text.
  fix: Define the immutable BA content and its historical source. Preserve the original claim and identity values where promised. Document intentional live fields and cancellation marks. Compare reprints after a move, batch edit and pre-result reversal.
  disposition: accepted in part. Accepted in part. The live supplier batch and the reversed Goods Issue are the behavior of every BA today (`lot-document.ts`, `ba-hold-print.ts`), and a new BA content model is a non-goal. BR12 now claims only what this change freezes. A7 shows it to the user.

- id: F12
  severity: medium
  rule: BR4, BR13, A3
  path: docs/modules/qc/full-inspection/README.md:76,169 and ui.md:55,65,113 and api.md:49 and flow.md:26
  evidence: The initial choice excludes no-plan and reused-sample checks. The move only references full coverage. An older held remainder can reference another decision instead of owning a sample (decision-calculation.ts:101-108). The move card also omits the KG cap. Separate tests consume distinct samples (special-test BR13, BR21). The design does not say whether their combined coverage or visual coverage determines BR4.
  fix: Define one eligibility predicate for creation, move, UI and server. State how to evaluate stored plans, inherited samples, combined coverage, already opened boxes and KG above 500. Test ineligible existing HOLDs and an eligible ordinary HOLD.
  disposition: accepted. One test in BR4 for the choice and the move. AC29.

- id: F13
  severity: medium
  rule: BR6, A1, D13
  path: docs/modules/qc/full-inspection/README.md:78,166-167 and data.md:82 and ui.md:93-97
  evidence: A1 permits ordering before count. If the sample found nine defects and the subsequent count leaves nine units, startDecisionQuantities clamps the sortable remainder to zero (decision-calculation.ts:159-165). BR6 requires zero and I4 forbids it. A zero count can also conflict with the positive HOLD balance constraint (20261221152205_qc_special_test/migration.sql:147-151).
  fix: Specify the zero-rest response, UI and correction or authorized closure path. Handle a zero balance before posting. Cover both cases after an early choice and after count correction.
  disposition: accepted. A6, AC30, and the refusal in api.md.

- id: F14
  severity: medium
  rule: H06
  path: docs/modules/qc/full-inspection/api.md:31-38,58-59 and data.md:55-57
  evidence: A new enum member on an existing field breaks old parsers. Incoming exposes audit events (incoming-read.shared.ts:99-103,306-312 and incoming.schema.ts:109). Existing clients reject FULL_INSPECTION_ORDERED and LOT_SORTED (enums.ts:146-149 and issue.schema.ts:160,202). parseQCResponse raises 502 on schema failure (qc-response.ts:5-8 and issue/issue.service.ts:29). An old tab also lacks the new recheck_reason input for the promised inline error.
  fix: Record both reader breaks. Specify compatible event exposure or updated readers before activation, including recovery for old tabs and drafts. Check old responses with new readers and new responses with old readers.
  disposition: accepted. Both reader breaks are recorded. API and web ship together, and an old tab reloads.

- id: F15
  severity: low
  rule: BR10, DS-M02
  path: docs/modules/qc/full-inspection/api.md:45,49-50 and ui.md:154-157
  evidence: Existing stateInvalid returns 400 for QC_STATE_INVALID (qc.shared.ts:26 and apps/api/src/lib/errors.ts:19-22). The new contract promises 409. The sort and count form rows list only 422 although both can encounter a stale or invalid state.
  fix: Specify a scoped 409 mapping and dialog-level recovery for each affected form. Preserve existing 400 callers. Distinguish field validation from an unavailable action.
  disposition: accepted. The codes keep their status of today (400). The forms map 400 and 409.

- id: F16
  severity: low
  rule: discovery §5
  path: docs/modules/qc/full-inspection/README.md:21,27-46,198-200
  evidence: The code findings use basenames or unanchored runs. Examples include box coverage (count-calculation.ts:79-90,233-240) and restart authorization (incoming.decision.service.ts:264-270). Scope says one migration despite data.md:59 requiring an earlier enum migration. It omits Goods Issue changes described in ui.md:6,128-132. Open questions says none although line 176 marks A5 provisional.
  fix: Supply path and line references, identify affected callers and migrations, and keep the A5 status consistent.
  disposition: accepted in part. Scope, migrations, and the A5 status are corrected. The findings keep symbol names, because the build runs on another base.

- id: F17
  severity: medium
  rule: BR14-BR16, D13, S22
  path: docs/modules/qc/full-inspection/data.md:79,84 and api.md:20,24 and ui.md:56-59,113-114
  evidence: A new sample after a plain HOLD can itself end RECHECK. It then needs both recheck_reason for Cek lagi and deviation_reason for Cek ulang. A nonblank-if-present CHECK on the former cannot require it based on the predecessor. The current service drops deviation_reason unless needsDeviationReason returns true. That predicate excludes RECHECK and a recommended first HOLD even at destructive Re (decision-calculation.ts:167-173, incoming.decision.service.ts:298-300). The move and recheck text fields also lack stated limits.
  fix: Map each reason to its own storage and history field. Require deviation_reason for new RECHECK rows with an explicit non-null, nonblank NOT VALID check. Validate the restart reason against locked history after replay. Preserve mandatory destructive reasons even on recommended HOLD. Reuse the bounded NUL-safe reason schema and cover both reasons in one request.
  disposition: accepted. Limits, storage, and I6 are explicit. AC31.

Coverage: DESIGN only, f29e279b0, Claude Code author, round 1. Checked AGENTS.md, CLAUDE.md, product context, prompt-review requirements 1–6, discovery §5, backend and frontend rules, auth, review and security checklists, design and testing conventions. Reviewed all five full-inspection documents, BR1–BR17, AC1–AC23, AB1–AB8, A1–A5, SOP decisions, screens, consumers, contracts, I1–I6 and flows. Compared final-decision and special-test READMEs.
Checked packages/shared/src/qc/incoming/{decision-calculation,final-decision-calculation,count-calculation,incoming-decision.schema,incoming-count.schema,incoming.schema}.ts, issue schema, enums and permission dependencies. Checked apps/api/src/modules/application/qc/incoming services, routes and internals for locking, history, posting, corrections, replay, read and final decisions. Checked qc/internal/{qc.shared,goods-issue.shared}.ts, qc/issue/issue.service.ts, Purchasing follow-up and apps/api/prisma/migrations count, decision, outcome and special-test constraints and triggers. Checked apps/web/src/features/qc/incoming forms, dialogs, action gates, work steps, history, print menu, BA and reports, response parsing and Goods Issue client. Compared relevant count permissions and BA paths on the local origin/staging ref. Short code references above use these directories.

### Coverage (owasp.md)
- Idempotency: found F7–F8, legacy hashes, payload changes and concurrency.
- Race conditions: found F3–F7, lock order, versions, corrections, credits and result ownership.
- N+1: not found in the proposed flow. Checked existing detail includes and batched photo reads. No new per-row fetch is specified.
- A01 Access control / API1 / API5 / API7: found F1–F2. Checked category grants, lot membership and privileged actions. No URL fetch or new tenant boundary.
- A02 Misconfiguration / API8: n/a, no configuration changes.
- A03 Supply chain: n/a, no dependency changes.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: not found in specified operations. Checked strict inputs and existing parameterized lock queries. Reason validation is covered by F17.
- A06 Insecure design / API6: found F2–F4, F6, F9 and F12–F13, bypasses and incomplete state transitions.
- A07 Authentication / API2: not found. Checked existing application authentication and proposed 401 behavior.
- A08 Data integrity: found F3–F11 and F17, constraints, historical evidence, replay and posting.
- A09 Logging and alerting: not found. Checked actor, time, audit event, history and activity requirements for a move.
- A10 Exceptional conditions: found F6–F8 and F13–F15, stale writes, rollback, zero balance and old clients.
- API3 Object properties: found F2 and F17. Checked strict fields, mixed modes and server-owned values.
- API4 Resource consumption: found F12 and F17. Checked KG weight limits, photo limits and reason inputs.
- API9 Inventory: found F14 and F16. Checked route consumers, changed response values and affected modules.
- API10 Third-party APIs: n/a, no new external integration.

Limitations: Read-only static review. No tests, builds, gates, writes or plan review. No runtime verification of future migrations or concurrency. The staging back-merge was outside this snapshot. External standards were not independently audited.

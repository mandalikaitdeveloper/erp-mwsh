# PLAN review r1 — QC supplier batch

- Reviewed SHA: 53ed05651
- Reviewer: codex (Orca worker), model gpt-6.3-astra, effort high
- Author: Claude Code (claude:opus-5.5)
- Orca dispatch: ctx_d4be705f4cd3, run run_eb8cca34a0fd

## Reply

Verdict: REVISE
Summary: [Certain] T4 precedes both implementation tracks through T6, keeps the response additive, and includes both app type checks. The plan assigns two backend files to the wrong positions and omits required UI and fixture paths. Every new AC and abuse ID appears, but several clauses have no executable proof.

Findings:
- id: F1
  severity: high
  rule: Flow §6.2–6.3, L111, L228
  path: docs/plans/2026-12-19-qc-supplier-batch.md:41,44,112–113
  evidence: T4 gives ARC apps/api/src/test/migration/qc-lot-batch-changes.migration.test.ts. The lock excludes apps/api/src/ at docs/ai-development-flow.md:326. T7 gives BE apps/api/src/test/setup.ts, reserved for ARC at docs/team.md:278–291. The migration test falls under BE.
  fix: Keep the schema, migration SQL and shared contract in one lock. Give BE the migration tests in its first database task. Give ARC a separate setup change outside the lock. Sequence both before batch tests, record the fork SHA and correct May write. Prove resetDatabase and cleanupQcRows both clear frozen history before deleting lots.

- id: F2
  severity: medium
  rule: L148, I14
  path: docs/plans/2026-12-19-qc-supplier-batch.md:41,113
  evidence: apps/api/src/test/migration/qc-lot-quality.migration.test.ts:349–352 has no owner. It asserts exactly five tables using qc_inspection_lines_frozen_guard. Reusing the I6 function for I14 adds a sixth table. See docs/modules/qc/final-decision/data.md:41 and apps/api/prisma/migrations/20261217100000_qc_lot_box_lines/migration.sql:24–27. The constraint query at lines 345–348 filters by known names.
  fix: Specify the trigger function. For reuse, assign that test to BE and include qc_lot_batch_changes in the exact list. For a separate function, document why the assertion stays valid and test the new binding.

- id: F3
  severity: high
  rule: BR43, AC53, AC54, AC59, FS12, L103
  path: docs/plans/2026-12-19-qc-supplier-batch.md:49–51,97–99
  evidence: T14 targets decision-hold-panel.tsx. Under apps/web/src/features/qc/incoming/, components/incoming-decision-dialog.tsx:126–135 renders the lot form separately. components/incoming-decision-lot.tsx:118–131 controls rejection. use.incoming-decision-form.ts:242–283 submits a restored REJECT_LOT and reloads on 409. Both files are absent from T14. components/incoming-final-dialog.tsx:114–132 also reloads on 409. Classifying 422 alone does not implement ui.md:206–209.
  fix: Add the lot option and form hook paths. Test disabled rejection, a restored draft, usable recheck and Release, Enter, both multi-lot buttons and switching lots. For both commands test a server 422 that preserves entries, reloads, names the lot and Ubah Terima Fisik, and leaves other writes usable. Include hook logic and rendered UI tests.

- id: F4
  severity: medium
  rule: BR41, AC51, L103, L230
  path: docs/plans/2026-12-19-qc-supplier-batch.md:50,95–96
  evidence: Under apps/web/src/features/qc/incoming/components/, incoming-lots.tsx:75 delegates the cell. incoming-lot-quantities.tsx:17–31,70–71 owns private LotPlace and omits absent batches. receive-item.tsx:92,144 and receive-documents.tsx:16,68 expose form-bound components. N8 assumes reusable read parts. T13 lists none of these three source files.
  fix: List the cell and any extraction paths in T13. Specify safe reuse for file preview and per-lot location. List incoming-detail.test.tsx if adding the page assertions there. Test open missing text, closed status, absent item, location and the read-only receipt.

- id: F5
  severity: medium
  rule: L167, L174, L121
  path: docs/plans/2026-12-19-qc-supplier-batch.md:46,51,80–87
  evidence: N6 misses actual seed paths. Under apps/api/src/test/qc/incoming/, incoming.final-decision.test.ts:42,77 and incoming.decision-lot.fixture.ts:14–16 reach incoming.sampling-plan.fixture.ts:147–169 without a batch. purchase/po/reject-followup.fixture.ts:53 uses incoming.coverage.fixture.ts:92–99. incoming.decision-view.test.ts:45,57 calls finish. incoming.count-outcome.test.ts:35–41,209–222 has a local receipt whose expected error can be masked. apps/web/src/test/qc/incoming/incoming-lot-drafts.test.tsx:28,43 submits through decision.fixtures.ts:43. These have folder owners but lack specific task disposition.
  fix: Correct the caller inventory and assign actual seed changes to T9 and T14. Preserve explicit missing-batch cases. Supply distinct values per sibling for positive and unrelated error paths. Identify read-only callers separately and check the original error expectations.

- id: F6
  severity: medium
  rule: L167, ADR 0019
  path: docs/plans/2026-12-19-qc-supplier-batch.md:81–86,113
  evidence: apps/api/src/test/golden/lot-decision.golden.test.ts:19–24 calls summarizeFinalDecision. lot-decision.json:1444 is calculation input. Neither posts a decision. Editing the golden data as N6 directs invokes the change controls in scripts/check-golden.ts:40–42 without a calculation change.
  fix: Remove the golden edit and write grant. Retain the regression run.

- id: F7
  severity: medium
  rule: L471, L483, D13, S17, S22
  path: docs/plans/2026-12-19-qc-supplier-batch.md:41,63–74
  evidence: T4 says only new shared cases fail first. packages/shared/src/qc/incoming/incoming.schema.ts:226 already allows omission. The guard at line 43 is absent there. T4 names index, history CHECK and frozen trigger without separate I12–I14 cases. It deploys before the claimed first failure. data.md:78–83 requires rejecting invalid existing data and preserving valid rows.
  fix: Name RED cases for optional receipt, trimming and NUL on both writes, expected null versus omission, 100/101, duplicate slugs, 0/1/200/201 lines, legacy responses and hold_qty boundaries. Add scratch-schema upgrade cases for valid, duplicate and malformed old rows. Test same versus different items, multiple NULLs, both history columns, equal values, UPDATE and DELETE. Specify the failing phase and inline test DATABASE_URL for Prisma deploy and status per §6.4.

- id: F8
  severity: medium
  rule: I12, D13, L227
  path: docs/plans/2026-12-19-qc-supplier-batch.md:68–69,88–94
  evidence: N2 specifies bare @@unique([incoming_item_id, supplier_batch]). Its default name includes incoming_item_id. data.md:39 and flow.md:101 require qc_lots_item_supplier_batch_key. N7 depends on identifying this exact index.
  fix: Specify the Prisma map and SQL index name explicitly. Test both driver shapes against the actual index, a slug collision that propagates and an audit-key race that replays.

- id: F9
  severity: medium
  rule: AB16, AB19, AB22, H02, S05, S06, T02, T11
  path: docs/plans/2026-12-19-qc-supplier-batch.md:44–45
  evidence: T7 claims AB16 and AC52 before T8 registers the route. apps/api/src/lib/validator.ts:7–17 produces the HTTP validation rejection. A service call cannot prove strict JSON rejection or field paths. T8 groups the 403 and body cases.
  fix: Add T8 request cases for each hidden quantity, box, item and Surat Jalan field, including unexpected top-level and nested keys. Assert 422 field details for invalid batches, 413 before parsing above 2 MiB, and unchanged state. Separate missing route permission, category read and receive, replay authorization, allowed non-system actor, and foreign lot 404.

- id: F10
  severity: medium
  rule: L475, D12, D14, T07, T08, S11
  path: docs/plans/2026-12-19-qc-supplier-batch.md:44,46,75–79
  evidence: T7 mentions held locks for edits and replay. T9 has no edit versus final decision or REJECT_LOT contention case. flow.md:110–113 requires the waiting command to see the committed result without a version bump. api.md:103–104 also requires same-key changed-body conflict.
  fix: Test both lock orders for both decisions. A waiting decision sees the new batch. A waiting edit sees closure and adds no history. Separate same-lot stale and sibling duplicate races. Verify identical concurrent replay, changed expected value or batch with the same key, different path and different actor. Assert exact effects, versions, stock, history and audit counts.

- id: F11
  severity: medium
  rule: BR45, L473, L481, D09, T09
  path: docs/plans/2026-12-19-qc-supplier-batch.md:46,100–102
  evidence: One lot with 21 rows returning 20 can pass a global limit, wrong subset or wrong order. N10 stops at descending order. api.md:19 requires the newest 20 per lot displayed oldest first. flow.md:95–100 requires fixed write cost up to 200 lines.
  fix: Verify exact identities and ascending display for two lots with more than 20 changes each. Include tied times and opposing ID order. Preserve null-source timeline events and old stored answers. Use apps/api/src/test/fixtures/statements.ts:5 to compare small and large GET and PATCH inputs, including one history read.

- id: F12
  severity: medium
  rule: FS10, FS12, FQ07, FQ08
  path: docs/plans/2026-12-19-qc-supplier-batch.md:49–50,97–99
  evidence: One key per dialog and four refusal codes omit uncertain outcomes. apps/web/src/features/qc/use.qc-command.ts:28–43 and incoming/components/incoming-detail.tsx:353–363 show the persistent attempt pattern. incoming/incoming.service.ts:23–24 does not supply the lost-answer and identity options for the new call.
  fix: Specify opt-in and page ownership. Test loss, close, read-only reopen, same-key and same-body replay, unresolved 429 and generic 422, identity change including offline wait, and success with failed refresh. Verify new keys after confirmed changes and reset after success.

- id: F13
  severity: medium
  rule: L007, L217, L268, L471, FF06
  path: docs/plans/2026-12-19-qc-supplier-batch.md:44–46,49–52,56–57
  evidence: README.md:285–293 and ui.md:58–61,115–122 have multiple independent clauses. T13 names AC numbers and two messages. T14 omits AC54 and AC58 rendered proof. T15 inspection and one QA case per AC cannot catch individual omissions.
  fix: Map each clause to a named case. Cover AC51 files, Surat Jalan, 40 boxes of 25, 1.000 Pcs, only batch editable and denied visibility. Cover AC52 exact 101 and clearing messages, B-2412 success, no opt-out, untouched blanks, changed-only payload, original expected value and remapped second-row errors. Test disabled unchanged save and dirty cancellation. Cover AC55 initial dash, old to new, account, time and no reason. Cover AC56 both closures, badges, hidden action, unchanged 400, partial and reopened lots. Cover AC57 duplicate including closed siblings, swap with exactly two histories and skipped unchanged lines. Prove AC53/59 direct 422, zero stock and success after filling. Add AC54 mixed-lot UI and AC58 rendered Penyerahan B-2412 after a positive Good transfer.

- id: F14
  severity: medium
  rule: feature-plan Checklist, flow §7
  path: docs/plans/2026-12-19-qc-supplier-batch.md:56–57,134
  evidence: docs/modules/qc/final-decision/README.md:295 specifies black box AC1–AC59 and white box BR1–BR47. T19 and T20 cover only AC51–AC59 and BR41–BR47. Execution Context gives only a pathname. Both rows depend directly on T18, with branch approval mentioned only in T20.
  fix: Copy the approved QA scope into Execution Context and both report tasks. Keep AB16–AB22. Require the full baseline and branch CODE approval before QA report execution per docs/team.md:298–301.

- id: F15
  severity: medium
  rule: L477, L228, feature-plan steps 9–10
  path: docs/plans/2026-12-19-qc-supplier-batch.md:41–43,47–48,52–54,112–116
  evidence: T17 first assigns the PRD after both merges. docs/team.md:298–304 requires ARC to update Status and Next at each hand-off and merge. T11 and T16 assume merges without ARC write rows. Both security evidence paths appear only in Verification, outside BE and FE May write. The ledger is listed under both docs and qa.
  fix: Preserve the recorded waiver. Assign ARC the approval record, contract-locked transition, each merge and its ledger and PRD updates, including built after the last merge. Give each security file one explicit writer. Define one ledger owner with serialized position entries.

- id: F16
  severity: low
  rule: L227, L229
  path: docs/plans/2026-12-19-qc-supplier-batch.md:63–106
  evidence: N1–N9 lead with proposed behavior or incomplete references. N1 cites line 42 instead of 43. N10 describes a filter absent at internal/incoming-read.shared.ts:89–92. N9 defers callers. Under apps/web/src/, callers are features/qc/incoming/use.incoming-decision-recovery.ts:51 and test/qc/incoming/{decision.render.tsx:26,incoming-decision-dialog.test.tsx:61,incoming-detail-decision.test.tsx:34,use.incoming-decide.test.tsx:116,215,233}. Under API QC incoming, settleMutation callers are incoming.count.service.ts:69, incoming.decision.service.ts:172, incoming.final-decision.service.ts:84, incoming.receive.service.ts:153, incoming.service.ts:221,293,360,419 and test fixture incoming.split-decision.fixture.ts:42.
  fix: Start each affected note with current path and line, then the task delta. Include these callers and receive consumers internal/incoming-receive.shared.ts:6–19, components/incoming-receive-dialog.tsx:32–35, incoming-forms.ts:141 and incoming.service.ts:55. Record unchanged callers explicitly. N11 matches the reset sites.

- id: F17
  severity: low
  rule: feature-plan Task rules, backend and frontend rule catalogs
  path: docs/plans/2026-12-19-qc-supplier-batch.md:41,44–46,49–51,54
  evidence: T7 plans transactional raw writes without D03/D04. T8 omits JSON, param, response and body-limit rules. T12 omits outcome tests. T14 changes form behavior with only UI and testing skills. T17 verifies only PATCH although api.md:17–19 changes GET and both decision endpoints.
  fix: Add backend-testing and S17/S22 to T4 where applicable. Include backend-auth, D03/D04, S05, T01/T07/T08 for T7, H02/H03/H05, S06, T02/T11 for T8, and backend-database and D14 for T9. Add FS12 and FQ07/FQ08 to T12, frontend-auth and FF06 to T13, frontend-design, frontend-forms and FS12 to T14. Verify the detail history and both 422 responses in Postman.

Coverage: Reviewed 53ed05651, AGENTS.md, CLAUDE.md, flow §§5–7, team ownership, feature-plan skill, template, plan checks, both catalogs, T1–T22, N1–N11, ownership, dependencies, Execution Context and ledger. Checked the December 19 README, SOP, UI, API, data and flow changes for BR41–47, AC51–59 and AB16–22. Traced decision, receive, reset, migration, helper, golden, purchase, web and script callers. The listed web test commands match the logic and UI globs. No new enum narrowing or unowned lot deletion script surfaced. The tracking fixture and isolated migration cleanup do not create history. The release script does not post a decision.
Limitations: Static review only. The worktree lacked a CodeGraph index, so I traced callers with repository searches and file reads. I did not fetch, write files, run tests or run gates.
## Dispositions (author, 2026-12-19)

| Finding | Disposition | Change |
|---|---|---|
| F1 | accepted | The lock holds only schema, migration SQL, and the shared contract (T4). ARC changes `setup.ts` in T6 outside the lock. BE owns the migration tests in T8, before the service tasks; T7 records the Contract and Fork SHA |
| F2 | accepted | N3: I14 reuses `qc_inspection_lines_frozen_guard`; T8 updates the exact list of `qc-lot-quality.migration.test.ts:349-352` |
| F3 | accepted | T16 (final dialog) and T17 (hold follow-up: `incoming-decision-dialog.tsx`, `incoming-decision-lot.tsx`, `use.incoming-decision-form.ts`) with the listed cases, N11 |
| F4 | accepted | T15 lists `incoming-lots.tsx`, `incoming-lot-quantities.tsx`, `receive-documents.tsx`, `incoming-detail.test.tsx`; N13 exports `LotPlace` and `StoredDocuments`, no disabled receive form |
| F5 | accepted | N8 names the real seeds (`seedPlanIncoming`, `receivePhysical`, the count-outcome receipt) with distinct batches and explicit NULL cases; web fixtures in T15–T17 |
| F6 | accepted | No golden edit and no golden write grant; regression run only |
| F7 | accepted | T4 and N1/N4 name the RED cases; T8 names the migration cases and the failing phase (before deploy on the track test database); inline `DATABASE_URL` per flow §6.4 |
| F8 | accepted | N2: `map: "qc_lots_item_supplier_batch_key"`; T9 tests both driver shapes on it |
| F9 | accepted | T10 lists each HTTP case: hidden fields, field details, 413, the separate permission cases, replay authorization, foreign lot |
| F10 | accepted | T9 and T11 list the races in both orders with exact effects |
| F11 | accepted | T11: two lots above 20 changes, ties, opposing ids, NULL-source events, old stored answers, statement counts |
| F12 | accepted | N12: page-owned `useQCCommand`; T14 lists the outcome cases |
| F13 | accepted | New "AC map" with one row per clause and its task and test |
| F14 | accepted | QA scope AC1–AC59, BR1–BR47, AB16–AB22 in Execution Context, T24, T25; QA tasks run after the full gate baseline and the CODE branch approval |
| F15 | accepted | T7 (contract-locked), T20 and T21 (merges with ledger and PRD, `built` after the last), one writer per security file, one ledger writer |
| F16 | accepted | Notes start with the present code and lines; callers of `settleMutation`, `useIncomingDecide`, and the receive field listed |
| F17 | accepted | Rules and skills added to T4, T9, T10, T11, T14–T17; T22 Postman covers the GET and both 422 responses |

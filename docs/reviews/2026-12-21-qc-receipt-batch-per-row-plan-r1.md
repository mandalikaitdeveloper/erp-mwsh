# PLAN review r1 — QC batch per box line and internal batch number

- Reviewed commit: `914da9e9f`
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-5)
- Review worktree `git status --short`: empty before and after

## Reply

Verdict: REVISE
Summary: [Certain] The contract hand-off and the receive-versus-PATCH test cannot pass in the planned order. N2 can reject a valid supplier batch, and T18 misses the component that renders batch history. The DESIGN r3 F9 wording is corrected, but the same-PO race and failed refresh still need verification.

Findings:
- id: F1
  severity: high
  rule: L115, H06, flow §6.2 step 4
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:46
  evidence: T4 requires green app type checks. N2 and T4 allow a PATCH line without supplier_batch. incoming.supplier-batch.service.ts:40,137,171,178 takes the schema output and needs a string for new_value and pairKey. incoming-supplier-batch-form.schema.ts:19,27,42 extends the line, omits from the request and copies sent.supplier_batch into a required string. A union also loses the object extension method. The first tasks T8 and T15 cannot edit those callers. T11 and T17 come too late.
  fix: Keep an extendable form base and plan the widened command explicitly. List the affected callers and allowed diagnostics in T7. Make each track fix them first with a green app type check, or stage compatible exports until both tracks migrate.
- id: F2
  severity: high
  rule: T07, L268, feature-plan Task rules 1–3
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:49
  evidence: T9 requires a receive racing a batch change for the same internal number. Only T11 implements that PATCH writer, and T11 depends on T10, which depends on T9. The current PATCH writes line.supplier_batch only (incoming.supplier-batch.service.ts:123–138). The suggestion GET also arrives after T9.
  fix: Keep the two-receive race in T9. Run the mixed race in T11 or a later task with its test file listed. For each race assert one winner, the exact losing code, rollback and a fresh GET returning SJ-2612-IMP-002.
- id: F3
  severity: medium
  rule: BR54, BR56, H02
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:111
  evidence: N2 uses the item slug plus a NUL separator and #internal for the mark. The existing key uses that separator followed by the supplier text (incoming.schema.ts:286). QCSupplierBatchSchema at lines 50–52 accepts #internal. A real #internal batch and a marked SJ-2612-IMP-001 line of the same item therefore collide.
  fix: Encode the row kind separately from the batch text for all keys. Test that the pair produces two lots and that repeated marked rows still fail.
- id: F4
  severity: medium
  rule: L121, feature-plan Task rules 1 and 3
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:55
  evidence: N7 moves supplier_batch from ReceiveRow to each box in T15. T15 requires web typecheck before T16. receive-item.tsx:63,144 still constructs the old row and registers rows.N.supplier_batch. incoming-receive-dialog.tsx:61–62,90–95,212–220 still expects the old row and wireRows. Neither component is in T15.
  fix: Stage the new grouping helper additively. Switch the form types, helper callers and error mapper together in T16, or move the necessary caller edits into T15.
- id: F5
  severity: medium
  rule: BR60, BR62, L103, L217
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:58
  evidence: incoming-history-row.tsx:20 renders generic children. The batch changes are separate list items in incoming-count-history.tsx:68–72, called by incoming-lots.tsx:36. T18 cannot edit that file. The AC map assigns AC84 and AC86 history to T17, which tests the dialog.
  fix: Give T18 incoming-count-history.tsx. Map both history clauses to incoming-detail.test.tsx in T18. Assert the actual before and after text with the mark on the correct side.
- id: F6
  severity: medium
  rule: BR60, FS03, L217
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:58
  evidence: T18 requires each named print to show the marked batch. lot-label-print.ts:7–18 prints only status, date, item and lot code. The batch-bearing prints in count-report-print.ts:57,69 and ba-hold-print.ts:46 use the changed helper, but their suites are absent. FS05 covers VITE secrets.
  fix: Keep Label QC unchanged. Add count-report-print.test.ts and ba-hold-print.test.ts to Files and test:logic. Cover the count report, both BA forms, supplier text and escaped internal text under FS03. Include frontend-design before frontend-ui for the changed screens.
- id: F7
  severity: medium
  rule: H06, BR60
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:52
  evidence: T12 says “Penyerahan detail and lots give supplier_batch_internal”. N2:115–116 and api.md:29 explicitly leave GET /qc/penyerahan/lots unchanged. The projections are distinct (penyerahan.service.ts:127 and :241,275).
  fix: Restrict the assertion to GET /qc/penyerahan/:slug items[].lot.supplier_batch_internal. Preserve the list projection and specify that separately.
- id: F8
  severity: medium
  rule: AB28, D12, T07, T11
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:49
  evidence: AB28 at README.md:500 requires two receipts on one PO with the same expected_po_version. T9 names two POs and the mixed race only. N3 allows any point after replay and before nextQcNumbers, including before the version check at incoming.receive.service.ts:163 or after the first write at :166. T16 simulates the 409 but cannot prove server precedence.
  fix: Place the number check after both version checks and before shipment writes or number sequences. Add a same-PO parallel test with the same number and version. Assert one success and one 409 STALE_VERSION with no second receipt or stock.
- id: F9
  severity: medium
  rule: AB28, L472, ui.md:133
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:56
  evidence: The revised UI requires retained entries on a sure 409. Acknowledgement releases the slot (use-command-outcome.ts:318). incoming-detail.tsx:365,400–407 then has no pending receive recovery. A temporary detail failure makes showDetail false (use.incoming-decision-recovery.ts:93–101) and unmounts the form. T16 covers only a successful reload.
  fix: Keep recovery active until a successful refresh or explicit close. Include the page owner in Files if needed. Test 409, temporary 503, retry and success with the entries and files intact. Block stale sends and preserve terminal 403/404 hiding.
- id: F10
  severity: medium
  rule: L007, L217, L268
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:76
  evidence: AC76 and AC77 map only to logic/API despite the rendered totals and lot count in ui.md:131. AC79 maps only to the API. AC81:87 drops the next suggestion and the mixed race. AC87:96 combines two invalid bodies and omits “nothing is saved”. AC88:97 combines 102 refused and 100 sent. T15 only names 101 and T16 only names the alert.
  fix: Split the distinct clauses into named cases in the corresponding Verifications. Add rendered quantities and lot counts, the exact LOCAL month change, and the losing suggestion in both dialogs. Assert both AC87 paths and zero writes. Assert zero requests at 102 and one at 100. Keep 101 as an extra boundary.
- id: F11
  severity: medium
  rule: BR61, T01, FF06, L268
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:57
  evidence: T17 tests the two lot-level duplicate paths only. api.md:182–188 and ui.md:186 also require a root internal_batch_number error when a first number matches a closed lot. T10 tests a received Incoming with a stored number but omits the received Incoming without a number. T11 omits the missing first number, a number without a marked line and the already-marked no-op (api.md:175–180).
  fix: Add the root field message with the lot code to T17. Verify the no-query GET uses the stored receipt month before PATCH. Require supplier_batch_absent even when the number exists, omitting only the root number then. Add separate PATCH tests for both 422s and QC_SUPPLIER_BATCH_UNCHANGED with zero changes.
- id: F12
  severity: medium
  rule: FQ01, FQ07, FS12, BR57–BR59
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:55
  evidence: T15 names a hook test but specifies only one dated service call. An old date response can arrive after the new one or after manual entry. The PATCH dialog calls without a date. use.incoming.ts:95–116 and use.incoming-supplier-batch.ts:15–21 also require explicit post-replay codes. A first-send 400 test cannot show that a rejected resend unlocks the form.
  fix: Verify scoped query keys, enabled conditions, both GET shapes, late results, manual edits and a forced fresh read after TAKEN. Test a lost reply followed by TAKEN on both commands and FIXED on PATCH. Assert the exact grouped multipart payload excludes display-only state and a generic 422 resend stays uncertain.
- id: F13
  severity: medium
  rule: flow §6.2 step 4, §6.3, L228
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:137
  evidence: T4 omits bun run check:parity before the lock. T4 and T7 list PRD and plan writes outside the contract worker's paths. The docs row grants all docs/reviews/ including the two security files granted to BE and FE. QA has no separate track row.
  fix: Run parity before the lock SHA. Specify that ARC as plan owner stages the PRD status in the lock commit and writes the SHA metadata. Split QA from docs. Exclude the BE and FE security records from other grants and keep self-review rows with each holder.
- id: F14
  severity: medium
  rule: docs/team.md Hand-offs, flow §6.1
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:61
  evidence: T21 depends only on T7, so the task graph marks a merge ready before either reviewed track exists. T14 and T20 hand off local branches. Team mode requires track PRs (docs/team.md:93–94,299,345), while the recorded user choice is stop before push.
  fix: Model each merge after its approved hand-off, or depend on both hand-offs for integration. Record the local-only exception to the track PR rule for approval or stop at the push boundary. Do not infer permission to push.
- id: F15
  severity: low
  rule: feature-design step 6, feature-plan steps 7 and 9
  path: docs/prd/README.md:128
  evidence: The change remains ready with Next SA after the recorded SA hand-off and approved DESIGN. T6 searches for “2026-12-21 (batch per box line”. data.md:3 uses “internal batch number” and flow.md:119 uses a different heading. That command cannot verify every planned status.
  fix: Set designed with Next ARC now and Next USER at the start bundle. Verify the actual plan link in each changed document after approval.
- id: F16
  severity: low
  rule: L227, feature-plan Files
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:103
  evidence: N1 omits schema line numbers and attributes SET search_path to 20261219090000_qc_lot_batch_changes. Its functions at migration.sql:76–82,90–96 have no such clause. N4:121 cites the item hash only and prisma-errors.ts:51 is the driver extractor. N7:129 points to :15 and :136. T8 names a nonexistent migration test without marking it new.
  fix: Cite schema.prisma:3297,3403,3472–3478, incoming.receive.service.ts:137–145 for the root hash, prisma-errors.ts:90–98 for both driver shapes and incoming-forms.ts:14,139. Specify search_path separately and ensure the trigger reads the scratch schema in T8. Label the new test. Cover the I17 text CHECK and I19 refusal to clear a set number.
- id: F17
  severity: low
  rule: flow §7
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:166
  evidence: The ledger replaces Commit in → out and Command with a row number. Future task and verification rows have no dedicated place for the required commit pair and command.
  fix: Restore the §7 ledger columns and retain the existing evidence.
- id: F18
  severity: low
  rule: FF03
  path: docs/plans/2026-12-21-qc-receipt-batch-per-row.md:130
  evidence: N7 calls the form field no_batch even though the request names the same choice supplier_batch_absent. The frontend rule catalog at line 91 requires matching names.
  fix: Use supplier_batch_absent on the form line and omit the unchecked value at the wire boundary.

Coverage: Reviewed 914da9e9f, the full 173-line plan, the supplied DESIGN r3 delta, BR54–BR62, AC75–AC88, AB27–AB31, regression scope and the dated UI, API, data and flow sections. Checked AGENTS.md, CLAUDE.md, flow §§5–7, team ownership and hand-offs, feature-plan and plan-checks. Checked Files paths, N1–N7, schema consumers, locks, replay, category grants, query counts, dialogs, prints, package scripts and Vitest filters. All 23 explicit test path arguments match their intended runner. Every task has an owner, skill or permitted placeholder, and Verification. FE starts after the contract hand-off.
Limitations: Static PLAN review only. No tests, gates or writes. Caller diagnostics are inferred from the proposed types and current code. This worktree has no CodeGraph index.

## Dispositions (author, 2026-12-21)

All 18 findings accepted.

- F1: N2 keeps `QCSupplierBatchLotInputSchema` a strict object (extendable) and names the callers with their lines. T4 accepts errors
  only there; T7 records the list; T29 (new, first `be` task) and T15 (first `fe` task) fix them with a green type check.
- F2: the receive vs batch change race moves to T12; T9 keeps the two-receive race and the same-PO race.
- F3: the duplicate key encodes the row kind apart from the text (`JSON.stringify([slug, kind, text])`); T4 tests the `#internal` pair.
- F4: T15 adds the new receive helpers additively; T16 switches the components and removes the old helpers.
- F5: T18 owns `incoming-count-history.tsx`; the history clauses of AC84 and AC86 map to T18 UI.
- F6: Label QC stays unchanged; T18 adds the count report and BA tests, FS03, and `frontend-design`.
- F7: T11 (the read task) asserts only `GET /qc/penyerahan/:slug`; the lot list keeps its fields.
- F8: flow.md places the number check after both version checks and before the shipment write; T9 adds the same-PO race.
- F9: ui.md keeps the dialog open until a fresh read succeeds; T16 owns `incoming-detail.tsx` and tests 409, 503, retry, success.
- F10: the AC map splits each clause; T16 adds the rendered totals, the lot counts, the `LOCAL` date change, AC88 at 102 and 100.
- F11: T17 adds the root field message; T10 the received Incoming without a number; T12 both 422s and the unchanged no-op.
- F12: T15 covers query keys, late answers, manual edits, the forced fresh read, the post-replay codes, and the exact payload.
- F13: T4 runs parity; the ARC session stages the PRD row; QA has its own ownership row; the security files are excluded from docs.
- F14: T21 depends on T14, T22 on T20 and T21. The local merge without track PRs is a start bundle question (Track PR exception).
- F15: the PRD row is `designed`, `Next: ARC`; T6 greps the plan path.
- F16: N1, N4, N7 cite the right lines; T8 sets the scratch `search_path`, is marked new, and adds I17 and the clear-to-NULL case.
- F17: the ledger uses the §7 columns.
- F18: the form line uses `supplier_batch_absent`.

Also: the task IDs T11 (read) and T12 (batch change) swapped, so the AC map and notes use the new IDs.

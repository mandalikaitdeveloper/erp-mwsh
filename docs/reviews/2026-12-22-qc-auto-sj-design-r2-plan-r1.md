# DESIGN review round 2 and PLAN review round 1: QC automatic SJ number

Reviewed commit: `95e4a3494` · Reviewer: Codex CLI, `gpt-6.3-astra`, effort high (Orca) · Date: 2026-12-22

Design verdict: REVISE
Plan verdict: REVISE
Summary: [Certain] The stored mark fixes the legacy collision, and the existing application writers fit the proposed update order. The database still permits a marked row without a receipt, and conflict recovery leaves two cases unresolved. The plan misses the multipart parser, contract callers and prerequisites for replay verification.
Findings:
- id: D1
  severity: medium
  rule: D13, I22, I23
  path: docs/modules/qc/final-decision/data.md:54-55
  evidence: A waiting row can commit matching internal and SJ numbers, a date and a true mark with no receipt. The CHECK passes. The update trigger permits waiting writes and never checks inserts. The existing receipt-order CHECK permits this state (20261019090000_qc_incoming/migration.sql:864-869). The real receive writes SJ data at incoming.receive.service.ts:240 and the receipt at :403 in one transaction.
  fix: Require a receipt for a committed mark. Set the mark with the receipt transition or use a deferred guard on the final row. Test a marked waiting row, a successful receive and cancellation after a full correction.
  disposition: accepted, fixed in the next commit
- id: D2
  severity: medium
  rule: D12, AB18, AC101
  path: docs/modules/qc/final-decision/ui.md:245
  evidence: The new 409 rule keeps every editable entry. A user edits batch B1 to B2 while another saves B3 on that open lot. Keeping expected B1 causes another 409. Silently changing it to B3 permits overwriting an unseen edit. The existing reload shows B3 (incoming-batch-dialog.test.tsx:340-355). The API requires the value shown to the user (api.md:106-107).
  fix: Preserve unaffected entries and the eligible SJ draft. Show the conflicting stored batch and require a new edit or explicit resolution before resending. Specify the expected value and cover the combined request.
  disposition: accepted, fixed in the next commit
- id: D3
  severity: medium
  rule: BR68, AC99, I23
  path: docs/modules/qc/final-decision/ui.md:245
  evidence: After QC_STATE_INVALID, the open dialog derives SJ editability from the mark alone. A full correction during editing leaves the mark true and sets CANCELLED (incoming-receive-correction.shared.ts:91-94, qc.shared.ts:401-405). The opener disappears, but incoming-batch-part.tsx:101-108 keeps the dialog mounted. An SJ-only retry will always fail.
  fix: Apply the status predicate at ui.md:65-66 to the refreshed dialog too. Close or disable editing after confirmed cancellation. Retain same-key recovery for an unresolved attempt.
  disposition: accepted, fixed in the next commit
- id: D4
  severity: medium
  rule: BR71, S05, FS01
  path: docs/modules/qc/final-decision/ui.md:242-246
  evidence: The new upload hint names qc:incoming:create. The subsequent inputs, lots, save and resend say “same”, which now points to that upload grant. A receiver without create can replace an SJ under api.md:31 and ui.md:407.
  fix: Repeat the receive and category grants on the first input row or move the upload hint last. Test a receiver without upload rights.
  disposition: accepted, fixed in the next commit
- id: D5
  severity: low
  rule: BR67, BR69, I22
  path: docs/modules/qc/final-decision/api.md:209
  evidence: The new rule allows a typed real SJ equal to the internal number. AC95 also permits this, but README.md:380 still says “The real number differs from the internal number” without limiting it to replacement.
  fix: Qualify BR69 for a replacement and cite the stored flag in BR67. Preserve the equal-text receipt case.
  disposition: accepted, fixed in the next commit
- id: D6
  severity: low
  rule: D13
  path: docs/modules/qc/final-decision/README.md:264
  evidence: “No database rule needs or protects” the SJ fields overlooks qc_incomings_received_on_check (20261019090000_qc_incoming/migration.sql:868-869). It still rejects a date later than received_on. The dropped CHECK enforced presence.
  fix: Distinguish presence and immutability from the surviving date bound.
  disposition: accepted, fixed in the next commit
- id: P1
  severity: high
  rule: H01, S10, AC89, AB32
  path: docs/plans/2026-12-22-qc-auto-sj.md:37
  evidence: T7 lists incoming.route.ts, but receiveHandler validates multipart payloads with ReceiveIncomingPayloadSchema (incoming.controller.ts:66-75). The strict pick at internal/incoming-receive.shared.ts:16-23 excludes sj_number_absent. Changing only the shared base and route leaves valid marked receipts returning 422.
  fix: Assign internal/incoming-receive.shared.ts to T7. Verify a marked multipart POST through the route returns 201 and forged combinations return the specified errors.
  disposition: accepted, fixed in the next commit
- id: P2
  severity: high
  rule: flow §6.2, L115, L055, G13
  path: docs/plans/2026-12-22-qc-auto-sj.md:61-62
  evidence: N1 omits apps/api/src/test/qc/incoming/incoming.supplier-batch.test.ts. Its typed bodies call body.lots.map at lines 461 and 630. It also asserts the old messages at 342 and 387. No task lists this file. T7 promises a fallback but assigns the service only to T8. The service dereferences optional lots at 81, 140, 199 and 212.
  fix: List both BE callers and their errors in the lock hand-off. Assign the service and test to the first BE task. Narrow lot-only fixtures, handle all optional accesses, and update both message assertions with their writers. Run that suite and the API type check.
  disposition: accepted, fixed in the next commit
- id: P3
  severity: high
  rule: flow §6.2, L115, L319
  path: docs/plans/2026-12-22-qc-auto-sj.md:42
  evidence: N1 lists only the form schema on web. incoming-batch-dialog.tsx:125,249 accesses .lots.length and .lots.some on the converter result. use.incoming-supplier-batch.test.tsx:28,96,165 indexes command.lots on a typed SupplierBatchCommand. The dialog waits until T14. T12 has no web type check. Both app tsconfigs include tests.
  fix: List the dialog and hook test errors. Fix all optional-lots callers in T12, including a correctly typed lot-only fixture and SJ-only handling. Require green web typecheck in T12 and add it to T13 and T14.
  disposition: accepted, fixed in the next commit
- id: P4
  severity: high
  rule: S11, AB35, AC96, feature-plan task rule 1
  path: docs/plans/2026-12-22-qc-auto-sj.md:37-39
  evidence: T7 requires replay with the mark. T8 requires replay with SJ history. T9 alone owns incoming-read.shared.ts and depends on both. storeResult calls loadIncoming before storing the response (incoming-lock.shared.ts:103-106). The current projection omits the mark and the event source and payload (incoming-read.shared.ts:99-103,166-171,306-312). Those earlier verifications cannot pass.
  fix: Move the Incoming mark projection into T7 and SJ timeline projection into T8, with their tests. Keep unrelated readers in T9. Assert the stored first response and its replay for each request shape.
  disposition: accepted, fixed in the next commit
- id: P5
  severity: medium
  rule: flow §6.2 step 2, docs/team.md:278-285
  path: docs/plans/2026-12-22-qc-auto-sj.md:34
  evidence: T4 and the contract ownership row at line 92 assign apps/api/src/test/migration/qc-internal-sj.migration.test.ts to ARC. Flow §6.2 prohibits lock writes under apps/api/src/. Migration tests fall under BE in the position table.
  fix: Keep SQL, Prisma and shared tests with ARC. Assign the migration test folder and new test to BE. Specify the pre-migration failure and post-migration pass on isolated test targets. Run existing migration tests at the lock.
  disposition: accepted, fixed in the next commit
- id: P6
  severity: medium
  rule: H07, L247, flow §6.2 step 4
  path: docs/plans/2026-12-22-qc-auto-sj.md:34
  evidence: The lock omits bun run check:parity. The listed Turbo typecheck depends on upstream builds (turbo.json:4). Web depends on @erp/api, whose declaration build includes the failing supplier-batch service (apps/api/tsconfig.build.json). An expected API build failure can prevent the web check from running.
  fix: Add lock parity. Keep the required Turbo command and record independent type checks for both apps when an upstream build blocks one. Verify fresh API declarations and rerun the combined command after caller fixes.
  disposition: accepted, fixed in the next commit
- id: P7
  severity: medium
  rule: L055, L120, L217, L268
  path: docs/plans/2026-12-22-qc-auto-sj.md:43-45
  evidence: T14 runs every Incoming UI test after changing the 409 message. incoming-detail.test.tsx:755,780,805 expects the old message and falls under T15. T13 omits the rendered AC91 refusal. The AC map promises AC100 in T14 at line 84, but T14 skips AC100.
  fix: Assign the affected detail tests to T14 or explicitly preserve batch-only wording. Verify the new 409 paths. In T13 assert the marked form displays the Packing List error and sends nothing. In T14 assert the SJ-only request omits lots and keeps the internal batch.
  disposition: accepted, fixed in the next commit
- id: P8
  severity: medium
  rule: S11, T08
  path: docs/plans/2026-12-22-qc-auto-sj.md:37-38
  evidence: Identical replays and two users racing cannot detect an omitted new hash field. Reusing a key with a different sj.sj_date could return the previous success. Existing AB31 tests change supplier_batch_absent, not sj_number_absent (incoming.internal-batch.test.ts:378-412).
  fix: Verify 409 IDEMPOTENCY_CONFLICT for the same key with changed SJ fields and for toggling only sj_number_absent on a request with a marked batch and no supplied SJ fields. Assert no second effect and retain legacy hash cases.
  disposition: accepted, fixed in the next commit
- id: P9
  severity: medium
  rule: FD05, FS12, FQ07
  path: docs/plans/2026-12-22-qc-auto-sj.md:42
  evidence: N7 specifies invalidation but T12 Verification names only form cases and exact calls. T15 can pass with fresh fixtures while cached Issue and Tracking data stay stale. The existing hook test fixes the exact refusal list at use.incoming-supplier-batch.test.tsx:133-141.
  fix: Add T12 hook cases for confirmed replacement invalidation, unknown outcome, same-key resend, the two new sure refusals and generic 422. Check the locked Tracking fields and mark together after refresh with an unchanged shipment revision.
  disposition: accepted, fixed in the next commit
- id: P10
  severity: medium
  rule: L228, feature-plan ownership
  path: docs/plans/2026-12-22-qc-auto-sj.md:93-96
  evidence: The docs track may write all docs/. That includes both security files owned by BE and FE, the QA report, and QA reviews. The docs and QA rows also both claim the plan ledger.
  fix: Narrow the records paths to the module, PRD, plan and Postman. Reserve each evidence file and QA report for its writer. Specify the sequential, append-only ledger hand-off.
  disposition: accepted, fixed in the next commit
- id: P11
  severity: low
  rule: L120, D09, T09
  path: docs/plans/2026-12-22-qc-auto-sj.md:67-69
  evidence: N6 says T7 checks incoming.receive.test.ts:240 and incoming.service.test.ts:234 against the trigger. Its scoped command selects only the new file. N4 promises no additional query, but T9 checks response shapes only for Incoming. incoming.supplier-batch-read.test.ts:139-160 already uses statementsOf for one and many lots.
  fix: Include both existing writer tests in T7. Add a one-versus-many statement check or cite and run the applicable existing reader tests in T9.
  disposition: accepted, fixed in the next commit
Coverage: Reviewed 1c8cf2b6b..95e4a3494 across the five QC design files and all 15 prior dispositions. Checked T1–T23, notes, ownership, AC map, execution context and ledger against feature-plan and plan-checks. Traced BR63–BR71, AC89–AC101, AB32–AB36, I22–I23, SJ writers and readers, label assertions, optional lots callers, multipart validation, replay, permissions, migrations, UI recovery, prints and test selection. Every requested ID has a task reference or range. BR68 remains unlimited and the destructive special test stays separate.
Limitations: Static review at 95e4a3494. No files changed and no tests, gates or database queries ran. Type errors are inferred from source. team:whoami could not reach origin/main, so position checks use the committed team table.

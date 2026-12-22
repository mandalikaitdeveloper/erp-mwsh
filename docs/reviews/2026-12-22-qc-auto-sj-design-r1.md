# DESIGN review, round 1: QC automatic SJ number

Reviewed commit: `1c8cf2b6b` · Reviewer: Codex CLI, `gpt-6.3-astra`, effort high (Orca) · Date: 2026-12-22

Verdict: REVISE
Summary: [Certain] The existing columns accept the proposed values, but equality alone can unlock a genuine supplier SJ on an older receipt. The design also lacks database enforcement for I22–I23 and gives conflicting instructions for storing the replay result.
Findings:
- id: F1
  severity: high
  rule: BR69, AB34, I22
  path: docs/modules/qc/final-decision/data.md:53
  evidence: I22 explicitly makes older equal numbers replaceable. The previous receive allowed a real SJ and a manually edited internal batch both equal to SJ-01. incoming.receive.service.ts:221–240 and incoming.supplier-batch.service.ts:138–151 never compare the two. This also works during the API rollback described at data.md:112. Equality would mislabel and unlock that supplier SJ.
  fix: Record whether the receipt actually used sj_number_absent. Default old and unmarked receipts to false. Use that provenance for every reader and replacement guard. Cover equal legacy values, both null, and a later batch assignment.
  disposition: accepted, fixed (a stored mark, data.md I22)
- id: F2
  severity: high
  rule: D13, I22, I23
  path: docs/modules/qc/final-decision/data.md:54
  evidence: Both invariants rely solely on the service. The existing internal batch trigger guards changes to internal_batch_number only. Nothing prevents a second post-receipt SJ edit or a date-only change. README.md:264 also cites a CHECK dropped by 20261217120000_qc_receive_packing_list/migration.sql:5, as data.md:89 confirms.
  fix: Correct the inventory and no-migration claim. Define a named database guard for the marked state and the single internal-to-real transition, including date changes. Preserve pre-receipt updates and existing rows. Specify rollback effects.
  disposition: accepted, fixed (CHECK and trigger, data.md I22, I23, migration 9; the README finding is corrected)
- id: F3
  severity: high
  rule: S11, S02, AB35
  path: docs/modules/qc/final-decision/flow.md:182
  evidence: With lots, step 2 runs the existing steps 3–7 as today. Step 6 at lines 95–100 writes the keyed event and calls storeResult before the new steps 3–4 change the SJ and add history. AC101 can therefore store a replay with the old SJ and no sj_change. Without lots, the design skips the sole explicit storeResult call.
  fix: Separate lot writes from finalization. Write all changes and both applicable events first. Call storeResult exactly once at the end for SJ-only, combined and lot-only requests. Assert the replay contains the saved SJ, date, history and lots.
  disposition: accepted, fixed (flow.md → Replacement steps 2 to 5)
- id: F4
  severity: medium
  rule: BR68, BR44, D12
  path: docs/modules/qc/final-decision/ui.md:65
  evidence: A receipt correction of the last active lot sets CANCELLED while keeping the receipt and SJ (qc/internal/qc.shared.ts:401–405, incoming-receive-correction.shared.ts:94). The new visibility rule still offers the internal SJ action. The inherited service guard at incoming.supplier-batch.service.ts:137 refuses CANCELLED. AC56 also still hides the action whenever no lot is open, contrary to AC99.
  fix: State the same status predicate for UI and API. Cover AWAITING_RECEIPT, CANCELLED after full correction, QUANTITY_CHECK, QUALITY_CHECK and INSPECTION_COMPLETED. Qualify AC56 for an internal SJ. Keep BR68 without a time limit.
  disposition: accepted, fixed (ui.md status list, AC99, the AC56 row)
- id: F5
  severity: medium
  rule: BR68, AC101, DS-O04
  path: docs/modules/qc/final-decision/ui.md:241
  evidence: QC_STATE_INVALID always makes the SJ text in this row. During a combined save, another user can close the lot first. The lot guard then returns that same code (flow.md:90), and the transaction rolls back. The SJ is still internal. Conversely, a competing replacement returns STALE_VERSION first (api.md:225).
  fix: After either conflict, derive editability from the refreshed mark and each lot. Preserve eligible draft values, freeze closed lots, and permit an SJ-only retry when the lot closed.
  disposition: accepted, fixed (ui.md → Simpan)
- id: F6
  severity: medium
  rule: FS10, FS12, DS-M07
  path: docs/modules/qc/final-decision/ui.md:241
  evidence: After a lost SJ-only response, a detail read can show a real SJ and no open lot. Line 223 hides both inputs, while the existing recovery UI describes only a batch save (incoming-batch-part.tsx:56–67). The resend lists in use.incoming-supplier-batch.ts:19–27 and use.incoming.ts:256–269 omit the new QC_SJ_NUMBER_INTERNAL refusal. The PATCH list also lacks STOCK_DATE_INVALID.
  fix: Specify the frozen SJ attempt, expected number, date, optional lots, and same-key resend through close and refresh. Use accurate outcome messages for all three payloads. List proven post-replay refusals per command and retain uncertainty for generic 422.
  disposition: accepted, fixed (ui.md → Unknown result)
- id: F7
  severity: medium
  rule: D12, D14, AB33
  path: docs/modules/qc/final-decision/README.md:587
  evidence: AB33 requires QC_INTERNAL_BATCH_TAKEN for any two Incomings. Two shipments of one PO can share expected_po_version. The first receipt increments it and the second fails with STALE_VERSION before number allocation (incoming.receive.service.ts:215–225,416–420 and AB28).
  fix: Scope the taken-number case to different POs. Include the same-PO stale response and retry with a fresh version.
  disposition: accepted, fixed (AB33)
- id: F8
  severity: medium
  rule: BR67, AC95
  path: docs/modules/qc/final-decision/flow.md:190
  evidence: A new file gets a title such as Surat Jalan SJ-2612-IMP-005 or Packing List SJ-2612-IMP-005 (incoming.receive.service.ts:244). The title survives replacement. attachment-list.tsx:120 and attachment-preview-dialog.tsx:95 show it without the mark, even beside a different real SJ.
  fix: Give auto-generated titles an unambiguous internal label within the title limit, or use the Incoming number for those files. Cover the list and preview before and after replacement. Preserve user-entered titles.
  disposition: accepted, fixed (api.md: the title holds the Incoming number)
- id: F9
  severity: medium
  rule: FD05, BR67
  path: docs/modules/qc/final-decision/ui.md:250
  evidence: The PATCH now changes Goods Issue and Tracking data. use.incoming-supplier-batch.ts:34–43 only uses the default Incoming refresh in use.lot-command-recovery.ts:44–50. Tracking binds the field to base.shipment but passes liveShipment to the badge container (tracking-shipment-form-body.tsx:100,140,378). An unchanged shipment revision can leave the internal number visible without its mark after a refresh.
  fix: Invalidate the affected Goods Issue and Tracking queries after a confirmed SJ change. Render the locked number, date and mark from one shipment snapshot. Extend AC95 to Tracking and check the readers again after replacement.
  disposition: accepted, fixed (ui.md → Mark, plan N7)
- id: F10
  severity: medium
  rule: S22, S11, D12
  path: docs/modules/qc/final-decision/api.md:224
  evidence: expected_sj_number appears in the example and comparison only. The contract defines text rules for sj_number alone. It leaves the required presence, length and normalization of the concurrency value unspecified. The inherited 422 for any SJ field (README.md:417) also conflicts with the new nested business refusal at api.md:226.
  fix: Require a bounded, nonempty expected_sj_number without NUL. Use the displayed value consistently in comparison and hashing. Separate unknown root fields and malformed sj (422), stale expectations (409), and a matching real SJ refusal. Use D12’s 409 for a forbidden state transition or record the existing QC 400 convention explicitly.
  disposition: accepted, fixed (api.md → `sj`; the 400 convention is an SOP decision)
- id: F11
  severity: medium
  rule: DS-W03, BR63, BR69
  path: docs/modules/qc/final-decision/ui.md:219
  evidence: If Purchasing saved SJ-01 and a user enters SJ-01 as the internal batch, the error says to select Tidak ada nomor SJ. Line 215 hides that checkbox. Even when visible, selecting it would discard a genuine supplier number.
  fix: Point the correction to Nomor internal and tell the user to choose another internal number. Keep the supplier SJ intact. Cover both stored and typed supplier numbers.
  disposition: accepted, fixed (the refusal is gone, because the stored mark makes it unnecessary)
- id: F12
  severity: low
  rule: S01, S05, FS01
  path: docs/modules/qc/final-decision/ui.md:230
  evidence: The hint directs every receiver to Tambah Lampiran. Upload requires qc:incoming:create and category read (attachment.route.ts:19 and incoming-detail.tsx:99,269–275). A receiver can replace the SJ without that grant. The API rows at api.md:30–34 also use ambiguous permission references after a Penyerahan row.
  fix: Gate the upload hint on the existing upload grants. Name the actual receive, read, issue and Tracking grants and shipment GET paths. Keep upload optional and separate.
  disposition: accepted, fixed (ui.md → Upload hint; api.md grants)
- id: F13
  severity: low
  rule: AC91, AC78
  path: docs/modules/qc/final-decision/README.md:527
  evidence: AC91 expects “wajib dilampirkan” for API and FE. ui.md:217 and incoming-forms.ts:41 say “wajib diunggah” on the client. The required rerun of AC78 at README.md:508,549 still asserts “Nomor tanpa batch”, renamed at ui.md:218.
  fix: Distinguish API and UI messages in AC91 and update the replacement table for the AC78 label.
  disposition: accepted, fixed (AC91 and the AC78 row)
- id: F14
  severity: low
  rule: BR63, BR69
  path: docs/modules/qc/final-decision/flow.md:166
  evidence: The state diagram starts with Tandai Tiba, removed in docs/modules/purchase/shipment-arrival/api.md:13. It makes Real terminal before receipt. PO Tracking can still add or clear the SJ while awaiting receipt, and PATCH /qc/incoming/:slug can update an unlinked waiting row (incoming.service.ts:339–344,373–374).
  fix: Start from the shipment save. Show pre-receipt edits separately from the fixed real number after receipt. Include the legacy writer and its status guard.
  disposition: accepted, fixed (flow.md state diagram and writers)
- id: F15
  severity: low
  rule: DS-O01, FU10
  path: docs/modules/qc/final-decision/ui.md:229
  evidence: The replacement wireframe places both new inputs on one line. DESIGN.md:602–604 requires one column in dialogs. The exception at DESIGN.md:913 covers box lines in Terima Fisik only.
  fix: Stack the two replacement inputs with labels above them.
  disposition: accepted, fixed (ui.md wireframe)
Coverage: Reviewed 63743280d..1c8cf2b6b, all five QC design files, PRD, BR63–BR71, AC89–AC101, AB32–AB36 and I22–I23. Traced shared schemas, multipart receive, supplier batches, locks, hashes, audit projection, old results, migrations, Tracking, Incoming, Goods Issue, attachments and prints. Checked backend and frontend catalogs and DESIGN.md. No orphan endpoint, blank matrix cell or required per-row call found.
Limitations: Static DESIGN review only. No files changed, tests or gates run, or live rows inspected. The previous code permits the legacy collision. Its frequency is unknown. team:whoami could not reach origin/main. Both supplied commits were available locally.

# CODE review, round 1, fe track: QC automatic SJ number

Reviewed commit: `6194be193` · Reviewer: Codex CLI, `gpt-6.3-astra`, effort high (Orca) · Date: 2026-12-22

Verdict: REVISE
Summary: Closing an uncertain receipt loses its key and payload. Cancellation can leave a confirmed rejection unresolved, and a restored shipment can label a supplier number as internal. Fix these paths and the form, display, test and evidence gaps below before approval.

Findings:
- id: C1
  severity: high
  rule: FS10, FS12, FQ08, DS-M07
  path: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:385
  evidence: Lose the answer to a marked receipt, click Tutup and confirm Tutup. receive.discard() releases the page attempt and resets the key (apps/web/src/hooks/use-command-outcome.ts:283). Reopening before the receipt refreshes loses the mark, files and same-key resend. The new test at apps/web/src/test/qc/incoming/receive-stored-sj.test.tsx:255 bypasses the confirmation by changing the open prop directly.
  fix: Hide the dialog while retaining the page attempt and recovery notice. Test both Tutup clicks, reopen, and compare the resend key, marked body and files with the original.
  disposition: rejected. DS-M07 (docs/DESIGN.md:680-690) asks for this confirmed close, and po-number-format/ui.md:62 says that it ends the attempt. The path is older than this change (8939decbb). A second receive cannot commit: the service refuses a received Incoming and an old version (incoming.receive.service.ts:214-215). ui.md now says that a reopen without the confirmed close keeps the mark
- id: C2
  severity: medium
  rule: FS12, DS-M07, AC99
  path: apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx:173
  evidence: After a lost PATCH answer, refresh to CANCELLED and select Kirim Ulang on the page. The dialog immediately closes again. A delayed QC_STATE_INVALID then reaches a page without the refusal handler at line 201. The post-replay rejection disables resend at apps/web/src/hooks/use-command-outcome.ts:341. The page still says the outcome is unknown and offers Periksa Akses. CANCELLED has no edit opener.
  fix: Handle confirmed refusals in the mounted page owner when cancellation closes the dialog. Test a deferred rejection after closure. Keep the same attempt for a generic 422.
  disposition: accepted; FE fix dispatch
- id: C3
  severity: medium
  rule: BR67, AC95
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx:378
  evidence: A pre-receipt shipment update sends SJ-A and loses its answer without committing. QC then receives with an internal number. Reopening the pending sheet overlays SJ-A and its date from the pending body at lines 142–151. The badge still uses the newly loaded base.shipment.sj_number_internal. This labels SJ-A as internal, mixing snapshots contrary to final-decision/ui.md:256.
  fix: Render the locked receipt number, date and flag from one shipment snapshot. Keep pending inputs distinct for replay. Test restoration across receipt with different numbers and dates.
  disposition: accepted; FE fix dispatch
- id: C4
  severity: medium
  rule: BR68, AC97
  path: apps/web/src/features/qc/incoming/components/incoming-batch-fields.tsx:40
  evidence: Enter a batch, accidentally choose Tanggal SJ asli, then try to save only the batch. The date has no clear control. Selecting it again has no effect because apps/web/src/components/ui/form/date-picker.tsx:124 ignores an empty selection. An empty number now fails validation, forcing the user to discard the draft or replace the SJ.
  fix: Enable clearable and reset sj.sj_date to an empty string on clear. Exercise the real picker and verify a batch-only request after clearing.
  disposition: accepted; FE fix dispatch
- id: C5
  severity: medium
  rule: DS-O04, AC101
  path: apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx:154
  evidence: A types a batch for an empty lot and a real SJ. B first saves Tidak ada batch on that lot. After 409 and Muat Ulang the refreshed row is checked. Lines 343–348 hide supplier_batch, where the conflict message was placed. The checkbox reads only supplier_batch_absent. The typed batch disappears without the required warning, and the next save can send only the SJ.
  fix: Route the conflict to the visible checkbox or a persistent row message when the refreshed batch is internal. Test that transition and the refreshed expected batch.
  disposition: accepted; FE fix dispatch
- id: C6
  severity: medium
  rule: DS-O04, AC97
  path: apps/web/src/features/qc/incoming/components/incoming-batch-fields.tsx:40
  evidence: Save a real number without its date. The actual date trigger receives aria-invalid but no aria-describedby. Its message has no id or live announcement (apps/web/src/components/ui/form/date-picker.tsx:170–193). Focus alone does not expose Tanggal SJ wajib diisi as the error description required by lot-inspection/ui.md:362.
  fix: Associate a unique error id with the date trigger. Assert the accessible description using the real picker instead of the mocked date input.
  disposition: accepted; FE fix dispatch
- id: C7
  severity: medium
  rule: FU03, DS-L05, BR67, BR71
  path: apps/web/src/features/qc/components/qc-ui.tsx:145
  evidence: A valid unbroken 100-character SJ number cannot wrap inside this flex child. The same issue affects Riwayat at line 158 and StoredSjText in incoming-batch-fields.tsx:17. On a narrow screen the identifier can extend beyond its card. Normal whitespace also makes SJ  1 and SJ 1 look identical in a replacement event.
  fix: Allow shrinking and wrapping within identifiers and preserve inner spaces on SJ text and history. Check both cases at phone width.
  disposition: accepted; FE fix dispatch
- id: C8
  severity: medium
  rule: FQ02, AC100, AC101
  path: apps/web/src/test/qc/incoming/incoming-batch-dialog.test.tsx:1182
  evidence: AC101 starts with a plain empty batch and expects expected_supplier_batch null at line 1189. AC90 supplies a checked lot with the internal batch. A broken uncheck or missing expected internal value would pass. AC100 at lines 1097–1103 checks the retained badge only before saving. The schema cases at incoming-supplier-batch-form.schema.test.ts:256–260 also miss the AC90 starting state.
  fix: Start both cases from the AC90 internal lot. Uncheck it for AC101 and assert the old internal batch in the combined request. Verify the batch and badge on refreshed AC100 data.
  disposition: accepted; FE fix dispatch
- id: C9
  severity: low
  rule: BR64, FQ02
  path: apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx:1943
  evidence: The test waits for the same INTERNAL value before and after changing Tanggal terima. Keeping a stale suggestion and never issuing a second read passes. The uncheck case at line 1950 also starts with empty SJ inputs, so retaining old typed values can pass.
  fix: Return distinct suggestions for the dates. Assert the dated calls, displayed replacement, received_on, internal_batch_number, mark and omitted SJ fields. Seed typed SJ values before checking and unchecking.
  disposition: accepted; FE fix dispatch
- id: C10
  severity: low
  rule: FQ07, AC89
  path: apps/web/src/test/qc/incoming/incoming.service.test.ts:227
  evidence: The marked multipart case checks call count, part names and parsed payload only. A wrong route, method or missing lost-answer option specific to marked receipts would pass.
  fix: Assert the exact apiFetch call including path, method, outcome options and FormData. Check the selected Packing List file as well as the body.
  disposition: accepted; FE fix dispatch
- id: C11
  severity: low
  rule: AC96, BR71
  path: apps/web/src/features/qc/qc-format.ts:51
  evidence: Riwayat formats the AC96 dates as 22 Des 2026 and 21 Des 2026. The specified event at docs/modules/qc/final-decision/README.md:535 uses 22/12/2026 and 21/12/2026. Expectations derived from the same date formatter accept this discrepancy.
  fix: Use the specified numeric dates for the change event. Assert the literal event text with account and time.
  disposition: accepted; FE fix dispatch
- id: C12
  severity: low
  rule: FU03
  path: apps/web/src/features/qc/incoming/components/receive-documents.tsx:94
  evidence: On a phone only the noninteractive wrapper gets min-h-11. The small checkbox and text label do not cover that height. Tapping the padding does nothing. The new date trigger in incoming-batch-fields.tsx:40 also defaults to h-9. Both miss the 44 px touch target in lot-inspection/ui.md:365.
  fix: Make the full label row actionable and give the date trigger a 44 px touch target. Check the phone layout with the real controls.
  disposition: accepted; FE fix dispatch
- id: C13
  severity: low
  rule: AB32, BR64
  path: docs/reviews/2026-12-22-qc-auto-sj-fe-security.md:53
  evidence: A06 says the browser sends no internal number for a marked receipt. In AC89, incoming-receive-dialog.tsx:226 adds internal_batch_number independently of receiveSjFields. The evidence omits the user-editable value that the server must validate.
  fix: Record that the browser sends sj_number_absent and internal_batch_number and omits sj_number and sj_date. Update the recovery evidence after C1 and C2.
  disposition: accepted; FE fix dispatch

Coverage: Reviewed b20a75d74..6194be193 for apps/web and the FE security record against T12–T16, N1, N5, N7, BR63–BR71, AC89–AC101 and AB32–AB36. Checked both shared contracts, the FE rules and DESIGN. Traced receipt toggles, stored data, suggestion changes, multipart fields, status and permission guards, upload hints, conflicts, cancellation and replay. Checked the Incoming list, detail, PO coverage, Goods Issue, PO Tracking, history, print escaping, query invalidations, accessibility and test assertions.
### Coverage (owasp.md)
- Idempotency: found C1 and C2. Checked key ownership, resend bodies, confirmed refusals and generic 422 handling.
- Race conditions: found C2, C3 and C5. Checked concurrent receipt, cancellation, restored attempts and changed lot values.
- N+1: not found. Marks use existing response fields. No per-row fetch added.
- A01 Access control / API1 / API5 / API7: not found in FE permission checks for receipt, category, preview or upload. Tenant isolation n/a under S09. No new server-side fetch target.
- A02 Misconfiguration / API8: n/a. No configuration or header changes.
- A03 Supply chain: n/a. No dependency changes.
- A04 Cryptography: n/a. No cryptographic changes.
- A05 Injection: not found. React renders text and both print paths escape field values through print-report.ts:421.
- A06 Insecure design / API6: found C1 and C13. Checked the receipt request boundary and recovery rules.
- A07 Authentication / API2: not found. No new session, credential or refresh handling.
- A08 Data integrity: found C3 and C5. Checked expected values, partial requests, stored flags and invalidations after confirmed replacement.
- A09 Logging and alerting: not found. Checked history rendering and client output for added sensitive logging.
- A10 Exceptional conditions: found C1, C2 and C5. Checked failures, conflict reads, lost answers, cancellation and resend.
- API3 Object properties: not found. Checked marked and unmarked fields, optional lots, SJ pairs and exclusion of display metadata.
- API4 Resource consumption: not found. No new per-row work over the network or unbounded retry added.
- API9 Inventory: n/a. No new endpoint.
- API10 Third-party APIs: n/a. No third-party integration change.
Limitations: Static review only. The dispatch prohibited tests, builds, gates and file changes. No browser or assistive technology run. The separate BE changes and destructive test were outside this diff. Team identity could not be verified because origin/main was unreachable.

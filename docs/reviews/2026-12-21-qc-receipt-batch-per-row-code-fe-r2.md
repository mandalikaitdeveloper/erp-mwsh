# CODE review fe r2 — QC batch per box line and internal batch number

- Reviewed commit: `7dee5b3ae` (delta `aac72fb6a..7dee5b3ae`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review-fe`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) workers, track fe
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-fe-r1.md`

## Reply

Verdict: REVISE
Summary: [Certain] The automatic remainder, key reset, offline identity test, field revalidation, component extraction and print fix address their round-one findings. Four data and recovery issues remain in the two dialogs. The revised layout still switches to multiple columns at 640px.

Findings:
- id: F1
  severity: medium
  rule: BR60, BR61, FS12, DS-M07
  path: apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx:117,167,324
  evidence: The new test at incoming-batch-dialog.test.tsx:916–938 sends -002 for A, then reads an open D storing -003. It checks only A. supplierBatchRows preserves D as checked at incoming-supplier-batch-form.schema.ts:77–79,100. The dialog sets stored to null for every lot and renders typedNumber on both. D now displays -002 although neither the PATCH nor the latest read assigns it that number.
  fix: Use the held number only for marked lot slugs in the attempt. Show the stored batch on untouched internal lots. Assert A and D after Periksa Data and reopening.
- id: F2
  severity: medium
  rule: BR57, BR58, AC79, FU04, FT05
  path: apps/web/src/features/qc/incoming/use.incoming.ts:104–108,127–133,157–161
  evidence: Read December successfully, switch to January, then return to December within the five-minute cache lifetime. Let the new December GET fail with 429. The hook uses query.data even during refetch and after failure. TanStack Query 5.104.0 retains data on error (query.ts:864–878), and isLoading excludes background reads (queryObserver.ts:686–690). The old automatic number remains submittable beside the failure message. ui.md:130 requires an empty untouched field. The new tests use uncached dates.
  fix: Derive the automatic value and loading state from the current active read, excluding cached results during its fetch and after failure. Preserve manual input separately. Test revisiting a cached date and reopening with a failed refresh.
- id: F3
  severity: medium
  rule: BR59, AC80, AC81, T15
  path: apps/web/src/features/qc/incoming/use.incoming.ts:104–107,145–153
  evidence: Delay delivery of a GET that computed -001. Another Incoming takes -001. Type -001 while waiting and receive QC_INTERNAL_BATCH_TAKEN before the GET resolves. Holding the attempt disables the same query without cancelling the in-flight read. On release, refetch with cancelRefetch false joins that earlier promise (TanStack Query 5.104.0 query.ts:595–608). The late -001 replaces the refused value with itself. No post-refusal GET obtains -002.
  fix: Retire any pre-send read or isolate the replacement by request generation. Require a read started after the refusal. Test a delayed pre-send response and verify a fresh GET supplies -002.
- id: F4
  severity: medium
  rule: BR59, AC80, AC81
  path: apps/web/src/features/qc/incoming/use.incoming.ts:128–133,140–153
  evidence: Start with -001, type GDG1, receive TAKEN, and let the replacement GET fail. Both dialogs consume the replacement flag before awaiting the answer (incoming-receive-dialog.tsx:239–241 and incoming-batch-dialog.tsx:214–216). Coba Lagi then performs only a normal retry. Even when it returns -002, line 131 treats unchanged GDG1 as a manual override. The refused value stays in the field.
  fix: Keep the replacement pending across failed reads until success, a subsequent user edit, or a session or key change. Test Coba Lagi with and without an intervening edit.
- id: F5
  severity: low
  rule: DS-L07, DS-O01, FU10
  path: apps/web/src/features/qc/incoming/components/receive-item.tsx:108–125
  evidence: The fixed grid is gone, but sm:flex-row still puts Jumlah Box and Isi per Box side by side at 640–767px. docs/DESIGN.md:323–327 specifies one column below 768px, and line 602 specifies one column in a dialog. ui.md:339 documents only a DS-F04 exception. The test at incoming-receive-dialog.test.tsx:1066 asserts the sm classes without checking the layout.
  fix: Stack dialog fields in one column. Check marked and unmarked rows with delete controls at 640px and 767px. Replace the class assertion with layout evidence when browser review is authorized.

Coverage: Checked all 14 changed paths in aac72fb6a..7dee5b3ae and the round-one dispositions against T15–T18, BR29, BR54–BR62 and the affected UI and API rules. Round-one F1, F6–F8 and F11–F13 are resolved. F2–F5 and F10 have remaining cases above. The retry edit guard and held resend freeze address their original examples. F9 stays excluded as rejected.
### Coverage (owasp.md)
- Idempotency: not found. Checked new-open key reset, held attempts, identical grouped replay and the offline identity assertion.
- Race conditions: found F1–F4. Checked concurrent lot changes and suggestion timing.
- N+1: not found. Checked one suggestion hook per dialog, grouped writes and exact service assertions.
- A01 Access control / API1 / API5 / API7: not found. Checked route, sidebar, receive permissions, scoped query keys and fixed paths. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: not found. Checked React text and escaped print cells.
- A06 Insecure design / API6: not found. No new authority or sensitive action.
- A07 Authentication / API2: not found. Checked scope and identity changes before reconnect.
- A08 Data integrity: found F1–F4 in displayed or reusable numbers. Checked automatic remainder grouping and print deduplication.
- A09 Logging and alerting: n/a, no logging change.
- A10 Exceptional conditions: found F2–F4. Checked failed reads, TAKEN, retry and replay.
- API3 Object properties: not found. Checked request grouping and exclusion of display state.
- API4 Resource consumption: not found. Checked bounded box rows and shared suggestion reads.
- API9 Inventory: n/a, no route change.
- API10 Third-party APIs: n/a, no external integration change.
Limitations: Static FE delta review at 7dee5b3ae. No files changed. No tests, gates or browser runs per dispatch. Actual viewport rendering and merged backend behavior remain unverified.

## Dispositions (orchestrator, 2026-12-21)

- F1–F5: accepted with the reviewer's fix; fix dispatch C.

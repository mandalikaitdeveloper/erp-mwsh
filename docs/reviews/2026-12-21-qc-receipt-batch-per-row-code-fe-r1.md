# CODE review fe r1 — QC batch per box line and internal batch number

- Reviewed commit: `aac72fb6a` (track diff `66ba6706f..aac72fb6a`, branch `feature/qc-receipt-batch-per-row-fe`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review-fe`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) workers, track fe
- Review worktree `git status --short`: empty before and after

## Reply

Verdict: REVISE
Summary: [Certain] The grouping and replay payloads match the contract, but recalculating a remainder can assign units to the wrong lot. Suggestion and retry races can also leave an incorrect number on screen or in a new request. The FE clauses of the AC map have named assertions, but the tests miss these transitions.

Findings:
- id: F1
  severity: high
  rule: BR29, BR54, BR56
  path: apps/web/src/features/qc/incoming/components/receive-item.tsx:91-98
  evidence: For 5,952 units, enter B-1 and 200 per box. The form creates 29 boxes and a B-1 remainder of 152. Add B-2 and enter 100 per box without a count. The existing remainder becomes 52 but keeps B-1. The request allocates 5,852 to B-1 and 100 to B-2 instead of 5,800 and 152. The same branch retains an obsolete checkbox.
  fix: Rebuild the automatic remainder from the current source when reusing it. Preserve explicit edits separately. Test a second source with another batch and with the mark.
- id: F2
  severity: high
  rule: BR57, BR58, AC79, FU04, FT05
  path: apps/web/src/features/qc/incoming/use.incoming.ts:101-115
  evidence: After December fills -2612-, select January. A pending, failed or null January read leaves December in the field because the effect returns on null. Submission can save that old number. Also, reopening resets the field at incoming-receive-dialog.tsx:189. A cached number and a fresh identical answer never retrigger the effect keyed only by number. Neither dialog displays the initial loading state.
  fix: Track the current dialog, query key and manual override separately. Derive the untouched value from the current successful result. Clear stale automatic values, show pending state and test null, failure and reopening with an unchanged suggestion.
- id: F3
  severity: high
  rule: BR57, BR59, T15
  path: apps/web/src/features/qc/incoming/use.incoming.ts:117-122
  evidence: Click Coba Lagi after a failed GET, then type GDG1 before it answers. The unconditional put replaces GDG1 with the result or an empty string. The key check cannot detect edits, a close or an uncheck. Both dialogs use renew for this retry and for TAKEN.
  fix: Separate a normal retry from replacing a refused value. Check the active dialog and edit generation after await. Test typing while either read is pending.
- id: F4
  severity: high
  rule: FS12, BR59, AC80, AC81
  path: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:167-179,242-249
  evidence: Kirim Ulang changes status to saving, enabling the suggestion again (use-command-outcome.ts:329-340). A new answer can change the displayed number while the slot still sends the original. Conversely, a listed resend rejection stays uncertain until acknowledgment (use-command-attempt-slot.ts:71-73). The same render calls renew while inactive, so use.incoming.ts:118 returns. An automatically re-enabled GET preserves a manually typed taken number instead of replacing it.
  fix: Freeze suggestions for the full held attempt, including resending. Request the replacement after acknowledgment unlocks the form. Test a typed number, lost reply and TAKEN on resend with a deferred GET.
- id: F5
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx:125-131,232,305,344
  evidence: Send a first number -002, lose the PATCH answer and refresh after another session stores -003 on a different lot. The dialog hides the sent field and shows -003 on the checked lot. Kirim Ulang still sends -002. Disabling new reads also leaves cached or in-flight stored:true answers eligible to trigger readClosedLots.
  fix: Give the held PATCH number precedence on its checked lines. Ignore suggestion data and the stored-triggered reload during the attempt. Test Periksa Data and reopening with a different stored number.
- id: F6
  severity: medium
  rule: DS-M06, FF06
  path: apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx:187-204,218
  evidence: A refusal resets submission state. The watch callback revalidates only lots.N.supplier_batch. After DUPLICATE at internal_batch_number, correcting that field can leave the old lot-code error visible until the next save. The checkbox clears its own error, but the number has no equivalent.
  fix: Revalidate internal_batch_number on a user edit after a refusal. Retain the TAKEN message during automatic replacement. Test correcting a root DUPLICATE after a rejected resend.
- id: F7
  severity: medium
  rule: FS10, FQ07
  path: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:185-194,295-299
  evidence: A confirmed first refusal adopts its key (use-command-outcome.ts:317). Batal and the next open reset only form values. With stored documents and identical inputs the page-owned hook reuses that key across opens. The PATCH dialog explicitly resets an unheld key at incoming-batch-dialog.tsx:152.
  fix: Reset the receive key on a new open without a held attempt. Test rejection, close, reopen and identical input alongside the existing uncertain replay case.
- id: F8
  severity: medium
  rule: FQ08
  path: apps/web/src/test/qc/incoming/incoming-receive-outcome.test.tsx:227-240
  evidence: The receive identity test changes identity before clicking resend. It never queues a resend offline. The new hook tests cover replay codes but omit this case. The PATCH suite covers both modes at use.incoming-supplier-batch.test.tsx:173.
  fix: Queue the grouped receive resend offline, change identity, reconnect and assert no second service call.
- id: F9
  severity: medium
  rule: FF01, FF02
  path: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:159,257-278
  evidence: The revised receive form still calls useForm with defaultValues alone. It manually parses the grouped body after handleSubmit and separately applies document and line errors. This bypasses the required resolver for the changed fields.
  fix: Use a shared-schema-derived form resolver with the grouping and field mapping. Preserve the per-line messages and the separate lot-limit Alert.
- id: F10
  severity: medium
  rule: DS-L07, DS-O01, FU10
  path: apps/web/src/features/qc/incoming/components/receive-item.tsx:109-119
  evidence: The box line uses two columns on phones and six from 640px. At 640px the four minimum widths consume 416px before five gaps, the checkbox, delete button and dialog padding. The grid exceeds the available width. The documented dialog exception covers DS-F04.
  fix: Stack the fields at base and use wrapping groups at larger widths. Check the marked and unmarked lines with a delete button at 640px.
- id: F11
  severity: low
  rule: FT06, DRY
  path: apps/web/src/features/qc/incoming/components/receive-internal-batch.tsx:11-28
  evidence: The number field, hint, retry and null state repeat at incoming-batch-dialog.tsx:305-319. The marked text also repeats in receive-item.tsx:43-55 and incoming-batch-dialog.tsx:46-59. The new components use inline prop types.
  fix: Share the field and marked text within QC with named prop types. Keep dialog-specific form bindings and error handling in the callers.
- id: F12
  severity: low
  rule: FA08, F003
  path: apps/web/src/features/qc/incoming/components/incoming-detail.tsx:424
  evidence: The changed component file grows from 419 to 424 lines. The convention limit is 400. The security record also notes this advisory.
  fix: Extract the receive recovery state and callbacks into a focused hook or component.
- id: F13
  severity: low
  rule: BR60
  path: apps/web/src/features/qc/incoming/prints/arrival-print.ts:43
  evidence: The Set deduplicates formatted labels. An internal number X and a valid supplier batch literally named X (Tanpa batch supplier) become one entry. The request permits those distinct values.
  fix: Deduplicate by raw batch and mark before formatting, or retain one entry per lot. Test that both lots remain represented.

Coverage: Reviewed 66ba6706f..aac72fb6a against the locked shared schemas, T15–T18, N7, BR54–BR62, replacement rules, AC75–AC88, AB28/30/31, UI, API, DESIGN, frontend rules and FE security evidence. Checked named rendered values and requests, grouping, 20 lines, 100/101/102 lots, row mapping, files, versions, STALE_VERSION recovery, FIXED, stored:true, all three DUPLICATE paths, history, gate and prints. AC87 belongs to shared/API. No typeof-only assertions or mock of the reviewed unit found in the added AC cases.
### Coverage (owasp.md)
- Idempotency: found F7. The actual replay preserves the key, grouped body, files and versions.
- Race conditions: found F2–F5.
- N+1: not found. Checked scoped suggestion calls and batched writes.
- A01 Access control / API1 / API5 / API7: not found in FE guards, sidebar, action permissions, scoped keys or service paths. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no changes.
- A05 Injection: not found. Checked React text and escapeHtml for fields and cells at print-report.ts:414,419.
- A06 Insecure design / API6: not found in the FE permission or authority boundaries.
- A07 Authentication / API2: not found in session checks. F8 covers missing test evidence.
- A08 Data integrity: found F1–F5 and F13. Display metadata stays outside the wire body.
- A09 Logging and alerting: n/a, no logging changes.
- A10 Exceptional conditions: found F2–F6. Checked failed GET, sure refusal and uncertain outcomes.
- API3 Object properties: not found. Checked DTO parsing and the sent fields.
- API4 Resource consumption: not found. Checked line, lot and text limits.
- API9 Inventory: n/a, no public or integration routes.
- API10 Third-party APIs: n/a, no external service added.
Limitations: Static FE review only. No files changed. No tests, browser runs or gates executed per dispatch. The security record reports earlier test results and defers the final scan. The backend track was absent, so merged authorization, replay order and database races remain unverified.

## Dispositions (orchestrator, 2026-12-21)

- F1–F5, F8: accepted with the reviewer's fix; fix dispatch A (Orca ctx_7136c14a373d).
- F6, F7, F10–F13: accepted with the reviewer's fix; fix dispatch B after A.
- F9: rejected as pre-existing. The receive dialog already built its form with `useForm({ defaultValues })` and no resolver before
  this change (`66ba6706f:apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:157`). A resolver rewrite of that
  form is outside this plan (AGENTS.md Coding guidelines 6); the per-line validation of this change is covered by its tests. Reported
  to the user as a pre-existing item.

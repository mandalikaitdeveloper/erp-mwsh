# Review — qc special test, CODE fe r1

- Reviewed SHA: 61d0f151d (track fe; diff `ef0f48778..61d0f151d -- apps/web/ docs/reviews/`, 56 files)
- Reviewer: codex (Orca 1.4.314), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Team mode: FE track reviewed under the BE holder (Kujangga)
- Builder: claude-opus-5-5 workers
- Verdict: REVISE (1 high, 11 medium, 5 low)
- Transport: `worker_done`, SHA match, `git status --short` empty in every run worktree before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] I reviewed the frontend at 61d0f151d against the locked contract and the special-test plan. A delayed read can change another card's sampling plan, and reversal recovery can leave stale actions available. Fix the state transitions and add the regression cases below before approval.

Findings:
- id: F1
  severity: high
  rule: BR5, BR7, T21, ui.md States
  path: apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:276-319
  evidence: Start the first read of X on card 1, remove it, then choose Y on the replacement at index 0. Resetting specialRuns to {} gives both reads run 1. Late X passes line 311, replaces Y and clears its reason. A late 404 can instead clear Y and restore the default sample size on a destructive card. Removing any card also clears pending and failed states on every surviving card.
  fix: Track reads by stable card identity and unique request token across removals, lot changes and resets. Keep surviving cards' states. Test out-of-order success and 404 responses.
- id: F2
  severity: medium
  rule: BR1, DS-O04, T22
  path: apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:123-137
  evidence: Fail a SPECIAL choice read with 503, then untick Ada uji khusus. The retry disappears, but specialFailed still sets waiting and blocks even a valid visual-only save at line 403. A paused request also keeps choosing true.
  fix: Count pending and failed card reads only while special tests are offered and ticked. Test saving the visual item after unticking.
- id: F3
  severity: medium
  rule: BR7, T21, ui.md States
  path: apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:191-201
  evidence: Restore a Kritis draft with reason Botol kaca baru. The reset blanks both fields before the read. A 503 leaves only the slug in specialFailed. Retry at line 461 loses the reason. use.qc-draft.ts:55-76 persists the blank choice after 300 ms or on close. Reopening can silently substitute the default. With a default, special-test-card.tsx:139 also hides the retry behind Ubah Standar.
  fix: Preserve the requested choice and reason through draft persistence and retries. Show the failed read until resolved and clear only a confirmed gone choice. Test a delayed restore, failure, close and reopen.
- id: F4
  severity: medium
  rule: FS12, DS-M07, FD03, N9
  path: apps/web/src/features/qc/components/qc-reason-dialog.tsx:80-90
  evidence: Submit Balik, close with Escape while pending, then receive 409 QC_SPECIAL_SAMPLE_LOT_DECIDED. The catch discards the error and open gates the only refusal observer. The first failure has replay=false, so issue-detail.tsx:60-63 shows no notice and no reload occurs. A closed resend with a definite refusal stays marked uncertain.
  fix: Let the page handle and acknowledge confirmed refusals when the dialog is closed. Show the message and reload the detail once. Exercise both closed first-send and resend failures.
- id: F5
  severity: medium
  rule: FS12, DS-M07, T24
  path: apps/web/src/features/qc/issue/components/issue-detail.tsx:43-55
  evidence: Close a pending Balik and open Tambah Lampiran. The lock ignores saving. A late success calls onOpenChange(false) without the session guard in qc-reason-dialog.tsx:87-105. The shared close callback dismisses the new dialog. On a loan, Catat Pengembalian at line 114 even ignores reverse.uncertain, allowing a second stock command during an unknown reversal. This contradicts the T25 evidence in section 8.
  fix: Guard completion callbacks by dialog session. Block conflicting writes during a pending reversal, including returns, and keep recovery available. Test delayed success and an uncertain loan reversal.
- id: F6
  severity: medium
  rule: BR23, AC42, FS12, T24
  path: apps/web/src/features/qc/issue/components/issue-detail.tsx:100-105
  evidence: After a refusal reloads LOT_DECIDED, the page button disables but the open reason dialog still submits at line 232. Its submit button checks only busy (qc-reason-dialog.tsx:159). After a confirmed success with a failed reload, the stale POSTED page also permits another reversal. issue-detail.test.tsx:176-188 mocks 422 instead of the documented 409 and checks the block only after closing.
  fix: Gate fresh submissions in the page and dialog on current eligibility and saved refresh state. Keep an unresolved resend distinct. Test 409 while open and a failed refresh after success.
- id: F7
  severity: medium
  rule: FD05, BR23, AC42
  path: apps/web/src/features/qc/incoming/use.incoming-decide.ts:42-47
  evidence: Visit a reversible special Goods Issue, finalize its lot or save REJECT_LOT, then return immediately. Only qcIssueKeys.lists() was invalidated. The detail loader and hook reuse the fresh detail with reversal_blocked=null (lib/query.ts:15-16). Balik remains available until another read. The server guard still applies.
  fix: Invalidate affected Goods Issue details or qcIssueKeys.all after these commits. Seed a fresh cached detail in the mutation tests and verify invalidation.
- id: F8
  severity: medium
  rule: FS10, FQ07, N9
  path: apps/web/src/features/qc/components/qc-reason-dialog.tsx:74-84
  evidence: A confirmed first-send 429 with unchanged version adopts the key in hooks/use-command-outcome.ts:315-317. Batal and reopen reset only the form. Re-entering the same reason reuses the previous open's UUID. use.issue.test.tsx changes expected_version in its reset test, hiding this case.
  fix: Reset the key on a fresh open with no pending attempt. Preserve the key and body for in-flight and uncertain attempts. Assert different keys across fresh opens with identical payloads.
- id: F9
  severity: medium
  rule: BR5, BR7, AC10, L235
  path: apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:338-359
  evidence: Card 1 uses default A and card 2 explicitly chooses B. Move the mark to B and accept the refreshed plans. Only gone choices clear. Card 2 still treats B as a non-default, asks for a reason and sends its slug. Picking B afresh at line 299 produces a default instead. incoming-special-test.test.tsx:394-421 keeps A marked and B unmarked, changes the lot version and assigns new keys. It never models the mark move.
  fix: Settle each card against the new default as well as gone versions. Test a real A-to-B transition with unchanged lot version, matching SPECIAL reads, labels, reasons and request fields.
- id: F10
  severity: medium
  rule: BR4, DS-O04, T22
  path: apps/web/src/features/qc/incoming/components/special-test-card.tsx:142
  evidence: Enter Total Issue 1, then remove the only issue line. sentSpecialLines(test).length becomes zero. Lines 196-199 unmount the entire editor, including Tambah Keterangan. The positive total still requires a line, and only editing the total recreates it.
  fix: Keep the editor mounted whenever Total Issue is positive. Test deleting and re-adding the last line without changing the total.
- id: F11
  severity: medium
  rule: BR16, T23, ui.md Elements
  path: apps/web/src/features/qc/incoming/components/incoming-decision-lot.tsx:140-144
  evidence: The LATER follow-up renders only visual SAMPLE lines. SpecialTestSection is hidden outside FIRST. The earlier-check tab has the special tests, but the current follow-up lacks the required read-only section. The fixture in incoming-decision-defects.test.tsx:450-464 checks only that Retak di segel is absent from Issue sampel.
  fix: Render the first sample's stored tests separately in the LATER panel, as DecisionHoldPanel does. Assert the test and its lines are visible there without editable cards.
- id: F12
  severity: medium
  rule: BR17, BR20, T23
  path: apps/web/src/features/qc/incoming/prints/quality-report-print.ts:48-57
  evidence: A saved RECHECK containing a non-destructive test followed by Release loses that test entirely in Laporan Kualitas. The no-issue branch requires active.includes(decision), while shared decision-calculation.ts:95-99 excludes every RECHECK and replaced HOLD. ui.md:116 requests one row per special test and restricts the GOOD calculation to active decisions.
  fix: Select stored tests by owning check, deduplicate reused samples and Goods Issues, and keep active filtering for totals. Test a replaced check with both test types and unchanged GOOD.
- id: F13
  severity: low
  rule: FF05, FF06, BR10
  path: apps/web/src/features/qc/incoming/incoming-decision-forms.ts:430-437
  evidence: api.md:62 gives QC_DEFECT_PHOTO_LIMIT at decision_items.0.special_tests.1.defects. The mapper sends that error to total_issue_qty. The test at incoming-decision-form.schema.test.ts:517 asserts this generic mapping. ui.md:170 requires the photo area.
  fix: Distinguish photo errors from sum errors by code and display the server error in the owning photo section. Test a 422 with that exact path.
- id: F14
  severity: low
  rule: FQ07, FD06, T19
  path: apps/web/src/test/qc/issue/issue.service.test.ts:53-64
  evidence: The list and detail tests use toHaveBeenCalledWith alone. An extra detail request per list item would pass. The guarded reverse case checks count and arguments separately at lines 98-99. No actual per-row request was found.
  fix: Assert the full apiFetchMock.mock.calls array for list, detail and guarded reverse. Use multiple list rows to prove one request.
- id: F15
  severity: low
  rule: AC40, L235, T23
  path: apps/web/src/test/qc/incoming/incoming-detail-decision.test.tsx:607-617
  evidence: The test claims 987 stays but stops at the outgoing decision_items. A refreshed lot displaying 974 would pass. The history test examines the previous HOLD.
  fix: Return and render the refreshed Release detail. Assert 987 undecided and one original Goods Issue, alongside the existing request assertion.
- id: F16
  severity: low
  rule: FT06
  path: apps/web/src/features/qc/incoming/components/incoming-decision-history.tsx:144
  evidence: KeptSpecialIssues and sampling-standard/components/sampling-standard-actions.tsx:75 SpecialDefaultConfirm declare anonymous inline prop types. The newly exported PlanRow and Amount also use inline types at incoming-decision-lot.tsx:34,93.
  fix: Declare named props types for the changed components.
- id: F17
  severity: low
  rule: T24, api.md:116
  path: apps/web/src/features/qc/issue/components/issue-detail.tsx:74-76
  evidence: The specified purpose_detail already contains “Uji khusus merusak: Uji Bocor”. The header prints that detail and then repeats the same phrase from special_test.name. The fixture inherits purpose_detail=null.
  fix: Render the structured label once and suppress the duplicate purpose detail. Test with both documented fields populated.

Coverage: [Certain] Reviewed all 56 changed files in ef0f48778..61d0f151d, including 30 source files, 25 tests and the T25 security record. Checked AGENTS.md, CLAUDE.md, product context, all five special-test documents, BR1–24, AC1–45, AB1–12, the full plan, Ownership, N1–11 and T19–T25. Read the build FE, fix FE and self-review FE ledger entries on feature/qc-special-test. Compared the SOP decisions H06, D11–D14, S05, S10, S11, S13, S19, DS-F04 and DS-M03 with their catalogs. Checked frontend rules and references, DESIGN, testing policy, review, security and auth checklists. Traced services, queries, hooks, forms, permissions, print escaping, drafts, recovery, test boundaries and AC labels. Found no local wire-schema copy or mock of the changed unit under test.
### Coverage (owasp.md)
- Idempotency: found F8. Checked decision, special-default and reversal keys, body reuse, identity and post-replay codes.
- Race conditions: found F1–F7 and F9. Checked delayed reads, dialog lifetime, stale versions, lost answers and refresh failures.
- N+1: found F14 in test coverage. No new per-row HTTP calls found. Checked purpose/version deduplication, list and detail calls, and existing bounded BA photo reads.
- A01 Access control / API1 / API5 / API7: not found. Checked route guards, sidebar keys, PO grants, choose, publish, release, reverse and URL handling. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Checked transport and exposed configuration changes. Existing FS08 header gap remains outside the diff.
- A03 Supply chain: n/a. No dependency or lockfile change.
- A04 Cryptography: n/a. No credential, secret or cryptographic changes.
- A05 Injection: not found. Checked JSX, escaped BA and report fields, photo links and hostile text tests.
- A06 Insecure design / API6: found F5–F7 in action eligibility. Checked abuse cases and server ownership of quantities. No server bypass established.
- A07 Authentication / API2: not found. Checked scoped reads, isCurrent, offline resend and session changes.
- A08 Data integrity: found F1, F3, F8, F9 and F12. Checked strict shared inputs, stored snapshots, recovery and totals. Outbox n/a under J02.
- A09 Logging and alerting: not found. No new sensitive logs or client alerting changes. Server activity logs and monitoring are outside this track.
- A10 Exceptional conditions: found F2–F6 and F13. Checked 404, 409, 422, 429, transient failures, retry and saved-but-stale states.
- API3 Object properties: not found. Checked shared DTOs and request conversion. No client-supplied destroyed quantity, actor or Goods Issue line.
- API4 Resource consumption: not found. Checked three-card limit, per-test photo caps, bounded list reads and shared validation.
- API9 Inventory: n/a. No public or integration route changes. Compared application calls with api.md.
- API10 Third-party APIs: n/a. No new third-party client.
Limitations: Static review only. No repository writes, tests, gates, design board or browser runs. The reviewed worktree lacks the parallel backend routes, so server enforcement, transactions and replay order remain unverified. The detached plan stops before the FE ledger. The parent ledger records automated checks but I found no visual results for T20, T22, T23 or T24.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | accepted — track SPECIAL reads by a stable card id and a request token; keep surviving cards' states on removal |
| F2 | accepted — count pending and failed card reads only while special tests are offered and ticked |
| F3 | accepted — keep the requested choice and reason through draft restore, persistence, and retry; show the failed read |
| F4 | accepted — the page handles and acknowledges definite refusals when the reason dialog is closed |
| F5 | accepted — guard completion callbacks by dialog session; block conflicting writes (returns, attachments) during a pending or uncertain reversal |
| F6 | accepted — gate a fresh submit on current eligibility and saved refresh state; test 409 while open |
| F7 | accepted — invalidate the Goods Issue details (or `qcIssueKeys.all`) after final decision and REJECT_LOT commits |
| F8 | accepted — a fresh open with no pending attempt gets a new key |
| F9 | accepted — settle each card against the new default too; test a real A-to-B mark move |
| F10 | accepted — keep the line editor mounted while Total Issue is positive |
| F11 | rejected — ui.md:86-87 put the read-only special tests in Tindak Lanjut Hold (`decision-hold-panel`, done in T23) and in the tab of an earlier check. The LATER stage is the new check form, which starts without cards (BR16); its "Issue sampel" lists the earlier visual lines as today. No ui.md row asks for the stored tests there |
| F12 | accepted — Laporan Kualitas selects stored tests by owning check (RECHECK and replaced HOLD included), dedups, and keeps active filtering for totals |
| F13 | accepted — map `QC_DEFECT_PHOTO_LIMIT` at a card path to the card's photo area |
| F14 | accepted — exact call lists for list, detail, guarded reverse |
| F15 | accepted — render the refreshed Release detail and assert 987 and one Goods Issue |
| F16 | accepted — named props types |
| F17 | accepted — render the special-test label once |

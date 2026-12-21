# CODE review branch r2 — QC batch per box line and internal batch number

- Reviewed commit: `8fd2b9692` (delta `b397f8284..8fd2b9692`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) fe worker and the ARC session (records)
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-branch-r1.md`

## Reply

Verdict: REVISE
Summary: [Certain] I reviewed b397f8284..8fd2b9692 and traced all seven accepted findings. The ordinary 409 path is fixed, but reopening an uncertain receipt can still erase a Purchasing correction. Fix the retained SJ baseline, conflict handling and print whitespace.

Findings:
- id: F1
  severity: medium
  rule: D12, AB28, FS12
  path: apps/web/src/features/qc/incoming/components/receive-stored-sj.ts:27-40
  evidence: Send untouched SJ-A and lose the reply before commit. Purchasing stores SJ-B. Reopen the held attempt after refreshing the detail, as in incoming-receive-dialog.test.tsx:1026-1032. A 403 detail read also hides the view while the page retains the attempt for retry (incoming-detail.tsx:348-372,380-397 and incoming-receive-part.tsx:37-49). On reopen, line 29 records SJ-B as the baseline while incoming-receive-dialog.tsx:108-109,196 restores SJ-A. Kirim Ulang gets STALE_VERSION and the read returns SJ-B again. On release, line 40 skips both fields because the baseline already equals SJ-B. The next submit combines SJ-A with the fresh versions (incoming-receive-dialog.tsx:288-295). The service writes it back (incoming.receive.service.ts:212-222).
  fix: Retain the original stored SJ number and date in the display data of the attempt. Restore that baseline when reopening. On release reconcile against the latest detail. Test a lost reply, refreshed SJ, reopen, stale resend and subsequent submit, including an explicit edit.
- id: F2
  severity: low
  rule: DS-O03, DS-O04, DS-M06
  path: apps/web/src/features/qc/incoming/components/receive-documents.tsx:66-71
  evidence: While the 409 read runs, the fields remain editable (incoming-receive-dialog.tsx:167-169,338). Focus Nomor SJ and edit it before the response changes that same field. The conflict is added after focus. Correcting the value while still focused cannot release it. Only a new focus clears the blocker (receive-stored-sj.ts:45-54), so submit stays disabled even after entering the server value (incoming-receive-dialog.tsx:375). Conversely, tabbing through clears the blocker without clearing the field error or showing the corrected server value.
  fix: Show the current server value and provide an explicit resolution for each conflict. Clear the conflict and its error together when resolved, including when an already focused field changes to the server value. Test focus before a delayed response.
- id: F3
  severity: low
  rule: I17, BR60
  path: apps/web/src/features/qc/incoming/prints/lot-document.ts:18
  evidence: The replacement handles adjacent ASCII spaces only. For example, "B\t1" and "B\t 1" differ by one inner space. Both are valid under data.md:48 and incoming.schema.ts:50-52. Neither matches the replacement, so normal HTML whitespace still collapses both to the same printed text (print-report.ts:414-419,455-458). The new tests cover ASCII-only runs.
  fix: Preserve mixed whitespace runs in batch cells and metadata. Coordinate a scoped pre-wrap style with the renderer owner or handle mixed runs in the print helper. Test a tab followed by a space and a line break followed by a space.

Coverage: Static delta review of all 17 changed files and their relevant callers. Round 1 F1 and F3 remain partial. F2 is fixed for the delayed stored suggestion, failed read, held display, reopen and identical PATCH replay. F4-F7 match the success envelope, PATCH rules and duplicate paths, category permissions and AB28 status. Checked the added tests, escaping and frontend security record.
Limitations: Read-only review at 8fd2b9692. No tests, gates, browser or database execution per dispatch. No files changed.

## Dispositions (QA, 2026-12-21)

- F1 (medium), F2, F3 (low): accepted; fix dispatch to FE with decisions (SJ baseline in the attempt display data; an explicit "Pakai data server" resolution; an opt-in pre-wrap cell option in `print-report.ts`).

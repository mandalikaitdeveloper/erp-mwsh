# CODE review fe r3 — QC batch per box line and internal batch number

- Reviewed commit: `899928c40` (delta `7dee5b3ae..899928c40`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review-fe`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) workers, track fe
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-fe-r2.md`

## Reply

Verdict: REVISE
Summary: [Certain] Round-two F1, F3 and F5 are resolved. F2 still permits a cached number during reactivation, and F4 can overwrite a deliberate edit after a refusal.

Findings:
- id: F1
  severity: medium
  rule: BR57, BR58, FU04, T15
  path: apps/web/src/features/qc/incoming/use.incoming.ts:115–125,164–168,187
  evidence: Mark the only line, receive -001, unmark it, then mark it again on the same date. Delay the second GET. The key and generation stay unchanged, so updates is still 1 and since is 0. TanStack Query 5.104.0 starts a stale read on reactivation but keeps success with cached data (queryObserver.ts:876–886, query.ts:915–924). The hook returns -001 and isLoading false. The form can submit it while the new read runs (incoming-receive-dialog.tsx:264–266,372). A related reopen case occurs if the first GET is still pending at close. The dialog stays mounted (incoming-detail.tsx:298), and restart can join that pre-close GET via cancelRefetch false (query.ts:595–608). Its late result then passes the update-count check. The new reopen test calls restart while disabled and misses this sequence.
  fix: Retire reads on deactivation and start a fresh read when the field becomes active again. Exclude cached automatic values until that read succeeds. Keep manual input and held attempts intact. Test uncheck and recheck with a delayed GET, and close and reopen before the first GET resolves.
- id: F2
  severity: medium
  rule: BR57, BR59, AC82, T15
  path: apps/web/src/features/qc/incoming/use.incoming.ts:134–155
  evidence: Start with suggested -001, type GDG1, receive QC_INTERNAL_BATCH_TAKEN and let the replacement GET fail. The hook preserves GDG1, leaving filled.current at -001. Paste -001 over GDG1 and click Coba Lagi. Line 140 skips the edit because the pasted text equals filled.current. A successful retry returning -003 overwrites the explicit choice at line 148. Even a multi-keystroke edit ending at -001 falls through lines 152–154. This can change a valid number because another Incoming can manually take -002 while -001 remains free (BR58). The new retry test only edits to GDG2.
  fix: Track user changes separately from the last automatic string. Cancel pending replacement on an actual user edit and preserve that override in the ordinary fill path. Test pasting the original suggestion after a failed replacement and assert the submitted number.

Coverage: Reviewed all nine paths in 7dee5b3ae..899928c40, both prior records, the affected T15–T17 requirements, dialog callers, scoped query and TanStack Query behavior. Verified sent versus untouched lot numbers on refresh and reopen, pre-send cancellation, cached date changes, retries and both one-column layouts. The security record reports PASS on bf4b76b1f.
### Coverage (owasp.md)
- Idempotency: not found. Checked held attempt display and unchanged replay body and key.
- Race conditions: found F1 and F2 during suggestion reads.
- N+1: not found. One suggestion hook per dialog, no per-row request.
- A01 Access control / API1 / API5 / API7: not found. Checked scoped keys, fixed paths and unchanged action guards. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: not found. Lot numbers render as React text.
- A06 Insecure design / API6: not found. No new authority or sensitive action.
- A07 Authentication / API2: not found. Checked session scope in query keys and read guards.
- A08 Data integrity: found F1 and F2 in the number available for submission.
- A09 Logging and alerting: n/a, no logging change.
- A10 Exceptional conditions: found F2 after a failed replacement and retry.
- API3 Object properties: not found. The display helper adds no request field.
- API4 Resource consumption: not found. Checked shared reads and bounded lot iteration.
- API9 Inventory: n/a, no route change.
- API10 Third-party APIs: n/a, no external integration change.
Limitations: Static FE delta review at 899928c40. No files changed. No tests, gates or browser runs per dispatch. Actual viewport rendering and merged backend behavior remain unverified.

## Dispositions (orchestrator, 2026-12-21)

- F1, F2: accepted; fix dispatch D with a required design (an explicit user-edit flag from the field change handler; automatic values only from a read whose `dataUpdatedAt` follows the activation).

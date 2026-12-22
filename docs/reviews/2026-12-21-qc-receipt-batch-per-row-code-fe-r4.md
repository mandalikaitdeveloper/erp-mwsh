# CODE review fe r4 — QC batch per box line and internal batch number

- Reviewed commit: `95338d5f2` (delta `899928c40..95338d5f2`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review-fe`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) workers, track fe
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-fe-r3.md`

## Reply

Verdict: REVISE
Summary: [Certain] The two round-three examples are fixed. Reactivating a refused manual number can still leave it in the field after a successful replacement read. Reactivating a cached query after a failed read can also send two GETs.

Findings:
- id: F1
  severity: medium
  rule: BR59, AC80, AC81, T15
  path: apps/web/src/features/qc/incoming/use.incoming.ts:132–137,172–190
  evidence: Type GDG1, receive QC_INTERNAL_BATCH_TAKEN and let the replacement GET fail. Uncheck the only marked line and recheck it in the same dialog on the same date. The hook drops the generation at line 135, including replacing. The new generation defaults to replacing=false at line 101. userEdited remains true from the original edit. Even when the new GET returns -003, line 190 skips the fill. Both dialogs can submit the refused GDG1 again. The test at use.incoming-internal-batch.test.tsx:469 retries directly, and line 500 rechecks only an untouched number.
  fix: Keep the pending refusal separately from the read being cancelled. Carry it across an uncheck and recheck for the same key and dialog. Clear it on successful replacement, a subsequent field edit, key change or reset. Assert the submitted number after rechecking, with and without a post-refusal edit.
- id: F2
  severity: medium
  rule: FT05, FQ07
  path: apps/web/src/features/qc/incoming/use.incoming.ts:120–121,162–169,216–222
  evidence: Get -001, uncheck and recheck, let that refresh return 429, then uncheck and recheck again. TanStack Query 5.104.0 retains the data and invalidates it on failure (query.ts:864–878). An invalidated query stays stale with Infinity (query.ts:473–485). Re-enabling starts a GET in queryObserver.ts:224–235,876–897. The new effect immediately refetches with cancelRefetch=true. With cached data this cancels the first result and starts a second GET (query.ts:594–609). The service passes only isCurrent to apiFetch (incoming.service.ts:99), so both requests go out. This can discard a successful response and expose another 429. The one-GET claim in the updated security record misses this case.
  fix: Give activation a single fetch path through TanStack Query. Retire obsolete reads on deactivation and reuse a read already started for this activation, including on release after a refusal. Test success, failed refresh, then reactivation with a delayed response. Assert exactly three service calls in total and update the security record.

Coverage: Reviewed all six changed files in 899928c40..95338d5f2, earlier dispositions, T15–T17, BR57–BR59, BR61, AC79–AC82, both dialogs, InputForm and the installed query implementation. The higher update count excludes cached data within the same millisecond. Preserving an edit across dates matches ui.md:130. The security record reports PASS on 8951066db.
### Coverage (owasp.md)
- Idempotency: not found. Checked held values and unchanged replay payloads and keys.
- Race conditions: found F1 and F2 during reactivation.
- N+1: not found. The duplicate GET in F2 is independent of row count.
- A01 Access control / API1 / API5 / API7: not found. Checked scoped query keys and fixed paths. Tenant isolation is n/a under S09.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: not found. Both dialogs render numbers as text.
- A06 Insecure design / API6: not found. No new authority or write action.
- A07 Authentication / API2: not found. Checked scope changes and cancellation guards.
- A08 Data integrity: found F1 in the value available for resubmission.
- A09 Logging and alerting: n/a, no logging change.
- A10 Exceptional conditions: found F1 and F2 after failed reads.
- API3 Object properties: not found. Edit tracking adds no wire field.
- API4 Resource consumption: found F2 in duplicate suggestion reads.
- API9 Inventory: n/a, no route change.
- API10 Third-party APIs: n/a, no external integration change.
Limitations: Static FE delta review at 95338d5f2. No files changed. No tests, gates or browser runs per dispatch. Runtime request counts and merged backend behavior remain unverified.

## Dispositions (orchestrator, 2026-12-21)

- F1, F2: accepted; fix dispatch E with a simplified required design (one explicit fetch path, `enabled: false`; a separate `pendingRefusal`). Round 5 is the last round under the cap.

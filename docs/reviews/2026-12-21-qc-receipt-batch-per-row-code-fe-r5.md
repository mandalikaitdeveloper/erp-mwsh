# CODE review fe r5 — QC batch per box line and internal batch number

- Reviewed commit: `e43bc29d1` (delta `95338d5f2..e43bc29d1`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review-fe`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) workers, track fe
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-fe-r4.md`

## Reply

Verdict: REVISE
Summary: [Certain] Both round-four scenarios are fixed at e43bc29d1. The new hook still starts the request from a React effect, and a backward clock adjustment can make a cached answer count as a fresh replacement.

Findings:
- id: F1
  severity: medium
  rule: FT05
  path: apps/web/src/features/qc/incoming/use.incoming.ts:125–153
  evidence: The effect dispatches show, which sets LOADING and immediately calls client.query. Its promise writes the answer into machine.current and forces a render. This is an effect-driven fetch under FT05. For example, close Terima Fisik with a marked line and reopen without an attempt. IncomingReceiveDialog stays mounted (incoming-detail.tsx:298). Its first open render still has the old mark and date (incoming-receive-dialog.tsx:174–181). The hook effect sends a GET before the later form reset at lines 194–195 removes that mark. Cancellation cannot retract it because incoming.service.ts:99 passes only isCurrent to apiFetch. Marking a line in the reset form sends another GET.
  fix: Start the single read from the actual activation events, after the dialog reset, or use a declarative query keyed to the activation as the sole read path. Keep pendingRefusal separate. Test closing with a marked line, reopening on an unmarked form and marking again. Assert zero additional calls until that new mark and one then.
- id: F2
  severity: low
  rule: BR59, AC80, T15
  path: apps/web/src/features/qc/incoming/use.incoming.ts:139–141
  evidence: Cache -001 at 10:05, correct the device clock to 10:00, then receive QC_INTERNAL_BATCH_TAKEN for -001. TanStack Query 5.104.0 uses updatedAt + staleTime minus Date.now() (utils.ts:136–137, query.ts:473–485). With staleTime zero that still leaves five minutes. queryClient.ts:589–595 returns the cached -001 without a GET. The answer clears pendingRefusal at internal-batch-suggestion.ts:99–104. The previous explicit refetch bypassed this freshness test.
  fix: Invalidate the exact suggestion key with refetchType none before starting the single client.query. Test a future dataUpdatedAt and assert a second service call and a fresh replacement.
- id: F3
  severity: low
  rule: -
  path: docs/reviews/2026-12-21-qc-receipt-batch-per-row-fe-security.md:15–23,225–226
  evidence: The record equates one query with one GET and says a refused value requires retyping before resubmission. MakeQueryClient retries a 503 twice (lib/query.ts:8–13, queryClient.ts:583–585,1025). A 429 skips retries. After a failed replacement the typed GDG1 stays in the field (internal-batch-suggestion.ts:97,119). The submit button checks busy and detailRead only (incoming-receive-dialog.tsx:373), and lines 263–266 build the request from the unchanged field.
  fix: Describe one explicit query start per activation and the inherited retry policy. Limit the replacement guarantee to a successful fresh answer without an intervening edit.

Coverage: Checked all eight changed paths in 95338d5f2..e43bc29d1, the earlier dispositions, T15–T17, both dialog callers, the scoped query factory and the installed Query 5.104.0 source. Round-four F1 now preserves pendingRefusal across a same-key recheck and tests both submitted values. F2 removes competing observer and manual reads and tests exactly three service calls for success, 429 and delayed success. The security record reports PASS on 0a2e8e99b.
### Coverage (owasp.md)
- Idempotency: not found. Checked held values and unchanged replay payloads and keys.
- Race conditions: not found in the round-four sequences. Checked cancellation, stale completions, holds and post-refusal edits.
- N+1: not found. Reads do not scale with row count.
- A01 Access control / API1 / API5 / API7: not found. Checked scoped keys and fixed paths. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: not found. Both dialogs render the number as text.
- A06 Insecure design / API6: not found. No new write or authority.
- A07 Authentication / API2: not found. Checked session scope and cancellation guards.
- A08 Data integrity: found F2 in the replacement shown after clock correction. Server uniqueness still applies.
- A09 Logging and alerting: n/a, no logging change.
- A10 Exceptional conditions: found F2 and the evidence discrepancy in F3. Checked failure, retry and replacement.
- API3 Object properties: not found. The state machine adds no wire field.
- API4 Resource consumption: found F1 on reopen. F3 distinguishes retries from duplicate query starts.
- API9 Inventory: n/a, no route change.
- API10 Third-party APIs: n/a, no third-party integration change.
Limitations: Static read-only FE delta review at e43bc29d1. No tests, gates or browser runs per dispatch. Runtime counts and merged backend behavior were not independently verified.

## Dispositions (orchestrator, 2026-12-21)

- Round 5 is the review cap. F1 (medium, FT05) stays open after the cap: the pipeline stops for the user decision (orchestrator → Stop rules).
- F2, F3 (low): accepted.
- User decision (2026-12-21): fix F1–F3 and run one more CODE review round (r6) on the fix delta, past the cap. Fix dispatch F.

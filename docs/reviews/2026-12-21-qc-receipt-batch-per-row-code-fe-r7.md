# CODE review fe r7 — QC batch per box line and internal batch number

- Reviewed commit: `be2de6846` (delta `aab8edbf6..be2de6846`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review-fe`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) workers, track fe
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-fe-r6.md`; the last extra round allowed by the user

## Reply

Verdict: REVISE
Summary: [Certain] Round-six F1 remains open in both dialogs at be2de6846. F2 and F3 are resolved. The replacement starts after acknowledgement, but a React effect still starts the query.

Findings:
- id: F1
  severity: medium
  rule: FT05
  path: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:248-255
  evidence: On a first-send or resend QC_INTERNAL_BATCH_TAKEN, the receive useEffect acknowledges the refusal and directly calls suggestion.replace(). The batch dialog at incoming-batch-dialog.tsx:196-205 passes the same call to useQCRefusal, whose useEffect invokes it at apps/web/src/features/qc/use.qc-command.ts:91-95. Both calls synchronously reach start(date), apply(show), and client.query at use.incoming.ts:189-194,162,148. This contradicts docs/reviews/2026-12-21-qc-receipt-batch-per-row-fe-security.md:17. The new lockedAtRead assertions only establish that the field remains disabled during that effect.
  fix: Start the read in the submit or resend completion path after confirming and acknowledging the matching refusal, or use a declarative query. Preserve one fresh read, the edit guard, and the focus effect. Align the security record and test the trigger independently of the field lock.

Coverage: Checked all eight changed paths in aab8edbf6..be2de6846 and the three round-six dispositions. F2 now describes pre-existing reads and retries during a hold, consistent with lib/query.ts:8-13. T15 at 9fd735c6e matches incoming-detail.tsx:340-343 and the new session test. The test checks dialog closure, rejection of the old answer, and a new read only after marking again.
### Coverage (owasp.md)
- Idempotency: not found. Checked acknowledgement, held payloads and replay keys.
- Race conditions: not found. Checked cancellation, activation IDs, edit guards and old-session answers.
- N+1: not found. No per-row read.
- A01 Access control / API1 / API5 / API7: not found. Checked scoped keys and fixed request paths. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: not found. Refused numbers render as text.
- A06 Insecure design / API6: not found. No new write or authority.
- A07 Authentication / API2: not found. Checked session revision and scope guards.
- A08 Data integrity: not found. Checked stale answers and held values.
- A09 Logging and alerting: n/a, no logging change.
- A10 Exceptional conditions: found F1 in confirmed refusal handling.
- API3 Object properties: n/a, no wire change.
- API4 Resource consumption: not found. Checked query starts and bounded retries.
- API9 Inventory: n/a, no route change.
- API10 Third-party APIs: n/a, no integration change.
Limitations: Static FE delta review only. No tests, gates or browser checks ran per dispatch. The security record reports check:security passed on e75d11d13.

## Dispositions (orchestrator, 2026-12-21)

- F1 (medium, FT05): accepted as a risk by the user (2026-12-21). QC delivers a confirmed refusal through the pre-existing useEffect of `useQCRefusal` (`66ba6706f:apps/web/src/features/qc/use.qc-command.ts:91-95`); no other event carries it. The replacement read starts once, after acknowledge releases the slot, and its tests pass. A refactor of the command slot to callbacks is a follow-up item outside this plan.
- The security record text about the trigger is corrected (fix dispatch H). The fe track CODE loop closes at `be2de6846` plus that record commit.

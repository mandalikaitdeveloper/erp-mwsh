# CODE review fe r6 — QC batch per box line and internal batch number

- Reviewed commit: `aab8edbf6` (delta `e43bc29d1..aab8edbf6`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review-fe`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) workers, track fe
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-fe-r5.md`; this round runs past the cap by user decision

## Reply

Verdict: REVISE
Summary: [Certain] The reopen regression and round-five F2 and F3 are fixed at aab8edbf6. Round-five F1 remains open because both dialogs still start the replacement query from an effect.

Findings:
- id: F1
  severity: medium
  rule: FT05
  path: apps/web/src/features/qc/incoming/use.incoming.ts:181-186
  evidence: After QC_INTERNAL_BATCH_TAKEN, the release render runs the effect at incoming-receive-dialog.tsx:240-245 or incoming-batch-dialog.tsx:217-222. Each calls suggestion.replace(). The changed replace now deactivates and immediately calls activate(). That forces show into loading and starts client.query synchronously at use.incoming.ts:135-144,154-159. No form event starts this read. The new reopen test covers the original stale mark, but the required no-effect read path still fails for both first-send and resend refusals.
  fix: Start the replacement from the confirmed refusal event after the command slot releases, or use a declarative query for that event. Keep only focus handling in the effect. Preserve one fresh post-refusal query and the edit guard in both dialogs.
- id: F2
  severity: low
  rule: FS12, FQ07
  path: docs/reviews/2026-12-21-qc-receipt-batch-per-row-fe-security.md:24-25,153-165
  evidence: The record says a hold stops the read and cancels its answer. The delta removes hold cancellation. The new test at use.incoming-internal-batch-transitions.test.tsx:81-95 explicitly accepts an answer during the hold and fills it on release. A 503 before a manual entry and a lost save can also retry during the hold. MakeQueryClient allows two retries (lib/query.ts:8-13), and held only gates activation and display (use.incoming.ts:154-173). The replay body and key stay fixed.
  fix: Reconcile the record with the intended hold behavior. Document that earlier queries can finish or retry while held and that their answers stay hidden until release. If zero GETs during a hold remains required, cancel the running query on send and test a pending retry with the production policy.
- id: F3
  severity: low
  rule: T15, FQ01
  path: apps/web/src/test/qc/incoming/use.incoming-internal-batch.test.tsx:155-174
  evidence: T15 in docs/plans/2026-12-21-qc-receipt-batch-per-row.md:57 requires another read on a scope change with the same slug and date. The changed test now asserts one call after the scope change and adds an uncheck and recheck before the second call. The page remounts on session revision (incoming-detail.tsx:340-343), which limits the impact. The test no longer verifies the written T15 condition.
  fix: Record the revised scope behavior in T15 and verify the page remount discards the previous session and reads only on the next mark. If the original condition stands, use an explicit session event for a still-live field.

Coverage: Reviewed all 11 changed paths in e43bc29d1..aab8edbf6 against the round-five dispositions, T15-T17, both dialogs, the form subscription and Query 5.104.0. Exact invalidation precedes the freshness check. The future timestamp regression asserts two service calls and a new answer. The revised record distinguishes query starts from retries and qualifies replacement after failure or editing. Security evidence reports PASS on b4a4a6341.
### Coverage (owasp.md)
- Idempotency: not found. Checked held values, replay payloads and keys.
- Race conditions: checked cancellation, delayed completions, edit guards and the hold behavior in F2.
- N+1: not found. No query per row.
- A01 Access control / API1 / API5 / API7: not found. Checked scoped keys and fixed request paths. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: not found. Numbers render as text.
- A06 Insecure design / API6: not found. No new write or authority.
- A07 Authentication / API2: checked session remount and scope guards. F3 concerns test coverage.
- A08 Data integrity: not found. Checked stale values, replacement and manual edits.
- A09 Logging and alerting: n/a, no logging change.
- A10 Exceptional conditions: found F1 on refusal and F2 in the hold evidence.
- API3 Object properties: not found. No wire change.
- API4 Resource consumption: found F2 on possible retries during a hold.
- API9 Inventory: n/a, no route change.
- API10 Third-party APIs: n/a, no integration change.
Limitations: Static read-only FE delta review at aab8edbf6. No tests, gates or browser runs per dispatch. Runtime counts and integrated backend behavior were not independently verified.

## Dispositions (orchestrator, 2026-12-21)

- F1 (medium, FT05) stays open after the extra round: the pipeline stops for the user decision.
- F2 (low): accepted; the hold behavior stays as built and the security record is corrected.
- F3 (low): accepted; the revised scope behavior stands (a session revision remounts the dialog), the plan T15 text is updated, and a remount test is added.
- User decision (2026-12-21): fix F1–F3 and run round 7 on that delta only. Fix dispatch G.

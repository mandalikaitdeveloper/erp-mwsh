# CODE review r3 — flaky-races-focus

- Reviewer: codex gpt-6-luna high, through an Orca worker (dispatch ctx_7158d602371d) in the detached review worktree `../ERP-FLAMBOYAN-flaky-review`; `git status` empty after the review.
- Reviewed commit: cdd4abc37 (delta 88ebf7861..cdd4abc37: the M74-4 holder timeout, L712, plan Design 6)
- Prompt: /tmp/flaky-races-focus/review/code-r3-orca.spec

Verdict: REVISE
Summary: [Certain] M74-4 root cause and the reported RED/GREEN evidence align with the timeout change. The longer shared holder timeout leaves unprotected callers able to retain locks for up to 180 seconds after a failed assertion.

Findings:
- id: F1
  severity: medium
  rule: T07
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.fixtures.ts:156
  evidence: `holdRows` now times out at 180 seconds. Callers such as `recommendation-approval.approve.test.ts:570-581` and `recommendation-approval.approve.order.test.ts:367-378` release only after `waitUntilBlocked()` succeeds and have no per-file `afterEach` cleanup; if that wait or an earlier assertion throws, the holder remains open until transaction timeout. A following test can block during fixture cleanup or on the retained row lock.
  fix: Make every `holdRows` caller release and await its holder in `finally`, or add file-level cleanup that tracks all holders; then keep the holder timeout above the longest intended test.

Coverage: Files checked in the delta: `.agents/skills/backend-testing/references/integrity.md`, both changed test files, `docs/lessons/L712-lock-holder-outlives-test.md`, `docs/lessons/README.md`, and the changed plan mini. Also checked all `holdRows` and `holdUnitWhenGranted` callers, prior review records, relevant backend rule catalogs, backend testing policy, and checklists.
- Idempotency: n/a: no endpoint, effect, or request key changes.
- Race conditions: found: F1; checked holder timeout and release paths for callers, including M74-4 and M74-5.
- N+1: not found: the delta adds no per-row query or API call; checked the changed test paths.
- A01 Access control / API1 / API5 / API7: n/a: no route, authorization, object scope, or outbound URL changes.
- A02 Misconfiguration / API8: n/a: no runtime configuration or route surface changes.
- A03 Supply chain: n/a: no dependency or package changes.
- A04 Cryptography: n/a: no secret, credential, or cryptographic code changes.
- A05 Injection: not found: checked the changed test SQL; it remains tagged and uses no new user input.
- A06 Insecure design / API6: n/a: no business flow or endpoint changes.
- A07 Authentication / API2: n/a: no authentication changes.
- A08 Data integrity: n/a: no production mutation or history behavior changes.
- A09 Logging and alerting: n/a: no logging or alerting changes.
- A10 Exceptional conditions: found: F1 describes holder cleanup on test failure.
- API3 Object properties: n/a: no request or response schema changes.
- API4 Resource consumption: n/a: no endpoint, query, or request limit changes.
- API9 Inventory: n/a: no route or integration inventory changes.
- API10 Third-party APIs: n/a: no third-party call changes.
Limitations: I did not run tests or gates, as instructed. The RED/GREEN and full-suite observations are recorded in the plan but were not independently reproduced; no module docs apply to this test-code-only delta.

## Dispositions

- F1 (medium, T07): accepted. `holdRows` keeps its 30 s default and takes an optional `timeout`. Only `recommendation-cross-track.approve-races.test.ts`, which releases every tracked holder in `afterEach`, passes 180 s. Fix dispatch to the BE worker (Orca ctx_d3c9878e7cb4). Lesson: L712 rule narrowed to files that release every holder in cleanup.

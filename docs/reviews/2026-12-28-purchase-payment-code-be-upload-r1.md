# CODE review r1 — purchase-payment be-upload

- Reviewed commit: `6b4a699052` (diff `207bbd2262..6b4a699052`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca worker)

## Reply — pu5-beupload-c1-s1

Verdict: REVISE  
Summary: [Certain] The upload behavior follows the documented replay rule, and I found no open high or medium security issue. The missing-key response conflicts with T15’s stated status.

Findings:
- id: pu5-beupload-c1-s1-F1
  severity: low
  rule: -
  path: apps/api/src/test/purchase/po/term-document/term-document.routes.test.ts:139
  evidence: T15 in `docs/plans/2026-12-28-purchase-payment.md` specifies “400 without `idempotency_key`”; this test expects 422, and the controller maps schema failures to `ValidationError`.
  fix: Align T15 with the intended 422 response, or change the implementation and test if 400 is required.

Coverage:
- Idempotency: not found — checked key scope, canonicalization, request hash, unique-race recovery, replay-before-guards, deleted-row replay, and replay/conflict/parallel tests.
- Race conditions: not found — checked PO row locking, replay under the lock, unique constraint recovery, and parallel upload coverage.
- N+1: not found — the upload path has no query inside a row loop.
- A01 Access control / API1 / API5 / API7: not found — checked route guards, category permission checks before replay and under lock, and PO/term scoping; no user-supplied URL fetch.
- A02 Misconfiguration / API8: not found — checked the upload body limit and timeout as unchanged route behavior.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — the SHA-256 digest supports request replay comparison; no secret or credential handling changed.
- A05 Injection: not found — checked Prisma-only queries, generated storage keys, and user text in the activity message. The existing title logging concern is documented as pre-existing in the security evidence.
- A06 Insecure design / API6: not found — checked server-owned actor and storage fields, invoice validation, abuse cases, and database-backed idempotency.
- A07 Authentication / API2: n/a — no authentication flow changed.
- A08 Data integrity: not found — checked the transactional document and change-row writes, and activity logging only for a non-replayed upload.
- A09 Logging and alerting: not found — checked the new activity-log path and S3 cleanup warning; the evidence identifies the pre-existing title logging concern.
- A10 Exceptional conditions: not found — checked validation paths, unique-conflict recovery, and S3 cleanup after post-upload failures.
- API3 Object properties: not found — checked strict response shape and server-owned actor, status, and storage key.
- API4 Resource consumption: not found — checked file-size limits and absence of per-row work.
- API9 Inventory: n/a — no public route or integration inventory changed.
- API10 Third-party APIs: n/a — no third-party API consumption changed.

Limitations: I did not run tests or gates, as requested. The security evidence reports passing affected tests and a security scan; I did not independently verify those runs.

## Reply — pu5-beupload-c1-s2

Verdict: APPROVED  
Summary: No open high or medium findings. [Certain] The reviewed tests cover the upload replay, deleted-row replay, permission checks, invoice validation, and concurrent same-key uploads.

Findings:
- None.

Coverage: Read AGENTS.md, CLAUDE.md, docs/product-context.md, the purchase payment module docs, the plan’s Ownership row and T14–T17 tasks, all changed files, and the supplied diff. Checked the backend rule catalog, OWASP report rows, backend code/security/auth checklists, and testing policy. Reviewed AC27, AC28, AB5, BR11, idempotency, race conditions, N+1, authorization, activity logging, and the replay-after-delete rule.

Limitations: Did not run tests or gates as instructed. Accepted the worker report’s test and scan evidence without independently verifying command output.

## Dispositions

- pu5-beupload-c1-s1-F1 (low): accepted as a plan text error. api.md (field table, `idempotency_key` → 422 at `idempotency_key`) and the project validator answer 422; the plan T15 Verification said 400. The orchestrator corrected the plan text; no code change. Lows only, so the round counts as APPROVED. Track be-upload settled.

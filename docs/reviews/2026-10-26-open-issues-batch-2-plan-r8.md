# PLAN review r8 — open issues batch 2

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-fable-5-1). Reviewed commit: `4b59b99c`. Earlier rounds: `…-plan-r1.md` to `…-plan-r7.md`.

## Reviewer reply

Verdict: APPROVED

Summary: [Certain] R7 F1 fixed: T12 now lists `purge.queue.test.ts` and queue option verification. No open high or medium findings in plan at `4b59b99c`.

Findings:
- None.

Coverage:

### Coverage (owasp.md)
- Idempotency: found: N2 and T9 cover replay, parallel same-key requests, allocation gaps, and exhaustion; implementation remains unverified at PLAN stage.
- Race conditions: found: T9 covers parallel sequence allocation; T11 covers attachment cap under document lock; N2 requires stop API and worker before migration, preventing old/new allocator overlap.
- N+1: found: N6 specifies one batch read of up to 200 rows; per-row S3 deletes and updates are explicit. Implementation remains unverified.
- A01 Access control / API1 / API5 / API7: found: T5 specifies service authorization, 401/403, and `is_system` bypass tests; T7 specifies UI gating. No user-supplied URL planned; tenant isolation n/a under S09.
- A02 Misconfiguration / API8: n/a: no security configuration or public-route change planned.
- A03 Supply chain: n/a: no dependency change planned.
- A04 Cryptography: n/a: no authentication or cryptography change planned.
- A05 Injection: found: N2 specifies regex-filtered, tagged-SQL backfill and enum cast; migration SQL remains unverified.
- A06 Insecure design / API6: found: T9 covers replay and sequence exhaustion; T11 covers total attachment cap; T12 covers partial S3 failure and retry.
- A07 Authentication / API2: n/a: no login, credential, or refresh change planned.
- A08 Data integrity: found: N2 specifies unique numbering, prefix-based backfill, bounded sequence values, and stop-migrate-start rollout; T12 retains tombstone metadata.
- A09 Logging and alerting: found: N6 requires purge-count logging; repo has no alerting rule.
- A10 Exceptional conditions: found: T9 covers exhaustion and gaps; T12 covers S3 failure and BullMQ retry.
- API3 Object properties: found: T5 specifies actor authorization and mapped response DTO; implementation remains unverified.
- API4 Resource consumption: found: Division query has `take` maximum 500; N6 caps purge at 200 rows per run.
- API9 Inventory: found: T13 updates Postman collection; no public route planned.
- API10 Third-party APIs: found: T12 covers S3 delete failure and retry.

Coverage: Read required instructions, full plan, reviews r1–r7, cited source files, backend/frontend rule catalogs and referenced data rules, OWASP checklist, DESIGN, discovery §5, testing policy, and requested review/auth skill checklists. Checked N1, N2, #114, #136, task ownership, dependencies, contract order, skills, verification, and the three integrity classes.

Limitations: Did not run tests or gates per instruction. Migration SQL, implementation behavior, runtime security, and visual evidence remain unverified at PLAN stage.

## Dispositions

No findings. The plan at `4b59b99c` is approved by the reviewer; the user approval and the execution mode follow.

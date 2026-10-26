# PLAN review r5 — open issues batch 2

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-fable-5-1). Reviewed commit: `27dea15a`. Earlier rounds: `…-plan-r1.md` to `…-plan-r4.md`.

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** T5 now covers unauthorized `"all"` and `is_system` access, closing R4 F1. T12 names J05 but does not verify BullMQ retry configuration for purge failures.

Findings:
- id: F1
  severity: low
  rule: J05
  path: docs/plans/2026-10-26-open-issues-batch-2.md:111
  evidence: T12 requires a service failure test and processor test, but does not verify queue retry options. J05 requires BullMQ `attempts` and exponential `backoff`; service-level failure handling alone does not prove failed jobs retry.
  fix: Add verification for purge queue retry settings, including `attempts` and exponential `backoff`.

Coverage: Read AGENTS.md, CLAUDE.md, product context, full plan, prior reviews R1–R4, discovery §5, testing policy, requested source files and applicable rule catalogs/checklists. Verified N2 bounds, SQL backfill prefixes and rollout order; T5 authorization cases; N1 height chain; #136 total cap and purge batch; task ownership, dependencies, contract order, required skills and verification. No tests or gates run.

### Coverage (owasp.md)
- Idempotency: found: T9 plans same-key parallel replay and posting-failure gap; implementation remains unverified.
- Race conditions: found: T9 covers parallel number allocation; N2 requires stop-migrate-start rollout; T11 relies on document lock for attachment cap.
- N+1: found: N6 specifies one batch read of up to 200 rows, then S3 delete and update per row; implementation remains unverified.
- A01 Access control / API1 / API5 / API7: found: T5 plans service authorization for `"hidden"` and `"all"`; T7 plans UI gating. Tenant isolation n/a (S09); no user-supplied outbound URL planned.
- A02 Misconfiguration / API8: n/a: no security configuration change planned.
- A03 Supply chain: n/a: no dependency change planned.
- A04 Cryptography: n/a: no authentication or cryptography change planned.
- A05 Injection: found: N2 specifies prefix regex and typed SQL backfill; migration SQL remains unverified.
- A06 Insecure design / API6: found: T9 covers sequence replay and exhaustion; T11 covers total attachment cap; T12 covers S3 failure. Queue retry options remain unverified (F1).
- A07 Authentication / API2: n/a: no login or credential change planned.
- A08 Data integrity: found: N2 specifies unique document numbering and controlled rollout; T12 marks successfully purged objects while retaining tombstones.
- A09 Logging and alerting: found: N6 requires purge counts logged; repo has no alerting rule.
- A10 Exceptional conditions: found: T9 plans exhaustion and gap cases; T12 plans S3 failure handling. BullMQ retry settings remain unverified (F1).
- API3 Object properties: found: T5 plans actor authorization; response mapping remains unverified.
- API4 Resource consumption: found: N6 caps each purge run at 200 rows.
- API9 Inventory: found: T13 updates Postman collection; no public route planned.
- API10 Third-party APIs: found: T12 tests S3 deletion failure and retry behavior.

Limitations: Migration SQL, implementation, runtime behavior, security evidence, and visual evidence unavailable at PLAN stage. No tests or gates run.

## Dispositions

- F1 (low, J05): accepted. T12 Verification now reads back the repeatable job options: fixed `jobId`, `tz`, `attempts: 3`, exponential `backoff` 60 s.

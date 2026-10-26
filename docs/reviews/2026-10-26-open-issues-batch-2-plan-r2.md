# PLAN review r2 — open issues batch 2

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-fable-5-1). Reviewed commit: `5b1721e6`. Earlier round: `2026-10-26-open-issues-batch-2-plan-r1.md`.

## Reviewer reply

Verdict: REVISE  
Summary: N2’s exhaustion boundary and rollout order fix r1 findings F1 and F2. The backfill references a nonexistent column, and T12 omits the service layer required by its job skill.

Findings:
- id: F1
  severity: medium
  rule: D01, D13
  path: docs/plans/2026-10-26-open-issues-batch-2.md:131-133
  evidence: Backfill selects and groups by `type`, but `StockConditionDocument` has no `type` field; its columns include `operation`, `entity_type`, and `document_number` (`apps/api/prisma/schema.prisma:1030-1055`). Migration cannot run as written.
  fix: Derive `RJF`/`RJR` from the existing document number prefix, or define another valid source; specify grouping and verify backfill against both number formats.
- id: F2
  severity: medium
  rule: A04, J06, T01
  path: docs/plans/2026-10-26-open-issues-batch-2.md:111
  evidence: T12 assigns purge behavior to queue and processor files, but lists no service file. `backend-jobs` requires service function first, then a processor that validates payload and calls the service (`.agents/skills/backend-jobs/SKILL.md:33-46, 70-81`). Current findings identify `deleteObject` and activity-log cleanup primitives, but no stock attachment purge service (`docs/plans/2026-10-26-open-issues-batch-2.md:79-94`).
  fix: Add purge logic to an owning feature service and include that service plus service tests in T12; keep processor limited to payload parsing and service invocation.
- id: F3
  severity: low
  rule: FU03
  path: docs/plans/2026-10-26-open-issues-batch-2.md:102
  evidence: T3 cites `DS-xxx`, which is not a rule ID. Design notes set the table and shell height behavior, but task does not name the applicable DS rule.
  fix: Replace placeholder with the applicable DS rule, or use `-` if no DS rule applies.

Coverage: Read `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, full plan, r1 review, discovery §5, required source files, backend/frontend rule indexes and relevant detail rules, `docs/DESIGN.md`, testing policy, and the six requested review/auth skills. N1: `h-dvh`/`100dvh` are specified; shell `h-screen` and table `max-h-[600px]` confirm cited constraints. No matching viewport-height DS rule found. #114: plan specifies service actor checks and 403 tests; route middleware currently has read permission, so list authorization must remain in service. Idempotency: N2 preserves replay checks; T9 includes parallel same-key replay, gaps, and boundary tests. Races: T9 covers parallel allocation and failure gaps; T11 checks total cap under document lock. N+1: purge bound is 200; plan does not specify query-per-row review.  
### Coverage (owasp.md)
- Idempotency: found: N2 replay checks and T9 same-key parallel replay; implementation still needs verification.
- Race conditions: found: N2 separates allocation transaction and posting; rollout overlap is addressed by stop, migrate, start order. T9 and T11 include parallel scenarios.
- N+1: not found: reviewed listed queries and purge plan; no explicit query-per-row review is planned for purge.
- A01 Access control / API1 / API5 / API7: found: #114 requires service authorization for hidden/all; T5 tests unauthorized access and system bypass. No user-supplied URL planned. Tenant n/a (S09).
- A02 Misconfiguration / API8: n/a: no security configuration or public route change planned.
- A03 Supply chain: n/a: no dependency change planned.
- A04 Cryptography: n/a: no authentication or cryptography change planned.
- A05 Injection: found: migration backfill SQL references nonexistent `type` column; tagged-query and backfill correctness need correction.
- A06 Insecure design / API6: found: purge lacks planned owning service layer; see F2.
- A07 Authentication / API2: n/a: no login or credential change planned.
- A08 Data integrity: found: invalid backfill column blocks migration; see F1.
- A09 Logging and alerting: not found: T12 tests logging count, but no alerting requirement; repository rules provide no alerting rule.
- A10 Exceptional conditions: found: T12 covers S3 deletion failure retry; migration SQL cannot execute as specified; see F1.
- API3 Object properties: not found: T5 tests actor permission; response mapping requires implementation review.
- API4 Resource consumption: found: N6 caps purge at 200; no per-request API limit change planned.
- API9 Inventory: n/a: no new route or integration planned.
- API10 Third-party APIs: n/a: no third-party API consumption change planned.

Limitations: Plan review only. Migration SQL, implementation, tests, gates, and runtime behavior unavailable; no tests or gates run.

## Dispositions

- F1 (medium, D01/D13): accepted. The backfill now derives the type from the `document_number` prefix with a regex filter and a cast to the new enum. T8 verifies it on `_test` with one row per type. Plan N2 updated.
- F2 (medium, A04/J06/T01): accepted. T12 now owns `reject/purge/purge.{service,queue,processor}.ts` with a service test and a processor test; the processor parses the payload and calls the service.
- F3 (low, FU03): accepted. T3 rules are now `FU02, FU03, FU04, FQ02`; no DS rule applies to viewport height.
- Coverage note (N+1 in purge): accepted as a note in N6 (one batch read, per-row S3 delete and update).

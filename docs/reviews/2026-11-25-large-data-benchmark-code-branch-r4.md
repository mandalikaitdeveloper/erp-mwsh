# CODE review r4 — large-data benchmark (Amendment 1 delta, Standard)

Reviewed commit: `8e5edd7d8` (delta `449e168f0..8e5edd7d8`, this branch's files only) · Reviewer: Codex (Orca worker) `gpt-6-luna`, effort `medium` · Dispatch: `ctx_028b6abb4011`

## Reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] HEAD is 8e5edd7d8, and the Amendment 1 code, additive migration, plan test, benchmark comparison, and lesson renumbering are consistent. [Certain] One stale module-data statement contradicts the committed migration. Replace that statement before approval; no code or test issue was found.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/modules/activity-log/data.md:4
  evidence: The file says "No migration in this change." The branch adds migration `20261125103308_logging_activities_trgm` for the same LoggingActivity indexes described in this file at line 10.
  fix: Remove the stale sentence or state the migration path and its index change.

Coverage: Read `/tmp/large-data-benchmark/review-8e5edd7d8.delta.diff`; `report.ts` and its report tests; `schema.prisma`; migration SQL; `activity-log-index-plans.test.ts`; plan Amendment 1 and ledger; benchmark r5 before/after section; ADR 0014; activity-log data docs; benchmark playbook; lessons L298/L299 and index L289-L299; security evidence; backend rules D01, D02, D06, D09, D12-D14, G11, S11, T05, T07, T09; backend code/security/database review checklists; and all OWASP coverage rows. Migration contains only two `CREATE INDEX` statements; no data changes or DROP statements. No query-per-row pattern or new idempotency/race behavior was introduced. `activity-log-index-plans.test.ts` executes the current `listActivityLogs` function body, checks both result count and two query plans, requires the expected index in each plan, and rejects a Seq Scan on `logging_activities`; it cannot pass with missing queries or absent indexes.

### Coverage (owasp.md)
- Idempotency: not found: changed code adds no stock, money, or document post; existing benchmark writes use per-request keys and replay behavior is unchanged.
- Race conditions: not found: no production state transition or check-then-act code changed; the index test uses a rollback-only isolated transaction.
- N+1: not found: report aggregation is in-memory; the plan test handles a fixed two SELECTs and contains no per-row database helper.
- A01 Access control / API1 / API5 / API7: n/a: no route, scope, identity, permission, or outbound URL behavior changed.
- A02 Misconfiguration / API8: not found: no runtime security configuration or route surface changed.
- A03 Supply chain: n/a: no dependency changed.
- A04 Cryptography: n/a: no cryptographic or secret handling changed.
- A05 Injection: not found: migration uses fixed DDL; the test uses fixed SQL and bound values for dynamic data.
- A06 Insecure design / API6: not found: no business action or sensitive flow changed.
- A07 Authentication / API2: n/a: no authentication or credential behavior changed.
- A08 Data integrity: not found: migration only creates indexes; plan fixture rolls back; no business rows are modified.
- A09 Logging and alerting: n/a: no production logging or alerting behavior changed.
- A10 Exceptional conditions: not found: no changed request error-handling path; the plan test rolls back in `afterAll` and closes clients.
- API3 Object properties: n/a: no request or response schema changed.
- API4 Resource consumption: not found: new indexes support measured contains searches; index build lock risk is recorded in the security evidence and plan N6.
- API9 Inventory: n/a: no route or deployed surface changed.
- API10 Third-party APIs: n/a: no outbound API call changed.

Limitations: Did not run tests or gates, as instructed; relied on the supplied orchestrator evidence at 5d97f8b14. I checked the raw benchmark report values against the reported before/after tables, but did not independently inspect omitted raw benchmark JSON.
```

## Dispositions

- F1 — accepted (low). `docs/modules/activity-log/data.md:4` replaced with the migration name and its purpose. Fixed with the next commit; a fix-only round binds the approval to the new head (POLICY.md → Manual merge rule, item 3).

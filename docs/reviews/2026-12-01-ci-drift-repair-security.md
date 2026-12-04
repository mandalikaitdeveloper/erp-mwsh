# Security review: CI drift repair, T8 forecast-group order (2026-12-01)

Scope: apps/api (apps/api/src/modules/integration/forecast-group/forecast-group.service.ts, apps/api/src/lib/integration-openapi.ts; the other apps/api changes of the branch are test files)
Skill: backend-security-review (Fast security check, docs/ai-development-flow.md §2.1)
Findings: none. The change lowers a resource-consumption risk (S22, API4) and adds no new one.
Remediation: none needed.
Re-review: `bun run check:security` on base 62fd1cdbd (merge base with staging) and head 66e56a0b4 after this file: 0 BSEC findings; CODE review luna high slices A–E and slice B round 2 APPROVED.

## Method

Diff: `git diff origin/staging HEAD -- apps/api/src ':!apps/api/src/test'` at head `66e56a0b4`. It holds 2 production files with 8 added and 6 removed lines. Every other `apps/api` change is under `apps/api/src/test/` (plan rows T1–T3, T8).

Confidence labels: [Certain] for code or test evidence, [Likely] for inference from code.

## Change

- `forecast-group.service.ts`: three ORDER BY keys of `page()` gain `COLLATE "C"` (member code in the group LATERAL and in UNGROUPED, section `name_key`). Two comments explain why. [Certain]
- `integration-openapi.ts`: two description strings say "urutan byte (collation C)". [Certain]

## Checklist

- 0. Business rules: the member and section order changes for names and codes that differ in case, accents, or punctuation. The user approved it (plan T8 lines). Tests BR8 and BR9 "byte order" cover it. [Certain]
- 1. Authorization (S01, S05): routes, `requirePerm`, and the integration scope are unchanged. [Certain]
- 2. SQL (D04, D05, D09): the queries stay tagged templates. `COLLATE "C"` is a fixed SQL literal with no user value. No `Prisma.raw`, no `$queryRawUnsafe`. [Certain]
- 3. Input (H02, H03, S06): no request schema change. [Certain]
- 4. Data exposure (H04, E04, S03): the response fields are unchanged; only the row order changes. [Certain]
- 5. Configuration (S04, S07, S08): no change. [Certain]
- 6. Jobs and integrations (J04, J06, C04): no job change. The integration contract text changes in `docs/integration/openapi.v1.json` and `docs/integration/README.md`, generated from the source. [Certain]
- 7. Organization scope (S09): no change. [Certain]
- 8. Fraud and integrity (S10–S19, D12–D14): read-only endpoint; no write path. [Certain]
- 9. Cost (S22): before the fix, 5,000 FG codes of 400 bytes took 6,590 ms to sort under glibc `en_US.utf8` (Postgres 16) and the 5 s guard cancelled the page (`57014`, 500). With `COLLATE "C"` the sort takes 13 ms and `page()` 93 ms. A user with FG create rights could have made the endpoint fail for every integration client. [Certain]

### Coverage (owasp.md)
- Idempotency: n/a: no mutating endpoint changed.
- Race conditions: n/a: read-only query in the existing RepeatableRead transaction.
- N+1: not found: the query count of `page()` is unchanged (count, keys, group members, UNGROUPED).
- A01 Access control / API1 / API5 / API7: not found: routes and scope checks unchanged.
- A02 Misconfiguration / API8: not found: no configuration change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no crypto code.
- A05 Injection: not found: fixed `COLLATE "C"` literal inside tagged templates.
- A06 Insecure design / API6: not found: order change approved and documented in the contract.
- A07 Authentication / API2: n/a: no authentication change.
- A08 Data integrity: n/a: no write.
- A09 Logging and alerting: n/a: no log change.
- A10 Exceptional conditions: not found: the 5 s guard and the 503 `INTEGRATION_BUSY` mapping are unchanged.
- API3 Object properties: not found: response fields unchanged.
- API4 Resource consumption: found and closed by this change (glibc collation sort under the 5 s guard).
- API9 Inventory: not found: no new route; the OpenAPI text is updated.
- API10 Third-party APIs: n/a: no outbound call.

### Abuse-case walk

No mutating endpoint is in scope. `GET` forecast-group page: questions 1–7 are n/a (no write, no file).

Status: PASS

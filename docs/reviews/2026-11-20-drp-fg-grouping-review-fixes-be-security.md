# Security review: DRP FG Grouping, review fixes (be-erp)

Scope: apps/api (modules/integration/forecast-group/forecast-group.service.ts, lib/integration-openapi.ts, test/integration/forecast-group.*, test/integration/openapi.test.ts)
Skill: backend-security-review
Findings: none. The delta closes three low findings of the 2026-11-20 branch review (R1–R3 below).
Remediation: none needed for this gate. R1–R3 are fixed in `cd6de03c9`.
Re-review: see "Scan" at the end of this file.
Status: PASS

Diff reviewed: `b159134b9..cd6de03c9` (one commit). The earlier gate of this branch is
`docs/reviews/2026-11-19-drp-fg-grouping-be-security.md`.

## Changes under review

- R1: a pool that cannot start the transaction (P2028 without `meta.operation`) is 503
  `INTEGRATION_BUSY` with `Retry-After: 1`, as in `outlet-stock.service.ts`. An expired
  transaction stays 500. OpenAPI `listForecastGroups` and `docs/integration/README.md` list the 503.
- R2: the group member read returns no row past the 5,000-member page budget, except the first
  row of each later group, which carries `member_count`. Rows come in section, then member order
  (`ORDER BY r.ord, r.member_rank`), not in the implicit order of the LATERAL join.
- R3: the group search is `g.id IN (name match UNION live member match)`, not `name ILIKE OR EXISTS`.
  The name branch can now use `forecast_groups_name_trgm_idx`.

## Routes reviewed: 1

- `GET /api/integration/v1/forecast-groups`: unchanged chain `requireScope("integration:forecast-group:read")`
  → `validate("query", ...)` → `pageHandler`.

## Findings

None.

## Coverage (owasp.md)

- Idempotency: n/a. Read-only GET.
- Race conditions: not found. The reads stay in one RepeatableRead transaction. The busy mapping
  wraps the whole transaction and retries nothing.
- N+1: not found. Still at most four queries per request; no query in a loop.
- A01 Access control / API1 / API5 / API7: not found. Route chain unchanged; 401 and 403 tests unchanged and green.
- A02 Misconfiguration / API8: not found. No env, header, or CORS change. `Retry-After` is a constant 1.
- A03 Supply chain: n/a. No dependency changed.
- A04 Cryptography: n/a.
- A05 Injection: not found. Every new SQL part is a tagged template or `Prisma.sql`. The search
  pattern and `PAGE_MEMBERS_MAX` are bound parameters. No `Prisma.raw`, no `$queryRawUnsafe`.
- A06 Insecure design / API6: not found. The 503 body is the fixed `integrationBusyError()` text.
- A07 Authentication / API2: not found. Unchanged.
- A08 Data integrity: n/a. No write.
- A09 Logging and alerting: not found. No new log line. An expired transaction still reaches
  `errorHandler` as 500 with the generic body.
- A10 Exceptional conditions: not found. Only the pool-start P2028 is mapped; every other error is rethrown unchanged.
- API3 Object properties: not found. `member_rank` is read in SQL but not mapped to the member DTO;
  the route test lists the exact keys of a section and a member.
- API4 Resource consumption: improved. Rows sent from PostgreSQL to the API drop from up to
  `take` × 500 to at most 5,000 + `take` (measured: 30,000 → 5,083 at `take` 100). The scan cost per
  group is unchanged; the 5 s `statement_timeout` and the rate limit still bound it (earlier F1, accepted).
- API9 Inventory: not found. `docs/integration/openapi.v1.json` regenerated; `openapi.test.ts` compares it.
- API10 Third-party APIs: n/a.

## Checked, no issue

- Authorization: 1 route, gated by scope, 401 and 403 tests green.
- SQL: tagged templates only; four queries at most.
- Error leakage: 503 and 500 bodies carry no Prisma text.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /forecast-groups | n/a (no body) | ok (read-only; 503 only when the pool is full) | ok (403 tested) | n/a (no id) | ok (`take`, `page`, `search` bounded) | n/a | n/a |

## Tests

Run from `apps/api` on the test slot `flamboyan_fgg_test`, `REDIS_DB` 14:

- RED before the fix: `bun test --serial --timeout 60000 src/test/integration/forecast-group.routes.test.ts src/test/integration/forecast-group.service.test.ts src/test/integration/openapi.test.ts`
  → 58 pass, 3 fail (503 expected, 500 received; OpenAPI without 503; 12,500 member rows, at most 5,025 expected).
- GREEN after the fix: the same command → 61 pass, 0 fail.
- `bun run --cwd apps/api gate` → exit 0.

## Query evidence (D02)

Database `flamboyan_fgg` (this worktree's dev database), PostgreSQL, 1,000 groups, 50,000 FG
(100 groups of 300 members, 900 groups of about 11, 5,000 FG with a param row and no group,
5,000 FG without one), one closed month of issuance, `ANALYZE` after the seed. Three warm runs each.

| Query | Rows sent old → new | Execution old / new |
|---|---|---|
| Group members, `take` 25 | 7,500 → 5,008 | 36–38 ms / 37–38 ms |
| Group members, `take` 100 | 30,000 → 5,083 | 142–146 ms / 149–151 ms |
| Search count, `%vol group 05%` | same count | 0.9 ms / 1.3 ms |

With `enable_seqscan = off`, the old search form still runs a sequential scan on `forecast_groups`.
In the new form, the name branch alone plans as a bitmap scan on `forecast_groups_name_trgm_idx`.
At 1,000 groups the planner keeps a cheaper plan; the index pays off only with many more groups.

## Scan

`bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` (merge base `d12bbc2e3`):
`security-quality: PASS (35 changed files, 2 security scope(s))`.

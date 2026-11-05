# Security Review — favourite-rm-planning (track be)

Scope: apps/api (forecast: `recipe/recipe-bom.shared.ts`, `rm/internal/rm-planning.scope.shared.ts`, `rm/internal/rm-forecast.bom.shared.ts`, `rm/anchor-group/anchor-group.read.shared.ts`, and their tests)
Skill: backend-security-review
Reviewed diff: `829b3f7f..87e43a4b` (T1 `fcdad261`, T2 `87e43a4b`)
Reviewer: claude:opus-5.5 (builder session; the CODE review by codex:gpt-6-luna high follows)

## Change

Four read-side predicates change from FG status `ACTIVE` to the Forecast FG statuses
(`FORECAST_ELIGIBLE_FG_STATUSES` = `ACTIVE`, `FAVOURITE`). No route, controller, schema,
permission key, migration, write path, or `@erp/shared` contract changed.

Routes reviewed: 25 (unchanged; they reach the changed code)
- `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts`: 24 route registrations, each with `requirePerm` (25 guard references).
- `apps/api/src/modules/application/forecast/recipe/materials/materials.route.ts`: `GET /:rm_slug` with `requirePerm`.

## Business rules → tests (L007)

| Rule | Test |
|---|---|
| FAVOURITE counts like ACTIVE in the BOM projection | `recipe-bom.shared.test.ts` "projects a FAVOURITE FG like an ACTIVE FG"; legacy test asserts size 1 |
| FAVOURITE counts in Materials | `materials.service.test.ts` "counts a FAVOURITE FG usage like an ACTIVE FG usage" |
| FAVOURITE counts in the RM planning source | `rm-planning.source.test.ts` "counts a FAVOURITE FG recipe like an ACTIVE FG recipe" |
| FAVOURITE-only RM listed in FG BOM scope and with a group filter | `rm-planning.scope.test.ts` "lists an RM that only a FAVOURITE FG uses ..." |
| Default order counts FAVOURITE issuance | `rm-planning.scope.test.ts` "default order counts FAVOURITE FG issuance ..." |
| RM history (`fetchBomSalesMap`) counts FAVOURITE | `rm-forecast.bom.shared.test.ts` "explodes FAVOURITE FG issuance like ACTIVE FG issuance" |
| BR11: a FAVOURITE member keeps the anchor eligible | `rm-planning.anchor.test.ts` "BR11: a group whose member FG is FAVOURITE ..." (both modes) |
| PENDING, DISCONTINUE, NEW_LAUNCHING stay excluded | one `test.each` per gate in each file above (N3) |
| FINALIZED period keeps the Work Order lock | `rm-forecast.work-order.service.test.ts` "a finalized period rejects a Work Order save although a FAVOURITE FG now adds RM need" |

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Coverage (owasp.md)

- Idempotency: n/a: no POST/PUT/PATCH/DELETE path changed; Work Order save keeps its version check (`rm-forecast.service.ts:246`).
- Race conditions: not found: checked that no write path changed; the FINALIZED lock (`assertWorkOrderPeriodOpen`, `FOR SHARE`) is unchanged and has a new guard test.
- N+1: not found: no new loop or per-row query; each predicate stays inside its existing single query (`findMany` with `in`, one raw SQL statement).
- A01 Access control / API1 / API5 / API7: not found: 25 routes unchanged with `requirePerm`; the change widens which RM rows a user who already holds the forecast read key sees, by the approved rule (FAVOURITE like ACTIVE). No new object-level path.
- A02 Misconfiguration / API8: n/a: no config, env, CORS, or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no crypto, token, or password code touched.
- A05 Injection: not found: the new SQL uses `Prisma.join` over a code constant inside `Prisma.sql` (`rm-planning.scope.shared.ts:134`), like the existing line 251; Prisma binds each value. No user input reaches the predicate.
- A06 Insecure design / API6: not found: the business decision is recorded (plan change brief, user 2026-11-05); NEW_LAUNCHING stays excluded with guard tests.
- A07 Authentication / API2: n/a: no auth change.
- A08 Data integrity: not found: read-only predicates. Stored `rm_forecasts` rows and Work Orders are not rewritten; a FINALIZED period still rejects Work Order writes (test above). The live FG_BOM Recommendation of a FINALIZED period can show a higher need (plan N2, existing read behavior).
- A09 Logging and alerting: n/a: no mutating handler changed; no log line added.
- A10 Exceptional conditions: not found: no new throw path; an unknown status falls out of the `in` list.
- API3 Object properties: not found: no response shape change.
- API4 Resource consumption: not found: the `IN` list has two constants; `fetchBomSalesMap` stays bounded by its `rmIds` and periods; the default-order subquery shape is unchanged.
- API9 Inventory: n/a: no route added or removed.
- API10 Third-party APIs: n/a: no outbound call.

## ✅ Checked, no issue

- Authorization: 25 routes gated, unchanged; existing 401/403 route tests cover them.
- SQL and N+1: one raw SQL predicate, tagged template with `Prisma.join` over constants; no loop.
- Fraud and integrity: no write path; FINALIZED Work Order lock re-tested.

## Abuse-case walk

No mutating endpoint is in scope: every changed function is a read helper. The Work Order save path
(`saveWorkOrder`) is unchanged; its FINALIZED rejection has a new guard test.

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| (none changed) | n/a | n/a | n/a | n/a | n/a | n/a | n/a |

Findings: none
Remediation: none needed
Re-review: diff `829b3f7f..87e43a4b` re-read after T2; `bun run check:security` output recorded below
Status: PASS

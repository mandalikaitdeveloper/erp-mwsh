# Security review: rounding guard widening (track be)

Task: T11 · Branch: `refactor/rounding-guard-widen-be` · Base: `origin/main` (`597a5fa22`)
Reviewed: `git diff 597a5fa22..b2419b3fb -- apps packages` (T6 `b0c5bac85`, T7 `fed42591b`, T8 `a81da7b55`, T9 `f1f605a98`, T10 `b2419b3fb`)
Plan: [2026-11-26-rounding-guard-widen](../plans/2026-11-26-rounding-guard-widen.md), tasks T6–T10
Reviewer: orchestrator session (claude:opus), the BE holder in solo mode
Rules: S12, D07, D13, D04, S01, H01, S22, D09, A08, E04

Scope: apps/api (`scripts/conventions/r013-decimal-rounding.ts`, `src/lib/utils/chunk.ts`, `src/modules/application/suppliers/supplier.service.ts`, `suppliers/fragrance/fragrance.service.ts`, `inventory/fg/fg.service.ts`, `inventory/rm/rm.service.ts`, `inventory/issuance/internal/issuance-period.shared.ts`, `inventory/issuance/fg/issuance.service.ts`, `inventory/issuance/rm/issuance.service.ts`, `warehouse/stock-opname/count/count.service.ts`, `forecast/recipe/materials/materials.service.ts`, and their tests) and packages/shared/src (`lib/period-month.ts` and its test). 17 files, 433 insertions, 44 deletions.
Skill: backend-security-review
Findings: none high or medium. O1 (low, observation): an `R013_EXEMPT` entry exempts every reference of its member in its file, so a later money `Math.round` in an exempt file passes R013 (ADR 0016 Decision 4, unchanged here). The CODE review and abuse case AB3 cover it. [Pasti] for the behavior, read in `makeR013` (`exempt.find((e) => e.file === file && e.member === ref.member)`).
Remediation: none needed. O1 is a known limit of the allowlist design and needs no code change on this branch.
Re-review: AC12 run 4184 pass, 0 fail; `src/test/forecast` diff is additions to `materials.service.test.ts` only; `apps/api gate` exit 0 (conventions 0 error, 0 warn; arch 62 pass; `tsc` 0). Details in the section Re-review.
Status: PASS

## Routes reviewed

No route changed. `git diff --name-only 597a5fa22..b2419b3fb` lists no `*.route.ts` and no controller file. The touched services keep their callers, permission keys, and request schemas. A sibling route with a missing gate would be a finding from before this branch, not from this diff; it was not re-audited here.

## Business rule coverage

| Rule | Evidence |
|---|---|
| BR1 | `r013.test.ts` AC1 (inventory file reported) and AC2 (forecast and prodev not reported); real gate 0 errors (AC3) |
| BR2 | `r013.test.ts` AC4 (stale excluded folder; empty reason) |
| BR3 | `chunk.test.ts` (AC5); `period-month.test.ts` (AC6) |
| BR4 | Twelve `R013_EXEMPT` entries, each matched on the real code (a stale entry would be an error); `r013.test.ts` AC7 |
| BR5 | `count.service.test.ts` AC8 (stores "12.34") |
| BR6 | `materials.service.test.ts` AC9 and AC10 (characterization, L315) |
| BR7 | `r013.test.ts` AC11 (two cases), number receiver case, and four `prismaDecimalResolves` cases |
| BR8 | AC12 run below: no existing expectation edited |
| BR9 | `src/lib/` stays out of `R013_SCOPES`; AB2 is a CODE review item |
| BR10 | T13 (records), after the merge |

## Checks

- **Raw SQL (D04).** `count.service.ts:107` stays a tagged `Prisma.sql` template. The value is now `new Prisma.Decimal(row.counted_qty).toFixed(2)`, bound as a parameter and cast `::numeric`. `counted_qty` is validated by the shared count schema (`packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts:83`), so `NaN` or `Infinity` cannot reach `Prisma.Decimal`.
- **Decimal arithmetic (S12, D07, D13).** `materials.service.ts` computes `stock_gap` from `Prisma.Decimal`; `stock` is a finite `float8` sum clamped at 0. No money or quantity path gained float arithmetic. The stock opname write keeps 2 decimals.
- **Resource use (S22, D09).** `chunk` keeps the 1,000-id batches of every caller; no new query and no `await` in a loop. `chunk` throws `RangeError` for a size that is not a positive integer; every caller passes the constant 1000.
- **Period helpers (H01).** `period-month.ts` adds exports only; `PeriodMonthSchema` and the wire shapes do not change. The issuance report periods keep the same shape (`{ year, month }[]`), and 292 issuance tests pass unchanged.
- **Convention tooling.** The R013 probe file is created in the in-memory ts-morph project and removed in `finally`. No convention script calls `save`, `saveSync`, or `emit` (grep of `apps/api/scripts/check-conventions.ts` and `apps/api/scripts/conventions/`). An unresolved `Prisma.Decimal` fails the gate with one setup error (fail closed).
- **Exclusion bypass.** `R013_EXCLUDED_SCOPES` matches the path relative to `src/modules/application/` with `startsWith("forecast/")`, so `inventory/forecast/x.ts` stays in scope. The R013 bypass forms of PR #473 F1 (element access, `globalThis.Math`, parentheses, `Number.prototype.toFixed` call or apply, `any` receiver) keep their tests (21 old cases pass unchanged).
- **Logs and responses (E04).** No log, error message, or response field changed.

## Abuse-case walk

No mutating endpoint changed its request, permission, idempotency, or state rules. The one write path in the diff, the stock opname count save, changes only how the validated number is written to SQL.

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT `/:slug/counts` (`count.route.ts:28`, `saveCounts`) | unchanged (S10) | unchanged | unchanged (403 test at `count.service.test.ts:194`) | unchanged (422 unknown item at `:182`) | unchanged: schema bounds; value stored exactly (AC8, `:170`) | unchanged: 409 outside COUNTING (`:194`) | n/a |

Plan abuse cases AB1–AB3 are CODE review items by design (BR1, BR9, BR4).

### Coverage (owasp.md)
- Idempotency: n/a — no endpoint or effect row changed; the stock opname save keeps its existing behavior.
- Race conditions: n/a — no lock, transaction, or conditional write changed.
- N+1: not found — checked the five `chunk` callers and both issuance report loops; no query in a loop.
- A01 Access control / API1 / API5 / API7: n/a — no route, permission key, or scope check changed.
- A02 Misconfiguration / API8: n/a — no config, CORS, header, or env change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token, hash, or key code changed.
- A05 Injection: not found — the one raw SQL change keeps a tagged template with a bound value (D04).
- A06 Insecure design / API6: not found — money and quantity stay in `Prisma.Decimal`; the guard now covers every application module outside the approved planning folders.
- A07 Authentication / API2: n/a — no auth code changed.
- A08 Data integrity: not found — AC8 and AC9/AC10 keep stored and returned values; O1 is a low observation.
- A09 Logging and alerting: n/a — no log or activity log changed.
- A10 Exceptional conditions: not found — `chunk` rejects a bad size with `RangeError`; R013 fails closed when Prisma is not generated.
- API3 Object properties: n/a — no response DTO changed.
- API4 Resource consumption: not found — batch size 1,000 kept; no new query.
- API9 Inventory: n/a — no route added or removed.
- API10 Third-party APIs: n/a — no outbound call changed.

## Re-review

1. `bun run --cwd apps/api test src/test/forecast/ src/test/lib/ src/test/inventory/ src/test/suppliers/ src/test/warehouse/`: exit 0, 4184 pass, 0 fail, 269 files, 77.16 s (AC12).
2. `git diff --stat 597a5fa22 HEAD -- apps/api/src/test/forecast`: one file, `recipe/materials.service.test.ts`, 25 insertions, no deletion (AC12: no edited expectation).
3. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0; `check:conventions` 0 error, 0 warn (R013 with the new scope, AC3); `check:arch` 62 pass, 0 fail; `tsc --noEmit` exit 0.
4. `bun run --cwd apps/api test src/test/conventions/`: exit 0, 91 pass (orchestrator rerun after T10).
5. `check:security` runs in O7 on the merged branch (orchestrator), as `orchestrator` O7 requires.

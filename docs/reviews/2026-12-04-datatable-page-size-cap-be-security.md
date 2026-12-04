# Backend security evidence — paged list take 1–500 (#694, ADR 0026)

Skill: backend-security-review
Scope: apps/api, packages/shared
Findings: none. Diff `57beef40f..24b86f60b` (contract `6359b23eb` included), plus `209b3abd0` (tests) and `fae0ab981` (T17).
Remediation: none needed.
Re-review: T3 route tests (12 files, 298 pass), `src/test/qc` 263 pass, `src/test/qc` + `src/test/purchase` 1607 pass, `src/test/prodev` 262 pass, `test:migration` 486 pass, API typecheck exit 0 (ledger rows T3–T7).
Status: PASS

## Security review

Entry points: the GET list routes of ADR 0026 §2. Each keeps its `requirePerm` and `validate("query", ...)`; no route, permission key, or scope helper changed.

- S01/S05 scope: the QC handover, issue, and incoming lists keep the same `where` (category scope and warehouse filters); only `include` became a list `select` (`handover.service.ts`, `issue.service.ts`, `incoming.service.ts`). Characterization tests assert the list rows equal today's output.
- D04 raw SQL: `purchase.coverage.shared.ts` binds the page ids as one parameter `= ANY(${ids}::text[])` inside `Prisma.sql`; no `$queryRawUnsafe`, no string interpolation. Empty list and 1,500 ids are tested.
- D10/S22 resource limits: `take` is capped at 500 by `zListTake`; `withListWindow` keeps `page × take ≤ 10,000` (last page 20 at take 500). The warehouse and outlet stock routes keep their 30 per 60 s rate limit. The QC lists now load fewer relations per row than before.
- Migration `20261204045617_paged_list_indexes`: CREATE INDEX only; three drift DROP statements Prisma proposed were removed (comment in the file). No data change.
- T17 (Q1, commit fae0ab981): QC issue and handover lists omit the category `every` filter only when the actor reads all three categories (`readsEveryPurchaseCategory`). The filter is a tautology then (SupplierSource is LOCAL or IMPORT; `is_fragrance` non-null; item → lot → incoming → PO → supplier required). Actors with one or two categories keep it. Tests: LOCAL-only actor does not see a FRAGRANCE or IMPORT document; a LOCAL+FRAGRANCE document stays hidden from a LOCAL+IMPORT actor; all-category and system actors list the same rows (`src/test/qc/issue`, `src/test/qc/handover`, `src/test/qc/qc.shared.categories.test.ts`, 86 pass).
- Sensitive data: list `select` returns no field the previous include did not return; no new log line.
- Anchor group route answers 400 (route-level `validate(..., 400)`, unchanged) for `take=501`; other lists answer 422.

### Coverage

- Idempotency: n/a — read only.
- Race conditions: n/a — no write path changed.
- N+1: not found — fixed query count per list request; QC lists use one `findMany` + count + one batched coverage read (incoming).
- A01 / API1 / API5 / API7: not found — guards, scope `where`, and permission keys unchanged.
- A02 / API8: n/a — no configuration change.
- A03: n/a — no dependency change.
- A04: n/a.
- A05 Injection: not found — tagged `Prisma.sql` only.
- A06 / API6: not found — read lists only.
- A07 / API2: n/a — auth unchanged.
- A08: n/a — no write.
- A09: n/a.
- A10: not found — an invalid `take` stays a validation error.
- API3: not found — response shape unchanged (tests).
- API4: not found — hard `take` 500 and the list window bound each request.
- API9: n/a — no route added.
- API10: n/a.

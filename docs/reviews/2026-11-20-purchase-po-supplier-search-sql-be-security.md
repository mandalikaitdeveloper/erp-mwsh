# Security Review — purchase-po-supplier-search-sql, ERP backend track (T1)

Scope: apps/api (`modules/application/purchase/po/po.service.ts`, test `src/test/migration/purchase-index-plans.test.ts`). Also read: `buildPurchaseOrderListWhere`, `listStatusSql`, `po.route.ts` list route.
Skill: backend-security-review
Reviewed range: `origin/main..HEAD` (T1 commit `4f5bea403`; the plan commit only adds `docs/plans/`)
Reviewer: Claude Code (claude-sonnet-5-5), building session (self-review; the CODE review gate is another model family)
Findings: none
Remediation: not needed
Re-review: after the final design (SQL supplier match with a LATERAL index probe, no supplier id list in JavaScript): `bun run --cwd apps/api test:migration src/test/migration/purchase-index-plans.test.ts` 265 pass, 0 fail; `bun run --cwd apps/api test src/test/purchase/po` 854 pass, 0 fail.
Status: PASS

## Review of the requested areas

1. Authorization (S01, S05): no route is added or changed. The list route keeps `requirePerm`. The supplier-name match (`matched_suppliers`) applies the category scope (`categorySql` from the viewer's readable categories). The final `filtered` CTE still applies the scope, so no out-of-scope PO is returned.
2. SQL (D04, D05): the statement uses `Prisma.sql` tagged templates. `pattern` is a bound parameter. `categorySql` is built from fixed fragments chosen by an enum value. No `$queryRawUnsafe`.
3. Data exposure: the response shape does not change. `matched_suppliers` reads only `suppliers.id`; the response DTO is unchanged.
4. Resource limits (API4): no supplier id list crosses into JavaScript and no `int[]` parameter exists. The id search stays one statement. The broad case measured 18.5 ms against 17.3 ms for the earlier design.
5. Duplicates: `supplier_po` skips POs already in `text_po` (`NOT EXISTS`), so a PO that matches by number and by supplier counts once. T9 asserts it.

## Coverage (owasp.md)

- Idempotency: n/a, read-only list.
- Race conditions: n/a, no write.
- N+1: not found. One id search statement per list call; the supplier probe runs in SQL, not per row in JavaScript.
- A01 Access control / API1 / API5: not found. The category scope narrows the supplier match. `requirePerm` is unchanged.
- A02 Misconfiguration / API8: n/a. No config change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found. Tagged templates only; the search text is a bound parameter.
- A06 Insecure design / API6: n/a.
- A07 Authentication / API2: n/a.
- A08 Data integrity: n/a. No write.
- A09 Logging and alerting: n/a.
- A10 Exceptional conditions: not found. A search with no supplier match probes no supplier rows (0 loops in the plan).
- API3 Object properties: n/a. DTOs unchanged.
- API4 Resource consumption: not found. Fewer ids cross into JavaScript than before.
- API9 Inventory: n/a. No endpoint change.
- API10 Third-party APIs: n/a.

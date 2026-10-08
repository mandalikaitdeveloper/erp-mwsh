# Outlet Data View — Backend Security Review

Scope: apps/api
Skills: backend-security-review, backend-type-safety, rbac-permissions
Status: PASS
Findings: No blocking security finding in the read-only view scope.
Remediation: No security remediation required. Earlier implementation import
error was fixed and upload regressions passed; it was not hidden by changing
authorization, storage validation or tests.
Re-review: Manual route/input/storage/exposure audit and working-tree high-confidence
scan completed on 2026-10-08. Consumer changes await the fixed user checkpoint
before code-quality review/commit. PASS is security scope only, not merge readiness.

## Route authorization

| Route | Explicit guard | Validation |
| --- | --- | --- |
| GET /api/app/outlet/sales/grid | requirePerm(outlet:sales:read) | QueryOutletViewSchema |
| GET /api/app/outlet/bardat/grid | requirePerm(outlet:bardat:read) | QueryOutletViewSchema |

Existing application auth/active-account middleware remains in force. Real route
tests prove no-token 401, non-system upload-only/wrong-kind 403, valid read grant
200 and invalid query 422. System bypass is existing requirePerm behavior. No
write route, activity mutation or new role grant is added.

## File and query boundaries

- Kind is hard-coded at route registration; validated integer period determines
  server path. User filename/code/search cannot become a path segment.
- resolveStoragePath checks root containment; existing storage configuration
  rules were moved without changing behavior. Active-file reader uses one handle,
  bounds actual bytes to 64 MiB before parsing and closes in finally.
- Same bytes produce hash and rows, preserving atomic upload consistency. File
  rows pass shared strict date/quantity/code schema, 1–50,000 row bounds, period
  and duplicate-tuple integrity checks. Corrupt data fails with sanitized 502;
  only ENOENT means missing. No eval, dynamic require or worker added.
- Master lookups use Prisma parameterized code IN batches of 1,000; no raw SQL,
  user ORDER BY or per-row database request. Names only are joined; response
  contains no password/token/session/absolute-path/deleted_at/master ID fields.
- Sparse tuple keys avoid prototype/delimiter collisions. Aggregate quantities
  checked finite; response validates known column keys and page totals.
- Historical master inclusion is deliberate read policy, not authorization
  bypass: view read permission grants the selected dataset; no status fields leak.
- GET success no-store; no server reader cache or data mutation. Upload locks,
  receipts and replacement semantics preserved with existing regressions.

## Evidence and limits

### 2026-10-09 request-budget follow-up

Repeated-read resource risk is mitigated with independent 30/minute Redis sliding
windows per trusted connection IP. Permission checks precede limits; rejected
requests cannot reach snapshot reads, validation or master lookups. No user header
chooses the IP key. Existing atomic Lua/TTL implementation is reused, without
temporary bans. Real route RED/GREEN tests cover exhaustion, auth ordering and
kind isolation (12 pass, 143 assertions across the affected view suites).
Postman, UIT and CHANGELOG existed and are updated with 429 behavior. Browser
remains explicitly unverified. No cache/load test; proxy/NAT budget sharing and
multi-IP aggregate load remain limitations. This is mitigation, not a guarantee
that every resource-exhaustion scenario is eliminated.

Full API 2943 pass against validated migrated test schema; all test data/schema
and Redis restored after process exit. API gate/build pass. Working-tree security
scan had 0 findings, inspecting tracked and untracked intended content (not merely
HEAD). See verification report. No production/VPS deployment, remote CI or browser
verification performed. Code-quality review remains separate and pending.

# Security evidence — outlet stock period zone (bugfix/outlet-stock-period-zone)

Skill: backend-security-review (Fast security check, flow §2.1)
Scope: apps/api (outlet stock `resolvePeriodMonth` default month); diff main..HEAD, one production file `apps/api/src/modules/application/outlet/stock/stock.utils.ts`, its test, and the module README.
Findings: none.
Remediation: not needed.
Re-review: not needed. Checks run on the final code, output seen in this session:
- `bun run --cwd apps/api test src/test/outlet/stock` → 27 pass, 0 fail (RED first: the new Jakarta boundary case failed with `2026-12-01` instead of `2027-01-01`)
- `bun run --cwd apps/api typecheck:heap` → exit 0
- `bun run --cwd apps/api check:conventions` → 0 error, 0 warn
- `bun run --cwd apps/api check:arch` → 22 pass
Status: PASS

## Security Review — outlet stock period zone

Routes reviewed: 0 changed. `GET /api/app/outlet/stock` and `GET /api/app/outlet/stock/:code` keep `requirePerm("outlet:stock:read")` and `validate("query", …)`; only the default of the optional `period_month` moves from the UTC month to the Asia/Jakarta business month, the same rule the RM, FG, receipt, and integration services took in PR #169 (#140).

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### Coverage (owasp.md)
- Idempotency: n/a. Read-only endpoints; no POST changed.
- Race conditions: n/a. No write path.
- N+1: not found. The query shape is unchanged; only the bound `Date` parameter differs.
- A01 Access control / API1 / API5 / API7: not found. No route, permission, or scope change.
- A02 Misconfiguration / API8: n/a.
- A03 Supply chain: n/a. The helper is the in-repo `@erp/shared/lib/period-month`.
- A04 Cryptography: n/a.
- A05 Injection: not found. The month comes from the regex-validated `PeriodMonthSchema` or from the helper, then into a `Date` bound parameter in existing tagged templates (D04).
- A06 Insecure design / API6: not found. One business month across every stock reader (S13 consistency).
- A07 Authentication / API2: n/a.
- A08 Data integrity: not found. Stored `period_month` and the stored years 0000–0099 behavior are unchanged (test kept).
- A09 Logging: n/a. No log change.
- A10 SSRF / API10: n/a. No outbound call.
- Sensitive data in responses or logs: not found.
- Error leakage: not found. No new error path.
- Resource limits: not found. Same single query per request.

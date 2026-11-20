# Security Review — outlet-stock-code-nul, ERP backend track (T1)

Scope: apps/api (`lib/integration-openapi.ts`, tests `src/test/integration/outlet-stock.routes.test.ts` and `src/test/integration/openapi.test.ts`) and packages/shared (`integration/catalog/catalog.schema.ts` and its test, `integration/stock-document/stock-document.schema.test.ts`). Also read: `docs/integration/openapi.v1.json`, `docs/integration/README.md:58`, the consumers of `integrationOutletCode` (`outlet-stock.schema.ts`, `stock-document.schema.ts`, `client.schema.ts`), and `modules/integration/outlet-stock/`.
Skill: backend-security-review
Reviewed range: `origin/main..HEAD` (fix `ba797b29f`; the plan commits only add `docs/plans/`)
Reviewer: Claude Code (claude-sonnet-5-5), building session (self-review; the CODE review gate is another model family and belongs to the coordinator)
Findings: F1 (information), F2 (information). No high, medium, or low finding.
Remediation: none needed. The change itself is the fix for the bug: `integrationOutletCode` rejects U+0000–U+001F and U+007F after the trim. F1 and F2 are accepted.
Re-review: done on head commit `6d7de3d65` (slot `flamboyan_osn_test`, Redis db 9, serial). RED before the fix: `outlet-stock.routes.test.ts` 18 pass, 4 fail (NUL gave 500 `Unhandled Exception`; tab, newline, and DEL gave 404). GREEN after the fix: `outlet-stock.routes.test.ts` 22 pass, 0 fail. `bun run --cwd packages/shared gate` exit 0 (0 conventions errors, `tsc` clean, 1561 pass, 0 fail). `bun run --cwd apps/api test src/test/integration` exit 0, 331 pass, 0 fail across 17 files. `bun run --cwd apps/api integration:openapi` exit 0, `openapi.v1.json` changed as intended. `bun run --cwd apps/api typecheck:heap` exit 0. `bun run --cwd apps/web typecheck:heap` exit 2: 32 errors in `apps/api` files that this change does not touch (TS6133, TS6196, TS1484); none is in a file of this diff; the baseline on `origin/main` was not run. `bun run check:security -- --base e3e1b3b3e --head HEAD` exit 0: `security-quality: PASS (9 changed files, 1 security scope(s))`. `bun audit` not run: the change adds no dependency. The full API suite is not run here.
Status: PASS

## Findings

### F1 — information — the rule also applies to `stock_outlet_codes` of an integration client (S06)

`client.schema.ts:30` uses `integrationOutletCode`. A stored code with a control character would now fail validation on the next save of that client. Outlet codes match `\S+` (`packages/shared/src/outlet/outlet.schema.ts:14`), so no valid stored code holds a control character [Likely; no production data query was run]. Accepted: the same rule as the stock path.

### F2 — information — the stock path keeps the trim, so " ITSTK#1 " finds ITSTK#1 (H06)

The trim is unchanged by design (plan Non-goals, a contract change for POS clients). The change adds no new access. The answer is for the same live outlet behind the same scope.

## Remediation

| Finding | Disposition | Action |
|---|---|---|
| F1 information | Accepted | No change. Valid outlet codes never hold control characters |
| F2 information | Accepted | The trim stays, out of scope (H06) |

No finding is blocking. Status is PASS.

## Review of the requested areas

1. Authorization (S01, S05): no route is added or changed. `GET /outlets/{code}/stock` keeps `requireScope` before `validate`. Existing 401 and 403 tests pass in the 22-test file.
2. Untrusted input (S06, S22): the path `code` now gives 422 `VALIDATION_ERROR` for NUL, tab, newline, and DEL. RED before the fix: NUL gave 500 `Unhandled Exception`; tab, newline, and DEL gave 404. GREEN after the fix: 22 pass, 0 fail. Schema tests cover NUL, tab, newline, DEL, `ITSTK#1`, and a padded code. A sibling test covers `location.code` with NUL.
3. Errors (E01–E05): the 500 path for a NUL byte is closed. The 422 text is the Indonesian message "… tidak boleh berisi karakter kontrol" and carries no internal text.
4. Data exposure: no response shape changes.
5. SQL (D04, D05): no query change. The value is rejected before it reaches Prisma.
6. Inventory (S24): `docs/integration/openapi.v1.json` is regenerated. The stock `{code}` param carries `pattern ^[^\u0000-\u001f\u007f]+$`. The generator also adds the pattern to the `location.code` component. `openapi.test.ts` asserts the param.
7. Writes: none. The change touches no stock, money, or status write path.

## Coverage (owasp.md)

- Idempotency: n/a, validation only.
- Race conditions: not found. No state change.
- N+1: not found. No query change.
- A01 Access control / API1 / API5 / API7: not found. No route or scope change.
- A02 Misconfiguration / API8: not found. No env, CORS, or header change.
- A03 Supply chain: not found. No dependency change, so `bun audit` was not run.
- A04 Cryptography: n/a.
- A05 Injection: not found. The change removes a control-character input class before the database.
- A06 Insecure design / API6: not found. No new flow.
- A07 Authentication / API2: not found. Integration key authentication is unchanged.
- A08 Data integrity: n/a. No write.
- A09 Logging and alerting: not found. A control character in the path no longer reaches the unhandled-exception log line. Alerting has no rule (existing gap).
- A10 Exceptional conditions: ok after fix. The NUL byte gave an unhandled exception and a generic 500. It now gives 422.
- API3 Object properties: not found. No response change.
- API4 Resource consumption: not found. The length bound stays at 50.
- API9 Inventory: not found. The OpenAPI file is regenerated.
- API10 Third-party APIs: n/a.

## Abuse-case walk (read-only route)

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /outlets/{code}/stock | n/a, no state change | ok, idempotent read | ok, 401 and 403 tests | ok, 404 for unknown or deleted code | ok after fix: NUL, tab, newline, and DEL in `code` give 422 | n/a | n/a |

# Security review — large-data benchmark, phase 2 (#433, track be)

Scope: apps/api (`apps/api/scripts/benchmark/` and `apps/api/src/test/scripts/benchmark-*.test.ts`; no production source under `apps/api/src/` outside `src/test/`)
Skill: backend-security-review
Reviewed range: `fad69605d..23ebbdd27` (T6–T10)
Findings: none (no 🔴, no 🟡)
Remediation: none needed. One gap was found and fixed inside T7 before its commit: the EXPLAIN pass ran after the owned outlet storage was restored, so a later outlet case would read the environment's directory; the owned storage now wraps the run, the EXPLAIN pass, and the report (`index.ts`), and `requireOwnedOutletStorage` refuses an outlet case or upload before any request (BR1, test `owned outlet storage guard (BR1)`).
Re-review: the T7–T10 diffs re-read after the fix; `bun run --cwd apps/api test src/test/scripts/` 158 pass, 0 fail; `bun run --cwd apps/api typecheck` 0 errors; `rg -n -e bench -e benchmark .github/workflows apps/api/scripts/test-parallel.ts` no match (AC14); `bun run check:security` PASS (20 changed files, 0 security scope(s)), see below.
Status: PASS

## Security Review — benchmark harness phase 2

Routes reviewed: 0 new or changed. The harness calls existing routes with a minted token: `GET /api/app/inventory/fg/:slug` (`inventory:fg:read`), `GET /api/app/forecast/sales-analytics` and `/summary` (`forecast:read`), `GET /api/app/inventory/issuance/fg/rekap` (`inventory:fg-issuance:read`), `GET /api/app/outlet/sales/grid` (`outlet:sales:read`), `POST /api/app/inventory/issuance/fg/import/preview` and `/execute` (`inventory:fg-issuance:import`), `POST /api/app/outlet/sales/upload/preview` and `/execute` (`outlet:sales:upload`). Every route keeps its `requirePerm`; the token carries only `BENCH_PERMISSIONS`, `is_system: false`.

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### Coverage (owasp.md)

- Idempotency: not found. The harness adds no stock, money, or document POST. The phase 1 stock postings keep one new UUID key per posting (S11, `flows.ts`); the import flows use the existing preview id and Redis lock.
- Race conditions: not found. Imports run one at a time (concurrency 1, ADR 0020 §3); the FG issuance import keeps its Redis `SET NX` lock, and the runner removes the lock, the cache, and the queued job in `finally` (`imports.ts`).
- N+1: not found. The fixture loader writes `fg_issuances` with one `INSERT … SELECT … generate_series` per batch (D09); the integrity checks read each month with one query.
- A01 Broken Access Control / API1 BOLA / API5 BFLA: not found. No route change; the token is minted for the bench account with `is_system: false` and only the keys of the measured flows.
- A02 Security Misconfiguration / API8: not found. The `http` child binds `127.0.0.1` only (AB3, test `AC13, AB3`); no CORS or header change.
- A03 Software Supply Chain: n/a. No dependency change.
- A04 Cryptographic Failures: n/a. No secret, hash, or token storage; the PASETO key stays in the environment and is never written to the report or the raw JSON.
- A05 Injection: not found. Fixture SQL binds values as parameters; table names come from the fixed `FIXTURE_TABLES` list (D04); no `$queryRawUnsafe`.
- A06 Insecure Design: not found. AB1–AB4 have tests (benchmark-transport, benchmark-runner, phase 1 guard tests).
- A07 Authentication Failures / API2: n/a. No auth change.
- A08 Software or Data Integrity Failures: not found. The guard refuses a non-`_test` database, a non-`bench` name, a remote host, the development target, and a shared Redis index before any write (phase 1, unchanged).
- A09 Logging and Alerting Failures: n/a. The harness sets `LOG_LEVEL=error` for timing only; the routes still write their activity logs.
- A10 Mishandling of Exceptional Conditions: not found. The API child stops in `finally` (AB4, test), the outlet storage is restored in `finally`, and an import run cleans its job, cache, and lock in `finally`.
- API3 Broken Object Property Level Authorization: n/a. No response shape change.
- API4 Unrestricted Resource Consumption: not found. The harness uses the existing caps (5,000 rows and 50,000 entries per FG issuance file, 50,000 rows and 10 MiB per outlet file) and asserts its files stay under 10 MiB.
- API6 Unrestricted Access to Sensitive Business Flows: n/a. Manual dev tooling; no CI job or test run starts it (AC14).
- API7 SSRF: not found. The only outbound `fetch` goes to `http://127.0.0.1:<free port>` of the child the run started.
- API9 Improper Inventory Management: n/a. No route added.
- API10 Unsafe Consumption of APIs: n/a. No third-party API.

### ✅ Checked, no issue

- Data safety (BR1, AB1): the outlet flows write only to a new `mkdtemp` directory under the OS temp directory; the configured `OUTLET_JSON_STORAGE_DIR` is restored and never opened (test `AC1, AB1`); `restore()` removes only a `bench-outlet-*` directory directly under the temp root.
- Process safety (AB4): `startApiChild` and `withApiChild` stop the child with SIGTERM, then SIGKILL after 5 s, also when the run throws (test `AB4`).
- Queue safety (AB2): the import job runs in-process on the guarded Redis index; the harness removes the queued job after each run (test `AC7` asserts an empty queue).

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| (no mutating endpoint added or changed) | n/a | n/a | n/a | n/a | n/a | n/a | n/a |

## check:security

`bun run check:security -- --base 78446c4c7 --head HEAD` (HEAD = the evidence commit): `security-quality: PASS (20 changed files, 0 security scope(s))`. The scan sees no security scope, because the change touches no production source under `apps/api/src/` outside `src/test/`.

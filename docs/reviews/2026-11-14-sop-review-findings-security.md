# Security review: sop-review-findings

Branch: `bugfix/sop-review-findings` · Plan: `docs/plans/2026-11-14-sop-review-findings.md`

## Backend (T0, T2–T6)

Scope: apps/api (master/exchange-rate route, forecast/rm run route and run shared, qc/handover receive, inventory/fg import worker, migration `20261114102523_rm_forecast_period_check`), scripts/check-security-quality.ts
Skill: backend-security-review
Reviewed commit: `1c47e6b7e` · Reviewer: Claude Code (`claude-opus-5-5`), building session

Routes reviewed: 4

- `GET /api/app/master/exchange-rates`: S01 global lookup read (owner decision 2026-11-14, plan N1). Returns the latest rates DTO (reference data, no actor or internal field). Tests: 401 without a token, 200 for a token without a permission (`route.test.ts`).
- `POST /api/app/master/exchange-rates/refresh`: `requirePerm("master:exchange_rate:refresh")` first, then `rateLimiter` (5 per 60 s per account, no block; plan N2). `logActivity` unchanged. Tests: 401, 403 (`is_system: false`), 200, 429 on the 6th request through the production limiter path.
- `POST /api/app/forecast/rm/run`: `requirePerm("forecast:rm:run")`, `validate("json", ...)` now refines with `isForecastPeriodRangeValid` (422, like the FG run). The run also asserts the range. `rm_forecasts` gains `rm_forecasts_month_check` and `rm_forecasts_year_check` (D13).
- `POST /api/app/qc/handover/:slug/receive` (service only): one `UPDATE ... FROM (VALUES ...)` replaces the per-item update; values are server-side ids and the paired FG map read under the lot locks.

### 🔴 Must fix

None.

### 🟡 Should fix

1. **apps/api/src/modules/application/master/exchange-rate/exchange-rate.worker.ts:63 — the BI `fetch(url)` has no timeout (S23, C04).**
   Risk: a slow BI endpoint holds the refresh request until the 60 s Hono timeout and holds the cron job longer. Existing code; this branch did not change it. The new rate limit caps how many such requests one account can start (5 per 60 s).
   Fix: pass `signal: AbortSignal.timeout(<ms>)` to the fetch.
   Disposition: accepted, fixed (user 2026-11-14). `fetchOneRate` passes `AbortSignal.timeout(BI_FETCH_TIMEOUT_MS)` (15 s); test `worker.test.ts` "aborts a BI request that does not answer within the timeout" (RED without a signal, GREEN after).

### Coverage (owasp.md)

- Idempotency: not found — no new stock, money, or document POST. The handover receive keeps its idempotency key and replay path; existing tests stay green (43 pass).
- Race conditions: not found — the handover update runs in the same transaction under the lot and warehouse locks; the master upsert uses `ON CONFLICT`, so a parallel import cannot raise P2002.
- N+1: found and fixed — the handover item loop and the FG import master loops are now one statement per chunk (D09, L145). Remaining loops are per chunk (max 1000 distinct values).
- A01 Access control / API1 / API5 / API7: not found — the only route without a key is the allowlisted list (S01 exception); the refresh keeps its key; no URL from user input.
- A02 Misconfiguration / API8: not found — no change to CORS, headers, body limits, or env.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token, secret, or credential change.
- A05 Injection: not found — all new SQL is tagged templates with bound arrays (`unnest(${...}::varchar[])`, `Prisma.join`); no `Prisma.raw`, no `$queryRawUnsafe`.
- A06 Insecure design / API6: not found — refresh is rate limited per account; the RM period invariant is in the database and the service.
- A07 Authentication / API2: not found — authentication unchanged; 401 tests on every touched route.
- A08 Data integrity: not found — CHECK constraints added; the migration pre-check found 0 violating rows on the branch dev and test databases.
- A09 Logging and alerting: not found — no log change; activity log on refresh unchanged.
- A10 Exceptional conditions: not found — range errors return 422 or `BadRequestError`; the empty-table 503 path is unchanged.
- API3 Object properties: n/a — no wire contract change.
- API4 Resource consumption: found — 🟡 1 (BI fetch timeout). The refresh rate limit and the import chunk size are new bounds.
- API9 Inventory: not found — no new route; T11 updates the Postman collection and module docs.
- API10 Third-party APIs: found and fixed — 🟡 1 (no timeout on the BI response); CODE review be r1 F1 (no size cap on the BI body), fixed.

### ✅ Checked, no issue

- Authorization: 3 routes gated with 401/403 tests; 1 global lookup read list (S01 exception) with 401 and 200-without-permission tests.
- SQL and N+1: tagged templates only; casts on every bound array; chunk size 1000 bounds parameters per statement.
- Fraud and integrity: no client-computed field added; FG ids for handover items come from `resolvePairedFgs` under the lot locks; import names are capped by the shared import schema (category 100, unit 50 characters).
- Jobs: the FG import worker still parses `job.data` with `FGImportJobPayloadSchema`; the transaction keeps `maxWait` 10 s and `timeout` 60 s.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /master/exchange-rates/refresh | ok (no body) | ok (5 per 60 s, then 429) | ok (403) | n/a (global data) | n/a | n/a (history rows are inserted, never updated) | n/a |
| POST /forecast/rm/run | ok (period checked, 422) | ok (existing run lock) | ok (403) | n/a | ok (2100-12 + 12 → 422; DB CHECK) | n/a | n/a |
| POST /qc/handover/:slug/receive | ok (fg_id from the server map) | ok (existing idempotency) | ok (existing 403) | ok (existing) | ok (existing) | ok (status guard) | n/a |
| FG import execute (worker) | ok (names from the owner's preview cache) | ok (`ON CONFLICT`) | ok (existing 403) | ok (cache owner check) | n/a | n/a | ok (names stored, not rendered in a sheet by this change) |

Findings: 🟡 1 — exchange-rate.worker.ts:63 BI fetch without a timeout (S23, C04)
Remediation: fixed — 15 s `AbortSignal.timeout` on every BI request, and (CODE review be r1 F1) a 256 KiB cap on the BI response body read through the stream reader, each with a test
Re-review: `bun run check:security -- --base 7e7720745 --head HEAD` → `security-quality: PASS (25 changed files, 1 security scope(s))` (after the 🟡 fix)
Status: PASS

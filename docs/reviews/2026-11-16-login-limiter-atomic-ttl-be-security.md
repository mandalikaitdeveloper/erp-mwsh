# Security review: login limiter atomic TTL (track be)

Date: 2026-11-16 · Branch: `bugfix/login-limiter-atomic-ttl` · Reviewed: `git diff 5ac20974f..2126a2277`
Plan: [2026-11-16-login-limiter-atomic-ttl](../plans/2026-11-16-login-limiter-atomic-ttl.md) (Bug tier, issue #340)

Scope: apps/api (modules/auth/auth.service.ts `assertLoginRateLimit`; test src/test/auth/auth.login-limiter.test.ts)
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: `bun run check:security -- --base 5ac20974f --head HEAD` → `security-quality: PASS (4 changed files, 1 security scope(s))`
Status: PASS

## Routes reviewed

4 routes in `apps/api/src/modules/auth/auth.route.ts`, all unchanged by this diff:

- `POST /api/auth/login` (`auth.route.ts:20`): public (S01 allows `modules/auth/`), `validate("json", RequestLoginSchema)`. Rate limited in the service: 10 attempts per account and IP, 30 per IP, 15 min (`auth.service.ts:55-57`, `:86-88`).
- `POST /api/auth/refresh` (`:21`): `rateLimiter` 60/min, `originGuard`, `validate`.
- `POST /api/auth/logout` (`:22`): `originGuard`, `validate`.
- `GET /api/auth/me` (`:23`): `authenticate`.

## Business rule coverage (checklist 0)

| Rule (issue #340, plan mini Design) | Test |
|---|---|
| Every login counter has a TTL of at most 900 s after each attempt | `auth.login-limiter.test.ts` "a new attempt gives both counters a TTL" |
| A pair counter without a TTL gets one on the next attempt | "an account and IP counter that exists without a TTL gets one on the next attempt" |
| An IP counter without a TTL gets one on the next attempt | "an IP counter that exists without a TTL gets one on the next attempt" |
| Over the limit: still 429, and the lockout ends | "a counter over the limit without a TTL still answers 429 and now expires" |
| A failed `EXPIRE` never leaves a counter without a TTL | "a failed EXPIRE call never leaves a counter without a TTL" |
| Limits, messages, and the reset after a successful login stay | existing `src/test/auth/` suites (98 pass with `rate-counter.test.ts`) |

Every rule has a test. RED before the fix: 1 pass, 4 fail (`Received: -1`); GREEN after: 5 pass.

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Coverage (owasp.md)

- Idempotency: n/a: the change posts no stock, money, or document. The counter is a rate limit, not an effect row.
- Race conditions: not found: `INCR`, `TTL`, and `EXPIRE` now run in one Lua script (`apps/api/src/lib/rate-counter.ts:5-13`), so no crash or error between two commands can leave a counter without a TTL. Parallel calls count exactly (`src/test/lib/rate-counter.test.ts`, 25 parallel calls).
- N+1: not found: two Redis calls per login, as before (one per counter); no query in a loop.
- A01 Access control / API1 / API5 / API7: not found: no route, key, or scope change. `/login` stays public under `modules/auth/` (S01).
- A02 Misconfiguration / API8: not found: no env, CORS, or header change. The window stays the constant `LOGIN_ATTEMPT_WINDOW_SEC` 900.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: key names still hash the email and the IP with sha256 (`auth.service.ts:60-67`); no secret or token code changed.
- A05 Injection: not found: the Lua script reads `KEYS[1]` (a sha256-derived key) and `ARGV[1]` (the constant window); no user text reaches the script body.
- A06 Insecure design / API6: not found: the fix removes a self-inflicted lockout. A stuck counter now heals on its next attempt instead of blocking the account and IP pair for good.
- A07 Authentication / API2: not found: S15 still holds. The limits, the 429 message, the check order (pair, then IP), and the reset of the pair counter after a successful login (`auth.service.ts:133`) are unchanged. The response does not reveal whether an account exists.
- A08 Data integrity: n/a: no database write changed.
- A09 Logging and alerting: not found: no log line changed.
- A10 Exceptional conditions: not found: a Redis error in `countWithinWindow` propagates as before (the login fails with a 500 from the error handler; no counter is left without a TTL, because the script is atomic).
- API3 Object properties: n/a: no request or response schema change.
- API4 Resource consumption: not found: the fixed window does not grow; a later call never extends the TTL (`rate-counter.ts:3-4`).
- API9 Inventory: n/a: no route change.
- API10 Third-party APIs: n/a: no outbound call.

## ✅ Checked, no issue

- Authorization: 0 routes added or changed; 4 auth routes listed above keep their gates.
- SQL and N+1: no SQL in the diff.
- Fraud and integrity: the login limiter (S15) is stronger: no counter can lose its TTL.
- Jobs: none.
- Organization scope (S09): no boundary added.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /api/auth/login | n/a (no amount, owner, or status in the body) | ok (counted atomically; 429 over the limit, S15) | n/a (public login) | n/a | n/a | n/a | n/a |

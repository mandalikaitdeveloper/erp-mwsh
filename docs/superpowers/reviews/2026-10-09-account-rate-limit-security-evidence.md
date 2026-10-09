# Account rate-limit isolation

Scope: apps/api/src/middleware/rate.limit.ts, apps/api/src/modules/auth/auth.service.ts
Skills: systematic-debugging, backend-type-safety, backend-testing, rbac-permissions, backend-security-review, backend-code-review, verification-before-completion.
Execution context: direct fix on main under the user's existing instructions; FULL execution. No schema, migration or shared contract change.

## Root cause and change

The global limiter runs before authenticate, and its Redis window/block keys used only the socket IP. Users behind a Wi-Fi NAT or a reverse proxy therefore shared a quota and temporary block.

Limiter keys now use account:<verified PASETO sub> when an access token verifies. Refresh/logout use their own verified refresh credential with the handler's JSON-body-before-cookie precedence, including when access has expired. All tokens for one account share the quota; rotating tokens does not reset it. Anonymous/invalid/expired credentials use the existing socket-IP bucket, without trusting forwarded headers. Every limiter namespace uses this resolution, including global, auth-refresh and Outlet readers. Limits and block durations are unchanged. Existing IP blocks cannot block a valid account bucket, but still protect anonymous requests until TTL expiry.

## Security and code review

Findings: Review found unbounded refresh/logout body parsing before block checks and revoked refresh credentials selecting account quotas. Both resolved.
Remediation: Session request bodies are bounded to 16 KiB before JSON parsing, counting actual stream bytes even without or with misleading Content-Length. Oversized requests return 413 outside the invalid-credential catch. Refresh/logout identity now requires a persisted matching jti/account/family, not revoked or replaced, unexpired database record and ACTIVE account; invalid sessions use IP quotas. Database access remains in auth.service.ts via an indexed read-only lookup. Database failures propagate rather than silently falling back to a shared IP. Identity still requires authenticated PASETO decryption/type/expiry checks. The limiter does not authorize requests; all downstream authentication/permission/session checks remain. No token/cookie contents logged, database mutation, new route, permission, DTO or unsafe query.
Re-review: Final diff inspected under backend-security-review and backend-code-review; no unresolved blocking findings. Regressions cover size enforcement before denial, absent/false Content-Length, revoked/rotated/expired/unknown/wrong-family sessions, active-cookie isolation and JSON reuse through both limiter layers and downstream validation.
Status: PASS

## Verification ledger

Exclusive local DB/Redis owner: /root. Targets validated by assertCurrentTestEnvironment: localhost flamboyan_test and Redis DB 2. Database backup: /private/tmp/rate-limit-account-test.dump; restored with pg_restore exit 0 after every dependent runner exited. Test runtime is Bun 1.3.14. Middleware tests temporarily set only the imported env.NODE_ENV flag to production in try/finally to exercise real limiting against real isolated Redis; process environment and database targets remain test.

- RED: three cross-account/refresh regressions returned 429 instead of 200; four existing/key/forgery tests passed.
- Final GREEN: `bun test --serial src/test/middleware/rate.limit.test.ts src/test/auth/auth.route.test.ts src/test/auth/auth.service.test.ts` — 43 pass, 0 fail, 94 assertions.
- Other limiter consumers: `bun test --serial src/test/outlet/view/view.routes.test.ts src/test/outlet/safety-stock/safety-stock.routes.test.ts` — 14 pass, 0 fail, 204 assertions; unchanged consumer evidence retained after logout-only correction.
- `bun run gate` (apps/api) — conventions 0 errors/warnings; architecture 21 pass; typecheck exit 0. Fresh `bun run typecheck` after logout correction — exit 0.
- `git diff --check` — exit 0.

## Review remediation verification

- RED: oversized body returned 429 instead of 413; revoked refresh spent account quota and caused a valid access request to return 429.
- GREEN: rate-limit + auth route/service run: 47 pass, 0 fail, 117 assertions. After a test-header typing correction, affected rate-limit file rerun: 16 pass, 0 fail, 51 assertions; auth evidence remains valid for unchanged code.
- API gate conventions and architecture: 0 errors/warnings, 21 tests pass. Initial test-header type error corrected; fresh typecheck exit 0. Diff check exit 0.
- Exclusive runner /root used same validated test targets; backup /private/tmp/rate-limit-review-test.dump restored with pg_restore exit 0 after dependent runners exited.

Limitations: no deployment or live-server validation. Login/anonymous traffic remains IP-based; reverse-proxy client-IP configuration is not changed because trusted proxy topology is unavailable. K6 skipped — not requested.

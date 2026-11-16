# Security Review — erp-sso-provider, be track (T7–T14)

Scope: apps/api (`modules/oidc/`, `modules/application/me/sso/`, `modules/application/integration-client/`, `modules/auth/auth.service.ts`, `modules/application/user/user.service.ts`, `modules/application/rbac/account/account.service.ts`, `modules/application/me/me.service.ts`, `lib/oidc-signing.ts`, `lib/oidc-code.ts`, `lib/oauth.response.ts`, `lib/integration-key.ts`, `queues/sso-session.queue.ts`, `config/env.ts`, `config/queue.ts`, `worker.ts`, `app.ts`, `middleware/auth.ts`, `lib/paseto.ts`)
Skill: backend-security-review
Reviewed range: 5f1600eb..e5b92eed (T7 `004afcf3`, T8 `f80136ae`, T9 `45eb617f`, T10 `c5a5a9cb`, T11 `fe6d27e5`, T12 `bc42a75d`, T13 `b37733fc` + fix `e5b92eed`, T14 `dd31d36c`); continuation `5a68bec9..57f7cfe8` (F1+F4 `bebbe2e2`, F3 `e02de4f5`, F2 `13306d05`, F6 `57f7cfe8`)
Reviewer: Claude Code (claude-sonnet-5-5), building session (self-review; the code review gate is another model family)
Findings: F1 (must fix), F2–F4 (should fix), F5 (should fix, deferred), F6 and F7 (decisions for ARC, accepted).
Remediation:
- F1 fixed: `TokenResponse` and `TokenResult` moved from `modules/oidc/token/token.schema.ts` to `modules/oidc/token/token.service.ts:26,34` (internal types). `token.schema.ts` now holds only `TokenRequestSchema` and `TokenRequestDTO`. No scanner allowlist entry. Commit `bebbe2e2`.
- F2 fixed: `isBlockedAddress` (`modules/oidc/queue/sso-session.service.ts:46`) and `assertDeliverableHost` (`:70`) run before each delivery attempt (`:148`). A host that resolves to loopback (except `http://localhost` outside production), link-local (`169.254.0.0/16` with `169.254.169.254`, `fe80::/10`), `0.0.0.0/8`, multicast, `fd00:ec2::254`, or an IPv4-mapped form of these is refused with no request, a `warn` log with the client and the sid, and a failed attempt (the last attempt records FAILED). A literal IP is checked without a lookup. Other private ranges are allowed. Tests: `src/test/oidc/queue/sso-session.queue.test.ts` (address table, injected resolver, one blocked address among several, last attempt, lookup failure, private address delivered). Superseded by the S21 exception and the pinned connection below (code review be r1 b5-F3, b5-F4), which close the DNS-rebinding residual. Commit `13306d05`.
- F3 fixed: `bodyLimit` of 8 KiB before `validate` on `POST /api/app/me/sso/authorize` (`modules/application/me/sso/sso.route.ts:16,21`, `PayloadTooLargeError` gives 413). Tests: 413 for a 9 KiB body and for a streamed body without `Content-Length` (`src/test/me/sso/sso.route.test.ts`). Commit `e02de4f5`.
- F4 fixed: `countWithinWindow` (`lib/rate-counter.ts:18`) runs INCR and EXPIRE in one Lua script and gives a TTL to a key that has none. The three new counters use it: authorize per account (`modules/application/me/sso/sso.service.ts:40`), failed client authentication per IP (`modules/oidc/token/token.service.ts:47`), token per client (`:92`). The login limiter is unchanged (follow-up). Tests: `src/test/lib/rate-counter.test.ts` (TTL on first call, no window extension, a key without TTL gets one, 25 parallel calls, expiry) and a TTL assertion on each of the three counters. Commit `bebbe2e2`.
- F5 deferred (low): no code change. The proxy address and the failed-authentication limiter are recorded in the plan Rollout note (spec D5); the `listApps` part is closed by code review be r1 (b3-F1): `take` is 100. Revisit when the production topology is known.
- F6 accepted as built: the random opaque `access_token` stays (RFC 6749 §5.1, `openid-client`); ARC updated `api.md` and ADR 0006 on the plan branch. Test `F6: the opaque access_token is random, not stored, and no route accepts it` (`src/test/oidc/token.test.ts`): the value is 43 random characters, differs per call, is not the ID token, is not in Redis or the database, and gives 401 on `/api/app/me`, `/api/app/me/sso/apps`, `/api/app/integration-clients`, and `/api/integration/v1/catalog/outlets`. Commit `57f7cfe8`.
- F7 accepted: the plan ownership now includes `me.service.ts`, `rbac/account/account.service.ts`, `lib/oidc-code.ts`, `lib/oauth.response.ts`, and `lib/rate-counter.ts`. No code change.
Re-review: on HEAD `57f7cfe8`, before this evidence commit: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0; `bun run --cwd apps/api test src/test/lib src/test/auth src/test/user src/test/me src/test/rbac src/test/integration-client src/test/oidc src/test/integration` exit 0 (731 pass, 0 fail); `bun run check:parity` exit 0 (0 error, 0 warn). The first review run of `bun run check:security` printed `BSEC004 apps/api/src/modules/oidc/token/token.schema.ts:13`; that file no longer holds a token field. The orchestrator runs `check:security` as its gate (not run in this launch).
Status: PASS

## Re-review after CODE review be r1 (fixes `b089e5b5`..`66108fcd`)

Record: `docs/reviews/2026-11-16-erp-sso-provider-code-be-r1.md` (Dispositions). Result: no new finding; the fixes below
close the high and medium findings of r1 and add no new route, permission, or contract field.

| r1 item | Fix | Where | Test |
|---|---|---|---|
| b6-F1 (high), b5-F1, b7-F1 (D14) | One transaction-scoped advisory lock per account (`pg_advisory_xact_lock(namespace, hashtext(account_id))`, tagged template). Taken as the first statement in: refresh rotation and its inactive-account revoke, logout (now one transaction: lock, re-read the token, then revoke the family), every revocation by account (`user.service` suspend, role change, password reset; `me.service.changePassword`; `rbac/account/account.service.assignRole`), and the token exchange (family re-check and `SsoSession` insert under the lock). Lock order: this lock first, then `RBAC_GRANT`, then rows. The enqueue stays after the commit. | `lib/account-session-lock.ts`, `modules/auth/auth.service.ts:178,224,282`, `modules/application/user/user.service.ts:201,229,258,315`, `me/me.service.ts:56`, `rbac/account/account.service.ts:70`, `modules/oidc/token/token.service.ts:121` | `src/test/oidc/session-lock.race.test.ts`: a test transaction holds the lock, the calls queue in a known order; refresh vs logout in both orders, five account-wide writers vs a refresh, token exchange vs logout and vs an account-wide revocation in both orders (no live token, no live session after the end job). RED first: 11 of 12 failed (nothing waited for the lock) |
| b5-F2 (partly) | The code-use record is written before the session and the token; when it cannot be stored, the exchange answers 503 `temporarily_unavailable` (OAuth format, `no-store`, `Retry-After`) and creates nothing. The 600 s TTL stays (rejected part of the finding). | `token.service.ts:143,194` | `token.test.ts` (503 case, marker TTL 590–600 s) |
| b5-F3, b5-F4 (S21 exception) | `OIDC_BACKCHANNEL_ALLOWED_HOSTS` (comma list, default empty). Before each delivery the host is resolved once (5 s limit) and every address is checked: loopback (except the `http://localhost` dev rule), link-local, `0.0.0.0/8`, metadata, multicast are refused always; `10/8`, `172.16/12`, `192.168/16`, `100.64/10`, `fc00::/7` are refused unless the host is listed. The request connects to the checked address through `node:http(s)` with a custom `lookup`; the host name stays the `Host` header and the TLS `servername`; no redirect; 5 s timeout. IPv4 is preferred. | `modules/oidc/queue/sso-session.service.ts:72,116,140`, `config/env.ts`, `.env.example` | `sso-session.queue.test.ts`: address tables, listed and unlisted private hosts, metadata refused even when listed, the post receives the checked address, lookup timeout, pinned transport (Host header, no redirect, timeout, `lookup` in both forms, server name) |
| b2-F1 | A 4xx answer records FAILED and throws `UnrecoverableError`; 5xx, timeout, and network errors keep the retry. | `sso-session.service.ts:221,236` | `sso-session.queue.test.ts` (400, 401, 404, 410; 502, timeout, refused) |
| b3-F1 | `listApps` takes at most 100 rows, in code order. | `me/sso/sso.service.ts:36,122` | `sso.service.test.ts` (105 clients give 100) |
| b6-F2 | The "another account's family" test creates a live family for a second account; `authorize` refuses it for the first account and serves the owner. | test only | `sso.service.test.ts` |
| b7-F2 | The call-site scanner matches `<any client>.refreshToken.update/updateMany/upsert` whose `data` names `revoked_at` (or is not an object literal) and raw `UPDATE refresh_tokens ... revoked_at`. It fails on fixture sources without an enqueue; a mutation of `me.service.ts` (enqueue removed) failed the real scan and was restored. | `src/test/oidc/revocation-call-sites.test.ts` | the same file |
| b7-F3 | End jobs enqueue deliveries in chunks of 100 (C05). | `sso-session.service.ts:17,173` | `sso-session.queue.test.ts` (250 sessions, at most 100 in flight) |
| b4-F1 | Rejected: same as F5, deferred in the plan Rollout note. | – | – |

A defect that the race test found in the first lock version: `changeRole` and `assignRole` took `RBAC_GRANT` and an accounts row
before the account lock and deadlocked with a refresh (40P01). Every writer now takes the account lock first. Residual risk: none
new. The logout semantics are unchanged for a token that was already rotated at the start (no-op, existing test); a token that was
current at the start and is rotated by a concurrent refresh still ends the family.

Commands on HEAD `66108fcd` before this evidence commit: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0;
`bun run --cwd apps/api test src/test/lib src/test/auth src/test/user src/test/me src/test/rbac src/test/integration-client src/test/oidc src/test/integration`
exit 0 (767 pass, 0 fail); `bun run check:parity` exit 0 (0 error, 0 warn). `check:security` is the orchestrator gate and was not run.

## Re-review after CODE review be r2 (fix r2a-F1)

Record: `docs/reviews/2026-11-16-erp-sso-provider-code-be-r2.md`. Result: no new finding.

| r2 item | Fix | Where | Test |
|---|---|---|---|
| r2a-F1 (high, D14) | `login` created its refresh token without the account lock and without reading the account again, so a suspend that committed between the password check and the insert left a live session for a suspended account. Now: the rate limit and the password check (argon2) stay outside any transaction; then one transaction takes `lockAccountSessions` first, reads the account again with its role and profile, refuses with the same `Invalid credentials` when it is not `ACTIVE` or when its password hash changed since the check, and only then creates the token. The attempt counter is cleared only after a login that produced a session. The claims and the response come from the row read under the lock. | `modules/auth/auth.service.ts` (`login`) | `src/test/auth/auth.login-lock.test.ts`: suspend commits while login waits (login fails, no refresh token); password change commits while login waits (no token); login first then suspend (one token, none live); suspend first then login (refused, no token); active account still logs in. RED first: 4 of 5 failed |

Other code paths that create a refresh token (`grep refreshToken.create` in `apps/api/src`, non-test): two, both in `modules/auth/auth.service.ts`.
1. `login`: fixed as above.
2. `refresh` (rotation, `tx.refreshToken.create`): already inside one transaction that takes `lockAccountSessions` first. Every suspend, password reset, role change, and password change revokes all tokens of the account under the same lock, so a rotation either runs before the revocation (its new token is then revoked) or finds its old token revoked and takes the reuse path. The account status check after the commit revokes the family under the lock when the account is no longer `ACTIVE`. No change needed.
No other writer: no seed, script, or raw SQL inserts into `refresh_tokens`.

Commands on the fix commit: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0; `bun run --cwd apps/api test src/test/auth src/test/user src/test/me src/test/oidc` exit 0 (351 pass, 0 fail); `bun run check:parity` exit 0 (0 error, 0 warn). `check:security` was run by the orchestrator gate and not in this launch.

## Re-review after CODE review be r2 (Additional findings W-F1 to W-F4)

Record: `docs/reviews/2026-11-16-erp-sso-provider-code-be-r2.md` (section Additional findings). Result: no new finding.

| r2 item | Fix | Where | Test |
|---|---|---|---|
| W-F1 (medium, D14) | A replayed code could read the code-use record before the first exchange had created its `SsoSession`, and end nothing. Now one Lua script reads the code, writes the use record, and then deletes the code (order fixed in r3-F1), so a replay that finds the code gone always finds the record. The record holds the sid and the account id. The replay takes `lockAccountSessions` for that account first, so it waits for the first exchange to commit its session, then ends it and queues its back-channel job. When the script fails, nothing is consumed and the exchange answers 503 (the app can use the same code again). | `modules/oidc/token/token.service.ts` (`CONSUME_CODE_SCRIPT`, `consumeCode`, `endSessionOfUsedCode`) | `src/test/oidc/session-lock.race.test.ts` (held lock: first exchange waits after consuming the code, the replay arrives, then the first session is ended with its job queued; a late replay), `src/test/oidc/token.test.ts` (record holds sid and account; 503 leaves the code usable). RED first: 4 failed |
| W-F2 (medium, S21) | `isBlockedAddress` decodes the IPv4 inside NAT64 `64:ff9b::/96` (last 32 bits), NAT64 `64:ff9b:1::/48` (octets 6, 7, 9, 10, RFC 6052 §2.2), and the IPv4-compatible form `::a.b.c.d`, and applies the IPv4 rules (metadata, link-local, `0.0.0.0/8`, multicast, loopback always refused; private refused unless the host is listed). `::ffff:` mapped stays. | `modules/oidc/queue/sso-session.service.ts` (`embeddedIpv4`, `isBlockedAddress`) | `sso-session.queue.test.ts`: metadata, loopback, multicast, and `0.0.0.0` through both NAT64 forms, private addresses through NAT64 and the compatible form (refused unless listed), public addresses through NAT64 (allowed). RED first: 14 failed |
| W-F3 (low) | The call-site scanner treats a `data` object with a spread as a possible `revoked_at` write. | `src/test/oidc/revocation-call-sites.test.ts` | the same file (fixtures with a spread fail without an enqueue and pass with one). RED first: 1 failed |
| W-F4 (low) | Stale claims removed: `listApps` has `take` 100 (F5 text), `endSessions` enqueues in chunks of 100 (checklist and N+1 line). | this file | – |

Extra: the IPv4-compatible form `::a9fe:a9fe` passed the old check; it is covered by the same decoding.

Commands on HEAD `ca8f3bb4` before this evidence commit: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0;
`bun run --cwd apps/api test src/test/auth src/test/oidc src/test/me src/test/user` exit 0 (372 pass, 0 fail); `bun run check:parity` exit 0
(0 error, 0 warn). `check:security` is the orchestrator gate and was not run.

## Re-review after CODE review be r3 (F1)

Record: `docs/reviews/2026-11-16-erp-sso-provider-code-be-r3.md`. Result: no new finding.

| r3 item | Fix | Where | Test |
|---|---|---|---|
| F1 (medium, BR4, AB2) | The consume script read the code with `GETDEL` before it wrote the use marker. Redis does not roll back the writes of a failing script, so a failing `SET` (for example out of memory) consumed the code without a marker. The order inside the one script is now: `GET` the code (nil returns nil), `SET` the marker (sid, account id, TTL as before), then `DEL` the code, and the code is returned only after both writes. A failing `SET` aborts the script before the `DEL`, so the code stays and the exchange answers 503. The script stays atomic: no other call sees the code between the `SET` and the `DEL`, so single use and the replay record of W-F1 hold. | `modules/oidc/token/token.service.ts` (`CONSUME_CODE_SCRIPT`, `consumeCode`) | `src/test/oidc/token.test.ts`: `consumeCode` with a TTL that Redis refuses (the real function and script, only the TTL argument is invalid): 503 `temporarily_unavailable`, the code is still there, no marker, then the same code works once and a second use gives 400; `consumeCode` returns the payload once, writes the marker with the account, removes the code. RED first: the code was gone after the failure |

Commands on the fix commit: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0; `bun run --cwd apps/api test src/test/oidc src/test/auth` exit 0 (201 pass, 0 fail); `bun run check:parity` exit 0 (0 error, 0 warn). `check:security` is the orchestrator gate and was not run.

## Routes reviewed

9 registrations: 8 new and 1 with a changed response.

| Route | Guard | Validation | 401 / 403 test |
|---|---|---|---|
| `PUT /api/app/integration-clients/:code/sso` | `requirePerm(system:integration:manage)` | `validate("param")`, `validate("json", RequestIntegrationSsoSettingsSchema)` | yes (`integration-client.sso.test.ts`) |
| `POST /api/app/integration-clients/:code/sso/secrets` | `requirePerm(system:integration:manage)` | param, json (label) | yes |
| `POST /api/app/integration-clients/:code/sso/secrets/:prefix/revoke` | `requirePerm(system:integration:manage)` | param | yes |
| `GET /api/app/integration-clients/:code` (changed response) | `requirePerm(system:integration:read)` | param | yes (existing + detail does not hold secret or hash) |
| `POST /api/app/me/sso/authorize` | self-service (S01 exception, `me/`), account from the token | `validate("json", z.record)` then the service parses `RequestSsoAuthorizeSchema` | 401 yes; own-account scope yes; no 403 test by rule |
| `GET /api/app/me/sso/apps` | self-service | none needed | 401 yes; own-account scope yes |
| `GET /api/oidc/.well-known/openid-configuration` | public by design (no secret) | none | n/a |
| `GET /api/oidc/jwks` | public by design (public keys only, test checks no `d`) | none | n/a |
| `POST /api/oidc/token` | `client_secret_basic` against the SSO secret hash, before the code is read | form parsed by the controller, `TokenRequestSchema` in the service, `bodyLimit` 8 KiB | wrong, missing, malformed, revoked secret; SSO off; SUSPENDED client: all 401 `invalid_client`, code stays |

Sibling routes of the touched modules (`integration-client`: 9 existing registrations) keep their `requirePerm`.

## Checklist

- 0 Business rules: BR1 (AC2, AB3: service and route tests), BR2 (AC3, AB1), BR3 (AC4, AB5), BR4 (AC5, AC6, AB2, parallel exchange), BR5 (AC7, AB4), BR6 (AC8, AC9, AB6), BR7 (AC10), BR8 (AC11, AC11b), BR9 (AC12, AB7), BR10 (AC13: `src/test/integration/` passes unchanged; SSO secret and API key never parse as each other), BR12 (AC16), BR13 (AC17, AC17b, AC17c), BR14 (AC18), BR15 (AC19, exact claim list), BR16 (AC20). Gaps: BR11, AC14, AC15, AC22 are UI (FE track); BR17 / AC21 has the family-liveness test, not a "29 days old" test. AB8 is a verifier test; AB9 and AB10 are satellite-side rules (ERP side tested: logout token verifies with the JWKS). 
- 1 Authorization: the three admin routes keep `system:integration:manage`; the me routes read only the token's account (`user.id`, `user.fid`); the body cannot name another account (tested with `account_id` and `subject` fields in the body). Account status, Jabatan, and the app key come from the database at call time (tested: key removed after the token was issued gives 403). The actor of every log comes from the token or the database.
- 2 SQL: one tagged-template query (`FOR UPDATE` on `integration_clients`); everything else is Prisma. No `$queryRawUnsafe`. No sort key added. No `await` in a loop over rows: `endSessions` enqueues in chunks of 100 (code review be r1, b7-F3); `cleanupSessions` loops over batches of 1000, not rows (D09).
- 3 Input: the token form has a 8 KiB body limit, content-type check, duplicate-parameter refusal, and `TokenRequestSchema` (verifier 43–128 chars). The authorize body has an 8 KiB `bodyLimit`, then `z.record`, then the shared schema with max lengths (F3 fixed). SSO settings: HTTPS only, no fragment, no credentials, 5 URIs, localhost refused in production (test with `env.isProduction`).
- 4 Data exposure: the detail response carries the secret prefix, never the hash or the secret (test). The plain secret appears once, with `Cache-Control: no-store`. The ID token has exactly BR15 plus protocol claims (test lists the keys). The activity rows hold the client code, `is_system`, the IP, and the prefix; tests assert no code, secret, or token in a row. Errors on the token endpoint are fixed OAuth strings. `access_token` is random and never stored (F6).
- 5 Configuration: `OIDC_ISSUER`, `OIDC_AUTHORIZE_URL`, `OIDC_SIGNING_KEYS`, `OIDC_TOKEN_RATE_LIMIT_PER_MIN` are in `env.ts` and `.env.example` (no key). Production refuses http issuer and empty keys; `NODE_ENV=test` alone may leave the key empty (an ephemeral key is generated). `jose` 6.2.17 added; `bun audit` exit 1 with 54 lines of existing advisories (glob, deepmerge-ts, brace-expansion via exceljs, googleapis, prisma, archunit, ts-morph); none names `jose`.
- 6 Jobs and integrations: all three workers parse `job.data` with `.parse` before use (BSEC005 passes). Payloads carry the family id, account id, revoke time, or sid; no secret. Cleanup holds a `SET NX EX` lock released in `finally`. Delivery: no redirect following, 5 s timeout, one attempt per job run, outside any transaction. Enqueue happens after the commit; a failed enqueue is logged and never thrown (tests). F2 (fixed) covers the outbound URL.
- 7 Organization scope: no boundary added or claimed.
- 8 Fraud and integrity: the code is single use through one atomic script that reads it, writes the use record, and deletes it (parallel test: one winner); the secret cap uses a row lock (parallel test: 2 of 5); a replayed code ends the session of its first use; the code binds client, `redirect_uri`, PKCE challenge, account, and family; the family must be live at authorize and at the token step. A second end of a session is a no-op (`ended_at: null` in the `where`). The account-wide end keeps sessions that the user opened after the revocation (fix `e5b92eed`). No money, stock, or posted record is touched.
- 9 Identity, outbound, cost: `/api/app/*` still takes only the PASETO token; `/api/oidc/token` takes only an SSO secret (`erp_` API key and PASETO token both give 401, tested). Per-account limit on authorize (20 per 60 s, 429 with `Retry-After`), per-client limit on token, per-IP limit on failed client authentication that never counts a valid client. Outbound call to the logout URI: see F2. No new debug route.

## Findings

### 🔴 Must fix (disposition: fixed)

**F1 — `apps/api/src/modules/oidc/token/token.schema.ts:13` — BSEC004 (`check:security` FAIL).** The type `TokenResponse` lives in a `*.schema.ts` file and has the fields `access_token` and `id_token`. Risk: none for exposure (the token endpoint must return the ID token, and the type is not a stored or logged schema), but the gate fails, so CI fails. Fix: move `TokenResponse` and `TokenResult` into `token.service.ts` (an internal type, not a contract file). Do not add an allowlist entry to the scanner.

### 🟡 Should fix (disposition: F2, F3, F4 fixed; F5 deferred)

**F2 — `modules/oidc/queue/sso-session.service.ts` (`deliverBackchannelLogout`) — S21 SSRF.** The logout URI is an admin setting (`system:integration:manage`). The service checks the scheme (https, or http://localhost outside production) but not the resolved address. Risk: a privileged admin can aim a blind POST (a form with a signed logout token) at an internal HTTPS host. The response is never shown. Satellite apps are internal, so a plain private-address block would break DRP. Fix (needs an ARC decision): block link-local, loopback, and cloud-metadata ranges after DNS resolution, allow other private ranges, and re-check at each attempt; or accept the risk in the ADR for admins with that key.

**F3 — `modules/application/me/sso/sso.route.ts` — S06.** `POST /authorize` validates the body as `z.record(z.string(), z.unknown())` and has no `bodyLimit`, so one authenticated account can make the API parse a very large JSON body (20 calls per minute per account). Fix: add `bodyLimit` of 8 KiB before `validate`.

**F4 — `me/sso/sso.service.ts` (`assertAuthorizeRateLimit`), `oidc/token/token.service.ts` (`rejectClient`, `assertClientRateLimit`) — rate counters.** `INCR` then `EXPIRE` is two commands. A crash between them leaves a counter without a TTL, so that account, client, or IP stays limited. The same pattern exists in the login limiter. Fix: one Lua script or `EXPIRE` when `TTL` is -1, shared by the three counters.

**F5 — `oidc/token/token.controller.ts` (`clientIp`) — IP limiter behind a proxy.** The failed-authentication limiter keys on `getConnInfo` (the socket address). Behind a reverse proxy, every caller shares the proxy address, so a flood of bad secrets makes a legitimate client with a typo see 429 instead of 401. Valid clients are still served. Fix: when the production topology is known (Rollout note, spec D5), key on the trusted forwarded address. Also: `listApps` had no `take` cap (D10); fixed in code review be r1 (b3-F1, `take` 100).

### Decisions for ARC (disposition: both accepted)

**F6 — token response `access_token`.** `docs/modules/sso/api.md` and ADR 0006 say the token endpoint returns no access token (Q4). `openid-client` v6 and `oauth4webapi` reject a token response without `access_token`. The code returns a random value that is never stored and accepted nowhere, and no refresh token. ARC must update `api.md` and ADR 0006 (T23, T24), or tell BE to drop the field and check DRP with its library.

**F7 — ownership.** N5 requires every `refreshToken.updateMany` of `revoked_at` to enqueue. Two call sites are outside the BE ownership list: `modules/application/rbac/account/account.service.ts` (`assignRole`) and `modules/application/me/me.service.ts` (`changePassword`). Each got an import and one `enqueueEndSsoSessions` call after its transaction. The plan lists only `auth.service.ts` and `user.service.ts` in T14. Confirm the extension, or move the two edits to another owner.

## Coverage (owasp.md)

- Idempotency: n/a — no endpoint posts stock, money, or a document. Authorize issues one code per call (a repeat is harmless); the token exchange is single use by design; secret creation is not an idempotent effect (the cap and the row lock bound it).
- Race conditions: not found — checked the code exchange (the atomic consume script, 6 parallel calls, 1 token), the secret cap (5 parallel creates, 2 pass), the second end of a session (`ended_at: null` guard), and two parallel end jobs (the sid job id dedupes the delivery).
- N+1: not found — checked `listApps` (2 queries), `endSessions` (1 select, 1 update, enqueues in chunks of 100), `cleanupSessions` (batches), the detail DTO (one include).
- A01 Access control / API1 / API5 / API7: not found — admin routes keep their key; me routes are own-account only; token endpoint authenticates the client before the code; the public-input limit finding F3 is fixed.
- A02 Misconfiguration / API8: found — F5 (proxy address), deferred to the Rollout note. OIDC env values validated at start; production refuses http and empty keys.
- A03 Supply chain: not found — `jose` 6.2.17 added; `bun audit` lists only existing advisories, none for `jose`.
- A04 Cryptography: not found — ES256 with P-256 only (non-EC keys refused at start), private keys only from the environment, public JWKS rebuilt from public members, PKCE compare in constant time, secrets 256-bit random with SHA-256 hash, code stored as a hash.
- A05 Injection: not found — one tagged-template query; no string-built SQL; the form is parsed with `URLSearchParams`; activity text holds fixed words, DB values, and the IP.
- A06 Insecure design / API6: found — F2 (outbound URL, fixed; allowlist and pinned connection added after r1), F6 (doc and code differed on `access_token`; accepted, docs updated).
- A07 Authentication / API2: not found — client authentication first, uniform `invalid_client`, per-IP limit on failures, per-client limit on use, revoked and suspended handled; account and family are re-read at the token step.
- A08 Data integrity: not found — single-use code, atomic guards, after-commit enqueue; the account-wide end no longer touches sessions opened after the revocation.
- A09 Logging and alerting: not found — issued codes, refusals, and session creation write one activity row each; failed client authentication and the last failed delivery write error or warn logs with the client and the sid; no secret, code, or token in a log or row (tests).
- A10 Exceptional conditions: not found — Redis down gives 503 `SSO_UNAVAILABLE`; a failed enqueue never fails a logout or a suspend; a delivery failure retries and ends as FAILED.
- API3 Object properties: not found — response schemas are strict; the detail response adds fields only (H06).
- API4 Resource consumption: found — F3 (no body limit on authorize, fixed), F4 (counter without TTL, fixed); token body 8 KiB, 5 s delivery timeout, rate limits in place.
- API9 Inventory: not found — new routes are in `docs/modules/sso/api.md`. The OpenAPI file lists only `/api/integration/v1`; `/api/oidc` is outside it by design.
- API10 Third-party APIs: found — F2 (the logout URI of a satellite app, fixed).

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /:code/sso | ok: schema refuses a key outside module sso and bad URIs | ok: same result | ok: 403 with read key | n/a: global admin data | ok: 6 URIs → 422 | n/a | n/a |
| POST /:code/sso/secrets | ok: label only | ok: cap by row lock, 5 parallel → 2 | ok: 403 | n/a | n/a | n/a | n/a |
| POST /:code/sso/secrets/:prefix/revoke | ok: prefix of another client → 404 | ok: second revoke keeps the first `revoked_at` | ok: 403 | ok: 404 for another client's prefix | n/a | ok: never deleted | n/a |
| POST /me/sso/authorize | ok: body `account_id` ignored, actor from token | ok: one code per call, rate limit 20/min | ok: no key → 403 `SSO_ACCESS_DENIED` | ok: token account only | n/a | n/a | n/a (body size: 8 KiB limit, F3) |
| POST /oidc/token | ok: code binds client, `redirect_uri`, PKCE | ok: second use refused, session of the first use ended | ok: wrong or revoked secret → 401 | ok: code of another client → `invalid_grant` | n/a | n/a | n/a |

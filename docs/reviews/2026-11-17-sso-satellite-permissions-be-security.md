# Security Review — sso-satellite-permissions, be track (T4–T6)

Scope: apps/api (`modules/oidc/logout/`, `modules/oidc/token/token.service.ts`, `modules/oidc/discovery/discovery.service.ts`, `modules/oidc/oidc.routes.ts`, `config/env.ts`, `.env.example`, and the tests under `src/test/oidc/`, `src/test/arch/satellite-permission.arch.test.ts`, `src/test/rbac/role.route.test.ts`). Neighbour code read for the findings: `modules/application/rbac/role/role.service.ts`, `middleware/request.logger.ts`, `middleware/sanitizer.ts`, `lib/logger.ts`, `app.ts`.
Skill: backend-security-review
Reviewed range: `eae0f8814..2ffa86643` (T4 `0e04319b6`, T5 `15c95d098`, T6 `befa056a3`, evidence `eabbff8df`, T19 fix `2ffa86643`)
Reviewer: Claude Code (claude-sonnet-5-5), building session (self-review; the code review gate is another model family)
Findings: F1 (medium, fixed), F2 (medium, fixed, user decision Q21), F3 (low, accepted, docs), F4 (low, accepted, rollout note N4), F5 (low, fixed); F6 and F7 (information, accepted).
Remediation: F1, F2, and F5 are fixed in `2ffa86643` (details in the Dispositions section). F3 and F4 are documentation items of the ARC position (T13, plan note N4); no code.
Re-review: on HEAD `2ffa86643`, before this evidence commit, with `backend-security-review` on `eae0f8814..HEAD`: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error and 1 existing warn in `forecast/settings`, arch 31 pass, `tsc` clean); `cd apps/api && bun test --serial src/test/oidc src/test/rbac src/test/lib src/test/user src/test/auth` (slot `flamboyan_ssoperm_be_test`, `REDIS_DB` 11) exit 0 (604 pass, 0 fail); `bun run check:parity` exit 0 (0 error, 0 warn); `bun run check:security -- --base eae0f8814 --head HEAD` printed no BSEC finding (its only error was the missing `Status: PASS` line, set below). No new finding. See the Re-review section.
Status: PASS

## Findings

### F1 — medium — the `id_token_hint` reaches the logs in clear (S03, S26, A09)

Evidence: `serializeLogValue` redacts keys that match `^(password|token|secret|key|…)` (`lib/logger.ts:5`). The key `id_token_hint` starts with `id_`, so it is not redacted. A probe of `serializeLogValue({ query: { id_token_hint: "…" } })` printed the value as is. `requestLogger` writes the whole query as metadata (`middleware/request.logger.ts:34`), and `honoLogger` writes the full URL in the message (`app.ts:75`, `logger.http(str)`), which no redaction reads. The test log of `logout.test.ts` shows `GET /api/oidc/logout?id_token_hint=eyJ…`. With `LOG_LEVEL=info` the 2xx and 3xx lines stay out, but every 4xx line (a 429 of the logout rate limit, a 400 of the sanitizer) and any run with `LOG_LEVEL=http` or `debug` writes the hint.
Impact: the hint is a signed ID token of the user. It holds `sub`, `email`, `name`, and the `sid`, and it ends the ERP session of that `sid` for up to 24 h (BR20). A reader of the log file can force-logout the user. It is no credential for the ERP API.
Proposed fix (outside the ownership of this launch: `lib/logger.ts`, `app.ts`): (1) widen `SENSITIVE_KEY` to match `id_token`, `id_token_hint`, and `code_verifier` (`(^|_)(token|…)` or an explicit list), with a unit test in `src/test/lib/`; (2) make the `honoLogger` writer cut the query string for the `/api/oidc/` path, or log `c.req.path` only. Test: a request with a hint at `LOG_LEVEL=http` leaves no `eyJ` text in the captured log lines.

### F2 — medium — a Jabatan permission edit does not end the SSO sessions (BR13, AC27, BR18)

Evidence: `updateRolePermissions` (`modules/application/rbac/role/role.service.ts:126-153`) writes `roles.permissions` and returns. It revokes no refresh token and queues no end-session job. The call-site scan (`revocation-call-sites.test.ts`) lists `auth`, `user`, `rbac/account`, `me`, and now `oidc/logout`, but not `rbac/role`. The existing AC17c tests (`user.sso-end.test.ts`, `auth.sso-end.test.ts`) cover a change of the account's Jabatan, a password reset, a suspend, and a logout. None covers the edit of the key list of a Jabatan. So AC27 ("an admin removes `drp:integration:read` from B's Jabatan, then ERP sends a logout token for that session") is not met by the existing path, and the T6 Verification text "existing AC17c test still green" does not prove it. ADR 0006 Addendum ("A Jabatan change already ends the satellite sessions (BR13), so a permission change reaches DRP at once") is true for a change of the account's Jabatan only.
Impact: `app_permissions` is read at token exchange. After the edit, the live DRP session keeps the old keys until DRP ends it. A removed `drp:integration:manage` key stays active in DRP for the life of that session. The same holds for a removed `sso:drp:access`.
Proposed fix (needs an ARC decision on scope, because it changes `rbac/role`): after the commit of `updateRolePermissions`, when the removed or added keys include a satellite key (prefix from `appPrefixOf`) or any `sso:*:access` key, queue `enqueueEndSsoSessions({ kind: "account", subject, revokedAt })` for each account of the Jabatan. The account job ends the DRP sessions only; the ERP web session stays and the user opens DRP again for a fresh token. Read the accounts with one `findMany` (no loop of queries) and queue in chunks of 100 (C05). Add the file to `revocation-call-sites` if the fix also writes `revoked_at`. Tests: AC27 as a route test of `PUT /api/app/rbac/roles/:id/permissions` with a live `SsoSession`, and a test that an edit with no satellite key queues no job. The other choice is to change AC27, BR13, and the ADR sentence to say that a permission edit reaches DRP at the next login; the user decides.

### F3 — low — the global sanitizer answers 400, not 302, for an oversized parameter (BR20, S22)

Evidence: `middleware/sanitizer.ts:15` throws `AppError(…, 400, 'INVALID_INPUT')` for a query value over 2000 characters, before the logout route runs. `api.md` says the endpoint answers 302 in every case and never shows an error page. The schema limits of the logout query (2000) match the sanitizer, so the schema limit is never the first to fire. A real ID token is about 600 characters; a token with a 255-character email and a long name stays under 2000.
Proposed fix: keep the behavior (the limit protects the verifier) and add one line to `docs/modules/sso/api.md` and BR20: "a parameter over 2000 characters is refused by the global sanitizer with 400". The ARC position owns the docs. No code change.

### F4 — low — the rate limit counts the proxy address (S15)

Evidence: the limit key is `oidc:logout-rate:<IP>` with the address of `getConnInfo` (S15 pattern, the same as the failed-client-authentication counter of the token endpoint). Behind a reverse proxy every request shares the proxy address, so one bucket of `OIDC_LOGOUT_RATE_LIMIT_PER_MIN` (60) serves all users, and a flood from one source answers 429 to every user.
Proposed fix: none in code. This is the open item F5 of `2026-11-16-erp-sso-provider-be-security.md` and the plan Rollout note (spec D5): decide the trusted proxy header when the production topology is known. Add the new variable `OIDC_LOGOUT_RATE_LIMIT_PER_MIN` to that Rollout note.

### F5 — low — any ES256 token of ERP with matching claims is accepted as a hint (BR20, token confusion)

Evidence: `verifyHint` (`modules/oidc/logout/logout.service.ts`) checks the signature, `kid`, `iss`, the age, and the `aud`, `sub`, `sid` lookup. It does not check the token type. A back-channel `logout_token` of ERP (same key, `iss`, `aud`, `sub`, `sid`) passes. A logout token is sent to the satellite only after the session has ended, so it ends nothing today (AC32 path). The check is still missing, and a future token type signed with the same key would join the accepted set.
Proposed fix (inside the ownership of this track, next launch): reject a payload that holds an `events` claim, and require a string `nonce` (ERP puts `nonce` in every ID token, `token.service.ts`). Add both to `HintClaimsSchema`. Tests: a `logout_token` made with `oidcSigning.sign` and an `events` claim gives 302 `/login` and no revoke; an ES256 token without `nonce` gives the same.

### F6 — information, accepted — the `sid` is in the activity row

AC33 asks for it. The `sid` is no credential: a request also needs a hint that ERP signed. The description is `SSO sesi diakhiri: <client code>, sid <sid>`; both values come from the database after the checks, so no control character from the caller reaches the row (S26, L139).

### F7 — information, accepted — `compactVerify` instead of `jwtVerify`

The brief names `jwtVerify`. `jwtVerify` always checks `exp`, and BR20 says `exp` may be past. `compactVerify` with `algorithms: ["ES256"]` and the local JWKS gives the same signature, algorithm, and `kid` checks. `iss`, the 24 h age (with a 60 s future skew), and the claim shapes are checked in code. The `kid` of the header must name a key of the JWKS.

## Remediation

Proposed, not applied (this launch stops at the checkpoint):

| Finding | Owner position | Fix | Where |
|---|---|---|---|
| F1 | BE (outside this track's ownership, needs the plan to name `lib/logger.ts` and `app.ts`) | Redact `id_token_hint`; log the path only for `/api/oidc/*` | `lib/logger.ts`, `app.ts`, `src/test/lib/` |
| F2 | ARC decides; then BE | End the DRP sessions of the accounts of a Jabatan after a permission edit, or change AC27 | `rbac/role/role.service.ts`, `revocation-call-sites.test.ts`, `docs/modules/sso/README.md`, ADR 0006 |
| F3 | ARC | One docs line | `docs/modules/sso/api.md`, README BR20 |
| F4 | ARC | Rollout note | the plan |
| F5 | BE | `events` absent, `nonce` required | `logout.schema.ts`, `logout.service.ts`, `logout.test.ts` |

## Abuse-case walk (the logout endpoint is the only new state-changing route)

1. Different price, owner, actor, or status from the client: n/a. The only inputs are `id_token_hint`, `post_logout_redirect_uri`, `state`. The actor and the target come from the signed hint and the database row, never from the query.
2. The same request twice or 10 times in parallel: one revoke, one end job (the job id is the family), one activity row. Tests: `logout.test.ts` (AC32 second call), `logout.race.test.ts` (two parallel logouts give one `LOGOUT` row).
3. Low-privilege caller: the route has no user permission by design (S01 exception, like the token endpoint). The credential is the signed hint. A forged, unsigned, HS256, other-key, other-issuer, wrong-audience, old (25 h), other-client `sid`, other-`sub`, and unknown-`sid` hint each gives 302 `/login`, no revoke, no activity row, no job, and a warn log without the hint (AC30).
4. Another account's scope: the `sid` must belong to the client of `aud` and to the `sub` of the hint. A mismatch gives the same 302 `/login` as any other invalid hint (no oracle).
5. Negative or huge input: lengths are capped (hint 2000, URI 2000, state 512); a repeated parameter counts as invalid.
6. A posted record: an ended `sid` changes nothing and queues nothing (AC32).
7. CSV formula or file: n/a.

Redirect safety (S26): a `post_logout_redirect_uri` is a target only when its parsed origin equals the origin of the client's `sso_launch_url`. Tests cover another origin, scheme, and port, a userinfo trick (`https://drp.example.test@evil…`), a `javascript:` URI, a relative path, a missing URI, and a client without `sso_launch_url` (all go to `/login`). `state` joins the query through `URLSearchParams`; a CR and LF in `state` never reaches the header raw (test).

## Coverage (owasp.md)

- Idempotency: n/a. The endpoint posts no stock, money, or document. A repeat of the same hint is a no-op by design (AC32).
- Race conditions: found and covered. The revoke takes `lockAccountSessions` first (D14) and re-reads the `SsoSession` under the lock. `logout.race.test.ts`: refresh and logout in both orders leave no live token; two parallel logouts give one activity row.
- N+1: not found. One logout runs at most: one `integrationClient` read, one `ssoSession` read, and one transaction (lock, session read, one `updateMany`, one account read). No loop over rows.
- A01 Access control / API1 / API5 / API7: no `requirePerm` on `GET /api/oidc/logout` by design (S01, signed hint). Object scope: the `sid` is bound to the client and the `sub`. AC28 arch test: no `requirePerm` or `requireAnyPerm` names a satellite key. Found: F2 (a permission edit does not end the sessions).
- A02 Misconfiguration / API8: new variable `OIDC_LOGOUT_RATE_LIMIT_PER_MIN` (default 60, validated positive, in `.env.example`). Responses carry `Cache-Control: no-store`. Not found: no new CORS or header change.
- A03 Supply chain: n/a. No new dependency (`jose` already in use). `bun audit` not run: no dependency changed.
- A04 Cryptography: signature checked with ES256 only and a `kid` of the local JWKS; `none` and HS256 tokens refused (tests). Found: F5 (token type).
- A05 Injection: not found. No raw SQL. The redirect is built from a parsed URL; user text in logs goes in metadata (S26); the activity text uses database values.
- A06 Insecure design / API6: the endpoint is a GET that changes state (RP-Initiated Logout 1.0 allows it). A forced logout needs a valid signed hint of the victim. Found: F1 (a leaked hint can force a logout), F2.
- A07 Authentication / API2: the hint is the only credential; every invalid case gives one answer, so the endpoint tells nothing about accounts or sessions. Rate limit per IP: 429 with `Retry-After` (test). Found: F4.
- A08 Data integrity: the end job is queued after the commit; a failed enqueue is logged and never fails the logout (`enqueueEndSsoSessions` never throws, BR14). The revocation call site is in `revocation-call-sites.test.ts`.
- A09 Logging and alerting: warn log for each rejected hint with a fixed reason and the IP, never the hint (test). Activity row for a revoked session. Found: F1.
- A10 Exceptional conditions: Redis down at the rate counter makes the request fail with 500 through the error handler (same as the token endpoint). A malformed hint never throws out of the service.
- API3 Object properties: the response is a 302 or a 429 body with two fixed fields. No object is returned.
- API4 Resource consumption: query values capped; one verify (ES256) per request behind a per-IP limit; the 60 s Hono timeout stays. Found: F3 (the global sanitizer answers 400 above 2000 characters), F4.
- API9 Inventory: the endpoint is in `end_session_endpoint` of the discovery document (test). It is no integration route, so `openapi.v1.json` is unchanged.
- API10 Third-party APIs: n/a. No outbound call. The BR13 delivery is the existing job.

## Dispositions (after T19, commit `2ffa86643`)

| Finding | Disposition | Fix | Test (RED first: `/tmp/drp-foundation/t19-red.txt`, 10 failing; then 52 pass) |
|---|---|---|---|
| F1 medium | Fixed | `SENSITIVE_KEY` (`lib/logger.ts:5`) now also matches `id_token` (so `id_token_hint`) and `code_verifier`. The HTTP logger of `app.ts` cuts the query of every `/api/oidc/*` line (`OIDC_QUERY`), so the path stays and the query never reaches the message string. | `src/test/lib/logger.test.ts` (redaction of the three keys); `src/test/lib/oidc-request-log.test.ts` (`LOG_LEVEL=http`: a valid hint, an invalid hint, and a repeated-parameter request leave no `eyJ` text in the message or in the redacted metadata of any `http`, `info`, `warn`, or `error` call, and the path stays) |
| F2 medium | Fixed (user decision Q21, BR21) | `updateRolePermissions` (`rbac/role/role.service.ts`) returns the changed keys from its transaction. After the commit, when one of them is a satellite key (prefix from `appPrefixOf` of the registry access keys) or an `sso:*:access` key, one `account.findMany` reads the Jabatan's accounts and `enqueueEndSsoSessions({ kind: "account", subject, revokedAt })` runs in chunks of 100 (C05, D09). No refresh token is revoked, so the ERP sessions stay and `revocation-call-sites.test.ts` needs no new site. A failed read after the commit is logged and never fails the edit (BR14). | `src/test/rbac/role.route.test.ts`, describe "satellite sessions after a key-list edit": AC27 (remove `drp:integration:read` → one end job for B, the session ends, the `sid` logout job is queued, B's refresh token stays live); add and remove of `sso:drp:access`; an edit with no such key and a refused edit queue nothing; 105 accounts give 105 jobs |
| F3 low | Accepted | Documentation only: the orchestrator writes it (T13). No code. | – |
| F4 low | Accepted | Rollout note N4 of the plan. No code. | – |
| F5 low | Fixed | `HintClaimsSchema` requires a string `nonce` and refuses an `events` claim (`modules/oidc/logout/logout.schema.ts`). | `src/test/oidc/logout.test.ts` AC30 table: a `logout_token` signed with `oidcSigning.sign` with `events`, and an ES256 token without `nonce`, give 302 `/login`, no revoke, no activity row, no job, and a warn log |
| F6 info | Accepted | – | – |
| F7 info | Accepted | – | – |

## Re-review

Range `eae0f8814..2ffa86643`, rules S01, S02, S03, S15, S26, C05, D09, T02, D14.

- Authorization: the new code adds no route. `PUT /api/app/rbac/roles/:id/permissions` keeps its `requirePerm` and its delegation check; the end-session jobs queue only after the commit and only for the accounts of the edited Jabatan (S05). The arch test AC28 stays green with the new `role.service.ts` imports (no satellite key by name).
- N+1 and resource use: one `findMany` of ids per edit, queued in chunks of 100 (C05); the logout path is unchanged (3 reads and one transaction).
- Races: the edit holds `RBAC_GRANT` and the row lock as before. The account job ends only sessions created at or before `revokedAt`, so a login after the edit keeps its session and carries the new claims. No refresh token is written, so no lock-order change (D14).
- Logs: no hint, token, or verifier reaches a log line at any level (tests above). `state` and `post_logout_redirect_uri` stay in the 4xx metadata; they carry no secret.
- Hint checks: ES256 only, a `kid` of the JWKS, `iss`, 24 h age, `nonce` required, `events` refused, client by `aud`, `sid` bound to the client and `sub`.
- New dependency: none (`bun audit` not needed).
- Result: no new finding. F1, F2, and F5 are closed; F3 and F4 are documentation items outside this track and no high or medium item stays open.

### Re-review: code review be r1, F1 (medium, D14, T07, BR21)

- Finding: the code exchange read the account claims before `createSessionOfLiveFamily`. A Jabatan key edit could commit and queue its end job between the read and the insert. The session then had `created_at > revokedAt`, escaped the job, and kept the old keys.
- Fix: the account read moved into the session transaction, after the account lock and the family check. `sso_sessions.created_at` is the transaction start, so it is never later than the read. A session with old keys has `created_at <=` the commit of the edit `<= revokedAt`, and the job ends it.
- `revokedAt` in `role.service.ts` is taken after the role transaction commits (unchanged).
- Evidence: `apps/api/src/test/oidc/role-edit-exchange.race.test.ts` (held lock, both orders, 12 parallel exchanges). Before the fix 2 tests failed (live session with the old key); after the fix all 4 pass, repeated 3 times.
- Result: closed. No high or medium item stays open.

### Re-review: T20, POST at the end-session endpoint (user decision Q22, BR20), commit `913dc0a5c`

Range `ded26a1ff..913dc0a5c`, rules S01, S03, S15, S22, S26, T02. Files: `modules/oidc/logout/logout.{route,controller,service}.ts`, `src/test/oidc/logout.test.ts`, `src/test/lib/oidc-request-log.test.ts`.

- Authorization (S01): the new `POST /` is public like `GET /` and the token route. The signed `id_token_hint` is the credential, and the same `endSessionByHint` verifies it. No state-changing path skips a check.
- CSRF: a cross-site form post can end a session only with a valid signed hint, as with GET. The hint is a bearer value, so a POST adds no new capability.
- Input (S22): the body limit is 8 KiB, and `onError` answers 302 `/login` with `Cache-Control: no-store` (no JSON error page). A JSON body or a missing `Content-Type` is read as no input: the body is not read, nothing is ended, and the answer is 302 `/login`. A repeated field counts as malformed. The query of a POST is ignored. The schema limits (hint 2000, state 512) still apply to the form fields.
- Rate limit (S15): POST uses the same per-IP counter, before any check of the hint. One accepted gap: a body over 8 KiB is refused by `bodyLimit` before the service, so it does not count. It costs no database or Redis work. Severity: information.
- Logs (S03, S26): `honoLogger` writes the path only for POST. `requestLogger` reads a raw JSON body only for `application/json`, and `id_token_hint` is redacted by `SENSITIVE_KEY`. Tests at `LOG_LEVEL=http` (valid hint, invalid hint, repeated hint, JSON body) leave no `eyJ` text in any log line. The redirect `Location` is built by the service from a parsed URL (S26).
- QA finding Q1 (closed here): a query value over 2000 characters on GET gets the sanitizer 400 and the hint stays out of the redacted log. The same value in a POST form field is refused by the schema (302 `/login`). Both end nothing and leak nothing. A `state` over 512 characters ends nothing.
- Discovery: unchanged. `end_session_endpoint` was already listed (`discovery.test.ts`).
- Evidence: every GET case (AC29–AC33, invalid hints, redirect targets, ended sid, rate limit) runs for GET and POST. RED first: 39 of 76 tests failed with 404 for POST. After the change: `bun test --serial src/test/oidc src/test/rbac src/test/lib` 490 pass, 0 fail (slot `flamboyan_ssoperm_be_test`, `REDIS_DB` 11); `bun run --cwd apps/api gate` exit 0 (conventions 0 error and the same 1 existing warn, arch 31 pass, `tsc` clean); `bun run check:parity` 0 error, 0 warn; `bun run check:security -- --base eae0f8814 --head HEAD` printed `security-quality: PASS (24 changed files, 1 security scope(s))`.
- Result: no new high or medium finding. Status stays PASS.

### Re-review: code review be r5, F1 (medium, S22), commit `fix(sso): accept only a well-formed urlencoded logout form`

Files: `modules/oidc/logout/logout.controller.ts`, `src/test/oidc/logout.test.ts`.

- Finding: `startsWith` accepted a content type such as `application/x-www-form-urlencodedx`. `URLSearchParams` kept a bad escape (`state=%ZZ`) as literal text, so a valid hint inside such a body ended the session.
- Fix: the controller reads the media type (text before `;`, trimmed, lowercase) and accepts only `application/x-www-form-urlencoded`. It reads the body once and refuses it when a `%` has no two hex digits after it. A refused body gives no input, and the service answers 302 `/login` with a warn log that carries no hint. Nothing is revoked and no activity row is written.
- Evidence: RED first (6 of 12 new body tests failed). Tests cover `application/x-www-form-urlencodedx`, `text/plain; x=application/x-www-form-urlencoded`, `application/json`, `state=%ZZ`, `state=abc%`, `state=%4`, a hint field ending in `%`, and `application/x-www-form-urlencoded; charset=utf-8` (accepted). After the fix: `bun test --serial --timeout 60000 src/test/oidc src/test/lib` 383 pass, 0 fail (slot `flamboyan_ssoperm_be_test`, `REDIS_DB` 11); `bun run --cwd apps/api gate` exit 0.
- Observation, information, outside this track: the global `sanitizer` (`middleware/sanitizer.ts`) checks the type with a case-sensitive `includes`. It answers 415 JSON to `text/plain` before the controller runs, and to a mixed-case `Application/X-WWW-Form-Urlencoded`. Nothing ends in either case. A type that only contains an allowed name passes the sanitizer, and the controller now refuses it.
- Result: closed. Status stays PASS.

### Re-review: T21, try every checked address for back-channel delivery, commit `fix(sso): try every checked address for back-channel delivery`

Files: `modules/oidc/queue/sso-session.service.ts`, `src/test/oidc/queue/sso-session.queue.test.ts`. Rules S21, S22, J01.

- Finding: the live E2E with DRP showed that a satellite listening only on `::1` refused every attempt (`ECONNREFUSED`). `checkDeliveryHost` checked all addresses but the delivery pinned the first one (IPv4).
- Fix: `checkDeliveryHost` returns the checked addresses, IPv4 first. `postToCheckedAddresses` posts to each in order and moves on only after a connection error (`ECONNREFUSED`, `EHOSTUNREACH`, `ENETUNREACH`, `ETIMEDOUT`). An HTTP status, a reset, or a slow answer after the connect does not move on. When all addresses fail, the last error is thrown and BullMQ retries.
- SSRF (S21): every address is checked before the first connection. One blocked address refuses the whole delivery, and no connection opens. The loop connects only to addresses that passed the check. The Host header, the TLS server name, and the redirect rule are unchanged.
- Cost (S22): each attempt has its own 5 s timer, so one job uses at most 5 s times the number of addresses. A host with many A records raises this bound; accepted, information. `postPinned` uses one timer for connect and answer. A timeout before the TCP connect is `ETIMEDOUT`, a timeout after it is a plain error.
- Worker (J01): the loop runs in the logout job in the worker process. Attempt counting, FAILED on the last attempt, and the `UnrecoverableError` for 4xx are unchanged.
- Evidence: RED first (7 of 110 tests failed; the `::1` case ended with `ECONNREFUSED`). Tests: `localhost` on `::1` only receives the token; on 127.0.0.1 only still receives it; all addresses refusing keeps PENDING (FAILED on the last attempt) and tries each address once; each connection error code moves on, IPv4 first; 500, 400, and `ECONNRESET` do not move on; a resolved blocked address after a fine one refuses with no connection; a real listener behind a blocked loopback over https is never reached. After the fix: `cd apps/api && bun test --serial --timeout 60000 src/test/oidc` 251 pass, 0 fail (slot `flamboyan_ssoperm_be_test`, `REDIS_DB` 11); `bun run --cwd apps/api gate` exit 0 (same 1 existing warn, arch 31 pass, `tsc` clean); `bun run check:parity` 0 error, 0 warn.
- Result: no new high or medium finding. Status stays PASS.

### Re-review: T21-fix, bound the total back-channel delivery time, commit `fix(sso): bound the total back-channel delivery time`

Files: `modules/oidc/queue/sso-session.service.ts`, `src/test/oidc/queue/sso-session.queue.test.ts`. Rules S21, S22.

- Finding: CODE review be r7 F1 (medium, S22). The cost item above ("5 s times the number of addresses", accepted as information) is no longer accepted.
- Fix: `MAX_DELIVERY_ADDRESSES = 2` limits the tried addresses, IPv4 first. The blocked check still runs on every resolved address, also one beyond the cap. One deadline (`DELIVERY_TIMEOUT_MS`) covers the DNS lookup and every POST attempt; each attempt gets the remaining time, and no remaining time is a retryable `delivery timed out`.
- Evidence: RED first (3 of 114 failing). `bun test --serial --timeout 60000 src/test/oidc/queue/` 114 pass x3 (executor) and 114 pass (orchestrator rerun); API gate exit 0. CODE review be r8 APPROVED.
- Result: no open high or medium finding. Status stays PASS.

# QA: ERP SSO provider for DRP

Date: 2026-11-16 · Branch: `feature/erp-sso-provider` · Plan: [2026-11-16-erp-sso-provider](../plans/2026-11-16-erp-sso-provider.md)
Modules: [sso](../modules/sso/README.md)
Head commit: see the ledger row `qa` of the plan · Team mode: solo · QA holder: Mikael Aditya N (agent: claude-opus-5-5 fills white box)
Result: PASS · Sign-off: Mikael Aditya N, 2026-11-16

## Environment

- API: `http://localhost:3000` · Web: `http://localhost:3001` · Database: the developer's dev database after `bunx prisma migrate deploy` (never production)
- Accounts per role: an ERP user whose Jabatan holds `sso:drp:access`; an ERP user without it; an `is_system` (DEV) account; an integration admin with `system:integration:manage`; a suspended account
- Satellite stand-in: an integration client `drp` with SSO on, redirect URI and logout URI on a local test server (for example a small Bun server that logs the callback and the logout POST)
- Tools: browser, the Postman collection folders `Me → SSO`, `Integration Client`, `OIDC`, `curl`
- API env: `OIDC_ISSUER`, `OIDC_AUTHORIZE_URL`, `OIDC_SIGNING_KEYS` (see `apps/api/.env.example`); `OIDC_BACKCHANNEL_ALLOWED_HOSTS=localhost` is not needed for `http://localhost` outside production

## Black box

Cases from the AC rows (`docs/qa/README.md` → Black box testing). Solo mode: the user runs and
signs these cases. The automated test in `Evidence` proves the same behavior through the API; it
is supporting evidence, not the black box run.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1, AC14 | main | Logged in to ERP as a user with `sso:drp:access`, open the authorize URL of `drp` with `response_type=code`, `scope=openid`, `S256` challenge, `state`, `nonce` | The page shows "Mengarahkan ke aplikasi…", then the browser lands on the redirect URI with `code` and the same `state`; no password field, no consent screen | as expected (user run) | PASS | supporting: `sso.route.test.ts` → 200 with redirect_to |
| BB2 | AC2 | negative | Same URL without `code_challenge`; then with `code_challenge_method=plain`; then with `response_type=token` | Invalid-request message, no redirect, no code | as expected (user run) | PASS | `sso.service.test.ts` → AB3/AC2 |
| BB3 | AC3 | negative | Same URL with `redirect_uri` + `/x` appended | Invalid-request message, no redirect | as expected (user run) | PASS | `sso.service.test.ts` → AB1/AC3 |
| BB4 | AC4 | permission | Suspend the account, then try to log in at ERP for DRP | ERP login refuses; no code | as expected (user run) | PASS | `sso.service.test.ts` → AC4/AB5; `auth.login-lock.test.ts` |
| BB5 | AC5 | negative | Exchange a code at `/api/oidc/token` (Postman `OIDC → Token`), then send the same code again | First call 200 with `id_token`; second call 400 `invalid_grant`; the logout URI receives a logout token for the first session | as expected (user run) | PASS | `token.test.ts` → AC5/AB2 |
| BB6 | AC6 | boundary | Wait more than 60 s after the redirect, then exchange the code | 400 `invalid_grant` | as expected (user run) | PASS | `token.test.ts` → AC6 |
| BB7 | AC7 | negative | Register a second client `x`, log in to `x`, give its ID token to the DRP verifier | `aud` is `x` only; a verifier for `drp` refuses it | as expected (user run) | PASS | `token.test.ts` → AC7/AB4 |
| BB8 | AC8, AC9 | permission | Log in for DRP with a user that holds the key, then with one that does not | First: code issued. Second: "Anda tidak punya akses ke drp. Minta admin ERP …", no redirect | as expected (user run) | PASS | `sso.service.test.ts` → AC9/AB6/AC11b |
| BB9 | AC9b | negative | As integration admin, open the client `drp` → "Atur SSO", turn SSO on with no access key; then pick a key outside module `sso` through the API | Field error under the access key; API 422 | as expected (user run) | PASS | `integration-client.sso.test.ts` → AC9b tests |
| BB10 | AC10, AC11 | main | Log in for DRP as the DEV (`is_system`) account without the key; then open the activity log | Code issued; the ID token has `erp_is_system: true`; one activity row names the account, `drp`, and `is_system` | as expected (user run) | PASS | `sso.service.test.ts` → AC10; `sso.route.test.ts` → AC11 |
| BB11 | AC11b | main | After BB8 (refused user), open the activity log | One refusal row with the account, `drp`, and the reason | as expected (user run) | PASS | `sso.service.test.ts` → AC9/AB6/AC11b |
| BB12 | AC12 | negative | Exchange a valid code with a wrong secret, then with the right secret | First 401 `invalid_client`; second 200 (the code was not consumed) | as expected (user run) | PASS | `token.test.ts` → AC12/AB7 |
| BB13 | AC13 | regression | Run a catalog call of the Integration API with the existing `drp` API key; try the SSO secret as an API key | API key works as before; the SSO secret gets 401 | as expected (user run) | PASS | `integration-client.sso.test.ts` → an SSO secret does not authenticate the Integration API |
| BB14 | AC15, AC22 | main | Log out of ERP, then open the authorize URL | ERP login form first; after login, the browser returns to the authorize page with the full query and then to DRP | as expected (user run) | PASS | `login-next-roundtrip.test.tsx` |
| BB15 | AC16 | permission | Open ERP as a user with the key, then as one without it | Sidebar group "Aplikasi" with "DRP" (opens the launch URL in a new tab) for the first; no group for the second | as expected (user run) | PASS | `sso.route.test.ts` → AC16; `sso-app-group.test.tsx` |
| BB16 | AC17, AC17c | main | With a live DRP session, suspend the account; with another live session, reset the password; with another, change the Jabatan | The logout URI receives one logout token per session, each verifies with the JWKS and names the `sid` | as expected (user run) | PASS | `user.sso-end.test.ts`; `sso-session.queue.test.ts` |
| BB17 | AC17b | main | Log in for DRP from two browsers (two ERP sessions); log out of ERP in one | Only the `sid` of that browser gets a logout token | as expected (user run) | PASS | `auth.sso-end.test.ts` → family job for the logged-out family only |
| BB18 | AC18 | negative | Stop the local logout server, log out of ERP | ERP logout succeeds at once; the job retries; after 5 attempts the session is `FAILED` and the API log names the client and the `sid` | as expected (user run) | PASS | `sso-session.queue.test.ts` → AC18 |
| BB19 | AC19 | main | Decode the ID token of BB1 | Claims: `iss`, `sub`, `aud`, `exp`, `iat`, `nonce`, `sid`, `email`, `name`, `erp_is_system`, `erp_division`, `erp_position`; nothing else | as expected (user run) | PASS | `token.test.ts` → AC19 |
| BB20 | AC20 | negative | Suspend the integration client `drp` (or turn SSO off), then log in for DRP | "drp sedang tidak aktif di ERP. Hubungi admin ERP.", no code | as expected (user run) | PASS | `sso.service.test.ts` → AC20 |
| BB21 | AC21 | main | With an ERP session older than the access token (log in, wait 16 minutes), open the authorize URL | Code issued without the password (the refresh session is reused) | as expected (user run) | PASS | `sso.service.test.ts` → family-liveness test (BR17) |
| BB22 | – | permission | As a user without `system:integration:manage`, open the client detail | SSO section read-only or hidden controls; API 403 for the SSO writes | as expected (user run) | PASS | `integration-client.sso.test.ts` → 401/403 tests |

## White box

Rows from the BR rows and the changed functions (`docs/qa/README.md` → White box testing). Test
paths are under `apps/api/src/test/` unless they start with `apps/web`.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `packages/shared/src/me/sso/sso.schema.ts:5`, `apps/api/src/modules/application/me/sso/sso.service.ts:51` | `code` and `S256` only; refused otherwise | `me/sso/sso.service.test.ts` → AB3/AC2 | PASS | service parses again (AB3) |
| WB2 | BR2 | `sso.service.ts:74` | exact match / any other string | `me/sso/sso.service.test.ts` → AB1/AC3; keeps a query string that the registered URI already has | PASS | |
| WB3 | BR3 | `sso.service.ts:61-66`; `apps/api/src/modules/auth/auth.service.ts` login under the lock | ACTIVE / not ACTIVE, also during login | `me/sso/sso.service.test.ts` → AC4/AB5; `auth/auth.login-lock.test.ts` (5 tests) | PASS | r2a-F1 fix |
| WB4 | BR4 | `apps/api/src/modules/oidc/token/token.service.ts:124` (consume script), `:138` (replay) | first use / second use / expired / store failure | `oidc/token.test.ts` → AC5/AB2, AC6, parallel exchanges, b5-F2, r3-F1; `oidc/session-lock.race.test.ts` → replay tests | PASS | |
| WB5 | BR5 | `token.service.ts:183` (`exchangeCode`, ID token) | `aud` = client code | `oidc/token.test.ts` → AC7/AB4 | PASS | |
| WB6 | BR6 | `sso.service.ts:27` (`mayOpen`), `:84-86`; `packages/shared/src/integration/client/client.schema.ts:84` | key held / not held; key outside module `sso` | `me/sso/sso.service.test.ts` → AC9/AB6/AC11b, key read from the database; `integration-client/integration-client.sso.test.ts` → AC9b | PASS | |
| WB7 | BR7 | `sso.service.ts:27`, `:88`; `token.service.ts` claims | `is_system` / not | `me/sso/sso.service.test.ts` → AC10; `oidc/token.test.ts` → the is_system claim follows the Jabatan | PASS | |
| WB8 | BR8 | `sso.service.ts:31` (`logRefusal`), controller log of an issued code | issued / refused | `me/sso/sso.route.test.ts` → AC11; `me/sso/sso.service.test.ts` → AC9/AB6/AC11b | PASS | no code, secret, or token in a row (tested) |
| WB9 | BR9 | `token.service.ts:71` (`authenticateClient`) | missing / malformed / wrong / revoked / other client / API key format | `oidc/token.test.ts` → AC12/AB7 and the four client-auth tests | PASS | client auth before the code is read |
| WB10 | BR10 | `apps/api/src/lib/integration-key.ts` | SSO secret never parses as an API key | `integration-client/integration-client.sso.test.ts` → an SSO secret does not authenticate the Integration API; `integration/` suite unchanged and green | PASS | |
| WB11 | BR11 | `apps/web/src/features/me/sso/components/sso-authorize-page.tsx` | session present / absent | `apps/web/src/test/me/sso/sso-authorize-page.test.tsx`; `login-next-roundtrip.test.tsx` | PASS | |
| WB12 | BR12 | `sso.service.ts:114` (`listApps`); `apps/web/src/features/me/sso/components/sso-app-group.tsx:11` | allowed / hidden / empty | `me/sso/sso.service.test.ts` → lists only the apps…, hides…, at most 100; `apps/web/src/test/layout/sso-app-group.test.tsx` | PASS | |
| WB13 | BR13 | `apps/api/src/modules/oidc/queue/sso-session.service.ts:172` (`endSessions`); revocation call sites in `auth.service.ts`, `user.service.ts`, `me.service.ts`, `rbac/account/account.service.ts` | family target / account target | `oidc/queue/sso-session.queue.test.ts` → family and account targets; `auth/auth.sso-end.test.ts`; `user/user.sso-end.test.ts`; `oidc/revocation-call-sites.test.ts` | PASS | D14 lock: `oidc/session-lock.race.test.ts` |
| WB14 | BR14 | `sso-session.service.ts:215` (`deliverBackchannelLogout`), `:204` | 2xx / 4xx / 5xx / timeout / redirect / blocked address | `oidc/queue/sso-session.queue.test.ts` → AC18, b2-F1, redirect, timeout, allowlist tests | PASS | S21 exception: `OIDC_BACKCHANNEL_ALLOWED_HOSTS` |
| WB15 | BR15 | `token.service.ts` ID token claims | exact claim list | `oidc/token.test.ts` → AC19 | PASS | |
| WB16 | BR16 | `sso.service.ts:68-71`; `token.service.ts:71` | client ACTIVE + SSO on / not | `me/sso/sso.service.test.ts` → AC20; `oidc/token.test.ts` → revoked secret, SSO off, SUSPENDED | PASS | |
| WB17 | BR17 | `sso.service.ts:76-82` (family liveness) | live family / no `fid` / ended family / other account's family | `me/sso/sso.service.test.ts` → BR17 test and b6-F2 | PASS | AC21 is proved by the family-liveness rule, not by a 29-day clock |
| WB18 | D14 | `apps/api/src/lib/account-session-lock.ts:10` | lock order: account lock, then `RBAC_GRANT` | `oidc/session-lock.race.test.ts` (9 tests); `auth/auth.login-lock.test.ts` | PASS | deadlock found and fixed by lock order |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-16-erp-sso-provider-be-security.md` | 0 (F5 deferred low, Rollout note) | PASS |
| fe | `docs/reviews/2026-11-16-erp-sso-provider-fe-security.md` | 0 | PASS |

`bun run check:security` on the integrated branch: `security-quality: PASS (138 changed files, 2 security scope(s))` (plan ledger, O7 baseline).

CODE review (another model family): `codex:gpt-6-luna` (medium). be track r4 APPROVED
(`docs/reviews/2026-11-16-erp-sso-provider-code-be-r4.md`); fe track r2 APPROVED
(`-code-fe-r2.md`); whole branch r2 APPROVED (`-code-branch-r2.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | WB17 | AC21 has no test with a 29-day-old session; the rule is proved through the live refresh family | BE | accepted (the refresh TTL is the existing auth rule) |
| Q3 | medium | QA final review r1 | AB9 (forged logout token) and AB10 (login CSRF, `state`) are satellite-side rules; this branch proves only the ERP side (signed logout token, PKCE). The DRP repo must test both before DRP goes live | DRP team (outside ERP) | accepted as an ERP-side limit: README rows marked "DRP side pending"; not a defect of this branch |
| Q2 | low | Environment | The developer dev database does not have migration `20261116043337_sso_provider`; the black box run needs it | USER | fixed: applied 2026-11-16 with the user's go-ahead |

## Sign-off

- [x] Every BB and WB row is PASS. (BB: the user ran the cases and answered "ya" at the end stop; the user attached no per-case screenshots.)
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N, 2026-11-16. Black box sign-off (solo mode): Mikael Aditya N, 2026-11-16.

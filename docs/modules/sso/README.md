# SSO — ERP as identity provider for satellite apps

Status: implemented ([2026-11-16-erp-sso-provider](../../plans/2026-11-16-erp-sso-provider.md), branch `feature/erp-sso-provider`; satellite permissions and RP-Initiated Logout: [2026-11-17-sso-satellite-permissions](../../plans/2026-11-17-sso-satellite-permissions.md), branch `feature/sso-satellite-permissions`)
Owner modules: backend `apps/api/src/modules/application/me/sso/` (self-service),
`apps/api/src/modules/oidc/` (protocol), `apps/api/src/modules/application/integration-client/`
(extended); contract `packages/shared/src/me/sso/`, `packages/shared/src/integration/client/`;
frontend `apps/web/src/features/me/sso/`, `apps/web/src/features/integration-client/` (extended)
Base path: `/api/app/me/sso`, `/api/oidc`, `/api/app/integration-clients/:code/sso`
Decision record: [`0006-erp-oidc-provider`](../../architecture/0006-erp-oidc-provider.md)
Design: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md)
Plans: [2026-11-16-erp-sso-provider](../../plans/2026-11-16-erp-sso-provider.md)

## Purpose

ERP stays the source of truth for the login and the account of each person. Separate internal
apps (satellite apps) send the user to ERP to log in, and get the identity back. DRP is the
first satellite app; the QC app and later apps follow in their own changes.
Each satellite app keeps its own RBAC, except DRP: since 2026-11-17 ERP holds the DRP permissions (BR18). This change also checks the server-to-server
integration auth that satellite apps use today.

## Problem and impact

- Problem: each new internal app needs a login. Without SSO, each app keeps its own passwords
  and account list, and an account that ERP suspends stays active in the other apps.
- Who has it: every ERP user who also works in DRP (later: the QC app); the admin who creates and
  suspends accounts.
- Outcome: one login at ERP. A user with access to a satellite app goes to that app without a
  second password. The satellite app sets the permissions inside it.
- Success signal: a user logs in to DRP through ERP only; an account suspended in ERP cannot
  start a new DRP session, and its open DRP session ends through back-channel logout (Q8).
- Non-goals (proposed, see Clarifications): ERP does not manage the RBAC inside a satellite app;
  no login with an external identity (Google, Microsoft); no change to the ERP web login screen
  flow for ERP itself.
- Affected modules and data: `auth` (login, session), `rbac` (accounts, Jabatan, permission
  keys), `integration-client` (clients, keys). New: satellite app registration. Data:
  `Account`, `User`, `Role`, `Position.is_system`, `RefreshToken`, `IntegrationClient`.

## Codebase findings

- Exists: ERP login issues a PASETO **v3.local** access token (15 min) and a refresh token
  (30 days, rotation by family) (`apps/api/src/lib/paseto.ts:30-46`,
  `apps/api/src/config/env.ts:35-36`). v3.local is symmetric encryption: the same key creates
  and reads a token. [Certain]
- Consequence: a satellite app cannot verify an ERP access token without `PASETO_LOCAL_KEY`. An
  app that holds that key can also create ERP tokens with any permission, `is_system`
  included. So the current token cannot be shared with satellite apps. [Certain]
- Exists: `authenticate` trusts the token claims and does not read the database
  (`apps/api/src/middleware/auth.ts:15-25`). A suspended account keeps access until the access
  token expires (max 15 min); the refresh step checks the account. [Certain]
- Exists: `is_system` on `Position` passes every `requirePerm` check
  (`apps/api/src/middleware/permission.ts:12,25`). Account status is `PENDING | ACTIVE |
  SUSPENDED` (`apps/api/prisma/schema.prisma`, `enum STATUS`).
- Exists: Integration API v1, server-to-server, one opaque API key per client
  (`erp_<prefix>_<secret>`, 256-bit secret, SHA-256 hash), scopes per client, two active keys
  for rotation, revoke at once through a Redis generation counter, rate limit per client
  (`apps/api/src/lib/integration-key.ts`, `apps/api/src/middleware/integration-auth.ts`,
  `apps/api/src/lib/integration-auth-registry.ts`). Design record:
  `docs/superpowers/specs/2026-10-15-internal-integration-api-design.md` D1–D14.
- Exists: the QC app is already an integration client (PO read endpoints, `docs/prd/README.md`
  row "Purchase orders for integration clients (QC app first)").
- Exists: integration clients do not use `Account` (spec D7), so an API key cannot reach
  `/api/app/*`. [Certain]
- Deferred: IP allowlist and mTLS (spec D5, until the production proxy topology is known);
  OAuth client credentials and HMAC signing were refused (spec D4).
- Context (Q6): DRP is Delivery Resource Planning, a separate repo on the same stack (Bun,
  Hono, TanStack Start). DRP will probably remove its own login and rely on ERP only. The DRP
  server, not the browser, is the confidential client: the app secret stays on the server.
- Exists: the integration client admin is gated by `system:integration:read` and
  `system:integration:manage` (`packages/shared/src/rbac/permissions.ts:7-8`); a client has
  `ACTIVE | SUSPENDED` status and is never hard-deleted (`onDelete: Restrict` on keys).
- Exists: the permission registry is static code; `isValidPermissionKey` refuses any key that
  is not in `CATALOG` (`packages/shared/src/rbac/permissions.ts:240`). A key per app cannot
  appear when an admin registers an app at runtime. Q14: one static key per app in the
  registry; the integration client links to it.
- Practice: log authentication successes and failures, with who, what, when, and where. OWASP
  Logging Cheat Sheet, <https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html>.
- Not found: any OIDC or OAuth code, asymmetric signing key, JWKS endpoint, or library
  (`paseto` is the only token library in `apps/api/package.json`). No DRP term in
  `docs/product-context.md`.
- Practice: use the authorization code grant; the authorization server MUST support PKCE with
  `S256`; PKCE is RECOMMENDED for confidential clients too; do not use the implicit grant.
  RFC 9700 (BCP 240, January 2025), <https://www.rfc-editor.org/rfc/rfc9700>.
- Practice: bearer tokens must be limited to one audience; the server must not act as an open
  redirector; refresh tokens need rotation or sender binding. OWASP OAuth 2.0 Cheat Sheet,
  <https://cheatsheetseries.owasp.org/cheatsheets/OAuth2_Cheat_Sheet.html>.
- Practice: the identity token for a relying party is the OIDC ID token, verified with the
  provider's published keys. OpenID Connect Core 1.0,
  <https://openid.net/specs/openid-connect-core-1_0.html>.
- Practice: a provider ends sessions in relying parties with a logout token sent server to
  server. OpenID Connect Back-Channel Logout 1.0 (Final, errata set 1, 2023-12-15),
  <https://openid.net/specs/openid-connect-backchannel-1_0.html>.
- Practice: no implicit trust from network location ("internal" is not a security boundary).
  NIST SP 800-207 Zero Trust Architecture (2020), <https://csrc.nist.gov/pubs/sp/800/207/final>.
- Practice: mTLS client authentication and certificate-bound tokens stop the replay of a stolen
  token. RFC 8705 (2020), <https://www.rfc-editor.org/rfc/rfc8705>.
- Practice (library): `oidc-provider` (panva) is an OAuth 2.0 / OIDC server for Node.js, mounted
  on connect, express, fastify, hapi, or koa; no source states Bun support
  (<https://www.npmjs.com/package/oidc-provider>). `openid-client` v6 and `oauth4webapi`
  (relying-party side) list Bun as a supported runtime
  (<https://github.com/panva/openid-client>). [Likely]: `oidc-provider` on Bun needs a probe.
- Recommendation (accepted in Q1–Q5): ERP becomes an OpenID Connect provider in `apps/api`
  with the authorization code grant + PKCE, confidential clients only, ID tokens signed with an
  asymmetric key and published as JWKS. Use a tested library if a Bun probe passes; otherwise a
  minimal provider on `jose`. Satellite apps verify the ID token and run their own session and
  RBAC. ERP issues no access token for its own API. Keep the Integration API keys for
  server-to-server calls; add a network boundary when the topology is known (spec D5).

### Weak points of the request

1. `is_system` bypass across apps: if DEV skips RBAC in every satellite app, one stolen
   `is_system` session opens every system. Evidence: `permission.ts:12,25` already gives full
   ERP access; SSO extends it. Q3 answer: ERP sends the claim, each app decides, and ERP logs
   every DEV login to a satellite app. The risk stays; the log makes it visible.
2. Single point of failure: when ERP is down, no one can start a session in DRP.
   Evidence: the request makes ERP the only login. No mitigation question yet (round 2).
3. A hand-built OIDC provider is a security-critical surface (redirect URI checks, code
   replay, PKCE downgrade, key rotation). Evidence: RFC 9700 §2, §4. Q1 asks the build route.
4. "Internal system" does not remove the need for strong server-to-server auth. Evidence:
   NIST SP 800-207. The current API keys already follow this; the gap is key replay from any
   network location (spec D5).
5. No weak point found in the API key design itself (hash, scope, rotation, revoke, rate limit).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| ERP user | Log in to a satellite app through ERP | one static registry key per app; this change adds the DRP key only, for example `sso:drp:access` (final name in design) | own account only | implemented |
| ERP user with an `is_system` Jabatan (DEV) | Log in to every registered app; the app may skip its RBAC | none (`is_system` bypass, as `requirePerm`) | own account only | implemented |
| Integration admin | Turn on SSO for an integration client: redirect URIs, logout URI, client secret; suspend the client (Q10) | `system:integration:manage` (existing); read with `system:integration:read` | all clients | implemented |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- ERP as OIDC provider for registered satellite apps: login redirect, no consent screen for
  internal apps (Q7), ID token, JWKS, discovery document.
- Silent SSO: an active ERP session is reused for a satellite login without the password (Q7).
- An app list in ERP that shows the apps the user may open (Q7; placement set in design).
- Back-channel logout to each app with a session, on ERP logout and on account suspend, sent by
  a BullMQ job with retry (Q8).
- ID token claims: `sub`, `email`, `name`, `erp_is_system`, and the division and Jabatan slugs
  (Q9).
- App access per user through one ERP permission key per app, given to a Jabatan (Q2).
- The `is_system` claim and an activity log row for every DEV login to a satellite app (Q3).
- DRP as the first and only satellite app of this change (user, Ready stop 2026-11-16).
- An SSO part in the existing integration client admin: redirect URIs, back-channel logout
  URI, client secret (Q10). One integration client = one satellite app.
- Review of the Integration API auth (server-to-server): no code change; a Rollout note for
  the network boundary (Q5).

Out of scope:
- RBAC inside each satellite app (user request).
- SSO for the QC app: a later change, after DRP works (user, Ready stop 2026-11-16). The QC app
  keeps its Integration API key.
- Access tokens for the ERP API on behalf of a user (Q4). Satellite apps read ERP data through
  the Integration API with their own key.
- OAuth client credentials, mTLS, and HMAC for the Integration API (Q5; spec D4, D5).
- External identity providers and MFA (separate change).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A satellite app gets a user identity from ERP only through the authorization code grant with PKCE `S256`; ERP refuses the implicit grant and a missing or `plain` challenge | RFC 9700 §2.1.1; Q1 | service | implemented |
| BR2 | ERP redirects only to a redirect URI registered for that app, by exact string match | RFC 9700 §4.1; OWASP OAuth 2.0 | service | implemented |
| BR3 | ERP issues an authorization code only to an `ACTIVE` account | `enum STATUS`; Q2 | service | implemented |
| BR4 | An authorization code works once and expires after a short time; a second use is refused | RFC 9700 §4.5 | service | implemented |
| BR5 | Each ID token names one app as its audience | OWASP OAuth 2.0 | service | implemented |
| BR6 | Each integration client with SSO on links to exactly one access key from the permission registry; ERP issues an authorization code for that app only when the account's Jabatan holds the key | Q2, Q14 | service + shared registry | implemented |
| BR7 | An account with an `is_system` Jabatan passes BR6 for every active app, and its ID token carries `erp_is_system: true`; other ID tokens carry `false` | Q3; `permission.ts:12,25` | service | implemented |
| BR8 | ERP writes one activity log row for each code issued, with the account, the app, the time, the IP, and the `is_system` flag; and one row for each refused satellite login (no access, account not active) | Q3, Q12; OWASP Logging | service | implemented |
| BR9 | ERP authenticates the satellite app at the token endpoint with the app's secret; an unknown app or a wrong secret gets no token | RFC 9700 §2.5 (confidential clients); Q1 | service | implemented |
| BR10 | The Integration API keeps the API key scheme of spec D4; this change does not alter it | Q5 | - | implemented |
| BR11 | A satellite login that finds an active ERP session issues the code without asking for the password, and shows no consent screen | Q7 | service | implemented |
| BR12 | ERP shows a user only the apps that BR6 and BR7 allow for that user | Q7 | service + FE | implemented |
| BR13 | When an ERP session ends (logout or revocation of its refresh family), ERP sends a back-channel logout token to every app session bound to that ERP session; when ERP revokes every refresh family of an account (suspend, role change, password reset), ERP sends one to every app session of the account | Q8, D3; OIDC Back-Channel Logout 1.0 | job | implemented |
| BR14 | ERP retries a failed logout delivery and records the final failure; a failure never blocks the ERP logout or the suspend | Q8; J01–J03 | job | implemented |
| BR15 | An ID token carries only `sub`, `email`, `name`, `erp_is_system`, the division slug, the Jabatan slug, and `app_permissions` (BR18); no phone, address, photo, or ERP permission list | Q9; UU 27/2022; Q16 (2026-11-17) | service | implemented |
| BR16 | ERP issues no code and no token for an integration client that is `SUSPENDED` or has SSO turned off | Q10; spec D7 status rule | service | implemented |
| BR18 | The registry holds the permission keys of each satellite app in its own module, with the prefix `<app>:` taken from the app's access key `sso:<app>:access`, each with a level and its dependencies. The ID token carries `app_permissions`: the keys of the account's Jabatan that are registry keys with the prefix of the token's audience, and no other key; a stored key that is not in the registry is left out. An `is_system` account gets its Jabatan keys by the same rule. The claim is bounded by the size of the app's registry module | Q16, Q17 (2026-11-17) | shared registry + service | implemented |
| BR19 | ERP never checks a satellite key with `requirePerm`; a satellite key grants nothing inside ERP | Q17 (2026-11-17) | arch test | implemented |
| BR20 | ERP offers an end-session endpoint (OpenID Connect RP-Initiated Logout 1.0) for GET (query) and POST (`application/x-www-form-urlencoded` body) with the same checks; a satellite should use POST so the hint stays out of the URL and the browser history. The `id_token_hint` is valid only when its header names `ES256` and a `kid` of the ERP JWKS, its signature verifies, `iss` equals `OIDC_ISSUER`, `aud` is the `code` of a known integration client, `iat` is at most 24 hours old (`exp` may be past), and its `sid` names an `SsoSession` of that client and that `sub`. Then ERP ends the ERP session of that `sid` (revokes `erp_family_id`, which sends the BR13 logout tokens) and writes one activity log row. A query value over 2000 characters is refused earlier by the global sanitizer with 400 (`middleware/sanitizer.ts:15`). ERP redirects to `post_logout_redirect_uri` (with `state`) only when the hint is valid and the URI has the origin of the client's `sso_launch_url`; in every other case ERP redirects to the ERP web `/login` and ends no session when the hint is invalid. A `sid` that already ended counts as valid and changes nothing | D4 (2026-11-17); RP-Initiated Logout 1.0 §2, §3 | service | implemented |
| BR21 | When an admin changes the key list of a Jabatan and the change adds or removes a satellite key (a prefix from `sso:<app>:access`) or an `sso:*:access` key, ERP ends the satellite sessions of every account of that Jabatan through back-channel logout; the ERP sessions stay | Q21 (2026-11-17, be security F2) | service + job | implemented |
| BR17 | The reuse of an ERP session for a satellite login (BR11) lasts as long as the ERP refresh session (30 days, `REFRESH_TOKEN_TTL_SEC`); ERP logout and suspend end it | Q13; `env.ts:36` | service | implemented |

## Acceptance criteria

Draft: examples for BR1–BR10. Values (code lifetime, app names) are set in design.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given app DRP is registered, when DRP sends an authorize request with `response_type=code` and a `S256` challenge, then ERP shows the login (or uses the ERP session) and redirects back with a code | `/me/sso/authorize` | QA black box |
| AC2 | BR1 | Given app DRP, when the authorize request has no `code_challenge`, or `code_challenge_method=plain`, or `response_type=token`, then ERP returns an error and issues no code | `/me/sso/authorize` | test |
| AC3 | BR2 | Given DRP registered `https://drp.example/callback`, when the request has `https://drp.example/callback/x`, then ERP shows an error page and does not redirect | `/me/sso/authorize` | test |
| AC4 | BR3 | Given account A is `SUSPENDED`, when A tries to log in for DRP, then ERP refuses the login and issues no code | `/login` | test |
| AC5 | BR4 | Given DRP exchanged code C once, when DRP sends C again, then the token endpoint refuses it | - | test |
| AC6 | BR4 | Given code C has expired, when DRP sends C, then the token endpoint refuses it | - | test |
| AC7 | BR5 | Given DRP and a second test app X, when ERP issues an ID token for X, then its `aud` is X's client id only, and DRP's verifier refuses it | - | test |
| AC8 | BR6 | Given account B's Jabatan holds the DRP access key, when B logs in for DRP, then ERP issues a code | - | test |
| AC9 | BR6 | Given account C's Jabatan does not hold the DRP access key, when C logs in for DRP, then ERP refuses with an access message and issues no code | `/me/sso/authorize` | test |
| AC9b | BR6 | Given an admin turns on SSO for client X, when the form names no access key or a key not in the registry, then the save is refused with a field error | `/integration-client/$code` (Atur SSO dialog) | test |
| AC10 | BR7 | Given account D has an `is_system` Jabatan and no DRP key, when D logs in for DRP, then ERP issues a code and the ID token has `erp_is_system: true` | - | test |
| AC11 | BR8 | Given AC10, when the code is issued, then one activity log row names D, DRP, and `is_system` | - | test |
| AC11b | BR8 | Given AC9, when ERP refuses C, then one activity log row names C, DRP, and the reason | - | test |
| AC12 | BR9 | Given DRP has a valid code, when DRP calls the token endpoint with a wrong secret, then ERP refuses and the code stays unused | - | test |
| AC13 | BR10 | Given the current Integration API tests, when this branch is complete, then they pass unchanged | - | existing tests |
| AC14 | BR11 | Given account B logged in to ERP and holds the DRP key, when B opens DRP, then ERP redirects back to DRP with a code and shows no password field and no consent screen | `/me/sso/authorize` | QA black box |
| AC15 | BR11 | Given no active ERP session, when B opens DRP, then ERP shows the login form first | `/login` | QA black box |
| AC16 | BR12 | Given B does not hold the DRP key, when B opens the app list, then DRP is not in the list; given B holds it, DRP is in the list | sidebar "Aplikasi" | test |
| AC17 | BR13 | Given B has sessions in DRP and in a second test app X from ERP, when an admin suspends B, then ERP sends one logout token to DRP and one to X | - | test |
| AC17b | BR13 | Given B has a DRP session from the laptop ERP session and another from the phone ERP session, when B logs out of ERP on the laptop, then ERP sends a logout token for the laptop `sid` only | - | test |
| AC17c | BR13 | Given B has a live DRP session, when an admin resets B's password or changes B's Jabatan, then ERP sends a logout token for that session | - | test |
| AC18 | BR14 | Given the DRP logout endpoint is down, when B logs out of ERP, then the ERP logout succeeds, the job retries, and the last failure is recorded | - | test |
| AC19 | BR15 | Given any account, when ERP issues an ID token, then the token has exactly the claims of BR15 plus the protocol claims (`iss`, `sub`, `aud`, `exp`, `iat`, `nonce`, `sid`) | - | test |
| AC20 | BR16 | Given DRP's integration client is `SUSPENDED`, when B logs in for DRP, then ERP shows an error and issues no code | `/me/sso/authorize` | test |
| AC21 | BR17 | Given B logged in to ERP 29 days ago and the refresh session is live, when B opens DRP, then ERP issues a code without the password | - | test |
| AC22 | BR17 | Given B logged out of ERP, when B opens DRP, then ERP shows the login form | `/login` | test |
| AC23 | BR18 | Given B's Jabatan holds `sso:drp:access`, `drp:integration:read`, and `qc:handover:write`, when ERP issues an ID token for DRP, then `app_permissions` is `["drp:integration:read"]` | - | test |
| AC24 | BR18 | Given account D has an `is_system` Jabatan and no `drp:` key, when ERP issues an ID token for DRP, then `erp_is_system` is `true` and `app_permissions` is `[]` | - | test |
| AC25 | BR18 | Given an admin edits a Jabatan, when the Hak Akses editor opens, then the four DRP keys show in the group "DRP" and can be saved | `/rbac/role` (Hak Akses dialog) | test |
| AC26 | BR18 | Given an admin saves a Jabatan with the key `drp:unknown`, when the request reaches the API, then the API returns 422 `VALIDATION_ERROR` (the existing role update behavior) | - | test |
| AC27 | BR21 | Given B has a live DRP session and B's Jabatan holds `drp:integration:read`, when an admin removes that key from the Jabatan, then ERP sends a logout token for B's DRP session and B's ERP session stays live; an edit that changes no satellite key and no `sso:*:access` key sends none | - | test |
| AC29 | BR20 | Given B has an ERP session with `sid` S1 and DRP sends B to the end-session endpoint with B's DRP ID token and the DRP logged-out URL, then ERP revokes the S1 refresh family, sends the BR13 logout tokens, and redirects to the DRP URL | - | test |
| AC30 | BR20 | Given an `id_token_hint` signed by another key, or with `alg` other than `ES256`, or with `aud` that names no integration client, or with `iat` 25 hours ago, or with a `sid` of another client or another `sub`, or with a `sid` that names no `SsoSession`, when it reaches the end-session endpoint, then ERP ends no session, writes no activity log row, and redirects to the ERP web `/login` | - | test |
| AC31 | BR20 | Given a valid `id_token_hint` and a `post_logout_redirect_uri` on another origin, when it reaches the end-session endpoint, then ERP ends the session and redirects to the ERP web `/login`, not to that URI | - | test |
| AC32 | BR20 | Given a valid `id_token_hint` whose `sid` already ended, when it reaches the end-session endpoint, then ERP changes nothing, queues no logout token, and redirects to the DRP URL | - | test |
| AC33 | BR20 | Given AC29, when the session ends, then one activity log row names B, DRP, and the `sid` | - | test |
| AC34 | BR18 | Given B's Jabatan stores `drp:integration:read` and a retired key `drp:old`, when ERP issues an ID token for DRP, then `app_permissions` is `["drp:integration:read"]` | - | test |
| AC35 | BR18 | Given account D has an `is_system` Jabatan that holds `drp:activity-log:read`, when ERP issues an ID token for DRP, then `erp_is_system` is `true` and `app_permissions` is `["drp:activity-log:read"]` | - | test |
| AC36 | BR18 | Given the registry, when the levels and dependencies tests run, then `drp:activity-log:read` and `drp:integration:read` are `view`, `drp:activity-log:clean` and `drp:integration:manage` are `full`, and each needs its `read` key | - | test |
| AC28 | BR19 | Given the ERP API source, when the arch test scans `requirePerm` and `requireAnyPerm` calls, then no call names a key with a satellite prefix | - | arch test |

QA scope: report needed: black box AC1–AC22 (with AC9b, AC11b, AC17b, AC17c) and AC23–AC36, white box BR1–BR21.

## Abuse cases

Required: this change touches permissions and authentication. Rows are drafts until design.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Open redirect | Attacker sends a `redirect_uri` not registered for the app | ERP shows an error page; no redirect, no code | BR2 | `me/sso/sso.service.test.ts` → AB1/AC3 | implemented |
| AB2 | Code replay | The same authorization code is sent twice to the token endpoint | Second call refused; tokens from the first call revoked | BR4 | `oidc/token.test.ts` → AC5/AB2; `oidc/session-lock.race.test.ts` → replay tests | implemented |
| AB3 | PKCE downgrade | Request without `code_challenge`, or with `plain` | Refused | BR1 | `me/sso/sso.service.test.ts` → AB3/AC2 | implemented |
| AB4 | Token for another app | An ID token issued for another registered app is sent to DRP | DRP refuses it (audience) | BR5 | `oidc/token.test.ts` → AC7/AB4 | implemented |
| AB5 | Suspended account | Admin suspends an account, the user starts a new DRP login | No code issued | BR3 | `me/sso/sso.service.test.ts` → AC4/AB5; `auth/auth.login-lock.test.ts` | implemented |
| AB6 | Self-granted app access | A user without the DRP key edits the authorize request to name DRP | No code issued (BR6 runs at the server) | BR6 | `me/sso/sso.service.test.ts` → AC9/AB6/AC11b | implemented |
| AB7 | Stolen app secret replay | An attacker with a code but no app secret calls the token endpoint | Refused | BR9 | `oidc/token.test.ts` → AC12/AB7 | implemented |
| AB8 | Forged ID token | A satellite app gets a token signed by another key | The app's verifier refuses it (JWKS, `iss`, `aud`, `exp`) | BR5 | `oidc/token.test.ts` → AB8 (ERP side: JWKS verify) | implemented |
| AB9 | Forged logout | An attacker posts a logout token to DRP | DRP refuses a token not signed by ERP's JWKS key (satellite-side rule; ERP signs every logout token) | BR13 | `oidc/queue/sso-session.queue.test.ts` → signed logout token verifies with the JWKS (ERP side); DRP verifies | ERP side implemented; DRP side pending (DRP repo test, `docs/integration/sso.md`) |
| AB10 | Login CSRF | An attacker makes a victim's browser finish a login with the attacker's code | The app refuses a callback whose `state` it did not create; ERP checks PKCE | BR1 | ERP side: PKCE check in `oidc/token.test.ts`; `state` check is a DRP rule (`docs/integration/sso.md`) | ERP side implemented; DRP side pending (DRP repo test, `docs/integration/sso.md`) |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| S01, S05 | `/api/app/me/sso/*` is self-service: no `requirePerm`; the service checks the app access key (BR6, BR7) from the database | The key depends on the client in the request, so a static route gate cannot express it |
| S01 | `/api/oidc/*` uses client authentication (SSO secret), not a user token, like `/api/integration/*` uses API keys | Caller is a satellite server (D2) |
| D11 | `IntegrationSsoSecret`: revoke, never delete; `SsoSession`: hard delete 30 days after `ended_at` | Audit of secrets; sessions only route logout (`data.md`) |
| D14 | Authorization code single use by one Lua script (`GET` the code, `SET` a used-code marker with the account and `sid`, then `DEL` the code); SSO secret cap by a row lock on the client | No check-then-act race (AB2) |
| J02 | Back-channel logout and session end run as BullMQ jobs, never in the request | BR14: a satellite never blocks ERP logout or suspend |
| A08 | `auth` and `user` enqueue the end-session job; they import no `sso` service | No cross-feature service import |
| H06 | Integration client detail response: additive SSO fields only | Existing admin screen keeps working |
| S02 | Every issued code and every refused satellite login writes an activity log row | BR8, Q12 |
| D14 | One transaction-scoped advisory lock per account serialises refresh, logout, every refresh revocation, and the `SsoSession` insert | BR13: a revocation must see every token and session of the account (CODE review be r1, b6-F1, b5-F1). Lock order: the account lock first, then `RBAC_GRANT` (`apps/api/src/lib/rbac/locks.ts`), then row writes; the reverse order deadlocked with refresh (40P01) |
| S21 (exception) | The back-channel logout URI may resolve to a private address only when its host is in the operator env allowlist `OIDC_BACKCHANNEL_ALLOWED_HOSTS`; loopback, link-local, metadata, and multicast stay blocked; the connection is pinned to the checked address | Satellite apps run on the internal network (user decision 2026-11-16) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user request; Q8 |
| C2 | Actors, permissions, scope | Clear | Q2, Q3, Q10, Q14 (user); `permissions.ts:7-8,240` |
| C3 | Scope and non-goals | Clear | Q4, Q5 (user) |
| C4 | Rules and examples | Clear | BR1–BR21, AC1–AC36 |
| C5 | Data, lifecycle, delete strategy | Clear | Q10: app = integration client (never hard-deleted); signing keys and SSO session records: retention set in design |
| C6 | States and transitions | Clear | integration client `ACTIVE | SUSPENDED` (existing) + SSO on/off (BR16); signing key rotation in design |
| C7 | UX flow and list mode | Clear | Q7, Q10: ERP login (existing) and error page, app list (a short menu, not a list screen), SSO part in the existing integration client dialog (its list mode is unchanged); placement in `ui.md` |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB10; Q11: ERP downtime accepted |
| C9 | Integrations and background work | Clear | Q5, Q8 (user): no Integration API change; logout by BullMQ job (BR13, BR14) |
| C10 | Non-functional, privacy, compliance | Clear | Q9 (claims, UU 27/2022), Q12 (audit), Q13 (session age) |
| C11 | Impact on modules and the contract | Clear | `auth` (session reuse, logout hook), `rbac` registry (static app keys, Q14), `integration-client` (SSO part, Q10), new OIDC endpoints; `@erp/shared` changes for the client schema and the keys |
| C12 | Terminology | Clear | Q6, Q15 (user): DRP, satellite app, SSO; a plan task adds them to `docs/product-context.md` |
| C13 | Completion signal | Clear | AC1–AC22 (tests and QA black box) |

## Clarifications

### Session 2026-11-16

- Q: Run shape and roster → A: pipeline, transport `orca`; doc author this session
  (`claude:opus`); doc reviewer `codex:gpt-6-luna` high; main executor (contract + be)
  `claude:sonnet`; fe `claude:sonnet`; code reviewer `codex:gpt-6-luna` medium; review cap 5;
  cost cap USD 25 per Claude worker; finish: stop before push; GitHub tracking: PENDING (ask at
  the start bundle). (user)
- Q1: How does ERP become the identity provider? → A: standard OIDC in `apps/api`
  (library if the Bun probe passes, else a minimal provider on `jose`). (user)
- Q2: Who decides that a user may enter DRP? → A: one ERP permission key per app, given to a
  Jabatan. (user)
- Q3: What is the rule for DEV (`is_system`) in a satellite app? → A: ERP sends the claim and
  passes the app access check; each app decides its own bypass; ERP logs every DEV login. (user)
- Q4: Do satellite apps call the ERP API on behalf of a user? → A: no; login only. (user)
- Q5: Server-to-server: keep the API key or change it? → A: keep the API key; add a network
  boundary when the topology is known (Rollout note, no code change here). (user)
- Q6: What is DRP and its stack? → A: Delivery Resource Planning; same stack, separate repo;
  DRP will probably remove its own login. (user)
- Q7: Where does a user start a DRP login? → A: from DRP and from an ERP app list; reuse the
  active ERP session; no consent screen. (user)
- Q8: What happens to a DRP session on ERP logout or suspend? → A: back-channel logout. (user)
- Q9: Which user data goes in the ID token? → A: minimal plus division and Jabatan slugs. (user)
- Q10: Is one satellite app one registration for the API key and SSO? → A: yes; extend the
  integration client. (user)
- Q11: DRP has no own login; is ERP downtime accepted? → A: accepted. (user)
- Q12: Which satellite logins go to the activity log? → A: every issued code and every refused
  satellite login. (user)
- Q13: How long may an ERP session be reused for a satellite login? → A: as long as the ERP
  refresh session (30 days). (user)
- Q14: How is the access key per app created? → A: one static key per app in the permission
  registry, linked from the integration client. (user)
- Q15: Approve the terms "satellite app" (aplikasi satelit), "SSO", and DRP (Delivery Resource
  Planning)? → A: approved. (user)
- Design D1: Where does the authorize step run? → A: on the ERP web page `/me/sso/authorize`,
  which calls a self-service API route with the Bearer token. (user)
- Design D2: Which secret does DRP use at the token endpoint? → A: a separate SSO secret. (user)
- Design D3: ERP logout on one device ends which DRP sessions? → A: only the sessions bound to
  that ERP session (`sid`); suspend ends all. BR13 updated. (user)
- Design D4: Where is the app list? → A: a group "Aplikasi" in the sidebar. (user)
- Resolved ASSUMPTION (library): `oidc-provider` 9.15.0 reports "Unsupported runtime" on Bun
  1.3.14 and failed a valid PKCE request in the probe; ERP uses a small provider on `jose`
  (ADR 0006). (agent, probe 2026-11-16)
- Q (Ready stop): Ready for design? → A: change: focus on DRP first; the QC app later, after
  DRP works. (user) Applied: scope, actors, AC7, AC16, AC17, AB4.

### Session 2026-11-17 (satellite permissions, branch `feature/sso-satellite-permissions`)

Source: the DRP foundation discovery (DRP repo `docs/plans/2026-11-17-drp-foundation.md`, Q13,
Q16). The user chose that ERP is the source of truth for the DRP RBAC (model B), after the
agent recommended DRP-local permissions and showed the release-coupling cost.

- Q16: Where do DRP permissions live? → A: in the ERP registry and the ERP Jabatan; ERP sends them
  to DRP in the ID token. Reverses the non-goal "ERP does not manage the RBAC inside a satellite
  app" and BR15 "no permission list" for satellite keys only. (user)
- Q17: The claim? → A: `app_permissions`, the Jabatan keys with the audience's prefix from
  `sso:<app>:access`; first DRP keys `drp:activity-log:read`, `drp:activity-log:clean`,
  `drp:integration:read`, `drp:integration:manage`, group "DRP". (user, cross-repo contract)
- Q18: What does DRP stand for? → A: Distribution Requirements Planning. Replaces Q6 and Q15
  ("Delivery Resource Planning"). (user, asked twice on 2026-11-17)
- Practice: the IdP gives attributes; authorization is out of scope of NIST SP 800-63C
  (https://pages.nist.gov/800-63-4/sp800-63c/Federation). Practitioner consensus keeps
  fine-grained permissions in the app; the user accepted the opposite for DRP.
- Weak point: a new DRP key needs an ERP release first; the key list exists in two repos.
- Weak point: UU 27/2022 data minimization (Q9). [Likely] A list of app keys is not personal
  data, and the claim carries only the audience's keys.
- Q19 (design session of DRP, D4): Logout from DRP? → A: log out of DRP and ERP. ERP adds the
  end-session endpoint of RP-Initiated Logout 1.0 (BR20); `end_session_endpoint` joins the
  discovery document. No new column: the post-logout target must have the origin of
  `sso_launch_url`. (user)
- Q20 (design): Where do the `drp:` keys show in the Hak Akses editor? → A: their own scope "DRP"
  in `apps/web/src/features/rbac/permission/permission-scopes.ts` (today an unknown prefix falls to
  "Lainnya", `permission-scopes.ts:63-72`). The job becomes Full with a small `fe` track. (user)
- Design review r1 (2026-11-17): BR18 and BR20 made precise (registry filter, levels and
  dependencies mirror `activity_log:*` and `system:integration:*` in
  `packages/shared/src/rbac/permission-levels.ts:35-48` and `permission-dependencies.ts:11-24`;
  `id_token_hint` checks, 24 h age limit [Guessing: DRP sessions last 12 h, so 24 h leaves a
  margin]; one fallback: ERP web `/login`). Logout CSRF: only a party that holds the user's ID token
  can force the logout, and DRP never sends it to the browser except in the end-session URL.
  `docs/product-context.md:40` changes to "Distribution Requirements Planning" in a plan task.
- Design review r1 rule changes (BR18 registry filter; BR20 hint checks, 24 h age, `/login`
  fallback) → approved by the user, 2026-11-17 (L022).
- Q21 (be security review F2, 2026-11-17): Does an edit of a Jabatan's permissions end the DRP
  sessions? → A: yes, for an edit that changes a satellite key or an `sso:*:access` key (BR21).
  The earlier "Fact" below was wrong for this case: `updateRolePermissions`
  (`apps/api/src/modules/application/rbac/role/role.service.ts:126-153`) ends no session; BR13
  covers only a change of the account's Jabatan, a suspend, a password reset, and a logout. (user)
- Q22 (DRP fe CODE review F1, 2026-11-17): The `id_token_hint` in the logout URL stays in the browser
  history. → A: ERP accepts POST at the end-session endpoint too (RP-Initiated Logout 1.0 §2 asks the OP
  to support GET and POST); DRP posts a hidden form. (user)
- Fact (corrected by Q21): a Jabatan change already revokes every refresh family and sends a logout token to
  every satellite session (BR13, AC17c), so a permission change reaches DRP at once.

## Ready

Ready (satellite permissions): 2026-11-17, user. Tier: Full (Q20: `fe` track for the "DRP" scope). Next: ARC.

Ready (provider): 2026-11-16, user — the Definition of Ready holds (`feature-discovery` step 7). Next: SA
writes the `ui.md` requirements (`feature-design` step 6 part A).

## Open questions

None. Every coverage category is Clear.

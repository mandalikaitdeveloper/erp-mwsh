# SSO — ERP as identity provider for satellite apps

Status: implemented ([2026-11-16-erp-sso-provider](../../plans/2026-11-16-erp-sso-provider.md), branch `feature/erp-sso-provider`; satellite permissions and RP-Initiated Logout: [2026-11-17-sso-satellite-permissions](../../plans/2026-11-17-sso-satellite-permissions.md), branch `feature/sso-satellite-permissions`); per-app permission catalog: implemented ([2026-11-20-sso-multi-app](../../plans/2026-11-20-sso-multi-app.md), branch `feature/sso-multi-app`, Full)
Owner modules: backend `apps/api/src/modules/application/me/sso/` (self-service),
`apps/api/src/modules/oidc/` (protocol), `apps/api/src/modules/application/integration-client/`
(extended); contract `packages/shared/src/me/sso/`, `packages/shared/src/integration/client/`;
frontend `apps/web/src/features/me/sso/`, `apps/web/src/features/integration-client/` (extended)
Base path: `/api/app/me/sso`, `/api/oidc`, `/api/app/integration-clients/:code/sso`
Decision record: [`0006-erp-oidc-provider`](../../architecture/0006-erp-oidc-provider.md)
Design: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md)
Plans: [2026-11-16-erp-sso-provider](../../plans/2026-11-16-erp-sso-provider.md), [2026-11-20-sso-multi-app](../../plans/2026-11-20-sso-multi-app.md)

## Purpose

ERP stays the source of truth for the login and the account of each person. Separate internal
apps (satellite apps) send the user to ERP to log in, and get the identity back. DRP is the
first satellite app; the QC app and later apps follow in their own changes.
Each satellite app keeps its own RBAC, except DRP: since 2026-11-17 ERP holds the DRP permissions (BR18). Since 2026-11-20 any SSO app can upload a permission catalog; ERP then holds its keys as data, not code (BR22). This change also checks the server-to-server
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

### Change 2026-11-20: per-app permission catalog (`feature/sso-multi-app`)

- Problem: the app access key (`sso:drp:access`) and the satellite permission keys (`drp:*`) are
  static code in the ERP registry. A new satellite app (an ecommerce back office, a docs app) or
  a new key of an existing app needs an ERP code change and an ERP release. The DRP keys also
  exist twice: in ERP and in the DRP repo.
- Who has it: the developer of each satellite app (waits for an ERP release); the ERP developer
  (edits the registry, levels, dependencies, and editor scopes for another app); the admin
  (cannot give a new key until ERP ships).
- Outcome: an admin registers a new satellite app and its permission catalog in ERP without an
  ERP code change or release. The admin still gives the keys to a Jabatan in the Hak Akses
  editor. The satellite app still defines its keys in its own code and checks them on each
  request.
- Success signal: an app `ecommerce` gets SSO, its catalog file is uploaded, and an account of
  a Jabatan with `ecommerce:order:read` receives that key in `app_permissions`, with no change
  under `packages/shared/src/rbac/`. DRP logs in with the same claim values before and after the
  release.
- Non-goals: login for customers (ecommerce shoppers are not ERP accounts, Q25); public clients
  without a server (Q26); permissions per account outside the Jabatan; an app that pushes its
  catalog by API (Q24, replaced by Q34); a central authorization decision service (AuthZEN).
- Affected modules and data: `integration-client` (SSO dialog, catalog upload), `rbac`
  (Hak Akses editor, Jabatan save validation), `oidc` (`app_permissions`), `me/sso` (access
  check), `@erp/shared` registry and client contract. Data: `IntegrationClient`, `Role.permissions`,
  a new catalog store (shape in design).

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

### Findings 2026-11-20 (per-app permission catalog)

- Exists: the app access key is a static registry key, `sso:drp:access`
  (`packages/shared/src/rbac/permissions.ts:195-196`). The SSO dialog accepts only keys of
  `SSO_ACCESS_PERMISSION_KEYS` (`packages/shared/src/integration/client/client.schema.ts:84,106`).
  So every SSO client in any database holds `sso:drp:access` today. [Certain]
- Exists: the DRP keys are static registry keys (`permissions.ts:198-206`, 8 keys), with levels
  in `packages/shared/src/rbac/permission-levels.ts:187-195`, dependencies in
  `permission-dependencies.ts:163-171`, and an editor scope in
  `apps/web/src/features/rbac/permission/permission-scopes.ts:52-53`. [Certain]
- Exists: the app prefix comes from the access key (`packages/shared/src/rbac/satellite.ts`,
  `appPrefixOf`); the ID token filters the Jabatan keys by it
  (`apps/api/src/modules/oidc/token/token.service.ts:253`). [Certain]
- Exists: one account has one Jabatan; the claim reads `account.role.permissions`
  (`token.service.ts:253`); `Role.permissions` is `String[]` (`apps/api/prisma/schema.prisma:191`). [Certain]
- Exists: the DRP repo keeps its own copy of the `drp:*` registry and filters the claim with
  it; the claim schema allows at most 200 keys of at most 100 characters
  (`drp-mwsh/apps/api/src/modules/auth/sso/sso.schema.ts:27`, `sso.service.ts:110`). [Certain]
- Exists: the integration client `code` is lowercase letters, digits, and underscore, 2–40
  characters (`client.schema.ts:18-19`); the update service has no code field
  (`apps/api/src/modules/application/integration-client/integration-client.service.ts:236-250`). [Likely: the code never changes]
- Exists: permission levels are `view | manage | full`
  (`packages/shared/src/rbac/permission-levels.ts:6`).
- Practice: Microsoft Entra ID stores the roles of each app as data on the app registration;
  an admin assigns them to users or groups, and the token carries a `roles` claim for that app
  only. `assignmentRequired` limits who may enter the app. Microsoft Learn, "Add app roles to
  your application and receive them in the token",
  <https://learn.microsoft.com/entra/identity-platform/howto-add-app-roles-in-apps> (read 2026-11-20).
- Practice: Keycloak keeps client roles per client; role scope mappings limit the roles in a
  client's token, and "Full Scope Allowed" is deprecated. Keycloak Server Administration Guide,
  <https://www.keycloak.org/docs/latest/server_admin/index.html> (read 2026-11-20).
- Practice: ZITADEL keeps roles per project and can refuse a login without a role assignment
  ("Check Role Assignment on Authentication"). ZITADEL docs,
  <https://zitadel.com/docs/guides/manage/console/roles> (read 2026-11-20).
- Practice: Auth0 keeps permissions per API as data, assigned through roles; permissions in a
  token grow its size and go stale until the next token. Auth0 docs,
  <https://auth0.com/docs/get-started/apis/enable-role-based-access-control-for-apis>; Auth0 blog,
  <https://auth0.com/blog/five-reasons-permissions-not-in-access-token/>.
- Practice: Entra ID puts at most 200 groups in a JWT and sends an overage claim above it; it
  advises "groups assigned to the application" to keep the claim small. Microsoft Learn,
  <https://learn.microsoft.com/en-us/security/zero-trust/develop/configure-tokens-group-claims-app-roles>.
- Practice: deny by default; check access on every request at the server. OWASP Authorization
  Cheat Sheet, <https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html>.
- Practice: OpenID AuthZEN Authorization API 1.0 (Final, January 2026) standardizes a call from
  an app to a central decision point. <https://openid.net/specs/authorization-api-1_0-final.html>.
  [Likely] Too heavy for ERP now: each check would become a network call to ERP.
- Recommendation (accepted in Q23–Q34): keep the identity provider and the claim; move the
  app list and the app permission catalog from code to data (the Entra, Keycloak, and ZITADEL
  pattern). The satellite app keeps the definition and the check of its keys in its own code;
  ERP keeps the assignment to a Jabatan.

Weak points of the 2026-11-20 request:

1. It reverses ADR 0006 item 6 ("one static permission key per app in the registry") and the
   addendum item 8 ("ERP holds the keys in its own registry module"). Evidence: ADR 0006. The ADR
   needs an addendum in design.
2. The satellite app code is always the source of its keys (`requirePerm` in the app). Any copy
   in ERP is a second list. A file upload (Q34) keeps it a manual copy; a deploy without an upload
   leaves a new key that no Jabatan can hold. The failure is closed (no access), not open.
3. DRP already depends on the claim (`sso.service.ts:110` in DRP). The key strings must not
   change, or DRP drops every permission without an error.
4. A client code that equals an ERP registry prefix (`system`, `purchase`, `sso`) would let a
   catalog key equal an ERP key. Evidence: `appPrefixOf` builds the prefix from the code; BR19
   assumes the prefixes never overlap.
5. "Ecommerce" could mean customers. ERP accounts are employees (Q25).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| ERP user | Log in to a satellite app through ERP | the app access key `sso:<app>:access` of that app, held by the account's Jabatan; since 2026-11-20 ERP makes it when SSO is turned on (BR6, Q28) | own account only | implemented |
| ERP user with an `is_system` Jabatan (DEV) | Log in to every registered app; the app may skip its RBAC | none (`is_system` bypass, as `requirePerm`) | own account only | implemented |
| Integration admin | Turn on SSO for an integration client: redirect URIs, logout URI, client secret; suspend the client (Q10) | `system:integration:manage` (existing); read with `system:integration:read` | all clients | implemented |
| Integration admin | Upload the permission catalog file of an SSO client; read the catalog with its active and retired keys (BR24, Q34) | `system:integration:manage` (upload); `system:integration:read` (read) | all clients | implemented |
| Role admin | Give active catalog keys of any app to a Jabatan in the Hak Akses editor (BR29) | `system:role:manage` (existing) | all Jabatan | implemented |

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

In scope (change 2026-11-20, `feature/sso-multi-app`):
- The app access key and the app permission catalog as data per SSO client, not static registry
  keys (BR6, BR22, Q23).
- Catalog upload as a file in the SSO part of the integration client admin (BR24, Q34).
- The Hak Akses editor groups and the Jabatan save validation from the catalog data (BR29).
- The move of the 8 DRP keys and `sso:drp:access` from the static registry into data, with the
  same strings (BR30, Q30).

Out of scope:
- RBAC inside each satellite app (user request). Since 2026-11-20: the check of a key stays in
  the satellite app; ERP keeps the catalog and the assignment to a Jabatan for each app that
  uploads a catalog. An app without a catalog keeps its own RBAC (Q23).
- Login for customers of a satellite app (ecommerce shoppers); ERP accounts are employees (Q25).
- Public clients (an app without its own server) (Q26; ADR 0006 "Revisit when").
- A catalog push by API from the satellite app at deploy (Q24, replaced by Q34).
- Permissions per account outside the Jabatan (A-6).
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
| BR6 | Each integration client with SSO on has exactly one app access key `sso:<app>:access`. When an admin turns SSO on for a client without an access key, ERP sets it with `<app>` = the client code; the key never changes after that. Every parser of an access key accepts the full client code format (lowercase letters, digits, underscore). ERP issues an authorization code for that app only when the account's Jabatan holds the key | Q2, Q14; Q28 (2026-11-20); design review r1 F2 | service + shared | implemented |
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
| BR18 | The ID token carries `app_permissions`: the keys of the account's Jabatan that are active keys of the catalog of the token's audience (BR22, BR26), and no other key. An `is_system` account gets its Jabatan keys by the same rule. The claim holds at most 200 keys (BR25) | Q16, Q17 (2026-11-17); Q23 (2026-11-20) | service | implemented |
| BR19 | ERP never checks a satellite key with `requirePerm`; a satellite key grants nothing inside ERP | Q17 (2026-11-17) | arch test | implemented |
| BR20 | ERP offers an end-session endpoint (OpenID Connect RP-Initiated Logout 1.0) for GET (query) and POST (`application/x-www-form-urlencoded` body) with the same checks; a satellite should use POST so the hint stays out of the URL and the browser history. The `id_token_hint` is valid only when its header names `ES256` and a `kid` of the ERP JWKS, its signature verifies, `iss` equals `OIDC_ISSUER`, `aud` is the `code` of a known integration client, `iat` is at most 24 hours old (`exp` may be past), and its `sid` names an `SsoSession` of that client and that `sub`. Then ERP ends the ERP session of that `sid` (revokes `erp_family_id`, which sends the BR13 logout tokens) and writes one activity log row. A query value over 2000 characters is refused earlier by the global sanitizer with 400 (`middleware/sanitizer.ts:15`). ERP redirects to `post_logout_redirect_uri` (with `state`) only when the hint is valid and the URI has the origin of the client's `sso_launch_url`; in every other case ERP redirects to the ERP web `/login` and ends no session when the hint is invalid. A `sid` that already ended counts as valid and changes nothing | D4 (2026-11-17); RP-Initiated Logout 1.0 §2, §3 | service | implemented |
| BR21 | When an admin changes the key list of a Jabatan and the change adds or removes a catalog key of any app or an `sso:*:access` key, ERP ends the satellite sessions of every account of that Jabatan through back-channel logout; the ERP sessions stay | Q21 (2026-11-17, be security F2); Q23 (2026-11-20) | service + job | implemented |
| BR17 | The reuse of an ERP session for a satellite login (BR11) lasts as long as the ERP refresh session (30 days, `REFRESH_TOKEN_TTL_SEC`); ERP logout and suspend end it | Q13; `env.ts:36` | service | implemented |
| BR22 | Each SSO client has an app permission catalog stored as data in the ERP database. Each catalog key has the prefix `<app>:` from the client's access key, a description, a group label, a level (`view`, `manage`, or `full`), and its dependencies. Catalog keys are not in the static ERP registry (`packages/shared/src/rbac/permissions.ts`); a new app or a new catalog key needs no ERP code change and no ERP release | Q23, Q27 (2026-11-20); Entra app roles, Keycloak client roles | service + data | implemented |
| BR23 | ERP refuses to turn SSO on for a client whose code equals the first segment of a static ERP registry key (for example `system`, `purchase`, `sso`), so no catalog key can equal an ERP key | weak point 4 (2026-11-20); BR19 | shared + service | implemented |
| BR24 | An admin replaces the catalog of an SSO client by uploading one manifest file (JSON) in the SSO part of the integration client admin. The file lists every key of the app. ERP refuses the whole file and keeps the catalog unchanged when the file is not valid JSON of the manifest shape, a key lacks the client's prefix, a key is the access key, a key repeats, a dependency names a key that is not in the file, or the dependencies form a cycle | Q34 (2026-11-20) | shared + service | implemented |
| BR25 | A manifest holds at most 200 keys; each key is at most 100 characters. The stored catalog of one client (active keys plus retired keys that a Jabatan still holds) holds at most 1000 rows: ERP refuses an apply that would store more with 422 and lists the retired keys that Jabatan still hold, and every catalog read has a hard limit | Q33, Q36 (2026-11-20); DRP claim schema (`sso.schema.ts:27` in DRP); Entra 200-group JWT limit; S22 (CODE review branch r1, slice 2 F1) | shared + service | implemented |
| BR26 | A catalog key that a new manifest does not list leaves the active catalog. When at least one Jabatan holds it, it becomes retired: it stays in every Jabatan that holds it, is left out of `app_permissions`, and shows as retired in the Hak Akses editor; a later manifest that lists it again makes it active. When no Jabatan holds it, ERP removes it from the catalog; a later manifest that lists it again adds it as a new key. The same removal applies at each upload to a retired key that no Jabatan holds any more. Neither change ends a session | Q29, Q32, Q35 (2026-11-20) | service | implemented |
| BR27 | A key that a manifest adds belongs to no Jabatan. ERP never adds a catalog key to a Jabatan by itself; only the role admin gives it (BR29) | OWASP Authorization Cheat Sheet (deny by default) | service | implemented |
| BR28 | An upload that changes the catalog writes one activity log row with the client and the counts of added, retired, removed, revived, and changed keys. An upload equal to the stored catalog changes nothing and writes no row. Two uploads for one client run one after another, so the catalog always equals one whole manifest. A catalog apply and a Jabatan save run one after another, so a Jabatan save never stores a key that the apply retired or removed in the same moment | S02; D14; design review r1 F3 | service | implemented |
| BR29 | The Hak Akses editor shows each integration client with an access key as one group, named by the client name: its access key first, then its catalog keys under their manifest group labels. The editor takes the level, the dependencies, and the delegation check of each key from the API list, not from the static registry. A Jabatan save accepts static ERP keys, client access keys, active catalog keys, and retired catalog keys that the Jabatan already holds; it refuses any other key with 422 `VALIDATION_ERROR`. The delegation rule of the editor (#111 BR5) applies to every key | Q23 (2026-11-20); AC26; design refinement 2026-11-20 (the access key is data now); design review r1 F1 | shared + service + FE | implemented |
| BR30 | The release moves the 8 `drp:*` keys and `sso:drp:access` from the static registry into data: the migration creates the catalog of each client whose access key is `sso:drp:access`, with the same key strings, descriptions, levels, and dependencies as `permissions.ts:198-206`, `permission-levels.ts:187-195`, and `permission-dependencies.ts:163-171`. The migration changes no `Role.permissions` row. For each DRP account, `app_permissions` has the same value before and after the release | Q30 (2026-11-20); production data stays (no reset) | migration | implemented |
| BR31 | An ERP session also ends by expiry: its refresh family has no row with `expires_at` in the future (no row at all included). The reconciler ends every open SSO session of such a family and sends its back-channel logout token, as for BR13. The 30-day cleanup then deletes the row | data-retention Q3 (2026-11-24); ADR 0011 | job | implemented (`docs/plans/2026-11-24-data-retention.md`) |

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
| AC9b | BR6 | Given an admin turns on SSO for client `ecommerce`, when the save succeeds, then the client's access key is `sso:ecommerce:access`, and the SSO dialog has no field to choose it; given client DRP already has `sso:drp:access`, when SSO is turned off and on again, then the key is still `sso:drp:access` | `/integration-client/$code` (Atur SSO dialog) | test |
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
| AC25 | BR29 | Given the DRP catalog has 8 active keys, when an admin opens the Hak Akses editor of a Jabatan, then the 8 keys show in the group named by the DRP client name and can be saved | `/rbac/role` (Hak Akses dialog) | test |
| AC26 | BR29 | Given an admin saves a Jabatan with the key `drp:unknown`, when the request reaches the API, then the API returns 422 `VALIDATION_ERROR` (the existing role update behavior) | - | test |
| AC27 | BR21 | Given B has a live DRP session and B's Jabatan holds `drp:integration:read`, when an admin removes that key from the Jabatan, then ERP sends a logout token for B's DRP session and B's ERP session stays live; an edit that changes no satellite key and no `sso:*:access` key sends none | - | test |
| AC29 | BR20 | Given B has an ERP session with `sid` S1 and DRP sends B to the end-session endpoint with B's DRP ID token and the DRP logged-out URL, then ERP revokes the S1 refresh family, sends the BR13 logout tokens, and redirects to the DRP URL | - | test |
| AC30 | BR20 | Given an `id_token_hint` signed by another key, or with `alg` other than `ES256`, or with `aud` that names no integration client, or with `iat` 25 hours ago, or with a `sid` of another client or another `sub`, or with a `sid` that names no `SsoSession`, when it reaches the end-session endpoint, then ERP ends no session, writes no activity log row, and redirects to the ERP web `/login` | - | test |
| AC31 | BR20 | Given a valid `id_token_hint` and a `post_logout_redirect_uri` on another origin, when it reaches the end-session endpoint, then ERP ends the session and redirects to the ERP web `/login`, not to that URI | - | test |
| AC32 | BR20 | Given a valid `id_token_hint` whose `sid` already ended, when it reaches the end-session endpoint, then ERP changes nothing, queues no logout token, and redirects to the DRP URL | - | test |
| AC33 | BR20 | Given AC29, when the session ends, then one activity log row names B, DRP, and the `sid` | - | test |
| AC34 | BR18 | Given B's Jabatan stores `drp:integration:read` and a retired key `drp:old`, when ERP issues an ID token for DRP, then `app_permissions` is `["drp:integration:read"]` | - | test |
| AC35 | BR18 | Given account D has an `is_system` Jabatan that holds `drp:activity-log:read`, when ERP issues an ID token for DRP, then `erp_is_system` is `true` and `app_permissions` is `["drp:activity-log:read"]` | - | test |
| AC36 | BR30 | Given the release migration ran, when the DRP catalog is read, then `drp:activity-log:read` and `drp:integration:read` are `view`, `drp:activity-log:clean` and `drp:integration:manage` are `full`, and each of the two `full` keys depends on its `read` key | - | test:migration |
| AC28 | BR19 | Given the ERP API source, when the arch test scans `requirePerm` and `requireAnyPerm` calls, then no call names a key with a satellite prefix | - | arch test |
| AC37 | BR23 | Given client codes `purchase` and `sso`, when an admin turns SSO on for either, then ERP refuses with a field error and SSO stays off; given code `ecommerce`, then SSO turns on | `/integration-client/$code` (Atur SSO dialog) | test |
| AC38 | BR22, BR24 | Given client `ecommerce` has SSO on and an empty catalog, when an admin uploads a manifest with `ecommerce:order:read` (`view`, no dependency) and `ecommerce:order:refund` (`full`, depends on `ecommerce:order:read`), previews it (2 added), and applies it, then the catalog has these 2 active keys, and `packages/shared/src/rbac/` has no change | Upload katalog izin dialog | test |
| AC39 | BR24 | Given client `ecommerce`, when the manifest has `drp:outlet:read`, or `system:role:manage`, or `sso:ecommerce:access`, or `ecommerce:order:read` twice, then ERP returns 422 and the catalog is unchanged | SSO dialog | test |
| AC40 | BR24 | Given client `ecommerce`, when the manifest has `ecommerce:a` depending on `ecommerce:x` that is not in the file, or `ecommerce:a` → `ecommerce:b` → `ecommerce:a`, or the file is not JSON, then ERP returns 422 and the catalog is unchanged | SSO dialog | test |
| AC41 | BR24 | Given an admin without `system:integration:manage`, when the admin uploads a manifest, then ERP returns 403; without a token, 401 | - | test |
| AC42 | BR25 | Given client `ecommerce`, when the manifest has 201 keys, then ERP returns 422; with 200 keys, then the catalog has 200 active keys; with a key of 101 characters, then 422 | SSO dialog | test |
| AC43 | BR26, BR18 | Given the catalog of AC38 and Jabatan CS holds both keys, when a manifest with only `ecommerce:order:read` is uploaded, then `ecommerce:order:refund` is retired, CS still stores it, the next ID token for `ecommerce` of a CS account has `app_permissions` `["ecommerce:order:read"]`, and no logout token is queued | - | test |
| AC44 | BR26 | Given AC43, when a manifest with both keys is uploaded again, then `ecommerce:order:refund` is active, and the next ID token of a CS account has both keys | - | test |
| AC45 | BR29 | Given AC43, when an admin adds `ecommerce:order:refund` to Jabatan Supervisor, then ERP returns 422 `VALIDATION_ERROR`; when an admin saves CS with its stored keys unchanged, then the save succeeds | `/rbac/role` (Hak Akses dialog) | test |
| AC46 | BR27 | Given AC38, then no Jabatan holds either key, and an account with an `is_system` Jabatan that holds no `ecommerce:` key gets `app_permissions` `[]` for `ecommerce` | - | test |
| AC47 | BR28 | Given AC38, then one activity log row names `ecommerce` with 2 added; when the same file is uploaded again, then the response says the catalog is unchanged and no new row is written | SSO dialog | test |
| AC48 | BR28 | Given client `ecommerce` at catalog version 3, when manifest A (`ecommerce:a`) and manifest B (`ecommerce:a`, `ecommerce:b`) are applied at the same time with version 3, then one apply succeeds (version 4), the other gets 409, and the active keys equal that one manifest, never a mix | Upload katalog izin dialog | test (race) |
| AC49 | BR29 | Given clients DRP and `ecommerce` with catalogs, when an admin opens the Hak Akses editor, then one group per client shows, with no change under `apps/web/src/features/rbac/permission/permission-scopes.ts` for `ecommerce` | `/rbac/role` (Hak Akses dialog) | test |
| AC50 | BR30 | Given a database before the release where Jabatan X holds `sso:drp:access`, `drp:outlet:read`, and `purchase:po:fragrance:read`, and the DRP client holds `sso:drp:access`, when the migration runs, then X's stored keys are unchanged, the DRP catalog has 8 active keys, and the DRP ID token of an X account has `app_permissions` `["drp:outlet:read"]`, the same value as before | - | test:migration |
| AC51 | BR30, BR22 | Given the release, when the registry tests run, then the static registry has no `drp:` key and no `sso:drp:access` | - | test |
| AC52 | BR29 | Given the catalog of AC38 and an admin who holds both `ecommerce:` keys, when the admin ticks `ecommerce:order:refund` for Jabatan CS, then the editor adds `ecommerce:order:read` too and shows "Ditambahkan otomatis"; when the admin unticks `ecommerce:order:read`, the editor asks to remove `ecommerce:order:refund` first; an admin who does not hold `ecommerce:order:refund` sees it blocked | `/rbac/role` (Hak Akses dialog) | test |
| AC53 | BR6 | Given client `my_app`, when an admin turns SSO on and uploads a manifest with `my_app:report:read`, and Jabatan X holds `sso:my_app:access` and `my_app:report:read`, then the ID token for `my_app` has `app_permissions` `["my_app:report:read"]`, and removing `my_app:report:read` from X ends X's `my_app` sessions (BR21) | - | test |
| AC54 | BR28, BR29 | Given `ecommerce:order:refund` is active and Jabatan Supervisor does not hold it, when an apply that drops `ecommerce:order:refund` and a save that adds it to Supervisor run at the same time, then either the save fails with 422 and the key is removed, or the save succeeds first and the key ends retired, held by Supervisor; never removed while Supervisor holds it | - | test (race) |
| AC55 | BR26 | Given the catalog of AC38, Jabatan CS holds `ecommerce:order:read` only, when a manifest with no keys is uploaded, then the preview shows `ecommerce:order:read` under "Tidak dipakai lagi" and `ecommerce:order:refund` under "Dihapus"; after apply, the catalog holds `ecommerce:order:read` as retired and no `ecommerce:order:refund` row; when CS later drops `ecommerce:order:read` and any manifest is uploaded, then `ecommerce:order:read` is removed | Upload katalog izin dialog | test |
| AC56 | BR25 | Given client `ecommerce` stores 990 rows (200 active, 790 retired keys still held by Jabatan), when a manifest would add 11 new keys and keep the 790 held keys, then the preview and the apply return 422 that names the cap and lists held retired keys, and the catalog is unchanged; with 10 new keys (1000 rows), the apply succeeds | Upload katalog izin dialog | test |
| AC57 | BR31 | Given an open SSO session whose family's last refresh row expired 1 minute ago and is not revoked, when the reconciler runs, then the session gets `ended_at` and one back-channel logout job | - | service test |
| AC58 | BR31 | Given an open SSO session whose family has no refresh row left (deleted by the refresh cleanup), when the reconciler runs, then the session ends and gets one logout job | - | service test |
| AC59 | BR31 | Given an open SSO session whose family has one row with `expires_at` in the future and `revoked_at` null, when the reconciler runs, then the session stays open | - | service test |
| AC60 | BR31 | Given a session ended by AC57 31 days ago, when the SSO cleanup runs, then the row is gone | - | service test |

QA scope: report needed: black box AC1–AC22 (with AC9b, AC11b, AC17b, AC17c) and AC23–AC36, white box BR1–BR21. Change 2026-11-20: black box AC9b, AC25, AC36, AC37–AC56; white box BR6, BR18, BR21, BR22–BR30. Change 2026-11-24 (data retention): white box BR31 (AC57–AC60 are automated; no screen).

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
| AB11 | Cross-app key | A manifest for `ecommerce` lists `drp:outlet:read` to change the DRP catalog | Whole file refused (422); no catalog changes | BR24 | AC39 | implemented |
| AB12 | ERP key shadowing | A client named `system` or `purchase` gets SSO, or a manifest lists `system:role:manage` | SSO stays off; the file is refused; a catalog key never grants anything inside ERP | BR19, BR23, BR24 | AC37, AC39, AC28 | implemented |
| AB13 | Wrong or empty file | An admin uploads an old or empty manifest by mistake | The missing keys are retired, not removed from any Jabatan; the next correct upload restores them; the activity log names who uploaded | BR26, BR28 | AC43, AC44, AC47 | implemented |
| AB14 | Self-grant through a new key | An admin with `system:integration:manage` but without `system:role:manage` uploads a new key to reach a feature | The key belongs to no Jabatan; only a role admin can give it | BR27, BR29 | AC46 | implemented |
| AB15 | Revive a retired grant | A key was retired; an upload lists it again | The Jabatan that still stores it get it back at the next login (user decision Q29); the activity log row counts the revived key | BR26, BR28 | AC44, AC47 | implemented |
| AB16 | Oversized file | A manifest with thousands of keys or a very large body | 422 above 200 keys; the body limit refuses a large file before parsing | BR25 | AC42 | implemented |
| AB17 | Upload race | Two admins upload different files at the same time | The catalog equals one whole manifest | BR28 | AC48 | implemented |
| AB18 | Endless satellite session | A user keeps a satellite session after the ERP refresh session expired | The reconciler ends it within one run and sends the logout | BR31 | AC57, AC58 | implemented |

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
| D11 (2026-11-20) | `IntegrationSsoPermission`: retire (`retired_at`) while a Jabatan holds the key; hard delete at an apply when no Jabatan holds it (Q35) | A held key keeps its description for the editor (BR26); an unheld key has no reader, and its history is the activity log row (BR28) |
| D14 (2026-11-20) | Catalog apply: the `RBAC_GRANT` advisory lock (as the Jabatan save, `role.service.ts:161`), then the client row lock, then the optimistic `sso_catalog_version` check from the preview (409). The Jabatan save reads the catalog inside its transaction after `RBAC_GRANT` | Preview and apply are two requests; no mixed catalog (BR28, AC48); no key stored while it is retired or removed (AC54, review r1 F3) |
| S02 (2026-11-20) | Catalog apply writes one activity log row only when the catalog changes; the preview writes none | BR28 (user, Ready 2026-11-20); the preview writes no data |
| H06 (2026-11-20) | `PUT /:code/sso` drops `sso_access_permission` from the request | ERP web is its only caller and changes in the same release; the response keeps the field |
| S11 (2026-11-20) | Catalog routes: body limit 512 KiB; at most 200 keys and 20 dependencies per key | AB16; BR25 |
| A08 (2026-11-20) | `role` and `oidc` read the catalog table through their own service queries; no import of the `integration-client` service | No cross-feature service import |
| J01–J03, J09 | (2026-11-24, implemented) SSO session reconciler: repeatable every minute, fixed `jobId`, Redis `SET NX` lock released in `finally`, batches of 1,000 | ADR 0010; plan BR6, BR6a, BR6b |
| D14 | (2026-11-24, implemented) The code exchange takes the account lock, then `RBAC_GRANT` shared, then checks `mayOpenApp`; a Jabatan edit writes `roles.sso_revoked_at` after `RBAC_GRANT` | ADR 0010; plan BR7; L168 |
| A08 | (2026-11-24, implemented) `mayOpenApp` lives in `src/lib/`; `me/sso` and `oidc/token` import it | No cross-feature service import |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user request; Q8; 2026-11-20 request (`Change 2026-11-20` above) |
| C2 | Actors, permissions, scope | Clear | Q2, Q3, Q10, Q14 (user); `permissions.ts:7-8,240`; 2026-11-20: Q23, Q34, A-6 |
| C3 | Scope and non-goals | Clear | Q4, Q5 (user); 2026-11-20: Q24, Q25, Q26, Q34 |
| C4 | Rules and examples | Clear | BR1–BR30, AC1–AC56 |
| C5 | Data, lifecycle, delete strategy | Clear | Q10: app = integration client (never hard-deleted); 2026-11-20: catalog key active, retired while a Jabatan holds it, or removed when no Jabatan holds it (Q29, Q35, BR26); `Role.permissions` untouched by the migration (Q30); store shape in design |
| C6 | States and transitions | Clear | integration client `ACTIVE | SUSPENDED` (existing) + SSO on/off (BR16); catalog key by upload only: `active → retired` (held), `active → removed` and `retired → removed` (not held), `retired → active` (listed again) (BR26, Q35); access key set once (BR6) |
| C7 | UX flow and list mode | Clear | Q7, Q10 (existing). 2026-11-20: screens = the SSO dialog of the integration client (upload the file, see active and retired keys, a refused file shows one error message with the reason) and the Hak Akses editor (one group per app, BR29); no new list screen, so no list mode; layout in `ui.md` |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB17; Q11: ERP downtime accepted; Q32: retire ends no session |
| C9 | Integrations and background work | Clear | Q5, Q8 (user); 2026-11-20: no new Integration API endpoint and no new job (Q34); BR21 job reused |
| C10 | Non-functional, privacy, compliance | Clear | Q9, Q12, Q13; 2026-11-20: 200 keys (Q33), audit row per upload (BR28); no personal data in a manifest |
| C11 | Impact on modules and the contract | Clear | 2026-11-20: `integration-client` (dialog, upload), `rbac` (editor, save validation), `oidc` (claim), `me/sso` (access check), `@erp/shared` registry and client contract, Prisma migration (catalog store, DRP seed), ADR 0006 addendum; DRP repo: none on release day (BR30) |
| C12 | Terminology | Clear | "katalog izin aplikasi" (app permission catalog) and "manifest" approved at the Ready stop 2026-11-20 (A-7); a plan task updates `docs/product-context.md:38-40` |
| C13 | Completion signal | Clear | AC1–AC22; 2026-11-20: AC37–AC51 (tests, `test:migration`, QA black box) |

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

### Session 2026-11-20 (per-app permission catalog, branch `feature/sso-multi-app`)

- Q: Run shape and roster → A: pipeline, transport `orca`; doc author this session
  (`claude:opus`); doc and code reviewer `codex:gpt-6-luna` high; main executor (contract + be)
  `claude:sonnet`; fe `claude:sonnet`; review cap 5; cost cap USD 15 per Claude worker launch;
  finish: stop before push; GitHub tracking: yes. (user)
- Q23: Where does the permission list inside each satellite app live? → A: as data per app in
  ERP (catalog), shown in the Hak Akses editor and sent in `app_permissions`; an app without a
  catalog keeps its own RBAC. Replaces the static registry part of Q14 and Q16. (user)
- Q24: How does a catalog reach ERP? → A: the app pushes a manifest at deploy. Replaced by Q34. (user)
- Q25: Who logs in to the ecommerce and docs apps through ERP? → A: employees only; the ecommerce
  app has a back office for employees, not customers. (user)
- Q26: Does any satellite app run without its own server? → A: no; confidential clients only. (user)
- Q27: What does a catalog hold: permission keys or roles per app? → A: permission keys, as DRP
  today. The user asked whether DRP modules without an integration also go through ERP: yes,
  every key with the `drp:` prefix is a DRP catalog key. (user)
- Q28: Where do the app prefix and the access key come from? → A: from the integration client
  code: `sso:<code>:access` and `<code>:`. (user)
- Q29: What happens to a key that a new manifest does not list? → A: retired; it stays in the
  Jabatan, leaves the claim, and returns when a manifest lists it again. (user)
- Q30: How does the DRP catalog move from code to data? → A: a migration seeds it with the same
  key strings; DRP needs no change on release day. (user)
- Q31: How does an app prove its identity when it pushes a manifest? → A: API key with a new
  scope (agent default, accepted with "ikut saran"). Void after Q34: no push endpoint. (user)
- Q32: Does a retire end the sessions of the affected accounts? → A: no. (user, "ikut saran")
- Q33: Key limit per app? → A: 200. (user, "ikut saran")
- Q34: How does a manifest reach ERP? → A: as a file upload in the SSO part of the integration
  client admin, to keep it simple. Replaces Q24 and voids Q31. Risk told to the user: a deploy
  without an upload leaves a new key that no Jabatan can hold until the upload (fails closed). (user)
- ASSUMPTION A-1: an upload needs an access key on the client (SSO turned on at least once);
  turning SSO off keeps the catalog.
- ASSUMPTION A-2: a manifest key description is 1–100 characters and a group label is 1–50
  characters [Guessing: the static registry descriptions are under 100 characters].
- ASSUMPTION A-3: a manifest with zero keys is valid and retires every key (AB13: recoverable).
- ASSUMPTION A-4: the satellite app produces the manifest file from its own registry (DRP: a
  script in the DRP repo, a separate DRP change; until then the seeded catalog stays).
- ASSUMPTION A-5: the integration client code never changes after creation (finding:
  `integration-client.service.ts:236-250` has no code field).
- ASSUMPTION A-6: permissions stay per Jabatan; a person who needs other keys gets another
  Jabatan. No permission per account (agent answer to the user's question; no explicit decision).
- Design D1 (2026-11-20): After a file is picked, does ERP apply it at once? → A: preview
  first (added, retired, revived, changed), then "Terapkan". (user)
- Design D2 (2026-11-20): A "Unduh katalog" action for the stored catalog? → A: yes. (user)
- Q35 (design review r1 F4, 2026-11-20): Keep retired keys that no Jabatan holds? → A: no;
  an upload removes them. A held retired key stays (BR26 changed). (user)
- Design review r1 (2026-11-20): F1 editor metadata from the API (BR29, AC52); F2 access key
  parser accepts underscore (BR6, AC53); F3 apply and Jabatan save share `RBAC_GRANT`
  (BR28, AC54); F4 unbounded retired keys (Q35, BR26, AC55). All accepted.
- Q36 (CODE review branch r1, slice 2 F1, 2026-11-20): A cap on the stored catalog (active plus held
  retired keys)? → A: at most 1000 rows per client; an apply over it gets 422 with the held retired keys. (user)
- ASSUMPTION A-8 (design, 2026-11-20): production has at most one client with
  `sso:drp:access`; the migration stops with an error otherwise (`data.md` → Data rules).
- ASSUMPTION A-7: approve the terms "katalog izin aplikasi" (app permission catalog) and
  "manifest" for `docs/product-context.md`.


## Ready

Ready (per-app permission catalog): 2026-11-20, user (A-1–A-7 accepted). Tier: Full (screens: SSO dialog upload, Hak Akses editor groups). Next: SA writes the `ui.md` requirements (`feature-design` step 6 part A).

Ready (satellite permissions): 2026-11-17, user. Tier: Full (Q20: `fe` track for the "DRP" scope). Next: ARC.

Ready (provider): 2026-11-16, user — the Definition of Ready holds (`feature-discovery` step 7). Next: SA
writes the `ui.md` requirements (`feature-design` step 6 part A).

## Open questions

None for discovery. C7 and C12 close in design and at the Ready stop.

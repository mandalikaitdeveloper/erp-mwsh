# 0006 ERP as OpenID Connect provider

Status: Accepted (2026-11-16, branch `feature/erp-sso-provider`). Module docs: `docs/modules/sso/`.

## Context

Satellite apps (DRP first) must log users in through ERP and keep their own RBAC. The ERP
access token is PASETO v3.local, a symmetric token: a satellite app cannot verify it without
the key that also creates it (`apps/api/src/lib/paseto.ts`). The ERP refresh cookie is
`SameSite=Strict` with `path=/api/auth` (`apps/api/src/modules/auth/auth.controller.ts:16-21`).

A probe on 2026-11-16 ran `oidc-provider` 9.15.0 on Bun 1.3.14. It printed
"Unsupported runtime. Use Node.js v22.x LTS", and its authorize endpoint answered 400 to a
valid PKCE request. The library also owns the login interaction, which ERP web already has.
`jose` 6.2.17 generated an ES256 key and a JWKS on Bun in the same probe.

## Decision

1. ERP is an OpenID Connect provider for the authorization code grant with PKCE `S256` only,
   for confidential clients only (RFC 9700). No implicit grant, no access token for the ERP
   API, no refresh token, no dynamic client registration. The token response still carries a
   random opaque `access_token`, because RFC 6749 §5.1 requires the field; ERP never stores or
   accepts it.
2. The provider is a small module on `jose`, not `oidc-provider`. It covers only the
   discovery document, JWKS, the token endpoint, the authorize step, and the back-channel
   logout token.
3. The authorize step is an ERP web page (`/me/sso/authorize`) inside the app shell. It reuses the
   existing session bootstrap and login, then calls a self-service API route with the Bearer
   access token. The refresh cookie does not change.
4. ID tokens and logout tokens are signed with `ES256`. The private keys come from the
   environment (`OIDC_SIGNING_KEYS`, a JWK set with `kid`), validated at start by `envalid`.
   The JWKS publishes the current key and the previous key during a rotation.
5. One satellite app is one `IntegrationClient`. It has a separate SSO client secret
   (`IntegrationSsoSecret`, SHA-256 hash, at most 2 active), so the Integration API key and its
   auth path do not change.
6. App access is one static permission key per app in the registry (module `sso`), given to a
   Jabatan. An `is_system` Jabatan passes it, as `requirePerm` does.
7. Sessions end through OIDC Back-Channel Logout 1.0, sent by BullMQ jobs. `sid` binds a
   satellite session to one ERP session (refresh family).

## Addendum 2026-11-17 (satellite permissions, `feature/sso-satellite-permissions`)

8. ERP holds the permission keys of a satellite app that asks for it (DRP first) in its own
   registry module with the prefix `<app>:` from `sso:<app>:access`. The ID token carries
   `app_permissions`, only the keys of the audience's prefix. This replaces the non-goal "ERP does
   not manage the RBAC inside a satellite app" for DRP (user decision, DRP plan Q13). ERP never
   checks a satellite key with `requirePerm` (arch test).
9. ERP offers RP-Initiated Logout 1.0 at `/api/oidc/logout`. The post-logout target must have the
   origin of the client's `sso_launch_url`, so no new column is needed.

Consequence: a new DRP key needs an ERP release first. A change of an account's Jabatan ends its
satellite sessions (BR13), and an edit of a Jabatan's satellite or app-access keys ends the satellite
sessions of its accounts (BR21), so a permission change reaches DRP at once.

## Consequences

- ERP owns a security-critical protocol surface. The abuse cases AB1–AB10 in
  `docs/modules/sso/README.md` become tests.
- ERP is the only login for DRP. When ERP is down, no new DRP session starts (accepted, Q11).
- An `is_system` account reaches every satellite app; the activity log records each login (Q3).
- Signing key rotation is an operator step: add the new key, deploy, wait at least the ID token
  lifetime, remove the old key. The user owns the deploy; the plan writes it as a Rollout note.
- The back-channel logout delivery refuses loopback, link-local, metadata, and multicast addresses
  after DNS resolution at each attempt, and pins the connection to the checked address. A private
  address is allowed only for a host in the operator allowlist `OIDC_BACKCHANNEL_ALLOWED_HOSTS`
  (S21 exception, user decision 2026-11-16).
- If the "End SSO sessions" enqueue fails, the satellite session lasts until its own expiry.
  The error is logged.
- The Integration API (server-to-server) keeps API keys (spec 2026-10-15 D4). The next
  hardening step is a network boundary at the proxy when the production topology is known
  (spec D5, NIST SP 800-207).

## Revisit when

- A satellite app needs to call the ERP API as the user: add access tokens with an audience
  and scopes.
- Bun becomes a supported runtime of a maintained OIDC provider library.
- A satellite app is a public client (SPA or mobile without a server).
- ERP adds MFA or an external identity provider.

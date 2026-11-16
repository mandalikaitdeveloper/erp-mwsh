# SSO — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/me/sso/` and
`packages/shared/src/integration/client/`) and the route files. This file lists endpoints,
permissions, and error cases. It does not copy Zod fields. Error envelope and codes:
`apps/api/docs/ERROR_HANDLING.md`. Decision record: `docs/architecture/0006-erp-oidc-provider.md`.

## Self-service (ERP web, Bearer access token)

Under `apps/api/src/modules/application/me/sso/`: the self-service exception (S01, S05). Each
route acts only for the token's account and has no `requirePerm`. The app access check (BR6,
BR7) runs in the service against the database, not the token claims.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/me/sso/authorize` | Validate an authorize request, check the account and the app access, issue a one-time code, return `redirect_to` (consumer: `/me/sso/authorize`) | self-service | 200 | 401, 403, 422, 429, 503 | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| GET | `/api/app/me/sso/apps` | Apps the account may open: `code`, `name`, `sso_launch_url` (consumer: sidebar group "Aplikasi") | self-service | 200 | 401 | planned (docs/plans/2026-11-16-erp-sso-provider.md) |

## Protocol (satellite server, client secret)

Under `apps/api/src/modules/oidc/`, outside `/api/app/*`, like `modules/integration/`. Issuer:
`OIDC_ISSUER` (for example `https://<erp-host>/api/oidc`). External caller: the DRP server.

| Method | Path | Purpose | Auth | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/oidc/.well-known/openid-configuration` | External caller: DRP server. Discovery document: issuer, endpoints, `S256` only, `code` only, `client_secret_basic`, `ES256`, `backchannel_logout_supported: true`, `backchannel_logout_session_supported: true` (`sid` in every ID and logout token) | none | 200 | – | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| GET | `/api/oidc/jwks` | External caller: DRP server. Public signing keys (current and previous) | none | 200 | – | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| POST | `/api/oidc/token` | External caller: DRP server. Exchange a code + `code_verifier` for an ID token (`grant_type=authorization_code` only) | `client_secret_basic` (client `code` + SSO secret) | 200 | 400, 401, 429 | planned (docs/plans/2026-11-16-erp-sso-provider.md) |

The token endpoint answers in the OAuth error format (RFC 6749 §5.2: `error`,
`error_description`), not the ERP envelope, because satellite apps use standard OIDC libraries.
It sends `Cache-Control: no-store`. It returns no refresh token. RFC 6749 §5.1 requires
`access_token` in every token response, and `openid-client` v6 refuses a response without it, so
the response carries a random opaque `access_token` with `token_type: Bearer`. ERP never stores it
and no route accepts it: there is still no access token for the ERP API (Q4; be security review
2026-11-16, F6).

## Integration client admin (extended)

Existing module `apps/api/src/modules/application/integration-client/`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/integration-clients/:code` | Detail; adds the SSO settings and the SSO secrets (no hash) | `system:integration:read` | 200 | 401, 403, 404 | planned (docs/plans/2026-11-16-erp-sso-provider.md) (extended) |
| PUT | `/api/app/integration-clients/:code/sso` | Set the SSO settings | `system:integration:manage` | 200 | 401, 403, 404, 422 | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| POST | `/api/app/integration-clients/:code/sso/secrets` | Create an SSO secret; the response holds the plain secret once | `system:integration:manage` | 201 | 401, 403, 404, 409, 422 | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| POST | `/api/app/integration-clients/:code/sso/secrets/:prefix/revoke` | Revoke an SSO secret at once | `system:integration:manage` | 200 | 401, 403, 404 | planned (docs/plans/2026-11-16-erp-sso-provider.md) |

## Authorize request parameters

The `/me/sso/authorize` page passes these query parameters to `POST /api/app/me/sso/authorize`
unchanged. Required: `client_id`, `redirect_uri`, `response_type=code`, `scope` containing
`openid`, `state`, `nonce`, `code_challenge`, `code_challenge_method=S256`. Any other
`response_type` or a `plain` method is refused (BR1).

## ID token claims

Protocol: `iss`, `sub` (account id), `aud` (client `code`), `exp` (5 min), `iat`, `nonce`, `sid`.
Profile (BR15): `email`, `name`, `erp_is_system`, `erp_division` (slug), `erp_position` (slug).
Signed with `ES256`; the header names the `kid`.

## Back-channel logout (ERP → satellite)

ERP posts `logout_token` (form field, RFC: OIDC Back-Channel Logout 1.0 §2.5) to
`sso_backchannel_logout_uri`. Claims: `iss`, `aud`, `iat`, `exp` (2 min), `jti`, `sid`, `sub`,
`events` with `http://schemas.openid.net/event/backchannel-logout`. No `nonce`.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 422 | `SSO_INVALID_REQUEST` | Unknown `client_id`, `redirect_uri` not registered by exact match, or a refused parameter (BR1, BR2). The page shows the invalid-request message and never redirects | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| 403 | `SSO_ACCESS_DENIED` | The account's Jabatan lacks the app access key and is not `is_system` (BR6) | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| 403 | `SSO_CLIENT_INACTIVE` | The client is `SUSPENDED` or has SSO off (BR16) | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| 401 | `UNAUTHORIZED` | The account is not `ACTIVE` at the database read (BR3), or the token is invalid | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| 503 | `SSO_UNAVAILABLE` | Redis cannot store the code | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| 400 (token) | `invalid_grant` | Code unknown, used, or expired; `redirect_uri` or `code_verifier` mismatch (BR4) | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| 401 (token) | `invalid_client` | Unknown client, SSO off, client suspended, or wrong or revoked secret (BR9, BR16) | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| 400 (token) | `unsupported_grant_type` | Any grant other than `authorization_code` | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| 409 | `CONFLICT` | A third active SSO secret | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| 422 | `VALIDATION_ERROR` | SSO settings: SSO on without an access key, a key not in the registry module `sso`, a non-HTTPS URI outside development, or more than 5 redirect URIs (AC9b) | planned (docs/plans/2026-11-16-erp-sso-provider.md) |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-16 | Integration client detail response: add SSO settings and SSO secrets | no (additive) | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| 2026-11-16 | New `@erp/shared` module `sso`: authorize request and response, app list item | no (new) | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| 2026-11-16 | Access token claims: add `fid` (ERP session family) for the `sid` binding (D3) | no (server-internal claim) | planned (docs/plans/2026-11-16-erp-sso-provider.md) |

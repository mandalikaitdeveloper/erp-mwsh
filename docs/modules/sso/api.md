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
| POST | `/api/app/me/sso/authorize` | Validate an authorize request, check the account and the app access, issue a one-time code, return `redirect_to` (consumer: `/me/sso/authorize`) | self-service | 200 | 401, 403, 422, 429, 503 | implemented |
| GET | `/api/app/me/sso/apps` | Apps the account may open: `code`, `name`, `sso_launch_url` (consumer: sidebar group "Aplikasi") | self-service | 200 | 401 | implemented |

## Protocol (satellite server, client secret)

Under `apps/api/src/modules/oidc/`, outside `/api/app/*`, like `modules/integration/`. Issuer:
`OIDC_ISSUER` (for example `https://<erp-host>/api/oidc`). External caller: the DRP server.

| Method | Path | Purpose | Auth | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/oidc/.well-known/openid-configuration` | External caller: DRP server. Discovery document: issuer, endpoints, `S256` only, `code` only, `client_secret_basic`, `ES256`, `backchannel_logout_supported: true`, `backchannel_logout_session_supported: true` (`sid` in every ID and logout token) | none | 200 | – | implemented |
| GET | `/api/oidc/jwks` | External caller: DRP server. Public signing keys (current and previous) | none | 200 | – | implemented |
| POST | `/api/oidc/token` | External caller: DRP server. Exchange a code + `code_verifier` for an ID token (`grant_type=authorization_code` only) | `client_secret_basic` (client `code` + SSO secret) | 200 | 400, 401, 429, 503 | implemented |
| GET, POST | `/api/oidc/logout` (GET: query; POST: form body with `id_token_hint`, `post_logout_redirect_uri`, `state`; body limit 8 KiB) | External caller: the user's browser, sent by DRP. RP-Initiated Logout 1.0: check `id_token_hint` as BR20 says (`ES256` + JWKS `kid`, `iss`, `aud` = a known client, `iat` ≤ 24 h, `sid` of that client and `sub`), end the ERP session of its `sid` (revoke `erp_family_id`, which queues the BR13 logout tokens), write the activity log, then 302 to `post_logout_redirect_uri` (with `state`) when its origin equals the origin of the client's `sso_launch_url`; in every other case 302 to the ERP web `/login`; an invalid hint ends nothing and writes only a warn log (BR20) | none (signed `id_token_hint`; rate limit per IP, `OIDC_LOGOUT_RATE_LIMIT_PER_MIN`) | 302 | 302 (never an error page that leaks the reason); 429 over the rate limit; 400 from the global sanitizer for a query value over 2000 characters | implemented |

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
| GET | `/api/app/integration-clients/:code` | Detail; adds the SSO settings and the SSO secrets (no hash) | `system:integration:read` | 200 | 401, 403, 404 | implemented (extended) |
| PUT | `/api/app/integration-clients/:code/sso` | Set the SSO settings | `system:integration:manage` | 200 | 401, 403, 404, 422 | implemented |
| POST | `/api/app/integration-clients/:code/sso/secrets` | Create an SSO secret; the response holds the plain secret once | `system:integration:manage` | 201 | 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/integration-clients/:code/sso/secrets/:prefix/revoke` | Revoke an SSO secret at once | `system:integration:manage` | 200 | 401, 403, 404 | implemented |
| GET | `/api/app/integration-clients/:code/sso/catalog` | The app permission catalog: every key with `description`, `group`, `level`, `depends_on`, `retired_at`, plus `catalog_version` and `catalog_updated_at` (consumer: part "Katalog izin aplikasi", "Unduh katalog") | `system:integration:read` | 200 | 401, 403, 404 | implemented |
| POST | `/api/app/integration-clients/:code/sso/catalog/preview` | Validate a manifest (BR24, BR25) and return the diff against the stored catalog: lists `added`, `retired` (held by a Jabatan), `removed` (held by none, BR26), `revived`, `changed` (old and new values), `unchanged` flag, and the `catalog_version` it compared with. Writes nothing (consumer: Upload katalog izin dialog, step 2) | `system:integration:manage` | 200 | 401, 403, 404, 413, 422 | implemented |
| PUT | `/api/app/integration-clients/:code/sso/catalog` | Apply a manifest: body = the manifest and the `catalog_version` from the preview. Replaces the catalog in one transaction under `RBAC_GRANT` (BR24, BR26, BR28); returns the counts and the new `catalog_version`. An equal manifest returns `unchanged: true` and writes nothing | `system:integration:manage` | 200 | 401, 403, 404, 409, 413, 422 | implemented |

Change 2026-11-20 to `PUT /:code/sso`: the request has no `sso_access_permission` field. When
SSO turns on for a client without an access key, the server sets `sso:<code>:access` (BR6). A
code equal to the first segment of a static ERP key gets 422 on `sso_enabled` (BR23). The
response keeps `sso_access_permission`.

## Manifest file (change 2026-11-20)

The satellite app produces the file from its own registry (A-4). Shape (the Zod schema in
`packages/shared/src/integration/client/` is the source after the contract lock):

```json
{
  "format": 1,
  "app": "ecommerce",
  "permissions": [
    { "key": "ecommerce:order:read", "description": "Lihat order", "group": "Order", "level": "view", "depends_on": [] },
    { "key": "ecommerce:order:refund", "description": "Refund order", "group": "Order", "level": "full", "depends_on": ["ecommerce:order:read"] }
  ]
}
```

Checks (BR24, BR25; one failure refuses the whole file): `format` is `1`; `app` equals the
client code; at most 200 permissions; each `key` has the client's prefix, is at most 100
characters, matches `^<app>(:[a-z0-9_-]+)+$`, is not the access key, and appears once;
`description` 1–100 and `group` 1–50 characters (A-2); `level` is `view`, `manage`, or `full`;
`depends_on` holds at most 20 keys of the same file, without the key itself, and the graph has no
cycle. Access key parsers (`packages/shared/src/rbac/satellite.ts`) accept the full client
code format, underscore included (BR6, review r1 F2). The catalog routes have a body limit of 512 KiB (413 above it). "Unduh katalog" writes
the same shape from the active keys.

## RBAC permission list (extended, change 2026-11-20)

| Method | Path | Change | Permission | Status |
|---|---|---|---|---|
| GET | `/api/app/rbac/permissions` | Hard caps (S22, CODE review be r1): at most 100 clients with an access key and 20000 catalog rows, in a fixed order; a cap that is reached writes one warn log. Additive: every item gets `level` and `depends_on`; static keys keep `module` and `group`. New items: for each integration client with an access key, its access key (`level: view`) and its catalog keys, each with `app` (`code`, `name`) and `retired` (`true` for a retired key). The `drp:*` and `sso:drp:access` items now come from data with the same strings (BR30) | `requireAnyPerm(RBAC_READ_KEYS)` (existing) | implemented |
| PUT | `/api/app/rbac/roles/:id/permissions` | Validation (BR29), read inside the save transaction after `RBAC_GRANT`: a key is valid when it is a static ERP key, an access key of a client, an active catalog key, or a retired catalog key that the Jabatan already holds. Others: 422 `VALIDATION_ERROR`. The delegation rule (#111 BR5) applies to catalog keys as to static keys. BR21 counts any key with the prefix of a client access key, and every access key | `system:role:manage` (existing) | implemented |

## Authorize request parameters

The `/me/sso/authorize` page passes these query parameters to `POST /api/app/me/sso/authorize`
unchanged. Required: `client_id`, `redirect_uri`, `response_type=code`, `scope` containing
`openid`, `state`, `nonce`, `code_challenge`, `code_challenge_method=S256`. Any other
`response_type` or a `plain` method is refused (BR1).

## ID token claims

Protocol: `iss`, `sub` (account id), `aud` (client `code`), `exp` (5 min), `iat`, `nonce`, `sid`.
Profile (BR15): `email`, `name`, `erp_is_system`, `erp_division` (slug), `erp_position` (slug).
Satellite permissions (BR18, implemented; source changed 2026-11-20): `app_permissions`, an
array of the account's Jabatan keys that are active catalog keys of the audience client (a
retired key or a key outside the catalog is left out). The prefix is `<app>:` from the client's access key
`sso:<app>:access` (DRP: `drp:`). An `is_system` account gets its Jabatan keys too, often `[]`;
the satellite applies `erp_is_system` itself.
Signed with `ES256`; the header names the `kid`.

## Back-channel logout (ERP → satellite)

ERP posts `logout_token` (form field, RFC: OIDC Back-Channel Logout 1.0 §2.5) to
`sso_backchannel_logout_uri`. Claims: `iss`, `aud`, `iat`, `exp` (2 min), `jti`, `sid`, `sub`,
`events` with `http://schemas.openid.net/event/backchannel-logout`. No `nonce`.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 422 | `SSO_INVALID_REQUEST` | Unknown `client_id`, `redirect_uri` not registered by exact match, or a refused parameter (BR1, BR2). The page shows the invalid-request message and never redirects | implemented |
| 403 | `SSO_ACCESS_DENIED` | The account's Jabatan lacks the app access key and is not `is_system` (BR6) | implemented |
| 403 | `SSO_CLIENT_INACTIVE` | The client is `SUSPENDED` or has SSO off (BR16) | implemented |
| 401 | `UNAUTHORIZED` | The account is not `ACTIVE` at the database read (BR3), or the token is invalid | implemented |
| 503 (token) | `temporarily_unavailable` | The code-use record cannot be stored; the code stays usable (review be r3 F1) | implemented |
| 503 | `SSO_UNAVAILABLE` | Redis cannot store the code | implemented |
| 400 (token) | `invalid_grant` | Code unknown, used, or expired; `redirect_uri` or `code_verifier` mismatch (BR4) | implemented |
| 401 (token) | `invalid_client` | Unknown client, SSO off, client suspended, or wrong or revoked secret (BR9, BR16) | implemented |
| 400 (token) | `unsupported_grant_type` | Any grant other than `authorization_code` | implemented |
| 409 | `CONFLICT` | A third active SSO secret | implemented |
| 422 | `VALIDATION_ERROR` | SSO settings: a non-HTTPS URI outside development, or more than 5 redirect URIs (AC9b); since 2026-11-20 also a client code that equals a static ERP key prefix (BR23, AC37) | implemented |
| 422 | `VALIDATION_ERROR` | Catalog preview or apply: a manifest check fails; `details` lists each key and its reason (BR24, BR25; AC39, AC40, AC42); or the stored catalog would exceed 1000 rows, and `details` lists the retired keys that Jabatan still hold (BR25, AC56) | implemented |
| 409 | `CONFLICT` | Catalog apply: `catalog_version` differs from the stored one (another upload ran after the preview) (BR28, AC48) | implemented |
| 413 | `PAYLOAD_TOO_LARGE` | Catalog preview or apply: body over 512 KiB (AB16) | implemented |
| 404 | `NOT_FOUND` | Catalog routes: unknown client, or a client without an access key (A-1) | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-16 | Integration client detail response: add SSO settings and SSO secrets | no (additive) | implemented |
| 2026-11-16 | New `@erp/shared` module `sso`: authorize request and response, app list item | no (new) | implemented |
| 2026-11-17 | ID token: add `app_permissions` (BR18); discovery: add `end_session_endpoint` and `app_permissions` to `claims_supported`; new `GET /api/oidc/logout` (BR20); registry: new module `drp` with 4 keys | no (additive) | `docs/plans/2026-11-17-sso-satellite-permissions.md` |
| 2026-11-20 | `PUT /:code/sso` request: remove `sso_access_permission` (the server sets it). Breaking for the request; the only caller is ERP web, changed in the same release. New catalog routes. `GET /rbac/permissions`: additive fields and items. The static registry loses `sso:drp:access` and `drp:*`; the strings stay in data, so the ID token claim keeps its values | request field removal only (single in-repo consumer) | `docs/plans/2026-11-20-sso-multi-app.md` |
| 2026-11-16 | Access token claims: add `fid` (ERP session family) for the `sid` binding (D3) | no (server-internal claim) | implemented |

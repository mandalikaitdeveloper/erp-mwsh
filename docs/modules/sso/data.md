# SSO — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type.

## Model

```mermaid
erDiagram
    INTEGRATION_CLIENT ||--o{ INTEGRATION_SSO_SECRET : "authenticates with"
    INTEGRATION_CLIENT ||--o{ SSO_SESSION : "has"
    INTEGRATION_CLIENT {
        string code UK "client_id"
        boolean sso_enabled
        string sso_access_permission "registry key, module sso"
        string_array sso_redirect_uris
        string sso_backchannel_logout_uri
        string sso_launch_url
    }
    INTEGRATION_SSO_SECRET {
        string id PK
        string client_id FK
        string secret_prefix UK
        string secret_hash UK "SHA-256"
        string label
        datetime revoked_at
        datetime last_used_at
    }
    SSO_SESSION {
        string id PK
        string sid UK "random, sent to the app"
        string client_id FK
        string subject "account id, no FK"
        string erp_family_id "RefreshToken.family_id"
        datetime created_at
        datetime ended_at
        string logout_status
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `IntegrationClient` (`integration_clients`), extended | One satellite app = one client (Q10). New SSO columns; `sso_redirect_uris` empty when SSO is off | existing `code` unique | existing | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| `IntegrationSsoSecret` (`integration_sso_secrets`) | Client secret for the token endpoint (D2), separate from `IntegrationApiKey` so the Integration API auth does not change (BR10) | `secret_prefix` unique, `secret_hash` unique; FK `client_id` `onDelete: Restrict` | `@@index([client_id, revoked_at])` | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| `SsoSession` (`sso_sessions`) | One row per ID token issued, to find the sessions to end on logout and revocation (BR13) | `sid` unique; FK `client_id` `onDelete: Restrict`; `subject` = account id without a FK, so an account hard delete cannot remove a row whose logout is still pending | `@@index([client_id])` (D02), `@@index([erp_family_id, ended_at])`, `@@index([subject, ended_at])`, `@@index([ended_at])` | planned (docs/plans/2026-11-16-erp-sso-provider.md) |

Not in Postgres: the authorization code. It lives in Redis under a hash of the code, with a
60 s TTL, and is read once with `GETDEL` (BR4, atomic single use). Signing keys live in the
environment (ADR 0006).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `SsoLogoutStatus` | `SSO_LOGOUT_STATUS` in `packages/shared/src/enums.ts` | `NONE`, `PENDING`, `SENT`, `FAILED` | planned (docs/plans/2026-11-16-erp-sso-provider.md) |

`NONE` = session live. `bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `IntegrationClient` SSO columns | `id`, `code` | Each SSO column depends on the client only. `sso_redirect_uris` is a Postgres array: the URIs are matched as a set and never queried alone, like the existing `scopes` column | BCNF |
| `IntegrationSsoSecret` (`integration_sso_secrets`) | `id`, `secret_prefix`, `secret_hash` | Every column depends on the secret; the client name is not copied | BCNF |
| `SsoSession` (`sso_sessions`) | `id`, `sid` | `erp_family_id` is a stored link to the ERP session, not a derived value; the refresh rows rotate and may be deleted, so a FK to one `RefreshToken` row is not possible. `subject` is the account id, kept without a FK for the same reason: the logout token needs it after the account is gone | BCNF |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `IntegrationApiKey` (`apps/api/prisma/schema.prisma`, model `IntegrationApiKey`) | changed: copied shape for `IntegrationSsoSecret` (prefix, SHA-256 hash, label, revoke, last use) without `expires_at` and `last_used_ip` | Same secret practice (spec D11, D12); the SSO secret has no expiry in this change (YAGNI) |
| `RefreshToken.family_id` | kept as the ERP session id for `sid` (D3) | It stays the same across refresh rotation |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `IntegrationClient` | never deleted (existing); `SUSPENDED` stops SSO (BR16) | – | existing rule |
| `IntegrationSsoSecret` | revoke (`revoked_at`), never deleted | kept for audit | same as API keys |
| `SsoSession` | hard delete of rows ended more than 30 days ago, by a daily repeatable job | 30 days after `ended_at` | the row only routes logout; the activity log keeps the login history (BR8) |
| `Account` hard delete (existing) | `SsoSession` rows stay (no FK); the 30-day cleanup removes them | 30 days after `ended_at` | the account is `SUSPENDED` first, and its end-session job may still run after the delete (review F2) |

## Data rules

- At most 2 active (`revoked_at` null) `IntegrationSsoSecret` rows per client: checked in the
  service inside a transaction with a row lock on the client, like the API key cap.
- `sso_enabled = true` needs `sso_access_permission` set and at least one redirect URI: service
  validation (422) plus a CHECK constraint in the migration SQL.
- `SsoSession.ended_at` is set once; a second end is a no-op (`updateMany` with `ended_at: null`
  in the `where`).

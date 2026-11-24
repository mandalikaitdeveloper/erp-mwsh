# SSO — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type.

## Model

```mermaid
erDiagram
    INTEGRATION_CLIENT ||--o{ INTEGRATION_SSO_SECRET : "authenticates with"
    INTEGRATION_CLIENT ||--o{ SSO_SESSION : "has"
    INTEGRATION_CLIENT ||--o{ INTEGRATION_SSO_PERMISSION : "catalog (2026-11-20)"
    INTEGRATION_SSO_PERMISSION {
        string id PK
        string client_id FK
        string key UK "<app>:..."
        string description
        string group_label
        string level "view | manage | full"
        string_array depends_on "keys of the same client"
        datetime retired_at "null = active"
    }
    INTEGRATION_CLIENT {
        string code UK "client_id"
        boolean sso_enabled
        string sso_access_permission "sso:<code>:access, set once (2026-11-20)"
        int sso_catalog_version "2026-11-20"
        datetime sso_catalog_updated_at "2026-11-20"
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
| `IntegrationClient` (`integration_clients`), extended | One satellite app = one client (Q10). New SSO columns; `sso_redirect_uris` empty when SSO is off | existing `code` unique | existing | implemented |
| `IntegrationSsoSecret` (`integration_sso_secrets`) | Client secret for the token endpoint (D2), separate from `IntegrationApiKey` so the Integration API auth does not change (BR10) | `secret_prefix` unique, `secret_hash` unique; FK `client_id` `onDelete: Restrict` | `@@index([client_id, revoked_at])` | implemented |
| `IntegrationSsoPermission` (`integration_sso_permissions`), new 2026-11-20 | One key of the app permission catalog of one client (BR22). Changed only by a catalog apply (BR24): retired while a Jabatan holds it, deleted when none does (BR26, Q35) | `key` unique; FK `client_id` `onDelete: Restrict`; CHECK `level IN ('view','manage','full')`; the prefix and `depends_on` rules are service checks (BR24) | `@@index([client_id, retired_at])` | implemented |
| `IntegrationClient`, extended 2026-11-20 | `sso_catalog_version` (integer, starts at 0, +1 on each apply that changes the catalog) and `sso_catalog_updated_at`: the preview and apply version check (BR28). `sso_access_permission` becomes server-set (BR6) | existing CHECK stays; `sso_access_permission` unique when not null (one app per access key) | existing | implemented |
| `SsoSession` (`sso_sessions`) | One row per ID token issued, to find the sessions to end on logout and revocation (BR13) | `sid` unique; FK `client_id` `onDelete: Restrict`; `subject` = account id without a FK, so an account hard delete cannot remove a row whose logout is still pending | `@@index([client_id])` (D02), `@@index([erp_family_id, ended_at])`, `@@index([subject, ended_at])`, `@@index([ended_at])` | implemented |

Not in Postgres: the authorization code. It lives in Redis under a hash of the code, with a
60 s TTL, and is consumed once by one Lua script (`GET` the code, `SET` a used-code marker with the account and `sid`, then `DEL` the code) (BR4, atomic single use; review r3 F1). Signing keys live in the
environment (ADR 0006).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `SsoLogoutStatus` | `SSO_LOGOUT_STATUS` in `packages/shared/src/enums.ts` | `NONE`, `PENDING`, `SENT`, `FAILED` | implemented |

`NONE` = session live. `bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `IntegrationClient` SSO columns | `id`, `code` | Each SSO column depends on the client only. `sso_redirect_uris` is a Postgres array: the URIs are matched as a set and never queried alone, like the existing `scopes` column | BCNF |
| `IntegrationSsoSecret` (`integration_sso_secrets`) | `id`, `secret_prefix`, `secret_hash` | Every column depends on the secret; the client name is not copied | BCNF |
| `IntegrationSsoPermission` (`integration_sso_permissions`) | `id`, `key` | Each column depends on the key. The client name is not copied. `depends_on` is an array of keys that is always read and written as a whole with its row, like `IntegrationClient.scopes`; a key is not unique without its prefix, so the array holds full keys | BCNF |
| `SsoSession` (`sso_sessions`) | `id`, `sid` | `erp_family_id` is a stored link to the ERP session, not a derived value; the refresh rows rotate and may be deleted, so a FK to one `RefreshToken` row is not possible. `subject` is the account id, kept without a FK for the same reason: the logout token needs it after the account is gone | BCNF |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `IntegrationApiKey` (`apps/api/prisma/schema.prisma`, model `IntegrationApiKey`) | changed: copied shape for `IntegrationSsoSecret` (prefix, SHA-256 hash, label, revoke, last use) without `expires_at` and `last_used_ip` | Same secret practice (spec D11, D12); the SSO secret has no expiry in this change (YAGNI) |
| `RefreshToken.family_id` | kept as the ERP session id for `sid` (D3) | It stays the same across refresh rotation |
| Static registry entries (`packages/shared/src/rbac/permissions.ts` `CATALOG`, `permission-levels.ts`, `permission-dependencies.ts`) | changed: same fields (key, description, group, level, dependencies) as one row per key, scoped to a client (2026-11-20) | The editor and the level control work the same for a catalog key and a static key |
| `Role.permissions` (`String[]`) | kept unchanged; catalog keys stay strings in it, no FK | A retired key must stay in the Jabatan (BR26); the migration changes no row (BR30) |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `IntegrationClient` | never deleted (existing); `SUSPENDED` stops SSO (BR16) | – | existing rule |
| `IntegrationSsoSecret` | revoke (`revoked_at`), never deleted | kept for audit | same as API keys |
| `IntegrationSsoPermission` | an apply that does not list the key sets `retired_at` when a Jabatan holds it, else hard-deletes the row; an apply also hard-deletes every retired row that no Jabatan holds any more; an apply that lists a retired key clears `retired_at` (BR26, Q35) | retired rows while held; the activity log row of the apply records the removed count | the stored set stays bounded: 200 active keys plus retired keys that a Jabatan still holds (review r1 F4) |
| `SsoSession` | hard delete of rows ended more than 30 days ago, by a daily repeatable job; a session of an expired ERP session gets `ended_at` from the reconciler first (BR31, implemented) | 30 days after `ended_at` | the row only routes logout; the activity log keeps the login history (BR8) |
| `Account` hard delete (existing) | `SsoSession` rows stay (no FK); the 30-day cleanup removes them | 30 days after `ended_at` | the account is `SUSPENDED` first, and its end-session job may still run after the delete (review F2) |

## Data rules

- At most 2 active (`revoked_at` null) `IntegrationSsoSecret` rows per client: checked in the
  service inside a transaction with a row lock on the client, like the API key cap.
- `sso_enabled = true` needs `sso_access_permission` set and at least one redirect URI: service
  validation (422) plus a CHECK constraint in the migration SQL.
- Catalog apply (BR28): one transaction takes `RBAC_GRANT` (`apps/api/src/lib/rbac/locks.ts`, the
  same lock as the Jabatan save), then a row lock on the client, compares
  `sso_catalog_version` with the request (409 when it differs), reads which absent keys a
  Jabatan holds (one query over `roles.permissions`, no query per key), writes every key change,
  and increments the version. An equal manifest writes nothing.
- DRP seed (BR30): one data migration inserts the 8 `drp:*` rows for each client whose
  `sso_access_permission` is `sso:drp:access`, with the values of the static registry at the
  release commit. It changes no `roles` row. It runs after the table migration. Rollout: the
  production database keeps its data; only `migrate deploy` runs there.
- `sso_access_permission` is set once (BR6): the service writes it only when it is null.
- The unique index on `sso_access_permission` and the DRP seed need at most one client with
  `sso:drp:access` (A-8). The migration stops with an error when two clients hold it. Rollout
  check before deploy: `SELECT code FROM integration_clients WHERE sso_access_permission = 'sso:drp:access'`.
  Test fixtures that create several clients with `sso:drp:access` (`apps/api/src/test/oidc/oidc.fixture.ts:25`,
  `token.test.ts:193,206`) change with it (L137).
- `SsoSession.ended_at` is set once; a second end is a no-op (`updateMany` with `ended_at: null`
  in the `where`).

## SSO revocation state (change 2026-11-24, implemented (`docs/plans/2026-11-24-auth-credential-hardening.md`))

ADR 0010. Discovery rules BR6, BR6a, and BR6b are in the plan.

| Prisma model (table) | Change | Constraints | Index | Status |
|---|---|---|---|---|
| `Role` (`roles`) | New nullable column `sso_revoked_at` (timestamp with time zone, millisecond precision) | No default. The value only grows: `BEFORE UPDATE` trigger with `GREATEST(OLD, NEW)` (D13) | None: the reconciler reaches it by primary key through `accounts.role_id` | implemented |
| `Account` (`accounts`) | `sessions_revoked_at` (`docs/modules/auth/data.md`) | | | implemented |

Data rules:

- A Jabatan edit writes `sso_revoked_at` in its save transaction, after `RBAC_GRANT`. It writes only when the edit
  adds or removes a satellite key or an `sso:*:access` key (the BR21 rule, `role.service.ts:36-49`). The time is
  `clock_timestamp()` of Postgres, read after the lock. `SsoSession.created_at` is `now()` of the same Postgres,
  so both sides use one clock. The value is later than the `created_at` of every session whose exchange read the
  old keys.
- The reconciler reads one statement per batch:
  1. It reads the open sessions (`ended_at` null, existing `@@index([ended_at])`).
  2. It left-joins `accounts` by `subject` and `roles` by `role_id`.
  3. It keeps a session when at least one cause holds:
     - its `created_at` is at or before `accounts.sessions_revoked_at`;
     - no `accounts` row matches its `subject` (hard delete; `SsoSession.subject` has no foreign key);
     - its `created_at` is at or before `roles.sso_revoked_at`;
     - its family has at least one refresh row and no row with `revoked_at` null (existing
       `refresh_tokens(family_id)` index);
     - its family has no row with `revoked_at` null and `expires_at` in the future: the ERP session ended
       by expiry, or the refresh cleanup deleted every row (BR31, implemented (`docs/plans/2026-11-24-data-retention.md`)).
       This cause covers the previous one; the statement keeps one `NOT EXISTS` over `refresh_tokens(family_id)`.
  4. It returns at most 1,000 `sid` values. One run reads at most 10 batches (plan BR6b).
- Redelivery (plan BR6c): a second statement reads at most 1,000 sessions with `logout_status` `PENDING`,
  `ended_at` older than 10 minutes, and `logout_attempted_at` null or older than 10 minutes. It adds one
  back-channel job per `sid` through `enqueueBackchannelLogout` (job id `sid-<sid>`, the same id as the fast path). BullMQ ignores an add when a job with that id still exists, so a
  delivery in progress is not doubled.
- Scope (plan BR6d): the causes cover revocations committed after the deploy. A Jabatan edit before the deploy
  whose end job was lost has no stored time and is not recovered.
- An expired family (no row with `revoked_at` null and `expires_at` in the future) ends its sessions, also when
  the refresh cleanup deleted every row (BR31, implemented (`docs/plans/2026-11-24-data-retention.md`)). Before this
  change, such a family kept its sessions open for ever.
- The end update stays `updateMany` with `ended_at: null` in the `where`. A second end is a no-op.
- The plan records the `EXPLAIN (ANALYZE, BUFFERS)` of the reconciler statement on the test database seeded with
  10,000 open sessions.
- Migration: one additive column on `roles` and one on `accounts`, in one migration. It has no backfill and
  preserves the data.

# Auth — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type. Global ERD: `apps/api/docs/DATABASE.md`.

The refresh token retention change adds no model, no column, no index, and no migration. The
existing `@@index([expires_at])` serves the delete query.

## Model

```mermaid
erDiagram
    ACCOUNT ||--o{ REFRESH_TOKEN : "has sessions"
    REFRESH_TOKEN {
        string id PK
        string jti UK
        string family_id
        string account_id FK
        datetime expires_at
        datetime revoked_at
        string replaced_by_id
        string user_agent
        string ip
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `RefreshToken` (`refresh_tokens`) | One row per issued refresh token. Rows of one login share `family_id`; a rotation links the old row to the new row through `replaced_by_id` | `jti` unique; `account_id` foreign key with `onDelete: Cascade`; `replaced_by_id` has no foreign key | `account_id`, `family_id`, `expires_at` | implemented |

## Normalization

No new model. `RefreshToken` is unchanged.

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `RefreshToken` | Status (`revoked_at`) while the token can still be presented; hard delete after the retention period | Hard delete when `expires_at` is earlier than the run time minus `REFRESH_TOKEN_RETENTION_DAYS` (default 30 days), by the job in [flow.md](flow.md#jobs-and-cross-module-calls). No archive | Reuse detection needs the row until the token expires (README BR2). After that, auth never reads the row, and UU 27/2022 Article 9(h) asks to delete personal data (IP, user agent) after its retention period. The activity log is the login history without IP and user agent (README → Codebase findings) |

## Data rules

- No row is deleted while `expires_at` is at or after the cutoff, whatever its `revoked_at` and
  `replaced_by_id` (README BR1, BR2). The service enforces it; the database has no rule for it.
- A delete does not break a reference: `replaced_by_id` and `SsoSession.erp_family_id` are plain
  columns without a foreign key (`schema.prisma:279`, `schema.prisma:2212`). A kept row can point
  through `replaced_by_id` to a deleted row only after `REFRESH_TOKEN_TTL_SEC` was lowered, so that
  the newer row expired first. The kept row is then expired too, and auth reads `replaced_by_id`
  only on a row that has not expired (`auth.service.ts:174-193`, `auth.service.ts:296-302`).
- `REFRESH_TOKEN_RETENTION_DAYS` is a positive whole number (README BR3), validated in
  `apps/api/src/config/env.ts` like `STOCK_ATTACHMENT_RETENTION_DAYS`. Status: implemented.

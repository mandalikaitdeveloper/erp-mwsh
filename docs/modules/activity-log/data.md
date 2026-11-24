# Activity log — data

Schema source: `apps/api/prisma/schema.prisma` → `LoggingActivity` (`logging_activities`), enum `LogActivities`.
No migration in this change.

## Model

| Prisma model (table) | Purpose | Index | Status |
|---|---|---|---|
| `LoggingActivity` (`logging_activities`) | One append-only row per mutation: `email`, `activity`, `description`, `created_at` | `[created_at]` (serves the retention delete), `[email, activity]`, `[activity, created_at]` | implemented |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason | Status |
|---|---|---|---|---|
| `LoggingActivity` | Hard delete of rows with `created_at` older than 365 days, by the daily job, in batches of 1000 by `id` | 365 days rolling | User decision 2026-11-24; UU PDP Pasal 43(1)(a); PCI DSS 10.5.1 (12 months) | planned |
| `LoggingActivity` | Manual clean: hard delete of rows older than N days, N >= 365 | – | BR5 | implemented; limit planned |
| `LoggingActivity` | Full truncate twice a year (`TRUNCATE ... RESTART IDENTITY`) | – | Broke the audit trail | removed (planned) |

## Data rules

- Each batch reads at most 1000 `id` values with `created_at < cutoff`, then deletes
  `where id in (...) and created_at < cutoff`. The guard repeats in the delete (pattern of
  `auth/cleanup/cleanup.service.ts:11-25`).
- The cutoff is computed once per run: `now − 365 days`. A row written during the run is newer than the cutoff.
- The `id` sequence is never reset. A gap in `id` shows deleted rows.

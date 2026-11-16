# Auth — Flows

The login, refresh, and logout flows are described in the legacy docs (`apps/api/docs/auth/`,
`apps/api/docs/AUTH.md`). The refresh token retention change does not alter them (README BR8).
This file holds the row lifecycle and the cleanup job.

## Status lifecycle

The lifecycle of one `RefreshToken` row. Only `expires_at` decides the delete (README BR1, BR2).

```mermaid
stateDiagram-v2
    [*] --> live: login or rotation creates the row
    live --> rotated: refresh (replaced_by_id set, revoked_at set)
    live --> revoked: logout, reuse detection, suspend, role change, password reset
    rotated --> revoked: reuse detection revokes the family
    live --> expired: expires_at passes
    rotated --> expired: expires_at passes
    revoked --> expired: expires_at passes
    expired --> deleted: cleanup job, after expires_at + REFRESH_TOKEN_RETENTION_DAYS
    deleted --> [*]
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| expired → deleted | System (cleanup job) | `expires_at` earlier than the run time minus `REFRESH_TOKEN_RETENTION_DAYS` days; the run holds the cleanup lock | Worker log entry with the deleted count (README BR7); no activity log entry | implemented |

The other transitions exist today and do not change.

## Main flow

```mermaid
sequenceDiagram
    participant S as BullMQ scheduler
    participant W as worker process
    participant R as Redis
    participant D as Postgres
    S->>W: repeatable job, daily 04:00 Asia/Jakarta
    W->>W: parse the empty payload (J06)
    W->>R: SET lock token NX EX
    alt lock held by another run
        W-->>S: deleted 0, batches 0, skipped
    else lock taken
        W->>W: cutoff = run time minus REFRESH_TOKEN_RETENTION_DAYS
        loop until a batch is smaller than 1,000
            W->>D: find at most 1,000 ids with expires_at before the cutoff
            W->>D: delete those ids, guarded again by expires_at before the cutoff
        end
        W->>R: release the lock only when it still holds this run's token (finally)
        W-->>S: deleted n, batches b, not skipped (worker log)
    end
```

The cutoff is computed once per run, so every batch uses the same cutoff. The second
`expires_at` guard on the delete keeps the rule true even when a row changed between the two
statements.

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| Refresh token cleanup | `REFRESH_TOKEN_CLEANUP` (new, repeatable daily at 04:00, `tz: Asia/Jakarta`) | cron (README BR4) | fixed `jobId` `refresh-token-cleanup-cron` (J03, J09); Redis `SET NX` lock `refresh-token:cleanup:lock` with a per-run token and a TTL, released in `finally` (README BR5); the worker sets the BullMQ `lockDuration` to 600 s and `concurrency` 1 | 3 attempts, exponential backoff; a retry is safe because a delete of an already deleted row is a no-op | implemented |

No cross-module call. The job reads and deletes only `refresh_tokens`. The producer, the
processor, and the service stay in the auth module and the shared queue location (ADR 0003,
A02). The plan names the exact files.

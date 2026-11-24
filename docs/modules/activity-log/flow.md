# Activity log — flows

## Jobs

Queue: `QUEUES.ACTIVITY_LOG` (`activity-log-cleanup`), worker in `src/worker.ts`, processor
`src/queues/activity-log.processor.ts`.

| Job name | Trigger | Payload | Lock | Effect | Status |
|---|---|---|---|---|---|
| `clean` | `POST /clean` (manual) | `mode: "olderThan"`, `days >= 365`, `actorEmail`, optional `actAsActorEmail` (J04) | the controller takes `activity-log:clean:lock` (job id as token), the processor renews and releases it | deletes rows older than `days`, one `CLEAN` row by the actor | implemented; `mode: "all"` removed (planned) |
| `retention` | repeatable, `0 3 * * *`, `tz: "Asia/Jakarta"`, `jobId: "activity-log-retention-cron"` (J09) | empty | the processor takes `activity-log:clean:lock` with `SET NX`; a held lock → skipped | deletes rows older than 365 days in batches; one `CLEAN` row by `system@system.local` only when deleted > 0 | planned |
| `wipe` | repeatable `0 3 1 1,7 *` | empty | none | truncated the table | removed (planned) |

`attempts: 3` with exponential backoff and `removeOnComplete` / `removeOnFail` limits follow
`bootstrapRefreshTokenCleanup` (`auth/cleanup/cleanup.queue.ts:20-29`).

## Daily retention run

```mermaid
sequenceDiagram
    participant S as BullMQ scheduler
    participant W as worker (activity-log processor)
    participant R as Redis
    participant D as Postgres
    S->>W: job retention, 03:00 WIB
    W->>R: SET activity-log:clean:lock token NX EX 600
    alt lock held (manual clean runs)
        W-->>S: skipped
    else lock taken
        loop until a batch is smaller than 1000
            W->>D: select up to 1000 id where created_at < cutoff
            W->>D: delete where id in batch and created_at < cutoff
        end
        opt deleted > 0
            W->>D: one CLEAN row by system@system.local
        end
        W->>R: release the lock when it holds this token (finally)
    end
```

## Worker bootstrap

1. Read the repeatable entries of the queue (`getRepeatableJobs`).
2. Remove every entry with the name `wipe` by its key (`removeRepeatableByKey`). This also removes
   its next delayed job (proved by AC6; see ADR 0011).
3. Add the `retention` repeatable job.

The processor refuses an unknown job name, `wipe` included (AC7). A stale delayed `wipe` job
therefore fails and deletes nothing.

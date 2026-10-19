# Schedules — Repeatable Jobs in the Worker (J09)

All timetable work runs as BullMQ repeatable jobs. The worker process adds them at start with a
bootstrap function; BullMQ stores the repeat definition in Redis and creates one job per tick.

| Schedule | Queue | Cron (min hour day month weekday), `tz` | Work |
|---|---|---|---|
| `fx-rate-refresh-cron` | `QUEUES.FX_RATE` | `15 8 * * 1-5`, Asia/Jakarta | Refresh exchange rates from Bank Indonesia (`master/exchange-rate`); a one-off `refresh-bootstrap` job when the table is empty |
| `activity-log-cleanup-cron` | `QUEUES.ACTIVITY_LOG` | `0 3 1 1,7 *`, Asia/Jakarta | Wipe the activity log on 1 January and 1 July (job name `wipe`) |

## Pattern

```ts
// src/queues/exchange-rate.processor.ts
export async function bootstrapExchangeRate(): Promise<void> {
    const queue = new Queue(QUEUES.FX_RATE, { connection: bullConnection });
    await queue.add("refresh", {}, {
        repeat: { pattern: "15 8 * * 1-5", tz: "Asia/Jakarta" },
        jobId: "fx-rate-refresh-cron",
    });
}

// src/worker.ts
registerQueue(QUEUES.FX_RATE, exchangeRateProcessor);
bootstrapExchangeRate().catch((error: unknown) => logger.error("Exchange rate bootstrap failed", { error: … }));
```

Rules for scheduled work:
- A fixed `jobId` and the same `repeat` options make the schedule exist once, even when several
  worker processes run the bootstrap. Changing the pattern creates a new repeat key: remove the old
  one in the same change (`queue.removeRepeatable` or the job scheduler API of the BullMQ version
  in `package.json`).
- Always set `tz`. Business times are `Asia/Jakarta`; write the local time in a comment.
- Idempotent (J03): a restart near a tick can repeat it.
- Batched: each run processes bounded batches, so one run never overlaps the next for long.
- One summary log line per run: counts and duration.
- Bootstrap errors are logged, not fatal: the worker still serves the other queues.

## Manual triggers

A user-triggered variant of a scheduled job (activity-log clean with a filter) is a normal job
with its own name on the same queue, a Redis lock with a token (`acquireCleanLock(token)` /
`releaseCleanLock(token)` with a compare-and-delete Lua script), and a lock refresh while it runs.
Release the lock in the worker's `completed` and `failed` handlers.

## Tests

- The processor function gets a test with a fake job (`{ id, name, data }`) against the test
  database (`src/test/activity-log/`).
- The bootstrap is not tested by adding real repeat keys in the shared Redis index; `flushRedis()`
  would remove them anyway.

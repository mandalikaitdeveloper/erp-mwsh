# Forecast Run Async Design

## Goal

Move Forecast Run execution out of the synchronous HTTP request lifecycle into a dedicated BullMQ pipeline under `forecast/run/`, so large global runs cannot commit after the 60-second HTTP timeout without an observable job lifecycle.

## Architecture

`POST /api/app/forecast/run` validates the request, enqueues a BullMQ job, and returns `202` with a `jobId`. The worker in `forecast/run/queue/run.worker.ts` calls the existing `forecastService.run()` business logic and records the activity log after successful completion. `GET /api/app/forecast/run/:jobId` exposes BullMQ state, progress, result, and failure information.

The existing `forecast.service.ts` remains the database-owning business
orchestrator and calls the pure statistical engine in `forecast.engine.ts`.
Queue orchestration is isolated in `forecast/run/`; it does not duplicate
forecast calculations or database writes.

Global execution is chunk-atomic, not whole-run atomic. The service persists
sorted eligible FGs in independent transactions of 500 FGs. If a later chunk
fails, earlier chunks remain committed and the BullMQ job is marked failed.

## Folder Contract

```text
apps/api/src/modules/application/forecast/run/
├── run.schema.ts
├── run.service.ts
├── run.controller.ts
├── run.route.ts
└── queue/
    ├── run.queue.ts
    └── run.worker.ts
```

`run.queue.ts` owns queue creation and enqueue options. `run.service.ts` owns enqueue and status lookup. `run.controller.ts` owns HTTP adaptation. `run.route.ts` owns validation and permission registration. `run.worker.ts` owns BullMQ processing and activity logging.

Public enqueue/status schemas live in
`packages/shared/src/forecast/forecast.schema.ts`. `run.schema.ts` owns only the
internal job payload and aliases the completed run-result schema.

## API Contract

### Enqueue

`POST /api/app/forecast/run` returns `202`:

```json
{
  "status": "success",
  "data": { "jobId": "...", "state": "queued" }
}
```

Targeted runs use random job IDs. Global runs use a stable BullMQ ID plus a
Redis `NX` lock. A lock conflict, or an existing `waiting`, `active`, `delayed`,
or `prioritized` job, returns `409 Conflict`. Completed/failed stable-ID jobs
are removed before a later global enqueue. Queue retention remains one hour.

### Status

`GET /api/app/forecast/run/:jobId` returns `200` with:

```ts
{
  jobId: string;
  state: "queued" | "active" | "completed" | "failed";
  progress: { processed_fg_count: number; processed_record_count: number };
  result?: ResponseForecastRunDTO;
  error?: string;
}
```

Missing jobs return `404`. A job is visible only to the `actorEmail` stored in
its payload; wrong-owner access returns the same `404`. BullMQ states other
than `active`, `completed`, or `failed` normalize to `queued`. Failed jobs
return a generic safe error string. The response never exposes internal IDs.

## Worker Lifecycle

The worker receives the validated Forecast request plus `actorEmail`, calls
`forecastService.run()`, and publishes final progress only after complete
service success. It returns `ResponseForecastRunDTO` and writes a fail-safe
`CREATE` activity log. Audit insertion failure does not roll back a successful
run. Processing failures are rethrown so BullMQ records failure; the public
status still returns only the safe message.

The worker is registered from `apps/api/src/worker.ts` with concurrency 1,
180-second lock duration, three attempts, and exponential backoff starting at
five seconds. The global Redis lock remains during retry and clears on success
or final failure. The API process never executes Forecast calculations inline.

## Frontend Behavior

The Forecast run mutation consumes the `202` enqueue response and stores the
job ID. A status query polls every 1.5 seconds while the state is `queued` or
`active`, then clears the tracked job at a terminal state. The current dialog
closes after enqueue. Completion-driven Forecast invalidation/result
notification and failed-job propagation to `errorAtom` are not implemented;
they must not be claimed as current behavior.

## Duplicate and Failure Semantics

- A second global run while the first is queued or active returns `409`.
- A targeted run has an independent UUID and may coexist with a global run.
- Queue failure is observable through the status endpoint and does not create a success activity log.
- A failed global job may already have committed earlier 500-FG chunks. A retry
  reruns the operation through guarded upserts; it does not roll back prior
  chunks.
- HTTP client disconnect or timeout does not cancel a queued/active worker job; the job lifecycle is explicit and observable instead of silently detached from the request.

## Testing

- Backend route tests assert `202` enqueue, `404` unknown job, and status schema.
- Queue/service tests assert stable global locking, concurrent enqueue
  exclusion, actor-owned status, and unknown-job behavior.
- Worker tests assert delegation, final progress, activity logging, failure
  propagation, and global-lock retention during retry.
- Existing Forecast service tests continue to exercise `forecastService.run()` directly against the real test DB.
- Service tests assert 505-FG chunking and partial persistence when a later
  chunk fails.
- Frontend tests assert enqueue/status transport and tracked job state. They do
  not yet prove completion invalidation or failed-job atom behavior.

Verification captured on 2026-07-30: full backend 1522 passed, full frontend
609 passed, Forecast backend targeted 175 passed, and shared Forecast schema 37
passed. Backend/frontend typecheck and checks also passed.

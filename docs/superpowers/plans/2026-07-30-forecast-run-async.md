# Forecast Run Async Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run Forecast through a dedicated BullMQ pipeline so HTTP request timeout and database transaction lifetime are independent.

**Architecture:** Add `forecast/run/` for queue orchestration, status lookup,
HTTP handlers, and worker processing. Keep `forecast.service.ts` as the
database-owning business orchestrator and `forecast.engine.ts` as the pure
statistical engine. The API enqueues and polls; `apps/api/src/worker.ts`
executes jobs.

**Tech Stack:** Hono, Zod shared schemas, BullMQ, Redis, Prisma, Bun, TanStack Query, React.

> **Execution reconciliation (2026-07-30):** Tasks 1-4 are implemented. Task
> 5 is partial: enqueue and status polling exist, but completion invalidation,
> result notification, failure atom handling, and full-lifecycle pending dialog
> do not. The notes below record the final state and supersede conflicting
> checkbox wording.

---

### Task 1: Add shared async run contracts

**Files:**
- Modify: `packages/shared/src/forecast/forecast.schema.ts`
- Test: `packages/shared/src/forecast/forecast.schema.test.ts` or the existing Forecast shared-schema test location

- [ ] Add schemas and inferred types for enqueue and status responses. Normalize BullMQ `waiting` to public `queued`; do not expose database IDs.
- [ ] Add tests for valid `queued`, `active`, `completed`, and `failed` payloads and reject invalid state values.
- [ ] Run `bun test` for the shared Forecast schema test.

### Task 2: Add Forecast Run queue and orchestration service

**Files:**
- Modify: `apps/api/src/config/queue.ts`
- Create: `apps/api/src/modules/application/forecast/run/run.schema.ts`
- Create: `apps/api/src/modules/application/forecast/run/run.service.ts`
- Create: `apps/api/src/modules/application/forecast/run/queue/run.queue.ts`
- Test: `apps/api/src/test/forecast/forecast.run.service.test.ts`

- [ ] Add `QUEUES.FORECAST_RUN` with the existing test prefix convention.
- [ ] Define a typed job payload containing Forecast request fields and `actorEmail`.
- [ ] Enqueue targeted jobs with UUID IDs and global jobs with a stable ID; inspect existing job state and throw `ConflictError` only for `waiting`/`active`.
- [ ] Configure one-hour retention for completed/failed jobs and explicit retry/backoff consistent with the import queues.
- [ ] Implement status lookup using `getJob`, `getState`, `job.progress`, `job.returnvalue`, and `job.failedReason`; map `waiting` to `queued`.
- [ ] Test duplicate global locking, unknown job `NotFoundError`, state mapping, and result/error serialization using real Redis test infrastructure.

### Task 3: Add HTTP route/controller and mount it

**Files:**
- Create: `apps/api/src/modules/application/forecast/run/run.controller.ts`
- Create: `apps/api/src/modules/application/forecast/run/run.route.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.route.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.controller.ts`
- Test: `apps/api/src/test/forecast/forecast.routes.test.ts`

- [ ] Change the existing run handler to enqueue through `run.service.ts` and return `202`.
- [ ] Add `GET /run/:jobId` with a UUID/job-ID parameter schema and the existing `forecast:run` permission.
- [ ] Mount the dedicated route before the Forecast catch-all routes; keep Forecast request validation on enqueue.
- [ ] Move Forecast CREATE activity logging out of the HTTP handler so it occurs only after worker success.
- [ ] Update route tests to assert `202`, unknown status `404`, and duplicate global run `409`; avoid assuming the worker has already completed immediately after enqueue.

### Task 4: Add and register the worker

**Files:**
- Create: `apps/api/src/modules/application/forecast/run/queue/run.worker.ts`
- Modify: `apps/api/src/worker.ts`
- Test: `apps/api/src/test/forecast/forecast.run.worker.test.ts`

- [ ] Implement a BullMQ processor that calls `forecastService.run(payload.request, payload.actorEmail)` and returns `ResponseForecastRunDTO`.
- [ ] Write Forecast CREATE activity after successful execution using the worker-safe activity logger boundary.
- [ ] Throw processing errors unchanged so BullMQ records `failedReason`; do not log success on failure.
- [ ] Register the worker with existing worker logging and graceful shutdown tracking.
- [ ] Test successful delegation/result, failure propagation, and activity-log behavior with narrow boundary spying only where required by the existing worker test conventions.

### Task 5: Update frontend service, polling hook, and dialog

**Files:**
- Modify: `apps/web/src/features/forecast/forecast.service.ts`
- Modify: `apps/web/src/features/forecast/use.forecast.ts`
- Modify: `apps/web/src/features/forecast/components/run-dialog.tsx`
- Test: `apps/web/src/test/forecast/use.forecast.test.tsx`
- Test: `apps/web/src/test/forecast/components/forecast-components.test.tsx`

- [ ] Change the run service return type to the enqueue response and add a status service method.
- [ ] Implement mutation polling while state is `queued` or `active`, with bounded cleanup when the component unmounts or the mutation settles.
- [ ] Invalidate Forecast queries only after `completed`; show the completed result count and failed error through existing notification/error atoms.
- [ ] Keep submit disabled during the full async lifecycle and update copy from “Menjalankan...” to queued/running wording.
- [ ] Test enqueue success, polling completion, query invalidation, and failed-job error behavior.

### Task 6: Verify regression and contracts

**Files:**
- No new files; inspect all changed files and current unrelated working-tree changes.

- [ ] Run `bun test src/test/forecast/forecast.service.test.ts`.
- [ ] Run backend Forecast route, queue, and worker tests.
- [ ] Run frontend Forecast tests.
- [ ] Run `bun run typecheck` in `apps/api` and the corresponding web typecheck command.
- [ ] Run `git diff --check` and inspect the final diff for accidental changes to unrelated existing work.

## Final Execution State (2026-07-30)

### Implemented backend contract

- Shared DTOs: `ResponseForecastRunEnqueueDTO` and
  `ResponseForecastRunStatusDTO`; completed result: `ResponseForecastRunDTO`.
- Internal schemas: `ForecastRunJobPayloadSchema` and
  `ForecastRunJobResultSchema` under `forecast/run/run.schema.ts`.
- Routes: `POST /forecast/run` and `GET /forecast/run/:jobId`, both requiring
  `forecast:run`.
- Global exclusion uses Redis `NX` plus a stable BullMQ job ID. Waiting,
  active, delayed, and prioritized jobs conflict; completed/failed stable jobs
  are removed before re-enqueue.
- Status is actor-owned. Unknown and wrong-owner jobs both return `404`.
- Worker configuration: concurrency 1, lock duration 180 seconds, three
  attempts, exponential backoff from five seconds. Global lock remains during
  retry and clears on terminal completion.
- Final progress is written after service success; there is no incremental
  per-chunk progress.
- Global service persistence uses 500-FG transactions with intentional partial
  commit across chunks.

### Frontend partial implementation

- `run()` returns the enqueue DTO and `getRunStatus()` fetches status.
- Mutation stores `jobId`; status query polls every 1.5 seconds while queued or
  active and clears the ID at terminal state.
- Dialog closes after enqueue rather than remaining open for the full lifecycle.
- Not implemented: completion invalidation/result count notification,
  failed-job `errorAtom` propagation, full-lifecycle pending state, and the
  corresponding end-to-end polling tests.

### Coverage truth

Implemented tests cover enqueue 202, status parse, unknown status 404,
concurrent global exclusion, wrong-owner service lookup, worker success/failure,
activity logging, retry lock retention, 505-FG chunking, and later-chunk partial
commit. Route-level duplicate-global 409 and wrong-owner HTTP 404 are not
currently claimed as covered.

Verification captured on 2026-07-30:

- Full backend: 1522 passed.
- Full frontend: 609 passed.
- Forecast backend targeted: 175 passed.
- Shared Forecast schema: 37 passed.
- Backend/frontend typecheck and checks passed.

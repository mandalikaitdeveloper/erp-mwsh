# Forecast Run Progress & Global Monitor Design

## Goal

Make background Forecast Runs observable across the authenticated application. Users must see factual progress for every active global or targeted run, receive exactly one terminal notification, and see refreshed Forecast data after completion without keeping the run dialog or Forecast page open.

## Existing State and Root Cause

`POST /api/app/forecast/run` already enqueues BullMQ work and returns a `jobId`. `GET /api/app/forecast/run/:jobId` exposes actor-owned status. The frontend stores that ID inside `RunForecastDialog` and starts a status query there, but closes the dialog immediately after enqueue. Closing unmounts the status owner, so polling stops and no completion/failure notification or completion-driven invalidation occurs.

The backend status contract is also insufficient for a factual progress bar. The worker publishes `processed_fg_count` and `processed_record_count` only after `forecastService.run()` has completely succeeded. It does not publish a denominator or intermediate committed progress.

This design completes the asynchronous lifecycle without weakening existing Forecast safeguards or changing forecast calculations.

## Product Decisions

- Show factual progress rather than a simulated percentage.
- Monitor multiple global and targeted jobs concurrently.
- Keep monitoring alive in the authenticated application shell across route changes.
- Recover active jobs through server discovery after refresh or login from another browser/device; do not use browser storage as the source of truth.
- Show only active jobs in the tracker. Completed and failed jobs leave the drawer immediately after their terminal event is processed.
- Use a compact topbar indicator that opens a right-side detail drawer.
- Do not add cancellation. A run may already have committed earlier chunks, so safe cancellation requires separate product and transaction semantics.

## Approaches Considered

### A. Topbar indicator plus drawer — selected

A compact topbar chip shows the active-job count and aggregate progress. It opens a drawer containing every active job.

Benefits:

- Remains visible across modules without reducing the page workspace.
- Scales to multiple simultaneous jobs.
- Keeps detailed status available on demand.

Trade-off: detailed progress requires one click.

### B. Persistent bottom bar

A bottom bar continuously displays run progress. It is highly visible but permanently consumes vertical space across every module and becomes crowded with multiple jobs.

### C. Floating progress card

A floating card keeps one run prominent. It can cover application content and does not scale cleanly to multiple jobs.

## Architecture

The feature has three independently testable units.

### 1. Backend progress reporting

`forecastService.run()` accepts an optional typed progress reporter. The worker supplies a reporter backed by BullMQ `job.updateProgress()`. Direct service callers and existing tests may omit it.

The service publishes factual lifecycle changes while preserving its current database behavior:

1. `preparing`: resolving eligible Finish Goods and loading source data.
2. `calculating`: calculating forecasts and constructing persistence input. This phase is indeterminate because calculation is currently an in-memory loop rather than independently committed units.
3. `persisting`: persisting chunks. Numeric progress advances only after each chunk transaction commits.

A failed BullMQ progress write is an observability failure, not a Forecast database failure. The worker reporter catches and logs update failures so a successful database operation is not reported as a failed job solely because progress publication failed.

### 2. Actor-owned active-job discovery

A new read endpoint returns all queued and active Forecast Run jobs owned by the authenticated actor. This is the recovery source after mount, refresh, or login on another device.

Discovery is not the terminal-event source. Once the frontend observes a job, it keeps an individual status query alive until `completed`, `failed`, or an unrecoverable `404`. This prevents a race where a job disappears from the active list before the frontend observes its terminal result.

### 3. Application-shell monitor

A Forecast Run monitor is mounted once inside the authenticated application layout. It owns discovery, per-job status polling, terminal-event handling, and query invalidation. `Topbar` only renders the monitor's compact trigger; a dedicated drawer renders details.

The enqueue mutation remains responsible for submitting work and notifying the user that it entered the queue. It no longer owns the long-running lifecycle.

## Shared Contract

All public wire schemas remain single-source in `packages/shared/src/forecast/forecast.schema.ts`.

### Progress

```ts
type ForecastRunPhase =
  | "queued"
  | "preparing"
  | "calculating"
  | "persisting";

type ForecastRunProgress = {
  phase: ForecastRunPhase;
  total_fg_count: number;
  processed_fg_count: number;
  processed_record_count: number;
};
```

All counts are non-negative integers. `processed_fg_count` must not exceed `total_fg_count` when the total is known. The initial queued state uses zero counts and phase `queued`.

### Safe job summary

The discovery response contains an array of summaries with:

- `jobId`
- public state: `queued` or `active`
- safe target metadata: global target or server-derived FG slug/code/name
- `start_month`, `start_year`, `horizon`, and `model_used`
- current progress

It never returns actor email, database IDs, raw BullMQ payloads, stack traces, or `failedReason`.

### Individual status

The existing status response retains `queued | active | completed | failed`, result, and safe error fields, but uses the expanded progress schema. Completed status carries `ResponseForecastRunDTO` when valid. Failed status carries only the existing generic safe message.

## API

### Enqueue

`POST /api/app/forecast/run` remains `202 Accepted` and returns `{ jobId, state: "queued" }`.

For a targeted run, the backend resolves display metadata from the authoritative Finish Good record during enqueue and stores only the safe snapshot needed by discovery. The worker continues to validate and execute using the established request fields; display metadata never drives business logic.

### Discover active runs

`GET /api/app/forecast/run` returns `200 OK` with actor-owned queued/active summaries. BullMQ waiting-like states normalize to `queued`; only `active` remains `active`. Completed and failed jobs are excluded.

The endpoint requires `forecast:run`, uses the authenticated `actorEmail`, and returns an empty array when the actor has no active jobs.

### Get one run

`GET /api/app/forecast/run/:jobId` remains actor-owned. Unknown, expired, and wrong-owner jobs all return the same `404` response.

## Progress Accuracy and Transaction Semantics

- `total_fg_count` is established after the authoritative eligible FG set is loaded.
- `preparing` and `calculating` are indeterminate states; the UI does not invent time-based percentages.
- During `persisting`, progress advances after `prisma.$transaction()` resolves for a chunk.
- `processed_fg_count` represents FG rows successfully committed by completed chunks, not merely visited or calculated FGs.
- `processed_record_count` represents Forecast records returned from successful persistence.
- A targeted run advances from zero to one committed FG when its transaction succeeds.
- A global run retains the existing 500-FG chunk size and intentional partial-commit behavior. Large jumps are acceptable because they are factual.
- If a later chunk fails, earlier chunk counts remain the last factual progress. The job ultimately transitions to failed.

The design does not change the `FINALIZED` rerun guard, parameterized raw SQL, DRAFT/ADJUSTED finalization behavior, atomic Forecast plus safety-stock deletion, independent demand and safety adjustment ratios, configurable lead-time factor, transaction timeout, or chunk-atomic persistence.

## Frontend Data Flow

1. The application-shell monitor requests active jobs after authenticated layout mount.
2. Enqueue success inserts the returned `jobId` into the monitor/query cache immediately, avoiding a discovery-delay gap.
3. Discovery reconciles active server jobs with locally observed IDs.
4. Each observed job polls its individual status while queued or active.
5. A completed result triggers one success notification and invalidates `forecastKeys.all` with `type: "all"` so mounted and inactive Forecast list/setting data are refreshed on use.
6. A failed result triggers one error notification using the safe public error.
7. The terminal job is removed from the active tracker after its event is handled.

Terminal handling is deduplicated by `jobId` within the mounted authenticated session. Query refetches or React re-renders cannot emit duplicate toasts. Server discovery after a later fresh login returns only active jobs, so already-terminal jobs are not replayed.

## UI/UX

### Topbar indicator

The trigger appears only when at least one active job exists.

Desktop content:

- activity/spinner icon
- `Forecast Run`
- active-job count badge
- aggregate progress when a meaningful denominator exists

Mobile content uses the icon and count badge to preserve breadcrumb and account space. It has an accessible label describing the active count.

Aggregate percentage is computed only from jobs in `persisting` with a positive `total_fg_count`. Queued, preparing, and calculating jobs remain represented by the count but do not contribute a false zero percentage. If no job has measurable persistence progress, the trigger uses an indeterminate activity state.

### Drawer

A right-side drawer titled `Forecast Runs` lists all active jobs. Each item displays:

- `Semua Finish Goods` or server-derived FG label/code
- starting period, horizon, and model
- localized phase label
- factual progress bar during persistence
- `processed_fg_count / total_fg_count` when total is known
- committed record count

Queued, preparing, and calculating jobs show an indeterminate progress treatment. The drawer may be closed at any time and closing it does not stop polling or the job.

### Terminal notifications

Success notifications include target, processed FG count, processed record count, and skipped FG count. Failure notifications use the safe API message and warn that an unsuccessful global run may already have committed earlier chunks.

Terminal jobs do not remain in the drawer and there is no terminal history UI in this scope.

### Network and retention behavior

- A temporary discovery or status error preserves the last known job and uses TanStack Query retry/backoff.
- The trigger indicates degraded monitoring when all currently tracked status requests are unavailable.
- A status `404` means ownership cannot be proven or the one-hour queue retention elapsed. The client removes the job without claiming success or failure.
- An enqueue conflict remains surfaced through the existing error path.

## Component and Layer Boundaries

### Backend

- Shared schema owns public request/response contracts.
- `run.schema.ts` owns only the internal BullMQ payload and safe internal progress types if they are not wire contracts.
- `run.service.ts` owns enqueue, active discovery, actor filtering, and status serialization.
- `run.controller.ts` remains a thin HTTP adapter.
- `run.route.ts` registers validation and `forecast:run` permission checks.
- `run.worker.ts` adapts the Forecast progress reporter to BullMQ.
- `forecast.service.ts` remains the only layer that performs Forecast database business operations.

### Frontend

- `forecast.service.ts` owns enqueue/discovery/status transport.
- `forecast.queries.ts` remains the query-key and query-options source.
- Forecast hooks own typed mutations and query composition.
- A focused monitor/provider owns lifecycle orchestration and terminal side effects.
- A focused topbar trigger and drawer own presentation. Component files remain below 400 lines.
- `RunForecastDialog` only submits and closes after enqueue; it does not poll the lifecycle.

## Error Handling

- Worker processing errors continue to be rethrown so BullMQ retries and records failure.
- Progress-publication errors are logged and suppressed at the reporter boundary.
- Invalid BullMQ progress or return values are parsed through shared/internal Zod schemas and fall back to safe zero progress or generic failure output.
- Discovery skips malformed jobs rather than leaking raw payloads or failing the entire actor response.
- Wrong-owner access is indistinguishable from an unknown job.

## Testing Strategy

### Shared package

- Accept every progress phase and valid active/terminal status payload.
- Accept safe discovery metadata for global and targeted jobs.
- Reject negative counts, invalid phases/states, and malformed metadata.

### Backend

- Service tests use real Redis/BullMQ infrastructure for actor-owned multi-job discovery and terminal filtering.
- Route tests cover permission enforcement, empty discovery, multiple owned jobs, and wrong-owner isolation.
- Worker tests verify phase publication, committed per-chunk progress, targeted completion, update-progress failure isolation, retry behavior, and safe terminal output.
- Forecast service tests verify reporter ordering and counts without replacing the real database integration safety net.
- Existing tests continue to prove chunk partial persistence, transaction timeout, and all Forecast hardening behavior.

### Frontend

- Service/query tests cover discovery and expanded status transport.
- Hook/provider tests cover mount recovery, multi-job polling, enqueue cache insertion, terminal deduplication, success/error atoms, Forecast invalidation, transient errors, and `404` cleanup.
- Component tests cover desktop/mobile trigger content, active count, aggregate/indeterminate states, drawer metadata, factual progress, and accessibility.
- Run-dialog tests verify enqueue closes the dialog while shell monitoring continues independently.

### Verification gates

Run shared Forecast schema tests, targeted backend Forecast run/service/route/worker tests, targeted frontend Forecast tests, package typechecks, convention/architecture checks, and full backend/frontend gates before completion.

## Security and Privacy

- Both discovery and individual status derive actor identity from the authenticated request.
- Discovery filters every job by the validated internal payload's actor email.
- The response exposes no actor identity, internal database ID, raw queue options, stack trace, or raw failure reason.
- Display metadata is server-derived and display-only.
- Existing `forecast:run` authorization remains required for enqueue, discovery, and status.
- No token, queue payload, or job result is written to browser storage.

## Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | All discovery/progress/status wire schemas are added to `@erp/shared`; BE-local schemas remain BullMQ-internal only. |
| Schema 4-pair + Iron Law (R005) | Yes | The existing Forecast base contract remains canonical; no derived create/update request DTO is introduced. Focused run response schemas are public action contracts inferred from shared Zod schemas. |
| Mutation handler logActivity (R002) | N/A | The new route is GET discovery. Existing POST enqueue and worker success activity behavior remain unchanged. |
| ≥2 mutations → $transaction (R003) | Yes | Existing multi-table Forecast writes remain in the established chunk transaction; discovery and progress publication add no database mutations. |
| Single mutation try/catch (R007) | N/A | No new Prisma single-record mutation is introduced. |
| ApiResponse not c.json (R004) | Yes | The discovery controller uses the existing `sendSuccess` response helper. |
| Route default export (R006) | Yes | The existing run Hono route remains the default export. |
| DB-isolation — only service touches prisma (D1) | Yes | Server-derived targeted display metadata, if queried from Prisma, is resolved in the run service; controller/route/worker do not query Prisma directly. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Changes remain within the existing `forecast/run` layers; route → controller → service → schema direction is preserved and no new cross-feature service import is introduced. |
| Index design (backend-database) | N/A | No database model, column, filter, join, or migration is added. BullMQ discovery uses queue indexes/state APIs. |
| Raw SQL safety (backend-service §B) | Yes | Existing parameterized Forecast SQL is unchanged; progress reporting wraps committed chunk results and adds no raw SQL. |
| HTTP status codes (backend-controller-routes) | Yes | Discovery returns 200, enqueue remains 202, conflict remains 409, and unknown/wrong-owner status remains 404. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | Reporter, public DTOs, BullMQ payloads, and parsed progress have explicit types/Zod validation; no `any` escape hatch is introduced. |
| Testing — unit + integration (backend-testing) | Yes | Real Redis/BullMQ service tests and Hono route integration tests cover discovery, ownership, progress, and terminal behavior. |
| Import pipeline (backend-import-pipeline) | N/A | This is a Forecast Run queue, not a file import pipeline. Existing BullMQ retry/lock/chunk behavior is preserved. |
| Export CSV (backend-export-csv) | N/A | No export endpoint or file format is involved. |

## Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | Monitor, query aggregation, component props, and terminal-event handling use explicit shared DTOs and typed collections. |
| Return type `unknown` — use specific DTO (F006) | Yes | Exported service/query/hook boundaries return shared Forecast Run DTOs rather than `unknown`. |
| Mutation-hook naming (F002) | Yes | Enqueue remains in `useActionRunForecast`; read/discovery/status composition does not misuse mutation naming. |
| Component ≤400 lines (F003, advisory) | Yes | Provider/orchestrator, topbar trigger, drawer, and job item remain focused components in separate files. |
| useMutation explicit generic (F004) | Yes | The run mutation retains explicit response, `ApiClientError`, and request generics. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | Expanded status and discovery schemas/DTOs live in `@erp/shared`; frontend creates no local wire-schema mirror. |
| No cross-feature .service.ts import (FS1) | Yes | Application-shell UI consumes Forecast queries/hooks/provider, never imports another feature's service. |
| Layer direction (FL1-FL3) | Yes | Shared DTO → service → query options/hooks → monitor/components direction is preserved; lower layers do not import UI. |
| Leaf-prefix naming (FN1) | Yes | New files use concise names inside the existing Forecast feature and do not repeat dotted ancestor paths. |

## Out of Scope

- Job cancellation, pause, or retry controls in the UI.
- Terminal run history beyond toast notification.
- WebSocket or Server-Sent Events; bounded TanStack Query polling remains the transport.
- Changes to Forecast formulas, eligibility rules, finalization, reset/delete behavior, chunk size, or existing retention duration.
- A generic cross-feature job-monitor framework. This implementation stays Forecast-specific until another proven use case requires abstraction.

# Activity Log Review Findings

Review basis: source on branch `bugfix/activity-log-review` after `main` was
updated to commit `59bd869`.

Scope: `apps/web` activity-log UI/service/hooks, `apps/api` activity-log
module and cleanup worker, `packages/shared` contract, and existing tests.
This document records findings only; it does not modify the base
implementation.

## Summary

| ID | Severity | Area | Status |
|---|---|---|---|
| AL-01 | Urgent | FE date filtering | Confirmed functional bug |
| AL-02 | Urgent | BE cleanup lock | Confirmed concurrency bug |
| AL-03 | Urgent | FE cleanup dialog lifecycle | Confirmed UX/state bug |
| AL-04 | Urgent | FE mutation errors | Confirmed legacy-pattern violation with error-path impact |
| AL-05 | Urgent | FE clean form | Confirmed validation/form-pattern gap |
| AL-06 | Urgent | FE activity filter | Confirmed SOP/UI-pattern violation |
| AL-07 | Urgent | FE mode selector | Confirmed SOP/UI-pattern violation |
| AL-08 | Suggestion | BE response contract | Confirmed contract drift |
| AL-09 | Suggestion | FE date controls | Confirmed consistency gap |
| AL-10 | Suggestion | Date range validation | Confirmed missing validation |
| AL-11 | Suggestion | Cleanup retention input | Confirmed destructive-operation hardening gap |
| AL-12 | Suggestion | Queue payload validation | Confirmed runtime-validation gap |
| AL-13 | Suggestion | Test coverage | Confirmed coverage gap |
| AL-14 | Suggestion | FE status query typing | Confirmed type-safety gap |

## Urgent issues

### AL-01 — `date_to` excludes the selected day

**Confidence: [Certain]**

File: `apps/web/src/features/activity-log/components/index.tsx:16-18`,
`apps/web/src/features/activity-log/activity-log.service.ts:21-27`,
`apps/api/src/modules/application/activity-log/activity-log.service.ts:24-29`

The native date value `YYYY-MM-DD` is converted to midnight and sent as
`date_to=<day>T00:00:00.000Z`. The backend applies `created_at <= date_to`,
so selecting 2026-09-11 includes only records exactly at midnight and excludes
records created later on 2026-09-11. `date_from` has the expected start-of-day
behavior; `date_to` does not have the expected end-of-day behavior.

**Suggested fix**

- Define the filter contract as a half-open interval (`from >= start`,
  `to < next day`) or normalize `date_to` to the end of the selected day.
- Keep the timezone explicit and consistent with the product timezone.
- Add a regression test with a record at midday on the selected `date_to`.

### AL-02 — Cleanup lock can be deleted by a stale job

**Confidence: [Certain]**

Files: `apps/api/src/modules/application/activity-log/activity-log.controller.ts:29-38`,
`apps/api/src/worker.ts:62-68`

The controller stores the constant value `"1"` with a ten-minute TTL. The
worker later calls `DEL CLEAN_LOCK_KEY` without checking which job owns the
lock. If job A runs longer than the TTL, job B can acquire the expired lock;
when A finishes, it deletes B's lock. A third cleanup can then be enqueued
while B is still executing.

**Suggested fix**

- Store a unique lock token per enqueue, preferably the job ID.
- Release the lock conditionally with an atomic Redis compare-and-delete
  operation, or use a lock helper that guarantees ownership.
- Add a concurrency test covering expiry/reacquisition and stale completion.

### AL-03 — Dialog can close while cleanup is still processing

**Confidence: [Certain]**

File: `apps/web/src/features/activity-log/components/clean-dialog.tsx:38-40,
56-67, 82, 192-195`

`isProcessing` disables the submit path but does not disable the dialog close
button, Escape/outside close, or the footer button. `close()` immediately
calls `resetJob()`, which stops polling and removes the job ID from the dialog.
The cleanup continues in the backend, but the user loses its status and
completion notification. A later attempt can appear to fail with 409 while
the previous operation is still running.

**Suggested fix**

- Block close while the job is active, or keep polling in a page-level job
  status surface after the dialog closes.
- Make the footer action communicate that the operation cannot be cancelled.
- Test close attempts during `waiting`, `active`, `completed`, and `failed`.

### AL-04 — Mutation uses the legacy axios error type/path

**Confidence: [Certain]**

File: `apps/web/src/features/activity-log/use.activity-log.ts:5-6, 27, 35`

The project API client throws `ApiClientError`, while this hook declares
`ResponseError` and routes non-409 failures through legacy `FetchError`. The
current helper happens to contain an `ApiClientError` branch, but the hook no
longer follows the canonical mutation contract. This makes the error type
incorrect at the hook boundary and prevents the clean flow from using the
standard `ApiClientError`/`handleApiFormError` pattern consistently.

**Suggested fix**

- Change the mutation generic to
  `useMutation<CleanEnqueueResult, ApiClientError, RequestActivityLogDTO>`.
- Handle 409 explicitly and use the current global error mechanism for other
  errors.
- Remove `FetchError`/`ResponseError` from this hook.

### AL-05 — Clean form bypasses the Zod/RHF/InputForm contract

**Confidence: [Certain]**

File: `apps/web/src/features/activity-log/components/clean-dialog.tsx:33-35,
69-78, 152-186`

The `days` field is held in local state and validated manually with
`Number.isInteger(days) && days >= 1`. The request contract already defines
`RequestActivityLogSchema`; however, the dialog does not use `useForm`,
`zodResolver`, `Form`, or `InputForm`. Consequently, field errors are not
rendered through the standard form path and server validation details have no
field target.

The confirmation text is UI-only and may remain local; the `days` field is the
wire-contract field that should be form-bound.

**Suggested fix**

- Use a form based on the shared request schema, with a minimal FE-only
  extension only if confirmation is included in form state.
- Bind `days` through `InputForm` and submit via `form.handleSubmit`.
- Route API validation issues through `handleApiFormError`.

### AL-06 — Activity filter uses raw `Select` instead of `SelectFilter`

**Confidence: [Certain]**

File: `apps/web/src/features/activity-log/components/filter-bar.tsx:6-12,
55-72`

The activity filter uses the primitive Shadcn `Select`, while the prepared
`SelectFilter` provides the standard filter behavior: active-state styling,
clear control, and the shared popover/command interaction. This is the only
activity-log filter that diverges from the established module pattern.

**Suggested fix**

- Replace the primitive with `SelectFilter`.
- Pass `LOG_ACTIVITIES` as options and clear the field through `onReset`.
- Add a component test for select, clear, and reset behavior.

### AL-07 — Mode selectors use raw buttons instead of `Button`

**Confidence: [Certain]**

File: `apps/web/src/features/activity-log/components/clean-dialog.tsx:107-133`

Both mode selectors are raw `<button>` elements with duplicated visual-state
classes. The project pattern is to use the prepared `Button` with a
conditional variant. This creates inconsistent focus, disabled, and design
token behavior relative to the rest of the dialog.

**Suggested fix**

- Use `Button` with `variant="default"`/`"outline"` for the retention mode.
- Use the destructive variant for the “Semua log” mode when selected.
- Preserve keyboard semantics and add an accessible selected state if the
  component supports it.

## Suggestions for improvement

### AL-08 — Activity-log list schema diverges from canonical pagination contract

**Confidence: [Certain]**

Files: `apps/api/src/modules/application/activity-log/activity-log.service.ts:9-15,44`,
`packages/shared/src/activity-log/activity-log.schema.ts:34-39`,
`packages/shared/src/types.ts:1-7`

`listActivityLogs` returns `{ items, total, page, take, query }`, which matches
the repository-wide `PaginatedResponse<T, Q>` type. However,
`ResponseActivityLogListSchema` defines only `{ items, total, page, take }`.
The activity-log feature therefore has two competing pagination contracts: the
generic type requires `query`, while the feature schema omits it. This is
contract drift, not a proven data-exposure vulnerability by itself.

**Suggested fix**

- Replace the custom list schema/type with the canonical
  `PaginatedResponse<ResponseActivityLogDTO, QueryActivityLogDTO>` contract,
  or deliberately add `query` to the feature schema and validate it.
- Add a route test that parses the response using the selected canonical
  schema.

### AL-09 — Native date inputs diverge from the date-picker visual pattern

**Confidence: [Certain]**

File: `apps/web/src/features/activity-log/components/filter-bar.tsx:74-103`

The filter bar uses native `input[type="date"]`. The repository's date forms
use Calendar + Popover, while no reusable non-RHF `DatePickerFilter` currently
exists. This is a consistency and browser-behavior gap, not by itself a
backend correctness bug.

**Suggested fix**

- Either create a small non-RHF date filter wrapper around the existing date
  picker, or document native date input as the intentional filter exception.
- Keep date serialization centralized in the activity-log service.

### AL-10 — Invalid date ranges are accepted

**Confidence: [Certain]**

Files: `apps/web/src/features/activity-log/components/filter-bar.tsx:82-103`,
`apps/api/src/modules/application/activity-log/activity-log.schema.ts:4-14`

There is no `date_from <= date_to` refinement. The API accepts the range and
returns zero rows for an inverted interval, which is ambiguous to users.

**Suggested fix**

- Add a shared refinement if this invariant belongs to the wire contract, or
  validate at the filter UI boundary if it is UI-only.
- Show a field-level message and avoid issuing the query while invalid.

### AL-11 — `days` has no upper retention bound or impact preview

**Confidence: [Likely]**

Files: `packages/shared/src/activity-log/activity-log.schema.ts:25-28`,
`apps/web/src/features/activity-log/components/clean-dialog.tsx:158-168`

The minimum is enforced, but any large positive integer is accepted. A large
`olderThan` value can effectively purge the entire table without the explicit
“HAPUS SEMUA” confirmation flow. This may be intentional retention behavior,
but it is a destructive-operation hardening gap.

**Suggested fix**

- Set a documented maximum retention window, or show the number of affected
  records and require explicit confirmation for near-total deletion.
- Add boundary tests for the selected policy.

### AL-12 — Queue payload is trusted through an unchecked cast

**Confidence: [Certain]**

File: `apps/api/src/queues/activity-log.processor.ts:22-28`

The processor casts `job.data` to `CleanJobData` without parsing it. Any
non-`wipe` payload whose mode is not `olderThan` falls through to mode `all`.
If malformed queue data is ever published, this can turn an invalid job into a
full purge.

**Suggested fix**

- Parse queue data with a dedicated job schema before selecting the operation.
- Reject unknown job names/modes instead of defaulting to `all`.
- Add a malformed-payload test that proves no deletion occurs.

### AL-13 — FE behavior coverage is incomplete

**Confidence: [Certain]**

Existing tests cover the FE service and shared-schema behavior, and BE activity
log tests cover service, route, schema, permissions, and processor paths.
However, no covering tests were found for `ActivityLogPage`,
`ActivityLogFilterBar`, `CleanActivityLogDialog`, `useActivityLogs`, or
`useCleanActivityLogs`.

**Suggested fix**

- Add RTL tests for filter updates/reset, date-range boundaries, clean-mode
  validation, blocked close while processing, and terminal notifications.
- Add hook tests for 409 handling, polling termination, and list invalidation.
- Extend BE tests for lock ownership and response-contract shape.

### AL-14 — Status hook relies on a forced `jobId` cast

**Confidence: [Certain]**

File: `apps/web/src/features/activity-log/use.activity-log.ts:49-53`

The query is disabled when `jobId` is null, but the query function still calls
`getCleanStatus(jobId as string)`. This is an avoidable type escape hatch in a
hook that already has a nullable input.

**Suggested fix**

- Use the project's established nullable-query pattern, such as `skipToken`
  where appropriate, or isolate the narrowing in a type-safe query factory.
- Add a test proving no status request is made without a job ID.

## Claims reviewed and not classified as bugs

- **RBAC and route validation:** the activity-log page has a frontend
  `beforeLoad` permission guard; BE routes explicitly apply `requirePerm` and
  validation middleware.
- **Shared schema mirror:** the API schema re-exports the shared schema, and
  the FE schema re-exports shared wire schemas rather than defining local
  request/response/query objects.
- **List invalidation after cleanup:** terminal status triggers invalidation of
  the activity-log query-key family, so this path is present.
- **Backend test absence as a blanket claim:** BE tests already exist for
  service, route, schema, permission, and processor behavior. The gap is
  primarily FE component/hook coverage and the additional edge cases listed in
  AL-13.
- **Raw date input as a definite functional bug:** the visual pattern is
  inconsistent, but the functional defect is specifically AL-01's `date_to`
  normalization, not the native input alone.

## Recommended remediation order

1. Fix AL-01 and AL-02 because they affect query correctness and cleanup
   concurrency/data safety.
2. Fix AL-03 and AL-04 so asynchronous cleanup has reliable lifecycle and
   error reporting.
3. Fix AL-05 through AL-07 to restore the FE form/component conventions.
4. Align or formalize AL-08, then add AL-10 through AL-14 regression tests and
   hardening.

# Activity Log Review Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Correct the validated activity-log filtering, cleanup concurrency, cleanup-dialog lifecycle, FE contract usage, and missing regression coverage without changing unrelated modules.

**Architecture:** Keep the existing activity-log layers. Define date-range semantics once at the shared/API boundary, make cleanup lock release ownership-safe, validate queue payloads before deletion, and keep FE cleanup state observable until the job reaches a terminal state. FE component/form changes remain inside `features/activity-log` and use existing shared UI/form primitives.

**Tech Stack:** Bun, Hono, Prisma, PostgreSQL, Redis/ioredis, BullMQ, Zod, TanStack Query, React Hook Form, Shadcn UI, Vitest/RTL.

**Source:** [`docs/bugfix/activity-log-review-findings.md`](../../bugfix/activity-log-review-findings.md), commit `11b44dd`.

## Global Constraints

- No task may change unrelated modules or rewrite the activity-log architecture.
- Use Bun commands only: `bun test`, `bun run check`, and `bun run gate`.
- The date contract is an inclusive calendar-date filter in `Asia/Jakarta`: `date_from` means the start of the selected day and `date_to` means the end of the selected day. Internally, use a half-open interval where practical (`created_at >= fromStart` and `created_at < nextDayStart`) to avoid precision bugs.
- The shared Zod contract remains the source of truth. FE must import it from `@erp/shared`; no new local wire-contract mirror and no `z.coerce.*`.
- The FE mutation error type is `ApiClientError`; do not add `FetchError`/`ResponseError` imports to activity-log code.
- Cleanup lock release must be ownership-safe. A stale worker must never delete a lock acquired by another job.
- The cleanup processor must reject malformed or unknown payloads before any delete operation; it must never default an unknown mode to `all`.
- The cleanup job cannot be cancelled by the UI after enqueue. Either block dialog close while active or move status monitoring to a persistent page-level surface; the implementation must preserve completion/failure feedback.
- Contract-first fork: if Task 1 changes `packages/shared`, finish and commit that task first. After that commit, the independent BE and FE tracks in Tasks 2–4 may proceed in parallel; FE does not wait for BE migration, worker, or service work.
- No database migration or new index is expected: the existing filters already use `created_at`, `email`, `activity`, and `description`; this plan changes boundary semantics and cleanup coordination only.

## File Map

| Responsibility | Files |
|---|---|
| Shared date/request contract | `packages/shared/src/activity-log/activity-log.schema.ts`, `apps/api/src/modules/application/activity-log/activity-log.schema.ts`, shared/API schema tests |
| Cleanup lock and queue payload safety | `apps/api/src/modules/application/activity-log/activity-log.controller.ts`, `apps/api/src/queues/activity-log.queue.ts`, `apps/api/src/queues/activity-log.processor.ts`, `apps/api/src/worker.ts` |
| FE mutation/status behavior | `apps/web/src/features/activity-log/use.activity-log.ts`, `apps/web/src/features/activity-log/activity-log.service.ts` |
| FE dialog and filter UI | `apps/web/src/features/activity-log/components/clean-dialog.tsx`, `apps/web/src/features/activity-log/components/filter-bar.tsx`, `apps/web/src/features/activity-log/components/index.tsx` |
| Regression coverage | `apps/api/src/test/activity-log/**`, `apps/web/src/test/activity-log/**` |

## Task 1: Lock the date-range contract and boundary behavior

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `backend-testing`, `frontend-testing`

**Files:**
- Modify: `packages/shared/src/activity-log/activity-log.schema.ts`
- Modify: `apps/api/src/modules/application/activity-log/activity-log.service.ts`
- Modify: `apps/web/src/features/activity-log/activity-log.service.ts`
- Modify: `apps/web/src/features/activity-log/components/index.tsx`
- Test: `apps/api/src/test/activity-log/schema.test.ts`, `apps/api/src/test/activity-log/service.test.ts`
- Test: `apps/web/src/test/activity-log/activity-log.service.test.ts`, add FE component coverage in `apps/web/src/test/activity-log/activity-log.filter.test.tsx`

- [ ] **Step 1: Write failing backend boundary tests.** Add cases proving a record at midday on the selected `date_to` is included and a record at the next day’s start is excluded. Add a schema test for the chosen representation of date-only values and an inverted range test.

- [ ] **Step 2: Run the focused backend tests and verify the current defect.**

Run: `cd apps/api && bun test src/test/activity-log/schema.test.ts src/test/activity-log/service.test.ts`

Expected: the new `date_to` midday test fails against the current midnight-inclusive query behavior.

- [ ] **Step 3: Implement one explicit date policy.** Keep wire schemas strict and avoid `z.coerce.*`. Normalize the FE calendar date to the `Asia/Jakarta` start of the selected day, send an exclusive next-day boundary for `date_to`, and change the Prisma predicate to `created_at < date_to_exclusive`. If the shared schema is refined, keep the base Request/Response/Query/Param pair in `packages/shared` and re-export it from the API module.

- [ ] **Step 4: Add FE filter validation.** Reject `date_from > date_to` before issuing a list request and expose the invalid-range message through the filter UI. Preserve the existing page reset behavior when a valid filter changes.

- [ ] **Step 5: Run the focused tests again.**

Run: `cd apps/api && bun test src/test/activity-log/schema.test.ts src/test/activity-log/service.test.ts`

Run: `cd apps/web && bun test src/test/activity-log/activity-log.service.test.ts src/test/activity-log/activity-log.filter.test.tsx`

Expected: all focused tests pass, including midday/end-boundary and inverted-range cases.

- [ ] **Step 6: Commit the contract and boundary change.**

```bash
git add packages/shared/src/activity-log/activity-log.schema.ts apps/api/src/modules/application/activity-log/activity-log.service.ts apps/web/src/features/activity-log/activity-log.service.ts apps/web/src/features/activity-log/components/index.tsx apps/api/src/test/activity-log/schema.test.ts apps/api/src/test/activity-log/service.test.ts apps/web/src/test/activity-log/activity-log.service.test.ts apps/web/src/test/activity-log/activity-log.filter.test.tsx
git commit -m "fix: make activity log date filters inclusive"
```

## Task 2: Make cleanup locking and queue processing safe

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `backend-security-review`

**Files:**
- Modify: `apps/api/src/modules/application/activity-log/activity-log.controller.ts`
- Modify: `apps/api/src/queues/activity-log.queue.ts`
- Modify: `apps/api/src/queues/activity-log.processor.ts`
- Modify: `apps/api/src/worker.ts`
- Test: `apps/api/src/test/activity-log/route.test.ts`, `apps/api/src/test/activity-log/processor.test.ts`
- Test: add `apps/api/src/test/activity-log/cleanup-lock.test.ts` if lock release is extracted to a focused helper

- [ ] **Step 1: Write failing lock-ownership tests.** Test that an owner token can release its own lock, a stale/non-owner token cannot release a newer owner’s lock, and enqueue failure releases the token it acquired. Use the existing Redis test setup; do not mock away the lock behavior.

- [ ] **Step 2: Write a failing malformed-payload processor test.** Pass an invalid mode and an invalid actor email payload. Assert the processor rejects before `deleteMany`/`TRUNCATE` is called and does not write a CLEAN log.

- [ ] **Step 3: Run the focused tests and verify failure.**

Run: `cd apps/api && bun test src/test/activity-log/route.test.ts src/test/activity-log/processor.test.ts src/test/activity-log/cleanup-lock.test.ts`

Expected: ownership and malformed-payload cases fail before the implementation change.

- [ ] **Step 4: Implement ownership-safe locking.** Generate the job ID before acquiring the lock, store a unique token, and release it with an atomic compare-and-delete operation. Do not call unconditional `DEL CLEAN_LOCK_KEY` from completion/failure handlers.

- [ ] **Step 5: Validate processor input before mutation.** Add a BE-internal BullMQ payload schema for clean jobs. Parse `job.data`, branch explicitly on `job.name === "wipe"` or `job.name === "clean"`, and throw on unknown names/modes. Preserve the existing system wipe behavior and CLEAN audit record.

- [ ] **Step 6: Run the focused backend tests again.**

Run: `cd apps/api && bun test src/test/activity-log/route.test.ts src/test/activity-log/processor.test.ts src/test/activity-log/cleanup-lock.test.ts`

Expected: all tests pass, including lock ownership, enqueue failure, malformed payload, clean success, wipe, RBAC, and validation cases.

- [ ] **Step 7: Commit the backend cleanup hardening.**

```bash
git add apps/api/src/modules/application/activity-log/activity-log.controller.ts apps/api/src/queues/activity-log.queue.ts apps/api/src/queues/activity-log.processor.ts apps/api/src/worker.ts apps/api/src/test/activity-log/route.test.ts apps/api/src/test/activity-log/processor.test.ts apps/api/src/test/activity-log/cleanup-lock.test.ts
git commit -m "fix: make activity log cleanup locking safe"
```

## Task 3: Correct FE mutation errors and job lifecycle

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-service`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/activity-log/use.activity-log.ts`
- Modify: `apps/web/src/features/activity-log/activity-log.service.ts`
- Modify: `apps/web/src/features/activity-log/components/clean-dialog.tsx`
- Test: add `apps/web/src/test/activity-log/activity-log.hooks.test.tsx`

- [ ] **Step 1: Write failing hook tests.** Cover 409 as an explicit conflict message, non-409 `ApiClientError` as global error state, no status request when `jobId` is null, polling stop on `completed`/`failed`, and list invalidation once per terminal job.

- [ ] **Step 2: Run the focused FE hook tests and verify the current error/type behavior.**

Run: `cd apps/web && bun test src/test/activity-log/activity-log.hooks.test.tsx`

Expected: tests expose the legacy error generic/path and lifecycle gaps.

- [ ] **Step 3: Replace the legacy mutation error contract.** Use `ApiClientError` as the mutation error generic. Remove `ResponseError` and `FetchError` from activity-log hook code. Keep 409 handling explicit and route other errors through the current global error state. Do not introduce manual toast behavior in the service.

- [ ] **Step 4: Remove the forced nullable-job cast.** Use a type-safe disabled query approach such as `skipToken` or a query factory that only constructs the request when a non-null job ID exists. Keep the existing status key family and terminal polling behavior.

- [ ] **Step 5: Preserve job visibility while processing.** Prevent Escape, outside click, close button, and footer close from calling `resetJob()` while the job is active. Closing must either be blocked with a clear UI message or status polling must move to a persistent surface; choose the smallest approach consistent with the existing dialog API.

- [ ] **Step 6: Run the focused FE hook tests again.**

Run: `cd apps/web && bun test src/test/activity-log/activity-log.hooks.test.tsx`

Expected: all hook and lifecycle cases pass.

- [ ] **Step 7: Commit the hook/lifecycle change.**

```bash
git add apps/web/src/features/activity-log/use.activity-log.ts apps/web/src/features/activity-log/activity-log.service.ts apps/web/src/features/activity-log/components/clean-dialog.tsx apps/web/src/test/activity-log/activity-log.hooks.test.tsx
git commit -m "fix: preserve activity log cleanup status"
```

## Task 4: Bring clean dialog and filters onto the FE component/form contract

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/activity-log/components/clean-dialog.tsx`
- Modify: `apps/web/src/features/activity-log/components/filter-bar.tsx`
- Modify: `apps/web/src/features/activity-log/components/index.tsx`
- Test: add or extend `apps/web/src/test/activity-log/activity-log.components.test.tsx`

- [ ] **Step 1: Write failing component tests.** Cover `SelectFilter` selection/clear, filter reset, clean `days` minimum validation, server validation mapping to the `days` field, mode selection, confirmation text, disabled submit, and selected-mode rendering.

- [ ] **Step 2: Run the focused component tests and verify the current implementation fails the intended conventions/behaviors.**

Run: `cd apps/web && bun test src/test/activity-log/activity-log.components.test.tsx`

Expected: tests fail for the current raw select, raw mode buttons, and non-form days field where those behaviors are asserted.

- [ ] **Step 3: Convert the `days` field to the standard form flow.** Create the smallest form type needed from the shared `RequestActivityLogSchema`; use `useForm` + `zodResolver`, wrap the dialog content with `Form`, bind `days` with `InputForm`, and submit a strictly typed `RequestActivityLogDTO`. Keep `confirm` UI-only unless a form-only extension is needed for validation display.

- [ ] **Step 4: Handle form/API errors.** Pass `ApiClientError` failures through `handleApiFormError(error, form.setError)` and use the global error atom only for unmapped errors. Preserve the explicit `HAPUS SEMUA` confirmation requirement.

- [ ] **Step 5: Replace raw UI primitives.** Replace activity `Select` with `SelectFilter` using `LOG_ACTIVITIES` options and `onReset`. Replace both mode-selector raw buttons with `Button` variants while preserving destructive styling for “Semua log”. Remove imports made unused by the change.

- [ ] **Step 6: Implement date-control policy.** Keep the existing native date input only if it is documented as the deliberate filter exception; otherwise use a minimal non-RHF wrapper around the existing Calendar/Popover pattern. Do not create a duplicate wire schema. Ensure invalid date ranges show an error and do not trigger a query.

- [ ] **Step 7: Run the focused component tests again.**

Run: `cd apps/web && bun test src/test/activity-log/activity-log.components.test.tsx src/test/activity-log/activity-log.filter.test.tsx`

Expected: all form, filter, mode, reset, date-range, and accessibility behavior tests pass.

- [ ] **Step 8: Commit the FE component/form change.**

```bash
git add apps/web/src/features/activity-log/components/clean-dialog.tsx apps/web/src/features/activity-log/components/filter-bar.tsx apps/web/src/features/activity-log/components/index.tsx apps/web/src/test/activity-log/activity-log.components.test.tsx apps/web/src/test/activity-log/activity-log.filter.test.tsx
git commit -m "fix: align activity log controls with form patterns"
```

## Task 5: Align pagination contract and add retention hardening

**REQUIRED SKILL:** `backend-service`, `backend-schema-dto`, `backend-type-safety`, `backend-testing`, `frontend-service`, `frontend-schema-dto`

**Files:**
- Modify: `apps/api/src/modules/application/activity-log/activity-log.service.ts`
- Modify: `packages/shared/src/activity-log/activity-log.schema.ts` only if the product explicitly keeps a response query field
- Modify: `apps/web/src/features/activity-log/activity-log.service.ts` only if response/query types change
- Test: `apps/api/src/test/activity-log/service.test.ts`, `apps/api/src/test/activity-log/route.test.ts`

- [ ] **Step 1: Write a failing response-shape assertion.** Parse the list response data with the canonical `PaginatedResponse<ResponseActivityLogDTO, QueryActivityLogDTO>` contract (or an equivalent shared Zod envelope) and assert the selected contract is the same one used by the service return type.

- [ ] **Step 2: Remove the competing list contract.** Align the activity-log list response with the repository-wide `PaginatedResponse` convention, preserving `query` because the canonical type includes it, or deliberately add and validate `query` in the feature schema. Do not leave the service return type and feature schema disagreeing.

- [ ] **Step 3: Decide and enforce the retention policy.** Prefer a documented upper bound for `days` in the shared request schema. If business requirements do not allow a cap, require an explicit near-total deletion confirmation or expose an affected-row preview before enqueueing. Keep `mode: "all"` as the only unconditional purge path.

- [ ] **Step 4: Run backend contract tests.**

Run: `cd apps/api && bun test src/test/activity-log/schema.test.ts src/test/activity-log/service.test.ts src/test/activity-log/route.test.ts`

Expected: response shape, retention boundaries, and existing endpoint behavior pass.

- [ ] **Step 5: Commit the response/retention change.**

```bash
git add apps/api/src/modules/application/activity-log/activity-log.service.ts packages/shared/src/activity-log/activity-log.schema.ts apps/web/src/features/activity-log/activity-log.service.ts apps/api/src/test/activity-log/service.test.ts apps/api/src/test/activity-log/route.test.ts
git commit -m "fix: keep activity log response contract explicit"
```

## Task 6: Full verification and review gates

**REQUIRED SKILL:** `backend-code-review`, `frontend-code-review`, `backend-security-review`, `frontend-security-review`, `verification-before-completion`

- [ ] **Step 1: Run all activity-log backend tests.**

Run: `cd apps/api && bun test src/test/activity-log`

Expected: exit code 0 with no failed tests.

- [ ] **Step 2: Run all activity-log frontend tests.**

Run: `cd apps/web && bun test src/test/activity-log`

Expected: exit code 0 with no failed tests.

- [ ] **Step 3: Run affected checks and gates.**

Run: `bun run check`

Run: `bun run gate`

Expected: typecheck, conventions, architecture, security, and test gates pass with no new warnings attributable to activity-log.

- [ ] **Step 4: Perform BE review.** Verify explicit route permissions and validation middleware, no unconditional lock delete, no malformed payload reaching deletion, no new raw SQL interpolation, no `any`/lazy `unknown`, and response shape matches the shared schema.

- [ ] **Step 5: Perform FE review.** Verify no `FetchError`/`ResponseError`, explicit mutation generic, no forced nullable-job cast, `Form`/`InputForm` usage for `days`, `SelectFilter`, `Button`, no local wire-schema mirror, no `z.coerce.*`, and cleanup status remains observable.

- [ ] **Step 6: Verify the final diff and working tree.**

Run: `git diff --check`

Run: `git status --short --branch`

Expected: no whitespace errors; only intended activity-log remediation files are changed; no uncommitted generated artifacts remain.

## Backend SOP Compliance

| Rule (ID) | Applies? | How the plan satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | Task 1/5 keep wire schemas in shared and API schema as re-export; queue payload schema is explicitly BE-internal. |
| Schema 4-pair + Iron Law (R005) | Yes | No derived wire exports are added; existing Request/Response/Query/Param pairs remain canonical. |
| Mutation handler logActivity (R002) | N/A | This remediation does not add a mutating business endpoint; cleanup audit logging already occurs in the worker. |
| ≥2 mutations → `$transaction` (R003) | N/A | No new multi-mutation service function is introduced. |
| Single mutation try/catch (R007) | N/A | Existing cleanup uses `deleteMany`/TRUNCATE, which do not use the guarded single-record mutation pattern. |
| ApiResponse not `c.json` (R004) | Yes | Controller changes retain `sendSuccess`; no raw response path is planned. |
| Route default export (R006) | Yes | Existing route default export remains unchanged. |
| DB isolation — only service touches Prisma (D1) | Yes | Queue/controller changes do not import Prisma; activity-log DB behavior remains in service. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Changes stay within existing activity-log layers and queue; no repository or cross-feature service is added. |
| Index design | N/A | No new `where`/`orderBy` column is introduced. |
| Raw SQL safety | Yes | Existing fixed tagged `TRUNCATE` remains parameter-free; no interpolated identifier or unsafe SQL is added. |
| HTTP status codes | Yes | Existing 202 enqueue, 200 reads, 409 lock conflict, and validation statuses remain explicit. |
| Type safety — no any/lazy unknown (R001) | Yes | Queue data is narrowed through Zod; no new `any`, lazy `unknown`, or unchecked double cast is allowed. |
| No `z.coerce.*` (R009/F007) | Yes | Numeric/date conversion happens at the FE boundary and query boundary helpers; schemas remain strict. |
| Testing — unit + integration | Yes | Tasks 1/2/5 add service/processor/lock tests and route tests; Task 6 runs the full activity-log suites. |
| Import pipeline | N/A | Activity-log cleanup is not a file import pipeline. |
| Export CSV | N/A | Activity-log remediation adds no export endpoint. |

## Frontend SOP Compliance

| Rule (ID) | Applies? | How the plan satisfies it |
|---|---|---|
| Type safety — no any/as any/Record<string, any>/bare Function (F001) | Yes | Tasks 3/4 remove the activity-log forced nullable cast and use typed form/hook boundaries; no new escape hatch is allowed. |
| Return type `unknown` (F006) | Yes | Service methods keep explicit DTO returns; no exported `unknown` return is added. |
| Mutation-hook naming (F002) | Yes | Existing `useCleanActivityLogs` is an action hook and remains action-scoped; no bare read hook is used for mutation. |
| Component ≤400 lines (F003, advisory) | Yes | The existing dialog/filter files remain small; no large new component is introduced. |
| `useMutation` explicit generic (F004) | Yes | Task 3 uses `useMutation<CleanEnqueueResult, ApiClientError, RequestActivityLogDTO>`. |
| No schema mirror (F005, blocking) | Yes | Task 4 imports the shared request schema and only permits a minimal form-only extension. |
| No `z.coerce.*` (F007, blocking) | Yes | Task 1/4 convert values at input boundaries and do not add coercion. |
| No cross-feature `.service.ts` import (FS1) | Yes | All FE service imports remain within `features/activity-log`. |
| Layer direction (FL1-FL3) | Yes | Schema → service → queries → hooks → components is preserved. |
| Leaf-prefix naming (FN1) | Yes | No new compound feature filenames are introduced. |

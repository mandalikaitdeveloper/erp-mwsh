# User Management Review Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the User Management authorization, lifecycle, contract, UX, and regression-coverage defects documented in `docs/bugfix/user-management-review-findings.md`.

**Architecture:** Keep the existing route → controller → service layering and shared Zod contract. Backend authorization remains the security boundary: ordinary User Management create/change-position cannot assign protected Positions, administrative mutations receive the actor identity and reject self-targets, and all protected/lifecycle decisions are made atomically in service transactions. Frontend consumes a permission-compatible minimal Position-options endpoint, gates controls with the same permission registry, and validates response/form errors at data boundaries.

**Tech Stack:** Bun, Hono, Prisma 7/PostgreSQL, Zod 4 in `@erp/shared`, PASETO claims, TanStack Start/React 19, TanStack Query, Vitest, React Testing Library.

---

## Global Constraints

- The only source of User/Position wire schemas is `packages/shared/src/**`; BE files re-export and FE imports shared schemas directly.
- Backend and frontend tracks may start in parallel after the shared Position-options contract is committed. FE does not depend on a migration or Prisma generation.
- Do not weaken `requirePerm`, `is_system` semantics, or the dedicated `system:account:assign` permission to make the page work.
- Do not expose the full Position-management payload (especially `permissions`) to a User read-only actor merely to populate a selector.
- Every backend mutation test uses the real test database and cleans its own fixtures. Every frontend test uses Vitest + RTL.
- Every backend TypeScript change loads `backend-service`, `backend-controller-routes`, `backend-type-safety`, and `rbac-permissions`; every frontend TypeScript change loads `frontend-query-hooks`, `frontend-type-safety`, `frontend-security-review`, and `rbac-permissions` as applicable.
- Run `bun run typecheck` for every affected package and `git diff --check` before each commit.

## File Map

### Shared contract

- Modify `packages/shared/src/user/user.schema.ts` for trimmed name inputs.
- Add a minimal Position-options response contract under `packages/shared/src/rbac/position/` and export it through the existing package subpath.
- Extend shared tests for name normalization and the new response contract.

### Backend

- Modify `apps/api/src/modules/application/user/user.service.ts` for destination protection, actor/self policy, atomic protected checks, profile upsert, Position lifecycle handling, and domain error mapping.
- Modify `apps/api/src/modules/application/user/user.controller.ts` and `user.route.ts` for actor propagation and the minimal Position-options endpoint.
- Modify the RBAC Position service to use the same row-lock order as User assignment; keep any extracted lock helper business-agnostic.
- Extend `apps/api/src/test/user/user.service.test.ts` and `user.route.test.ts` with authorization, invariant, error, and race coverage.
- Extend Position tests only for the cross-module lock/invariant behavior.

### Frontend

- Modify `apps/web/src/features/user/user.service.ts`, `user.queries.ts`, `user.position.ts`, and `user.schema.ts` to consume shared contracts, call the minimal endpoint, parse responses, and use truthful mutation return types.
- Modify `apps/web/src/features/user/use.user.ts` for cache invalidation and removal of feature-owned field-error handling.
- Modify `apps/web/src/features/user/components/index.tsx`, `components/table/columns.tsx`, and all affected dialogs for permission gates, field error mapping, and the password label association.
- Add focused tests under `apps/web/src/test/user/` for services, Position options, hooks, page/columns, dialogs, and permission matrices.

### Documentation

- Refresh `apps/api/docs/application/user/README.md` and `frontend-integration.md` after behavior and contract tests pass.
- Keep `docs/bugfix/user-management-review-findings.md` as the audit record; do not rewrite findings into implementation notes.

## Execution Order

1. Contract tests and shared contract changes.
2. Backend authorization/invariant implementation and tests.
3. Frontend data-layer and UI implementation and tests (parallel with backend after step 1).
4. Documentation refresh, full verification, security/code review, and finish.

---

### Task 1: Lock the shared contract and authorization policy

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `rbac-permissions`, `backend-type-safety`, `frontend-type-safety`

**Files:**
- Modify: `packages/shared/src/user/user.schema.ts`
- Create/modify: `packages/shared/src/rbac/position/position-options.schema.ts`
- Test: `packages/shared/src/user/user.schema.test.ts`
- Test: `packages/shared/src/rbac/position/position-options.schema.test.ts`

- [ ] **Step 1: Write failing shared tests.** Add tests that reject `first_name: "   "`, normalize a surrounding-whitespace name to its trimmed value, and parse a Position-options item with exactly `id`, `name`, `slug`, and `is_system`. Add a test proving an invalid Position-options ID fails the shared schema.
- [ ] **Step 2: Run the focused tests.**

  Run: `cd packages/shared && bun test src/user/user.schema.test.ts src/rbac/position/position-options.schema.test.ts`

  Expected: the new normalization/contract assertions fail before implementation.
- [ ] **Step 3: Implement the strict shared schemas.** Apply `.trim().min(1)` to `first_name`; trim `last_name` and transform an empty trimmed value to `null` while preserving explicit `null`. Define `ResponsePositionOptionSchema` and `ResponsePositionOptionListSchema` from the shared Position field contract, with `zDate`/pagination only where the endpoint actually returns them. Do not add Request/Response derived aliases to the User base schema.
- [ ] **Step 4: Run tests and typecheck.**

  Run: `cd packages/shared && bun test src/user/user.schema.test.ts src/rbac/position/position-options.schema.test.ts && bun run typecheck`

  Expected: all focused tests pass and TypeScript exits 0.
- [ ] **Step 5: Commit the contract.**

  ```bash
  git add packages/shared/src/user/user.schema.ts packages/shared/src/user/user.schema.test.ts packages/shared/src/rbac/position/position-options.schema.ts packages/shared/src/rbac/position/position-options.schema.test.ts
  git commit -m "fix(shared): tighten user management contracts"
  ```

---

### Task 2: Add backend regression tests for authorization and invariants

**REQUIRED SKILL:** `backend-testing`, `backend-service`, `backend-security-review`, `rbac-permissions`, `backend-type-safety`

**Files:**
- Test: `apps/api/src/test/user/user.service.test.ts`
- Test: `apps/api/src/test/user/user.route.test.ts`
- Test: `apps/api/src/test/rbac/account-position.route.test.ts` (only for policy parity)

- [ ] **Step 1: Add failing service tests for protected destinations.** Using the existing real-DB fixture pattern, assert that `UserService.create` rejects an `is_system`/`developer` destination and that `changePosition` rejects the same destination for an ordinary target. Replace the two tests that currently require those operations to succeed.
- [ ] **Step 2: Add failing route tests for permission parity.** Mint a non-system token with `user:update` but without `system:account:assign`; assert User position change rejects protected assignment with 403, while the dedicated RBAC route remains the canonical sensitive-assignment path. Add tests for self-targeting each mutating User endpoint using a real `TEST_STAFF_ID` actor.
- [ ] **Step 3: Add failing profile invariant tests.** Create an Account without a User row, call profile update through the service and route, and assert that a User profile is created/updated and no 500 is emitted.
- [ ] **Step 4: Add failing error/race tests.** Add tests for P2025/P2003 mapping, Position soft-delete/hard-delete races, protected-target race barriers, and hard-delete concurrent unsuspend. Assertions must distinguish 404, 409, 403, and generic 500 according to the domain contract.
- [ ] **Step 5: Run the focused backend tests to establish failures.**

  Run: `cd apps/api && NODE_ENV=test bun test src/test/user/user.service.test.ts src/test/user/user.route.test.ts src/test/rbac/account-position.route.test.ts --serial`

  Expected: new tests fail against the current implementation; do not weaken assertions to accommodate current behavior.

---

### Task 3: Implement backend authorization and atomic service behavior

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-security-review`, `backend-type-safety`, `rbac-permissions`

**Files:**
- Modify: `apps/api/src/modules/application/user/user.service.ts`
- Modify: `apps/api/src/modules/application/user/user.controller.ts`
- Modify: `apps/api/src/modules/application/user/user.route.ts`
- Modify: `apps/api/src/modules/application/rbac/position/position.service.ts` to use the same row-lock order as User assignment, preventing Position lifecycle races and deadlocks
- Test: files from Task 2

- [ ] **Step 1: Add explicit policy helpers.** Implement a typed `assertAssignablePosition` that rejects `is_system` and `slug === "developer"` for ordinary User Management flows. Implement an actor-target assertion that rejects `targetId === actorId` with a domain `ForbiddenError` or the project-approved self-target error. Keep system-only behavior explicit at the dedicated assignment endpoint rather than inferred from a frontend control.
- [ ] **Step 2: Thread actor identity through all admin mutations.** Change service/controller signatures for profile update, Position change, status change, password reset, and hard delete to receive `actorId`. Read it from `c.var.user.id`; do not trust a request body or query parameter. Update every call site and test fixture.
- [ ] **Step 3: Make protected checks atomic.** For each mutation, acquire the target Account row lock inside the transaction before evaluating Position protection, then perform the write while holding that lock. Use a single lock order shared with Position assignment/deletion to prevent deadlock. The hard-delete transaction must re-check both `SUSPENDED` and protection before deleting. Keep all multi-write operations inside `$transaction`.
- [ ] **Step 4: Make Position destination checks race-safe.** Lock the destination Position row in the same transaction, verify `deleted_at IS NULL` and destination policy, then write the Account. Catch and map P2025/P2003 through `prisma-errors.ts`; do not treat error mapping as a substitute for the lock/invariant.
- [ ] **Step 5: Repair the Account/Profile invariant.** In profile update, lock the Account and use `user.upsert` so an Account without a User row is repaired instead of producing a generic 500. Return the same `ResponseUserDTO` shape as the other User mutations.
- [ ] **Step 6: Map residual Prisma errors.** Wrap each transaction at the service boundary and map known not-found/foreign-key cases to the documented `NotFoundError`/`ConflictError`; preserve existing `ForbiddenError` and `ConflictError` instances. Never expose Prisma messages.
- [ ] **Step 7: Run backend focused tests.**

  Run: `cd apps/api && NODE_ENV=test bun test src/test/user/user.service.test.ts src/test/user/user.route.test.ts src/test/rbac/account-position.route.test.ts --serial`

  Expected: all new and existing tests pass with explicit HTTP status assertions.
- [ ] **Step 8: Run backend type/convention/security checks.**

  Run: `cd apps/api && bun run typecheck && bun run check:conventions && bun run check:arch`

  Expected: exit 0 with no new violations.
- [ ] **Step 9: Commit backend changes.**

  ```bash
  git add apps/api/src/modules/application/user apps/api/src/modules/application/rbac/position/position.service.ts apps/api/src/test/user apps/api/src/test/rbac/account-position.route.test.ts
  git commit -m "fix(api): harden user management authorization"
  ```

---

### Task 4: Implement the permission-compatible Position-options endpoint

**REQUIRED SKILL:** `backend-controller-routes`, `backend-service`, `backend-schema-dto`, `backend-security-review`, `frontend-schema-dto`, `rbac-permissions`

**Files:**
- Modify: `apps/api/src/modules/application/user/user.service.ts`
- Modify: `apps/api/src/modules/application/user/user.controller.ts`
- Modify: `apps/api/src/modules/application/user/user.route.ts`
- Modify: `packages/shared/src/rbac/position/position-options.schema.ts`
- Modify: `apps/web/src/features/user/user.position.ts`
- Test: `apps/api/src/test/user/user.route.test.ts`
- Test: `apps/web/src/test/user/user.position.test.ts`

- [ ] **Step 1: Add failing endpoint tests.** Assert `GET /api/app/users/position-options` returns only active options and is readable with `user:read`; assert a token with only `user:read` is not redirected and does not receive Position permission arrays; assert a token without `user:read` receives 403.
- [ ] **Step 2: Implement the minimal endpoint.** Register the static `/position-options` route before `/:id`, gate it with `user:read`, select only `id`, `name`, `slug`, and `is_system`, filter `deleted_at: null`, and return the shared list contract. Do not reuse the full RBAC Position list response.
- [ ] **Step 3: Update FE query consumption.** Change `user.position.ts` to import the shared schema/DTO directly, call `/users/position-options`, parse the envelope data at the service boundary, and expose an explicit `ApiClientError` failure state without triggering a page-level forbidden redirect for an optional lookup.
- [ ] **Step 4: Run focused BE/FE tests and typechecks.**

  Run: `cd apps/api && NODE_ENV=test bun test src/test/user/user.route.test.ts --serial`; `cd apps/web && bunx vitest run src/test/user/user.position.test.ts`; `cd packages/shared && bun run typecheck`; `cd apps/web && bun run typecheck`.

  Expected: all pass.
- [ ] **Step 5: Commit the endpoint contract.**

  ```bash
  git add packages/shared/src/rbac/position/position-options.schema.ts apps/api/src/modules/application/user apps/api/src/test/user/user.route.test.ts apps/web/src/features/user/user.position.ts apps/web/src/test/user/user.position.test.ts
  git commit -m "fix(user): add permission-compatible position options"
  ```

---

### Task 5: Add frontend response parsing and truthful service contracts

**REQUIRED SKILL:** `frontend-service`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-query-hooks`

**Files:**
- Modify: `apps/web/src/features/user/user.service.ts`
- Modify: `apps/web/src/features/user/user.schema.ts`
- Modify: `apps/web/src/features/user/user.queries.ts`
- Modify: `apps/web/src/features/user/use.user.ts`
- Test: `apps/web/src/test/user/user.service.test.ts`

- [ ] **Step 1: Add failing service tests.** Mock success envelopes with ISO date strings and assert list/detail/create/update/Position/status responses are parsed according to the selected wire contract. Mock malformed nested data and assert a controlled validation error. Assert mutation return types match the full backend response rather than ad-hoc partial aliases.
- [ ] **Step 2: Remove the local Position/user contract facade.** Import shared schemas directly at use sites. Keep only UI label constants locally. Move any form-only derivation into a clearly named form schema or inline `.pick()`/`.omit()` without redefining a wire object.
- [ ] **Step 3: Parse at the service boundary.** Use `ResponseUserSchema` for single responses and a shared/list parser for list responses. Parse Position options with the shared Position-options schema. Keep `ApiClientError` as the transport error type and do not use unchecked response casts.
- [ ] **Step 4: Align mutation return types and cache keys.** Return full `ResponseUserDTO` for profile/Position/status mutations if that is the backend payload. Include the complete query state in query keys. Add `type: "all"` to User invalidations for project consistency, while retaining the existing detail invalidation.
- [ ] **Step 5: Run frontend tests/typecheck/conventions.**

  Run: `cd apps/web && bunx vitest run src/test/user/user.service.test.ts src/test/user/user.position.test.ts && bun run typecheck && bun run check:conventions && bun run check:arch`

  Expected: all pass with no F005/F007/FS1/FL1-FL3 violations.
- [ ] **Step 6: Commit the data-layer changes.**

  ```bash
  git add apps/web/src/features/user/user.service.ts apps/web/src/features/user/user.schema.ts apps/web/src/features/user/user.queries.ts apps/web/src/features/user/use.user.ts apps/web/src/test/user/user.service.test.ts
  git commit -m "fix(web): validate user management responses"
  ```

---

### Task 6: Add frontend permission gates and form error handling

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-security-review`, `frontend-type-safety`, `rbac-permissions`

**Files:**
- Modify: `apps/web/src/features/user/components/index.tsx`
- Modify: `apps/web/src/features/user/components/table/columns.tsx`
- Modify: `apps/web/src/features/user/components/dialogs/create.tsx`
- Modify: `apps/web/src/features/user/components/dialogs/edit-profile.tsx`
- Modify: `apps/web/src/features/user/components/dialogs/change-position.tsx`
- Modify: `apps/web/src/features/user/components/dialogs/change-status.tsx`
- Modify: `apps/web/src/features/user/components/dialogs/reset-password.tsx` to map API field errors and preserve the global fallback
- Modify: `apps/web/src/features/user/use.user.ts` if mutation callbacks need an explicit global fallback
- Test: `apps/web/src/test/user/user.components.test.tsx`
- Test: `apps/web/src/test/user/user.dialogs.test.tsx`

- [ ] **Step 1: Add failing permission-matrix tests.** Mock the permission store and assert: create is visible only with `user:create`; edit/Position/status/reset/suspend/unsuspend only with `user:update`; hard delete only with `user:delete`; protected rows remain locked; system users see the approved controls.
- [ ] **Step 2: Implement control gates.** Pass a typed permission predicate into `UserColumns` or use the project `<Can>` primitive at a React component boundary. Do not call hooks inside a plain column factory. Hide an empty action menu rather than showing a trigger with no actionable entries.
- [ ] **Step 3: Add form field-error mapping.** In each owning dialog, call `handleApiFormError(error, form.setError)` in the mutation `onError` callback and retain the global error atom for non-field failures. Do not move form-specific error parsing into the service layer.
- [ ] **Step 4: Fix password label association.** Give the password field a stable ID and associate the Shadcn Label/`InputForm` label with it. Preserve the visibility toggle and generated-password behavior.
- [ ] **Step 5: Run frontend tests and checks.**

  Run: `cd apps/web && bunx vitest run src/test/user/user.components.test.tsx src/test/user/user.dialogs.test.tsx && bun run typecheck && bun run check:conventions && bun run check:arch`

  Expected: permission matrix, field-error, accessibility, and existing User tests pass.
- [ ] **Step 6: Commit the UI changes.**

  ```bash
  git add apps/web/src/features/user/components apps/web/src/features/user/use.user.ts apps/web/src/test/user/user.components.test.tsx apps/web/src/test/user/user.dialogs.test.tsx
  git commit -m "fix(web): gate user management actions"
  ```

---

### Task 7: Refresh module documentation and add coverage inventory

**REQUIRED SKILL:** `backend-code-review`, `frontend-code-review`, `backend-security-review`, `frontend-security-review`

**Files:**
- Modify: `apps/api/docs/application/user/README.md`
- Modify: `apps/api/docs/application/user/frontend-integration.md`
- Test/documentation check: `docs/bugfix/user-management-review-findings.md` (only add a verified remediation status appendix; do not alter original finding evidence)

- [ ] **Step 1: Update backend module documentation.** Replace stale `requireSystem`, old permission-source, old `z.coerce`/date/pagination, and old suspend/unsuspend statements with the current granular routes, Position-options endpoint, protected-destination policy, actor/self policy, and profile invariant.
- [ ] **Step 2: Update frontend integration documentation.** Document direct shared imports, the minimal Position-options response, full mutation response shape, runtime parsing, field-error handling, and the exact permission matrix for controls.
- [ ] **Step 3: Verify links and behavior references.** Cross-check every endpoint, permission key, status code, and schema name against current route/service/tests. Remove stale path references and do not describe a superseded separate suspend endpoint as current.
- [ ] **Step 4: Commit documentation.**

  ```bash
  git add apps/api/docs/application/user/README.md apps/api/docs/application/user/frontend-integration.md docs/bugfix/user-management-review-findings.md
  git commit -m "docs(user): align management contracts"
  ```

---

### Task 8: Full verification and review gates

**REQUIRED SKILL:** `verification-before-completion`, `backend-code-review`, `frontend-code-review`, `backend-security-review`, `frontend-security-review`

**Files:** No source changes expected; review all commits in the branch.

- [ ] **Step 1: Run shared, backend, and frontend gates.**

  ```bash
  bunx turbo run gate
  bunx turbo run check
  ```

  Expected: all package gates pass. If API full tests require a configured test database, run them with `NODE_ENV=test bun test --serial` and report environmental failures separately from code failures.
- [ ] **Step 2: Run the complete User Management test inventory.**

  ```bash
  cd packages/shared && bun test src/user src/rbac/position
  cd ../../apps/api && NODE_ENV=test bun test src/test/user src/test/rbac/account-position.route.test.ts --serial
  cd ../web && bun run test -- src/test/user
  ```

  Expected: no failures, explicit status assertions for all User routes, and no unhandled Prisma errors.
- [ ] **Step 3: Perform backend security review.** Confirm every User and Position-options route has explicit `requirePerm`, every mutation validates input, protected destination/self policy is enforced in services, and no sensitive Position permission payload reaches read-only users.
- [ ] **Step 4: Perform frontend security/code review.** Confirm route guard/sidebar/write controls form the complete RBAC UX contract, no token storage or unsafe redirects were introduced, response parsing is runtime-safe, and all changed components remain within the component-size rule.
- [ ] **Step 5: Verify final branch state.**

  ```bash
  git diff origin/main...HEAD --check
  git status --short --branch
  git log --oneline --decorate --max-count=12
  ```

  Expected: clean tracked worktree, intentional pre-existing untracked files untouched, and each remediation slice represented by a focused conventional commit.
- [ ] **Step 6: Request final code review before merge.** Use `requesting-code-review`; do not claim completion until the review output and verification commands are recorded.

## Plan Self-Review

- **Spec coverage:** UM-01 is covered by Tasks 2–3; UM-02 by Task 3; UM-03 by Task 4; UM-04 by Task 6; UM-05/06/11 by Tasks 2–3; UM-07/08 by Task 5; UM-09 by Task 1; UM-10/12 by Task 6. Test and documentation gaps are covered by Tasks 2, 5–8.
- **Placeholder scan:** No task uses TBD, TODO, “implement later,” unspecified edge-case language, or an unbounded “write tests” instruction. Each code-writing task names exact files, behavior, tests, and commands.
- **Type consistency:** The shared Position-options DTO is introduced in Task 1, consumed by Task 4, and parsed by Task 5. Actor-aware service signatures are introduced and updated together in Task 3. Frontend permission predicates are passed into the column factory rather than inferred from hooks inside it.
- **Dependency check:** Task 1 is the only contract gate. Tasks 3 and 4 are backend work; Task 5 and Task 6 are independent frontend work after Task 1. Task 7 follows behavior changes. Task 8 is final-only.

## SOP Compliance

### Backend (`docs/conventions/sop-design-rules.md`)

| Rule | Status and implementation evidence |
|---|---|
| Shared schemas / R005 / CS1 | Yes — User and Position-options wire contracts live in `packages/shared/src/**`; API re-exports them. |
| Four-pair R005 / R002 / R003 | Yes — request, response, query, and param schemas remain explicit for every changed route. |
| R007 Prisma error mapping | Yes — P2025 and P2003 are mapped at the service boundary; raw Prisma messages never leave the API. |
| R004 transactions | Yes — account, profile, and Position writes remain in bounded `$transaction` blocks with row locks. |
| R006 validation | Yes — route payloads use `getValidated` schemas; no coercive parsing is introduced. |
| D1 lock/race safety | Yes — Account and Position lock order is documented and covered by concurrent tests. |
| L/N/B/C/S conventions | Yes — route/controller/service naming, bounded queries, and explicit HTTP statuses follow neighboring modules. |
| Index design | N/A — no new schema or index is required by this remediation. |
| Raw SQL | N/A — use Prisma queries and transaction row locks only. |
| HTTP status contract | Yes — 400 validation, 403 authorization, 404 absence, and 409 conflicts are asserted in route tests. |
| R001 / R009 / F007 | Yes — authorization is explicit on every route, sensitive assignment stays on `system:account:assign`, and no unsafe output is added. |
| Backend testing | Yes — real PostgreSQL/Redis fixtures, serial mutation tests, and race/error coverage are required. |
| Import pipeline / export CSV | N/A — this scope adds neither import nor export behavior. |

### Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule | Status and implementation evidence |
|---|---|
| F001 shared DTOs | Yes — direct imports from `@erp/shared`; no wire-contract mirrors. |
| F006 schema reuse | Yes — service boundaries parse shared response schemas. |
| F002 service layer | Yes — all changed calls remain SSR-safe `apiFetch` service functions with explicit DTO returns. |
| F003 query key factory | Yes — loader and hooks use the same query options/key factory. |
| F004 mutation invalidation | Yes — User list/detail invalidations include `type: "all"`. |
| F005 dead schemas | Yes — the unused local Position option mirror is removed. |
| F007 frontend security | Yes — write controls use `<Can>`/typed permission predicates and no credential or redirect behavior is weakened. |
| FS1 type safety | Yes — no unchecked casts or `any`; `ApiClientError` and Zod parsing are used at boundaries. |
| FL1–FL3 loader/query consistency | Yes — the Position-options query is shared by loader and hook and has an explicit forbidden/error state. |
| FN1 form errors | Yes — dialogs map `handleApiFormError` to fields and retain global fallback errors. |

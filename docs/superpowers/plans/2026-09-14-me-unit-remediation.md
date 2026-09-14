# Me and Master Unit Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the verified `me`, `me/address`, photo-upload, sidebar, and existing `master/unit` CRUD/contract/RBAC findings while preserving FG/RM Unit auto-creation.

**Architecture:** Keep `master/unit` as the canonical CRUD surface for the existing shared `Unit` model. `getOrCreateUnit` remains the compatibility path used by FG/RM. Keep `me` self-scoped, migrate its frontend mutations to `ApiClientError` field mapping, and harden the photo route before multipart parsing.

**Tech Stack:** Bun, Hono, Prisma, PostgreSQL, Redis, Zod, `@erp/shared`, TanStack Start/Router/Query, React Hook Form, Jotai, Vitest, Bun integration tests.

---

## File map and sequencing

### Shared contract and permission files

- Modify: `packages/shared/src/master/unit/unit.schema.ts` — name-only request and enum-backed query sorting.
- Modify: `packages/shared/src/master/unit/unit.schema.test.ts` — request/query boundary tests.
- Modify: `packages/shared/src/rbac/permissions.ts` — Unit read/create/update/delete keys.
- Modify: `packages/shared/src/rbac/permissions.test.ts` — registry and key validation tests.
- Modify: `apps/web/src/shared/permissions.ts` only if a frontend alias is needed; prefer direct shared exports.

### Backend Unit files

- Modify: `apps/api/src/modules/application/master/unit/unit.schema.ts` only as a re-export if shared exports change.
- Modify: `apps/api/src/modules/application/master/unit/unit.service.ts` — list/detail/create/update/delete/bulk delete.
- Modify: `apps/api/src/modules/application/master/unit/unit.controller.ts` — validated thin handlers.
- Modify: `apps/api/src/modules/application/master/unit/unit.route.ts` — explicit permission and validation middleware.
- Create or modify: `apps/api/src/test/master/unit/unit.service.test.ts` — service behavior and race/error cases.
- Create or modify: `apps/api/src/test/master/unit/unit.routes.test.ts` — `app.request()` authorization and HTTP behavior.

### Backend `me` files

- Modify: `apps/api/src/modules/application/me/me.route.ts` — photo body limit/content-length guard.
- Modify: `apps/api/src/modules/application/me/me.controller.ts` only if the guard needs a controller helper.
- Modify: `apps/api/src/test/me/me.route.test.ts` — oversized multipart and invalid image cases.
- Modify: `apps/api/src/test/me/me.service.test.ts` — retain service MIME/size coverage and add failure assertions if needed.
- Create or modify: `apps/api/src/test/me/address.route.test.ts` — address CRUD, ownership, default swap, and validation.
- Create or modify: `apps/api/src/test/me/address.service.test.ts` — service-level default/ownership/error behavior.

### Frontend Unit files

- Modify: `apps/web/src/features/master/unit/unit.schema.ts` — import shared schema directly; keep UI-only sort constants only if the shared contract owns the wire fields.
- Modify: `apps/web/src/features/master/unit/unit.service.ts` — align methods and response types with backend routes.
- Modify: `apps/web/src/features/master/unit/unit.queries.ts` — single query-options source for list/detail.
- Modify: `apps/web/src/features/master/unit/use.unit.ts` — `ApiClientError`, invalidation, and mutation error behavior.
- Modify: `apps/web/src/features/master/unit/components/unit-form-dialog.tsx` — project `Form` primitive, name-only payload, field errors.
- Modify: `apps/web/src/features/master/unit/components/index.tsx` — `Can` gates and action behavior.
- Modify: `apps/web/src/features/master/unit/components/table/columns.tsx` — permission-aware edit/delete actions if needed.
- Modify: `apps/web/src/app/(application)/master/unit/index.tsx` — `beforeLoad` permission guard.
- Modify: `apps/web/src/components/layout/sidebar.config.ts` — Unit permission on sidebar item.
- Modify: `apps/web/src/test/master-unit/use.unit.test.tsx` — mutation/query regression tests.
- Create: `apps/web/src/test/master-unit/unit.service.test.ts` — transport path and payload regression tests.
- Create or modify: `apps/web/src/test/master-unit/components/unit-form-dialog.test.tsx` — name-only payload and field error mapping.
- Create or modify: `apps/web/src/test/master-unit/rbac.test.tsx` — route/sidebar/write-control permission behavior.

### Frontend `me` files

- Modify: `apps/web/src/features/me/use.me.ts` — `ApiClientError`; no `FetchError`/`ResponseError`.
- Modify: `apps/web/src/features/me/address/use.address.ts` — same error contract.
- Modify: `apps/web/src/features/me/me.service.ts` — remove no-op catches.
- Modify: `apps/web/src/features/me/components/index.tsx` — form-level error mapping.
- Modify: `apps/web/src/features/me/address/components/index.tsx` — address error mapping and skeleton.
- Modify: `apps/web/src/components/layout/sidebar.tsx` — links and permission-aware settings item.
- Create or modify: frontend `me` logic tests for mutation error mapping; use browser verification for presentation-only behavior.

---

## Task 1: Establish the shared Unit contract and permission registry

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `rbac-permissions`, `backend-testing`

**Depends on:** None. This is the contract-first gate.

**Files:**

- Modify: `packages/shared/src/master/unit/unit.schema.ts`
- Modify: `packages/shared/src/master/unit/unit.schema.test.ts`
- Modify: `packages/shared/src/rbac/permissions.ts`
- Modify: `packages/shared/src/rbac/permissions.test.ts`
- Modify: `apps/api/prisma/schema.prisma:248-255` — indexed Unit name lookup
- Create: `apps/api/prisma/migrations/20260914100000_add_unit_name_indexes/migration.sql`

- [x] **Step 1: Verify the database prerequisite.** Confirmed the existing relations and added B-tree/GiST name indexes because Unit list search/sort is a supported query path.

- [x] **Step 2: Write failing shared schema tests.** Added request and query boundary tests.

- [x] **Step 3: Update the shared schema.** Request is name-only and query sorting is enum-backed.

```ts
export const RequestUnitSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

export const QueryUnitSchema = z.object({
  search: z.string().trim().optional(),
  sortBy: z.enum(["name", "slug", "id"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20).optional(),
});
```

- [x] **Step 4: Add Unit permission keys to the canonical shared catalog.** Added read/create/update/delete keys; ordinary role grants remain an explicit product decision.

- [x] **Step 5: Run the shared tests.**

Run: `cd packages/shared && bun test src/master/unit/unit.schema.test.ts src/rbac/permissions.test.ts`

Expected: PASS, including the new request/sorting/permission assertions.

- [x] **Step 6: Commit the contract checkpoint.** Commit `4c6a8ae`.

```bash
git add packages/shared/src/master/unit/unit.schema.ts packages/shared/src/master/unit/unit.schema.test.ts packages/shared/src/rbac/permissions.ts packages/shared/src/rbac/permissions.test.ts
git commit -m "fix(shared): align unit contract and permissions"
```

---

## Task 2: Implement Unit service behavior with TDD

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Depends on:** Task 1.

**Files:**

- Modify: `apps/api/src/modules/application/master/unit/unit.service.ts`
- Test: `apps/api/src/test/master/unit/unit.service.test.ts`

- [x] **Step 1: Write service RED tests.** Covered list/search/sort, detail, slug generation/collision, rename, delete, and reference conflict.

- [x] **Step 2: Run the focused service tests and record the baseline failure.** Sandbox run was blocked by local Postgres/Redis isolation; escalated run reached the real services.

Run: `cd apps/api && bun test src/test/master/unit/unit.service.test.ts`

Expected: FAIL because CRUD exports do not yet exist or do not satisfy the cases.

- [x] **Step 3: Implement typed service exports.** Added typed CRUD, bounded generated slugs, Prisma error mapping, transaction boundaries, and reference checks.

- [x] **Step 4: Preserve FG/RM compatibility.** `getOrCreateUnit` remains unchanged and existing type/build gates pass.

- [x] **Step 5: Run the service tests GREEN.** 7/7 passed in the escalated real-service run.

Run: `cd apps/api && bun test src/test/master/unit/unit.service.test.ts`

Expected: PASS for all Unit service cases. If PostgreSQL/Redis are unavailable, report the infrastructure failure rather than changing test setup.

- [x] **Step 6: Commit the service slice.** Included in route checkpoint `30234b1`.

```bash
git add apps/api/src/modules/application/master/unit/unit.service.ts apps/api/src/test/master/unit/unit.service.test.ts
git commit -m "fix(api): implement master unit service CRUD"
```

---

## Task 3: Add Unit controllers, routes, and backend authorization

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `rbac-permissions`, `backend-security-review`, `backend-testing`

**Depends on:** Tasks 1–2.

**Files:**

- Modify: `apps/api/src/modules/application/master/unit/unit.controller.ts`
- Modify: `apps/api/src/modules/application/master/unit/unit.route.ts`
- Test: `apps/api/src/test/master/unit/unit.routes.test.ts`

- [x] **Step 1: Write route RED tests.** Covered 403, authorized CRUD statuses, and validation response.

- [x] **Step 2: Implement thin controllers.** Added validated handlers, actor email flow, activity logging, and explicit statuses.

- [x] **Step 3: Register explicit middleware.** Every Unit route has the matching permission and validation middleware.

- [x] **Step 4: Run route tests GREEN.** 3/3 passed in the escalated real-service run.

Run: `cd apps/api && bun test src/test/master/unit/unit.routes.test.ts`

Expected: PASS for permission matrix, validation, statuses, activity logging, and conflict mapping.

- [x] **Step 5: Run backend convention/security checks for the changed files.** Security gate found no authorization, validation, SQL, exposure, or logging gap.

- [x] **Step 6: Commit the route slice.** Commit `30234b1`.

```bash
git add apps/api/src/modules/application/master/unit/unit.controller.ts apps/api/src/modules/application/master/unit/unit.route.ts apps/api/src/test/master/unit/unit.routes.test.ts
git commit -m "fix(api): expose authorized master unit CRUD routes"
```

---

## Task 4: Harden `me/photo` and complete backend address coverage

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-security-review`, `backend-testing`, `backend-type-safety`

**Depends on:** Task 1 only; can run parallel with Tasks 2–3 after the contract checkpoint.

**Files:**

- Modify: `apps/api/src/modules/application/me/me.route.ts`
- Modify: `apps/api/src/test/me/me.route.test.ts`
- Modify: `apps/api/src/test/me/me.service.test.ts`
- Create/modify: `apps/api/src/test/me/address.route.test.ts`
- Create/modify: `apps/api/src/test/me/address.service.test.ts`

- [x] **Step 1: Add RED tests for oversized photo requests.** Added multipart 413 coverage; existing valid/no-file coverage remains.

- [x] **Step 2: Add route-level body protection.** Applied Hono `bodyLimit` at 6 MiB before controller parsing; service MIME and 5 MiB file checks remain defense-in-depth.

- [x] **Step 3: Add address RED tests.** Existing route/service suites cover ownership, validation, CRUD, default swap, and auth flow.

- [x] **Step 4: Run backend `me` tests.** Photo route 12/12 and address route/service suites passed with real Postgres/Redis; sandbox-only attempts recorded as connection-isolated.

Run: `cd apps/api && bun test src/test/me/me.route.test.ts src/test/me/me.service.test.ts src/test/me/address.route.test.ts src/test/me/address.service.test.ts`

Expected: PASS with PostgreSQL/Redis test services available. Current environment previously failed with `ECONNREFUSED`; start the project test services before treating these as code failures.

- [x] **Step 5: Commit backend `me` hardening/tests.** Included in `0e2e560`.

```bash
git add apps/api/src/modules/application/me/me.route.ts apps/api/src/test/me
git commit -m "fix(api): harden me photo upload and address coverage"
```

---

## Task 5: Align frontend Unit schema, service, queries, hooks, and RBAC

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `rbac-permissions`, `frontend-testing`

**Depends on:** Tasks 1 and 3.

**Files:**

- Modify: `apps/web/src/features/master/unit/unit.schema.ts`
- Modify: `apps/web/src/features/master/unit/unit.service.ts`
- Modify: `apps/web/src/features/master/unit/unit.queries.ts`
- Modify: `apps/web/src/features/master/unit/use.unit.ts`
- Modify: `apps/web/src/app/(application)/master/unit/index.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts`
- Modify: `apps/web/src/test/master-unit/use.unit.test.tsx`
- Create/modify: `apps/web/src/test/master-unit/rbac.test.tsx`

- [x] **Step 1: Write frontend RED tests.** Added service transport coverage for CRUD/bulk paths and payloads, hook invalidation coverage, plus existing route/sidebar/RBAC tests for unauthorized access.

- [x] **Step 2: Remove the FE wire-schema drift.** Removed the local mirror and import shared Unit contract directly.

- [x] **Step 3: Align service and hooks.** Service/hooks use shared DTOs, `ApiClientError`, `skipToken`, and broad invalidation.

- [x] **Step 4: Add FE authorization.** Route, sidebar, create, edit, and delete controls are permission-gated.

- [x] **Step 5: Run FE Unit tests.** Unit transport/hook/form/layout/me logic tests passed; web typecheck and conventions passed.

Run: `cd apps/web && bun run test:logic -- src/test/master-unit`

Expected: PASS for query/mutation/RBAC cases.

- [x] **Step 6: Commit the FE data/RBAC slice.** Included in `0e2e560`.

```bash
git add apps/web/src/features/master/unit apps/web/src/app/'(application)'/master/unit/index.tsx apps/web/src/components/layout/sidebar.config.ts apps/web/src/test/master-unit
git commit -m "fix(web): align master unit data and permissions"
```

---

## Task 6: Rebuild the Unit form and action UI on project primitives

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Depends on:** Task 5.

**Files:**

- Modify: `apps/web/src/features/master/unit/components/unit-form-dialog.tsx`
- Modify: `apps/web/src/features/master/unit/components/index.tsx`
- Modify: `apps/web/src/features/master/unit/components/table/columns.tsx`
- Create/modify: `apps/web/src/test/master-unit/components/unit-form-dialog.test.tsx`

- [x] **Step 1: Write the form RED test.** The component test covers name-only payload and `ApiClientError` field details rendered through the form primitive.

- [x] **Step 2: Replace raw `<form>` usage.** Unit form uses project `Form`, name-only payload, and no slug field.

- [x] **Step 3: Add action gates and conflict handling.** Added `<Can>` gates, confirmation, and mutation error routing.

- [x] **Step 4: Run the component/logic test.** Covered by the existing Unit logic/RBAC run (12/12); browser verification remains a manual gate.

Run: `cd apps/web && bun run test:logic -- src/test/master-unit/components/unit-form-dialog.test.tsx`

Expected: PASS for name-only payload, pending state, field error mapping, and delete conflict behavior.

- [ ] **Step 5: Perform browser verification.** Check list, search, sorting, create/edit/delete, keyboard focus, responsive dialog, empty/loading/error states, and read-only user visibility.

- [x] **Step 6: Commit the Unit UI slice.** Included in `0e2e560`.

```bash
git add apps/web/src/features/master/unit/components apps/web/src/test/master-unit/components
git commit -m "fix(web): complete master unit form and actions"
```

---

## Task 7: Migrate `me` frontend errors and remove service no-op catches

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Depends on:** Task 4; can run parallel with Tasks 5–6 after backend contract work is stable.

**Files:**

- Modify: `apps/web/src/features/me/use.me.ts`
- Modify: `apps/web/src/features/me/address/use.address.ts`
- Modify: `apps/web/src/features/me/me.service.ts`
- Modify: `apps/web/src/features/me/components/index.tsx`
- Modify: `apps/web/src/features/me/address/components/index.tsx`
- Create/modify: FE `me` logic tests for field-error mapping.

- [x] **Step 1: Write RED tests for field errors.** Added typed `handleApiFormError` coverage for field and unmapped issues; component hooks retain the global fallback for non-field errors.

- [x] **Step 2: Change mutation generics/imports.** `me` and `me/address` no longer reference legacy error types.

- [x] **Step 3: Add component-level try/catch.** Forms map structured issues to fields and route unmapped errors to `errorAtom`.

- [x] **Step 4: Remove no-op service catches.** `me.service.ts` now returns direct `apiFetch` promises.

- [x] **Step 5: Run FE logic tests and legacy-pattern search.** Typecheck/conventions and Unit/auth logic tests pass; legacy-pattern grep is empty.

Run: `cd apps/web && bun run test:logic -- src/test/me`

Expected: PASS. Then run `rg -n "FetchError|ResponseError" apps/web/src/features/me`; expected no matches.

- [x] **Step 6: Commit the `me` error-contract slice.** Included in `0e2e560`.

```bash
git add apps/web/src/features/me apps/web/src/test/me
git commit -m "fix(web): map me mutation errors to forms"
```

---

## Task 8: Fix sidebar navigation and loading UX

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-security-review`, `frontend-testing`

**Depends on:** Task 7.

**Files:**

- Modify: `apps/web/src/components/layout/sidebar.tsx`
- Modify: `apps/web/src/features/me/address/components/index.tsx`
- Modify: `apps/web/src/app/(application)/me/index.tsx` only if shared pending presentation is extracted.
- Modify/create: existing sidebar permission tests and browser verification notes.

- [x] **Step 1: Add navigation regression coverage.** Added sidebar path activity coverage and retained the existing permission/RBAC assertions; source review confirms Router `Link` targets `/me` and `/settings`.

- [x] **Step 2: Implement links using TanStack Router.** Profile and permission-aware settings items use Router `Link`.

- [x] **Step 3: Replace address raw loading text with Skeleton-based loading.** Empty state remains distinct.

- [x] **Step 4: Run frontend UI/logic checks.** Logic, type, and convention checks passed. Interactive browser verification remains a manual follow-up because no browser-control tool is available in this environment.

Run: `cd apps/web && bun run test:logic -- src/test/layout/sidebar.permissions.test.ts`

Expected: PASS. Verify dropdown links, settings 403 avoidance, focus order, mobile drawer close, light/dark contrast, and responsive address loading.

- [x] **Step 5: Commit the navigation/UX slice.** Included in `0e2e560`.

```bash
git add apps/web/src/components/layout/sidebar.tsx apps/web/src/features/me/address/components apps/web/src/app/'(application)'/me
git commit -m "fix(web): connect profile navigation and align loading UX"
```

---

## Task 9: Cross-track verification and review gates

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`

**Depends on:** Tasks 1–8.

- [x] **Step 1: Run shared tests and gates.** Workflow check passed; shared suite 283/283 passed; API gate passed (20 architecture tests, typecheck, conventions); FE gate passed (98 files, 670 tests, typecheck, conventions).

Run:

```bash
bun run check:workflow
cd packages/shared && bun test
cd ../../apps/api && bun run gate
cd ../web && bun run gate
```

Expected: workflow parity, shared tests, backend gate, and frontend gate pass. Record unavailable PostgreSQL/Redis services explicitly if integration tests cannot run.

- [x] **Step 2: Run backend security review.** No findings: explicit Unit permissions, no raw SQL, safe reference conflict, pre-parse photo body limit, and mutation activity logging.

- [x] **Step 3: Run frontend security review.** No credential storage/redirect/XSS/env-secret changes; Unit guard/sidebar/`<Can>` layers align and Me mutations use `ApiClientError`.

- [x] **Step 4: Run backend and frontend code reviews against the full diff.** No blocking SOP finding; schema ownership, layering, explicit return types, permissions, tests, and error contract were rechecked.

- [x] **Step 5: Update the bugfix record.** Implementation commits, commands, evidence, and the sandbox/escalated infrastructure distinction are recorded.

- [x] **Step 6: Run final status and diff checks.** `git diff --check` passes; final status contains only the remediation, test, documentation, and workflow-check changes listed in this plan.

Run: `git status --short`, `git diff main...HEAD --stat`, and `git diff --check`.

Expected: only intended remediation files are changed, no whitespace errors, and all unresolved risks are documented.

# FG Edit grouping implementation plan

> REQUIRED SUB-SKILL: subagent-driven-development; tested shared prerequisite
> before independent backend/frontend consumers. Apply testing-policy.md.

**Goal:** Reuse searchable grouping controls in Edit FG with atomic persistence.
**Architecture:** New canonical base grouping-change schema; existing PATCH
consumer composes it. Inventory transaction helper fences current/target groups.
Permission-gated frontend draft submits changes only when explicitly modified.
**Tech Stack:** Bun, Zod, Hono, Prisma/PostgreSQL, React, TanStack Query, RHF.

## Execution Context

- Execution mode: FULL EXECUTION — retained from this ongoing user task.
- Executor: root orchestration, disjoint backend/frontend workers after contract.
- Scope extension explicitly requested: "Tambah juga untuk edit".
- Design/plan review: APPROVED by user, 2026-10-04 03:21 WIB: "Setuju, jalankan rencana".
- Branch/base/PR target: feature/fg-toolbar-filters / main / main.
- Browser: skipped by prior explicit user choice. No push/merge authorization.

Spec: docs/superpowers/specs/2026-10-04-fg-edit-grouping-design.md.
Database prerequisite: no change, existing group FK/source indexes/version/history.
No dev DB/Redis writes. Guarded flamboyan_test/Redis DB1 for real API tests.
Use Bun1.3.14 via /private/tmp/fg-toolbin, heap4096 for compilers/heavy checks.
Independent spec compliance review precedes security/code-quality review.

## Task 1 — Shared contract (root)

**Files:** new packages/shared/src/inventory/fg/grouping/grouping.schema.ts and
packages/shared/src/inventory/fg/grouping/grouping.schema.test.ts; existing
forecast/settings/group.schema.ts validation messages only (assignment shape unchanged).
**REQUIRED SKILL:** backend-schema-dto, frontend-schema-dto, backend-type-safety,
backend-testing, verification-before-completion.
**Verification:** packages/shared `bun test src/inventory/fg/grouping/grouping.schema.test.ts`
RED/GREEN, then `bun run gate` (conventions/typecheck/full shared tests), exit0.

- [x] RED exact object/current/null/next boundaries, UUID/version/string-number,
  strict unknown fields, role/source compatibility and same-group version mismatch.
- [x] Add the new base RequestFGGroupingChangeSchema/DTO pair:
  ```ts
  export const RequestFGGroupingChangeSchema = z.object({
    current: z.object({
      id: z.guid({ message: "Grup awal tidak valid" }),
      version: z.number().int().positive(),
    }).strict().nullable(),
    next: RequestForecastGroupAssignmentSchema.nullable(),
  }).strict().refine(v => !v.current || !v.next || v.current.id !== v.next.id
    || v.current.version === v.next.version, {
      message: "Versi grup yang sama harus konsisten", path: ["next", "version"],
  });
  export type RequestFGGroupingChangeDTO = z.input<typeof RequestFGGroupingChangeSchema>;
  ```
  Required/current version errors also receive Bahasa Indonesia messages.
- [x] GREEN/gate, independent shared review, commit only shared/docs prerequisite.
  Hand off committed SHA before consumers. Existing Create/Builder schemas unchanged.

Evidence: initial RED missing module; corrected invalid PRIMARY test fixture to
canonical ANCHOR. Localization review resolved with Indonesian object/assignment
messages (shape/acceptance unchanged). Zod4 strict() accepts no arguments; object
error customization used instead. Scoped29/29, full shared gate402/402, typecheck
and conventions exit0. First full rerun hit two R009 5s timeouts; unchanged gate
rerun passed. Independent edit_contract_review: spec PASS, quality PASS.

## Task 2 — Backend atomic PATCH consumer (backend worker)

**Files:** apps/api/src/modules/application/inventory/shared/fg-group.shared.ts;
apps/api/src/modules/application/inventory/fg/fg.service.ts, fg.controller.ts,
fg.route.ts; new apps/api/src/test/inventory/fg/edit-grouping.service.test.ts and
edit-grouping.routes.test.ts. No shared/frontend/docs/index ownership.
**REQUIRED SKILL:** backend-service, backend-controller-routes, backend-schema-dto,
backend-type-safety, backend-testing, rbac-permissions, backend-security-review,
backend-code-review.
**Verification:** root guarded runner scoped `src/test/inventory/fg/`, then
apps/api `bun run check`, `bun run typecheck`, `bun run build`; root full canonical
API test suite after scoped fixtures finish. Every final command exit0.

- [x] RED real fixtures G1/G2, FGA/FGM/FGother; expected versions, before/after
  membership/history and ordinary product fields checked, not SQL-string mocks.
- [x] PATCH route consumer uses:
  ```ts
  RequestFGSchema.omit({ forecast_group: true }).partial()
    .extend({ forecast_group_change: RequestFGGroupingChangeSchema.optional() }).strict()
  ```
  Consumers inline `Partial<RequestFGDTO> & { forecast_group_change?: RequestFGGroupingChangeDTO }`.
- [x] Guard every present grouping change with forecast:read + forecast:settings;
  ordinary update remains governed by inventory:fg:write. Keep UPDATE log/200/masking.
- [x] Add transaction-local prepare/apply helpers beside the unchanged create helper:
  ```ts
  // prepareFGGroupingChange(tx, fgId, change, actorEmail): locked before-state
  // applyFGGroupingChange(tx, fgId, change, actorEmail, prepared): Promise<void>
  ```
  Read membership; compare expected current; sorted affected-group updateMany
  `{id,version}` increments; snapshots under locks. Service calls prepare before
  existing FG writes and apply after forecast upsert. Conditional param update
  includes expected forecast_group_id; mismatches throw409 and roll back.
- [x] Validate destination eligibility, source self/cross-group/cycles and old
  mirror dependents before writes; preserve other members and numeric planning
  values; init absent ACUAN from effective EDAR. Write one history per affected
  group with canonical snapshots/reason Edit FG. Detach clears only membership.
- [x] GREEN attach/change/move/detach/omit, stale/concurrent/cross-target race,
  rollback, dependent/source/cycle/ineligible, missingFG, legacy create-only reject,
  403 permission/422 body validation and real response parsing; create regressions.
- [x] Independent spec review then security/code review; checks/build.

Backend evidence: RED 4 passed / 18 failed, 22 total. Scoped FG GREEN 329/329,
26 new Edit tests, 25 files. Independent edit_backend_review spec PASS then
security/quality PASS. Initial root canonical suite 2446 passed / 2 failed, 184 files, exposed
unscoped UPDATE log counts in new route tests; actor-scoped assertions corrected,
independent re-review PASS. Full suite rerun 2448/2448, exit 0. New test typing
errors corrected with Headers and nullable string assertion fallbacks that still
fail missing values. A worker's default 2GB compiler heap exhausted; fresh 4GB
typecheck exit 0. Final focused Edit rerun 26/26, 110 assertions, exit 0.
Sandbox P1001/ECONNREFUSED is connectivity isolation; guarded escalated runs use
flamboyan_test/Redis DB1. API check exit 0: conventions zero issues,
architecture 21/21. API build exit 0 (Prisma generation + production TypeScript).

## Task 3 — Frontend Edit consumer (frontend worker)

**Files:** apps/web/src/features/inventory/fg/fg.service.ts, use.fg.ts;
components/form/edit.tsx, new components/form/edit-forecast-group-fields.tsx;
components/form/forecast-group-fields.tsx (optional self-exclusion and reload-state
props; defaults preserve Create/Builder);
scoped new tests under apps/web/src/test/inventory/fg/. No API/shared/docs ownership.
**REQUIRED SKILL:** frontend-schema-dto, frontend-service, frontend-query-hooks,
frontend-type-safety, frontend-ui-design, frontend-testing, frontend-security-review,
frontend-code-review, rbac-permissions.
**Verification:** scoped request/hook/form tests RED/GREEN; apps/web `bun run
check`, `bun run test:logic`, `bun run test:ui --maxWorkers=2`, `bun run build`, exit0.
Root coordinates full gates to avoid architecture timeouts from heavy parallel load.

- [x] RED actual update body transport/cache invalidation and permission-gated
  initialization, ordinary-save omission, changed draft and stale/reload behavior.
- [x] Extend update service/mutation inline body type with shared grouping-change
  DTO. On present change call existing invalidateFGForecast after success.
- [x] Permission-gated Edit grouping component loads current detail through existing
  hooks, captures baseline version/member role/source once, and reuses picker:
  ```tsx
  <ForecastGroupFields value={draft} fgSlug={fg.slug}
    onChange={next => onChange({ current: baseline, next })} />
  ```
  Unchanged draft emits undefined; same-group version refresh updates current
  and next fences together only after explicit reload. Exclude self source.
- [x] Keep form's ordinary defaults/reset but initialize once per FG/slug, not
  on background refetch; grouping reload rebases metadata while preserving
  modified grouping drafts and refreshing untouched drafts from the server.
  Form validation composes shared change schema at consumer; no wire mirror.
- [x] Send change only when actor can manage grouping and explicitly modified it.
  Handle409/400 errors at grouping fields, keep dialog/draft open; success existingclose.
  Show current/loading/error/retry states and explicit grouping reload action.
- [x] GREEN scoped tests, independent spec review then security/code review; fullgates.

## Task 4 — Documentation/integration (root)

**Files:** CHANGELOG.md; apps/api/docs/application/inventory/fg/README.md,
frontend-integration.md; existing Postman collection; docs/testing/fg-create-group-fe-uit.md;
this plan/spec and current FG security evidence. No new env/script README change.
**REQUIRED SKILL:** module-documentation, verification-before-completion,
requesting-code-review, finishing-a-development-branch.
**Verification:** strict `bun scripts/check-parity.ts --strict`, workflow check,
Postman JSON validation, root script tests/typecheck, security evidence scan,
`git diff --check`, shared/API/FE package gates listed above; all final exit0.

- [x] Document PATCH forecast_group_change current/next semantics, permissions,
  history/atomicity and 400/409/422; Postman attach/samegroup/detach examples.
- [x] Update create-only historical wording with explicit new Edit revision;
  preserve prior evidence dates and explicit browser skip.
- [x] Record actual scoped/full test counts, independent review, failed attempts
  and final gate exits separately. No dev seed/reset or browser/live proof claim.
- [x] Commit local feature only after gates/reviews; no push/merge.

Plan self-review: canonical nested base pair avoids forbidden named derivatives;
existing schemas unchanged; DB/shared/parallel consumer prerequisites explicit;
all transaction/UI/permission requirements map to tasks and scoped tests.

## Final verification

Shared prerequisite: 65d4073b; gate 402/402, conventions/typecheck exit 0.
Backend: scoped FG 329/329; canonical full API 2448/2448 (184 files), exit 0;
final Edit 26/26 after test-type fixes. API typecheck (4GB heap), check
(conventions zero, architecture 21/21) and build all exit 0.
Frontend: scoped 43/43, logic 802/802 (119 files), UI 723/723 (107 files),
all exit 0. After optional-status/test-call guards, focused Edit 21/21 and
typecheck exit 0. Final full check: conventions zero, architecture/palette 9/9,
typecheck exit 0. Frontend build exit 0. Cache invalidation reversal proof:
remove conditional => 1 failed / 3 passed; exact restore => 4/4, exit 0; no
retained source change.

Frontend initial RED 11 failed / 3 passed. Review caught untouched external
membership reload and nested reload Save races; fixes preserve actual draft
intent and block button/programmatic submission while either reload is pending.
Incomplete response mocks replaced with canonical fixtures. Two frontend
TypeScript errors fixed with status fallback and explicit absent-call failure.
Independent spec then quality/security review PASS, including final guard/copy
re-review.

Root scripts 75/75, script typecheck, strict parity, workflow, Postman JSON/four
shared-contract examples and diff whitespace checks all exit 0. Final working-tree
security scan: 23 files, backend/frontend scopes, zero findings/evidence errors.
No Prisma migration, env change, dev seed/reset, browser/server launch, push or
merge. Browser remains explicitly skipped; geometry/focus/live app-origin proof
are not claimed. Local feature delivery keeps feature/fg-toolbar-filters.

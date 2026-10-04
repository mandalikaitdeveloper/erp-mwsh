# FG category and size filter implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: executing-plans or
> subagent-driven-development. Follow the approved contract and task gates.

**Goal:** Filter FG by category slug and actual size across list/count/export,
with URL persistence and compact existing toolbar layout.

**Architecture:** Extend the existing shared query contract. Backend Prisma
and parameterized SQL apply equivalent filters. Frontend reuses master
selector hooks and the existing Router/Query state.

**Tech Stack:** Bun, Zod, Hono, Prisma/PostgreSQL, TanStack Router/Query, React.

## Execution Context

- Execution mode: FULL EXECUTION
- Executor: root coordinates shared contract and independent backend/frontend workers
- Branch/base/PR target: feature/fg-toolbar-filters / main / main.
- User chose category slug and actual size; master response IDs are excluded.
- Browser verification: skipped by explicit user choice.

## Global constraints and prerequisites

Spec: `docs/superpowers/specs/2026-10-04-fg-category-size-filter-design.md`.
SOP compliance table applies to every task. No migration: category slug and
size already have unique indexes. Shared contract must pass and be committed
before independent backend/frontend consumers. Preserve existing toolbar
work and ignored env. API tests use guarded test database/Redis, never dev
seed/reset. No merge or direct main push. Each verification failure requires
diagnosis, not weakened assertions. Keep ID filters and other parameters.

### TASK 1: Canonical query contract

**REQUIRED SKILL:** backend-schema-dto, frontend-schema-dto,
backend-type-safety, backend-testing, verification-before-completion.

**Verification:** `bun test src/inventory/fg/fg.schema.test.ts`, `bun test`, `bun run check` from packages/shared.

Owner: contract worker. Files:
`packages/shared/src/inventory/fg/fg.schema.ts` and `.test.ts`.

- [x] Add RED cases asserting parsed trimmed slug and numeric URL size, plus
  rejection of blank/oversized slug and invalid/nonpositive/fractional size.
- [x] Add these optional fields to QueryFGSchema:
  ```ts
  category_slug: z.string({ message: "Kategori tidak valid" }).trim()
    .min(1, "Kategori tidak valid").max(100, "Kategori maksimal 100 karakter").optional(),
  size: zQueryNumber.pipe(z.number()
    .int("Ukuran wajib bilangan bulat").positive("Ukuran harus lebih besar dari 0")).optional(),
  ```
- [x] GREEN: `bun test src/inventory/fg/fg.schema.test.ts` from packages/shared.
- [x] Commit only shared contract/tests; hand off SHA to both consumers.

### TASK 2: Consistent backend filtering

**REQUIRED SKILL:** backend-service, backend-type-safety, backend-testing,
backend-export-csv, backend-security-review, backend-code-review.

**Verification:** guarded `bun test --serial src/test/inventory/fg/`, `bun run test`, `bun run check`, `bun run build` from apps/api.

Owner: backend worker; depends on Task 1. Files:
`apps/api/src/modules/application/inventory/fg/fg.service.ts`,
`apps/api/src/test/inventory/fg/fg.service.test.ts`, and focused route tests.

- [x] Add RED fixtures with overlapping category/size and wrong-category or
  wrong-size products; assert actual rows/count and CSV/print exclusion.
- [x] Extend buildFGWhere:
  ```ts
  ...(query.category_slug && { category: { slug: query.category_slug } }),
  ...(query.size !== undefined && { size: { size: query.size } }),
  ```
- [x] Add matching SQL predicates inside fgFilterSql:
  ```ts
  if (query.category_slug)
    filters.push(Prisma.sql`"fg"."category_id" IN (
      SELECT "id" FROM "finish_good_categories" WHERE "slug" = ${query.category_slug}
    )`);
  if (query.size !== undefined)
    filters.push(Prisma.sql`"fg"."size_id" IN (
      SELECT "id" FROM "finish_good_sizes" WHERE "size" = ${query.size}
    )`);
  ```
- [x] GREEN focused fixture suite under guarded .env.test; verify combined,
  unknown and legacy-ID filters and parsed route query values.
- [x] Security/code review then backend typecheck, conventions, architecture,
  integration regression and build.

### TASK 3: URL state and Filter dialog

**REQUIRED SKILL:** frontend-query-hooks, frontend-service, frontend-schema-dto,
frontend-type-safety, frontend-ui-design, frontend-testing,
frontend-security-review, frontend-code-review.

**Verification:** `bun run test:logic`, `bun run test:ui`, `bun run check`, `bun run build` from apps/web, including scoped FG tests.

Owner: frontend worker; depends on Task 1, independent of Task 2. Files:
`apps/web/src/features/inventory/fg/use.fg.ts`, `fg.service.ts`,
`components/fg-filter-dialog.tsx`, `components/index.tsx`, scoped tests under
`apps/web/src/test/inventory/fg/`.

- [x] RED URL-state tests: category_slug and size appear in queryParams,
  remain after other changes/reload parsing, and clear on reset with page 1.
- [x] Preserve these fields in queryParams and the service `toParams` mapper for
  list/CSV/print requests, and clear them in resetFilters:
  ```ts
  category_slug: search.category_slug,
  size: search.size,
  // reset patch:
  category_slug: undefined,
  size: undefined,
  ```
- [x] Extend FilterValues and draft initialization with category_slug/size;
  call existing category/size selectors with take 500. Map their existing
  options to category slug and actual size. Preserve selected values absent
  from the option batch. Show loading/error/retry; no new master service import.
- [x] Add category/type and size SelectFilter controls using typed draft:
  ```tsx
  onChange={(value) => setDraft({ ...draft, category_slug: String(value) })}
  onChange={(value) => setDraft({ ...draft, size: Number(value) })}
  ```
  Reset handlers set only the corresponding field to undefined. Cancel keeps
  URL unchanged; Apply passes the complete draft and resets page in one patch.
- [x] Pass category_slug/size into FGFilterDialog from FGList; include both in
  activeFilterCount. Preserve Filter → Aksi → Refresh layout and search count.
- [x] GREEN scoped hook/request and apply/reset/option-value regressions,
  followed by full FE logic/UI suites, check and build. Browser remains skipped.

### TASK 4: Documentation, integration and delivery evidence

**REQUIRED SKILL:** module-documentation, verification-before-completion,
requesting-code-review, finishing-a-development-branch.

**Verification:** root `bun run check:workflow`, `bun run check:docs-parity --strict`, security scan, `git diff --check`, and package gates recorded above.

Owner: root; depends on Tasks 2 and 3. Update FG README/frontend integration,
Postman existing list/export descriptions/query examples, CHANGELOG, this
plan, UIT and current security evidence.

- [x] Document category_slug=parfum and size=50 for list/export, AND semantics,
  validation and existing permissions. No README env/script update needed.
- [x] Verify shared, API, FE, root workflow/strict parity/security and builds;
  inspect actual results separately from source review and skipped browser.
- [x] Re-review complete diff, record limitations and commit readiness.
  Commit/push/PR handling requires the user's selected execution scope; merge
  remains outside this task unless explicitly authorized.

Plan self-review: all spec requirements map to tasks; DB/shared/consumer
dependencies are explicit. Task annotations and file ownership are present.
Execution mode approved by user: FULL EXECUTION.


Prerequisite evidence: shared commit `05bb42d9`; RED 14 failures for missing
fields, GREEN full shared suite 373/373. Shared conventions/typecheck and Git
pre-commit affected-package checks pass. Database/index prerequisite: no change.
Backend and frontend consumers dispatched after this committed handoff.

Request-layer RED caught the existing explicit service mapper dropping the new
fields despite URL/query-key propagation. Task 3 ownership includes the minimal
`fg.service.ts` mapper extension and actual request parameter regression.


Final verification (Bun 1.3.14): shared 373/373, scoped API 98/98,
full canonical API 2422/2422, frontend logic 796/796, frontend UI 698/698,
root tooling 75/75; all final commands exit 0. API and frontend conventions,
architecture, typecheck and builds pass. Workflow/strict parity, Postman JSON,
root script typecheck and working-tree security evidence pass. Independent
shared/backend/frontend spec review then security/code review pass. Browser
skipped by explicit user choice. Initial sandbox connectivity, compiler heap,
architecture load timeouts and pre-fix mapper failure are retained in UIT evidence.
No env/script/architecture/RBAC changes; corresponding documentation updates
are unnecessary. Branch remains feature/fg-toolbar-filters; no push/merge.

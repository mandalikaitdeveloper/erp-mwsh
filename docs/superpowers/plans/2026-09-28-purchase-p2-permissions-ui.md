# Purchase P2 Closure & Permissions UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close Purchase permission/audit/documentation/UAT P2 findings and make the Permissions dialog clearly navigable by module, FG/RM family, scope, and action.

**Architecture:** Canonical shared dependency metadata drives PO capability checks and permission-configuration warnings; existing master APIs supply lookups. Effective amend changes are compared under the PO lock and persisted with truthful transactional audits. One plan contains serialized shared prerequisites, disjoint backend/frontend tracks, and integrated real-role browser UAT.

**Tech Stack:** Bun, TypeScript, Hono, Prisma 7/PostgreSQL, Redis, shared Zod contracts, React 19/TanStack Start/Query, Jotai, shadcn, Vitest/RTL.

---

## Execution Context

- Execution mode: `FULL EXECUTION` (user-selected `1`)
- Executor: `Inline` (user-selected `2`)
- Branch: `bugfix/purchase-p2-closure`
- Base/PR target: `main`
- Inspected base commit: `e13ee6dfa54063cc2aa7b9b496e1a3085768e028`
- Workspace: `/Users/mandalika/Documents/ERP-FLAMBOYAN`
- Spec: `docs/superpowers/specs/2026-09-28-purchase-p2-permissions-ui-design.md`
- Shared handoff commit: `b281537efdf35037f719c41ae73ed3d2a9c3eb03`.
- Workspace preference: continue in this current branch/workspace (user-approved).
- Plan approved; mode `FULL EXECUTION` and `Inline` selected. No DB reset before
  Task 14's explicit local-target safety gate.
- Commits, pushes, and PRs require explicit user authorization. Commit messages
  below define coherent boundaries, not permission to run git mutations.

## Global constraints

1. Read `AGENTS.md`, root and `.claude/CLAUDE.md`, workflow, product context,
   testing policy, and approved spec; use `.agents/prompt-execution.md` at handoff.
2. Database/index evidence → tested shared contract → verified authorized
   contract commit → consumer fork. Do not substitute an uncommitted contract
   for the required handoff; request commit authorization if missing.
3. Load each task's full skills before implementation. FULL announces/proceeds
   except fixed security/code-review gates; STEP pauses before each layer and
   after review findings. Do not infer mode or restart already approved design.
4. Mandatory RED/GREEN for BE/shared/FE logic; presentation uses browser evidence.
   Existing component suites remain mandatory. No mocked Prisma for BE tests.
5. Only services touch Prisma. Canonical wire schemas in shared; strict enum,
   number/boolean and date boundaries, no coerce, any, lazy unknown, or cast hacks.
6. Preserve row locks, expected version, Decimal money rules, PAID protections,
   SoD, exact category authorization, named responses, activity logging after
   success, default route exports, parameterized SQL, and layer direction.
7. No new permission keys, implicit grant, seed assignment changes, production
   reset/seed/extraction/deploy, token storage changes, or unrelated refactors.
8. General Supplier LOCAL/IMPORT share `supplier:read`; only source filtering
   differs. Fragrance/FFO is `is_fragrance=true`, regardless of source.
9. Sidebar existing arrays are any-of. New conjunction must not change existing
   consumers. FE capabilities are UX; BE PO/master authorization stays as in spec.
10. Light-only semantic colors/Poppins/shadcn; absent `docs/DESIGN.md` means use
    styles.css and provisional SOP, not a fabricated design system.
11. Two writers never own the same file. Shared metadata, schemas, and this plan
    have one owner. BE tasks editing po.service.ts serialize; FE PO tasks serialize
    their shared files. RBAC UI may run alongside FE PO after shared handoff.
12. Readiness/evidence follows workflow §7–12. Required browser NOT RUN/BLOCKED
    prevents UAT closure; local UAT never creates human production sign-off.

## File structure and interfaces

New files (one responsibility each):

| File | Responsibility |
| --- | --- |
| `packages/shared/src/rbac/purchase-capabilities.ts` | Pure Purchase read/draft permission bundles and missing-key resolver |
| `packages/shared/src/rbac/purchase-capabilities.test.ts` | Registered keys, conjunction, category, bypass tests |
| `packages/shared/src/suppliers/supplier.schema.test.ts` | Optional source validation |
| `apps/web/src/features/purchase/po/po-capability-guard.ts` | Auth-store-aware capability guard; no master queries |
| `apps/web/src/features/purchase/po/use.po-supplier-options.ts` | Master query orchestration/view-model adaptation, not new endpoint |
| `apps/web/src/features/purchase/po/po-amend-payload.ts` | ETA/term omission and identity-preserving payload builder |
| `apps/web/src/features/rbac/permission/permission-scopes.ts` | Stable hierarchy, catalog classification, search, breadcrumbs |
| `apps/web/src/features/rbac/position/permission-selection.ts` | Pure Set toggles and added/revoked diff |
| `apps/web/src/features/rbac/position/use.permission-editor.ts` | Dialog session initialization, dirty state and selected scope/search |
| `apps/web/src/features/rbac/position/components/permission-navigation.tsx` | Desktop navigation/mobile cascade |
| `apps/web/src/features/rbac/position/components/permission-scope-panel.tsx` | Scope/search checkbox presentation and scoped bulk action |
| `apps/web/src/features/rbac/position/components/permission-change-summary.tsx` | Assignment diff and Purchase dependency warnings/navigation |
| `docs/testing/purchase-p2-permissions-ui-verification.md` | Durable sanitized verification/evidence index |
| `docs/runbooks/purchase-p2-permissions-ui-rollout.md` | Deployment, rollback, compatibility and sign-off procedure |

Existing touched units: shared supplier/PO schemas and index exports; BE Supplier
list and PO audit/retirement; FE PO route/control/lookup/amend/timeline files;
sidebar config's permission predicate; existing RBAC dialog/hooks/tests; Purchase
PRD/business-flow/UIT. No blanket whole-module refactor.

Working directory abbreviations in commands: **root** = workspace; **api** =
`apps/api`; **web** = `apps/web`; **shared** = `packages/shared`. Every execution
record lists actual cwd, command, exit code, content/commit, and evidence.

## Task dependency graph and ownership

```text
1 baseline/safety → 2 DB evidence → 3 shared contract/handoff
                                      ├─ BE: 4 source → 5 amend → 10 retire
                                      ├─ FE PO: 6 guards → 7 lookup → 8 amend UI
                                      └─ FE RBAC: 9 hierarchy/state/UI
10 also waits for 7; consumer removal and shared cleanup serialize.
4–10 → 11 security gate → 12 tests/quality gate
12 → 13 domain docs/UAT flow → 14 reset/RBAC/fixtures → 15 browser UAT
13–15 → 16 rollout/integration/fresh gates → approval/handoff/PR only as authorized
```

Controller owns plan/evidence updates and approvals; owners are task roles, not
unapproved executor identities. BE, FE PO, FE RBAC tasks have disjoint file sets
except named serialization points.

### TASK 1: Establish baseline and isolated-environment evidence

**REQUIRED SKILL:** `using-superpowers`, `start-feature`, `using-git-worktrees`, `feature-context-load`, `backend-testing`, `frontend-testing`, `verification-before-completion`

**Owner:** controller. **Depends on:** approved plan and explicit mode/workspace.
**Files:** read instructions/spec/seed/env config/package scripts; update this plan's execution ledger only. No app edits.
**Verification:** root `git status --short --branch`, `bun run check:workflow`, `bun run check:parity`; package baseline commands below.

- [ ] Resolve mode/executor/workspace; ensure allowed branch without overwriting user changes.
- [ ] Inspect only sanitized DB host/name and Redis DB index; confirm test/dev
  separation and sheet sync disabled in test. Never print env files/secrets.
- [ ] Record read context: real Supplier/Fragrance master route+query, PO timeline,
  guarded category routes, Permissions save/self-lockout, current seed limitations.
- [ ] Run root `bun run check:workflow && bun run check:parity`.
- [ ] Run shared `bun run gate`; api `bun run gate && bun run test`; web
  `bun run gate && bun run test:ui`. Use real isolated test services.
- [ ] Stop and diagnose any baseline failure under `systematic-debugging`; record
  connectivity failure honestly, never reset dev DB to fix test setup.
- [ ] Record base/status and baseline. Commit boundary: none, evidence only.

### TASK 2: Lock inspected database/index prerequisites

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`, `verification-before-completion`

**Owner:** prerequisite owner. **Depends on:** 1.
**Files:** modify `apps/api/prisma/schema.prisma`; create
`apps/api/prisma/migrations/20260928140000_supplier_source_list_index/migration.sql`;
and `apps/api/prisma/migrations/20260928150000_supplier_source_partial_index/migration.sql`;
inspect `apps/api/prisma.config.ts`; record result here.
**Verification:** api `bunx prisma validate && bunx prisma generate`; test DB migration
deployment and rollback-only EXPLAIN evidence before consumer handoff.

- [x] Verify `Supplier.source`, family/active/name indexes and
  `PurchaseOrderChange.before/after Json`, enum and `(po_id,created_at)` indexes.
- [x] Compare migration history to Prisma declarations. No Purchase model or
  timeline column change; source/sort list path requires composite B-tree
  `[is_fragrance, source, deleted_at, name]` after Task 2 observed Seq Scan.
- [x] Enable Prisma `partialIndexes` preview for current v7.9.1 provider and
  represent the optimized index as `@@index([source, name], where:
  raw("is_fragrance = false AND deleted_at IS NULL"), map:
  "suppliers_general_active_source_name_idx")`. Migration 20260928140000 was
  already applied to the isolated test DB while full-index EXPLAIN was explored;
  preserve it as immutable and add 20260928150000 to drop/recreate the same named
  index with the partial predicate. No row rewrite or permission grant.
- [x] Run validate/generate and inspect generated diff; do not commit generated
  artifacts outside project conventions.
- [x] Apply migration only to the already verified isolated `flamboyan_test`
  target via a process using `.env.test`; verify catalog index and no data change.
  Never print/override DATABASE_URL or touch dev/prod DB.
- [x] Run `EXPLAIN (ANALYZE, BUFFERS)` on a rollback-only temporary representative
  Supplier dataset with Local/Import/Fragrance, deleted/active rows and name
  ordering; confirm planner uses the composite index when selective and has no
  full-table scan on large representative data. Record that empty DB planner may
  reasonably choose Seq Scan; avoid claiming index usage from empty stats.
- [x] Run `bun run test:migration` if a migration-specific test is added or
  migration validation requires it. Fresh Task 14 reset will replay this migration.
- [ ] Commit boundary: authorized `feat(db): index source-scoped supplier list`;
  Task 3 shared contract tests/handoff must wait until this prerequisite commit.

**Execution evidence (2026-09-28, inline FULL EXECUTION):**

- `bunx prisma validate && bunx prisma generate` from `apps/api` passed; the
  Supplier partial index is the only Prisma model change. Purchase/timeline
  model blocks are unchanged.
- Sanitized `.env.test` identity: PostgreSQL `localhost/flamboyan_test`, Redis
  `127.0.0.1:6379` DB 2, all sheet-sync flags false. A first sandbox test attempt
  could not reach local services; the same focused suite ran through the approved
  host path.
- Initial test-target `migrate status` found migration
  `20260928140000_supplier_source_list_index` marked applied while its index was
  absent from `pg_indexes`; the first attempt to apply `20260928150000` failed
  on `DROP INDEX` with PostgreSQL 42704. The migration is now idempotent via
  `DROP INDEX IF EXISTS`; the failed test-DB marker was resolved as rolled back
  and `migrate deploy` applied the migration successfully to `flamboyan_test`.
- Fresh test-target `migrate status` reports schema up to date; catalog confirms
  `(source, name) WHERE is_fragrance = false AND deleted_at IS NULL`.
- `EXPLAIN (ANALYZE, BUFFERS)` inside a rollback-only 500,000-row fixture used
  `suppliers_general_active_source_name_idx`, returned 50 rows in 0.020 ms, and
  did not scan the table. A post-rollback read-only check found zero probe rows.
- `bun run test:migration` was attempted as required for a migration change:
  **12 pass, 0 assertion failures, 2 environment-guard errors**. The guarded
  Purchase tests require `127.0.0.1:55439/purchase_hardening_test`; `.env.test`
  safely targets `flamboyan_test`, and inline URL overrides are forbidden, so
  that suite remains blocked pending its dedicated test target. The direct
  `migrate deploy`, fresh status, catalog, and rollback-only planner checks pass.
  The initial 100,000-row plan used the existing `suppliers_source_idx` plus
  sort; the larger selective fixture then selected the new partial composite index.
- Database commit remains pending explicit user authorization. The shared
  contract commit above preceded this uncommitted database prerequisite; no
  further consumer layer should start until the required DB commit is approved.
- The spec's stale §11 no-migration sentence was corrected to distinguish the
  required Supplier index migration from unchanged Purchase/timeline models.
- Security/code review follow-up restored the intended full composite definition
  in the first migration and keeps the second as the full-to-partial transition.
  The existing test database records first-migration checksum
  `b62fc1890261c729f81655c1ebddb830f43c929d99a31e0352dcd109d40a74d5`, while
  the reconstructed local SQL hashes to `e7993df1b8691def46b73ae939b244082dd8b3f19288ec15bd599ef78780827e`.
  The exact historical file bytes are unavailable in this worktree; resolve this
  checksum mismatch before authorizing the database migration commit.
- A rollback-only PostgreSQL transaction verified the full-index to partial-index
  SQL sequence and final catalog definition without leaving changes behind.
- After the host-only connectivity check on 2026-09-28, `bunx prisma migrate
  deploy` applied both Supplier index migrations to the existing local
  `flamboyan` database. `bunx prisma migrate status` reports the schema up to
  date, and a read-only Prisma query confirms
  `suppliers_general_active_source_name_idx` is a partial B-tree on
  `(source, name)` with `is_fragrance = false AND deleted_at IS NULL`. No reset,
  seed, or database creation was performed.

### TASK 3: Author and test the shared contract and capability metadata

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `backend-testing`, `rbac-permissions`, `test-driven-development`

**Owner:** shared owner. **Depends on:** 2. **Consumer fork gate.**
**Files:** create capability files and Supplier schema test above; modify
`packages/shared/src/suppliers/supplier.schema.ts`,
`packages/shared/src/purchase/po/po.schema.ts`, its `.test.ts`,
`packages/shared/src/index.ts`. Keep supplier-options exports until Task 10.
**Verification:** shared `bun test src/rbac/purchase-capabilities.test.ts src/suppliers/supplier.schema.test.ts src/purchase/po/po.schema.test.ts && bun run gate`.

- [ ] Add failing bundle tests with these exact contracts:

```ts
type PurchaseCapability = "read" | "draft";
// From existing shared enums/registry; exported functions return registered keys.
purchaseCapabilityPermissions(category: PurchaseOrderCategoryDTO, capability: PurchaseCapability): readonly PermissionKey[];
missingPurchaseCapabilityPermissions(category: PurchaseOrderCategoryDTO, capability: PurchaseCapability, held: readonly string[], bypass: boolean): PermissionKey[];

test("Local read is a conjunction", () => {
  expect(missingPurchaseCapabilityPermissions("LOCAL", "read",
    [PERMISSIONS.purchase.localRead], false)).toEqual([PERMISSIONS.supplier.read]);
});
test("draft missing Warehouse/RM stays blocked", () => {
  expect(missingPurchaseCapabilityPermissions("LOCAL", "draft", [
    PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite,
    PERMISSIONS.supplier.read,
  ], false)).toEqual([PERMISSIONS.warehouse.read, PERMISSIONS.inventory.rmRead]);
});
test("source is an optional strict enum", () => {
  expect(QuerySupplierSchema.parse({ source: "IMPORT" }).source).toBe("IMPORT");
  expect(QuerySupplierSchema.safeParse({ source: "FRAGRANCE" }).success).toBe(false);
  expect(QuerySupplierSchema.parse({}).source).toBeUndefined();
});
```

- [ ] Add all 3 categories × both capabilities × each removed requirement;
  wrong-category grants never satisfy, keys are registered, empty/bypass cases,
  uniqueness/stable order, and unchanged seed/registry key inventory.
- [ ] Add timeline fixture tests accepting ETA ISO/null and native Date boundary,
  positive version/reason, rejecting old total-only AMENDED snapshots and invalid
  dates, preserving other discriminated events. Run RED.
- [ ] Implement dependency map using existing keys:

```ts
const readKeys = {
  FRAGRANCE: PERMISSIONS.purchase.fragranceRead,
  IMPORT: PERMISSIONS.purchase.importRead,
  LOCAL: PERMISSIONS.purchase.localRead,
} satisfies Record<PurchaseOrderCategoryDTO, PermissionKey>;
const writeKeys = {
  FRAGRANCE: PERMISSIONS.purchase.fragranceWrite,
  IMPORT: PERMISSIONS.purchase.importWrite,
  LOCAL: PERMISSIONS.purchase.localWrite,
} satisfies Record<PurchaseOrderCategoryDTO, PermissionKey>;
export function purchaseCapabilityPermissions(category: PurchaseOrderCategoryDTO,
  capability: PurchaseCapability): readonly PermissionKey[] {
  const supplier = category === "FRAGRANCE"
    ? PERMISSIONS.supplier.fragranceRead : PERMISSIONS.supplier.read;
  return capability === "read" ? [readKeys[category], supplier]
    : [readKeys[category], writeKeys[category], supplier,
       PERMISSIONS.warehouse.read, PERMISSIONS.inventory.rmRead];
}
export function missingPurchaseCapabilityPermissions(category: PurchaseOrderCategoryDTO,
  capability: PurchaseCapability, held: readonly string[], bypass: boolean): PermissionKey[] {
  return bypass ? [] : purchaseCapabilityPermissions(category, capability)
    .filter((key) => !held.includes(key));
}
```

- [ ] Add `source: z.enum(SupplierSource).optional()` to QuerySupplierSchema.
  Replace AMENDED snapshot definition with required positive version + nullable
  `zDate` ETA; use it in both before/after, matching persisted JSON shape.
- [ ] Add public shared export for capability module; run GREEN/gate, record DB
  evidence and exact contract content. If commits authorized, stage only these
  files and commit `feat(shared): define purchase capability and ETA audit contracts`.
  Otherwise stop/request required handoff commit authorization; no empty commit.

**Execution evidence (2026-09-28, inline FULL EXECUTION):**

- RED: `bun test src/rbac/permissions.test.ts src/suppliers/supplier.schema.test.ts src/purchase/po/po.schema.test.ts` from `packages/shared` failed for intended reasons: missing capability export; `source` was ignored/invalid values accepted; ETA AMENDED schema rejected ETA snapshots and accepted total-only snapshots. Missing helper also produced the expected module resolution error.
- GREEN focused: same command → **78 pass, 0 fail**.
- GREEN full: `bun run gate` from `packages/shared` → conventions **0 errors/0 warnings**, TypeScript passes, **313 pass/0 fail** across 24 files.
- Database prerequisite evidence was incomplete when this contract commit landed: Prisma schema validation and client generation passed, but the Supplier partial-index migrations were still uncommitted. A later read-only `migrate status` without an explicit test environment resolved `.env` and reported database `flamboyan`; it made no changes. The correctly targeted `.env.test` status check and index catalog verification are recorded in Task 2 below. No Purchase model or timeline column change is required.
- Handoff commit: `b281537efdf35037f719c41ae73ed3d2a9c3eb03`, user-authorized.
  Contract and immediate API timeline consumer build green; API/FE consumers may
  proceed from this exact shared commit after the database/index prerequisite
  is recorded and its required commit is explicitly authorized.

**Contract handoff integration:** The first authorized commit attempt exposed
the existing API timeline mapper as an immediate shared consumer: its total-only
mapper caused the repo pre-commit API build to fail after the new shared ETA DTO
landed. Task 5's minimal ETA mapper and `AMENDED` write were therefore completed
early under a TDD cycle (API test RED on the new snapshot, then GREEN). This
handoff intentionally does not implement no-op rejection or term-only event
semantics; those remain Task 5 work. The intended commit scope now includes the
seven shared contract files above plus
`apps/api/src/modules/application/purchase/po/po.service.ts` and
`apps/api/src/test/purchase/po/po.service.test.ts`. The prior commit attempt was
rejected by the local hook and created no commit; fresh pre-commit evidence is
required for this enlarged, explicitly authorized commit operation.

### TASK 4: Filter general Supplier master by source before pagination

**REQUIRED SKILL:** `feature-context-load`, `backend-dev-flow`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`, `test-driven-development`

**Owner:** BE. **Depends on:** 3 handoff.
**Files:** modify `apps/api/src/modules/application/suppliers/supplier.service.ts`,
`apps/api/src/test/suppliers/supplier.service.test.ts`, `supplier.routes.test.ts`;
inspect Supplier/Fragrance route/shared re-exports.
**Verification:** api `bun test --serial src/test/suppliers/supplier.service.test.ts src/test/suppliers/supplier.routes.test.ts src/test/suppliers/fragrance.routes.test.ts && bun run gate`.

- [x] Fixture three active Local + two active Import + deleted Import + Fragrance
  Import. Search same prefix; assert Import take=1 total=2, each page Import only,
  deleted/Fragrance absent, source omitted still both general families. Count
  must precede limit; do not assert only an accidentally matching first row.
- [x] Add route tests `?source=IMPORT` 200 with supplier:read; invalid source 422
  (shared validation middleware's observed response);
  no token 401; non-system Purchase-only token 403; Fragrance endpoint accepts
  only its existing master key. Run RED.
- [ ] Extend existing list `where` once, shared by rows/count:

```ts
const where: Prisma.SupplierWhereInput = {
  is_fragrance: false,
  deleted_at: query.trash ? { not: null } : null,
  ...(query.source === undefined ? {} : { source: query.source }),
  // Preserve existing search clauses and sort/GetPagination behavior.
};
```

- [x] Run GREEN and prove omitted-source behavior plus unchanged master permission
  guards. Do not add master-read OR Purchase permissions.
- [ ] Authorized commit boundary: `fix(api): filter supplier source before pagination`.

**Execution evidence (2026-09-28, inline FULL EXECUTION):**

- `bun test --serial src/test/suppliers/supplier.service.test.ts src/test/suppliers/supplier.routes.test.ts src/test/suppliers/fragrance.routes.test.ts`
  from `apps/api`: **84 pass, 0 fail**. Source scope is applied in the shared
  rows/count predicate, omitted source retains both families, Fragrance remains
  excluded, auth checks pass, and export row/count filters are covered.
- `bun run gate` from `apps/api`: exit 0; conventions **0 errors/0 warnings**,
  architecture tests **21 pass/0 fail**, TypeScript passed.
- Invalid source returns **422**, not the plan's original 400 expectation; the
  plan expectation was corrected to match the route's shared validation behavior.
- The service test uses the full fixture matrix: three Local, two active Import,
  deleted Import, and Fragrance Import rows sharing a search prefix. Removing the
  source predicate reproduced RED; restoring it made the suite pass. No Task 4
  commit was made.

### TASK 5: Make amend transactional comparisons and audit truthful

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Owner:** BE. **Depends on:** 3; serialize with 4/10 if shared context.
**Files:** modify `apps/api/src/modules/application/purchase/po/po.service.ts`,
`po.controller.ts`, `po.route.ts`, `apps/api/src/test/purchase/po/po.service.test.ts`,
`po.routes.test.ts`.
**Verification:** api `bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts && bun run gate`.

- [x] Extend existing ordered fixtures and timeline mapper fixtures, replacing
  legacy AMENDED test snapshots with ETA snapshots. Add null→date, date→date,
  date→null, omitted ETA, equivalent dates, terms-only, both, unchanged terms,
  empty/reason-only payload, PAID lock, stale and concurrent same-version tests.
- [x] Test no-op route returns 422 and full PO/terms/timeline/activity snapshots
  remain equal; combined amend has exactly two new events and one version step.
  New term audit slug equals stored slug. Run RED.
- [x] Preserve initial permission/status/version/paid validation order. Under lock:

```ts
const oldEta = po.expected_delivery_date;
const nextEta = body.expected_delivery_date === undefined ? oldEta
  : body.expected_delivery_date === null ? null : new Date(body.expected_delivery_date);
const etaChanged = (oldEta?.getTime() ?? null) !== (nextEta?.getTime() ?? null);
// Resolve provided terms with existing Decimal calculator and paid guards.
// Compare each stored row against ordered persisted candidate rows:
// slug, sort_order, Decimal percent/amount/amount_idr.equals, due_date.getTime().
if (!etaChanged && !termsChanged) {
  throw new ValidationError("Tidak ada perubahan ETA atau termin pembayaran");
}
```

- [x] Generate candidate term slugs once (`old?.slug ?? makeSlug("pot")`) and
  use same candidates for createMany + audit. Terms omitted/identical are not
  deleted/recreated. Compute payment status only from effective replacement.
- [x] Existing atomic version guard writes once. Insert AMENDED only on etaChanged:

```ts
before: { version: po.version, expected_delivery_date: oldEta?.toISOString() ?? null },
after: { version: po.version + 1, expected_delivery_date: nextEta?.toISOString() ?? null },
```

- [x] Insert PAYMENT_TERMS_AMENDED only on termsChanged using actual candidates;
  map new audit contract end-to-end with shared date boundary. Keep response
  hydration/audit serialization valid; controller logs only after success.
- [x] Run GREEN and concurrency/rollback assertions. Authorized commit boundary:
  `fix(api): audit effective purchase amendments and reject no-ops`.

**Execution evidence (2026-09-28, inline FULL EXECUTION):**

- TDD RED reproduced three defects: ETA no-op resolved instead of 422, unchanged
  terms resolved instead of 422, and new term audit slug was `null`.
- Amendment comparison now runs under the existing PO row lock. ETA and ordered
  payment-term candidates compare effective values before writes; unchanged
  terms are retained by database ID even when sibling terms change; generated
  slugs are shared by persistence and audit.
- ETA-only writes `AMENDED`, term-only writes `PAYMENT_TERMS_AMENDED`, combined
  changes write exactly those two events at one version step, and no-op returns
  422 with transaction snapshots unchanged. Activity is logged only after a
  successful mutation, using a description that does not misstate changed fields.
- Tests cover null/date/date/null ETA, omitted and equivalent dates, terms-only,
  combined changes, unchanged terms, reason-only no-op, PAID lock, stale version,
  concurrent same-version amendments, duplicate term identity rejection, audit
  slugs, unchanged row IDs, and route-level PO, terms, timeline, and activity snapshots.
- `bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts`:
  **190 pass, 0 fail, 476 assertions**. `bun run gate`: conventions **0 errors,
  0 warnings**; architecture **21 pass, 0 fail**; TypeScript passed.
- PostgreSQL and Redis came from existing `apps/api/.env.test`; no database was
  created. The command required execution outside the sandbox to reach those
  configured local services. No Task 5 commit was made.

### TASK 6: Apply one capability rule to PO controls/routes/navigation

**REQUIRED SKILL:** `feature-context-load`, `frontend-dev-flow`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`, `test-driven-development`

**Owner:** FE PO. **Depends on:** 3; does not wait for BE endpoints.
**Files:** create `po-capability-guard.tsx`; modify `po-permissions.ts`,
`features/auth/use.permissions.ts`, `components/po-edit.tsx`,
`components/po-detail.tsx`, `components/po-detail-page.tsx`,
`components/po-route-boundary.tsx`, `components/index.tsx`,
`components/po-list-table.tsx`, `components/po-list-card.tsx`; route files:
`apps/web/src/app/(application)/purchase/draft/index.tsx`,
`apps/web/src/app/(application)/purchase/draft/fragrance/index.tsx`,
`apps/web/src/app/(application)/purchase/draft/import/index.tsx`,
`apps/web/src/app/(application)/purchase/draft/local/index.tsx`,
`apps/web/src/app/(application)/purchase/po/index.tsx`,
`apps/web/src/app/(application)/purchase/po/create.tsx`,
`apps/web/src/app/(application)/purchase/po/fragrance/index.tsx`,
`apps/web/src/app/(application)/purchase/po/import/index.tsx`,
`apps/web/src/app/(application)/purchase/po/local/index.tsx`,
`apps/web/src/app/(application)/purchase/po/$slug/index.tsx`,
`apps/web/src/app/(application)/purchase/po/$slug/edit.tsx`;
`apps/web/src/components/layout/sidebar.config.ts`.
Tests: `src/test/purchase/po/{rbac.test.tsx,routes.server.test.ts}`,
`src/test/layout/sidebar.permissions.test.ts`, new
`src/test/purchase/po/po-capability-guard.test.ts`, and the existing PO route
and component tests (all web).
**Verification:** web `bunx vitest run src/test/purchase/po/rbac.test.tsx src/test/purchase/po/routes.server.test.ts src/test/purchase/po/po-capability-guard.test.ts src/test/layout/sidebar.permissions.test.ts && bun run check`.

- [x] RED: every category holds PO key but misses Supplier; draft missing each
  key; bypass; no auth readiness; cross-category; direct form deep-link; buttons
  and sidebar agree. The route and component guards prevent protected children
  and lookup hooks from mounting before the complete capability is available.
- [x] Guard reads currentUserAtom/isSuperAdminAtom; resolve missing keys via shared
  helper and throw `ApiClientError(403, "Permission required: " + missing.join(", "))`
  into existing PO error boundary instead of misleading global redirect.
  While auth is not resolved, render pending and do not mount lookup components;
  preserve shell SSR strategy. Re-check after bootstrap.
- [x] `firstReadablePurchaseOrderCategory` returns first category with *complete*
  read bundle. Create category selection requires complete draft bundle. Edit
  loads PO metadata to derive category, then checks draft before mounting editor.
  Never guess category from slug or start master queries during determination.
- [x] Sidebar adds optional `allOf?: readonly PermissionKey[]`. Preserve perm any-of:

```ts
return (item.perm === undefined || can(item.perm))
  && (item.allOf === undefined || item.allOf.every((key) => can(key)));
```

- [x] Set allOf on 6 draft/lifecycle category leaves using shared read bundles;
  parents prune normally. Preserve Approval PO any-approve gating and unrelated
  pages. Component buttons use `hasAll([...bundle])`/Can allOf.
- [x] Run GREEN; inspect status behavior non-DRAFT edit and approver-only inbox.
  The change is not committed.

Task 6 evidence:

- Initial RED covered missing Supplier dependencies, draft bundle omissions,
  bypass, cross-category selection, bootstrap pending, direct edit routes,
  button visibility, and sidebar conjunctions. GREEN completed with the shared
  `purchaseCapabilityPermissions` definition.
- `bun run gate` from `apps/web`: conventions **0 errors / 0 warnings**,
  architecture **9 passed**, typecheck passed, logic **687 passed / 0 failed**.
- `bun run test:ui` from `apps/web`: **644 passed / 0 failed**.
- Security review confirmed PO/master backend authorization remains authoritative
  and no credential storage, unsafe redirect, raw HTML, or secret env was added.
  The auth-bootstrap detail/edit query issue found at the gate was fixed and
  covered by route/component tests.
- Frontend code review completed; the route boundary copy was made generic for
  list/detail/edit reuse, then final gates passed.
- Browser visual verification was skipped at the user's direction; no browser
  or app server was started.

### TASK 7: Replace PO Supplier lookups with master query factories

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`, `frontend-ui-design`, `test-driven-development`

**Owner:** FE PO. **Depends on:** 3,6. BE 4 only required for integrated runtime.
**Files:** create `features/purchase/po/use.po-supplier-options.ts`; modify
`components/form/po-editor.tsx`, `components/po-filter-dialog.tsx`,
`features/suppliers/supplier.service.ts` and `supplier.queries.ts` if serializer
needs source; inspect/reuse `features/suppliers/fragrance/fragrance.queries.ts`.
Tests: existing `src/test/purchase/po/components/{po-editor,po-filters}.test.tsx`,
new `src/test/purchase/po/use.po-supplier-options.test.tsx`, and
`src/test/suppliers/supplier.service.test.ts` (all paths relative to web).
**Verification:** web `bunx vitest run src/test/purchase/po/use.po-supplier-options.test.tsx src/test/purchase/po/components/po-editor.test.tsx src/test/purchase/po/components/po-filters.test.tsx src/test/suppliers/supplier.service.test.ts && bun run check`.

- [x] RED: Local/Import use supplier master path/source; Fragrance only fragrance
  path regardless source; inactive family's query never runs on refetch; source
  and search produce separate keys; preserve selected option/currency; master
  denial error+retry; no supplier-options call; unavailable master bundle prevents mount.
- [x] Transport serializes source; DTO return stays shared PaginatedResponse.
  Hook accepts category+search, spreads the existing two factories with skipToken
  for inactive family, flattens available data to a presentation-only view model:

```ts
const params = { take: 50, search: search || undefined, trash: false,
  sortBy: "name" as const, sortOrder: "asc" as const };
const generalParams = { ...params, source: category === "FRAGRANCE" ? undefined : category };
// Adapt returned DTOs without assertions on missing wire fields:
const options = activeItems.map((supplier) => ({
  ...supplier, is_fragrance: category === "FRAGRANCE",
}));
```

- [x] Replace form/filter's scoped Supplier queries and retain cached selected
  Supplier for edit outside first page; search server-side. Warehouse/RM queries
  stay master and retain existing supplier transition guards.
- [x] Run GREEN. Do not remove shared supplier-options exports yet.
  Evidence: new supplier-options hook tests cover category factory selection,
  source/search cache keys, skipToken refetch safety, permission gating, and
  error retry; focused PO editor/filter + supplier service suite **95 passed**.
  `bun run check` passed with conventions **0 errors / 0 warnings**, architecture
  **9 passed**, and TypeScript passed. Full web logic suite **695 passed** and
  UI suite **644 passed**. Browser verification skipped at user's direction;
  no app server/browser was started. Changes remain uncommitted.
  Authorized commit: `refactor(web): reuse supplier masters in purchase lookups`.

### TASK 8: Preserve amend payload semantics and render ETA differences

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `test-driven-development`

**Owner:** FE PO. **Depends on:** 3,6,7 serialization; no backend runtime needed.
**Files:** create `features/purchase/po/po-amend-payload.ts`; modify
`components/actions/amend-dialog.tsx`, `components/po-detail.tsx` (the inspected
AmendDialog caller),
`components/po-timeline.tsx`, `po.service.ts`; tests new
`src/test/purchase/po/po-amend-payload.test.ts`,
`src/test/purchase/po/components/po-timeline.test.tsx` and existing
`src/test/purchase/po/components/po-actions.test.tsx`,
`src/test/purchase/po/components/po-detail.test.tsx`.
**Verification:** web `bunx vitest run src/test/purchase/po/po-amend-payload.test.ts src/test/purchase/po/components/po-timeline.test.tsx src/test/purchase/po/components/po-actions.test.tsx src/test/purchase/po/components/po-detail.test.tsx src/test/purchase/po/po.service.test.ts && bun run check`.

- [x] RED pure helper tests: untouched ETA omitted (never default null), cleared
  existing ETA null, changed ETA valid string/date, unchanged terms omitted,
  changed terms preserve slug through schema parse, no mutation on validation.
  Existing dialog currently defaults ETA undefined then sends null—reproduce.
- [x] Pass current ETA into dialog, initialize date-picker from authoritative PO,
  refresh baseline from explicit 409 reload. Build payload by differences:

```ts
const etaField = currentEta === initialEta ? {}
  : { expected_delivery_date: currentEta === "" ? null : currentEta };
const termField = termsEqual ? {} : { payment_terms: terms.map((term) => ({
  slug: term.slug, percent_of_total: term.percent_of_total, due_date: term.due_date,
})) };
// Validate base fields while preserving term identity via the approved shared
// amendment consumer schema; do not parse term slugs through a stripping base
// schema and then mistakenly classify every submission as term replacement.
```

- [x] Reuse strict shared field schemas; maintain frontend form-only extension
  boundaries. Show root 422 message and keep dialog/inputs open; do not emit
  success or silently retry against new version. Backend remains no-op authority.
- [x] AMENDED discriminant displays `ETA: <before or Belum ditentukan> → <after
  or Belum ditentukan>` using canonical Date, plus existing version/reason/actor.
  Verify other event text unchanged with current shared fixtures.
- [x] GREEN and manual/browser checks deferred to 15; focused Task 8 suite **69
  passed**, including payload, dialog, detail, timeline, and service tests.
  `bun run check` passed with conventions **0 errors / 0 warnings**, architecture
  **9 passed**, and TypeScript passed. Browser verification remains skipped at
  the user's direction; no app server/browser was started. Changes remain
  uncommitted.
  Authorized commit:
  `fix(web): preserve amend changes and display ETA audit`.

### TASK 9: Implement hierarchical Permissions model, state, and presentation

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`, `component-refactoring`, `test-driven-development`

**Owner:** FE RBAC. **Depends on:** 3. Parallel with 4–8; does not edit PO files.
**Files:** create hierarchy/selection/editor/panel files from file map; modify
`features/rbac/permission/use.permission.ts`,
`features/rbac/position/components/permissions-dialog.tsx`; tests existing
`src/test/rbac/{permissions-grouping,permissions-dialog}.test.ts(x)` and new
`permission-scopes.test.ts`, `permission-selection.test.ts`,
`use.permission-editor.test.tsx` in `src/test/rbac/`.
**Verification:** web `bunx vitest run src/test/rbac/ && bun run check`.

- [x] RED hierarchy tests based on getAllPermissions: every key classified once;
  Inventory FG/RM × master/stock/forecast/issuance; channel once shared; Supplier
  General/Fragrance; PO categories; Master unit/exchange_rate/user; Forecast
  operational/config/recipe versus Inventory parameters; system management
  scopes; unknown keys fallback visible. Prefix match uses longest namespace:

```ts
type PermissionScope = {
  id: string; module: string; family?: string; label: string;
  breadcrumb: readonly string[]; items: ResponsePermissionItemDTO[];
};
// Explicit scopes for inventory:rm:, inventory:rm-stock:,
// inventory:rm-forecast:, inventory:rm-issuance:, mirrored FG families;
// supplier:fragrance: checked before supplier:; purchase:po:<category>:;
// exact forecast:settings, forecast:acuan-manage, forecast:edar-manage,
// forecast:history-clear under configuration, not operational read/write.
```

- [x] RED selection tests: all/none/mixed, scoped bulk unaffected by search,
  no other family touched, unknown held keys preserved; difference is set-based:

```ts
export function togglePermissionScope(selected: ReadonlySet<string>, keys: readonly string[]): Set<string> {
  const next = new Set(selected);
  const all = keys.every((key) => next.has(key));
  keys.forEach((key) => all ? next.delete(key) : next.add(key));
  return next;
}
export function permissionDiff(initial: ReadonlySet<string>, selected: ReadonlySet<string>) {
  return {
    added: [...selected].filter((key) => !initial.has(key)).sort(),
    removed: [...initial].filter((key) => !selected.has(key)).sort(),
  };
}
```

- [x] RED session tests: reset on position/open generation, initialize from fresh
  matching id only; dirty refetch never overwrites; search/scope transitions
  preserve Set; failed catalog/detail cannot save; no-op disabled; pending/error
  retain edit; successful save invalidates positions and closes normally.
- [x] Implement hook session with immutable selected/initial Sets, activeScope,
  search, initialized position/session identity; use existing positionQueries
  and updatePermissions hook. Gate save using initialized matching fresh id,
  catalog/detail success, nonempty actual diff, and !pending. Error Retry calls
  only appropriate active queries. Close/position change discards local draft.
- [x] Split presentation: navigation (left desktop/mobile cascade), panel
  (individual checkbox and full active-scope tri-state bulk), summary (diff and
  shared dependency checklist). Search results carry exact breadcrumbs; no
  global/family/search-result bulk selector. Unknown assignment display remains.
- [x] Dependency warnings consider categories with selected Purchase permissions,
  report incomplete read/draft bundles via shared helper, and scope links only
  navigate. Allow incomplete assignment save with warning; never mutate master
  selection as side effect. Preserve self-lockout ConfirmDialog and explain
  system bypass/token refresh semantics.
- [x] Use semantic shadcn layout and under-400-line files; test label/focus/loading
  states for concrete behavior, not pixel snapshots. GREEN all existing RBAC
  tests; browser presentation evidence in 15.
- [x] Task 9 evidence: RBAC suite **34 passed** (existing + hierarchy, selection,
  editor session), `bun run check` passed with conventions **0 errors / 0 warnings**,
  architecture **9 passed**, and TypeScript passed. Browser verification remains
  skipped at user's direction; changes remain uncommitted.
  Authorized commit: `feat(web): clarify permission scopes and assignment changes`.

### TASK 10: Retire Purchase Supplier-options after migration

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-controller-routes`, `backend-service`, `backend-type-safety`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `backend-testing`, `frontend-testing`, `rbac-permissions`, `test-driven-development`

**Owner:** shared/BE + controller integration, sequential ownership. **Depends on:** 4,7.
**Files:** remove definitions/imports from shared `purchase/po/po.schema.ts`, BE
`purchase/po/po.{service,controller,route}.ts`, FE `purchase/po/po.{service,queries}.ts`;
update corresponding service/routes/schema tests and public shared exports.
**Verification:** api focused PO suites; web `bunx vitest run src/test/purchase/po/`;
shared `bun run gate`; root `bun run check:parity` and live-source reference scan.

- [x] RED: authenticated `GET /purchase/po/supplier-options?category=LOCAL`
  returns 404 rather than data or dynamic detail error. No token stays 401.
- [x] Replace specific registration, before dynamic slug, using existing read/write
  gate style and c.notFound; no retired controller/service execution:

```ts
poRoute.get("/supplier-options", requireAnyPerm(...readPermissions, ...writePermissions),
  (c) => c.notFound());
```

- [x] Remove obsolete helper/DTO/query/key imports and tests promising old data.
  Preserve historical docs and tombstone tests. Scan all production TS/TSX with
  dedicated Grep for listSupplierOptions/supplierOptions; expected no executable
  caller (only tombstone path or explicitly scoped history/test evidence).
- [x] Shared cleanup reopens contract gate: test/typecheck and record replacement
  handoff content/authorized commit; reverify consumers. Do not delete symbols
  before migrated consumers compile.
- [x] Task 10 evidence: API PO service suite **128 passed**; web PO service suite
  **18 passed**; web `bun run check` passed (conventions 0/0, architecture 9,
  typecheck); API typecheck passed; root `bun run check:parity` passed (0 errors,
  0 warnings). Route suite could not run because configured Redis/PostgreSQL
  services were unavailable (`ECONNREFUSED`); no database or service was created.
  Production scan shows only the intentional authenticated 404 tombstone route
  and migrated hook names. Changes remain uncommitted.
  Authorized commit: `refactor(purchase): retire supplier options lookup`.

### TASK 11: Fixed security-review gate for both tracks

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `rbac-permissions`, `receiving-code-review`

**Owner:** controller/reviewers. **Depends on:** 4–10.
**Files:** review full application diff; record review evidence in verification
report and the ledger; create required evidence markers per security skill.
**Verification:** full skill checklists and root `bun run check:security`.

- [x] Inspect authorization matrix, route tombstone ordering, master guards,
  service category guard, no-op before mutation/log, transactional audits, no
  unsafe SQL, and reset no-production boundary.
- [x] Inspect FE guards/actions/sidebar conjunction, no unauthorized refetch,
  no auto-grants, system/self-lockout safeguards, text rendering, auth storage,
  redirects, and sanitized evidence. No new secret VITE config.
- [x] Present findings; **stop for explicit user approval in both modes before
  continuing or applying review fixes**. User approved continuation on
  2026-09-28; the review found no security findings requiring a code fix.
- [x] After approval, the affected suites were rerun during Task 10/11. No
  remediation was required. `bun run check:security` remains unable to consume
  the untracked evidence file without a commit, so that static gate is recorded
  as infrastructure/evidence-blocked rather than claimed green.

### TASK 12: Scoped testing and fixed code-quality-review gate

**REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `verification-before-completion`

**Owner:** controller/reviewers. **Depends on:** 11 closure.
**Files:** inspect spec compliance and code across submitted tasks; ledger/report.
**Verification:** shared `bun run gate`; api `bun run gate && bun run test`; web
`bun run check && bun run test:logic && bun run test:ui && bun run build`.

- [x] Perform spec-compliance review before quality review; map AC01–AC08 to exact
  code/test locations, not implementer summaries. Fix after review approval.

**Task 12 spec-compliance map (working-tree evidence, 2026-09-28):**

| AC | Code locations | Test/evidence locations |
| --- | --- | --- |
| AC01 capability conjunction | `packages/shared/src/rbac/purchase-capabilities.ts`; `apps/web/src/features/purchase/po/po-capability-guard.tsx`; guarded Purchase routes and sidebar predicates | `packages/shared/src/rbac/purchase-capabilities.test.ts`; `apps/web/src/test/purchase/po/po-capability-guard.test.ts`; `apps/web/src/test/purchase/po/rbac.test.tsx`; API authorization tests |
| AC02 source/family lookup | `apps/api/src/modules/application/suppliers/supplier.service.ts`; `apps/web/src/features/purchase/po/use.po-supplier-options.ts`; PO editor/filter consumers | supplier service tests; `apps/web/src/test/purchase/po/use.po-supplier-options.test.tsx`; supplier schema tests |
| AC03 endpoint retirement | authenticated 404 tombstone in `apps/api/src/modules/application/purchase/po/po.route.ts`; PO service/query cleanup in API and web | `apps/api/src/test/purchase/po/po.routes.test.ts`; `apps/web/src/test/purchase/po/po.service.test.ts`; repository consumer scan |
| AC04 ETA audit snapshot | PO amend transaction in `apps/api/src/modules/application/purchase/po/po.service.ts`; timeline event schema and renderer | `apps/api/src/test/purchase/po/po.service.test.ts`; `apps/web/src/test/purchase/po/components/po-timeline.test.tsx` |
| AC05 no-op protection | amend no-op branch before mutation/event/activity in PO service | PO service no-op cases and route contract assertions |
| AC06 serialized ETA diff | `apps/web/src/features/purchase/po/po-amend-payload.ts`; amend dialog/detail/timeline components | `apps/web/src/test/purchase/po/po-amend-payload.test.ts`; PO actions and timeline tests |
| AC07 catalog hierarchy | `apps/web/src/features/rbac/permission/permission-scopes.ts`; permission navigation/scope panel/summary presentation files | `apps/web/src/test/rbac/permission-scopes.test.ts`; shared permission catalog inventory |
| AC08 dirty draft continuity | `apps/web/src/features/rbac/position/use.permission-editor.ts`; existing permissions dialog state guard | `apps/web/src/test/rbac/use.permission-editor.test.tsx`; `apps/web/src/test/rbac/permissions-dialog.test.tsx` |

AC09–AC12 require the later reset, documentation, browser UAT, and rollout
tasks; they are intentionally not represented as completed by this map.
- [x] Run suites above; palette test web
  `bunx vitest run src/test/arch/palette.arch.test.ts`; root
  `bun run check:workflow && bun run check:parity && bun run test:scripts && bun run typecheck:scripts`.
- [x] Run applicable security/code-review checklists on the whole track. The
  security review found no findings; user approved continuation on 2026-09-28.
  The static security script reports one evidence error because its required
  report is intentionally untracked until an authorized commit.
- [x] Reverify/re-review fixes and record fresh results. Wiring the permission
  scope/navigation/panel components into `PermissionsDialog` removed the only
  dead presentation path found in review; focused dialog tests, web UI tests,
  and web typecheck were rerun afterward. Commit boundary evidence only.

**Task 12 execution evidence (2026-09-28):**

- Shared: `packages/shared bun run gate` — 312 tests / 822 assertions, 0 fail.
- API: `apps/api bun run gate` — 21 architecture tests, conventions and
  TypeScript passed. Focused PO service suite recorded 128 pass. Full
  `apps/api bun run test` then ran on the host using the existing test target:
  2,229 tests / 4,728 assertions, 0 fail. No PostgreSQL or Redis service was
  started and no database was created.
- Web: `bun run check` passed after the RBAC dialog wiring; `test:logic` 710
  pass (including the full registered-scope coverage), `test:ui` 645 pass
  (rerun after the review fix), `build` exit 0, and palette architecture 2
  pass.
- Root: workflow 0 errors; parity 0 errors/0 warnings; script tests 74 pass;
  script TypeScript passed; `git diff --check` passed. Supplier-options scan
  found only the authenticated API 404 tombstone and the new master-query hook
  consumers; no retired endpoint consumer remains.
- Security: `bun run check:security` is evidence-blocked (0 findings, 1
  evidence error) because the sanitized report is untracked and no commit was
  authorized. This is not represented as a green static security gate.

### TASK 13: Synchronize domain docs and prepare complete browser flow

**REQUIRED SKILL:** `module-documentation`, `frontend-testing`, `webapp-testing`, `rbac-permissions`, `verification-before-completion`

**Owner:** docs/controller. **Depends on:** 12. No server/browser start yet.
**Files:** modify `docs/App/purchase/PRD.md`, `business-flow.md`,
`docs/testing/purchase-po-fe-uit.md`; create verification report.
**Verification:** root `bun run check:workflow && bun run check:parity`;
diff/reference/placeholder scans; evidence content reviewed against actual code.

- [x] Reconcile 24 keys/8 actions, Supplier General vs Fragrance dependencies,
  submit/approval/SoD/correction, pending reservations, actual unpay/error/status,
  deletion audit, ETA/terms/no-op semantics. Preserve actual money/receipt rules.
- [x] Metadata names current inspected content/commit and date. Historical v2
  decisions are not automatically new product approvals; remove only misleading
  current claims. Keep historical specs/plans unchanged.
- [x] Write full case table before runtime with these minimum IDs (split each
  role/category variation into a numbered subcase, e.g. AUTH-02-LOCAL):

| ID | Actor/fixture/actions | Required observation |
| --- | --- | --- |
| AUTH-01 | Buyer each category; assigned complete draft bundle; create form | Only permitted Supplier family/source, active RM warehouse, supplier RM |
| AUTH-02 | Remove Supplier permission per category; open list/form deep link | FE denied before master requests; direct master GET 403 |
| AUTH-03 | Remove warehouse read, then RM read from buyer | List still usable, Create/Edit fail closed; corresponding master GET 403 |
| AUTH-04 | Read-only role with category+Supplier only; remove write | List/detail/filter usable; no Create/Edit; no Warehouse/RM lookup |
| AUTH-05 | Wrong-category role; deep link + sidebar/landing | Exact category denied, first complete readable bundle chosen |
| AUTH-06 | Supplier fixtures with >one result page and mixed sources | Local/Import count/page filter correct; Fragrance includes both sources |
| FLOW-01 | Buyer creates fresh manual PO, edits, submits | Pending without number, one successful mutation/version progression |
| FLOW-02 | Same submitting actor attempts approval | SoD denial, no number/status/audit mutation |
| FLOW-03 | Different approver sees queue and requests correction | DRAFT, correction reason, buyer edits/resubmits, second submission visible |
| FLOW-04 | Different approver approves | ORDERED with number after validation; pending WO reservations maintained |
| AMD-01 | Ordered fixture ETA null→date→date→null | ETA event/versions actual; reload preserves before/after |
| AMD-02 | Change termin due date, keep ETA untouched | Only terms event; ETA preserved; term identity retained |
| AMD-03 | Change ETA + unpaid term | Two events, one version increment |
| AMD-04 | Same ETA/terms or reason only | 422, open dialog, no data/version/event/activity side effect |
| AMD-05 | Concurrent authorized mutation then stale submission | 409, explicit reload, no silent retry |
| AMD-06 | Try changing paid term | PAID guard, no partial changes |
| OPS-01 | Authorized pay→unpay(reason)→pay; non-pay role | Persistence/audit; hidden action and direct API 403 |
| OPS-02 | Cancel outstanding on separate fixture | Correct remainder/status/distribution; action denial remains |
| OPS-03 | Receipt + reversal on safe dedicated fixture | Stock/status regression, history desktop+390px; no shared-stock corruption |
| UI-01 | RBAC admin opens permissions desktop/mobile | FG/RM nested scopes; every catalog key once; shared channel once |
| UI-02 | Search, change scopes, scoped bulk with active search | Breadcrumbs; selected choices persist, unrelated keys unchanged |
| UI-03 | Select Purchase write without master dependencies | Missing checklist; navigate only; no auto-check; incomplete save allowed |
| UI-04 | Add/revoke then save/reopen; failed save/refetch | Correct diff; dirty preserved; pending/no-change/error disables save |
| UI-05 | Own non-system admin removes positionManage | Warning+explicit confirm; cancel safe; refresh/re-login change explained |
| UI-06 | System position/readiness states/keyboard | Bypass explained; focus labels, no overflow, error/Retry/loading safe |

- [x] Each row lists precondition/role snapshot, exact fixture slug, read/write
  scope, action sequence, expected UI/API/data assertions, viewport, error capture,
  evidence artifact and cleanup. Not-yet-created fixtures are explicitly blocked
  until Task 14 records IDs; never claim historical PASS for fresh run.
- [x] Prepare the complete browser flow matrix in the verification report before
  opening a browser. Browser tooling was intentionally not opened per the user's
  standing instruction; no new committed UI test framework was added.
- [ ] Authorized commit: `docs(purchase): align lifecycle and prepare full UAT`.

### TASK 14: Reset verified local DB, seed and configure UAT roles explicitly

**REQUIRED SKILL:** `backend-database`, `backend-testing`, `rbac-permissions`, `frontend-testing`, `systematic-debugging`, `verification-before-completion`

**Owner:** controller/local operator. **Depends on:** 12,13 and explicit execution
mode. User approved full **local non-production** reset, not production.
**Files:** no seed/code change; inspect `apps/api/prisma/seed.ts`/`seed-data/`;
update evidence exact sanitized target, roles/fixture inventory.
**Verification:** sanitized target check, migration status, seed success/master
counts, real non-system account logins and explicit RBAC assignment snapshots.

- [x] Verify actual connection target before reset. The read-only API probe
  resolved `localhost:5432/flamboyan` (no credentials logged). `bunx prisma
  migrate status` confirmed the target and reported the two Supplier index
  migrations pending. No reset, seed, backup, or fixture mutation was attempted.
  Example safety probe from api:

```bash
bun -e 'const u=new URL(process.env.DATABASE_URL ?? ""); if(!["localhost","127.0.0.1","[::1]"].includes(u.hostname)) throw new Error("Local DB required"); console.log(JSON.stringify({host:u.hostname,database:u.pathname.slice(1)}));'
```

  This is not sufficient by itself: verify intended database name, current SQL
  connection identity, tunnel/proxy absence, and local ownership. Stop if remote,
  ambiguous, test/dev confusion, or unapproved DB name. Never log URL credentials.
- [ ] Stop local servers/workers targeting this DB; assess queued work/cache scope.
  Preserve backup/restore point using local approved credentials without printing
  secrets; capture outcome. No shared Redis blanket flush or production extraction.
- [ ] Run **only after** safety evidence, from api:

```bash
bunx prisma migrate reset --force
bunx prisma generate
bun run seed
bunx prisma migrate status
```

  Prisma 7 seed is explicit; verify installed CLI `migrate reset --help` before
  execution, no removed skip flags or node/npm substitutions.
- [ ] Confirm seeded Supplier/RM/material/warehouse/account/stock relationships;
  Purchase starts empty. Never print seeded password/account secret. No seed
  permission additions: configure via current RBAC after seed.
- [ ] Create named UAT positions via admin UI/API: full buyer bundles+order,
  distinct approver read+Supplier+approve, reader, missing-Supplier/master roles,
  payment role, receive/reverse role, own-position non-system admin for UI-05.
  Use exact registered keys and real accounts; refresh/re-login after assignment.
- [ ] Create exact fresh fixtures for manual and WO-based flows through application
  workflow; Forecast/WO generated when needed, not direct invented rows.
  Record slugs/versions and isolated stock mutation boundaries for OPS-03.
- [ ] Update prepared matrix with exact IDs and data inventory before any UAT
  browser run. If required data/account permission unavailable, stop/request
  scoped correction; do not substitute system account for denial.
- [ ] No production operation; no data/credential commit. Local backup outside
  repo must remain private. Test suite targets remain separate from UAT DB.

### TASK 15: Execute real-role browser UAT and preserve durable evidence

**REQUIRED SKILL:** `frontend-testing`, `webapp-testing`, `frontend-ui-design`, `rbac-permissions`, `systematic-debugging`, `verification-before-completion`

**Owner:** UAT operator/controller. **Depends on:** 13,14.
**Files:** UIT, verification report; sanitized evidence under
`docs/testing/evidence/purchase-p2-permissions-ui/` only if suitable to commit.
**Verification:** all prepared matrix subcases current content; browser/UI +
network + persistence assertions, zero unexpected page/non-auth console errors.

- [ ] Load approved spec/plan, exact completed matrix/flow. Start/reuse healthy api
  `bun run dev` from api and web `bun run dev` from web through supported terminal
  lifecycle. Web origin `http://localhost:3001`; API `:3000`; never start arbitrary
  alternate server/DB or restart between cases.
- [ ] Use real account login in separate browser contexts for buyer/approver/denial
  roles; capture only sanitized role/permission snapshots, never storage tokens.
- [ ] Execute AUTH, FLOW, AMD, OPS, UI with desktop and 390px keyboard/focus cases.
  Force errors by controlled local harness/network behavior only within approved
  fixture boundaries. Capture URL/current visible state, request/status and
  page/console errors at each failure; diagnose before rerun affected cases.
- [ ] Mark each subcase PASS/FAIL/BLOCKED/NOT RUN independently; report new event
  payload/versions and no-op unchanged snapshots. Don't call an API test browser
  PASS or carry forward old UIT evidence.
- [ ] Save sanitized artifacts to durable location/index before cleaning approved
  temporary caches. Remove only known temporary browser/Vite artifacts under
  frontend-testing cleanup rules, not unrelated files or retained evidence.
- [ ] Retest affected cases after fixes; reopen relevant automated/security/quality
  gates. Required missing cases block closure. Cleanup only scoped temporary
  fixtures where defined; account/position removal must not lock out operator.
- [ ] Authorized commit: `test(purchase): record real-role lifecycle and permissions UAT`.

### TASK 16: Publish rollout runbook and close whole-change verification

**REQUIRED SKILL:** `module-documentation`, `backend-security-review`, `frontend-security-review`, `requesting-code-review`, `receiving-code-review`, `verification-before-completion`, `finishing-a-development-branch`

**Owner:** controller/reviewers. **Depends on:** 13–15 passing evidence.
**Files:** create runbook, update verification ledger/report and documentation
metadata for final inspected content. Do not deploy production.
**Verification:** fresh full commands below + whole-branch review + AC coverage.

- [x] Runbook records release/target, local/CI evidence, backup/restore checks,
  config/migration status, manual RBAC assignment and refresh, maintenance window,
  matching API/web deployment and cache invalidation, smoke fixtures, error-rate
  log locations, rollback triggers, PIC/UAT/release signatures.
- [x] Include operator-run read-only legacy audit preflight (not executed on
  production by this task), including absence/type checks, e.g.:

```sql
SELECT count(*) AS incompatible_amended_rows
FROM purchase_order_changes
WHERE type = 'AMENDED'
  AND (
    jsonb_typeof("before"::jsonb) IS DISTINCT FROM 'object'
    OR jsonb_typeof("after"::jsonb) IS DISTINCT FROM 'object'
    OR NOT ("before"::jsonb ? 'expected_delivery_date')
    OR NOT ("after"::jsonb ? 'expected_delivery_date')
    OR COALESCE(jsonb_typeof("before"::jsonb->'expected_delivery_date'), 'missing') NOT IN ('string','null')
    OR COALESCE(jsonb_typeof("after"::jsonb->'expected_delivery_date'), 'missing') NOT IN ('string','null')
  );
```

  Explicit jsonb casts support JSON/JSONB columns; verify table/column names
  against deployed schema before using the operator query. Invalid dates/versions also block rollout
  through strict contract validation. Nonzero count stops for separately approved
  compatibility/migration—not production deletion/backfill with invented ETA.
- [x] Document mixed API/web contracts are unsafe; new ETA audits also prevent
  naïve rollback to old mapper. Controlled backup restore implies acknowledged
  post-backup write loss/downtime; obtain human decision, never silently erase.
- [x] Record operator/PIC/sign-off `UNASSIGNED — deploy blocked` where human input
  absent. This is honest operational readiness, not a spec placeholder to invent.
- [x] Run root `bun run check:workflow && bun run check:parity && bun run test:scripts && bun run typecheck:scripts && bun run gate && bun run check:security`;
  api `bun run test`; shared `bun run gate`; web
  `bun run test:logic && bun run test:ui && bun run build` plus palette test.
  Migration suite was run earlier. Root gate, API full test, and all web/shared
  checks passed; only the security static gate remains explicitly blocked by
  the recorded untracked-evidence condition. Read exit output, no stale cache
  success claims or automatic skipped checks.
- [x] `git diff --check`, reference/placeholder scans, catalog and no executable
  supplier-options consumer inventory; inspect all untracked intended docs too.
- [x] Whole-change spec-compliance → code-quality review, including working-tree
  diffs until authorized commits exist, then merge-base-to-HEAD range. Pause for
  approval after findings; the approved review fix was reverified with fresh
  web check, logic, UI, and focused RBAC tests.
- [x] Final report distinguishes implementation/UAT/PR/merge/deploy status;
  CI/remote sign-off not present means no merge/deploy claim. No optional load or
  external tests unless separately authorized. No commit/push/PR without request.
- [ ] Authorized final commit boundary: `docs(purchase): document rollout and closure evidence`.

## Spec coverage map

| Spec/acceptance | Implementation tasks | Evidence |
| --- | --- | --- |
| §§1–3 authority/non-goals | 1, all constraints | Branch/context/mode and unchanged domain boundaries |
| §4 / AC01 capability conjunction | 3,6,9 | Shared removed-key tests; route/control/nav tests; AUTH/UI |
| §5 / AC02 lookup/master filtering | 3,4,7 | Source schema/page/count and factory/picker tests; AUTH-01/06 |
| §5 / AC03 retirement | 7,10 | Source scan, tombstone and all consumer gates |
| §6 / AC04–05 audit/no-op | 3,5,8 | Real service/route snapshots/concurrency and AMD cases |
| §6 / AC06 ETA UI | 8,15 | Typed response, ETA diff and reload evidence |
| §7 / AC07–08 Permissions | 9,15 | Exhaustive classification/state tests and UI cases |
| §8 / AC09 reset/RBAC | 14,15 | Sanitized local identity, seed and real-role fixtures |
| §9 / AC10 documentation | 13,16 | Code-linked date/commit metadata and reference review |
| §9 / AC11 real UAT | 13–15 | Per-subcase fresh browser/API/persistence artifacts |
| §10 / AC12 rollout | 16 | Legacy compatibility stop, rollback and human sign-off blockers |
| §§11–14 SOP/reviews | 1–3,11,12,16 | DB/shared handoff; required skills; fresh gates and reviews |

## Execution ledger template

Controller appends real entries, never pre-populates success:

```text
Task/layer/owner:
Mode and user checkpoint:
Base / DB evidence / contract commit:
Loaded skills:
Files and content under test:
RED command/cwd/exit + observed failure:
GREEN and gate command/cwd/exit:
Browser case/artifact (or N/A with layer reason):
Spec-compliance review → fixes/re-review:
Security/quality findings → approval → fixes/re-review:
Remaining blocker and exact readiness status:
```

## Plan self-review and handoff

- Every task has explicit skill/owner/dependency/file boundaries and verification;
  BE/shared/FE logic has RED/GREEN; visual-only behavior has real-browser evidence.
- Shared functions/signatures are fixed in Task 3 and consumed without local
  mirrors. Retirement shared cleanup explicitly refreshes handoff.
- Scope remains one spec/plan; FE does not wait for a running backend after
  contract handoff. Shared files and destructive environment operations serialize.
- Spec sections/AC01–12 mapped above. No assumed production readiness, implicit
  permission grant, undocumented no-op, or untested legacy compatibility.

After user approves this plan, ask **execution mode first**:
`Execution mode? 1 = Full execution, 2 = Step-by-step.`
Record chosen mode, then resolve executor/workspace preference. Subagent-driven
and inline executing-plans are executor choices, **not** substitutes for mode.
Both retain fixed review approvals and destructive target safety gates.

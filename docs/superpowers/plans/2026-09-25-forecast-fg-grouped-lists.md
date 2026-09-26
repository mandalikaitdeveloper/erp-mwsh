# Forecast and Finished Good Grouped Lists Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep Forecast and Master Finished Good as flat row tables while ordering them by Forecast Settings groups, exposing group labels, and seeding deterministic multi-member groups.

**Architecture:** Existing `ForecastGroup` and `FinishGoodForecastParam` relations remain the source of truth. A tested additive shared response contract gates API and web consumers; each backend service pages in stable group/role order without N+1 reads, while a pure seed planner reuses the canonical bootstrap engine and a transaction applies only seed-owned changes. The frontend renders returned membership in both Name cells and Forecast product metadata from the same bounded hydration query.

**Tech Stack:** Bun, TypeScript, Zod, Prisma/PostgreSQL, Hono, TanStack Start/React 19, TanStack Table/Query, Bun test, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-09-25-forecast-fg-grouped-lists-design.md`

---

## Execution Context

- Execution mode: `FULL EXECUTION`
- Executor: `Codex (inline, executing-plans)`
- Branch/base: `feature/forecast-fg-grouped-lists` from the current `feature/purchase-v15-phase2` state
- Worktree: current worktree, per user instruction; do not create another worktree
- Remote: do not push during planning or implementation unless the user explicitly requests it, because GitHub Actions minutes are exhausted
- Database gate: existing schema and indexes are expected to suffice; Task 1 must verify this before the shared-contract consumer fork

## Global Constraints

- Read and follow `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, `docs/ai-development-flow.md`, `docs/product-context.md`, the approved spec, and the full required skill files before editing.
- Preserve the untracked `docs/App/master/{PRD,SPEC,PLAN}.md` files; they are unrelated user work and must not be staged.
- Database → tested shared contract → backend/frontend consumers is the dependency order. Commit the tested shared contract before consumer tasks diverge.
- No migration, new endpoint, permission, activity log, expandable group UI, synthetic group row, or frontend wire-schema mirror.
- Runtime grouping always comes from persisted Forecast Settings membership. Seed suggestions are bootstrap input, not an alternate runtime grouping source.
- Ordering is group name A–Z, role `ANCHOR → MIRROR → FULL_ATOM → INDEPENDENT → null`, requested row sort inside each partition, stable code/ID ties, then ungrouped rows last.
- Pagination remains row-based and is applied by the database before detail hydration. Never fetch all matching FGs to sort them in JavaScript.
- Relation metadata must be loaded in bounded queries independent of row count; no N+1 query is allowed.
- If raw SQL is required, use typed rows, `Prisma.sql`, bound values, and closed whitelists for sort expressions and directions.
- Backend/shared/seed logic uses RED → GREEN → REFACTOR. Presentation-only UI follows visual/browser verification under `docs/conventions/testing-policy.md`; do not add placeholder component tests solely for markup.
- Do not weaken existing response fixtures by making `forecast_group` optional. Update every fixture to provide a valid membership or explicit null.

## File Map

| File | Responsibility |
|---|---|
| `packages/shared/src/forecast/settings/group.schema.ts` | Canonical reusable Forecast Group membership response schema/type. |
| `packages/shared/src/forecast/settings/settings.schema.test.ts` | Membership boundary tests. |
| `packages/shared/src/forecast/forecast.schema.ts` | Add membership plus required nullable category/size/UOM metadata to Forecast response. |
| `packages/shared/src/forecast/forecast.schema.test.ts` | Forecast response contract regression. |
| `packages/shared/src/inventory/fg/fg.schema.ts` | Add membership to FG response. |
| `packages/shared/src/inventory/fg/fg.schema.test.ts` | FG response contract regression. |
| `apps/api/prisma/seed-data/forecast-groups.ts` | Pure deterministic seed plan plus bounded persistence function. |
| `apps/api/src/test/forecast/settings/forecast-groups.seed.test.ts` | Seed plan and persistence ownership/idempotence tests. |
| `apps/api/prisma/seed.ts` | Invoke Forecast Group seed after FG/Forecast Params exist. |
| `apps/api/src/modules/application/forecast/internal/forecast.types.shared.ts` | Select relations needed for Forecast membership and product metadata mapping. |
| `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts` | Map Forecast Group membership and category/size/UOM to Forecast DTO. |
| `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts` | Stable grouped Forecast ID paging and hydration. |
| `apps/api/src/test/forecast/forecast.service.test.ts` | Forecast grouped ordering/paging/query-count coverage. |
| `apps/api/src/modules/application/inventory/fg/fg.service.ts` | Stable grouped FG paging, relation include, DTO mapping. |
| `apps/api/src/test/inventory/fg/fg.service.test.ts` | Master FG grouped ordering/filtering/paging/query-count coverage. |
| `apps/api/src/test/forecast/forecast.routes.test.ts` | Parsed Forecast route response includes membership. |
| `apps/api/src/test/inventory/fg/fg.routes.test.ts` | Parsed FG route response includes membership. |
| `apps/web/src/features/forecast/components/forecast-group-label.tsx` | Compact accessible label shared by Forecast column variants. |
| `apps/web/src/features/forecast/components/forecast-product-label.tsx` | Shared active/inactive Forecast name, metadata, and group stack. |
| `apps/web/src/features/forecast/components/columns.tsx` | Render membership under the Forecast FG name. |
| `apps/web/src/features/inventory/fg/components/table/forecast-group-label.tsx` | Leaf-local compact group label for Master FG. |
| `apps/web/src/features/inventory/fg/components/table/columns.tsx` | Render membership in the Master FG name/category stack. |

## SOP Compliance — Backend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | Task 2 changes only canonical shared response schemas; API continues existing re-export/import patterns. |
| Schema 4-pair + Iron Law (R005) | Yes | Existing schema families are extended at their response bases; no derived transport schema is added. |
| Mutation handler logActivity (R002) | N/A | Runtime changes are reads; seed is offline bootstrap, not an HTTP mutation. |
| ≥2 mutations → `$transaction` (R003) | Yes | Task 4 applies group/member seed changes in one bounded transaction. |
| Single mutation try/catch (R007) | N/A | No new single-mutation service handler. |
| ApiResponse not `c.json` (R004) | N/A | Controllers are unchanged. |
| Route default export (R006) | N/A | Routes are unchanged. |
| DB-isolation — only service touches prisma (D1) | Yes | Runtime Prisma remains in Forecast/FG services; Prisma seed access stays in the seed-specific helper. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Task 2 contract gates Tasks 3–8; no API lib→module or frontend reverse dependency. |
| Index design (backend-database) | Yes | Task 1 inspects indexes and records bounded EXPLAIN evidence before implementation. |
| Raw SQL safety (backend-service §B) | Conditional | Tasks 5–6 use Prisma ordering when sufficient; otherwise typed parameterized ID queries with fixed sort maps. |
| HTTP status codes (backend-controller-routes) | N/A | Existing GET response status remains unchanged. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | Tasks require typed relations, raw rows, seed plans, and DTO mapping. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | Yes | Task 2 adds strict response fields only. |
| Testing — unit + integration (backend-testing) | Yes | Tasks 2–6 require contract, seed, service, route, stable paging, and query-count tests. |
| Import pipeline (backend-import-pipeline) | N/A | No import pipeline. |
| Export CSV (backend-export-csv) | N/A | Existing export stays unchanged. |

## SOP Compliance — Frontend

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | Tasks 7–8 accept the shared membership DTO shape through typed row props. |
| Return type `unknown` — use specific DTO (F006) | Yes | Existing services retain specific response DTOs; no new unknown return. |
| Mutation-hook naming (F002) | N/A | No mutation hook. |
| Component ≤400 lines (F003, advisory) | Yes | Small leaf-local label components avoid further growth in column files. |
| useMutation explicit generic (F004) | N/A | No mutation. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | UI reads `forecast_group` from `ResponseForecastDTO`/`ResponseFGDTO`; no local Zod contract. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | Yes | Response-only presentation adds no conversion/coercion. |
| No cross-feature .service.ts import (FS1) | Yes | Forecast and inventory/FG remain independent. |
| Layer direction (FL1-FL3) | Yes | Shared DTO → existing service/query → components. |
| Leaf-prefix naming (FN1) | Yes | New presentation helpers are named for their local leaf and do not repeat dotted ancestors. |

### Task 1: Verify database and ordering prerequisites

**REQUIRED SKILL:** `feature-context-load`, `backend-database`, `backend-service`, `backend-type-safety`

**Files:** Read `apps/api/prisma/schema.prisma`, migration `apps/api/prisma/migrations/20260803000000_forecast_settings_grouping/migration.sql`, generated Prisma types, and current Forecast/FG list services; no file change is expected unless evidence contradicts the approved no-migration design.

**Verification:** A bounded `EXPLAIN (ANALYZE, BUFFERS)` demonstrates page-ID ordering can use existing indexes at representative local scale; generated Prisma types either prove nested null-last ordering is expressible or justify the typed SQL path.

- [x] Confirm `forecast_group_id`, `forecast_role`, `mirror_source_fg_id`, their indexes, `ForecastGroup.name_key`, and enum order match the spec.
- [x] Compile a minimal scratch TypeScript expression against generated Prisma types to test whether relation ordering can express grouped-before-null plus nested group name and explicit null-last role.
- [x] Run a bounded query plan with a small `LIMIT` and representative filters. Record the plan summary in the execution notes, including row count, scan/index choice, sort memory, and execution time.
- [x] If a new index or migration is required, stop implementation and return to design approval. Do not silently add a migration.

### Task 2: Add the tested canonical membership contract

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-testing`, `backend-type-safety`, `frontend-type-safety`, `test-driven-development`

**Files:** Modify `packages/shared/src/forecast/settings/group.schema.ts`, `packages/shared/src/forecast/settings/settings.schema.test.ts`, `packages/shared/src/forecast/forecast.schema.ts`, `packages/shared/src/forecast/forecast.schema.test.ts`, `packages/shared/src/inventory/fg/fg.schema.ts`, and `packages/shared/src/inventory/fg/fg.schema.test.ts`.

**Verification:** `cd packages/shared && bun test src/forecast/settings/settings.schema.test.ts src/forecast/forecast.schema.test.ts src/inventory/fg/fg.schema.test.ts && bun run typecheck` → focused tests and typecheck pass.

- [x] **RED:** Add membership tests that accept every valid role and null, accept explicit null membership on both row types, and reject malformed GUID, blank name, unknown role, missing `forecast_group`, and an extra membership key.

```ts
const membership = {
  id: "0f3f56dc-51ae-4d91-ae77-4419ffca2e94",
  name: "ROSE",
  role: "ANCHOR" as const,
};

expect(ResponseForecastGroupMembershipSchema.parse(membership)).toEqual(membership);
expect(ResponseForecastGroupMembershipSchema.safeParse({ ...membership, role: "PRIMARY" }).success).toBe(false);
expect(ResponseForecastGroupMembershipSchema.safeParse({ ...membership, id: "not-a-guid" }).success).toBe(false);
```

- [x] Run the focused tests and confirm they fail because the schema/required fields do not yet exist.
- [x] **GREEN:** Export the canonical membership schema/type and attach it as a required nullable field to both response schemas.

```ts
export const ResponseForecastGroupMembershipSchema = z.object({
  id: z.guid(),
  name: z.string().trim().min(1).max(100),
  role: ForecastRoleEnumSchema.nullable(),
}).strict();
```

- [x] Update every touched shared fixture with `forecast_group: null` or a valid membership; do not make the property optional.
- [x] Run focused tests, shared conventions, and typecheck until green.
- [x] Commit only the tested shared prerequisite:

```bash
git add packages/shared/src/forecast/settings/group.schema.ts packages/shared/src/forecast/settings/settings.schema.test.ts packages/shared/src/forecast/forecast.schema.ts packages/shared/src/forecast/forecast.schema.test.ts packages/shared/src/inventory/fg/fg.schema.ts packages/shared/src/inventory/fg/fg.schema.test.ts
git commit -m "feat(shared): expose forecast group membership"
```

### Task 3: Build the seed plan with pure RED/GREEN tests

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-testing`, `backend-type-safety`, `test-driven-development`

**Files:** Create `apps/api/prisma/seed-data/forecast-groups.ts` and `apps/api/src/test/forecast/settings/forecast-groups.seed.test.ts`.

**Verification:** `cd apps/api && bun test --serial src/test/forecast/settings/forecast-groups.seed.test.ts --test-name-pattern "plan"` → all pure planner tests pass without importing/executing `seed.ts`.

- [x] **RED:** Define small production-shaped fixtures for `HAMPERS Rose 100`, `Rose 2`, `Rose 110`, and singleton `Musk 100`; assert one ROSE plan, deterministic roles/mirror source, and singleton exclusion.

```ts
const plans = buildForecastGroupSeedPlans([
  fg("FG-ROSE-100", "HAMPERS Rose 100", "hampers-parfum", 100),
  fg("FG-ROSE-002", "Rose 2", "parfum", 2),
  fg("FG-ROSE-110", "Rose 110", "parfum", 110),
  fg("FG-MUSK-100", "Musk 100", "parfum", 100),
]);

expect(plans.map((plan) => plan.name_key)).toEqual(["ROSE"]);
expect(plans[0]?.members.map((member) => member.role)).toEqual([
  "MIRROR",
  "ANCHOR",
  "ANCHOR",
]);
```

- [x] Run the focused planner test and confirm a missing-export failure.
- [x] **GREEN:** Implement typed seed inputs/plans by adapting records to `suggestForecastGroups()`, filtering `members.length >= 2`, normalizing `name_key`, mapping mirror slugs back to codes, and sorting plans/members deterministically.

```ts
export type ForecastGroupSeedPlan = {
  name: string;
  name_key: string;
  members: Array<{
    fg_code: string;
    role: ForecastRole | null;
    mirror_source_fg_code: string | null;
  }>;
};
```

- [x] Add order-independence coverage by reversing the input and expecting identical plans.
- [x] Refactor only after all planner tests are green; retain the existing bootstrap engine as the sole normalizer/role resolver.

### Task 4: Persist seed-owned groups idempotently

**REQUIRED SKILL:** `backend-dev-flow`, `backend-database`, `backend-service`, `backend-testing`, `backend-type-safety`, `test-driven-development`

**Files:** Modify `apps/api/prisma/seed-data/forecast-groups.ts` and `apps/api/prisma/seed.ts`; extend `apps/api/src/test/forecast/settings/forecast-groups.seed.test.ts`.

**Verification:** `cd apps/api && bun test --serial src/test/forecast/settings/forecast-groups.seed.test.ts` → planner, idempotence, reconciliation, missing-reference rollback, and ownership tests pass.

- [x] **RED:** With real test PostgreSQL, insert seed FGs/params plus a user-owned group and assert: first apply creates one group; second apply does not duplicate it; a stale seed-owned member is cleared; a user-owned membership is untouched; missing planned FG/mirror source rejects and rolls back.
- [x] Run the persistence tests and confirm they fail before the apply function exists.
- [x] **GREEN:** Implement `applyForecastGroupSeedPlans(tx, plans, actorEmail)` with one bounded transaction owner, `name_key` upsert, preloaded FG/group maps, seed-ownership checks, and bulk-safe member updates.

```ts
await prisma.$transaction(
  (tx) => applyForecastGroupSeedPlans(tx, plans, SYSTEM_ACTOR),
  { timeout: 120_000 },
);
```

- [x] Place the seed invocation immediately after all Finish Goods and Forecast Params are present and before downstream Forecast/recipe data that may rely on membership.
- [x] Run the focused seed tests twice in succession and confirm identical row/member counts.
- [x] Run `cd apps/api && bun run typecheck` and ensure importing the helper does not execute `main()` from `seed.ts`.
- [x] Commit seed planning and persistence:

```bash
git add apps/api/prisma/seed-data/forecast-groups.ts apps/api/prisma/seed.ts apps/api/src/test/forecast/settings/forecast-groups.seed.test.ts
git commit -m "feat(seed): bootstrap forecast groups"
```

### Task 5: Implement grouped Forecast paging and membership

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-testing`, `backend-type-safety`, `test-driven-development`

**Files:** Modify `apps/api/src/modules/application/forecast/internal/forecast.types.shared.ts`, `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts`, `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`, `apps/api/src/test/forecast/forecast.service.test.ts`, and `apps/api/src/test/forecast/forecast.routes.test.ts`.

**Verification:** `cd apps/api && bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts` → grouped order, payload parsing, filters, page boundaries, and query-count tests pass.

- [x] **RED:** Insert groups ALPHA/BETA with all role variants, a null-role member, and ungrouped rows. Assert exact order for default code sort and `need_produce` descending, plus a page boundary that splits one group without duplication/omission.

```ts
expect(result.items.map((item) => item.fg_code)).toEqual([
  "ALPHA-ANCHOR",
  "ALPHA-MIRROR",
  "ALPHA-ATOM",
  "ALPHA-INDEPENDENT",
  "ALPHA-NULL",
  "BETA-ANCHOR",
  "UNGROUPED-001",
]);
```

- [x] Add search/status cases proving only matched rows are returned and `total` counts rows. Spy/count database calls or use the existing injectable `ForecastReadDb` boundary to prove query count is constant for one versus many rows.
- [x] Run the focused tests and confirm current global sorting/null metadata fails.
- [x] **GREEN:** Extend `FG_SELECT` with `forecast_param.forecast_group`, map required `forecast_group`, and replace the three page-ID branches with grouped-before-null, group-name, role, whitelisted inner sort, code, and ID ordering.
- [x] When raw SQL is selected by Task 1, define exact typed row and closed sort fragments rather than accepting identifiers from `query`:

```ts
type ForecastPageIdRow = { fg_id: string };
const direction = query.sortOrder === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
const innerSort = query.sortBy === "need_produce"
  ? Prisma.sql`f.need_produce`
  : Prisma.sql`fg.code`;
```

- [x] Preserve `orderedFgs` reconstruction from page IDs, update route fixtures, and parse returned items with `ResponseForecastSchema.array()`.
- [x] Run focused tests, `bun run typecheck`, and `bun run check` in `apps/api`.
- [x] Commit the Forecast read slice:

```bash
git add apps/api/src/modules/application/forecast/internal apps/api/src/test/forecast/forecast.service.test.ts apps/api/src/test/forecast/forecast.routes.test.ts
git commit -m "feat(forecast): order list by forecast groups"
```

### Task 6: Implement grouped Master FG paging and membership

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-testing`, `backend-type-safety`, `test-driven-development`

**Files:** Modify `apps/api/src/modules/application/inventory/fg/fg.service.ts`, `apps/api/src/test/inventory/fg/fg.service.test.ts`, and `apps/api/src/test/inventory/fg/fg.routes.test.ts`.

**Verification:** `cd apps/api && bun test --serial src/test/inventory/fg/fg.service.test.ts src/test/inventory/fg/fg.routes.test.ts` → grouped ordering, filters/trash, stable pagination, query count, and response parsing pass.

- [x] **RED:** Reuse isolated TEST-prefixed fixtures to assert ALPHA/BETA grouping, role priority/null-last, ungrouped-last, supported inner sorts in both directions, stable tie-breaks, filters, trash mode, and page boundaries.
- [x] Add a response-contract test proving grouped and ungrouped list/detail DTOs both include the required membership field.
- [x] Run the focused tests and confirm current global `orderBy` and missing relation mapping fail.
- [x] **GREEN:** Extend the typed relation payload with nested `forecast_group`, map membership, and page by grouped order before hydrating full rows. Do not cast the relation away to the old `FinishGoodForecastParam` type.

```ts
forecast_group: fg.forecast_param?.forecast_group
  ? {
      id: fg.forecast_param.forecast_group.id,
      name: fg.forecast_param.forecast_group.name,
      role: fg.forecast_param.forecast_role,
    }
  : null,
```

- [x] Preserve all existing CRUD, sheet sync, export, and filter behavior. Detail returns membership but does not adopt grouped ordering.
- [x] Run focused tests, `bun run typecheck`, and `bun run check` in `apps/api`.
- [x] Commit the Master FG read slice:

```bash
git add apps/api/src/modules/application/inventory/fg/fg.service.ts apps/api/src/test/inventory/fg/fg.service.test.ts apps/api/src/test/inventory/fg/fg.routes.test.ts
git commit -m "feat(inventory): order finished goods by forecast groups"
```

### Task 7: Render the Forecast group label and product metadata

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Files:** Create `apps/web/src/features/forecast/components/forecast-group-label.tsx` and `forecast-product-label.tsx`; modify `packages/shared/src/forecast/forecast.schema.ts`, Forecast backend select/mapper files, `apps/web/src/features/forecast/components/columns.tsx`, and affected fixtures.

**Verification:** `cd apps/web && bun run typecheck && bun run test:logic` → typecheck and existing Forecast logic tests pass; browser evidence is captured in Task 9.

- [x] Create a compact typed presentational component that receives `ResponseForecastDTO["forecast_group"]`, renders the group name, and renders **Belum Dikelompokkan** for null.

```tsx
export function ForecastGroupLabel({
  group,
}: {
  group: ResponseForecastDTO["forecast_group"];
}) {
  return (
    <span className="inline-flex max-w-full truncate rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
      {group?.name ?? "Belum Dikelompokkan"}
    </span>
  );
}
```

- [x] Replace both active and inactive FG-name cells with a compact `flex-col` name/label stack; keep row height restrained and retain semantic text rendering.
- [x] Add required nullable `fg_category`, `fg_size`, and `fg_unit` fields to the shared Forecast response, map them through the existing bounded FG hydration query, and render **category · size · UOM** with explicit null fallbacks in both column variants.
- [x] Update existing Forecast frontend fixtures to use `forecast_group: null` or a valid group. Under the testing policy, do not create a render-only unit test solely for CSS/markup.
- [x] Run format/convention checks, typecheck, and existing logic/UI partitions relevant to Forecast.
- [x] Commit the Forecast presentation:

```bash
git add apps/web/src/features/forecast/components
git commit -m "feat(web): show groups in forecast list"
```

### Task 8: Render the Master FG group label

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Files:** Create `apps/web/src/features/inventory/fg/components/table/forecast-group-label.tsx`; modify `apps/web/src/features/inventory/fg/components/table/columns.tsx` and existing FG fixtures that now require membership.

**Verification:** `cd apps/web && bun run typecheck && bun run test:logic && bun run test:ui` → typecheck and all existing relevant logic/UI tests pass; visual acceptance is completed in Task 9.

- [x] Create a leaf-local typed label using `ResponseFGDTO["forecast_group"]` and the same compact visual language as Forecast, without cross-feature component imports.
- [x] Add the label below the existing product name/category content so category remains visible and the cell does not become a nested card.
- [x] Update all affected FG frontend fixtures with explicit `forecast_group` values; do not weaken shared types or use casts.
- [x] Run frontend convention, architecture, type, logic, and UI checks.
- [x] Commit the Master FG presentation:

```bash
git add apps/web/src/features/inventory/fg
git commit -m "feat(web): show groups in finished good list"
```

### Task 9: Verify the complete user flow in a live browser

**REQUIRED SKILL:** `webapp-testing`, `frontend-ui-design`, `frontend-testing`

**Files:** No production file is expected; retain screenshots/log notes only in the approved evidence location if repository workflow requires persisted evidence.

**Verification:** Visible headed Chrome session confirms both pages and browser console/network remain clean.

- [x] Seed the development database using `cd apps/api && bun run db:seed`; record created multi-member group counts and confirm singleton FGs remain ungrouped.
- [x] Start API and web using the repository's Bun commands, then open the visible headed Chrome session through `webapp-testing` rather than a hidden/background-only run.
- [x] On Forecast, verify grouped rows are contiguous, role order is correct, the group badge appears in active and inactive Forecast modes, ungrouped rows show **Belum Dikelompokkan**, sorting stays within groups, and a group may continue onto the next page.
- [x] On Master FG, verify the same grouping/ungrouped behavior while exercising search, category/status filters, sorting, paging, selection, edit/action controls, and print behavior.
- [x] Check loading, error, empty, narrow viewport, light/dark contrast, keyboard focus, network responses, and console errors. Repair and repeat the complete affected scenario after any failure.

### Task 10: Run security and code-review gates

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`

**Files:** Review every changed file; create/update the repository-required security evidence file only if `bun run check:security` requires it for the final diff.

**Verification:** Reviews report no unresolved HIGH/MEDIUM issue, no SQL injection/N+1/data-ownership flaw, and no frontend schema/type/accessibility regression.

- [x] Backend review: verify count/list filter parity, null-last stability, query cap, raw SQL parameterization if used, no N+1, seed transaction rollback, actor ownership, and user-group preservation.
- [x] Backend security review: verify no new route/RBAC surface, no user-controlled identifier interpolation, and seed execution cannot silently overwrite user-managed groups.
- [x] Frontend review: verify direct shared DTO use, both Forecast column variants, Master FG layout, row-selection identity, no cross-feature service import, and ≤400-line advisory handling.
- [x] Frontend security review: verify group names render as escaped React text and no new token/env/redirect surface exists.
- [x] Fix each confirmed issue with the relevant development/testing skill and rerun its focused regression before continuing.

### Task 11: Run full verification and prepare the local branch

**REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `verification-before-completion`, `finishing-a-development-branch`

**Files:** All changed files plus any required security evidence; do not stage unrelated `docs/App/master/` files.

**Verification:** Every command below exits 0, or an external environment blocker is reported with exact evidence without claiming completion.

- [x] Run shared gate:

```bash
cd packages/shared && bun run gate
```

- [x] Run API focused and full gates:

```bash
cd apps/api && bun test --serial src/test/forecast/settings/forecast-groups.seed.test.ts src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts src/test/inventory/fg/fg.service.test.ts src/test/inventory/fg/fg.routes.test.ts
cd apps/api && bun run gate
cd apps/api && bun run test
```

- [x] Run web gates, including the CI-separated UI partition:

```bash
cd apps/web && bun run gate
cd apps/web && bun run test:ui
cd apps/web && bun run build
```

- [x] Run root workflow/security/diff checks:

```bash
bun run check:parity
bun run check:workflow
bun run check:security
git diff --check
git status --short
```

- [x] Review staged paths before the final commit; exclude `docs/App/master/`, runtime screenshots not required as evidence, caches, bytecode, generated dumps, and secrets.
- [x] Commit remaining docs/evidence/fixes with a scoped message. Do not push or open a PR until the user explicitly requests it.

## Execution Evidence

- Database prerequisite: the existing group/role columns, relations, enum order, and indexes matched the design. Generated Prisma ordering could not express the complete grouped/null-last contract, so the implementation uses typed parameterized page-ID SQL. A representative local run covered 168 FG rows, used a bounded top-N heapsort (28 kB), and completed in 0.415 ms; no migration was required.
- Shared contract gate: commit `7b01918`; required nullable membership and Forecast product metadata are covered by shared schema tests.
- Seed gate: commit `10224d6`; five real-PostgreSQL tests cover deterministic planning, rerun idempotency, stale seed-owned reconciliation, user ownership, and rollback on missing references.
- Runtime gates: Forecast commits `da9bffe` and `0852d34`; Master FG commit `1162634`. Query-count tests prove eight Forecast database calls and three Master FG calls for both one and many rows. The final focused API matrix passed 231 tests with 0 failures.
- Presentation gates: Forecast commits `d136552` and `cb5d928`; Master FG commit `fa67432`. Headed Google Chrome verification covered Forecast active/inactive grouped and ungrouped rows, `category · size · UOM`, sorting and narrow layout, plus Master FG grouping, search, filters, sort, selection, print, narrow layout, ten successful API responses, and no console/page errors.
- Review gate: backend/frontend code and security reviews completed. One P2 stable-tie defect was remediated in `0852d34`; its Forecast service/route regression suite passed 151 tests with 0 failures. Security evidence is in `docs/superpowers/reviews/2026-09-25-forecast-fg-grouped-lists-security-evidence.md`.
- Final verification: shared gate passed; API gate passed; full API suite passed 2,202 tests; frontend gate passed 677 logic tests after adding the required explicit-null membership to its legacy FG fixture; UI partition passed 640 tests; production build passed; the final root Turbo gate completed all four tasks; root tooling passed 74 tests; strict parity, workflow, and security-quality gates passed; frozen lockfile install reported no changes.
- Migration CI parity: a temporary PostgreSQL cluster at the required `127.0.0.1:55439/purchase_hardening_test` applied all 67 migrations, then passed 79 migration tests with 3 expected skips and 0 failures. The cluster was stopped and its temporary directory removed afterward.

## Dependency and Parallelization Map

```text
Task 1 database evidence
        ↓
Task 2 tested shared contract + prerequisite commit
        ├── Task 3 seed planner → Task 4 seed persistence
        ├── Task 5 Forecast backend → Task 7 Forecast UI
        └── Task 6 Master FG backend → Task 8 Master FG UI
                         ↓
                  Task 9 browser QA
                         ↓
                  Task 10 reviews
                         ↓
                  Task 11 full gates
```

Tasks 3, 5, and 6 may run in parallel only after Task 2 is tested and committed. Tasks 7 and 8 may start after that same contract gate without waiting for a running API, using typed fixtures; their live verification waits for Tasks 4–6.

## Self-Review

- Spec coverage: shared metadata, runtime source of truth, grouped ordering, inner sorting, ungrouped-last behavior, row pagination, seed minimum-two rule, idempotence/ownership, both UIs, browser states, security, and no-migration evidence each map to explicit tasks.
- Dependency safety: database evidence precedes contract; the tested contract is committed before consumers; browser/reviews/full gates occur after all consumers.
- Type consistency: every consumer uses required nullable `forecast_group` with `{ id, name, role }`; seed-only mirror-source data does not leak into the list response.
- Testing scope: shared/backend/seed logic uses RED → GREEN → REFACTOR; presentation uses existing tests plus live visual/browser verification.
- Scope boundaries: no route, permission, migration, group-header UI, or unrelated Master documentation is included.

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-09-25-forecast-fg-grouped-lists.md`. Execution mode is `FULL EXECUTION`; executor is `Codex (inline, executing-plans)`.

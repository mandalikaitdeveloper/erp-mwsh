# Recipe Multi-RM Lines Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow multiple independently quantified rows of the same RM in a FG recipe and include ACTIVE FG Others recipe issuance in RM BOM demand.

**Architecture:** Remove the database and shared-contract uniqueness guards first; preserve the transactional delete/createMany recipe replacement and add deterministic item ordering to its shared include. Independently update the RM BOM FG predicate and recipe UI picker wiring after the tested shared-contract handoff; keep the existing per-row BOM summation and generic `RmPicker` exclusion capability.

**Tech Stack:** Bun, Prisma 7/PostgreSQL, Zod `@erp/shared`, Hono, TanStack Start/React Hook Form, Bun test, Vitest.

---

## Execution Context

- Execution mode: `FULL EXECUTION` — user selected `1` on 2026-09-30.
- Executor: Codex; continue in the existing checkout on the specified branch. No push/PR requested.
- E2E/browser: skipped by explicit user instruction during execution; no browser verification claim.
- Branch: `bugfix/recipe-rm-picker`; requested clean HEAD `772b845`; post-review-fixes baseline `10f2bb2`, earlier contract `2cfbc4d`. Confirm actual branch/status/ancestry before execution; do not infer mode from the other plan.
- Approved design: `docs/superpowers/specs/2026-09-30-recipe-multi-rm-lines-design.md` (its description of uncommitted review fixes is historical; use the post-review-fixes baseline).
- No implementation begins while mode is PENDING. Obtain explicit `1 = FULL EXECUTION` or `2 = STEP-BY-STEP` after approval and resolve executor/worktree preference before edits. This authoring task commits nothing; commit instructions below are for a later executor only. No PR requested.

## File/ownership map and prerequisites

| Wave | Owner | Exact files | Responsibility / handoff |
|---|---|---|---|
| 0 | Coordinator | no code | Confirm clean branch, baseline `10f2bb2` and contract `2cfbc4d` in history; load `feature-context-load`, `backend-dev-flow`, `frontend-dev-flow`; capture baseline test results. |
| 1 | DB owner | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20260930000000_allow_duplicate_fg_recipe_items/migration.sql` | Replace unique index with non-unique composite; verify against isolated test database and generate client. No consumer edits yet. |
| 2 | Contract owner | `packages/shared/src/forecast/recipe/recipe.schema.ts`, `packages/shared/src/forecast/recipe/recipe.schema.test.ts` | Test and remove duplicate refine; commit and record NEW handoff SHA before fork. |
| 3A | BE recipe owner | `apps/api/src/modules/application/forecast/recipe/recipe.service.ts`, `apps/api/src/test/forecast/recipe/recipe.routes.test.ts`, `apps/api/src/test/forecast/recipe/recipe.service.test.ts` | Per-row ordering and duplicate/FG Others/invalid-RM regression. |
| 3B | BE BOM owner | `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.bom.shared.ts`, `apps/api/src/test/forecast/rm/rm-forecast.bom.shared.test.ts` | FG Others inclusion and both-FG 1060 regression; disjoint from 3A. |
| 3C | FE owner | `apps/web/src/features/forecast/recipe/components/recipe-dialog.tsx`, `apps/web/src/features/forecast/recipe/components/recipe-item-row.tsx`, `apps/web/src/test/forecast/recipe/components/recipe-dialog.test.tsx`, `apps/web/src/test/forecast/recipe/components/recipe-item-row.test.tsx` | Remove recipe-specific exclusion; verify submission and presentation. No running BE required. |
| 4 | Coordinator/reviewers | verification record in this plan or separate execution report | Integrate all three disjoint tracks, security/code reviews, final gates. |

Database → tested shared contract commit → parallel 3A/3B/3C. Serialize DB and shared edits and any same-file writes. Track owners must receive base SHA, new contract SHA, inherited mode, file boundary, skills, and evidence expectations. A contract change after fork stops affected consumers until a new verified handoff. The supported API `test:setup` script explicitly targets `postgresql://Flamboyan@localhost:5432/flamboyan_test?schema=public`; independently verify this is the isolated/disposable local test database before any migration or DB tests. `prisma.config.ts` imports `dotenv/config` and reads `process.env.DATABASE_URL`; it does **not** automatically load `.env.test`. Never migrate the default dev/prod DB as a test. `feature-context-load` for each track: approved design, shared request/response DTO, `FGRecipeItem` model, recipe review-fixes neighbor and existing forecast BOM tests; report any changed post-baseline context before coding.

## Global Constraints / SOP Compliance

| Gate / rule | Required implementation decision |
|---|---|
| R005/CS1, four pairs, R009/F005/F007 | Only canonical shared Request schema changes; backend re-export and FE imports unchanged; preserve strict Zod, four contract pairs, no coercion or local mirror. |
| R002/R003/R004/R006/R007 | Existing controller activity log, transactional upsert, `sendSuccess`, default route export, and existing error handling remain unchanged. No new single-mutation handler. |
| D1, L1-L3, N1/N2, B1, S1, C1/C2 | Prisma access stays in service/internal DB helper; no new cross-layer or cross-feature imports, files or cycles. |
| DB index | `@@index([fg_id, rm_id])` replaces unique; `@@index([rm_id])` retained; no separate fg_id index, backfill, or new sort column. Verify live DB index names. |
| Raw SQL / HTTP | Existing parameterized FG/RM locking stays as-is; no unsafe SQL; duplicate PUT becomes 200 while other status codes, auth and guards stay unchanged. |
| R001/F001/F006/F002/F004 | No `any`, forced casts or lazy `unknown`; no service/hook signatures or mutation hooks changed. |
| Backend and FE testing | BE/shared RED→GREEN→REFACTOR; FE picker-prop wiring RED→GREEN plus submission-order coverage (which may pass after the shared-contract handoff); actual picker options require real-picker or browser evidence, not a mock. |
| Import/export, permissions, sheet, security | No import/export/queue/sheet change; `backend-import-pipeline`, `backend-export-csv`, `backend-sheet-sync` N/A; `rbac-permissions` inspection only (no key/gating change). Security reviews still required. |
| F003 (advisory), FS1, FL1-FL3, FN1 | Existing recipe component files shrink; retain established naming, lookup query factory, direct shared DTO and picker component import; no cross-feature service import. |

No changes to response schema/item ids (`item_count` counts rows), recipe service upsert locks/validation/map/delete+createMany, routes/controller/activity log, RM eligibility, recipe-scoped lookup, FE service/query/hooks, generic `RmPicker.excludeSlugs`, BOM summation/read/run callers, or any FG classification CRUD logic. Preserve quantity minimum 0.000001, `<1e12`, six decimal precision, description ≤500, min one item, and default `use_size_calc=false`. Exclude CSV import/export, Recipe Builder, RM Others removal, FAVOURITE BOM inclusion, search wildcard escaping, duplicate warning/summary, drag reorder/versioning, RM-type defaults, global size-calc overrides and per-row FLOOR.

### Task 0: Baseline and migration preparation

**REQUIRED SKILL:** `feature-context-load`, `backend-dev-flow`, `frontend-dev-flow`, `backend-database`, `backend-testing`.

**Files:** Inspect: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20260807180612_add_fg_recipe/migration.sql`, `apps/api/package.json`, `apps/web/package.json`, `packages/shared/package.json`; no write.

**Verification:** `git status --short --branch && git log --oneline -10` → clean branch, expected commits; from `apps/api`, with the explicit verified test `DATABASE_URL` described in Task 1: `NODE_ENV=test bun test --serial src/test/forecast/recipe/recipe.service.test.ts src/test/forecast/recipe/recipe.routes.test.ts src/test/forecast/rm/rm-forecast.bom.shared.test.ts`; from `packages/shared`: `bun test src/forecast/recipe/recipe.schema.test.ts`; from `apps/web`: `bun run test src/test/forecast/recipe` → baseline results logged. Stop if baseline fails; diagnose before attributing failures.

- [ ] Inspect model and original unique-index migration; confirm the concrete generated Prisma migration directory name and DB environment. Record `git merge-base`/baseline and test exit codes.
- [ ] Inspect existing tests and package scripts before choosing a command; if a listed test file or script moved, correct the plan against current source before execution instead of silently guessing.

### Task 1: Replace the item unique index

**REQUIRED SKILL:** `backend-database`, `backend-testing`.

**Files:** Modify: `apps/api/prisma/schema.prisma` (`FGRecipeItem`); Create: `apps/api/prisma/migrations/20260930000000_allow_duplicate_fg_recipe_items/migration.sql` (confirm this name is unused before creation).

**Verification:** From `apps/api`, first verify `flamboyan_test` on local port 5432 is the disposable isolated database used by the repo's `test:setup` script (and is not redirected to dev/prod); stop if not verified. The script's explicit URL is `postgresql://Flamboyan@localhost:5432/flamboyan_test?schema=public`. Set `DATABASE_URL` to that URL **explicitly for every Prisma validation/deploy/status command and DB-backed test**; do not rely on `NODE_ENV=test`, `.env.test`, or a shell/default `.env` to select the DB. For example (from `apps/api`, only after verification):

```sh
DATABASE_URL='postgresql://Flamboyan@localhost:5432/flamboyan_test?schema=public' bunx prisma validate
DATABASE_URL='postgresql://Flamboyan@localhost:5432/flamboyan_test?schema=public' bunx prisma migrate deploy
bunx prisma generate
DATABASE_URL='postgresql://Flamboyan@localhost:5432/flamboyan_test?schema=public' bunx prisma migrate status
DATABASE_URL='postgresql://Flamboyan@localhost:5432/flamboyan_test?schema=public' NODE_ENV=test bun test --serial src/test/forecast/recipe/recipe.service.test.ts src/test/forecast/recipe/recipe.routes.test.ts src/test/forecast/rm/rm-forecast.bom.shared.test.ts
```

Equivalent setup: `bun run test:setup` runs generate + migrate deploy with that fixed test URL, but status and DB tests still need the explicit URL. If local credentials/config differ, stop and arrange an explicitly identified isolated test DB before running anything; never substitute the default dev/prod URL. Record only host/port/database/schema and exit codes, **not credentials or full connection strings** (including query secrets). Inspect index names and duplicate insertion in Task 3 integration test.

- [ ] Replace only `@@unique([fg_id, rm_id])` with `@@index([fg_id, rm_id])`; keep `@@index([rm_id])`.

```diff
-  @@unique([fg_id, rm_id])
+  @@index([fg_id, rm_id])
   @@index([rm_id])
```

- [ ] Create the named migration file with precisely this index swap (or use `prisma migrate dev --create-only --name allow_duplicate_fg_recipe_items` and adopt its generated directory consistently); no destructive table/data changes:

```sql
DROP INDEX "fg_recipe_items_fg_id_rm_id_key";
CREATE INDEX "fg_recipe_items_fg_id_rm_id_idx" ON "fg_recipe_items"("fg_id", "rm_id");
```

- [ ] Run the explicitly targeted validation/migration/generation/status commands above, record only non-secret DB identity, migration directory and exit codes; do not print environment variables or credentials. Commit ONLY model + migration (after confirmation/review): `git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/20260930000000_allow_duplicate_fg_recipe_items/migration.sql && git commit -m "fix(recipe): allow repeated material rows in database"`. If Prisma created a different timestamp, use that actual path in the add command and handoff record. Do not stage generated artifacts unless repo tracks them. Stop before shared gate if migration fails.

### Task 2: Tested shared request-contract handoff

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`, `test-driven-development`.

**Files:** Modify: `packages/shared/src/forecast/recipe/recipe.schema.test.ts`, `packages/shared/src/forecast/recipe/recipe.schema.ts`.

**Verification:** From `packages/shared`: `bun test src/forecast/recipe/recipe.schema.test.ts` → new duplicate tests RED before implementation and GREEN afterward, old quantity/min tests GREEN; `bun run typecheck` (confirm actual script in `packages/shared/package.json`) → 0 errors. New commit SHA must be handed to all three tracks.

- [ ] Replace old duplicate-rejection assertion with acceptance of three rows plus identical duplicates. Add precise regression assertions (use existing `describe`/test imports and fixture conventions):

```ts
const rows = [
  { rm_slug: "ALCOHOL", quantity: 1, use_size_calc: true },
  { rm_slug: "ALCOHOL", quantity: 1, use_size_calc: false },
  { rm_slug: "ALCOHOL", quantity: 5, use_size_calc: false },
];
expect(RequestFGRecipeSchema.safeParse({ items: rows }).success).toBe(true);
expect(RequestFGRecipeSchema.safeParse({ items: [rows[1], rows[1]] }).success).toBe(true);
expect(RequestFGRecipeSchema.safeParse({ items: [] }).success).toBe(false);
expect(RequestFGRecipeSchema.safeParse({ items: [{ rm_slug: "ALCOHOL", quantity: 0 }] }).success).toBe(false);
expect(RequestFGRecipeSchema.safeParse({ items: [{ rm_slug: "ALCOHOL", quantity: 1_000_000_000_000 }] }).success).toBe(false);
expect(RequestFGRecipeSchema.safeParse({ items: [{ rm_slug: "ALCOHOL", quantity: 0.0000001 }] }).success).toBe(false);
expect(RequestFGRecipeSchema.parse({ items: [{ rm_slug: "ALCOHOL", quantity: 1 }] }).items[0]?.use_size_calc).toBe(false);
```

- [ ] Run focused test → RED on duplicate acceptance (quantity boundary tests remain green).
- [ ] Remove ONLY the array `.refine` that compares the slug Set length to `items.length`; leave `.min(1)` and the item schema intact:

```ts
items: z.array(RecipeItemInputSchema, { message: "Item resep tidak boleh kosong" })
  .min(1, "Resep minimal punya 1 bahan baku"),
```

- [ ] Run focused tests/typecheck → GREEN; review no Response schema changes. Commit ONLY these two files: `git add packages/shared/src/forecast/recipe/recipe.schema.ts packages/shared/src/forecast/recipe/recipe.schema.test.ts && git commit -m "fix(recipe): accept repeated material lines in shared contract"`. Record new SHA (not `2cfbc4d`) and send it plus DB evidence to 3A/3B/3C before consumer work.

### Task 3A: Recipe response ordering and duplicate-row integration

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-type-safety`, `backend-testing`, `test-driven-development`.

**Files:** Modify: `apps/api/src/modules/application/forecast/recipe/recipe.service.ts` (`FG_RECIPE_INCLUDE` only); Test: `apps/api/src/test/forecast/recipe/recipe.routes.test.ts`, `apps/api/src/test/forecast/recipe/recipe.service.test.ts`.

**Verification:** From `apps/api`, with the explicit verified test `DATABASE_URL` from Task 1 and `NODE_ENV=test`: `bun test --serial src/test/forecast/recipe/recipe.service.test.ts src/test/forecast/recipe/recipe.routes.test.ts` → RED on un-ordered responses before change (avoid relying on coincidental DB ordering; assert include order via service test), GREEN after; existing unauthorized/invalid-material tests pass. For DB integration require migration Task 1 applied. Record test DB duplicate-row insertion success.

- [ ] Replace the old duplicate-422 route case with PUT-200 and detail assertions. This is a real DB/Hono integration test (`app.request`, Prisma, `createFG`/`createRM`, `superToken`/`recipeOnlyToken`, cleanup hooks), not a mocked DB: `createFG("D")`, `createRM("D1")` returns an eligible RM whose actual `slug` is lowercase; use `alcohol.slug` (where `const alcohol = await createRM("D1")`) in **every** request row, not an invented literal `"ALCOHOL"` slug. For FG Others use a distinct `createFG("D-OTHERS")` and set `is_others: true`; reuse the created eligible RM or create another via `createRM` with a unique suffix. For each FG send exactly:

```ts
const items = [
  { rm_slug: alcohol.slug, quantity: 1, use_size_calc: true },
  { rm_slug: alcohol.slug, quantity: 1, use_size_calc: false },
  { rm_slug: alcohol.slug, quantity: 5, use_size_calc: false },
];
// authenticated PUT /forecast/recipe/:fg_slug → 200
// unwrap existing ApiResponse envelope, then:
expect(saved.items.map(({ quantity, use_size_calc }) => [quantity, use_size_calc])).toEqual([[1, true], [1, false], [5, false]]);
expect(saved.item_count).toBe(3);
// GET detail must return the same ordered three rows; PUT a one-row replacement
// then GET must show exactly one row (not accumulated old rows).
```

- [ ] Add RM Others slug within duplicate-slug payload → existing invalid-RM 400 behavior (no eligibility relaxation). Keep existing auth/403 cases; add a service spy or captured Prisma query assertion for `FG_RECIPE_INCLUDE.recipe.include.items.orderBy` so test goes RED deterministically before changing include; avoid brittle timing-only order assertions.
- [ ] Run tests and capture RED (duplicate payload before migration/contract rejected, include lacks `orderBy`); verify `saved` still calls `tx.finishGood.findUnique({ where: { id: fg.id }, include: FG_RECIPE_INCLUDE })` inside transaction.
- [ ] Change only include:

```ts
items: { orderBy: { id: "asc" }, include: { rm: { include: { unit: true } } } },
```

- [ ] Re-run focused tests → GREEN for PUT response, detail and list `items`, both FG classifications, re-save and RM Others rejection; record created distinct DB item IDs for same `fg_id`/`rm_id`. Commit only 3A files with `git commit -m "fix(recipe): order repeated material lines in responses"` after review.

### Task 3B: FG Others BOM contribution

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-type-safety`, `backend-testing`, `test-driven-development`.

**Files:** Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.bom.shared.ts` (`fetchBomSalesMap` FG predicate only); Test: `apps/api/src/test/forecast/rm/rm-forecast.bom.shared.test.ts`.

**Verification:** From `apps/api`, with the explicit verified test `DATABASE_URL` from Task 1 and `NODE_ENV=test`: `bun test --serial src/test/forecast/rm/rm-forecast.bom.shared.test.ts` → FG Others test RED (missing 1060), then GREEN for Others and ordinary FG; existing non-Others expectations unchanged.

- [ ] Extend the **real-Prisma** test (not mocked): current `seedBom` creates size 2 only when `useSizeCalc`, and two issuances (2025-11 qty 200, 2025-12 qty 100). Add an independent multi-line seed/helper or fresh setup for this regression rather than reusing those values: create one eligible RM (use its returned `rm.id`), ACTIVE FG with linked `finishGoodSize` of **100**, recipe and three `fGRecipeItem` rows for that same `rm.id` with `(quantity,use_size_calc)` of `(1,true), (1,false), (5,false)`, and `fGIssuance` qty **10** in the queried period. Repeat for `is_others: false` and `true` in separate tests with the existing `afterEach` cleanup, **or** give each FG a distinct ID and query distinct periods (e.g. ordinary 2025-10, Others 2025-09) so `rm.id|year|month` keys cannot combine contributions. Do not reuse the existing size-2/qty-100/200 seed in these 1060 assertions. Give new FG/channel fixtures cleanup coverage under the test's existing `PREFIX` convention; clean up size 100 by the IDs created for these fixtures (after deleting their FGs), not a broad `deleteMany({ where: { size: 100 } })` that could delete unrelated rows. Assert each queried key equals `10 * (1 * 100 + 1 + 5) = 1060`; ordinary is GREEN before the predicate change, Others RED. Keep existing non-ACTIVE regression and check deleted FG exclusion if fixture supports it.
- [ ] Run focused test → RED specifically for Others (ordinary FG remains 1060). Inspect the existing sum loop; do not add per-row FLOOR or aggregate by material before multiplier.
- [ ] Remove ONLY `is_others: false` in FG filter:

```ts
recipe: { fg: { deleted_at: null, status: "ACTIVE" } },
```

- [ ] Re-run focused test → GREEN; inspect `rm-forecast.read.shared.ts` and `rm-forecast.run.shared.ts` as unchanged callers of `fetchBomSalesMap`, no edits. Commit only 3B files: `git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.bom.shared.ts apps/api/src/test/forecast/rm/rm-forecast.bom.shared.test.ts && git commit -m "fix(forecast): include FG Others recipes in RM BOM"`.

### Task 3C: Offer a selected RM in every recipe line

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-schema-dto`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `test-driven-development` (submission logic only).

**Files:** Modify: `apps/web/src/features/forecast/recipe/components/recipe-dialog.tsx`, `apps/web/src/features/forecast/recipe/components/recipe-item-row.tsx`; Test: `apps/web/src/test/forecast/recipe/components/recipe-dialog.test.tsx`, `apps/web/src/test/forecast/recipe/components/recipe-item-row.test.tsx`.

**Verification:** From `apps/web`: `bun run test src/test/forecast/recipe/components/recipe-dialog.test.tsx src/test/forecast/recipe/components/recipe-item-row.test.tsx` → item-row picker-prop test deterministically RED before the row edit, GREEN afterward; submission-order test GREEN after the shared-contract handoff (it may already pass before the FE edit and does **not** prove no exclusion). `bun run check` → type/convention/architecture pass. Browser reopening requires authenticated fixture; record limitation if absent.

- [ ] Update `recipe-item-row.test.tsx`'s existing mocked `RmPicker` (currently reads `excludeSlugs.join(",")`) to capture its received props safely without assuming `excludeSlugs` exists. Render the existing `Harness` with `excludeSlugs={["rm-b", "rm-c"]}` before editing production code, then assert the mock received **no `excludeSlugs` prop** (`"excludeSlugs" in props` is false); preserve `selectedLabel` coverage and, if useful, check `value`, `onChange` and recipe `queryOptions`. This assertion is deterministically RED while the row forwards exclusion and GREEN after removing it. A mock proves only prop wiring, **not** actual picker options. In `recipe-dialog.test.tsx` (currently mocks `useRecipeDetail` and `useFormRecipe`), seed three detail rows with the same fixture slug (e.g. `"rm-x"`) and quantities/modes `(1,true),(1,false),(5,false)`, then submit and assert `upsertMutate` receives those `items` in exact order; this proves submission order, **not** no-exclusion, and may already pass after the shared schema handoff. Add FG Others fixture/open if test harness supports it; otherwise verify with browser/API acceptance. Optionally add an integration test with the **real** `RmPicker` and recipe materials query fixture asserting the same RM remains offered after it is selected in the first row and the second picker opens; only that or browser evidence proves actual options.
- [ ] In `recipe-dialog.tsx` remove computed `selectedSlugs` and `excludeSlugs={...}` from each `<RecipeItemRow>`; retain `field.id` React key, `labelBySlug`, `handleApiFormError` row-index mapping, lookup loading guard and recipe-scoped material query.
- [ ] In `recipe-item-row.tsx` remove `excludeSlugs: string[]` from `Props`, destructuring and `<RmPicker excludeSlugs={excludeSlugs} />`. Keep `RmPicker` itself and its generic prop untouched:

```tsx
<RmPicker
  value={field.value}
  onChange={field.onChange}
  disabled={readOnly}
  selectedLabel={rmLabel}
  queryOptions={(params: RmPickerQueryParams) => recipeQueries.materials({
    search: params.search, page: params.page, take: params.take,
  })}
/>
```

- [ ] Run focused tests → GREEN; visually verify recipe picker allows ALCOHOL already present in another row, preserves labels and per-row size-calc/quantity on reopen for ordinary FG and FG Others. Run `bun run check`; commit only 3C files: `git add apps/web/src/features/forecast/recipe/components/recipe-dialog.tsx apps/web/src/features/forecast/recipe/components/recipe-item-row.tsx apps/web/src/test/forecast/recipe/components/recipe-dialog.test.tsx apps/web/src/test/forecast/recipe/components/recipe-item-row.test.tsx && git commit -m "fix(recipe): allow selecting materials in multiple lines"`.

### Task 4: Integration, reviews and fresh gates

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `receiving-code-review`, `verification-before-completion`, `backend-testing`, `frontend-testing`, `webapp-testing` (only if authenticated fixture available).

**Files:** Inspect all Task 1–3 files; record results in this plan or an execution verification report. No new product files anticipated.

**Verification:** From root: `git diff --check`, `bun run check:security`; from `packages/shared`: `bun test` and applicable shared typecheck script; from `apps/api`: `bun run gate` and, with Task 1's explicit verified test `DATABASE_URL` and `NODE_ENV=test`, `bun test --serial src/test/forecast/recipe/recipe.service.test.ts src/test/forecast/recipe/recipe.routes.test.ts src/test/forecast/rm/rm-forecast.bom.shared.test.ts`; from `apps/web`: `bun run check && bun run test:logic && bun run test:ui`. Check actual package scripts before invoking. Record fresh exit code and tested SHA for each, not only cached previous-plan results.

- [ ] Integrate all three tracks only after shared SHA handoff. Check unique index absent/composite + rm index present and duplicate row storage on migrated test DB; inspect PUT response, detail, list ordering (`id ASC`), replace-on-resave, row count and FG Others parity. Verify 1060 for each FG classification and unchanged non-Others BOM cases, RM Others invalid, and quantity bounds.
- [ ] Review BE authorization and unchanged `forecast:recipe:write` lookup/read/write gates, transaction/locking and activity log; review FE no token/redirect/HTML hazards, no new permission key or route guard (`rbac-permissions`: N/A to modifications). Perform track security reviews and stop at required mode-specific checkpoints; resolve/re-review findings before quality reviews. Record `bun run check:security` evidence marker according to repository policy.
- [ ] Perform spec-compliance then code-quality review for each track, and `requesting-code-review` on entire change range from baseline; resolve findings through `receiving-code-review`, rerun impacted checks. No duplicate schema/service/route/FE hooks added.
- [ ] If `E2E_EMAIL` and `E2E_PASSWORD` fixture exists, inspect authenticated browser for ordinary FG and FG Others: add ALCOHOL 3× with `(1,true),(1,false),(5,false)`, save, reopen, verify order/labels/count, picker options, errors/disabled/loading, keyboard/focus and responsive/light-dark states when relevant. If fixture unavailable, record **browser NOT VERIFIED**, reason and remaining acceptance risk; API/component tests are not browser evidence. Do not invent credentials.
- [ ] Fresh quality gates above, `git diff --check`, migration status and whole-branch review, record mode/approvals (STEP-BY-STEP separately per track), owner, base/contract SHAs, commands/results and risks. Only executor may make final coherent commit after reviews; this plan-authoring request does not authorize any commit/push/PR.

## Rollout and rollback

Apply DB migration before deploying API/shared consumers. Dropping uniqueness does not delete data; DB rollback to the unique index **fails after duplicates exist** until duplicate rows are merged/cleaned with a domain-approved policy. Code-only rollback with the index still nonunique is possible, but old shared duplicate refine prevents re-saving duplicate recipes. Removing FG Others from BOM again is a code-only revert of the FG predicate; existing forecast numbers for RM in FG Others recipes change upon rollout in read and future run paths. No data rewrite, BOM caller edits or CSV migration is authorized here.

## Author self-review

- Spec coverage: database index + migration, shared duplicate/identical acceptance and retained bounds, order across list/detail/saved PUT, FG Others CRUD and BOM 1060 for both classifications, RM Others ineligible, FE picker and row submission, migration/browser/gates and rollback all assigned above.
- Types: shared `RequestFGRecipeDTO` stays `z.input`; `FG_RECIPE_INCLUDE` remains `satisfies Prisma.FinishGoodInclude`; response item shape and `item_count` unchanged. Test examples use existing envelope/test fixture conventions rather than declaring a new wire type.
- No implementation-mode inference; contract handoff is a NEW commit after `2cfbc4d`, not reuse of old SHA. No-change decisions and conditional skills annotated.
- Execution-time uncertainty: exact generated migration timestamp, package typecheck script, test harness fixture helpers, and availability/identity of the isolated local `flamboyan_test` database must be verified before commands/code are applied; these are environment-generated or existing API details, not permission to alter the approved behavior. If current source disagrees with inspected baseline, pause and reconcile before executing.

## Execution record — 2026-09-30

The checklists above retain the original instructions; task status and evidence below are authoritative for this resumed execution.

| Task | Status | Evidence |
|---|---|---|
| 0 | Complete | Branch/baseline inspected; shared 12, FE recipe 32, BE recipe/BOM 39 baseline tests passed. Actual local test DB and Redis DB 2 verified. Missing gotchas/reference-features documents noted; existing recipe is the reference. |
| 1 | Complete | Migration 20260930000000_allow_duplicate_fg_recipe_items, validate/deploy/generate/status exit 0; commit 5fd54a6; real duplicate storage RED P2002 → GREEN. |
| 2 | Complete | Duplicate/identical acceptance RED → GREEN, focused 13 tests/typecheck pass; handoff commit 8b9648a. |
| 3A | Complete | Shared include id ASC; real SQL ordering RED → GREEN; API normal/Others PUT/detail/list, replacement, RM Others and indexes verified. |
| 3B | Complete | FG Others predicate only; Others 1060 RED → GREEN; ordinary 1060, original multiplier 400, PENDING/deleted exclusion pass. |
| 3C | Complete | Recipe exclusions removed, generic picker unchanged; prop-wiring RED → GREEN and ordered repeated payload test pass. E2E skipped by user. |
| 4 | Complete with recorded verification limits | Independent spec, security and whole-branch quality reviews: no unresolved findings. Two test type errors and fixture expectation corrected/re-reviewed. E2E skipped by user; unrelated Purchase migration suite unavailable on the recipe test DB. |

Security and detailed evidence: `docs/superpowers/reviews/2026-09-30-recipe-multi-rm-lines-security-evidence.md`.

Fresh results on integrated content: backend scoped tests 48/48, shared suite 321/321, frontend logic 727/727, frontend UI 665/665, frontend check and shared/API typecheck exit 0; git diff --check exit 0. Final API gate (including 21 architecture tests), API build, web build, and workflow check exited 0. Pre-commit security scan/evidence validation using the gate's exported functions found zero findings/evidence errors across backend/frontend. The standard committed-range security command is the final post-commit check.

Implementation commits: 5fd54a6 (DB), 8b9648a (shared handoff), 8fdfc45 (recipe API), 7e0743a (BOM), ad239c6 (FE). Hooks stayed enabled. The recipe API commit ran fresh affected checks; BOM/FE hooks reused unchanged-content Turbo cache hits, distinct from the fresh verification commands above. Final documentation records these results; branch remains local with no push/PR.

Post-commit check at documentation checkpoint 420a0fe: `bun run check:security` exited 0 (`PASS`, 30 changed files, 2 scopes); `git diff --check` exited 0 and tracked/untracked working tree was clean. This documentation-only follow-up records those observed results without changing tested product content.

Broad `bun run test:migration` exited 1 (12 pass, 2 environment-guard errors): unrelated Purchase tests require their separate disposable database at 127.0.0.1:55439/purchase_hardening_test. Recipe migration/live-index/duplicate-storage verification passed independently. Preserve this limitation; never loosen the Purchase safety guards. K6/TestSprite skipped, not requested.

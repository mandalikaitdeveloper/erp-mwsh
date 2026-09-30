# Recipes review fixes implementation plan

## Execution Context

- Execution mode: FULL (user selected `1` on 2026-09-30).
- Executor/owner: Codex, inline with independent review.
- Branch: `bugfix/recipe-rm-picker`; baseline `be3c8218e723ccb23feaf54f6b77ced089787714`.
- Approved requirements: review findings and user instruction to apply fixes.
- Existing local dialog, item-row, RM-picker and their tests are preserved.
- Sources: `2026-08-07-forecast-recipes-design.md`, `docs/App/master/SPEC.md` (Recipe independence), shared recipe schema and FGRecipe/FGRecipeItem models.
- Database: inspected existing Decimal(18,6), unique FG recipe, composite item unique and RM/FG indexes; no migration needed.
- Recipe Builder and FG/RM composite creation are outside these review fixes.
- Reference: outlet schema/controller/routes and queries; missing reference-features.md/gotchas.md noted, existing transaction/locking patterns in purchase and forecast used.

## Contract and constraints

Quantity must be at least 0.000001, below 1000000000000 and representable with at most six decimal places. Reject invalid numbers rather than silently round.
GET `/forecast/recipe/lookup/materials`: requires `forecast:recipe:write`, uses QueryFGRecipeSchema (search/page/take), returns PaginatedResponse<ResponseFGRecipeMaterialOptionDTO, QueryFGRecipeDTO>. Item contains only slug/name/barcode. Only active non-Others RM are eligible (existing RM rule retained).
FG Recipe CRUD supports either FG classification. Lock FG with FOR UPDATE, RM with FOR SHARE in deterministic ID order; validate inside transaction and return its own saved response before releasing locks.
Shared contracts precede consumers; strict DTOs, parameterized SQL, explicit per-route permission/validation, logActivity for mutations, no cross-feature services, one queryOptions factory.

### TASK 1: Shared contract
**REQUIRED SKILL:** backend-schema-dto, frontend-schema-dto, backend-type-safety, backend-testing.
Files: packages/shared/src/forecast/recipe/recipe.schema.ts and recipe.schema.test.ts.
- [x] RED: quantity regression rejected expected false but received true on old schema; new option schema initially absent.
- [x] GREEN: `.min(0.000001).lt(1e12).refine(v => Number(v.toFixed(6)) === v)`; add option schema/DTO with slug/name/barcode.
Verification: `cd packages/shared && bun test src/forecast/recipe/recipe.schema.test.ts`, shared typecheck and scoped contract commit.

### TASK 2: Backend service and routes
**REQUIRED SKILL:** backend-service, backend-controller-routes, backend-type-safety, backend-testing, rbac-permissions.
Files: apps/api/src/modules/application/forecast/recipe/recipe.{schema,service,controller,route}.ts; apps/api/src/test/forecast/recipe/recipe.{service,routes}.test.ts.
- [x] RED: old service produced 8 failures (Others, both concurrent soft-delete cases, own-response race, inactive destroy, missing lookup); new route tests produced 3 lookup failures (404 instead of projected 200/403/422).
- [x] GREEN: lock active FG/RM in transaction, build response inside transaction; consistent destroy active filter; stable list ID tie-break; material projection endpoint before /:fg_slug.
Verification: `cd apps/api && bun test --serial src/test/forecast/recipe/recipe.service.test.ts src/test/forecast/recipe/recipe.routes.test.ts`; API typecheck and conventions/architecture.

### TASK 3: Frontend lookup and pagination
**REQUIRED SKILL:** frontend-service, frontend-query-hooks, frontend-ui-design, frontend-type-safety, frontend-testing, rbac-permissions.
Files: recipe.service.ts, recipe.queries.ts, use.recipe.ts, components/recipe-item-row.tsx, components/index.tsx; inventory/rm/components/rm-picker.tsx and focused tests.
- [x] Regression coverage: lookup mapping/projection, initial URL page, exact search updater result, navigation during pending debounce, injected lookup without inventory execution and disabled picker without network execution.
- [x] GREEN: service/query factory for lookup; picker accepts a typed queryOptions factory and skips read-only fetching; recipe rows provide factory; reset pagination only on an actual input change and sync URL navigation; update Others label.
Verification: `cd apps/web && bun run test src/test/forecast/recipe src/test/inventory/rm/components/rm-picker.test.tsx`; FE typecheck, conventions/architecture and browser where an authenticated fixture is available.

### TASK 4: Reviews and evidence
**REQUIRED SKILL:** backend-security-review, frontend-security-review, backend-code-review, frontend-code-review, requesting-code-review, verification-before-completion.
- [x] Review authorization, projection leakage, SQL locks and consistency; inspect full final diff, independent reviewer.
- [x] Record RED/GREEN commands and test results, remaining browser limitations and final scoped gates here.
Verification: focused shared/API/FE tests, typechecks, `git diff --check`; required conventions/architecture. FULL checkpoints follow the invoked orchestrators.

## Evidence

Baseline: 9 shared tests, 24 API tests, 37 FE tests, API/FE typechecks passing in preceding review. API test config database `_test` and Redis index 2 verified; test command requires host localhost access.

Shared contract handoff: `2cfbc4d` committed only schema + tests; 12 shared tests and shared typecheck passed. Pre-commit parity and fresh package check tasks passed.
Backend GREEN: scoped service/routes command passed 34 tests, 0 failures. `bun run gate` passed conventions (0 error/warn), 21 architecture tests and typecheck. An initial typecheck found optional slug passed to `toContain` in a new test; narrowed with an explicit fallback and rerun successfully.

### Backend security checkpoint (2026-09-30)

Reviewer: Codex plus independent `recipe_review` agent, actual working-tree source inspected.
Result: no new security/correctness blockers identified. All five routes have explicit permission and validation; lookup gated by recipe write and projected to slug/name/barcode; SQL parameters use Prisma.sql; active references locked inside transaction; audit calls retained on PUT/DELETE. Upload/queue/token changes N/A.
State: user authorized remaining reviews; backend final review passed.

Browser verification prerequisite: E2E_EMAIL/E2E_PASSWORD are not configured in this session. Authenticated browser verification has not run; component/logic and real API tests must not be represented as browser evidence.

Frontend verification observed freshly by parent after worker edits: `bun run test src/test/forecast/recipe src/test/inventory/rm/components/rm-picker.test.tsx` — 44 tests in 8 files passed; `bun run check` — conventions 0 error/warn, architecture 9 tests passed, typecheck passed. `git diff --check` passed. Worker initially duplicated a query factory/manual query context; parent review rejected that implementation and it was replaced with one material queryOptions factory plus skipToken-gated observers. Final diff has no fabricated QueryFunction context.

### Frontend security checkpoint (2026-09-30)

Reviewer: Codex plus independent `recipe_review` agent, actual final working-tree source inspected.
Result: no frontend security blockers identified. Existing route/sidebar read gates and write controls retained; injected lookup avoids inventory request; disabled pickers skip requests. No token persistence, user-controlled redirect, raw HTML, credentials/env secrets or ad hoc refresh added. DTO item parsing uses shared schema.
State: user authorized remaining reviews; frontend final review passed. Security review is scoped assurance, not a deployment-readiness claim.

Implementation files remain in working tree; only shared contract handoff `2cfbc4d` is committed. Final independent backend/frontend quality and security reviews passed. E2E/browser verification explicitly skipped at user request.

Final regression: lookup moved to `/lookup/materials` to preserve valid FG slug `materials`. New test reproduced 403 before fix, then passed with 200 and matching fg_slug. Final API suite: 35 tests passed. Final focused frontend suite: 44 tests passed. Broader frontend test:logic: 727 tests passed; test:ui: 664 tests passed.

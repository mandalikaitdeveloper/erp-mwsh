# FG Create Forecast Grouping Implementation Plan

Goal: choose existing Forecast FG grouping while creating FG, including the complete builder.
Architecture: shared optional assignment, one inventory transaction helper, reused Settings query factories and a controlled presentation picker.
Tech stack: Bun, shared Zod, Prisma/PostgreSQL, Hono, TanStack Query/Router, React/shadcn.

## Execution Context
- Execution mode: FULL EXECUTION (user selected 1 in this session).
- Executor: Inline; retain current feature/master-fg-full workspace and pending UI edits.
- Base/target: main.
- Spec: docs/superpowers/specs/2026-10-03-fg-create-forecast-group-design.md.

## Tasks

- [x] 1. Verify existing database fields/indexes; no migration needed. Skills: backend-database, backend-type-safety. Evidence: Prisma model inspection recorded in spec.
- [x] 2. Add shared assignment schema in packages/shared/src/forecast/settings/group.schema.ts and optional field in packages/shared/src/inventory/fg/fg.schema.ts. Test in packages/shared/src/inventory/fg/fg.schema.test.ts: assignment preserved and strict input failures. Skills: backend-schema-dto, frontend-schema-dto, backend-type-safety. Run bun test src/inventory/fg/fg.schema.test.ts src/inventory/fg/builder/builder.schema.test.ts from packages/shared, observe RED then GREEN; shared gate; commit contract only before consumers.
- [x] 3. Add apps/api/src/modules/application/inventory/shared/fg-group.shared.ts with assignForecastGroup(tx, fgId, assignment, actorEmail): Promise<void>. Integrate fg/fg.service.ts and fg/builder/builder.service.ts before response reload. Skills: backend-service, backend-type-safety, backend-testing. Tests: apps/api/src/test/inventory/fg/group-assignment.service.test.ts, real DB scenarios listed in spec. Run NODE_ENV=test bun test --serial src/test/inventory/fg/group-assignment.service.test.ts, RED then GREEN.
- [x] 4. Gate fg and builder create controllers by forecast read/settings when assignment supplied. Exclude assignment from FG update route and destructure it out in update service. Skills: backend-controller-routes, rbac-permissions, backend-testing. Tests: apps/api/src/test/inventory/fg/group-assignment.routes.test.ts, POST both paths without/with grouping, rejected claims with is_system false, rollback and serialized response shared parsing. Run NODE_ENV=test bun test --serial src/test/inventory/fg/group-assignment.routes.test.ts.
- [x] 5. Add controlled picker apps/web/src/features/inventory/fg/components/form/forecast-group-fields.tsx and builder/components/step-forecast.tsx. Reuse settings query factories and shared assignment DTO; optional search/pagination and detail role/source UI. Update create.tsx, builder shell/review, use.fg-builder.ts visibleSteps, builder.utils.ts error routing and cache invalidation in use.fg.ts/use.fg-builder.ts. Skills: frontend-schema-dto, frontend-query-hooks, frontend-type-safety, frontend-ui-design, frontend-testing, rbac-permissions. RED/GREEN tests: builder-state/use.fg-builder and grouping picker interaction/cache tests. Scoped Vitest then web gate/UI/build.
- [x] 6. Review both scopes with backend-security-review/frontend-security-review and backend-code-review/frontend-code-review; evidence doc under docs/superpowers/reviews. Run API/shared/web gates, backend full regression and web UI. Skills: named reviews, verification-before-completion. Document actual outputs, not target claims.
- [x] 7. Run ordered browser fixture matrix for new grouping controls and fixed footer at desktop/mobile, preserve live E2E limitation, update spec/plan status and report flow. Skills: webapp-testing, frontend-ui-design. No dev DB mutation is authorized by the browser verification scope.

Constraints: keep hooks enabled; no schema/DTO mirrors, any casts, new permissions or business changes beyond create-time assignment. Shared contract is the consumer fork gate. Existing UI work remains in the same workspace; commits must stage exact intended paths.


## Final scope and evidence (2026-10-03)

- Shared contract committed first: `14fac75b`; scoped RED 8 failures → 63 tests pass; shared gate 359 tests pass.
- Service regression proof: disabling the normal create attachment produces one expected failure (membership null); restored implementation passes. Route RED: 6 missing-permission cases returned 201; guards produce 403. Final service/routes: 20 pass, 0 fail, including PATCH rejection (422).
- Backend full regression: 2400 pass/0 fail; final additional PATCH test covered in scoped 20-test run. API gate passes (21 architecture tests and typecheck).
- FE state/cache RED 3 failures plus missing cache invalidation → GREEN. Web gate: 790 logic tests pass. UI suite: 677 tests pass; expanded picker suite thereafter: 9 pass (pagination, loading/empty/retry, role/source resets, version refresh, actual Create permission/no-query gates). Final web check/typecheck pass; build passes.
- Prepared component browser matrix: 14 captures pass at desktop/mobile for grouping and the earlier toolbar; no console/page errors. Authenticated live E2E not run. Latest user then requested one combined filter/action panel with Trash alongside other actions, and explicitly skipped additional UIT. That final presentation revision is code/type/security checked; no additional browser/UIT is claimed.
- Index: primary Tambah FG plus dropdown Buat Lengkap; one panel in table Card contains search, filter, results, Refresh/Print/Export, Alat data and Trash. Mobile stacks filters and uses an action grid; Print/Export column pickers retained. This reversible presentation scope uses frontend-ui-design; no new execution mode needed.
- Integration docs and Postman examples updated; JSON validation passes. Security worktree scan passes. TestSprite skipped — not requested.

## Verification continuation — 2026-10-03

User authorized verification/status reconciliation on `feature/master-fg-full`
at `e4d43f70`, then requested the updated committed seeder dataset. Current
evidence and remaining work are tracked in
[`docs/testing/fg-builder-uit.md`](../../testing/fg-builder-uit.md), separately
from historical counts above. Live read-only grouping now passes on seeded
dev data at desktop/mobile light/dark. The continuation fixes an observed
native-submit bug when Next becomes Save on entering Review, with browser and
durable RED/GREEN evidence. Subsequent authorized isolated latest-seed run
verified four explicit Save/persistence cases, Independent/Mirror source,
paired RM with inline/existing suppliers, duplicate 400 and restricted actor
403/redirect. Issuance 50 yields demand 50/100 for recipe quantities 1/2;
February forecasts persist with the documented two-month/supplier prerequisites.
Cleanup complete. Subsequent delivery authorization covers commit/push/CI:
one trusted-dependency lock entry restores Bun 1.3.14 frozen installation;
whole-range review findings for recipe validation/Review are fixed and tested.
PR #59/main remains the delivery target; inspect newly pushed CI before merge.
Final consolidated toolbar
additional UIT remains skipped as previously requested.

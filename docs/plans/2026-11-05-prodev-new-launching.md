# Plan: Prodev New Launching

Date: 2026-11-05 · Branch: `feature/prodev-new-launching` (flow §2.0) · Tier: Full · Status: approved 2026-11-06, mode 1
Modules: [prodev](../modules/prodev/README.md) (approved 2026-11-05 at `3ae9852c`, DESIGN r9 APPROVED)

## Change brief

Add the top-level module `prodev`: Projections of `NEW_LAUNCHING` FG on a `ForecastGroup`, a sales
copy from a reference group, an own forecast, a separate RM Recommendation, and Prodev Work Orders
that the existing PO Candidate merges with General ones ([README](../modules/prodev/README.md),
[flow](../modules/prodev/flow.md)). The General Recommendation gets the Prodev reservation and the
finished supply (BR8, BR16). Forecast, Inventory, Recipe, and Purchase get guards and labels
(BR10–BR12, BR14, BR15, BR19, BR21). First, pure Forecast helpers move to
`apps/api/src/lib/planning/` with no behavior change (A02, A08). New tables and a changed
`rm_work_orders` unique key ([data.md](../modules/prodev/data.md)); endpoints in
[api.md](../modules/prodev/api.md); a 4-step modal and detail tabs in [ui.md](../modules/prodev/ui.md).

Module boundary (user, 2026-11-05): Prodev is its own module in BE, FE, contract, docs, sidebar group, and RBAC scope. It is not part of PPIC or Forecast. Changes in Forecast, Inventory, Recipe, and Purchase are only the connection points that the module docs name.

Non-goals: a PO line split by source; a candidate correction on a Prodev Work Order; the PERCENTAGE
engine for Prodev; a shared stepper for the import pages; the `ERROR_HANDLING.md` 400/422 fix (L084).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration | `apps/api/prisma/schema.prisma` (models `ProdevProjection`, `ProdevProjectionMember`, `ProdevSalesCopy`, `ProdevForecast`, `ProdevRecommendationCorrection`, `ProdevWorkOrderBatch`; enum `ProdevProjectionStatus`; `RMWorkOrder.prodev_projection_id`), `apps/api/prisma/migrations/<ts>_prodev/migration.sql` (tables, CHECKs, indexes, partial unique pair on `rm_work_orders`, see N1), `apps/api/src/test/migration/prodev.test.ts`, `apps/api/src/test/setup.ts` (`resetDatabase` order) | `backend-database` | D01, D02, D07, D11, D13 | Two phases (`orchestrator` O4): schema edit → main session `migrate dev --create-only` → worker adds the partial indexes and CHECKs, removes unintended `DROP`. From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (new test fails first: one General and one Prodev Work Order per RM and month allowed, a second General refused, a second Prodev for the same Projection refused, horizon 0 and 13 refused, existing rows keep their data) | – |
| T2 | contract | shared contract | `packages/shared/src/prodev/` (projection, options, forecast, recommendation, work-order, finish schemas + `.schema.test.ts`, `index.ts`), `packages/shared/src/enums.ts` (`PRODEV_PROJECTION_STATUS`), `packages/shared/src/rbac/permissions.ts` (`prodev.read`, `prodev.manage`, `prodev.finish`), `permission-dependencies.ts` + test (`prodev:manage` and `prodev:finish` need `prodev:read`), `permission-levels.ts` + test (`prodev:read` view, `prodev:manage` manage through `PERMISSION_LEVEL_OVERRIDES` with its reason, `prodev:finish` full), `packages/shared/src/purchase/po/candidates/candidates.schema.ts` + test (`work_order_source` on the bucket; the bulk code `SELF_APPROVAL` comes in T15, see N9), `packages/shared/src/forecast/rm/rm-forecast.schema.ts` + test (`prodev_reservation`), new `packages/shared/src/purchase/po/po-prodev-source.schema.ts` + test (L034: the strict PO item schema does not change) | `backend-module`, `backend-auth` | H01, H02, H06, S01, S10, S22 | `cd packages/shared && bun test src/prodev src/rbac src/purchase/po src/forecast/rm` (fails first: strict bodies, members ≤ 20, BOM items ≤ 200 per FG, rows ≤ 100, string `.max()`, horizon 1–12, `idempotency_key` UUID, per-row `expected_version`, additive fields optional; the pre-change strict `PurchaseOrderItemResponseSchema` still parses a new PO detail response); `bun run --cwd packages/shared gate`; `bun run check:parity`; at the contract SHA `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` and `bun run --cwd apps/web typecheck` pass | T1 |
| T3 | be | lib (refactor) | new `apps/api/src/lib/planning/` (forecast engine, lead-time factor, BOM conversion, `allocateStock`, `resolveRole`, `normalizeForecastGroupName`, `suggestForecastGroups`); moved from `forecast/forecast.engine.ts`, `forecast/internal/forecast.formula.utils.ts`, `forecast/recipe/recipe-bom.utils.ts`, `forecast/internal/forecast.stock-allocation.utils.ts`, `forecast/settings/settings.bootstrap.engine.ts`; every importer in `apps/api/src/modules/application/forecast/`, `apps/api/src/test/`, and `apps/api/prisma/seed-data/forecast-groups.ts` | `backend-dev-flow`, `backend-testing` | A02, A08, T01 | Refactor: tests pass before and after, unchanged except import paths. `bun run --cwd apps/api test src/test/forecast` green before (record count) and after (same count); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` (archunit: `src/lib/planning` imports no `src/modules`); `cd apps/api && bun -e "await import('./prisma/seed-data/forecast-groups.ts')"` resolves | T2 |
| T4 | be | service (options) | `apps/api/src/modules/application/prodev/options/options.{schema,service}.ts`, `apps/api/src/test/prodev/options/options.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D03, D09, D10, S22 | `bun run --cwd apps/api test src/test/prodev/options` (fails first: AC17 step-2 rows: one per reference member, filled by name and role, an unmatched row empty; two matches for one row → lowest code fills it, the other gets an extra row; a reference member without role matches nothing; members preview carries the sales of the last `sales_history_months` months; FG with a Projection excluded; reference groups only `ACTIVE`/`FAVOURITE` members, paged; reference BOM over 200 lines → 400 with the count; `rm-options` excludes deleted and Others RM, paged); N10 batching evidence | T3 |
| T5 | be | service (projection) | `apps/api/src/modules/application/prodev/projection/projection.{schema,service}.ts`, `apps/api/src/test/prodev/projection/projection.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D03, D11, D12, D13, D14, T07 | `bun run --cwd apps/api test src/test/prodev/projection` (fails first: AC1, AC2, AC14, AC18 save part; BR1 one Projection per FG; BR3 copy rebuild; BR15 BOM replace with the N2 lock order; BR17 delete only `OPEN` without Work Orders, group removed; BR2 mapping from step-2 rows and added FG, two new FG on one reference FG each get a sales copy, a member without reference → 400 and full rollback; BR1 the same FG in two rows → 400; BR3 a launch-month change copies again and deletes forecast rows; AB6 stale `version` 409; AB9 parallel create → one 201, one 409) | T4 |
| T6 | be | service (forecast) | `apps/api/src/modules/application/prodev/forecast/forecast.{schema,service}.ts`, `apps/api/src/test/prodev/forecast/forecast.service.test.ts` | `backend-module`, `backend-testing` | A04, D03, D12, T05 | `bun run --cwd apps/api test src/test/prodev/forecast` (fails first: AC3 with N5; adjust replaces `final_forecast` and keeps safety; BR22 stale version 409; `forecasts` untouched) | T5 |
| T7 | be | service (recommendation) | `apps/api/src/modules/application/prodev/recommendation/recommendation.{schema,service}.ts`, `apps/api/src/test/prodev/recommendation/recommendation.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, D03, D09, D10, D12, T09 | `bun run --cwd apps/api test src/test/prodev/recommendation` (fails first: AC4 numbers 80, 120, 0; BR5 gross need; BR6 no stock, "Di QC", or Open PO read; BR22 correction version); N10 batching evidence | T6 |
| T8 | be | service (work orders, finish) | `apps/api/src/modules/application/prodev/work-order/work-order.{schema,service}.ts`, `apps/api/src/modules/application/prodev/projection/finish.service.ts`, `apps/api/src/test/prodev/work-order/`, `apps/api/src/test/prodev/projection/finish.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, D12, D13, D14, S11, T07, T08 | `bun run --cwd apps/api test src/test/prodev/work-order src/test/prodev/projection/finish.service.test.ts` (fails first: AC8, AC15, AC16; BR13; BR18 replay before guard, scope per actor; AB2 parallel finish; AB10 finish and new draft race; upsert of an `APPROVED` row → 409; BR20 discard writes a Work Order change history row and the activity log; BR16 every Prodev write on a `FINISHED` Projection → 409 (edit, delete, run, adjust, corrections, upsert, discard)) | T7 |
| T9 | be | endpoint | `apps/api/src/modules/application/prodev/` (`*.route.ts`, `*.controller.ts`, `prodev.route.ts`), `apps/api/src/modules/application/app.routes.ts` (mount `/prodev`), `apps/api/src/test/prodev/*.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H05, S01, S02, S06, S10, T02, T04 | `bun run --cwd apps/api test src/test/prodev` (fails first: 401 every route; AC10 403 per key; AB1 400; AB5 422 strict; AB11 101 rows → 422, body over limit → 413; 404 unknown id; responses parsed with the shared schemas; activity log per mutation); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | T8 |
| T10 | be | service (forecast RM Work Orders) | `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`, `forecast/rm/internal/rm-work-order.shared.ts`, `rm-forecast.read.shared.ts`, `rm-forecast.reset.shared.ts`, `rm-planning.scope.shared.ts`, `rm-planning.mutation.shared.ts`, `apps/api/src/test/forecast/rm/work-order-source.test.ts` | `backend-database`, `backend-testing` | BR10, BR21, D12, D14, S14 | `bun run --cwd apps/api test src/test/forecast/rm` (new tests fail first: AC11 every listed path touches only the General row; approve by id and RM; AB4 404; AB8 parallel approve and Prodev upsert → one wins, one 409; AB13 self-approval of a Prodev Work Order → 403; existing forecast RM tests stay green) | T8 |
| T11 | be | service (General supply) | `forecast/rm/internal/rm-forecast.read.shared.ts` (batch read and mapper context for list `:520-600` and detail `:721-764`), `rm-planning.read.shared.ts`, `rm-planning.source.shared.ts`, `rm-open-po.shared.ts` (helper for N3 only; readers unchanged), `rm-forecast.mapper.utils.ts`, `apps/api/src/test/forecast/rm/prodev-supply.test.ts` | `backend-database`, `backend-testing` | BR8, BR16, D09, T09 | `bun run --cwd apps/api test src/test/forecast/rm` (new tests fail first: AC5, AC12 all stages incl. an anchor-group member, AC13; N3 attribution: two Prodev Work Orders of 100 on one `ORDERED` line of 200, one `OPEN` and one `FINISHED` Projection, partial receipt, a cancelled remainder, a General allocation on the same line, never a negative supply; `prodev_reservation` and the supply reach the list, detail, and report responses; existing tests green); N10 batching evidence | T10 |
| T12 | be | service (settings, FG run) | `forecast/settings/settings.service.ts`, `forecast/internal/forecast.run.shared.ts`, `apps/api/src/test/forecast/settings/prodev-group.test.ts`, `apps/api/src/test/forecast/prodev-seed.test.ts` | `backend-database`, `backend-testing` | BR12, BR14, D09 | `bun run --cwd apps/api test src/test/forecast/settings src/test/forecast/prodev-seed.test.ts` (fail first: group of an `OPEN` Projection hidden and refused 409; AC8 group visible after finish; AC9 seed month used only without an `FGIssuance` row) | T11 |
| T13 | be | service (Recipe guard) | `forecast/recipe/recipe.service.ts`, `forecast/recipe/import/bulk/` (worker row check), `apps/api/src/test/forecast/recipe/prodev-guard.test.ts` | `backend-database`, `backend-testing`, `import-pipeline` | BR12, BR15, BR19, D12 | `bun run --cwd apps/api test src/test/forecast/recipe` (fail first: AC19 PUT and DELETE → 409, import row error; AB14; FG row lock before the membership read; existing recipe tests green) | T12 |
| T14 | be | service (Inventory FG guard) | `apps/api/src/modules/application/inventory/fg/fg.service.ts`, `inventory/shared/fg-group.shared.ts`, `inventory/fg/import/bulk/` (return skipped rows with a reason next to the saved rows), `inventory/fg/import/queue/import.worker.ts` (put each skipped row and reason in the import result, see N11), `apps/api/src/test/inventory/fg/prodev-guard.test.ts` | `backend-database`, `backend-testing`, `import-pipeline` | BR12, BR19, D12, D14, T07 | `bun run --cwd apps/api test src/test/inventory/fg` (fail first: AC7 status, Others, delete, group, role → 409; a mixed import batch: the `OPEN` member row is skipped with its reason in the result, the valid rows are saved, and the job succeeds; AB3; AB12 parallel create vs status change → never an `OPEN` Projection with an `ACTIVE` member; N2 deterministic held-lock test: a grouping edit and a PERCENTAGE FG run on the same group finish without a deadlock) | T5, T13 |
| T15 | be | service + endpoint (Purchase) | `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts` (bucket source, `correction: null` on a Prodev bucket, bulk self-approval guard at `:160-248`), `packages/shared/src/purchase/po/candidates/candidates.schema.ts` + test and `candidates.service.ts` `BULK_APPROVE_MESSAGES` (`SELF_APPROVAL`, N9), new `apps/api/src/modules/application/purchase/po/prodev-source/prodev-source.{schema,service,controller,route}.ts`, `apps/api/src/modules/application/purchase/po/po.route.ts` (mount `/prodev-sources` before `/:slug`), `apps/api/src/test/purchase/po/candidates/prodev-source.test.ts`, `apps/api/src/test/purchase/po/prodev-sources.routes.test.ts` | `backend-database`, `backend-endpoint`, `backend-auth`, `backend-testing` | BR11, BR21, D09, H06, S01, S22 | `bun run --cwd apps/api test src/test/purchase/po` (fail first: AC6 two buckets with `work_order_source`, one PO line, two allocations, `GET /purchase/po/prodev-sources?po_item_slugs=` (comma-separated `items[].slug` or `line.slug`, the identities the detail and lines DTOs already return) names the Projection per slug for lines of several POs in one call, slugs ≤ 100; "Prodev (selesai)" for a finished Projection; Prodev bucket `correction: null`, General correction unchanged; AB13 creator and updater refused in single (403) and bulk (`SELF_APPROVAL` row); AB7 approve without the category key → 403; `prodev-sources` 401/403 with the PO read keys, 422 over 100 slugs, lines of a PO the actor cannot read are left out; existing purchase tests green); N10 batching evidence; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | T14 |
| T16 | fe | api-client | `apps/web/src/features/prodev/**/*.{service,queries}.ts`, `apps/web/src/features/prodev/**/use.*.ts`, `apps/web/src/test/prodev/logic/` | `frontend-api-client`, `frontend-testing` | FA01, FA02, FQ01, FQ07, FD10, FT02, FT09 | `bun run --cwd apps/web test:logic src/test/prodev` (fails first: exact `apiFetch` call per endpoint; mutations invalidate list, detail, recommendation; Work Order hook keeps one `idempotency_key` per dialog open) | T2 |
| T17 | fe | ui (stepper) | `apps/web/src/components/ui/stepper.tsx`, `apps/web/src/test/components/ui/stepper.test.tsx` | `frontend-ui`, `frontend-testing` | FU04, DS-N01–N04, a11y | `bun run --cwd apps/web test:ui src/test/components/ui/stepper.test.tsx` (fails first: current, done, and next states; `aria-current="step"`; keyboard focus) | T2 |
| T18 | fe | route + ui (list) | `apps/web/src/app/(application)/prodev/index.tsx`, `$id.tsx`, `apps/web/src/features/prodev/components/list/`, `apps/web/src/components/layout/sidebar.config.ts` (new group "Prodev" after PPIC; `keywords` "prodev", "r&d", "new launching", "proyeksi", "produk baru" for the menu search from main `4d3bb092`), `apps/web/src/test/layout/menu-search.test.tsx`, `apps/web/src/features/rbac/permission/permission-scopes.ts` (scope "Prodev", prefix `prodev:`), `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/prodev/ui/list.test.tsx`, `apps/web/src/test/layout/sidebar.permissions.test.ts`, `apps/web/src/test/rbac/` | `frontend-route`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FD04, FS01, FN1, DS-L06 | `bun run --cwd apps/web test:logic src/test/rbac src/test/layout` and `test:ui src/test/prodev/ui/list.test.tsx` (fail first: paged list, URL state, route guard `prodev:read`; AC21 group "Prodev" after PPIC and hidden without `prodev:read`, the group order assertion updated; the menu search finds "Proyeksi New Launching" by "prodev" and "new launching" only with `prodev:read`; AC20 scope "Prodev" holds the three keys and none falls to "Lainnya", selecting `prodev:manage` selects `prodev:read`); visual: `/prodev`, the sidebar, and the RBAC role editor | T16 |
| T19 | fe | form (4-step modal) | `apps/web/src/features/prodev/components/projection-modal/`, `apps/web/src/features/prodev/projection-form.schema.ts`, `apps/web/src/test/prodev/ui/projection-modal.test.tsx`, `apps/web/src/test/prodev/logic/projection-form.test.ts` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FF03, FF05, FU04, DS-N01–N04 | `test:logic src/test/prodev/logic/projection-form.test.ts` and `test:ui src/test/prodev/ui/projection-modal.test.tsx` (fail first: AC17 step 1 group name and reference with the members preview, step 2 rows filled per reference member, skip a row, add any FG with a manual reference, the same FG in two rows blocked by the form schema; "Lanjut" blocked until valid; AC18 copy only for an empty BOM, confirm on re-copy and reference change; dirty close confirm; 400/422 open the step of the field; one POST/PUT); visual: create and edit at each step | T17, T18 |
| T20 | fe | ui (detail tabs) | `apps/web/src/features/prodev/components/detail/` (Ringkasan, Penjualan, BOM, Forecast FG), `apps/web/src/test/prodev/ui/detail.test.tsx` | `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | FS01, FU04, FF03 | `test:ui src/test/prodev/ui/detail.test.tsx` (fail first: run and adjust only with `prodev:manage`; adjust 409 → toast and reload; "Edit BOM" opens the modal at step 3; `FINISHED` hides edits); visual: `/prodev/$id` tabs | T19 |
| T21 | fe | ui + form (Recommendation tab, finish) | `apps/web/src/features/prodev/components/recommendation/`, `apps/web/src/features/prodev/components/detail/finish-action.tsx`, `apps/web/src/test/prodev/ui/recommendation.test.tsx` | `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | FD04, FF01, FS10, FU04 | `test:ui src/test/prodev/ui/recommendation.test.tsx` (fail first: no stock or Open PO column; corrections with version; draft upsert and discard with confirm; 409 → reload; finish only with `prodev:finish` and `ConfirmDialog`); visual: Rekomendasi RM tab | T20 |
| T22 | fe | api-client + ui (other screens) | `apps/web/src/features/forecast/rm/components/` (column "Cadangan Prodev"), `apps/web/src/features/purchase/po/candidates/` (bucket source; rows and the detail selection keyed by `work_order_id`, not `rm_slug`; no correction control on a Prodev bucket), `apps/web/src/features/purchase/po/po.{service,queries}.ts` + `use.po.ts` (`prodev-sources`, one call per page of lines), `apps/web/src/features/purchase/po/components/po-item-view-table.tsx`, `po-lines-table.tsx` ("Termasuk Prodev"), tests under `apps/web/src/test/forecast/rm/`, `apps/web/src/test/purchase/po/` | `frontend-api-client`, `frontend-ui`, `frontend-testing` | FA02, FQ07, FU04, DS-N01–N04 | `test:logic src/test/purchase/po` and `test:ui src/test/forecast/rm src/test/purchase/po` (fail first: column only when a row is above 0; Prodev and "Prodev (selesai)" labels; no label without Prodev; with a General and a Prodev Work Order of one RM, open, approve, and add-to-draft act on the chosen row, also after a refetch; the Prodev bucket hides the correction control; the lines page and the PO detail each make one `prodev-sources` call with the page's line slugs (`items[].slug` on the detail, `line.slug` on the lines page), checked against real detail and lines responses); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; visual: Forecast RM, PO Candidate, PO detail | T16 |
| T23 | docs | docs | `docs/modules/prodev/` (status `implemented`), `docs/modules/README.md`, `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (folder Prodev), new `docs/testing/prodev-fe-uit.md`, `docs/product-context.md` (Prodev implemented) | `module-documentation` | – | Links resolve; statuses `implemented`; `bun run --cwd apps/api postman:validate`; UIT rows for the modal, tabs, labels, and permission states (status Not run); runs on `feature/prodev-new-launching` after the merge, before the whole-branch CODE review | T15, T21, T22 |

Notes:
- N1: Work Order key. Drop the unique `(rm_id, month, year)` on `rm_work_orders`. Create two partial
  unique indexes in raw SQL: `(rm_id, month, year) WHERE prodev_projection_id IS NULL`, and
  `(rm_id, month, year, prodev_projection_id) WHERE prodev_projection_id IS NOT NULL`. Declare them in
  `schema.prisma` with `where: raw(...)`, as `rm_forecast_buffers_one_active` does
  (`schema.prisma:540`), so `migrate dev` keeps them. Verify whether Prisma still generates the
  `rm_id_month_year` accessor; T10 replaces its one Work Order call either way. The migration is
  data-preserving: every existing row has `prodev_projection_id` NULL.
- N2: Lock order, one global order: Projection → ForecastGroup → FG → RM → Work Order. It matches
  the FG run (`forecast.run.shared.ts:730-748`: groups, then FG). Prodev create: FG rows `FOR
  UPDATE` in id order (the group is new). Prodev edit and finish: Projection, its group, then FG.
  BOM materials as `recipe.service.ts:167-238`. BR12 writers: a grouping edit keeps its group lock
  first (`fg-group.shared.ts:94-101`), then the FG row; a status, Others, delete, or Recipe write
  locks the FG row only. All of them then read `prodev_projection_members` without locking a
  Projection.
- N3: Prodev part of the pool, per PO line `L` of an RM. `counted(L)` = the open quantity that the
  General Open PO read counts for `L` (same status set and window, `rm-open-po.shared.ts:10-41`) +
  the received quantity of `L`. Give `counted(L)` to the active allocations of `L` in allocation
  order (`created_at`, `id`), each up to its active quantity: `share(a)`. Reservation = Σ
  `share(a)` of Prodev Work Orders of `OPEN` Projections. Finished supply of a `FINISHED` Work
  Order `w` with a period up to the horizon end = max(0, approved(`w`) − Σ `share(a)` of its
  allocations). Each allocation counts once. One SQL per page, joined on the page's RM ids.
- N4: Idempotency. `ProdevWorkOrderBatch` stores scope `PRODEV_WORK_ORDER_UPSERT:<actor id>`, key,
  `request_hash` (`hashRequest` from `src/lib/idempotency.ts`), and the first result. Check the
  replay first, then the Projection guard. A parallel identical request loses on the unique key and
  returns the winner's result, as `inventory/fg/stock/reject/reject.service.ts:220-230`.
- N5: Prodev run. Series = `ProdevSalesCopy` of the member in month order. Engine = the moved
  `runForecastEngine` with the request model, default `AUTO`. Rounding as the General MODEL run
  (`forecast.run.shared.ts`). Safety = Z × MAE × the moved lead-time factor, with the member's
  `z_value`, `lead_time`, and the global `use_lead_time`.
- N6: Permission keys. No data migration grants them: an admin assigns `prodev:*` in the RBAC
  editor. `permission-dependencies.ts`: `prodev:manage` and `prodev:finish` need `prodev:read`.
- N7: The `fe` track forks from the contract SHA and runs `bun run check:parity` without `--strict`
  (no backend `prodev` route there). O7 runs it with `--strict` after the merge.
- N8: The `be` track is long (T3–T15). Dispatch it in groups so each launch stays under the cost cap:
  T3; T4–T6; T7–T9; T10–T12; T13–T15. Each group ends with `Outcome: checkpoint`.
- N9: `SELF_APPROVAL` joins `PurchaseRmCandidateBulkApproveCode` in T15, not in T2.
  `candidates.service.ts:147` keeps an exhaustive `Record` of that enum, so adding it at the
  contract lock breaks the API typecheck before T15. After the lock `be` owns `packages/shared`.
  Flow §6.2 applies: T15 commits the enum change as a second contract SHA (recorded in Execution
  Context); the orchestrator pauses `fe`, rebases it onto that SHA, and runs `bun run --cwd
  apps/web typecheck` before `fe` continues.
- N11: FG import guard. `bulkUpsertFG` returns the saved rows (`bulk/bulk.upsert.ts:30`) and the
  worker builds the result from them (`queue/import.worker.ts:137,192-199`); an error other than
  P2002 fails the whole job (`:164-168`). The guard therefore filters, never throws: the bulk
  function also returns the skipped rows with "FG dipakai Proyeksi Prodev yang masih OPEN", and
  the worker adds them to the result's row errors.
- N10: Batching evidence (T09). The repo has no statement-count helper (`rules/testing.md:143-144`).
  For each new list query in T4, T7, T11, and T15, the worker report quotes the query count per
  page from a code read and attaches one `EXPLAIN` of the new SQL on the track test database.
  The report writes "T09 helper missing".

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet | `feature/prodev-new-launching` (contract worktree, O3) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/prodev.test.ts`, `apps/api/src/test/setup.ts`, `packages/shared/src/prodev/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `permission-dependencies.ts` (+ test), `permission-levels.ts` (+ test), `packages/shared/src/purchase/po/candidates/candidates.schema.ts` (+ test), `packages/shared/src/purchase/po/po-prodev-source.schema.ts` (+ test), `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (+ test). After the contract SHA, `be` owns these paths (T15 edits `candidates.schema.ts`) | `apps/web/`, `apps/api/src/modules/`, `apps/api/src/lib/` |
| be | claude:sonnet | `feature/prodev-new-launching-be` | `apps/api/src/lib/planning/`, `apps/api/prisma/seed-data/forecast-groups.ts` (T3 import only), `apps/api/src/modules/application/prodev/`, `apps/api/src/modules/application/app.routes.ts`, `packages/shared/src/purchase/po/candidates/candidates.schema.ts` (+ test, T15 only, after the contract SHA), the T3 and T10–T15 files under `apps/api/src/modules/application/{forecast,inventory,purchase}/`, `apps/api/src/test/{prodev,forecast,inventory,purchase}/` | `apps/web/`, `packages/` except the T15 candidates schema, `apps/api/prisma/` except the T3 seed import |
| fe | claude:sonnet | `feature/prodev-new-launching-fe` | `apps/web/src/features/prodev/`, `apps/web/src/app/(application)/prodev/`, `apps/web/src/components/ui/stepper.tsx`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/routeTree.gen.ts`, the T22 files under `apps/web/src/features/{forecast/rm,purchase/po}/` (candidates folder, `po.service.ts`, `po.queries.ts`, `use.po.ts`, the two line tables), `apps/web/src/test/{prodev,components/ui,layout,rbac,forecast/rm,purchase/po}/` | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `feature/prodev-new-launching`, after the merge (the DS-L06 edit in `docs/DESIGN.md` and `docs/design.rules.json` is already on the branch) | `docs/modules/`, `docs/DESIGN.md`, `docs/design.rules.json`, `docs/prd/README.md`, `docs/product-context.md`, Postman collection, `docs/testing/prodev-fe-uit.md`, this plan's ledger | `apps/*/src/`, `packages/` |

L055 check: the change renames no label and removes no symbol outside the moved helpers. T3 owns
every importer of the moved files, tests included.

## Execution Context

- Execution mode: `1` (Full execution; user 2026-11-06)
- Transport: `cli`
- Orchestrator: `claude-code:claude-opus-5-5` (this session)
- Doc author: `claude-code:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6.1-sol` (effort medium, user choice 2026-11-05; DESIGN r1–r4 ran `gpt-6-luna` high; PLAN r4 ran `agy:gemini-3.8-flash-high` after a Codex usage limit, user choice)
- Main executor (contract + be): `claude:sonnet`
- Parallel executors: `fe = claude:sonnet`
- Code reviewer: `codex:gpt-6.1-sol` (effort medium)
- Review cap: 5 per stage (Full)
- Cost cap per Claude worker launch: USD 25 (`--max-budget-usd 25`)
- Finish: stop before push
- GitHub tracking: yes
- Team mode: solo
- Contract SHA: `ded8bc77` (T2; merged into `feature/prodev-new-launching` at `d495e1df`)
- Second contract SHA (T15, N9): `PENDING`
- Fork SHA (track worktrees start here): `d495e1df` (the contract merge, so the tracks also carry the latest plan and lessons)
- Base commit: `34488a4c` (main at branch creation); main `4d3bb092` merged at `da96d682` on 2026-11-06 (lesson ids renumbered to L082–L084)
- Environment per track:

  | Owner | Worktree | Dev database | Test database | `REDIS_DB` (test) | Command scope |
  |---|---|---|---|---|---|
  | contract | `../ERP-FLAMBOYAN-prodev-contract` (`feature/prodev-new-launching-contract`) | `flamboyan_prodev_contract` | `flamboyan_prodev_contract_test` | 3 | `test:migration`, shared gate, api gate |
  | be | `../ERP-FLAMBOYAN-prodev-be` (created at fan-out) | `flamboyan_prodev_be` | `flamboyan_prodev_be_test` | 4 | `apps/api` tests of T3–T15, api gate |
  | fe | `../ERP-FLAMBOYAN-prodev-fe` (created at fan-out) | none | none | none | Vitest only |
  | orchestrator (O7) | `feature/prodev-new-launching` main checkout | `flamboyan` (local; `.env` is local, not remote) | reuses the be slot after be settles | 4 | baseline verify |

  All URLs are `postgresql://Flamboyan@localhost:5432/<db>`, without a query string (L071).

## GitHub

Filled by `github-tracking` after the approval.

- Milestone: #8
- Issues: contract #212, be #213, fe #214, docs #215
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md`)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-DESIGN-r1…r9 | – | codex:gpt-6-luna high (r1–r4), codex:gpt-6.1-sol medium (r5–r9) | aa6f0bb3 → 3ae9852c | `codex exec -s read-only` | APPROVED at r9, 0 open | `docs/reviews/2026-11-05-prodev-new-launching-design-r1.md` … `-r9.md` |
| review-PLAN-r1 | – | codex:gpt-6.1-sol medium | ef149e86 | `codex exec -s read-only` | REVISE, 2 high + 7 medium open → fixed in 39f55802 | `docs/reviews/2026-11-05-prodev-new-launching-plan-r1.md` |
| review-PLAN-r2 | – | codex:gpt-6.1-sol medium | 39f55802 | `codex exec -s read-only` | REVISE, 3 medium open → fixed in 8c5d587e | `docs/reviews/2026-11-05-prodev-new-launching-plan-r2.md` |
| review-PLAN-r3 | – | codex:gpt-6.1-sol medium | 8c5d587e | `codex exec -s read-only` | REVISE, 2 medium open → fixed in c9d35352 (plus user change e0c806af) | `docs/reviews/2026-11-05-prodev-new-launching-plan-r3.md` |
| review-PLAN-r4 (attempt 1) | – | codex:gpt-6.1-sol medium | c9d35352 | `codex exec -s read-only` | no verdict: Codex usage limit ("try again at 8:39 PM") | not kept |
| review-PLAN-r4 | – | agy:gemini-3.8-flash-high (user choice) | fad1c6dc | `agy --mode plan --print` | APPROVED, 0 open | `docs/reviews/2026-11-05-prodev-new-launching-plan-r4.md` |
| review-CHANGE-r1 (modal flow, user mockup) | – | agy:gemini-3.8-flash-high | 6fb97e0d | `agy --mode plan --print` | REVISE, 1 high + 4 medium → fixed in 523fff60 | `docs/reviews/2026-11-05-prodev-new-launching-change-r1.md` |
| review-CHANGE-r2 (fix-only) | – | agy:gemini-3.8-flash-high | 523fff60 | `agy --mode plan --print` | APPROVED, 0 open | `docs/reviews/2026-11-05-prodev-new-launching-change-r2.md` |
| O3 readiness | – | claude:sonnet (probe, cap USD 1) | 95e1d7c5 | `claude -p --model sonnet` worker probe on `tmp/prodev-probe` | pass (2 commits, Postgres/Redis up, branch deleted) | `transports.md` §4 row 2026-11-06 |
| O3 environment | – | orchestrator | 95e1d7c5 | `createdb` ×4; contract worktree; `bun install`; `migrate deploy` ×2; `prisma generate`; api build | pass | Environment per track table |
| contract phase A | T1 | claude:sonnet (cap USD 25) | 3c9c5bb8 → uncommitted | `claude -p` in the contract worktree, schema only | checkpoint | `/tmp/prodev-new-launching/run/t1-phaseA.out` |
| migration create | T1 | orchestrator | – | `migrate dev --create-only` refused (non-interactive, L085) → `prisma migrate diff --from-config-datasource --to-schema --script` | 189 lines, only the intended `DROP INDEX` | `20261106100000_prodev_new_launching_tables` |
| contract phase B | T1 | claude:sonnet (cap USD 25), cwd `apps/api` (L086) | → c99ef0ae | RED 7/7 → GREEN `bun run test:migration` 187 pass; `migrate deploy` dev + test; build | checkpoint (T1 done) | `/tmp/prodev-new-launching/run/t1-phaseB.out` |
| verify T1 | T1 | orchestrator | c99ef0ae | `bun test --serial src/test/migration/prodev.test.ts`; `migrate status`; checksum vs `shasum -a 256` | 7 pass; up to date; checksum equal | this row |
| contract T2 | T2 | claude:sonnet (cap USD 25) | c99ef0ae → ded8bc77 | `claude -p` in the contract worktree; shared gate; `check:parity`; api and web `typecheck:heap` | succeeded: shared gate 1122 pass, parity 0, both typechecks clean; `apps/web` `permission-scopes.test.ts` fails until T18 (expected, AC20) | `/tmp/prodev-new-launching/run/t2.out` |
| verify T2 | T2 | orchestrator | ded8bc77 | `bun test packages/shared/src/prodev`; read the six test files | 69 pass, 254 assertions; behavior checks, no `typeof`-only test | this row |
| contract lock | – | orchestrator | ded8bc77 → d495e1df | `git merge --no-ff feature/prodev-new-launching-contract` | merged | Contract SHA, Fork SHA |
| fan-out | – | orchestrator | d495e1df | worktrees `-be`, `-fe`; `bun install`; be `migrate deploy` ×2; api build in both | ready | Environment per track |
| be group 1 | T3 | claude:sonnet (cap USD 25) | d495e1df → 6e4b5ad9 | forecast tests before/after; api gate; `typecheck:heap`; seed import | succeeded: 1221/1221 before and after, arch 23 pass | `/tmp/prodev-new-launching/run/be-g1.out` |
| verify T3 | T3 | orchestrator | 6e4b5ad9 | no `modules/` import in `src/lib/planning`; `test src/test/forecast/recipe` | none; 154 pass | this row |
| fe group 1 | T16–T18 | claude:sonnet (cap USD 25) | d495e1df → d2d9c7d0 | web gate; `test:ui` full; build; `check:parity` (not strict, N7) | succeeded: logic 2225 pass, UI 1403 pass, parity 0 error (2 expected orphan warnings); `permission-scopes.test.ts` green | `/tmp/prodev-new-launching/run/fe-g1.out` |
| verify T16–T18 | T16–T18 | orchestrator | d2d9c7d0 | `test:logic src/test/rbac src/test/prodev`; read the service test | 160 pass; exact `apiFetch.mock.calls` assertions | this row |
| be group 2 | T4–T6 | claude:sonnet (cap USD 25) | 6e4b5ad9 → 8611c75c | `test src/test/prodev/*`; api gate; `typecheck:heap`; EXPLAIN scripts | checkpoint (group done): 18 + 27 + 13 pass; N10 counts 2–10 SELECT per page, EXPLAIN attached ("T09 helper missing") | `/tmp/prodev-new-launching/run/be-g2.out` |
| verify T4–T6 | T4–T6 | orchestrator | 8611c75c | `test src/test/prodev` | 58 pass, 216 assertions | this row |
| decision | T5, T6 | orchestrator | – | worker findings | stale version → `STALE_VERSION` (D12, catalog binding; api.md fixed in 995b47c4; code fix in group 3); horizon change deletes forecast rows (BR3); safety per FG = launch-month row for T7 | api.md, README BR3 |
| fe group 2 | T19–T20 | claude:sonnet (cap USD 25) | d2d9c7d0 → fbd0095c | web gate; `test:ui` full; build; parity (not strict); mutation checks | succeeded: logic 2272 pass, UI 1447 pass; mutations fail 5 and 6 tests | `/tmp/prodev-new-launching/run/fe-g2.out` |
| verify T19–T20 | T19–T20 | orchestrator | fbd0095c | `test:ui src/test/prodev`; component sizes | 52 pass; largest modal file 220 lines | this row; open point for CODE review: `ConfirmOnDemand` hidden trigger, `ConfirmDialog` has no controlled `open` |
| be group 3 | fix, T7–T9 | claude:sonnet (cap USD 25) | 8611c75c → 4a5c98f0 | `test src/test/prodev`; api gate; `typecheck:heap`; build; `check:parity`; `check:security` | checkpoint (group done): 160 pass; gate, build, parity 0; `check:security` 1 (evidence file not yet written: be checkpoint after T15) | `/tmp/prodev-new-launching/run/be-g3.out` |
| verify fix, T7–T9 | T7–T9 | orchestrator | 4a5c98f0 | `test src/test/prodev`; read the route matrix; `bodyLimit` | 160 pass, 534 assertions; 401/403 `test.each` over every route; 256 KiB and 512 KiB limits | this row |
| decision | T8 | orchestrator | – | worker findings | replay must not log twice → service returns `{ result, replayed }`, controller logs once; upsert of an RM outside the member BOMs (and without a Prodev Work Order) → 400 (integrity) | fixes in be group 4 |

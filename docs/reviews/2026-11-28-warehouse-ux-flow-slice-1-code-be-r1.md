# CODE review r1 — warehouse ux-flow slice 1, track be

- Reviewed commit: 0a188b50f (track diff `git diff f46cf7c17..0a188b50f -- apps/api`, 11 files)
- Reviewers: codex:gpt-6-luna medium (attempts 1 and 2 stopped before reading the files: `msg_77516125d128`, `msg_cc43542bb1cd`, `msg_545f995a0304`, `msg_c1d604d79770`); fallback agy:gemini-4-hydrogen-high (L262) for the round
- Review worktree: detached at 0a188b50f; `git status` empty before and after

## be-1 (T7, SEC-1) — reply (verbatim, msg_4650b2f3eb3d)

Verdict: APPROVED
Summary: Reviewed commit 0a188b50f for T7 (list supply_summary) and SEC-1 (softDelete Outlet link check inside the FOR UPDATE lock). Both changes satisfy the module specification, lock ordering in docs/modules/warehouse/ux-flow/flow.md, N+1 avoidance, authorization/scope rules, and real-DB/held-lock test coverage with zero findings in scope.

Findings: none

Coverage: Checked HEAD 0a188b50f and diff f46cf7c17..0a188b50f; read full warehouse.controller.ts (lines 1-65), warehouse.service.ts (lines 1-705), warehouse.supply-summary.routes.test.ts (lines 1-164), warehouse.soft-delete-outlet-race.test.ts (lines 1-84), and docs/modules/warehouse/ux-flow/flow.md (Outlet supply save and Lock order); cross-checked warehouse.route.ts, warehouse.shared.ts, warehouse.routes.test.ts, packages/shared/src/warehouse/warehouse.schema.ts, stock_transfers CHECK constraint migration, and outlet-supply/* for lock-order and permission consistency.
Limitations: Read-only review; tests, typecheck, convention, arch, and security scripts were not executed in this session. T8 (outlet-supply/*) belongs to a separate review slice and was only cross-checked for lock order and route gating.

## be-2a (T8 production code) — reply (verbatim, msg_ab6c68606a3e)

Verdict: REVISE
Summary: PUT /:slug/outlet-supplies satisfies authorization (all three permission keys, scope 404), lock ordering (Warehouse FOR SHARE then sorted Outlets FOR UPDATE), N+1 avoidance, SEC-3 body limit, SEC-5 retry budget, and activity logging. One medium bug exists when a requested Outlet is hard-deleted between the initial lookup and the row lock, plus one low test gap for soft-deleted Outlets.

Findings:
- id: F1
  severity: medium
  rule: D14, E01, G07
  path: apps/api/src/modules/application/warehouse/outlet-supply/outlet-supply.service.ts:85,95
  evidence: Line 85 checks `requested.filter((o) => byId.get(o.id)?.deleted_at)`. If a requested Outlet exists at line 65 (e.g., already trashed) and is hard-deleted by `outlet.service.ts:clean` before the `FOR UPDATE` lock at line 74, `byId.get(o.id)` is `undefined`, so optional chaining evaluates to `undefined` and skips `gone`. Line 95 then runs `byId.get(id)!.slug`, throwing an unhandled `TypeError` (HTTP 500) instead of 400 `WAREHOUSE_OUTLET_SUPPLY_INVALID`.
  fix: Check missing rows alongside soft-deleted rows after the lock: `const gone = requested.filter((o) => { const row = byId.get(o.id); return !row || row.deleted_at !== null; });`.
- id: F2
  severity: low
  rule: T01
  path: apps/api/src/test/warehouse/outlet-supply/outlet-supply.routes.test.ts:183-193
  evidence: The route and service tests cover a missing Outlet slug (`${PREFIX}missing`), a trashed Warehouse, and non-FG Warehouses, but no test exercises a soft-deleted Outlet slug (`deleted_at !== null`) or the `gone` check at `outlet-supply.service.ts:85`, nor `MAX_ATTEMPTS` 409 exhaustion.
  fix: Add a test in `outlet-supply.routes.test.ts` (and optionally a service test for the concurrent hard-delete case) passing a soft-deleted Outlet slug and asserting 400 `WAREHOUSE_OUTLET_SUPPLY_INVALID` naming the slug with no row changes.

Coverage: Read commit 0a188b50f; `outlet-supply.route.ts`, `outlet-supply.controller.ts`, `outlet-supply.schema.ts`, `outlet-supply.service.ts`, `warehouse.route.ts`, `warehouse.shared.ts`, `warehouse.service.ts`, `outlet.service.ts`, `packages/shared/src/warehouse/warehouse.schema.ts`, `warehouse.outlet-supply.schema.test.ts`, `outlet-supply.service.test.ts`, `outlet-supply.routes.test.ts`, `warehouse.soft-delete-outlet-race.test.ts`, `docs/modules/warehouse/ux-flow/{README,flow,api}.md`, and `docs/reviews/2026-11-28-warehouse-ux-flow-slice-1-be-security.md`.
Limitations: Did not execute tests, typechecks, or convention/arch scripts per the review instruction ("Do not run tests."); runtime test execution and `check:conventions`/`check:arch` outputs were not directly observed in this session.

## be-2b (T8 tests) — reply (verbatim, msg_1fd11460864b)

Verdict: REVISE
Summary: Reviewed commit 0a188b50f covering the T8 outlet-supply implementation, lock order, and test suite. All AC10-AC14, AB1, AB4, and SEC-2 retry tests assert real database and HTTP behavior with deterministic held-lock races, no N+1 queries, and proper body-limit and activity-log handling, but two medium issues remain: missing 403 route coverage for the warehouse:update permission key and a concurrent hard-delete TOCTOU crash in outlet-supply.service.ts.

Findings:
- id: F1
  severity: medium
  rule: T02, S01
  path: apps/api/src/test/warehouse/outlet-supply/outlet-supply.routes.test.ts:74-106
  evidence: outlet-supply.route.ts:23-25 enforces three requirePerm keys (warehouse:read, warehouse:update, outlet:update), but the route test suite only tests 403 for missing outlet:update (lines 83-89), scoped warehouse:read:<slug> (lines 91-97), and missing warehouse:read (lines 99-105). There is no 403 test with ["warehouse:read", "outlet:update"] (missing warehouse:update), so removing requirePerm("warehouse:update") would leave the suite green.
  fix: Add a route test sending tokenWith(["warehouse:read", "outlet:update"]) to PUT /:slug/outlet-supplies and asserting res.status === 403 with unchanged rowsOf(o2.id).
- id: F2
  severity: medium
  rule: E01, G07, D14
  path: apps/api/src/modules/application/warehouse/outlet-supply/outlet-supply.service.ts:65-86,95,109,113
  evidence: Line 65 queries requested Outlets without filtering deleted_at, lines 74-79 lock lockIds FOR UPDATE and build byId, and line 85 filters gone using only byId.get(o.id)?.deleted_at. If a trashed Outlet in outletSlugs is hard-deleted by outlet.clean (apps/api/src/modules/application/outlet/outlet.service.ts:265, which deletes without FOR UPDATE) between line 65 and line 74, byId.get(o.id) is undefined, gone misses it, and byId.get(id)! at line 95/109/113 throws a TypeError (500) instead of 400 WAREHOUSE_OUTLET_SUPPLY_INVALID (contrast warehouse.service.ts:486 checking !byId.has(r.id)).
  fix: Update line 85 to treat missing rows after the lock as gone (const gone = requested.filter((o) => { const row = byId.get(o.id); return !row || row.deleted_at !== null; });) and remove the non-null assertions on byId.get(id).
- id: F3
  severity: low
  rule: T01, T02, S05
  path: apps/api/src/test/warehouse/outlet-supply/outlet-supply.routes.test.ts:74-181
  evidence: Service-level 404 for an out-of-scope Warehouse is tested in outlet-supply.service.test.ts:173-183, but outlet-supply.routes.test.ts has no 404 test (e.g., an unknown Warehouse slug or the IN_TRANSIT system Warehouse dalam-perjalanan).
  fix: Add a route test in outlet-supply.routes.test.ts sending PUT /api/app/warehouse/ostest-missing-wh/outlet-supplies with EXACT permissions and asserting 404.
- id: F4
  severity: low
  rule: T01
  path: apps/api/src/test/warehouse/outlet-supply/outlet-supply.routes.test.ts:171-180
  evidence: flow.md step 2 and outlet-supply.service.ts:85-86 specifically refuse a deleted (trashed) Outlet with 400, but only a missing Outlet slug is tested; the trashed-Outlet branch has no test. Also, the MAX_ATTEMPTS 409 exhaustion branch at outlet-supply.service.ts:155 is untested (only single-retry success is tested in outlet-supply.service.test.ts:142-167).
  fix: Add a test passing a soft-deleted Outlet (deleted_at set) and asserting 400 WAREHOUSE_OUTLET_SUPPLY_INVALID naming the Outlet with no row changes.

Coverage: Checked commit 0a188b50f; apps/api/src/test/warehouse/outlet-supply/outlet-supply.routes.test.ts (lines 1-238); apps/api/src/test/warehouse/outlet-supply/outlet-supply.service.test.ts (lines 1-195); apps/api/src/test/warehouse/warehouse.soft-delete-outlet-race.test.ts (lines 1-84); apps/api/src/test/fixtures/race.ts (lines 1-48); apps/api/src/modules/application/warehouse/outlet-supply/outlet-supply.{route,controller,service,schema}.ts; apps/api/src/modules/application/warehouse/warehouse.{route,service,controller,shared}.ts; apps/api/src/modules/application/outlet/outlet.service.ts; packages/shared/src/warehouse/warehouse.schema.ts and warehouse.outlet-supply.schema.test.ts; docs/modules/warehouse/ux-flow/{README,api,flow}.md; docs/reviews/2026-11-28-warehouse-ux-flow-slice-1-be-security.md.
Limitations: Per task instructions, no tests, linters, typecheckers, or security scripts were executed; runtime behavior and test pass status were verified by static inspection only.

## Dispositions

- be-1: APPROVED.
- be-2a F1 = be-2b F2 (medium, hard-delete between the first read and the lock → 500): **accepted**. Confirmed at `outlet-supply.service.ts:85` (`byId.get(o.id)?.deleted_at` skips a missing row) and `:95`, `:109`, `:113` (`byId.get(id)!`). Fix: a requested Outlet missing after the lock counts as gone (400); no non-null assertion on `byId`; held-lock test.
- be-2b F1 (medium, no 403 case without `warehouse:update`): **accepted**. Add the route case.
- be-2b F3 (low, no route 404): **accepted**. Add a route case for an unknown Warehouse slug and for the system Warehouse `dalam-perjalanan`.
- be-2a F2 = be-2b F4 (low, no test for a trashed Outlet and for the exhausted retry → 409): **accepted**.

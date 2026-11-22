# Plan: warehouse-transfer

Date: 2026-11-21 · Branch: `feature/warehouse-transfer` (flow §2.0) · Tier: Full
Modules: [warehouse/transfer](../modules/warehouse/transfer/README.md)

## Change brief

Release 1 of the stock transfer between two Warehouses. One document moves RM or FG stock
through the steps draft, packing list, prepare, approval, send, receive with a check, and the
outcome of a difference (`README.md` → Business rules BR1–BR27, `flow.md`). Stock in transit
sits in one system Warehouse "Dalam Perjalanan" ([ADR 0009](../architecture/0009-in-transit-warehouse.md)).
Two approval switches live in Pengaturan System. The entry is Detail Gudang and the menu
"Transfer Stok" (`ui.md`). The API has 24 endpoints and 8 new permission keys (`api.md`). The
data model has 8 new tables (`data.md`).

Why: today a move needs two manual adjustments with no document, approval, or shared posting
group (`README.md` → Problem and impact).

Non-goals: the request from the destination Warehouse (release 2), production, Outlets, QC
Warehouses, HOLD stock, row scope per Warehouse, reversal, attachments. The `inventory` module
does not change: no task writes `apps/api/src/modules/application/inventory/` or
`apps/web/src/features/inventory/` (user decision 2026-11-21).

Reviews: DESIGN `APPROVED` at `b81105d39` after 4 rounds (`docs/reviews/2026-11-21-warehouse-transfer-design-r1.md` … `-r4.md`).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). Solo mode:
one developer holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | solo | T1–T3 | Ready stop passed (2026-11-21); SA hand-off note in the module README | ARC (solo) |
| ARC | solo | T4–T6, T25–T26 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green. Records: module docs `implemented`, PRD row, Postman, ADR 0009 `Accepted` | BE (solo), FE (solo); after T25: QA (solo) |
| BE | solo | T7–T16 | `be` tasks in the ledger, affected tests and API type check green, security evidence file, track merged into `feature/warehouse-transfer` | ARC (solo) for records |
| FE | solo | T17–T24 | `fe` tasks in the ledger, affected tests and web type check green, security evidence file, track merged into `feature/warehouse-transfer` | ARC (solo) for records |
| QA | solo | T27–T30 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/warehouse/transfer/README.md`, `docs/modules/warehouse/transfer/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-21 (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note: every BR has an AC, every AC has a negative or boundary case, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in the module README `## Ready`: commit `42d024586`, next ARC (solo) | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_stock_transfers/migration.sql`, `apps/api/prisma/seed-data/rbac.ts`, `packages/shared/src/warehouse/transfer/transfer.schema.ts`, `packages/shared/src/warehouse/transfer/transfer.schema.test.ts`, `packages/shared/src/warehouse/transfer/policy/policy.schema.ts`, `packages/shared/src/warehouse/transfer/policy/policy.schema.test.ts`, `packages/shared/src/warehouse/warehouse.schema.ts`, `packages/shared/src/warehouse/warehouse.stock-role.schema.test.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permissions.test.ts`, `packages/shared/src/rbac/permission-levels.test.ts`, `packages/shared/src/rbac/permission-dependencies.test.ts`, `packages/shared/src/index.ts`, `apps/web/src/features/warehouse/warehouse.constants.ts` | `backend-database`, `backend-module`, `backend-auth`, `print-report` | D01, D06, D07, D11, D13, G12, H01, H06, H07, S01, S12 | One contract-lock commit (L111). Two phases (`orchestrator` O4): schema edit, then `migrate diff` or `migrate dev --create-only` by the main session, then SQL review (no unintended `DROP`; see N1). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; the same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `cd packages/shared && bun test src/warehouse src/rbac` (new schema tests fail first: HOLD refused with a validation issue for AC5, an unknown body key refused for AB7, the print data schemas per kind, the level and the prerequisites of each new key); `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (see N1 for what T4 leaves to T8) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint of `api.md` has a consumer in `ui.md`; every BR and AC maps to a task (N7) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in `Execution Context`; PRD row `contract-locked`; next BE (solo) and FE (solo) | T4, T5 |
| T7 | be | BE | tests | `apps/api/src/test/setup.ts`, `apps/api/src/test/fixtures/` (system Warehouse helper), `apps/api/src/test/setup.reset.test.ts` | `backend-testing`, `backend-database` | T04, T06, D13 | `bun run --cwd apps/api test src/test/setup.reset.test.ts` (new cases fail first: after `resetDatabase()` the system Warehouse exists, no transfer row is left, and the policy row has both switches on at revision 1); `bun run --cwd apps/api test src/test/warehouse` stays green (N2) | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/warehouse.service.ts`, `apps/api/src/modules/application/warehouse/warehouse.schema.ts`, `apps/api/src/modules/integration/warehouse/warehouse.service.ts`, `packages/shared/src/integration/warehouse/warehouse.schema.ts`, `packages/shared/src/integration/warehouse/warehouse.schema.test.ts`, `apps/api/src/test/warehouse/warehouse.service.test.ts`, `apps/api/src/test/warehouse/warehouse.routes.test.ts`, `apps/api/src/test/integration/warehouse.routes.test.ts`, `apps/api/src/test/integration/openapi.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D12, D13, D14, H04, H06, S13, S24, T01, T02, T07 | `bun run --cwd apps/api test src/test/warehouse src/test/integration` and `cd packages/shared && bun test src/integration/warehouse` (fail first: list and detail hide the system row; update, delete, restore, and clean refuse it; `IN_TRANSIT` refused on create and update at runtime; reserved slugs; the two-value `stock_role` filter; the integration role enum has two values and the OpenAPI document does not change). Guards that read `stock_transfers` (archive, role, type, clean) use fixture rows inserted through Prisma (N3). Then `bun run --cwd packages/shared gate` and `bun run --cwd apps/api typecheck:heap` | T7 |
| T9 | be | BE | module scaffold | `apps/api/src/modules/application/warehouse/transfer/transfer.schema.ts`, `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts`, `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts`, `apps/api/src/test/warehouse/transfer/transfer.draft.service.test.ts` | `backend-module`, `backend-database`, `backend-auth`, `backend-testing` | A01, A04, A05, D03, D09, D10, D12, D14, E01, E03, S10, S11, S14, T01, T07, T08, T09 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.draft.service.test.ts` (fails first). Covers create, edit, submit (the draft becomes a packing list), cancel before send, list with the grouped counts and `take` up to 500, detail, the two option reads, the number issuer, and the event and idempotency record: AC1–AC3, AC6, AC10 (draft part), AC35, AB8 (draft part). T08 matrix on every draft write: replay, another payload 409, parallel identical calls, the key scoped per actor. Races: a held Warehouse `FOR UPDATE` lock of `softDelete` and `update` against create and edit; parallel creates get distinct numbers. D09: N10 | T8 |
| T10 | be | BE | service | `apps/api/src/modules/application/warehouse/transfer/policy/policy.service.ts`, `apps/api/src/modules/application/warehouse/transfer/policy/policy.schema.ts`, `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts`, `apps/api/src/test/warehouse/transfer/transfer.policy.service.test.ts` | `backend-database`, `backend-auth`, `backend-testing` | D12, D14, S11, S14, S17, T01, T07, T08 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.policy.service.test.ts` (fails first): both switches on after the migration, reason required, stale revision 409, the T08 matrix on the policy change: AC39. The lock race against a request-send and a saved receipt check runs in T11, where both writes exist | T9 |
| T11 | be | BE | service | `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts`, `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts`, `apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts` | `backend-database`, `backend-auth`, `backend-testing` | D03, D08, D12, D13, D14, S10, S11, S12, S13, S14, T01, T07, T08, T11 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.posting.service.test.ts` (fails first). Covers prepare, request-send, the send approval and its reject with the preparer rule, send, receipt check, receipt approval and reject, return, loss, cancel of an outcome, completion, and the counters: AC4, AC7–AC9, AC10 (request-send part), AC11–AC25, AC27, AC31, AC36, AC38, AB1–AB3, AB5, AB6, AB8, AB9. T08 matrix on prepare, request-send (with and without `items`), the send approval and its reject, send, the receipt writes, and the outcome writes. A request-send with all prepared quantities 0 changes nothing (AC14). See N4 and N12. Parallel and held-lock races for send, receive, and the outcomes; a policy change against a parallel request-send and a parallel saved receipt check (N4, L036, L042) | T10 |
| T12 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/transfer/transfer.controller.ts`, `apps/api/src/modules/application/warehouse/transfer/transfer.route.ts`, `apps/api/src/modules/application/warehouse/transfer/policy/policy.controller.ts`, `apps/api/src/modules/application/warehouse/transfer/policy/policy.route.ts`, `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (the print data read only), `apps/api/src/modules/application/warehouse/warehouse.route.ts`, `apps/api/src/test/warehouse/transfer/transfer.print.service.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.routes.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.policy.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing`, `print-report` | A01, A04, H02, H03, H04, H05, S01, S02, S14, S22, T01, T02, T08 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.print.service.test.ts src/test/warehouse/transfer/transfer.routes.test.ts src/test/warehouse/transfer/transfer.policy.routes.test.ts` (fail first): the print data per kind, and 409 before its step (BR22); 401 and 403 on every endpoint of `api.md`; any transfer key on the detail and the Warehouse options; `forbidActAs` on the policy change; HOLD answers 422 (AC5); a body with a sent quantity, a status, or a balance is refused or ignored (AB7); the response parsed with the shared schema; the activity log: AC5, AC26, AC28–AC30, AB4, AB7. Then `bun run --cwd apps/api build` and `bun run --cwd apps/api typecheck:heap` | T11 |
| T13 | be | BE | jobs | `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`, `apps/api/src/modules/application/warehouse/transfer/carry/carry.service.ts`, `apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.queue.ts`, `apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.worker.ts`, `apps/api/src/test/warehouse/transfer/transfer.carry.service.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.carry.worker.test.ts` | `backend-jobs`, `backend-database`, `backend-testing` | C05, D03, D09, D14, J01, J03, J06, J07, J09, T07 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.carry.service.test.ts src/test/warehouse/transfer/transfer.carry.worker.test.ts` (fail first): the RM pass and the FG pass each write the month row with no movement; a second run changes nothing; a balance of 0 gets no row; a held parent lock makes the carry wait for a posting; two parallel runs do one carry (`SET NX`); the worker refuses invalid `job.data` (N5): AC37 | T11 |
| T14 | be | BE | tests | `apps/api/src/test/warehouse/transfer/transfer.cross-module.test.ts` | `backend-testing` | T04, T06, T11 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.cross-module.test.ts`: the RM Recommendation stock reader and the FG opening stock reader count the stock in transit (AC32); the Stok RM list and the Stok FG list show the location "Dalam Perjalanan" and the totals of AC33 and AC40; a manual adjust, an FG reject, and a stock import cannot name the system Warehouse. The test calls the existing services; it changes no `inventory` or `forecast` file (N6) | T12, T13 |
| T15 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck:heap` green; `docs/reviews/2026-11-21-warehouse-transfer-be-security.md`; ledger row `self-review BE` | T14 |
| T16 | be | BE | hand-off | – | none (hand-off) | – | Track `feature/warehouse-transfer-be` settled; CODE track review `APPROVED`; merged into `feature/warehouse-transfer`; next ARC (solo) | T15 |
| T17 | fe | FE | api-client | `apps/web/src/features/warehouse/transfer/transfer.service.ts`, `apps/web/src/features/warehouse/transfer/transfer.queries.ts`, `apps/web/src/features/warehouse/transfer/use.transfer.ts`, `apps/web/src/features/warehouse/transfer/transfer.labels.ts`, `apps/web/src/shared/permissions.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/warehouse/transfer/transfer.service.test.ts`, `apps/web/src/test/warehouse/transfer/use.transfer.test.tsx` | `frontend-api-client`, `frontend-auth`, `frontend-testing`, `print-report` | FA02, FA04, FA09, FD02, FD03, FD05, FD10, FS09, FS10, FT02, FT09, FU07, FQ01, FQ03 | `bun run --cwd apps/web test:logic src/test/warehouse/transfer` (fails first): the exact call per endpoint, the print data call, one idempotency key per action open, invalidation after each mutation; `bun run --cwd apps/web test:logic src/test/rbac` (the scope of each new key) | T6 |
| T18 | fe | FE | route, ui | `apps/web/src/app/(application)/warehouse/transfer/index.tsx`, `apps/web/src/app/(application)/warehouse/transfer/new.tsx`, `apps/web/src/app/(application)/warehouse/transfer/$slug/index.tsx`, `apps/web/src/app/(application)/warehouse/transfer/$slug/edit.tsx`, `apps/web/src/app/(application)/warehouse/transfer/$slug/prepare.tsx`, `apps/web/src/app/(application)/warehouse/transfer/$slug/receive.tsx`, `apps/web/src/features/warehouse/transfer/use.transfer.ts` (the TableState hook), `apps/web/src/features/warehouse/transfer/components/transfer-list.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-list-table.tsx`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/warehouse/transfer/transfer.routes.test.ts`, `apps/web/src/test/warehouse/transfer/components/transfer-list.test.tsx`, `apps/web/src/test/layout/` (sidebar filter test) | `frontend-design`, `frontend-route`, `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-F01, DS-G02, DS-G03, DS-G06, FA01, FD04, FD07, FS01, FS11, FU01, FU02, FU04, FU06, FU08, FU10, FQ01, FQ02, FQ04 | `bun run --cwd apps/web test:logic src/test/warehouse/transfer src/test/layout` (fail first): the guard of all six routes with the keys of `ui.md` → Screens (N11), the list state in the URL with `status_group`, the sidebar filter for a user with `warehouse:transfer:read` only, with `warehouse:read` only, and with neither; `bun run --cwd apps/web test:ui src/test/warehouse/transfer/components/transfer-list.test.tsx` (tabs with counts, the four empty texts, the create button only with the write key); `bun run --cwd apps/web typecheck:heap`: AC35 | T17 |
| T19 | fe | FE | ui | `apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx`, `apps/web/src/features/warehouse/components/detail.tsx`, `apps/web/src/test/warehouse/components/detail.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-G06, FA03, FD10, FS01, FU04, FU08, FU10, FQ02 | `bun run --cwd apps/web test:ui src/test/warehouse/components/detail.test.tsx` (fails first): the section shows for a `STANDARD` Warehouse that is not in the trash; a trashed Warehouse and a `QC_INCOMING` Warehouse show none; a user with `warehouse:read` only sees no section and sends no transfer list request; "Buat Transfer Stok" only with the write key: AC34 | T18 |
| T20 | fe | FE | route, form | `apps/web/src/app/(application)/warehouse/transfer/new.tsx`, `apps/web/src/app/(application)/warehouse/transfer/$slug/edit.tsx`, `apps/web/src/app/(application)/warehouse/transfer/$slug/prepare.tsx`, `apps/web/src/app/(application)/warehouse/transfer/$slug/receive.tsx`, `apps/web/src/features/warehouse/transfer/transfer-form.schema.ts`, `apps/web/src/features/warehouse/transfer/components/transfer-form.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-receive.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-resolution-dialog.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-decision-dialog.tsx`, `apps/web/src/test/warehouse/transfer/transfer.routes.test.ts`, `apps/web/src/test/warehouse/transfer/transfer-form.schema.test.ts`, `apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx` | `frontend-design`, `frontend-route`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-F04, DS-B01, DS-M01, DS-O01, FD07, FS01, FF01, FF02, FF03, FF04, FF06, FF07, FF08, FS10, FQ01, FQ02 | `bun run --cwd apps/web test:logic src/test/warehouse/transfer` (fail first: each of the four routes renders its screen with its loader data, the converters, FG whole numbers, the limits per line); `bun run --cwd apps/web test:ui src/test/warehouse/transfer/components/transfer-form.test.tsx` (server errors on the fields, the free difference as the limit, submit state; the prepare page "Simpan dan Ajukan" sends one request-send with the prepared quantities; the reject reason `Alert`); `bun run --cwd apps/web typecheck:heap` | T19 |
| T21 | fe | FE | route, ui | `apps/web/src/app/(application)/warehouse/transfer/$slug/index.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx`, `apps/web/src/features/warehouse/transfer/transfer-print.ts`, `apps/web/src/test/warehouse/transfer/transfer.routes.test.ts`, `apps/web/src/test/warehouse/transfer/transfer-print.test.ts`, `apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx` | `frontend-design`, `frontend-route`, `frontend-ui`, `frontend-auth`, `print-report`, `frontend-testing` | DS-B01, DS-B02, DS-M02, DS-M03, FD07, FS01, FS03, FU04, FU08, FU10, FA08, FQ01, FQ02 | `bun run --cwd apps/web test:logic src/test/warehouse/transfer` (fail first: the detail route renders the detail with its loader data; the four printouts with escaped values); `bun run --cwd apps/web test:ui src/test/warehouse/transfer/components/transfer-detail.test.tsx` (the action per status and key, hidden when not allowed, the print menu per step, the print action per accepted receipt); `bun run --cwd apps/web typecheck:heap`: AC29, AC30 | T20 |
| T22 | fe | FE | ui | `apps/web/src/features/warehouse/transfer/policy/components/policy-card.tsx`, `apps/web/src/features/warehouse/transfer/policy/policy.service.ts`, `apps/web/src/features/warehouse/transfer/policy/policy.queries.ts`, `apps/web/src/features/warehouse/transfer/policy/use.policy.ts`, `apps/web/src/app/(application)/system-settings.tsx`, `apps/web/src/test/warehouse/transfer/policy/policy.service.test.ts`, `apps/web/src/test/warehouse/transfer/policy/use.policy.test.tsx`, `apps/web/src/test/warehouse/transfer/policy/components/policy-card.test.tsx` | `frontend-design`, `frontend-api-client`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FA02, FD05, FD10, FF06, FS01, FS10, FU01, FU08, FQ01, FQ02 | `bun run --cwd apps/web test:logic src/test/warehouse/transfer/policy` (fails first: the service calls, the hook with its invalidation); `bun run --cwd apps/web test:ui src/test/warehouse/transfer/policy/components/policy-card.test.tsx` (reason required, the stale revision message, the history, read-only without `system:settings:manage`); `bun run check:parity` (N8) | T21 |
| T23 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck:heap` green; `docs/reviews/2026-11-21-warehouse-transfer-fe-security.md`; ledger row `self-review FE` | T22 |
| T24 | fe | FE | hand-off | – | none (hand-off) | – | Track `feature/warehouse-transfer-fe` settled; CODE track review `APPROVED`; merged into `feature/warehouse-transfer`; next ARC (solo) | T23 |
| T25 | docs | ARC | docs | `docs/modules/warehouse/transfer/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/architecture/0009-in-transit-warehouse.md`, `docs/architecture/README.md`, `docs/product-context.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; module items `implemented`; ADR 0009 `Accepted`; the vocabulary of `docs/product-context.md` holds Transfer Stok, Dalam Perjalanan, Packing List, Selisih; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T16, T24 |
| T26 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; PRD row `Next: QA`; next QA (solo) | T25 |
| T27 | qa | QA | black box | `docs/qa/2026-11-21-warehouse-transfer.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one BB case per AC1–AC40 with negative, boundary, and permission cases. Solo: the user signs the black box part in the end stop | T26 |
| T28 | qa | QA | white box | `docs/qa/2026-11-21-warehouse-transfer.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box testing: one WB row per BR1–BR27 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T26 |
| T29 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` | T27, T28 |
| T30 | qa | QA | hand-off | `docs/qa/2026-11-21-warehouse-transfer.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user | T29 |

T4 is the contract lock: one task and one commit for the migration, the enums, the shared
schemas, the permission keys, and the one web label that the new enum value breaks (L111, L115).

Notes (only decisions a skill template cannot show):

- N1 (T4, migration content): the 8 tables and 4 new enums of `data.md`; the enum values
  `IN_TRANSIT` and `TRF`; every named CHECK of `data.md` → Data rules; the partial unique indexes
  (one waiting receipt per transfer, one `IN_TRANSIT` Warehouse); the system Warehouse row with
  the slug `dalam-perjalanan`; the policy row with both switches on; a rename of an existing
  Warehouse whose slug is `transfer` or `dalam-perjalanan`. T4 narrows only
  `QueryWarehouseSchema.stock_role` to `STANDARD` and `QC_INCOMING`; the request and response
  schemas keep the shared enum, and `warehouse.service.ts` refuses `IN_TRANSIT` at runtime in T8.
  T4 leaves the integration Warehouse schemas as they are; T8 gives them their own two-value
  enum together with the service that maps the row, so both type checks pass at the lock. T4
  adds the level and the prerequisites of each new key (`permission-levels.ts`,
  `permission-dependencies.ts`): the read key is the prerequisite of every other transfer key.
  A new enum value cannot be used in
  the transaction that adds it: the plan expects two migration folders when Postgres refuses
  the insert (`backend-database`; L072 for the second folder). Before the CHECKs and the system
  row, grep `stock_role`, `warehouses` inserts, and `resetDatabase()` in `apps/api/scripts/`,
  `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/`, and `apps/api/src/test/` (L137).
- N2 (T7): `resetDatabase()` deletes every Warehouse (`apps/api/src/test/setup.ts:107`). The new
  order: delete the transfer events, outcomes, receipt items, receipts, items, transfers, and
  policy changes before `rawMaterial`, `finishGood`, and `warehouse` (the foreign keys are
  `ON DELETE RESTRICT`); delete every Warehouse except the system row; set the policy row back to
  both switches on at revision 1. Existing suites must stay
  green: run `bun run --cwd apps/api test src/test/warehouse src/test/inventory src/test/qc` once
  after the change.
- N3 (T8): the Warehouse guards need `stock_transfers` rows before the transfer service exists.
  The tests insert them with Prisma. The `IN_TRANSIT` rules live in `warehouse.service.ts`; the
  integration list and detail filter the role in their `where`.
- N12 (T11, send approval): the approval follows prepare (user, 2026-11-21). The states are
  `PREPARED` → request-send → `PENDING_SEND_APPROVAL` (switch on) or `READY_TO_SEND` (switch off) →
  approve → `READY_TO_SEND` → send. A reject returns to `PREPARED`. The actor rule bars every
  preparer of the transfer (BR6, A15), not the maker of the draft. "Simpan dan Ajukan" is one
  request-send with `items`: the save and the submit commit together or not at all.
- N4 (T9–T11, lock order): `flow.md` → Lock order. Policy advisory lock (own key, shared or
  exclusive), transfer row `FOR UPDATE`, Warehouses in sorted id order through
  `lockStockWarehouse`, then `postStockEntries`. Every status change is one conditional write
  with `expected_version` (D12). Every write stores its event row with the idempotency fields in
  the same transaction. A race test holds the row lock and starts the second call with `.then()`
  before it waits (L036, L042).
- N5 (T13): `flow.md` → Jobs. Two passes (RM, FG), chunks of at most 500 items, the item parent
  rows locked `FOR UPDATE` before the read, one insert per chunk with `ON CONFLICT DO NOTHING`.
  The processor validates `job.data` and calls one service function (J06). The queue name goes
  into `QUEUES`; the repeatable job has a fixed `jobId` and `tz: "Asia/Jakarta"`.
- N6 (T14): a read-only use of other modules in a test file under
  `apps/api/src/test/warehouse/transfer/`. If a cross-module read fails against the design, stop
  and report it; do not edit `inventory` or `forecast` (flow §5 blocker: change of scope).
- N7 (T5): AC and BR coverage. Draft AC1–AC3, AC6, AC10 (draft part) → T9. Schema AC5
  and AB7 → T4 and T12. Policy AC39 → T10, AC27 → T11 (the lock race), AC28 → T12. Send
  approval and posting AC4, AC7–AC9, AC10 (request-send part), AC11–AC25, AC31, AC36, AC38 → T11. Routes AC26, AC29, AC30 → T12 and T21. Carry AC37 → T13. Cross-module AC32, AC33, AC40 → T14. Entry and list AC34 → T19, AC35 →
  T18 and T9. Abuse cases AB1–AB9 → T9–T12. BR1–BR27 follow their ACs; BR20 → T12; BR22 → T12, T21; BR26 → T18, T19.
- N8 (T22): a new frontend feature folder has no backend route file until the `be` track
  merges. The `fe` track runs `bun run check:parity`; `bun scripts/check-parity.ts --strict` runs
  at O7 after the merge (L135).
- N10 (T9, D09 and T09): the repo has no statement-count helper ("T09 helper missing"). The
  `be` executor reviews `list` (one grouped query for the counts), `detail`, and `item-options`
  (one batched stock read for the page of items) by hand, and records the query count of each in
  its report.
- N11 (T18, T20, T21, route registry): the router type-checks every link against
  `routeTree.gen.ts` (`apps/web/src/router.tsx:51-55`), and the screens link to each other. T18
  creates all six route files with their real guard, `validateSearch`, and loader, and generates
  the route tree once. Five of them render an empty shell component until T20 and T21 put the
  real screen in. T20 and T21 change the route tree only when a param or a search schema changes.
- N9 (FE, entry on Detail Gudang): `apps/web/src/features/warehouse/components/detail.tsx` renders
  the section component of `features/warehouse/transfer/`. Both folders belong to the `fe` track.
  Draft PR #391 (`feature/warehouse-access-scope`) also edits this file, `warehouse.service.ts`,
  `warehouse.route.ts`, `sidebar.config.ts`, and `permissions.ts`. User decision 2026-11-21: this
  branch goes first; PR #391 rebases on it.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` (Main executor) | `feature/warehouse-transfer` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/prisma/seed-data/rbac.ts`, `packages/shared/src/warehouse/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/`, `packages/shared/src/index.ts`, `apps/web/src/features/warehouse/warehouse.constants.ts` (the enum label only, L115) | `apps/api/src/`, every other path of `apps/web/` |
| be | `claude:sonnet` | `feature/warehouse-transfer-be` | `apps/api/src/modules/application/warehouse/`, `apps/api/src/modules/integration/warehouse/`, `apps/api/src/test/warehouse/`, `apps/api/src/test/integration/` (Warehouse and OpenAPI tests), `apps/api/src/test/setup.ts`, `apps/api/src/test/setup.reset.test.ts`, `apps/api/src/test/fixtures/`, `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`, `packages/shared/src/integration/warehouse/`, `docs/reviews/2026-11-21-warehouse-transfer-be-security.md`; after the lock also the contract paths | `apps/web/`, `apps/api/src/modules/application/inventory/`, `apps/api/src/modules/application/forecast/`, `apps/api/src/lib/stock-ledger.ts` |
| fe | `codex:gpt-6-luna` | `feature/warehouse-transfer-fe` | `apps/web/src/features/warehouse/`, `apps/web/src/app/(application)/warehouse/`, `apps/web/src/app/(application)/system-settings.tsx`, `apps/web/src/test/warehouse/`, `apps/web/src/test/rbac/`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/shared/permissions.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/layout/`, `apps/web/src/routeTree.gen.ts`, `docs/reviews/2026-11-21-warehouse-transfer-fe-security.md` | `apps/api/`, `packages/`, `apps/web/src/features/inventory/`, `apps/web/src/features/purchase/` |
| docs | orchestrator (`claude:claude-fable-5-2`) | `feature/warehouse-transfer`, after the tracks merge | `docs/modules/warehouse/transfer/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/architecture/`, `docs/product-context.md`, the Postman collection, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session as `QA` (solo) | `feature/warehouse-transfer`, after the records commit | `docs/qa/2026-11-21-warehouse-transfer.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

Files of flow §6.3 and their one owner: `schema.prisma`, `migrations/`, `seed-data/rbac.ts`,
`enums.ts`, `packages/shared/src/rbac/`, `packages/shared/src/index.ts` → contract, then `be`.
`setup.ts`, `queue.ts`, `worker.ts` → `be`; `rpc.ts` does not change. `sidebar.config.ts`,
`shared/permissions.ts`, `permission-scopes.ts`, `routeTree.gen.ts` → `fe`.
`docs/prd/README.md` → orchestrator. This plan mounts the transfer route in
`warehouse/warehouse.route.ts`, so `app.routes.ts` does not change.

## Execution Context

- Migration names: renamed on 2026-11-22 after the merge of origin/main (PO tracking, `20261122020000_prqc_reject_replace_source` and earlier) so that every transfer migration runs after main's: `20261122150000_stock_transfer_enum_values` … `20261122150400_stock_transfer_decider_checks`. Review records and ledger rows before this note keep the old names.
- Execution mode: `1` (Full execution; user, start bundle approved 2026-11-21)
- Transport: `orca`
- Orchestrator: `claude:claude-fable-5-2` (this session)
- Doc author: `claude:claude-fable-5-2`
- Doc reviewer: `agy:gemini-4-neon-high`, effort high (always `cli`, read-only: `--mode plan --sandbox`)
- Main executor (contract, or the only track; solo: may also run `be`): `claude:sonnet` (user, 2026-11-21)
- Parallel executors (one per other track): `be = claude:sonnet; fe = codex:gpt-6-luna` (user, 2026-11-21). Under `orca` the Codex worker needs no sandbox flag: the O3 probe committed in a linked worktree (ledger)
- Code reviewer: `agy:gemini-4-neon-high`
- Review cap: 5 per stage (Full)
- Finish: push + PR + CI check (user, 2026-11-22 02:49 WIB: "kerjakan sampai selesai dan pr tanpa konfirmasi apapun ke saya"; replaces `stop before push`). Merge stays with the user
- GitHub tracking: no
- Team mode: solo
- Positions: `SA=solo; ARC=solo; BE=solo; FE=solo; QA=solo`
- QA report: `docs/qa/2026-11-21-warehouse-transfer.md` (black box AC1–AC40, white box BR1–BR27)
- Contract SHA: `cf0fa53d3`
- Fork SHA (track worktrees start here): `cf0fa53d3`
- Base commit: `ca88a01de` (approval commit)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):
  - contract: `flamboyan_whtransfer_contract`, `flamboyan_whtransfer_contract_test`, REDIS_DB dev 6 / test 4, worktree `feature/warehouse-transfer` (this checkout)
  - be: `flamboyan_whtransfer_be`, `flamboyan_whtransfer_be_test`, REDIS_DB dev 8 / test 5, API port 3000 only for a browser check
  - fe: no database, no Redis (Vitest only); Vite 3001 only for a browser check
  - All on the local Postgres `127.0.0.1:5432`. The main checkout `.env` points at a remote host (`db.prisma.io`); no track copies that URL

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| launch | roster | claude:claude-fable-5-2 | `1d77d8fc0` → – | Transport `orca` (Orca 1.4.268); CLIs: claude 2.1.329, codex 0.170.0, agy 1.5.12, opencode 2.1.4 | 0 | Roster answers 2026-11-21 (`Execution Context`) |
| self-review SA | – | claude:claude-fable-5-2 | `ef8330d4a` → `42d024586` | `feature-discovery` Definition of Ready; `feature-design` step 6 part A | PASS | Module README `## Ready`: every BR has an AC; negative cases AC2, AC3, AC5, AC7, AC9, AC14, AC15, AC18, AC23, AC28; every screen element names its source |
| launch | reviewer probe | agy:gemini-4-neon-high | `6af1e3224` | Reviewer probe spec (`transports.md` §4) in a detached scratch worktree, AGY 1.5.12, `--mode plan --sandbox` | pass | `write_file` auto-denied, the run stopped there, no file left |
| review-DESIGN | r1 | agy:gemini-4-neon-high | `6f468f66e` | `agy --mode plan --sandbox --model gemini-4-neon-high --print <spec>` | REVISE, `6f468f66e`, 9 open | `docs/reviews/2026-11-21-warehouse-transfer-design-r1.md` |
| review-DESIGN | r2 | agy:gemini-4-neon-high | `8f01ce3be` | same, delta `6f468f66e..8f01ce3be` | REVISE, `8f01ce3be`, 4 open | `docs/reviews/2026-11-21-warehouse-transfer-design-r2.md` |
| review-DESIGN | r3 | agy:gemini-4-neon-high | `689ea0026` | same, delta `8f01ce3be..689ea0026` | REVISE, `689ea0026`, 1 open | `docs/reviews/2026-11-21-warehouse-transfer-design-r3.md` |
| review-DESIGN | r4 | agy:gemini-4-neon-high | `b81105d39` | same, delta `689ea0026..b81105d39` | APPROVED, `b81105d39`, 0 open | `docs/reviews/2026-11-21-warehouse-transfer-design-r4.md` |
| review-PLAN | r1 | agy:gemini-4-neon-high | `452f90743` | `agy --mode plan --sandbox --model gemini-4-neon-high --print <spec>` | REVISE, `452f90743`, 8 open | `docs/reviews/2026-11-21-warehouse-transfer-plan-r1.md` |
| review-PLAN | r2 | agy:gemini-4-neon-high | `6e2f6741b` | same, delta `452f90743..6e2f6741b` | REVISE, `6e2f6741b`, 2 open | `docs/reviews/2026-11-21-warehouse-transfer-plan-r2.md` |
| review-PLAN | r3 | agy:gemini-4-neon-high | `68eafd20b` | same, delta `6e2f6741b..68eafd20b` | APPROVED, `68eafd20b`, 0 open | `docs/reviews/2026-11-21-warehouse-transfer-plan-r3.md` |
| review-DESIGN | r5 | agy:gemini-4-neon-high | `fe6469222` | same, delta `b81105d39..fe6469222` | REVISE, `fe6469222`, 1 open | `docs/reviews/2026-11-21-warehouse-transfer-design-r5.md` |
| review-PLAN | r4 | agy:gemini-4-neon-high | `fe6469222` | same, delta `68eafd20b..fe6469222` | REVISE, `fe6469222`, 3 open | `docs/reviews/2026-11-21-warehouse-transfer-plan-r4.md` |
| review-DESIGN | r6 (fix-only) | agy:gemini-4-neon-high | `e735cd014` | same, delta `fe6469222..e735cd014` | APPROVED, `e735cd014`, 0 open | `docs/reviews/2026-11-21-warehouse-transfer-design-r6.md` |
| review-PLAN | r5 | agy:gemini-4-neon-high | `e735cd014` | same, delta `fe6469222..e735cd014` | APPROVED, `e735cd014`, 0 open | `docs/reviews/2026-11-21-warehouse-transfer-plan-r5.md` |
| self-review ARC | – | claude:claude-opus-5-5 | `a30f1ac2f` | `feature-plan` checklist | PASS | Every task has Owner, REQUIRED SKILL, Rules, Verification; one owner per §6.3 file; no track writes `inventory`; N7 maps AC1–AC40, BR1–BR27, AB1–AB9; every `api.md` endpoint has a `ui.md` consumer |
| approval | start bundle | user | `a30f1ac2f` | Start bundle: module docs and plan approved, mode 1 | ya | User message 2026-11-21 20:55 WIB |
| launch | O3 probe | claude:sonnet | `ca88a01de` → `c51572bb2` (throwaway `probe/whtransfer-claude`) | Orca 1.4.268 `worker-start --agent claude --model sonnet`, worker probe spec (`transports.md` §4), Claude 2.1.329 | pass | Both commits verified with `git log`; `bun --version` 1.3.14, `pg_isready`, `redis-cli ping` reachable; no file left; worktree removed |
| launch | O3 probe | codex:gpt-6-luna | `ca88a01de` | Orca `worker-start --agent codex --model gpt-6-luna`, Codex 0.170.0 | fail | `start_failed: agent_readiness: Agent startup blocked: agent-hooks-review-prompt` (the user's global Codex hooks); dispatch released |
| launch | O3 probe retry | codex:gpt-6-luna | `ca88a01de` → `84d1d6c77` (throwaway `probe/whtransfer-codex`) | `worker-start --task task_f47b174860b2 --retry-of ctx_0177452fbfcb`; the user approved the Codex hooks review | pass | Both commits verified with `git log`; Postgres and Redis reachable; no file left; no sandbox flag needed; worktree removed |
| launch | O3 env | claude:claude-opus-5-5 | `ca88a01de` | `createdb` x4; `apps/api/.env` and `.env.test` on the contract databases; `prisma migrate deploy` on both; `redis-cli -n 4,5,6,8 dbsize` = 0 | 0 | Environment per track above |
| launch | T4 phase A | claude:sonnet | `ca88a01de` | Orca run `run_46d23c3b238b`, dispatch `ctx_fcb1f1c82249`, spec `/private/tmp/warehouse-transfer/t4a-spec.md` | checkpoint | `schema.prisma` valid, `prisma generate` 0; no `worker_done` sent (Orca escalation `stopReason=finished`); report read with `worker-read` |
| task | T4 migration | claude:claude-opus-5-5 | – | `env DATABASE_URL=<contract dev db> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`, split into `20261122150000_stock_transfer_enum_values` and `20261122150100_stock_transfers` (a new enum value cannot be used in its own transaction) | 0 | No `DROP`; orchestrator decision: `warehouses_in_transit_type_check` is one-way (`IN_TRANSIT` → empty type) because legacy rows may have an empty type; `data.md` fix in T25 |
| task | T4 | claude:sonnet | `ca88a01de` → `cf0fa53d3` | phase B continuation (`/private/tmp/warehouse-transfer/t4b-spec.md`): SQL review and 24 named CHECKs, system Warehouse and policy rows, shared contract, permission keys with levels and prerequisites | succeeded | Orchestrator rerun on `cf0fa53d3`: `bun run --cwd packages/shared gate` 1647 pass, exit 0; `bun run test:migration` 275 pass, 3 skip, 0 fail, exit 0; `bun run check:parity` 0 error, exit 0; `turbo run typecheck --filter=@erp/api --filter=@erp/web` 3/3, exit 0; DB rows checked with `psql`. Approved caller fixes (L115, L148): one expected value each in `stock-condition.schema.test.ts:41` and `stock-condition.migration.test.ts:184` |
| launch | O5 worktrees | claude:claude-opus-5-5 | `cf0fa53d3` | `git worktree add` `ERP-FLAMBOYAN-whtransfer-be` (`feature/warehouse-transfer-be`) and `ERP-FLAMBOYAN-whtransfer-fe` (`feature/warehouse-transfer-fe`); `bun install --frozen-lockfile` both; be `.env` on `flamboyan_whtransfer_be` (REDIS_DB 8), `.env.test` on `flamboyan_whtransfer_be_test` (REDIS_DB 5); `migrate deploy` both; `prisma generate` and `bun run --cwd apps/api build` in both worktrees | 0 | `dist/rpc.d.ts` present in both; the fe worktree has no `apps/api/.env` |
| launch | T7–T15 | claude:sonnet | `cf0fa53d3` | Orca `worker-start --agent claude --model sonnet`, dispatch `ctx_669ef91a0de5`, spec `/private/tmp/warehouse-transfer/be-spec.md` | checkpoint | Stopped twice outside the work: an API error when the laptop slept (resumed with `send`), and Claude Code killed its gate on low memory (8 GB; heavy checks then run one track at a time) |
| task | T7–T14 | claude:sonnet | `cf0fa53d3` → `44eee34f7` | Per-task Verification of the plan | 0 (worker report) | T7 `82e4e6d74`, T8 `0ce640df4`, T9 `d1b8f53cb`, T10 `e4cccc25b`, T11 `c0b11e80a`, T12 `9eb674eab`, T13 `c36605d08`, T14 `44eee34f7`. Approved caller fix (L148): one `SETTINGS_ROUTES` entry in `apps/api/src/test/middleware/forbid-act-as.routes.test.ts` |
| security | T15 | claude:sonnet | `44eee34f7` → `da214a52b` | `backend-security-review` on `cf0fa53d3..HEAD` | 1 high, 8 medium/low | `docs/reviews/2026-11-21-warehouse-transfer-be-security.md`. Dispositions: F1 accepted (act-as BR7 already refuses approval and signature-slot writes during act-as: `forbidActAs` on every transfer write route); F2 accepted (S11 first result: migration `20261122150200_stock_transfer_event_response`); F3, F4, F6, F8 accepted; F5, F7 risk accepted (bounded search; duplicate carry work only); F9 approved earlier |
| task | T15 fixes | claude:sonnet | `da214a52b` → `b24981b26` | Continuation (`/private/tmp/warehouse-transfer/be-cont.md`) | checkpoint | F1 `3534050d2`, F4 F8 `71479ae56`, F6 `189ee15e4` (through `bufferedNeedProduceSql`: the scope function returns ids only), F3 `e1d3833cb` (three guard-removal runs failed as expected), evidence `b24981b26`; F2 schema edit, then checkpoint |
| task | T15 F2 migration | claude:claude-opus-5-5 | `b24981b26` | `env DATABASE_URL=<be dev db> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` | 0 | `20261122150200_stock_transfer_event_response`: two `ADD COLUMN "response" JSONB`, nothing else |
| launch | T17–T23 | codex:gpt-6-luna | `cf0fa53d3` | Orca `worker-start --agent codex --model gpt-6-luna`, dispatch `ctx_db79fe875807`, spec `/private/tmp/warehouse-transfer/fe-spec.md` | checkpoint | Orca starts Codex with `--dangerously-bypass-approvals-and-sandbox` (seen in the process list): the worker runs without the Codex sandbox, bounded by its worktree and spec |
| task | T17–T22 | codex:gpt-6-luna | `cf0fa53d3` → `177603459` | Per-task Verification of the plan | 0 (worker report) | T17 `95599e12b`, T18 `fad408937`, T19 `8e61e6a81`, T20 `2e9083ef2`, T21 `12a678be2` + `0c47aff4f`, T22 `177603459` |
| security | T23 | codex:gpt-6-luna | `177603459` → `e67fac550` | `frontend-security-review` | 4 findings | `docs/reviews/2026-11-21-warehouse-transfer-fe-security.md`. F1–F3 accepted; F4 (backend `requirePerm`) deferred to O7 |
| task | T23 fixes | codex:gpt-6-luna | `e67fac550` → `eda2de624` | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `test:ui src/test/warehouse`; `verify-greps --include-ui`; `check:parity` | 0 | Gate: 3036 logic tests, typecheck, arch; UI 30 tests; parity 0 error (2 expected orphan warnings until the be merge). The earlier gate failure (2 timeouts in `po.service.test.ts` and `rm import.service.test.ts`, 22 `Failed to start forks worker`) ran while the BE gate ran: memory pressure, not a defect; report `/private/tmp/warehouse-transfer/fe-final.md` |
| review-O6 | T17 | claude:claude-opus-5-5 | `eda2de624` | Read the fe test files | 1 finding | O6-1: `transfer.service.test.ts` covers 3 of the service calls; T17 Verification requires the exact call per endpoint. Fix dispatched to the fe owner |
| task | T17 fix O6-1 | codex:gpt-6-luna | `eda2de624` → `ea5440590` | `test:logic` transfer and policy service tests | 0 | Exact call per service function; RED on a wrong path |
| review-CODE-fe | r1 | agy:gemini-4-neon-high | `ea5440590` | 5 slices, `agy --mode plan --sandbox` | REVISE, `ea5440590`, ~20 high | `docs/reviews/2026-11-22-warehouse-transfer-code-fe-r1.md`; all accepted |
| review-CODE-be | r1 | agy:gemini-4-neon-high | `ac023b422` | 5 slices | REVISE, `ac023b422`, 3 high 13 medium | `docs/reviews/2026-11-22-warehouse-transfer-code-be-r1.md`; all accepted; migration `20261122150300_stock_transfer_loss_decider_check` by the orchestrator (B1-F2, data.md) |
| task | be r1 fixes | claude:sonnet | `ac023b422` → `30be4568d` | API gate; warehouse, integration, middleware, shared tests; build; parity | 0 | 355 / 337 / 209 / 1649 pass |
| review-CODE-be | r2 | agy:gemini-4-neon-high | `30be4568d` | delta `ac023b422..30be4568d` | APPROVED, `30be4568d`, 0 open | `docs/reviews/2026-11-22-warehouse-transfer-code-be-r2.md`; 2 low accepted |
| cleanup | – | claude:claude-opus-5-5 | – | `kill 23151` (orphan vitest of the fe worktree, ppid 1, 1.8 GB, 45 min after its worker settled) | 0 | Stopped before the be gate ran |
| task | fe r1 fixes | codex:gpt-6-luna | `ea5440590` → `e51a47ea0` | web gate; `test:ui src/test/warehouse`; verify-greps; parity | 0 | 3076 logic, 70 UI |
| review-CODE-fe | r2 | agy:gemini-4-neon-high | `e51a47ea0` | 5 slices, delta | REVISE, `e51a47ea0`, 4 high | `docs/reviews/2026-11-22-warehouse-transfer-code-fe-r2.md`; all accepted |
| launch | fe r2 fixes | codex:gpt-6-luna | `e51a47ea0` | Orca `send` reopened the worker as a new Codex session: `agent-hooks-review-prompt` twice; the user approved the Codex hooks; retry `ctx_b90f435d0b34` | started | A Claude opus probe ran meanwhile (pass) and was stopped at the user's request ("gunakan codex lagi") |
| task | fe r2 fixes | codex:gpt-6-luna | `e51a47ea0` → `51451b390` | web gate; UI; greps; parity | 0 | 3078 logic, 80 UI |
| review-O6 | fe r2 fixes | claude:claude-opus-5-5 | `51451b390` | Read the files outside the track ownership | 1 high | O6-2: `lib/utils/error.ts` changed `handleApiFormError` for about 15 callers in qc, purchase, prodev, inventory, integration-client; rejected and reverted. `dialog.confirm.tsx` `cancelLabel` (additive) accepted as an ownership exception |
| task | fix O6-2 | codex:gpt-6-luna | `51451b390` → `a894e39b8` | logic, UI, web gate | 0 | `error.ts` equals `e51a47ea0`; the dialog maps paths locally |
| merge | be → feature | claude:claude-opus-5-5 | `bc45f2760` → `effb0b6e2` | `git merge --no-ff --no-edit feature/warehouse-transfer-be` | 0 | No conflict; feature worktree databases migrated to the be migrations |

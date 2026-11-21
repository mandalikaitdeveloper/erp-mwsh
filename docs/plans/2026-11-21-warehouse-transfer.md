# Plan: warehouse-transfer

Date: 2026-11-21 · Branch: `feature/warehouse-transfer` (flow §2.0) · Tier: Full
Modules: [warehouse/transfer](../modules/warehouse/transfer/README.md)

## Change brief

Release 1 of the stock transfer between two Warehouses. One document moves RM or FG stock
through the steps draft, approval, packing list, prepare, send, receive with a check, and the
outcome of a difference (`README.md` → Business rules BR1–BR27, `flow.md`). Stock in transit
sits in one system Warehouse "Dalam Perjalanan" ([ADR 0009](../architecture/0009-in-transit-warehouse.md)).
Two approval switches live in Pengaturan System. The entry is Detail Gudang and the menu
"Transfer Stok" (`ui.md`). The API has 23 endpoints and 8 new permission keys (`api.md`). The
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
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_stock_transfers/migration.sql`, `apps/api/prisma/seed-data/rbac.ts`, `packages/shared/src/warehouse/transfer/transfer.schema.ts`, `packages/shared/src/warehouse/transfer/transfer.schema.test.ts`, `packages/shared/src/warehouse/transfer/policy/policy.schema.ts`, `packages/shared/src/warehouse/transfer/policy/policy.schema.test.ts`, `packages/shared/src/warehouse/warehouse.schema.ts`, `packages/shared/src/warehouse/warehouse.stock-role.schema.test.ts`, `packages/shared/src/integration/warehouse/warehouse.schema.ts`, `packages/shared/src/integration/warehouse/warehouse.schema.test.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/index.ts`, `apps/web/src/features/warehouse/warehouse.constants.ts` | `backend-database`, `backend-module`, `backend-auth` | D01, D06, D07, D11, D13, G12, H01, H06, H07, S01, S12 | One contract-lock commit (L111). Two phases (`orchestrator` O4): schema edit, then `migrate diff` or `migrate dev --create-only` by the main session, then SQL review (no unintended `DROP`; see N1). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; the same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `cd packages/shared && bun test src/warehouse src/integration/warehouse` (new schema tests fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint of `api.md` has a consumer in `ui.md`; every BR and AC maps to a task (N7) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in `Execution Context`; PRD row `contract-locked`; next BE (solo) and FE (solo) | T4, T5 |
| T7 | be | BE | tests | `apps/api/src/test/setup.ts`, `apps/api/src/test/fixtures/` (system Warehouse helper), `apps/api/src/test/setup.reset.test.ts` | `backend-testing`, `backend-database` | T04, T06, D13 | `bun run --cwd apps/api test src/test/setup.reset.test.ts` (a new case fails first: the system Warehouse exists after `resetDatabase()`); `bun run --cwd apps/api test src/test/warehouse` stays green (N2) | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/warehouse.service.ts`, `apps/api/src/modules/application/warehouse/warehouse.schema.ts`, `apps/api/src/modules/integration/warehouse/warehouse.service.ts`, `apps/api/src/test/warehouse/warehouse.service.test.ts`, `apps/api/src/test/warehouse/warehouse.routes.test.ts`, `apps/api/src/test/integration/` (Warehouse list and detail tests, OpenAPI test) | `backend-endpoint`, `backend-database`, `backend-testing` | D12, D13, D14, H04, H06, S13, S24, T01, T02, T07 | `bun run --cwd apps/api test src/test/warehouse src/test/integration` (fail first: list and detail hide the system row; update, delete, restore, and clean refuse it; `IN_TRANSIT` refused on create and update; reserved slugs; the `stock_role` filter; the OpenAPI enum unchanged). Guards that read `stock_transfers` (archive, role, type, clean) use fixture rows inserted through Prisma (N3) | T7 |
| T9 | be | BE | module scaffold | `apps/api/src/modules/application/warehouse/transfer/transfer.schema.ts`, `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts`, `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts`, `apps/api/src/test/warehouse/transfer/transfer.draft.service.test.ts` | `backend-module`, `backend-database`, `backend-auth`, `backend-testing` | A01, A04, A05, D03, D09, D10, D12, D14, E01, E03, S10, S11, S14, T01, T07, T08 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.draft.service.test.ts` (fails first). Covers create, edit, submit, approve, reject, cancel, list, detail, the two option reads, the number issuer, the event and idempotency record, the Warehouse `FOR SHARE` lock, and the draft actor rule: AC1–AC11, AC35, AC38, AB5, AB7, AB8 (draft part) | T8 |
| T10 | be | BE | service | `apps/api/src/modules/application/warehouse/transfer/policy/policy.service.ts`, `apps/api/src/modules/application/warehouse/transfer/policy/policy.schema.ts`, `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts`, `apps/api/src/test/warehouse/transfer/transfer.policy.service.test.ts` | `backend-database`, `backend-auth`, `backend-testing` | D12, D14, S11, S14, S17, T01, T07, T08 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.policy.service.test.ts` (fails first): both switches on after the migration, reason required, stale revision 409, the shared and exclusive policy lock against a parallel submit (L036, L042): AC27, AC39, AB9 | T9 |
| T11 | be | BE | service | `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts`, `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts`, `apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts` | `backend-database`, `backend-auth`, `backend-testing` | D03, D08, D12, D13, D14, S10, S11, S12, S13, S14, T01, T07, T08, T11 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.posting.service.test.ts` (fails first). Covers prepare, send, receipt check, receipt approval and reject, return, loss, cancel of an outcome, completion, and the counters: AC12–AC25, AC31, AC36, AB1–AB3, AB5, AB6, AB8. Parallel and held-lock races for send, receive, and the outcomes (N4) | T10 |
| T12 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/transfer/transfer.controller.ts`, `apps/api/src/modules/application/warehouse/transfer/transfer.route.ts`, `apps/api/src/modules/application/warehouse/transfer/policy/policy.controller.ts`, `apps/api/src/modules/application/warehouse/transfer/policy/policy.route.ts`, `apps/api/src/modules/application/warehouse/warehouse.route.ts`, `apps/api/src/rpc.ts`, `apps/api/src/test/warehouse/transfer/transfer.routes.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.policy.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing`, `print-report` | A01, H02, H03, H04, H05, S01, S02, S14, S22, T02, T08 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.routes.test.ts src/test/warehouse/transfer/transfer.policy.routes.test.ts` (401 and 403 fail first): every endpoint of `api.md`, "any transfer key" on the detail and the Warehouse options, `forbidActAs` on the policy change, the print data per kind and step, the response parsed with the shared schema, the activity log: AC26, AC28–AC30, AB4. Then `bun run --cwd apps/api build` and `bun run --cwd apps/api typecheck:heap` | T11 |
| T13 | be | BE | jobs | `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`, `apps/api/src/modules/application/warehouse/transfer/carry/carry.service.ts`, `apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.queue.ts`, `apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.worker.ts`, `apps/api/src/test/warehouse/transfer/transfer.carry.service.test.ts` | `backend-jobs`, `backend-database`, `backend-testing` | C05, D03, D09, D14, J01, J03, J06, J07, J09, T07 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.carry.service.test.ts` (fails first): the carry writes the month row with no movement, a second run changes nothing, a balance of 0 gets no row, and a held parent lock makes the carry wait for a posting (N5): AC37 | T11 |
| T14 | be | BE | tests | `apps/api/src/test/warehouse/transfer/transfer.cross-module.test.ts` | `backend-testing` | T04, T06, T11 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.cross-module.test.ts`: the RM Recommendation stock reader counts the stock in transit (AC32); the Stok RM list shows the location "Dalam Perjalanan" and the totals of AC33 and AC40; a manual adjust, an FG reject, and a stock import cannot name the system Warehouse. The test calls the existing services; it changes no `inventory` or `forecast` file (N6) | T12, T13 |
| T15 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck:heap` green; `docs/reviews/2026-11-21-warehouse-transfer-be-security.md`; ledger row `self-review BE` | T14 |
| T16 | be | BE | hand-off | – | none (hand-off) | – | Track `feature/warehouse-transfer-be` settled; CODE track review `APPROVED`; merged into `feature/warehouse-transfer`; next ARC (solo) | T15 |
| T17 | fe | FE | api-client | `apps/web/src/features/warehouse/transfer/transfer.service.ts`, `apps/web/src/features/warehouse/transfer/transfer.queries.ts`, `apps/web/src/features/warehouse/transfer/use.transfer.ts`, `apps/web/src/features/warehouse/transfer/transfer.labels.ts`, `apps/web/src/shared/permissions.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/warehouse/transfer/transfer.service.test.ts`, `apps/web/src/test/warehouse/transfer/use.transfer.test.tsx` | `frontend-api-client`, `frontend-auth`, `frontend-testing` | FA02, FA04, FA09, FD02, FD03, FD05, FD10, FS09, FS10, FT02, FT09, FU07, FQ01, FQ03 | `bun run --cwd apps/web test:logic src/test/warehouse/transfer` (fails first): the exact call per endpoint, one idempotency key per action open, invalidation after each mutation; `bun run --cwd apps/web test:logic src/test/rbac` (the scope of each new key) | T6 |
| T18 | fe | FE | route | `apps/web/src/app/(application)/warehouse/transfer/index.tsx`, `apps/web/src/app/(application)/warehouse/transfer/new.tsx`, `apps/web/src/app/(application)/warehouse/transfer/$slug/index.tsx`, `apps/web/src/app/(application)/warehouse/transfer/$slug/edit.tsx`, `apps/web/src/app/(application)/warehouse/transfer/$slug/prepare.tsx`, `apps/web/src/app/(application)/warehouse/transfer/$slug/receive.tsx`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/warehouse/transfer/transfer.routes.test.ts` | `frontend-route`, `frontend-auth`, `frontend-testing` | FD04, FD07, FS01, FS11, FA01, FQ01 | `bun run --cwd apps/web test:logic src/test/warehouse/transfer` (fails first): the guard per route with the keys of `ui.md` → Screens, the list state in the URL with `status_group` (the TableState hook lives in `use.transfer.ts`, FA09); `bun run --cwd apps/web typecheck:heap` | T17 |
| T19 | fe | FE | ui | `apps/web/src/features/warehouse/transfer/components/transfer-list.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-list-table.tsx`, `apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx`, `apps/web/src/features/warehouse/components/detail.tsx`, `apps/web/src/test/warehouse/transfer/components/transfer-list.test.tsx`, `apps/web/src/test/warehouse/components/` (Detail Gudang section test) | `frontend-design`, `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-F01, DS-G02, DS-G03, DS-G06, FU01, FU02, FU04, FU06, FU08, FU10, FA03, FQ02 | `bun run --cwd apps/web test:ui src/test/warehouse` (fails first): tabs with counts, the four empty texts, the section on Detail Gudang only for a `STANDARD` Warehouse, "Buat Transfer Stok" only with the write key: AC34, AC35 | T18 |
| T20 | fe | FE | form | `apps/web/src/features/warehouse/transfer/transfer-form.schema.ts`, `apps/web/src/features/warehouse/transfer/components/transfer-form.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-receive.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-resolution-dialog.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-decision-dialog.tsx`, `apps/web/src/test/warehouse/transfer/transfer-form.schema.test.ts`, `apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-F04, DS-B01, DS-M01, DS-O01, FF01, FF02, FF03, FF04, FF06, FF07, FF08, FS10, FQ01, FQ02 | `bun run --cwd apps/web test:logic src/test/warehouse/transfer/transfer-form.schema.test.ts` (fails first: the converters, FG whole numbers, the limits per line); `bun run --cwd apps/web test:ui src/test/warehouse/transfer/components/transfer-form.test.tsx` (server errors on the fields, the free difference as the limit, submit state) | T19 |
| T21 | fe | FE | ui | `apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx`, `apps/web/src/features/warehouse/transfer/transfer-print.ts`, `apps/web/src/test/warehouse/transfer/transfer-print.test.ts`, `apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-auth`, `print-report`, `frontend-testing` | DS-B01, DS-B02, DS-M02, DS-M03, FS03, FU04, FU08, FU10, FA08, FQ01, FQ02 | `bun run --cwd apps/web test:logic src/test/warehouse/transfer/transfer-print.test.ts` (fails first: the four printouts, escaped values); `bun run --cwd apps/web test:ui src/test/warehouse/transfer/components/transfer-detail.test.tsx` (the action per status and key, hidden when not allowed, the print menu per step): AC29, AC30 | T20 |
| T22 | fe | FE | ui | `apps/web/src/features/warehouse/transfer/policy/components/policy-card.tsx`, `apps/web/src/features/warehouse/transfer/policy/policy.service.ts`, `apps/web/src/features/warehouse/transfer/policy/policy.queries.ts`, `apps/web/src/features/warehouse/transfer/policy/use.policy.ts`, `apps/web/src/app/(application)/system-settings.tsx`, `apps/web/src/features/warehouse/components/warehouse-form-dialog.tsx`, `apps/web/src/test/warehouse/transfer/policy/policy.service.test.ts`, `apps/web/src/test/warehouse/transfer/policy/components/policy-card.test.tsx` | `frontend-api-client`, `frontend-forms`, `frontend-ui`, `frontend-testing` | FA02, FD05, FF06, FS10, FU01, FU08, FQ01, FQ02 | `bun run --cwd apps/web test:logic src/test/warehouse/transfer/policy/policy.service.test.ts` (fails first); `bun run --cwd apps/web test:ui src/test/warehouse/transfer/policy/components/policy-card.test.tsx` (reason required, the stale revision message, the history); the Warehouse form offers no `IN_TRANSIT`; `bun run check:parity` (N8) | T21 |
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
  Warehouse whose slug is `transfer` or `dalam-perjalanan`. A new enum value cannot be used in
  the transaction that adds it: the plan expects two migration folders when Postgres refuses
  the insert (`backend-database`; L072 for the second folder). Before the CHECKs and the system
  row, grep `stock_role`, `warehouses` inserts, and `resetDatabase()` in `apps/api/scripts/`,
  `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/`, and `apps/api/src/test/` (L137).
- N2 (T7): `resetDatabase()` deletes every Warehouse (`apps/api/src/test/setup.ts:107`). It keeps
  the system Warehouse row and the policy row, or writes them again. Existing suites must stay
  green: run `bun run --cwd apps/api test src/test/warehouse src/test/inventory src/test/qc` once
  after the change.
- N3 (T8): the Warehouse guards need `stock_transfers` rows before the transfer service exists.
  The tests insert them with Prisma. The `IN_TRANSIT` rules live in `warehouse.service.ts`; the
  integration list and detail filter the role in their `where`.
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
- N7 (T5): AC and BR coverage. Draft and approval AC1–AC11, AC38 → T9. Policy AC27, AC39 → T10
  (service), AC28 → T12. Posting AC12–AC25, AC31, AC36 → T11. Routes AC26, AC29, AC30 → T12 and
  T21. Carry AC37 → T13. Cross-module AC32, AC33, AC40 → T14. Entry and list AC34, AC35 → T19
  and T9. Abuse cases AB1–AB9 → T9–T12. BR1–BR27 follow their ACs; BR20 → T12; BR26 → T18, T19.
- N8 (T22): a new frontend feature folder has no backend route file until the `be` track
  merges. The `fe` track runs `bun run check:parity`; `bun scripts/check-parity.ts --strict` runs
  at O7 after the merge (L135).
- N9 (FE, entry on Detail Gudang): `apps/web/src/features/warehouse/components/detail.tsx` renders
  the section component of `features/warehouse/transfer/`. Both folders belong to the `fe` track.
  Draft PR #391 (`feature/warehouse-access-scope`) also edits this file; the merge order decides
  who rebases.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` (Main executor) | `feature/warehouse-transfer` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/prisma/seed-data/rbac.ts`, `packages/shared/src/warehouse/`, `packages/shared/src/integration/warehouse/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/index.ts`, `apps/web/src/features/warehouse/warehouse.constants.ts` (the enum label only, L115) | `apps/api/src/`, every other path of `apps/web/` |
| be | `claude:sonnet` | `feature/warehouse-transfer-be` | `apps/api/src/modules/application/warehouse/`, `apps/api/src/modules/integration/warehouse/`, `apps/api/src/test/warehouse/`, `apps/api/src/test/integration/` (Warehouse and OpenAPI tests), `apps/api/src/test/setup.ts`, `apps/api/src/test/setup.reset.test.ts`, `apps/api/src/test/fixtures/`, `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`, `apps/api/src/rpc.ts`; after the lock also the contract paths | `apps/web/`, `apps/api/src/modules/application/inventory/`, `apps/api/src/modules/application/forecast/`, `apps/api/src/lib/stock-ledger.ts` |
| fe | `codex:gpt-6-luna` | `feature/warehouse-transfer-fe` | `apps/web/src/features/warehouse/`, `apps/web/src/app/(application)/warehouse/`, `apps/web/src/app/(application)/system-settings.tsx`, `apps/web/src/test/warehouse/`, `apps/web/src/test/rbac/`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/shared/permissions.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/routeTree.gen.ts` | `apps/api/`, `packages/`, `apps/web/src/features/inventory/`, `apps/web/src/features/purchase/` |
| docs | orchestrator (`claude:claude-fable-5-2`) | `feature/warehouse-transfer`, after the tracks merge | `docs/modules/warehouse/transfer/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/architecture/`, `docs/product-context.md`, the Postman collection, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session as `QA` (solo) | `feature/warehouse-transfer`, after the records commit | `docs/qa/2026-11-21-warehouse-transfer.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

Files of flow §6.3 and their one owner: `schema.prisma`, `migrations/`, `seed-data/rbac.ts`,
`enums.ts`, `permissions.ts`, `packages/shared/src/index.ts` → contract, then `be`.
`setup.ts`, `queue.ts`, `worker.ts`, `rpc.ts` → `be`. `sidebar.config.ts`,
`shared/permissions.ts`, `permission-scopes.ts`, `routeTree.gen.ts` → `fe`.
`docs/prd/README.md` → orchestrator. This plan mounts the transfer route in
`warehouse/warehouse.route.ts`, so `app.routes.ts` does not change.

## Execution Context

- Execution mode: `PENDING`
- Transport: `orca`
- Orchestrator: `claude:claude-fable-5-2` (this session)
- Doc author: `claude:claude-fable-5-2`
- Doc reviewer: `agy:gemini-4-neon-high`, effort high (always `cli`, read-only: `--mode plan --sandbox`)
- Main executor (contract, or the only track; solo: may also run `be`): `claude:sonnet` (user, 2026-11-21)
- Parallel executors (one per other track): `be = claude:sonnet; fe = codex:gpt-6-luna` (user, 2026-11-21). The `fe` executor needs `--dangerously-bypass-approvals-and-sandbox` to commit in a linked worktree (L092, L093): approval `PENDING`, asked in the start bundle
- Code reviewer: `agy:gemini-4-neon-high`
- Review cap: 5 per stage (Full)
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Positions: `SA=solo; ARC=solo; BE=solo; FE=solo; QA=solo`
- QA report: `docs/qa/2026-11-21-warehouse-transfer.md` (black box AC1–AC40, white box BR1–BR27)
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING`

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

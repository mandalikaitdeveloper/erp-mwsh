# Plan: warehouse-transfer-scope-supply

Date: 2026-11-22 · Branch: `feature/warehouse-transfer` (flow §2.0; same branch and PR #399) · Tier: Full
Modules: [warehouse/transfer](../modules/warehouse/transfer/README.md) (revision BR28–BR35),
[warehouse/supply](../modules/warehouse/supply/README.md) (new), cross-reference in
[warehouse/access-scope](../modules/warehouse/access-scope/README.md)

## Change brief

Four changes on the transfer branch, decided by the user on 2026-11-22 (transfer README →
Clarifications → Session 2026-11-22):

- A. Warehouse scope per side of each transfer action (transfer BR28–BR31), the Warehouse access
  prerequisite of every transfer key (BR32), and the Role editor steps (BR33). Replaces BR20.
  Docs: transfer `README.md`, `api.md` → Warehouse scope per endpoint, `flow.md` → Scope and route
  checks, `ui.md` → Revision 2026-11-22.
- B. New master relation "Dipasok dari" between Warehouses ([supply](../modules/warehouse/supply/README.md)
  BR1–BR8), shown and edited in Detail Gudang. A transfer goes only along it (transfer BR34,
  BR35). The relation is independent of the Outlet supply (user clarification).
- C. The slug rename of migration `20261122150100_stock_transfers` gets a collision-free suffix
  and rewrites the matching Role keys (transfer `data.md` → Revision 2026-11-22, A20).
- D. Accepted low risks: the composite foreign key of a return or loss (AB17), B3-F1 (print
  rounding test), be security F7 (carry lock renewal). F5 needs no index: all four search columns
  have a trigram index; a presence test guards them (N9).

Why: after the merge of PR #391, a Role limited to one Warehouse acts on every transfer, and a
transfer can go to any `STANDARD` Warehouse (transfer README → Problem and impact → Revision).

Non-goals: DRP and outlet replenishment (PRD `idea` row "multi-echelon DRP"); a Warehouse to Outlet
shipment document (PRD `idea` row); a priority on the supply relation; a new permission key; any
change of `inventory` or `forecast` files.

Codebase findings: transfer README → Codebase findings → "Revision 2026-11-22 findings", and supply
README → Codebase findings.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). Solo mode:
one developer holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | solo | T1–T3 | Ready recorded 2026-11-22 in both module READMEs; `ui.md` revisions written; SA self-review in the ledger | ARC (solo) |
| ARC | solo | T4–T6, T20–T21 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green. Records: module docs `implemented`, PRD rows, Postman, vocabulary | BE (solo), FE (solo); after T20: QA (solo) |
| BE | solo | T7–T12 | `be` tasks in the ledger, affected tests and API type check green, security evidence file, track merged into `feature/warehouse-transfer` | ARC (solo) for records |
| FE | solo | T13–T19, T26 | `fe` tasks in the ledger, affected tests and web type check green, security evidence file, track merged into `feature/warehouse-transfer` | ARC (solo) for records |
| QA | solo | T22–T25 | CODE branch review `APPROVED`, QA report rerun PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/warehouse/transfer/README.md`, `docs/modules/warehouse/transfer/ui.md`, `docs/modules/warehouse/supply/README.md`, `docs/modules/warehouse/supply/ui.md` | `feature-discovery`, `feature-design`, `frontend-design`, `module-documentation` | – | Ready recorded 2026-11-22 in both READMEs (answers in session); done in the design commit of this plan | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every new BR has an AC (transfer BR28–BR35 → AC26, AC41–AC55; supply BR1–BR8 → AC1–AC15); every rule that refuses has a negative AC; every new `Elements` row names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in the ledger: design commit SHA, next ARC (solo) | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261122150100_stock_transfers/migration.sql` (rename block only), `apps/api/prisma/migrations/20261122150500_warehouse_supplies_resolution_fk/migration.sql`, `apps/api/src/test/setup.ts`, `apps/api/src/test/migration/warehouse-transfer-scope-supply.migration.test.ts`, `packages/shared/src/warehouse/warehouse.schema.ts`, `packages/shared/src/warehouse/warehouse.supply.schema.test.ts`, `packages/shared/src/warehouse/transfer/transfer.schema.ts`, `packages/shared/src/warehouse/transfer/transfer.schema.test.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permission-dependencies.test.ts`, `packages/shared/src/rbac/warehouse-access.ts`, `packages/shared/src/rbac/warehouse-access.test.ts` | `backend-database`, `backend-auth`, `backend-endpoint`, `backend-testing` | D01, D11, D13, D14, H01, H06, H07, S01, S05, T04, T06 | One contract-lock commit (L111). See N1, N8, N9. From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` into the new folder (L085), SQL read for `DROP` (L014); `migrate deploy` and `migrate status` on the contract dev and test databases; `bunx prisma generate`; `bun run test:migration` (the new file fails first: a Warehouse `transfer` with `transfer-1` present keeps two unique slugs; the new slug is `transfer-` plus 8 lowercase hex; a Role that holds both reserved keys gets both rewritten with no duplicate; the system row `dalam-perjalanan` stays unchanged; a return or loss on a line of another transfer is refused, the four trigram indexes exist). Then `cd packages/shared && bun test src/warehouse src/rbac` (fail first: `UpdateWarehouseSchema` with the two relation fields of 0–50 unique slugs, `RequestWarehouseSchema` without them, the response fields, the options query with `purpose` and the `source_warehouse` rule, `warehouse:read` in the prerequisites of each transfer key, the list of keys that need Warehouse access, the scope helper); `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint change of both `api.md` files has a consumer in a `ui.md`; every BR and AC maps to a task (N7) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in `Execution Context`; PRD rows `contract-locked`; next BE (solo) and FE (solo) | T4, T5 |
| T7 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/warehouse.service.ts`, `apps/api/src/modules/application/warehouse/warehouse.controller.ts`, `apps/api/src/modules/application/warehouse/warehouse.route.ts` (PUT validates `UpdateWarehouseSchema`), `apps/api/src/modules/application/warehouse/warehouse.schema.ts` (re-export), `apps/api/src/test/warehouse/warehouse.supply.service.test.ts`, `apps/api/src/test/warehouse/warehouse.supply.routes.test.ts`, `apps/api/src/test/warehouse/warehouse.service.test.ts`, `apps/api/src/test/warehouse/warehouse.routes.test.ts` | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | D03, D09, D11, D12, D14, E01, E03, H04, S01, S02, S05, T01, T02, T07, T11 | `bun run --cwd apps/api test src/test/warehouse/warehouse.supply.service.test.ts src/test/warehouse/warehouse.supply.routes.test.ts` (fail first): supply AC1–AC7, AC10–AC15, AB1, AB2, AB4, AB6; the combined requests of supply `flow.md` → Relation save: a role or type change with a relation field checks BR2 against the next state (AC11), BR6 counts the relations that remain after the request (AC12), a trashed Warehouse with a relation field answers 400, and a create body with the fields makes no relation (AC13); a type change that removes a type is refused with 409 when a remaining partner then shares no type, with no relation field, and with the other side replaced (AC14), and two parallel narrowing updates on A and B as a held-lock race (AC15, AB6); AB5 as a held-lock race (two side edits, sorted `FOR UPDATE`, no unique error; L036, L042). Then `bun run --cwd apps/api test src/test/warehouse` stays green (the detail now carries the two lists: exact-object assertions in `warehouse.service.test.ts` and `warehouse.routes.test.ts` take the new fields, L148) and `bun run --cwd apps/api typecheck:heap`. See N3 | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts`, `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts`, `apps/api/src/modules/application/warehouse/transfer/transfer.controller.ts`, `apps/api/src/modules/application/warehouse/warehouse.shared.ts`, `apps/api/src/test/fixtures/transfer.ts`, `apps/api/src/test/fixtures/transfer-api.ts`, `apps/api/src/test/warehouse/transfer/transfer.scope.service.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.scope.routes.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.draft.service.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.print.service.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.routes.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.cross-module.test.ts` | `backend-auth`, `backend-database`, `backend-testing` | A02, A04, D09, D12, D14, S01, S05, S11, T01, T02, T08, T10, T11 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.scope.service.test.ts src/test/warehouse/transfer/transfer.scope.routes.test.ts` (fail first): the side matrix of every write endpoint of transfer `api.md` (404 not readable, 403 other side, success own side, system position all), list and counts and filters (AB13), detail and every print kind (AB11), item options (A17), the replay after scope loss (AB16): AC41–AC48, AB11–AB13, AB16. Then the whole transfer suite stays green with the new fixtures: `bun run --cwd apps/api test src/test/warehouse/transfer`; `bun run --cwd apps/api typecheck:heap`. See N2, N6 | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts`, `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts`, `apps/api/src/modules/application/warehouse/transfer/transfer.controller.ts`, `apps/api/src/modules/application/warehouse/transfer/transfer.route.ts`, `apps/api/src/test/warehouse/transfer/transfer.route-check.service.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.routes.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D12, D14, H02, H04, H06, S05, S10, T01, T02, T07, T11 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.route-check.service.test.ts src/test/warehouse/transfer/transfer.routes.test.ts` (fail first): the route check of create, edit, and submit with 400 `STOCK_TRANSFER_ROUTE_INVALID`, a transfer after submit going on after the removal, the held-lock race of a relation removal against a create (supply AB3), the options by `purpose` with 422 for a `source_warehouse` without `destination`, the response parsed with the shared schema: AC52–AC55, AB14. Then `bun run --cwd apps/api test src/test/warehouse/transfer`; `bun run --cwd apps/api build`; `bun run --cwd apps/api typecheck:heap`. See N3, N4 | T8 |
| T10 | be | BE | jobs | `apps/api/src/modules/application/warehouse/transfer/carry/carry.service.ts`, `apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.queue.ts`, `apps/api/src/modules/application/warehouse/transfer/carry/queue/carry.worker.ts`, `apps/api/src/test/warehouse/transfer/transfer.carry.service.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.carry.worker.test.ts` | `backend-jobs`, `backend-testing` | J03, J06, J09, T07 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.carry.service.test.ts src/test/warehouse/transfer/transfer.carry.worker.test.ts` (fail first): the TTL is renewed after each chunk; a renewal by another token fails; a lost lock stops the run before the next chunk and releases nothing it does not own; AC37 stays green. See N10 | T9 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck:heap` green; `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-be-security.md` with the three lines that check:security reads (L240): scope matrix, IDOR, lock order, the migration edit; ledger row `self-review BE` | T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Track `feature/warehouse-transfer-be` settled; CODE track review `APPROVED`; merged into `feature/warehouse-transfer`; next ARC (solo) | T11 |
| T13 | fe | FE | api-client | `apps/web/src/features/warehouse/transfer/transfer.service.ts`, `apps/web/src/features/warehouse/transfer/transfer.queries.ts`, `apps/web/src/features/warehouse/transfer/use.transfer.ts`, `apps/web/src/features/warehouse/warehouse.service.ts`, `apps/web/src/features/warehouse/warehouse.queries.ts`, `apps/web/src/features/warehouse/use.warehouse.ts`, `apps/web/src/test/warehouse/transfer/transfer.service.test.ts`, `apps/web/src/test/warehouse/transfer/use.transfer.test.tsx`, `apps/web/src/test/warehouse/warehouse.service.test.ts`, `apps/web/src/test/warehouse/use.warehouse.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FA04, FD02, FD03, FD05, FQ01, FQ03 | `bun run --cwd apps/web test:logic src/test/warehouse` (fail first): the exact options call per `purpose` with `source_warehouse`; the destination query key holds the source; the supply update sends one field only; the detail and the transfer options are invalidated after a supply save (L113) | T6 |
| T14 | fe | FE | ui | `apps/web/src/features/rbac/role/permission-selection.ts`, `apps/web/src/features/rbac/role/use.permission-editor.ts`, `apps/web/src/features/rbac/role/components/permissions-dialog.tsx`, `apps/web/src/features/rbac/role/components/permission-scope-panel.tsx`, `apps/web/src/features/rbac/role/components/permission-level-control.tsx`, `apps/web/src/test/rbac/permission-scope-panel.test.tsx`, `apps/web/src/features/rbac/role/components/transfer-access-steps.tsx`, `apps/web/src/test/rbac/permission-selection.test.ts`, `apps/web/src/test/rbac/use.permission-editor.test.tsx`, `apps/web/src/test/rbac/permissions-dialog.test.tsx`, `apps/web/src/test/rbac/transfer-access-steps.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-B01, DS-M01, DS-O02, DS-W01, FS01, FU04, FU08, FQ01, FQ02 | `bun run --cwd apps/web test:logic src/test/rbac/permission-selection.test.ts src/test/rbac/use.permission-editor.test.tsx` (fail first: a transfer key never adds `warehouse:read` by a checkbox, "Pilih semua", a level, or a copied Role; `warehouse:read:a` meets the prerequisite; access-scope AC23 and AC24 stay green); `bun run --cwd apps/web test:ui src/test/rbac/transfer-access-steps.test.tsx src/test/rbac/permissions-dialog.test.tsx src/test/rbac/permission-scope-panel.test.tsx` (step 1 text per Cakupan, the two Alerts; while step 1 is "Belum diatur": an unticked checkbox is disabled, the bulk button is disabled for "Pilih semua" and "Pilih sisanya" (a Role that holds one transfer key), "Batalkan pilihan" stays enabled, the level control keeps only "Tidak ada" enabled, and a ticked transfer key stays enabled and can be cleared; "Buka Akses Gudang" opens the panel Gudang): AC49–AC51, AB15. See N5 | T13 |
| T15 | fe | FE | ui, form | `apps/web/src/features/warehouse/components/detail.tsx`, `apps/web/src/features/warehouse/components/warehouse-supply-section.tsx`, `apps/web/src/features/warehouse/components/warehouse-supply-dialog.tsx`, `apps/web/src/features/warehouse/warehouse.schema.ts`, `apps/web/src/test/warehouse/components/detail.test.tsx`, `apps/web/src/test/warehouse/components/warehouse-supply-section.test.tsx`, `apps/web/src/test/warehouse/components/warehouse-supply-dialog.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-F04, DS-B01, DS-M01, DS-M03, DS-O02, FF01, FF02, FF06, FS01, FU04, FU08, FQ01, FQ02 | `bun run --cwd apps/web test:ui src/test/warehouse/components` (fail first): the card for a `STANDARD` Warehouse only; the two lists with counts and empty texts; names as text without the all scope; "Ubah" only with `warehouse:update` and `warehouse:read`; the dialog options exclude the Warehouse itself and the other type; server 400 on the field; "Outlet Yang Disuplai" unchanged: supply AC1, AC2, AC8, AC9; `bun run --cwd apps/web typecheck:heap` | T14 |
| T16 | fe | FE | form, ui | `apps/web/src/features/warehouse/transfer/components/transfer-form.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx`, `apps/web/src/features/warehouse/transfer/components/transfer-list.tsx`, `apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx`, `apps/web/src/test/warehouse/transfer/components/transfer-form-screen.test.tsx`, `apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx`, `apps/web/src/test/warehouse/transfer/components/transfer-list.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-M01, DS-O02, DS-W03, FF06, FS01, FU04, FU08, FQ01, FQ02 | `bun run --cwd apps/web test:ui src/test/warehouse/transfer/components` (fail first): Gudang asal from `purpose=source`; Gudang tujuan disabled until a source, cleared on a source change, from `purpose=destination`; the empty text and "Buka Detail Gudang"; 400 `STOCK_TRANSFER_ROUTE_INVALID` on Gudang tujuan; the source and destination actions hidden outside their side; the empty list text of AC48: AC42–AC48 (UI part), AC52–AC55; `bun run --cwd apps/web typecheck:heap`; `bun run check:parity` | T15 |
| T17 | fe | FE | tests | `apps/web/src/test/warehouse/transfer/transfer-print.test.ts` | `frontend-testing`, `print-report` | FQ01, FD08 | `bun run --cwd apps/web test:logic src/test/warehouse/transfer/transfer-print.test.ts`: the new cases fail when `roundQty` is removed from `difference` or `pendingReceiptQty` in `transfer-print.ts` (run once with the call removed in a scratch copy, then restore; no production change), per B3-F1 of `docs/reviews/2026-11-22-warehouse-transfer-code-branch-r3.md`. See N11 | T16 |
| T26 | fe | FE | ui | `apps/web/src/features/warehouse/transfer/components/transfer-form.tsx`, `apps/web/src/features/warehouse/transfer/transfer-print.ts`, `apps/web/src/app/(application)/warehouse/transfer/` (title and breadcrumb only), `apps/web/src/features/warehouse/transfer/components/` (the error state), `apps/web/src/test/warehouse/transfer/transfer-print.test.ts`, `apps/web/src/test/warehouse/transfer/transfer.routes.test.ts`, `apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx`, `apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx`, `apps/web/src/test/warehouse/transfer/components/transfer-list.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-M01, DS-M04, DS-W01, DS-W03, FU04, FU08, FQ01 | QA findings Q5–Q9 of `docs/qa/2026-11-22-warehouse-transfer.md` (black box 2026-11-22, outside the ACs). Test-first where logic: `bun run --cwd apps/web test:logic src/test/warehouse/transfer/transfer-print.test.ts src/test/warehouse/transfer/transfer.routes.test.ts` (fail first: every printout column label equals `ui.md`, the bukti penerimaan difference column reads "Selisih" (Q9); each transfer route sets its own title and breadcrumb from `ui.md` → Titles, placeholders, and load errors, not "Detail Gudang" (Q6)). `bun run --cwd apps/web test:ui src/test/warehouse/transfer/components` (fail first: the Gudang tujuan placeholder is Indonesian, "Pilih gudang tujuan" (Q5); a failed load shows the standard error message of `docs/DESIGN.md` with "Coba Lagi" and never the raw "Failed to fetch" (Q7); the button reads "Simpan Draf" and the tab "Draf" (Q8)). Then `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck:heap`. See N13 | T17 |
| T18 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck:heap` green; `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-fe-security.md` with the three lines of L240; `<Can>` and the side helper are UX only, the backend decides; ledger row `self-review FE` | T26 |
| T19 | fe | FE | hand-off | – | none (hand-off) | – | Track `feature/warehouse-transfer-fe` settled; CODE track review `APPROVED`; merged into `feature/warehouse-transfer`; `bun scripts/check-parity.ts --strict` after the merge (L135); next ARC (solo) | T18 |
| T20 | docs | ARC | docs | `docs/modules/warehouse/transfer/`, `docs/modules/warehouse/supply/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Each `planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md)` item becomes `implemented`; PRD rows; vocabulary "Dipasok dari" and "Gudang yang Dipasok" in `docs/product-context.md`; Postman: the Warehouse update body with the two fields and the options query (L188: disabled empty query items); `bun run --cwd apps/api postman:validate`; links resolve; committed before the CODE branch review | T12, T19 |
| T21 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; PRD rows `qa` with `Next: QA`; next QA (solo) | T20 |
| T22 | qa | QA | black box | `docs/qa/2026-11-22-warehouse-transfer.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing. New BB rows: transfer AC41–AC55, supply AC1–AC15 (as `S-AC1`… to keep the two modules apart). Rerun and record again the rows this change touches: BB2, BB3, BB26, BB29, BB30, BB34, BB35, BB41, and the editor rows access-scope AC23, AC24, AC34 as regression rows. After the T26 fixes, rerun the screens of BB29, BB30, BB34, and BB41 and close findings Q5–Q9 with their commit. Every automated BB row reruns on the final commit. Solo: the user signs the black box part in the end stop | T21 |
| T23 | qa | QA | white box | `docs/qa/2026-11-22-warehouse-transfer.md` → White box, Security review, Findings | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per transfer BR28–BR35 and supply BR1–BR8 with `path:line` and its test; WB20 marked removed; finding Q4 (known gap BR20) closed with its commit; both new security evidence files PASS; CODE branch review `APPROVED` | T21 |
| T24 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every new AC has a BB case, every new BR has a WB row, every touched BB row has a fresh result, every finding has a status; QA final review round `APPROVED` | T22, T23 |
| T25 | qa | QA | hand-off | `docs/qa/2026-11-22-warehouse-transfer.md` → Sign-off | none (hand-off) | – | QA sign-off; `branch-finish`; push to `feature/warehouse-transfer` and update PR #399 (Finish); end stop to the user | T24 |

T4 is the contract lock: one task and one commit for the schema, the migrations, the reset order,
the shared schemas, and the permission dependencies (L111).

Notes (only decisions a skill template cannot show):

- N1 (T4, contract content). Schema: model `WarehouseSupply` (`warehouse_supplies`) of supply
  `data.md`; the two back relations on `Warehouse`; `@@unique([id, transfer_id])` on
  `StockTransferItem`; the relation of `StockTransferResolution` to its line on
  `(transfer_item_id, transfer_id)` → `(id, transfer_id)`. One new migration folder
  `20261122150500_warehouse_supplies_resolution_fk` from one `migrate diff`, plus the named CHECK
  `warehouse_supplies_not_self_check` by hand; it must sort after the newest migration of
  `origin/main` at the time of the task (L138). Before the composite key, the migration needs no
  backfill; the test proves no row of the local databases breaks it. Shared: a new `UpdateWarehouseSchema` (`RequestWarehouseSchema.partial()` plus the two request
  fields, each an array of 0–50 trimmed unique slugs); `RequestWarehouseSchema` (create) does not
  change (supply A7); the related Warehouse schema (`slug`, `name`,
  `type`) and the two optional response fields; `QueryStockTransferWarehouseOptionSchema`
  (`purpose` with default `filter`, `source_warehouse` required with `destination` and refused
  otherwise); each `warehouse:transfer:*` entry of `PERMISSION_PREREQUISITES` adds
  `warehouse:read`; `warehouse-access.ts` gains the list of the eight keys that need Warehouse
  access and `warehouseScopeOf(keys, isSystem)` (all, or the slugs). `setup.ts`: delete
  `warehouse_supplies` before `warehouses` (L144). Before the lock, grep tests that assert the
  prerequisites of the transfer keys and the detail response shape (L148, L174): known hits are
  `packages/shared/src/rbac/permission-dependencies.test.ts` (contract) and the Warehouse
  detail tests of T7.
- N2 (T8, scope). `withTransfer` reads the scope from the actor (`TransferActor` holds `perms` and
  `is_system`) and the side of the action from its caller. After `lockTransfer`, load the two
  Warehouse slugs of the locked row (one query, or a join in the lock query), then: neither side in
  scope → `transferNotFound()`; the side of the action outside → 403
  `STOCK_TRANSFER_SCOPE_FORBIDDEN`; only then `findReplay` (A23, AB16). The list, the counts, the
  detail, and the print add the scope condition to their `where` (transfer `flow.md`). Create and
  the item options check the source slug against the scope before any lock and answer the
  "not found" 400 of A17. `resolveWarehouseScope` delegates to `warehouseScopeOf` of `@erp/shared`
  (A02). The controller passes the user to `list`, `detail`, `printData`, `warehouseOptions`, and
  `itemOptions`.
- N3 (T7, T9, lock order). An update locks up to four sets of Warehouses `FOR UPDATE` in sorted
  id order before any check: the edited Warehouse, the Warehouses of the request, the Warehouses of
  the current rows of each side in the request, and, when the request removes a type, every partner
  of the remaining rows of both sides (`docs/modules/warehouse/supply/flow.md`). For a request with
  a relation field, a role change, or a removed type, this replaces the single row lock of `update`. The transfer route check of create, edit, and submit runs after
  `lockWarehouses` (`FOR SHARE`, sorted). Submit gains the Warehouse lock and the BR3 check it does
  not have today. Race test: hold the `FOR UPDATE` of a relation save, start the create with
  `.then()` before the wait, then commit the removal; the create gets 400 (L036, L042, L153).
- N4 (T9, options). `purpose=filter` and `purpose=source`: `STANDARD`, not trashed, in scope,
  sorted by name, `take` 500. `purpose=destination`: the receiving Warehouses of the source from
  `warehouse_supplies`, `STANDARD`, not trashed; an unknown, trashed, or out-of-scope source gives
  `[]` (A22). The destination list is not limited by the actor's scope (the maker needs to see
  where it may send).
- N5 (T14, editor). `selectWithPrerequisites` and `withPrerequisites` skip `warehouse:read` for a
  key of the shared list of N1 (BR32). The scope "Gudang — Transfer Stok" renders
  `transfer-access-steps.tsx` above `PermissionScopePanel` in `permissions-dialog.tsx`; it reads
  the Cakupan with `warehouseAccessChoiceOf` and switches the panel with `setActiveScope("warehouse")`.
  While the Cakupan is "Tidak ada akses", `PermissionScopePanel` gets a new prop that blocks only new
  selections in that scope: an unticked checkbox, and the bulk button whenever not every key is
  selected ("Pilih semua" and "Pilih sisanya"); "Batalkan pilihan" stays enabled.
  `PermissionLevelControl` gets a per-level disable, so it disables "view", "manage", and "full"
  and keeps "none" enabled. A ticked transfer key stays enabled, so the administrator can clear it (the pattern of a retired
  key, `permission-scope-panel.tsx:63`; AC51). The clear of rbac BR4 does not change.
- N6 (T8, existing tests). Every transfer fixture actor gets `warehouse:read` unless a test names a
  scope, and every fixture pair of Warehouses gets a `warehouse_supplies` row (fixtures
  `transfer.ts`, `transfer-api.ts`). The existing transfer tests change only their setup, not their
  expected values. A test whose expected value must change is a design change: stop and report
  (flow §5).
- N7 (T5, coverage). Transfer: AC41–AC48, AB11–AB13, AB16 → T8; AC52–AC55, AB14, supply AB3 → T9;
  AC49–AC51, AB15 → T14; QA findings Q5–Q9 → T26; UI parts of AC42–AC48 and AC52–AC55 → T16; AB17 and A20 → T4; AC26 → T8
  (route test with a scope); F7 → T10; B3-F1 → T17. Supply: AC1–AC7, AC10–AC15, AB1, AB2, AB4–AB6 → T7;
  AC1, AC2, AC8, AC9 (screen) → T15. BR28–BR31 → T8; BR32 → T4, T8, T14; BR33 → T14; BR34, BR35 → T9,
  T16; supply BR1–BR6, BR8 → T7; supply BR7 → T7, T15. Black box: T22.
- N8 (T4, applied migration). The edit changes only the rename block of
  `20261122150100_stock_transfers/migration.sql` (transfer `data.md` → Slug rename, A20). The
  `UPDATE` adds `AND "stock_role" <> 'IN_TRANSIT'`. The suffix is `left(md5("id"), 8)`. One
  statement rewrites `roles.permissions` of each affected Role: `unnest ... WITH ORDINALITY` maps
  each key, a subquery groups by the mapped key with `min(ord)`, and `array_agg(mapped ORDER BY
  min_ord)` rebuilds the array. Every matched key of a Role changes, the order stays, and a
  duplicate goes. No `DISTINCT` with `ORDER BY` in the aggregate (PostgreSQL 42P10). Run `migrate deploy` and `migrate status` on the contract
  databases. A database that reports the changed checksum is a test database: rebuild it with
  `bun run --cwd apps/api test:setup`. Never reset the shared development database that the QA
  black box uses, and never edit `_prisma_migrations` by hand (L214). The `test:migration` case
  runs the edited block in a rolled-back transaction (L154).
- N9 (T4, F5). No index migration: the four trigram indexes exist (transfer README → Revision
  findings). The migration test asserts `raw_materials_name_trgm_idx`,
  `raw_materials_barcode_trgm_idx`, `finish_goods_name_trgm_idx`, and `finish_goods_code_trgm_idx`
  in `pg_indexes`. The be security record of F5 is updated by T11.
- N10 (T10, carry lock). `carry.queue.ts` gains a renew function: compare the token, then extend
  the TTL (Lua, as the release). `runMonthCarry` takes an optional callback after each chunk; the
  worker passes the renewal and throws when it fails. The service imports no Redis (A02, J06).
- N11 (T17). Add the two cases of B3-F1: the `open` case asserts no `0.1999` and two cells
  `0.2`; a fractional `pending_qty` case (`1.3` with `PENDING` resolutions `0.1`, `0.2`, `1.0`)
  asserts that "Menunggu persetujuan penerimaan" is not rendered.
- N13 (T26, QA findings Q5–Q9). The black box of 2026-11-22 passed BB1–BB41 and BBX1–BBX3 and
  found five UI defects outside the ACs. T26 fixes them in one commit; it changes no endpoint and no
  rule. Q8: "Draf" is the KBBI spelling; `ui.md` uses it for the tab and the button, and the button
  label in `transfer-form.tsx` follows. Q9: check every column label of the four printouts against
  `ui.md` and the README terms. T26 and T16 both write `transfer-form.tsx`; T26 runs after T16 on
  the same track.
- N12 (ownership). `apps/web/src/features/rbac/role/` is written by the `fe` track only in T14.
  `detail.tsx` of the Warehouse feature is written by T15 only. `transfer.service.ts` of the API is
  written by T8, then T9, in order on one track.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` (Main executor) | `feature/warehouse-transfer` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/setup.ts`, `apps/api/src/test/migration/warehouse-transfer-scope-supply.migration.test.ts`, `packages/shared/src/warehouse/`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permission-dependencies.test.ts`, `packages/shared/src/rbac/warehouse-access.ts`, `packages/shared/src/rbac/warehouse-access.test.ts` | every other path of `apps/api/src/`, `apps/web/` |
| be | `claude:sonnet` | `feature/warehouse-transfer-be` | `apps/api/src/modules/application/warehouse/`, `apps/api/src/test/warehouse/`, `apps/api/src/test/fixtures/transfer.ts`, `apps/api/src/test/fixtures/transfer-api.ts`, `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-be-security.md`, `docs/reviews/2026-11-21-warehouse-transfer-be-security.md` (F5, F7 status only); after the lock also the contract paths | `apps/web/`, `apps/api/src/modules/application/inventory/`, `apps/api/src/modules/application/forecast/`, `apps/api/src/modules/application/rbac/`, `apps/api/src/lib/` |
| fe | `codex:gpt-6-luna` | `feature/warehouse-transfer-fe` | `apps/web/src/features/warehouse/`, `apps/web/src/app/(application)/warehouse/transfer/` (T26 only), `apps/web/src/features/rbac/role/`, `apps/web/src/test/warehouse/`, `apps/web/src/test/rbac/`, `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-fe-security.md` | `apps/api/`, `packages/`, `apps/web/src/lib/`, `apps/web/src/components/ui/`, `apps/web/src/features/inventory/` |
| docs | `claude:claude-opus-5-5` (Doc author) | `feature/warehouse-transfer`, after the tracks merge | `docs/modules/warehouse/transfer/`, `docs/modules/warehouse/supply/`, `docs/modules/warehouse/access-scope/README.md`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`, the Postman collection, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session as `QA` (solo) | `feature/warehouse-transfer`, after the records commit | `docs/qa/2026-11-22-warehouse-transfer.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

Files of flow §6.3 and their one owner: `schema.prisma`, `migrations/`, `setup.ts`,
`packages/shared/src/rbac/` (the two files above) → contract, then `be`. No change to `app.routes.ts`,
`rpc.ts`, `worker.ts`, `queue.ts`, `sidebar.config.ts`, `shared/permissions.ts`,
`permission-scopes.ts`, or `routeTree.gen.ts` (no new route, key, or queue). `docs/prd/README.md` →
docs track (orchestrator or doc author).

## Execution Context

- Execution mode: `1` (Full execution), recorded at the start bundle after DESIGN+PLAN review r3 `APPROVED`
- Transport: `cli` (Claude Agent tool for the `claude:sonnet` workers; `codex exec` for the `fe` worker, as the previous plan's last rounds)
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `agy:gemini-4-neon-high`, effort high (read-only: `--mode plan --sandbox`)
- Main executor (contract, or the only track; solo: may also run `be`): `claude:sonnet` (user, 2026-11-22)
- Parallel executors (one per other track): `be = claude:sonnet; fe = codex:gpt-6-luna` (user, 2026-11-22)
- Code reviewer: `agy:gemini-4-neon-high`
- Review cap: 5 per stage (Full)
- Finish: push to `feature/warehouse-transfer` and update PR #399 (user, 2026-11-22). Merge stays with the user
- GitHub tracking: no
- Team mode: solo
- Positions: `SA=solo; ARC=solo; BE=solo; FE=solo; QA=solo`
- QA report: `docs/qa/2026-11-22-warehouse-transfer.md` (black box transfer AC1–AC55 and supply AC1–AC15; white box transfer BR1–BR35 with BR20 removed, supply BR1–BR8)
- Contract SHA: `9c195b666`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `42b435542` (the approval commit)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):
  - contract: `flamboyan_whtransfer_contract`, `flamboyan_whtransfer_contract_test`, REDIS_DB dev 6 / test 4 (from the previous plan; create them when missing)
  - be: `flamboyan_whtransfer_be`, `flamboyan_whtransfer_be_test`, REDIS_DB dev 8 / test 5; API port 3000 only for a browser check, and only when no QA server runs on it
  - fe: no database, no Redis (Vitest only); Vite 3001 only for a browser check
  - All on the local Postgres `127.0.0.1:5432`. The shared development database of the QA black box is not migrated by a track (N8)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| launch | doc author | claude:claude-opus-5-5 (agent) | `0901b6aa0` → `b3862c5ff` | Design delta and plan from the user answers of 2026-11-22 (AskUserQuestion rounds 1–2, outlet clarification, black box Q5–Q9) | 0 | `check-workflow` 0 error; `lessons check` ok |
| self-review SA | – | claude:claude-opus-5-5 (agent) | `b3862c5ff` | `feature-discovery` Definition of Ready; `feature-design` step 6 part A | PASS | Every user answer recorded in Clarifications; own decisions as ASSUMPTION rows (transfer A16–A23, supply A1–A6) |
| review-DESIGN+PLAN | r1 | agy:gemini-4-neon-high | `b3862c5ff` | `agy --mode plan --sandbox --model gemini-4-neon-high --print <spec>` | REVISE, 4 medium 5 low | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-docplan-r1.md`; all accepted, fixed in `dbe997b1d` |
| review-DESIGN+PLAN | r2 | agy:gemini-4-neon-high | `dbe997b1d` | same, delta `b3862c5ff..dbe997b1d` | REVISE, 2 medium 2 low | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-docplan-r2.md`; all accepted, fixed in `571861706` |
| review-DESIGN+PLAN | r3 | agy:gemini-4-neon-high | `571861706` | same, delta `dbe997b1d..571861706` | APPROVED, 1 low | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-docplan-r3.md`; S3-F1 (N3) fixed in the approval commit |
| self-review ARC | – | claude:claude-opus-5-5 | `571861706` | `feature-plan` checklist | PASS | Contract task first (T4); every task has Owner, REQUIRED SKILL, Rules, Verification; ownership per track without overlap; QA rerun T22 covers transfer AC26, AC41–AC55, supply AC1–AC15 and the touched BB rows |
| approval | start bundle | user | approval commit | User message 2026-11-22 17:15 WIB: "1 jalankan blackbox lalu fix semuanya 1-4 hingga semua bersih", with the standing instruction "kerjakan sampai selesai dan pr tanpa konfirmasi apapun ke saya"; mode 1 | ya | Design answers in Clarifications (Session 2026-11-22, scope and supply) |
| task | T4 | claude:sonnet | `42b435542` → `9c195b666` | RED then GREEN: `bun test src/warehouse src/rbac` in `packages/shared` (RED: 7 fail, 3 load errors; GREEN: 211 pass); `bun run --cwd packages/shared gate` (1794 pass); `migrate deploy` and `migrate status` on `flamboyan_whtransfer_contract` and `flamboyan_whtransfer_contract_test`; `bunx prisma generate`; `bun run test:migration` (RED: 8 fail, 2 pass on the old rename block; GREEN: 311 pass, 3 skip); `bunx tsc --noEmit` in `apps/api`; `bun run check:conventions` (0 error, 1 warn R007 from before); `NODE_ENV=test bun test --serial src/test/warehouse src/test/rbac` (570 pass); `bun run --cwd apps/api build`; `bun scripts/check-parity.ts` | 0 | Migration `20261122150500_warehouse_supplies_resolution_fk`; rename block of `20261122150100_stock_transfers` edited (N8); web typecheck not run in T4 |
| verify | T4 | claude:claude-opus-5-5 | `3e4f5be0b` | Rerun `warehouse-transfer-scope-supply.migration.test.ts`; fe worktree fast-forward, `bun install`, `prisma generate`, API build, web typecheck | 0 | 10 pass; web typecheck 0 errors against the contract (the T4 Verification item the worker left open) |
| launch | T7–T11 | claude:sonnet (agent) | `3e4f5be0b` | Agent tool, feature worktree, test slot `.env.test` | started | Parallel with the fe track |
| task | T7 | claude:sonnet | `3e4f5be0b` → `abf14c7a6` | RED → GREEN supply service (0/17 → 17) and routes (4 fail → 10 pass) | 0 | Relation save under the sorted lock set; BR2, BR6, BR8 |
| task | T8 | claude:sonnet | `abf14c7a6` → `c112e9909` | RED → GREEN scope service and routes (2 pass 19 fail → 21 pass) | 0 | Scope per side on the locked row before the replay check |
| task | T9 | claude:sonnet | `c112e9909` → `ff40e2afa` | RED → GREEN route check (0/12 → 12); routes 134 pass | 0 | Route check after the FOR SHARE locks; options by purpose |
| task | T10 | claude:sonnet | `ff40e2afa` → `0f7598341` | RED → GREEN carry service and worker (19 pass) | 0 | Lock renewal per chunk with token compare |
| security | T11 | claude:sonnet | `0f7598341` → `43da07bac` | `backend-security-review` on `9c195b666..HEAD`; warehouse+rbac+middleware 862 pass; tsc; conventions; build; parity; check:arch AC28 timeout under load, alone pass | PASS, 3 low | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-be-security.md`; orchestrator rerun scope routes + supply service 24 pass |
| task | T11 F1 F3 | claude:sonnet | `43da07bac` → `585228eef` | RED 28/2 → GREEN 30; suites 865 pass | 0 | F1 slugs in the activity line, F3 relation read cap 1000; F2 accepted by design (A22, supply A2) |
| review-CODE-be | r1 | agy:gemini-4-neon-high | `585228eef` | diff `42b435542..585228eef` | REVISE, 1 medium 4 low | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-code-be-r1.md` |
| task | security F4 | claude:sonnet | `585228eef` → `9b7b5a71c` | Commit security review (plugin): relation save log truncation; suites 868 pass | 0 | Every slug recorded across rows, removals first |
| task | be r1 fixes | claude:sonnet | `9b7b5a71c` → `b92b2fe22` | RED 24/4 → GREEN; suites 875 pass; tsc; conventions | 0 | SB1-F1..F5 |
| review-CODE-be | r2 | agy:gemini-4-neon-high | `b92b2fe22` | delta | APPROVED, 2 low | `...-code-be-r2.md`; fixed in `6120d6443` (suites 878 pass) |
| review-CODE-be | r3 | agy:gemini-4-neon-high | `6120d6443` | delta | REVISE, 1 medium | `...-code-be-r3.md`; SB3-F1 fixed in `670e921b6` (suites 877 pass) |
| review-CODE-be | r4 | agy:gemini-4-neon-high | `670e921b6` | delta | APPROVED, 0 open | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-code-be-r4.md` |
| launch | T13–T18, T26 | codex:gpt-6-luna | `3e4f5be0b` | `codex exec --dangerously-bypass-approvals-and-sandbox -C <fe worktree> -m gpt-6-luna` | started | Spec `/private/tmp/warehouse-transfer/s2/fe/spec.md` |
| task | T13–T17, T26 | codex:gpt-6-luna | `3e4f5be0b` → `585c8831f` | Per-task RED → GREEN (logic and UI) | 0 | T13 `e870bc6e7`, T14 `927f28249`, T15 `5a44f9b4f`, T16 `2c9bd6631`, T17 `cdee600f0`, T26 `585c8831f` |
| security | T18 | codex:gpt-6-luna | `585c8831f` → `da41642f7` | `frontend-security-review`; web gate 3560 pass; UI 239 pass; parity; check:security PASS; verify-greps 1 hit (L047) | PASS, 1 low | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-fe-security.md` |
| task | T18 fixes | codex:gpt-6-luna | `da41642f7` → `a726820c2` | Logic 101, UI 179, typecheck, verify-greps 0 hits | 0 | L047 popover width (MultiSelectForm reused), Warehouse list invalidation |
| review-CODE-fe | r1 | agy:gemini-4-neon-high | `a726820c2` | diff `3e4f5be0b..a726820c2` | REVISE, 3 high 6 medium 3 low | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-code-fe-r1.md`; all accepted, fix dispatched |
| task | fe r1 fixes | codex:gpt-6-luna | `a726820c2` → `34caf3b86` | RED → GREEN per finding; logic 291; UI 252; web gate 3570; verify-greps 0; parity 0 | 0 | SF1-F1..F12; orchestrator rerun UI warehouse components 34 pass |
| review-CODE-fe | r2 | agy:gemini-4-neon-high | `34caf3b86` | delta | REVISE, 3 medium 1 low | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-code-fe-r2.md` |
| task | fe r2 fixes | codex:gpt-6-luna | `34caf3b86` → `6c12078f3` | RED → GREEN per finding; logic 292; UI 253; web gate 3571; verify-greps 0 | 0 | SF2-F1..F4 |
| review-CODE-fe | r3 | agy:gemini-4-neon-high | `6c12078f3` | delta | APPROVED, 1 low | `...-code-fe-r3.md`; SF3-F1 fixed in `46abb7f91` (RED with the branch removed, 18/18) |
| review-CODE-fe | r4 | agy:gemini-4-neon-high | `46abb7f91` | delta | APPROVED, 0 open | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-code-fe-r4.md` |
| merge | fe → feature | claude:claude-opus-5-5 | `941cc6f53` → `721f88ebe` | `git merge --no-ff --no-edit feature/warehouse-transfer-fe` | 0 | No conflict |
| merge | origin/main (PR #405 arrival SJ) | claude:claude-opus-5-5 | `721f88ebe` → `d1739a37a` | `git merge --no-ff --no-edit origin/main` | 1 conflict (`docs/lessons/README.md`), resolved | main took L223–L236; this branch's lessons renumbered to L237–L241; no new `warehouses` reader from main (L241 grep); main's migration `20261122140000_qc_arrival_sj_document` applied to the dev and test databases |
| verify | final | claude:claude-opus-5-5 | `d1739a37a` | `/private/tmp/warehouse-transfer/final4-verify.sh` (check:bun; API build and gate; shared gate; API test; test:migration; parity --strict; web gate; test:ui; web build; check:security) | 0 | API 7355 pass; migration 329; web gate 3604; UI 2557; `security-quality: PASS (220 changed files, 2 security scope(s))` |
| qa | T22 black box | claude:claude-opus-5-5 (agent) | `d1739a37a` | Playwright + HTTP on the dev database | 55 PASS, 1 FAIL | BB41 retry sent no request; evidence `.design-board/qa/warehouse-transfer/run2/` |
| docs | T20 | claude:claude-opus-5-5 (agent) | `8a59a0718` → `473a32913` | Module docs status, PRD, Postman, vocabulary; code check of every planned item | 0 | 1 mismatch: refusal wording (DS-W01) |
| task | DS-W01 wording | claude:sonnet | `473a32913` → `03832e73c` | RED 31/4 → GREEN; `src/test/warehouse` 498 pass; tsc; conventions | 0 | Text verbatim from `supply/ui.md`; Postman examples |
| task | BB41 retry, Selisih spacing | codex:gpt-6-luna | `473a32913` → `3cb0f112b` | RED → GREEN route test; logic 108; UI 143; web gate 3605; verify-greps 0 | 0 | `e107a832b`, `3cb0f112b` |
| merge | fe → feature | claude:claude-opus-5-5 | `38c20a691` → `16c273d04` | `git merge --no-ff --no-edit feature/warehouse-transfer-fe` | 0 | No conflict |
| review-CODE-branch | final delta r1 | agy:gemini-4-neon-high | `16c273d04` | delta `473a32913..16c273d04` | APPROVED, 2 low | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-code-final-r1.md`; SX1-F1 `946166610` (mutation 33/2), SX1-F2 `feb193aaa` (scope widened → fail) |
| qa | BB41 rerun | claude:claude-opus-5-5 (agent) | `16c273d04` | Playwright | 7 PASS | BB41a–g; evidence `.design-board/qa/warehouse-transfer/run3/` |
| verify | targeted | claude:claude-opus-5-5 | `16c273d04`, `946166610` | API build; tsc; warehouse+rbac+middleware (from apps/api); web gate; UI warehouse+rbac+layout; web build; parity --strict; check:security; postman validate | 0 | 877 pass; web gate 3605; UI 253; `security-quality: PASS (220 changed files, 2 security scope(s))`. A first API test step ran from the repo root without `.env` and is void |
| qa | T23 white box, report | claude:claude-opus-5-5 (agent) | `946166610` → `d1222bda4` | QA report: BB1–BB41, run 2 and run 3 rows, WB1–WB43, findings Q1–Q11 | PASS | `docs/qa/2026-11-22-warehouse-transfer.md` |
| merge | fe → feature (SX1-F2) | claude:claude-opus-5-5 | `d1222bda4` → `2cadb5443` | `git merge --no-ff --no-edit feature/warehouse-transfer-fe` | 0 | No conflict |
| self-review BE | T11 | claude:sonnet | `670e921b6` | `backend-security-review` evidence; affected tests; tsc | PASS | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-be-security.md` (F1, F3, F4 closed; F2 accepted by design); CODE be r4 APPROVED |
| self-review FE | T18 | codex:gpt-6-luna | `46abb7f91` | `frontend-security-review` evidence; affected tests; typecheck | PASS | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-fe-security.md` (F1 closed); CODE fe r4 APPROVED |
| review-QA | r1 | agy:gemini-4-neon-high | `9d8e63486` | QA final review of the report | APPROVED, 5 low | `docs/reviews/2026-11-22-warehouse-transfer-scope-supply-qa-r1.md`; QA1-F1..F5 fixed in the next records commit (Result back to PENDING for the user's black box sign-off, solo mode) |
| self-review QA | T24 | claude:claude-opus-5-5 | `9d8e63486` | `docs/qa/README.md` checklist | PASS | Every new AC has a BB row; every new BR has a WB row with a test; no high or medium finding open; no secret in the evidence |

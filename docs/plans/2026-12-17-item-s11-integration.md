# Plan: item slice S11 — Integration API on items

Date: 2026-12-17 · Branch: `feature/item-s11-integration` (flow §2.0) · Tier: Full
Modules: [integration items](../modules/integration/items/README.md) ([ui](../modules/integration/items/ui.md),
[api](../modules/integration/items/api.md), [data](../modules/integration/items/data.md), [flow](../modules/integration/items/flow.md))

## Change brief

The FG catalog (feed, page, filter options) reads FG items: `slug` is removed, the cursor is keyed by SKU, status and
category come from items (README BR1–BR6). The outlet stock reads the live item balance GOOD + RETURN; `fg_slug` is
removed (BR7–BR9). Stock documents post to the item stock ledger at the outlet: no negative balance (400
`STOCK_INSUFFICIENT`), `refund` to RETURN, one posting group per line, `movement_id` unique across both ledgers
(BR10–BR15). The ERP item outlet writers refuse an outlet that an integration client owns (BR16). Each changed
endpoint keeps a saved wire baseline (BR19); OpenAPI, the web docs panel, and the integration README follow (BR20).
Schema: no Prisma model change. Inspected models `Item`, `ItemCategory`, `ItemStockBalance`, `ItemStockMovement`,
`IntegrationStockDocument`, `IntegrationClient` (`schema.prisma`): they hold every field (data.md; flow §6.2 step 1).
Non-goals: README → Non-goals (unchanged endpoints, forecast groups, the client admin, old FG screens, S12).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder holds every position
(mikaeladityan.99@gmail.com, GitHub `mikaeladityan`).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99@gmail.com | T1–T3 | Ready stop passed (`e3899c196`); SA hand-off note in README `## Ready` (`b60cc8498`) | ARC |
| ARC | mikaeladityan.99@gmail.com | T4–T6, T20–T21 | `self-review ARC` row; contract SHA (T5); records (T20) | BE (T8, T10), FE (T16); after T20: QA |
| BE | mikaeladityan.99@gmail.com | T7–T15 | `be` tasks in the ledger, affected tests and API type check green, security evidence, both track branches merged | ARC (T20) |
| FE | mikaeladityan.99@gmail.com | T16–T19 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged | ARC (T20) |
| QA | mikaeladityan.99@gmail.com | T22–T25 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2, in the QA
holder's session (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/integration/items/README.md` (BR1–BR21, AC1–AC26, AB1–AB6) | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-17 (`e3899c196`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note (README `## Ready`) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off note at `b60cc8498`; issue #979 closed, comment on #980; next ARC. SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` greps (N3), DESIGN review APPROVED | T3 |
| T7 | be | BE | tests (baseline) | `apps/api/src/test/integration/catalog.baseline.test.ts`, `apps/api/src/test/integration/outlet-stock.baseline.test.ts`, `apps/api/src/test/integration/stock-document.baseline.test.ts`, `apps/api/src/test/integration/unchanged.baseline.test.ts`, `apps/api/src/test/integration/baseline/*.shape.json` (new files only; `forecast-groups.shape.json` stays) | `backend-testing` | T02, H06 | Runs on the branch before T5, on the `staging` code (BR19, N2). `bun run --cwd apps/api test src/test/integration/catalog.baseline.test.ts src/test/integration/outlet-stock.baseline.test.ts src/test/integration/stock-document.baseline.test.ts src/test/integration/unchanged.baseline.test.ts` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` green | T4 |
| T5 | contract | ARC | shared contract | `packages/shared/src/integration/catalog/catalog.schema.ts`, `packages/shared/src/integration/catalog/catalog.schema.test.ts`, `packages/shared/src/integration/catalog/fg/fg.schema.ts`, `packages/shared/src/integration/catalog/fg/fg.schema.test.ts`, `packages/shared/src/integration/outlet-stock/outlet-stock.schema.ts`, `packages/shared/src/integration/outlet-stock/outlet-stock.schema.test.ts` | `backend-endpoint` | H06 | One contract-lock commit (L111). Tests fail first: `IntegrationCatalogFgCursorSchema` and `encodeIntegrationCatalogFgCursor` with `fg-full` and `fg-inc`; new feed query `QueryIntegrationFGCatalogSchema` (api.md → Contract rule); old `full`/`inc` payload and `abc` refused "Cursor tidak valid" (AC5); FG row and page row have no `slug`; `status` only `ITEM_STATUS` (AC7); outlet stock row has no `fg_slug`, its cursor takes only `fg-full`; the outlet catalog cursor unchanged. `bun run --cwd packages/shared gate` green; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` fails only in the N1 callers (L247, L566) | T7 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA (Fork SHA), the N1 caller errors per track, next BE (T8, T10) and FE (T16). ARC stops until T15 and T19 | T5, T4 |
| T8 | be-catalog | BE | endpoint | `apps/api/src/lib/integration-catalog.ts`, `apps/api/src/modules/integration/catalog/fg/fg.service.ts`, `apps/api/src/modules/integration/catalog/outlet/outlet.service.ts`, `apps/api/src/test/lib/integration-catalog.test.ts`, `apps/api/src/test/integration/catalog.routes.test.ts`, `apps/api/src/test/integration/catalog-fg-page.routes.test.ts`, `apps/api/src/test/integration/integration.fixture.ts`, `apps/api/src/test/integration/baseline/catalog-*.shape.json` | `backend-endpoint`, `backend-testing` | D09, H06, T02 | Tests fail first, then pass: AC1–AC8; outlet catalog cursor unchanged (its baseline unchanged). Each catalog baseline differs from T7 only by ID1–ID4 (BR19). `bun run --cwd apps/api test src/test/integration/catalog.routes.test.ts src/test/integration/catalog-fg-page.routes.test.ts src/test/lib/integration-catalog.test.ts src/test/integration/catalog.baseline.test.ts src/test/integration/unchanged.baseline.test.ts`; API typecheck green (N1 catalog callers gone) | T6 |
| T9 | be-catalog | BE | docs (OpenAPI) | `apps/api/src/lib/integration-openapi.ts`, `apps/api/scripts/integration-openapi.ts`, `apps/api/scripts/integration-smoke.ts`, `docs/integration/openapi.v1.json`, `docs/integration/README.md`, `apps/api/src/test/integration/openapi.test.ts` | `backend-endpoint` | H06 | `bun run --cwd apps/api integration:openapi` writes the JSON; `bun run --cwd apps/api test src/test/integration/openapi.test.ts` green (drift); `rg -n -e fg_slug -e '"slug"' docs/integration/openapi.v1.json` shows only outlet and warehouse `slug` (positive control: the outlet `slug` line is listed); README Rollout text copied to `docs/integration/README.md` (BR20); API typecheck green | T8 |
| T10 | be-stock | BE | lib (ledger) | `apps/api/src/lib/item-stock-ledger.ts`, `apps/api/src/lib/stock-ledger.ts` (only if the error moves, N4), `apps/api/src/test/lib/item-stock-ledger.test.ts` | `backend-database`, `backend-testing` | D12, D13, S11, T07, T08, A08 | Tests fail first, then pass: `lockItemStockOutlets` returns `integration_client_id` (null when free; an assignment committed before the share lock is seen; held-lock test: a client save waits for a posting, L381); an entry `posting_group_id` lands on its movement; an entry group with a document link throws `RangeError`; two entries of one key chain 5→4→2 (AC26 at the ledger). `bun run --cwd apps/api test src/test/lib/item-stock-ledger.test.ts`; API typecheck green | T6 |
| T11 | be-stock | BE | service (guards) | `apps/api/src/modules/application/warehouse/stock/outlet/outlet.service.ts`, `apps/api/src/modules/application/warehouse/stock/outlet-sales/outlet-sales-preview.shared.ts`, `apps/api/src/modules/application/warehouse/stock/outlet-sales/outlet-sales-post.shared.ts`, `apps/api/src/modules/application/warehouse/stock/outlet-sales/outlet-sales.service.ts`, `apps/api/src/test/warehouse/stock/outlet/`, `apps/api/src/test/warehouse/stock/outlet-sales/` | `backend-endpoint`, `backend-testing` | D13, S05, T07 | Tests fail first, then pass: AC22, AC23, AC25; held-lock tests for the adjust and the worker post (an assignment saved while the writer holds the share lock waits, then the next write is refused, L381). `bun run --cwd apps/api test src/test/warehouse/stock/outlet src/test/warehouse/stock/outlet-sales src/test/warehouse/transfer`; API typecheck green | T10 |
| T12 | be-stock | BE | endpoint | `apps/api/src/modules/integration/outlet-stock/outlet-stock.service.ts`, `apps/api/src/test/integration/outlet-stock.routes.test.ts`, `apps/api/src/test/integration/baseline/outlet-stock.shape.json` | `backend-endpoint`, `backend-testing` | D09, H06, T02 | Tests fail first, then pass: AC5 (outlet stock part), AC9–AC13; old `fg_stocks` rows ignored (BR18). Baseline differs from T7 only by ID5, ID6. `bun run --cwd apps/api test src/test/integration/outlet-stock.routes.test.ts src/test/integration/outlet-stock.baseline.test.ts`; API typecheck green | T10 |
| T13 | be-stock | BE | endpoint | `apps/api/src/modules/integration/stock-document/stock-document.service.ts`, `apps/api/src/test/integration/stock-document/`, `apps/api/src/test/integration/baseline/stock-document*.shape.json`, `apps/api/src/test/warehouse/stock/isolation.test.ts`, `apps/api/src/test/warehouse/stock/outlet/outlet.integration-isolation.test.ts` | `backend-endpoint`, `backend-testing`, `backend-security-review` | D09, D12, D13, S05, S11, T07, T08 | Tests fail first, then pass: AC14–AC21, AC26; race tests: two documents with one `movement_id` (one applied, one 422), a post racing a client save (N5). Baselines differ from T7 only by ID7–ID11. The two isolation tests now assert the item ledger row (N3). BR13: the existing cases for the sign per kind, the `occurred_at` window, the line and body limits, the scope 403, and the foreign or trashed outlet 422 in `src/test/integration/stock-document/stock-document.routes.test.ts` and `stock-document.service.test.ts` stay and pass with item fixtures (no case removed). `bun run --cwd apps/api test src/test/integration/stock-document src/test/integration/stock-document.baseline.test.ts src/test/warehouse/stock/isolation.test.ts src/test/warehouse/stock/outlet/outlet.integration-isolation.test.ts`; API typecheck green | T11, T12 |
| T14 | be | BE | self-review | – | `backend-security-review` | – | Both tracks: affected tests and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` green; security evidence files `docs/reviews/2026-12-17-item-s11-be-catalog-security.md` and `docs/reviews/2026-12-17-item-s11-be-stock-security.md`; ledger row `self-review BE` | T9, T13 |
| T15 | be | BE | hand-off | – | none (hand-off) | – | Track branches `feature/item-s11-integration-be-catalog` and `feature/item-s11-integration-be-stock` merged into the branch; CODE track review per Full; next ARC (T20). BE stops | T14 |
| T16 | fe | FE | ui | `apps/web/src/features/warehouse/stock/outlet/outlet-messages.ts`, `apps/web/src/features/warehouse/stock/outlet-sales/outlet-sales-wizard.ts`, `apps/web/src/features/warehouse/stock/outlet-sales/outlet-sales.labels.ts`, `apps/web/src/test/warehouse/stock/outlet/`, `apps/web/src/test/warehouse/stock/outlet-sales/` | `frontend-ui`, `frontend-testing` | FT02, DS-M | Tests fail first, then pass: the adjust panel, the condition panel, the wizard status, and the cancel dialog show "Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client." for `STOCK_LOCATION_INTEGRATION_MANAGED` (ui.md → Messages). `bun run --cwd apps/web test:logic -- src/test/warehouse/stock/outlet src/test/warehouse/stock/outlet-sales`; `bun run --cwd apps/web test:ui -- src/test/warehouse/stock/outlet src/test/warehouse/stock/outlet-sales`; web typecheck green | T6 |
| T17 | fe | FE | ui | `apps/web/src/features/integration-client/integration-docs.openapi.ts`, `apps/web/src/features/integration-client/integration-docs.samples.ts`, `apps/web/src/features/integration-client/integration-docs.content.ts`, `apps/web/src/test/integration-client/integration-docs.test.ts`, `apps/web/src/test/integration-client/integration-docs.panel.test.tsx` | `frontend-ui`, `frontend-testing` | FT02 | Runs after the fe worktree merges `feature/item-s11-integration-be-catalog` at T9 (the regenerated JSON, L193). Samples and texts upsert by `code`, not `slug`; no `fg_slug`. `bun run --cwd apps/web test:logic -- src/test/integration-client`; `bun run --cwd apps/web test:ui -- src/test/integration-client`; web typecheck green; `visual: Pengaturan → Client Integrasi → Dokumentasi` | T9, T16 |
| T18 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-12-17-item-s11-fe-security.md`; each ui.md Messages row checked against its component (L230); ledger row `self-review FE` | T17 |
| T19 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s11-integration-fe` merged into the branch; CODE track review per Full; next ARC (T20). FE stops | T18 |
| T20 | docs | ARC | docs | `docs/modules/integration/items/` (status `implemented`), `docs/modules/integration/stock-document/README.md` (S11 pointer kept), `docs/modules/README.md`, `docs/prd/README.md` (row `qa`, `Next: QA`), `docs/modules/item/slices-todo.md` (§S11 done), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (Integration folder: catalog and outlet stock examples without `slug` and `fg_slug`) | `module-documentation` | – | Links resolve; status `implemented`; `bun run --cwd apps/api postman:validate` green; BR21 evidence: `rg -n Removed docs/modules/integration/purchase-order/README.md` prints line 3 with the link to `po-qc-items` (no edit) | T15, T19 |
| T21 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA. ARC stops | T20 |
| T22 | qa | QA | black box | `docs/qa/2026-12-17-item-s11-integration.md` → Black box | `backend-testing`, `frontend-testing` | – | Per `docs/qa/README.md` → Black box testing: one BB case per AC1–AC26 with negative, boundary, and scope cases; every row PASS. Live browser QA only after the user says yes | T21 |
| T23 | qa | QA | white box | `docs/qa/2026-12-17-item-s11-integration.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR21 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED`. Writes the report after T22 (one file, one writer at a time) | T22 |
| T24 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review `APPROVED` | T22, T23 |
| T25 | qa | QA | hand-off | `docs/qa/2026-12-17-item-s11-integration.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push + draft PR into `staging`), end stop to the user. QA stops | T24 |

T5 is the contract lock: one commit for the catalog and outlet stock contracts (L111). The stock document contract does
not change. T7 runs first, on the `staging` code, so each baseline records the behavior before the lock (BR19).

Notes (only decisions a skill template cannot show):
- N1: Expected caller errors of the T5 lock (grep at `ca6244af6`; the contract executor confirms them with the typecheck,
  L566): API `modules/integration/catalog/fg/fg.service.ts:28-41` (`slug`, FG status) → T8;
  `lib/integration-catalog.ts:1-80` (cursor types) → T8; `modules/integration/outlet-stock/outlet-stock.service.ts:56-62`
  (cursor encode with `slug`) → T12; `lib/integration-openapi.ts:56,106,188` (field descriptions of removed fields) → T9.
  Web `features/integration-client/integration-docs.samples.ts:49-89` (`slug` upsert sample, typed locally; may not error) → T17.
  Any other error stops the lock.
- N2: T7 writes the shapes on the `staging` code with the S8 pattern (`forecast-group.baseline.test.ts`): status,
  sorted keys, type and null per field, edited by hand only. Endpoints: catalog FG feed, page, filter options; catalog
  outlets; outlets list and detail; outlet stock; stock documents (applied, replayed, 422 unknown code); warehouses page
  and detail. The unchanged endpoints keep their shape through S11 (`unchanged.baseline.test.ts`).
- N3: Plan-check greps (2026-12-17, at `ca6244af6`): stock documents are called outside `src/test/integration/` by
  `test/warehouse/stock/isolation.test.ts` and `test/warehouse/stock/outlet/outlet.integration-isolation.test.ts`
  (they assert that a document does not change item stock; S11 makes it change, so T13 owns them) and by two migration
  tests (`test/migration/stock-condition.migration.test.ts`, `test/migration/integration-stock-documents.migration.test.ts`:
  table shape only, unchanged). The catalog cursor helpers are used by `catalog/outlet/outlet.service.ts` (T8 keeps its
  behavior) and `test/lib/integration-catalog.test.ts` (T8). No web code imports the integration schemas. `FG_STATUS`
  stays in `integration/forecast-group` (S8 scope, unchanged). `apps/api/scripts/integration-smoke.ts:76,87` labels rows
  by `slug ?? fg_slug` (T9).
- N4: `integrationManagedLocationError` lives in `lib/stock-ledger.ts:81-82`, which S12 removes. T10 moves it to
  `lib/item-stock-ledger.ts` and re-exports it from `lib/stock-ledger.ts`, so the old FG callers keep their import until S12.
- N5: The stock document keeps its lock order (flow.md → Lock order): advisory lock, outlet FOR SHARE, items FOR UPDATE,
  balance rows. T13 adds a held-lock test: a client save that removes the outlet waits for a post that holds the outlet
  share lock (L381, L475).
- N6: The be-stock track does not run `openapi.test.ts` until T9 merges: the lock changes the schemas before T9 regenerates
  the JSON. The O7 baseline runs the full suite after both be tracks merge (L560).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder; executor `claude:sonnet` | `feature/item-s11-integration` | T5: `packages/shared/src/integration/catalog/`, `packages/shared/src/integration/outlet-stock/` | `apps/`, other `packages/shared` folders |
| be (T7) | BE holder; executor `claude:sonnet` | `feature/item-s11-integration`, before T5 | `apps/api/src/test/integration/*.baseline.test.ts` (new files), `apps/api/src/test/integration/baseline/` (new files) | `apps/api/src/modules/`, `apps/api/src/lib/`, `packages/` |
| be-catalog | BE holder; executor `claude:sonnet` | `feature/item-s11-integration-be-catalog` | `apps/api/src/lib/integration-catalog.ts`, `apps/api/src/lib/integration-openapi.ts`, `apps/api/src/modules/integration/catalog/`, `apps/api/scripts/integration-openapi.ts`, `apps/api/scripts/integration-smoke.ts`, `apps/api/src/test/lib/integration-catalog.test.ts`, `apps/api/src/test/integration/{catalog.routes.test.ts,catalog-fg-page.routes.test.ts,integration.fixture.ts,openapi.test.ts,catalog.baseline.test.ts}`, `apps/api/src/test/integration/baseline/catalog-*.shape.json`, `docs/integration/openapi.v1.json`, `docs/integration/README.md` | be-stock paths, `packages/`, `apps/web/` |
| be-stock | BE holder; executor `claude:sonnet` | `feature/item-s11-integration-be-stock` | `apps/api/src/lib/item-stock-ledger.ts`, `apps/api/src/lib/stock-ledger.ts` (N4 only), `apps/api/src/modules/integration/outlet-stock/`, `apps/api/src/modules/integration/stock-document/`, `apps/api/src/modules/application/warehouse/stock/outlet/`, `apps/api/src/modules/application/warehouse/stock/outlet-sales/`, `apps/api/src/test/lib/item-stock-ledger.test.ts`, `apps/api/src/test/integration/{outlet-stock.routes.test.ts,outlet-stock.baseline.test.ts,stock-document.baseline.test.ts}`, `apps/api/src/test/integration/stock-document/`, `apps/api/src/test/integration/baseline/{outlet-stock,stock-document}*.shape.json`, `apps/api/src/test/warehouse/stock/{isolation.test.ts,outlet/,outlet-sales/}` | be-catalog paths, `packages/`, `apps/web/` |
| fe | FE holder; executor `claude:sonnet` | `feature/item-s11-integration-fe` | `apps/web/src/features/warehouse/stock/outlet/`, `apps/web/src/features/warehouse/stock/outlet-sales/`, `apps/web/src/features/integration-client/`, `apps/web/src/test/warehouse/stock/outlet/`, `apps/web/src/test/warehouse/stock/outlet-sales/`, `apps/web/src/test/integration-client/` | `apps/api/`, `packages/` |
| docs | ARC (orchestrator session) | `feature/item-s11-integration`, after the tracks merge | `docs/modules/integration/`, `docs/modules/README.md`, `docs/modules/item/slices-todo.md`, `docs/prd/README.md`, Postman collection | `apps/*/src/`, `packages/`, the plan's ledger (orchestrator only) |
| qa | QA holder | `feature/item-s11-integration`, after the records commit | `docs/qa/2026-12-17-item-s11-integration.md`, its review records in `docs/reviews/` | `apps/`, `packages/`, `docs/modules/`, the plan's ledger (orchestrator only) |

The plan's `## Ledger` has one writer: the orchestrator session (`orchestrator` → Rules). Tracks and QA report their
rows; they do not edit the ledger.

## Execution Context

- Execution mode: `1` (Full execution). Start bundle approved by the user on 2026-12-17: module docs and plan "Setuju", mode 1, contract executor `claude:sonnet`
- Transport: `orca` (Orca terminal session, `ORCA_TERMINAL_HANDLE` set, `orca status` app running, 2026-12-17)
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, effort `medium` (BRIEF roster, 2026-12-17), parallel slices of at most 140 lines (L513)
- Main executor (contract): `claude:sonnet` (user, start bundle 2026-12-17)
- Parallel executors: `be-catalog = claude:sonnet; be-stock = claude:sonnet; be (T7) = claude:sonnet; fe = claude:sonnet` (explicit user answer at the roster question, "Be sonnet de sonnet", 2026-12-17; not a default)
- Per-position fields: `SA executor = claude:claude-opus-5-5; Contract executor = claude:sonnet; be run shape = Orca worker, two parallel worktrees (user 2026-12-15); fe run shape = Orca worker; Code reviewer (branch) = codex:gpt-6-luna medium; QA final reviewer = codex:gpt-6-luna medium`
- Code reviewer: `codex:gpt-6-luna`, effort `medium`
- Review cap: `5` (Full)
- Finish: `push + draft PR + CI check` (PR into `staging`)
- GitHub tracking: `yes`
- Team mode: `team`
- Positions: `SA=mikaeladityan; ARC=mikaeladityan; BE=mikaeladityan; FE=mikaeladityan; QA=mikaeladityan`
- QA report: `docs/qa/2026-12-17-item-s11-integration.md`
- Contract SHA: `020a9b384`
- Fork SHA (track worktrees start here): `020a9b384` (+ docs hand-off commit)
- Base commit: `29dd74b3f` (approval commit; PR base `origin/staging` 85a78d43e)
- Environment per track: PENDING (`feature-execute` §2; Redis 6382 private as in S10; never `REDIS_DB` 2)

## GitHub

- Milestone: #84
- Phase issues: SA #979 (closed at the SA hand-off), ARC #980, BE #981, FE #982, QA #983
- Issues: contract #984, be #985, be-catalog #986, be-stock #987, fe #988, docs #989
- Branch cleanup: ask after merge (repo setting `delete_branch_on_merge` off, `POLICY.md`)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `e3899c196` → `b60cc8498` | SA hand-off note (README `## Ready`) | 0 | Every BR has an AC except BR13, BR17, BR18, BR20, BR21 (reasons in the note); every refusing rule has a negative AC |
| DESIGN r1 | – | codex:gpt-6-luna medium (Orca, 2 slices) | `78161da43` | run `run_09835bba8f52` | 0 | A REVISE, B REVISE; 7 accepted (`docs/reviews/2026-12-17-item-s11-design-r1.md`); fixes `87a823852` |
| DESIGN r2 | – | codex:gpt-6-luna medium (Orca, 2 slices) | `87a823852` | dispatches `ctx_ae43cf8b6550`, `ctx_98794f253c8a` | 0 | A REVISE, 1 high rejected with evidence; B truncated (L004) (`docs/reviews/2026-12-17-item-s11-design-r2.md`); fix `ca6244af6` |
| DESIGN r3 | – | codex:gpt-6-luna medium (Orca A; cli B1, B2 after two Orca stops, L343) | `ca6244af6` | `ctx_c9fa232c3601`; `codex exec -s read-only` ×2 | 0 | A APPROVED, B2 APPROVED, B1 REVISE 2 accepted (`docs/reviews/2026-12-17-item-s11-design-r3.md`); fix `9414abfbd` |
| DESIGN r4, r5 | – | codex:gpt-6-luna medium (cli) | `9414abfbd`, `cf8b2015e` | `codex exec -s read-only` | 0 | r4 REVISE: B1 fixes confirmed, 1 high rejected (planned names), wording `cf8b2015e`; r5 APPROVED. Process slip: r5 prompt derived with `sed` from r4 (L282 exists; checked by hand) |
| PLAN r1 | – | codex:gpt-6-luna medium (cli, 2 slices) | `c6dea7bd1` | `codex exec -s read-only` ×2 | 0 | PA REVISE (BR13, BR21 evidence), PB REVISE (executor fields, QA report order); 4 accepted (`docs/reviews/2026-12-17-item-s11-plan-r1.md`) |
| PLAN r2 | – | codex:gpt-6-luna medium (cli) | `85e10a23d` | `codex exec -s read-only` | 0 | APPROVED (delta; `docs/reviews/2026-12-17-item-s11-plan-r2.md`) |
| self-review ARC | – | claude:claude-opus-5-5 | `85e10a23d` | plan checklist; `plan-checks.md` greps (N1, N3); `bun run check:workflow`; board render | 0 | Every task has Owner, REQUIRED SKILL, Rules, Verification; groups end with self-review and hand-off; ownership rows disjoint (PB confirmed); BR1–BR21 and AC1–AC26 mapped (BR17 Rollout only, BR21 evidence in T20); `check:workflow` 0 error |
| start bundle | – | user | `2973c4d1f` | AskUserQuestion | – | Module docs and plan approved, mode 1, contract executor `claude:sonnet`; base `origin/staging` 85a78d43e unchanged; track issues #984–#989 |
| T7 | T7 | claude:sonnet (Orca `ctx_616f3e114cd7`) | `29dd74b3f` → `138d4d3cc` | 4 baseline tests; API typecheck | 0 | 12 shape JSON + 4 tests, 16 pass (orchestrator rerun 16 pass); each group forced to fail once (L107). Process gap: worker used heredoc and `sed` for 8 JSON files (L532 exists, not followed); content checked by the orchestrator |
| T5 | T5 | claude:sonnet (Orca `ctx_95cc0b995e5f`) | `94a8c5b1f` → `020a9b384` | shared tests; shared gate; turbo typecheck (8 GB) | 0 / 0 / 1 (N1 only) | RED 10 fail + 2 import errors → GREEN 63 pass (orchestrator rerun 63 pass); shared gate 3303 pass. N1 errors: API `fg.service.ts:28,37` → T8; `outlet-stock.service.ts:51,103` → T12; web 0. `integration-openapi.ts` raised no error (T9 still updates its texts). Worker kept `size` nullable (baseline null rule); api.md corrected in the hand-off commit |
| T16 | T16 | claude:sonnet (Orca `ctx_e50ceba2a30e`) | `f5c1e86c6` → `e0257850e` | test:logic, test:ui outlet folders; web gate | 0 | 5 new tests RED → GREEN; orchestrator rerun logic 271, ui 157 pass. Preview error row uses the server reason (no web change; ui.md row) |
| T8, T9 | T8, T9 | claude:sonnet (Orca `ctx_6e8783e62aca`) | `f5c1e86c6` → `aba0b21f0`, `cb6465c6a`, `e0ff8ba91` | scoped catalog tests; openapi; API typecheck; conventions; arch | 0 | 95 + 22 pass (orchestrator rerun 117 pass); typecheck left only be-stock N1 lines; security evidence PASS. Gap: stock sections of `docs/integration/README.md` not owned by be-stock → T20 |
| CODE be-catalog r1 | – | codex:gpt-6-luna medium (cli, 6 slices) | `e0ff8ba91` | `codex exec -s read-only` ×6 | 0 | C1–C5 APPROVED; C6 REVISE 1 medium (docs) → T20 (`docs/reviews/2026-12-17-item-s11-code-be-catalog-r1.md`) |
| merge be-catalog | – | claude:claude-opus-5-5 | → `ff2dd36a5` | `git merge --no-ff` | 0 | No conflict |
| T17, T18 | T17, T18 | claude:sonnet (Orca `ctx_e9d04c0512c0`) | `82751af4f` → `d7be28a51`, `1159233dd` | test:logic, test:ui integration-client; web gate | 0 | RED → GREEN; orchestrator rerun logic 77, ui 55 pass; fe security evidence PASS. Visual check of the docs panel deferred to QA (browser needs the user's yes, FQ06) |
| CODE fe r1, r2 | – | codex:gpt-6-luna medium (cli, 5 slices; r2 delta) | `1159233dd`; `25ce7cea6` | `codex exec -s read-only` | 0 | r1: F4 REVISE (1 rejected, 1 accepted, fix `25ce7cea6` via `ctx_fd4790386c12`), others APPROVED; r2 APPROVED (`docs/reviews/2026-12-17-item-s11-code-fe-r1.md`) |
| merge fe | – | claude:claude-opus-5-5 | → `fc84300e0` | `git merge --no-ff` | 0 | No conflict |
| T10–T13, T14 | T10–T13 | claude:sonnet (Orca `ctx_8d4b15355a53`) | `f5c1e86c6` → `f608ce7ac`, `fb6e86b40`, `e49f37281`, `481752979`, `87ae4e376` | scoped tests; arch; conventions; API typecheck | 0 | RED → GREEN per task; 1111 pass; security evidence 2 findings. Old item-stock tests AC159, BR94, AC174 reversed by BR16 (item-stock README note in T20). Process gap: full SKILL.md of backend-database and backend-endpoint not opened (reported) |
| security fix | – | claude:sonnet (Orca `ctx_2e781c158ea3`) | → `cc4d24094`, `089943752` | stock-document tests; typecheck | 0 | Finding 1 fixed (details: path, fg_code, available_qty, requested_qty); finding 2 accepted (200-line bound) |
| CODE be-stock r1, r2 | – | codex:gpt-6-luna medium (cli, 7 slices; r2 delta) | `87ae4e376`, `089943752`; `22ad7b105` | `codex exec -s read-only` | 0 | r1: 2 accepted (fixes `7ae13bb56`, `4c0310c12` via `ctx_0269e8a857d7`), 1 rejected; r2 APPROVED (`docs/reviews/2026-12-17-item-s11-code-be-stock-r1.md`) |
| merge be-stock | – | claude:claude-opus-5-5 | → `1ccfbffe7` | `git merge --no-ff` | 0 | No conflict |
| T20 | T20 | claude:claude-opus-5-5 (ARC) | `1bc28a7cb` → `877f0caf4` | `postman:validate`; BR21 banner `purchase-order/README.md:3` | 0 | Module docs `implemented`; PRD `qa`, Next QA; slices-todo S11; item-stock README S11 note and AC159; `docs/integration/README.md` stock sections rewritten for items, `STOCK_INSUFFICIENT` in the Error table and the retry rule (C6-F1); `docs/modules/README.md` link. Postman: the collection holds no Integration API v1 request (only the integration-client admin folder), so no example changed |
| O7 baseline | – | claude:claude-opus-5-5 | `0f8f6aae9` | `backend-verify.ts` (all steps); web gate; `test:ui`; web build | 0 | backend-verify 11 of 11 green (API 13361 pass, shared 3303 pass, parity strict, `check:security` PASS 101 files); web gate 6694 logic pass; ui and build exit 0 |
| CODE branch r1, r2 | – | codex:gpt-6-luna medium (cli, 3 slices; r2 delta) | `0f8f6aae9`; `2e3a99d8d` | `codex exec -s read-only` | 0 | W1, W2 APPROVED; W3 REVISE 2 medium, fixed `2e3a99d8d` (sonnet `ctx_612651cc1bb2`, openapi 23 pass, web integration-client tests green); r2 APPROVED (`docs/reviews/2026-12-17-item-s11-code-branch-r1.md`) |
| T22, T23 | T22, T23 | claude:claude-opus-5-5 (QA) | `2e3a99d8d` | QA report from the test map; gates of the O7 baseline | 0 | `docs/qa/2026-12-17-item-s11-integration.md`: 26 BB, 21 WB, all PASS; Q1–Q6 fixed; live browser QA pending the user |
| live QA | – | claude:haiku (subagent) + QA holder | `2e3a99d8d` | Orca browser split pane; API 3120, web 3131, dev DB `flamboyan_s11_main` | 0 | Run 1 stopped on QA spec setup errors; run 2 LB1–LB4 PASS, LB5 FAIL (Q7); run 3 LB5, LB6 PASS after fixes |
| Q7, Q8 fixes | – | claude:sonnet (Orca `ctx_ce8219fcb1a6`, `ctx_06f496796885`) | → `00a979823`, `ddcacf05f` | web test:logic, test:ui integration-client; web typecheck | 0 | RED → GREEN; CODE branch r3, r4 APPROVED |
| final verify | – | claude:claude-opus-5-5 | `ddcacf05f` | `backend-verify.ts`; web gate; `test:ui`; web build | 0 | backend 11 of 11 (13362 pass; security PASS 105 files); web gate 6694 pass; ui and build exit 0 |
| self-review QA | T24 | claude:claude-opus-5-5 (QA) | `ddcacf05f` | `docs/qa/README.md` checklist | 0 | 26 BB + 6 live cases, 21 WB, Q1–Q8 fixed; no open high or medium |
| lessons | – | claude:claude-opus-5-5 | this commit | `lessons.ts check` | 0 | L572 (Q7: stale prose after a value changes meaning; guard in plan-checks). No lesson for (L569 renumbered L572 at the staging merge): worker sed or heredoc edits (L532 exists, not followed by T7), Orca reviewer stops (L343 followed), the plan ledger edit slip (one-step slip fixed at once, `2973c4d1f`), the r5 prompt derived with sed (L282 exists), QA spec setup errors (one-step slips in the spec) |
| lessons review | – | codex:gpt-6-luna medium (cli) | `e9a3ed0ad` | DESIGN (workflow docs) | 0 | APPROVED: L572 and the plan-checks line |
| branch-finish gate | – | claude:claude-opus-5-5 | `e9a3ed0ad` | protected-branch; positions; commit-msg; plan-gate; golden; `lessons.ts check` | 0 / 0 / 1 / 0 / 0 / 0 | commit-msg fails on 4 merge subjects written with `-m` (`82751af4f`, `ff2dd36a5`, `fc84300e0`, `1ccfbffe7`), against O7 and L409 (rule exists; not followed). User decision 2026-12-17: keep the history and record it in the PR; CI does not run this check. Readiness: Ready for PR |
| merge staging | – | claude:claude-opus-5-5 | `346253c92` → `2f8c71941` | `git merge --no-ff origin/staging` (fbbecf2ca, PRs #990–#993); default message | 0 | Conflict only in `docs/lessons/README.md`: staging took L569, so this branch's lesson is renumbered L572 (file, title, index row last, citations in plan, QA report, plan-checks); `lessons.ts merge-check` and `check` ok |
| verify after merge | – | claude:claude-opus-5-5 | `2f8c71941` | `backend-verify.ts`; web gate | 0 | backend 11 of 11 (13382 pass; `check:security` PASS 108 files); web gate 6694 pass |

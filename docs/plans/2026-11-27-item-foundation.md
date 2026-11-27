# Plan: Item slice 1 — foundation (plan 1)

Date: 2026-11-27 · Branch: `feature/items-fg-rm` (flow §2.0) · Tier: Full
Modules: [item](../modules/item/README.md)
Next plan on the same branch: [plan 1a — FG Builder](2026-11-27-item-fg-builder.md). One branch, one PR, one QA report (in plan 1a).

## Change brief

A new `item` module stores goods once, as FG items and RM items with one SKU ([README](../modules/item/README.md) → Purpose, BR1–BR19). This plan builds the foundation: the `items`, `item_categories`, and `items_archive` tables ([data.md](../modules/item/data.md)); the item API for both types, the category lookup, Trash, bulk status, export, import, and the retention job ([api.md](../modules/item/api.md), [flow.md](../modules/item/flow.md)); the two list screens "Finish Goods" and "Raw Material", the RM create and edit dialog, and the import pages ([ui.md](../modules/item/ui.md)); the keys `item:fg:*` and `item:rm:*` with their grant to existing roles.

Non-goals: the FG Builder (FG create and edit, plan 1a); any change to FG, RM, or another module (BR18); a data migration from FG and RM; Google Sheets sync; forecast, supplier, price, MOQ, and the recommendation flag.

Codebase findings: README → Codebase findings. Extra for this plan: permissions live in `roles.permissions` (`apps/api/prisma/schema.prisma:229-245`); the grant precedent `prisma/migrations/20260804000000_backfill_stock_permission_keys/migration.sql` updated `positions`, which no longer has the column. The lookup allowlist is `scripts/check-security-quality.ts:28-33`. Queues are in `apps/api/src/config/queue.ts:13`.

## Per position

Solo mode: one developer holds every position. The orchestrator (this session) runs the self-review, hand-off, and records rows.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | developer (solo) | T1–T2 | Ready 2026-11-27 recorded; DESIGN review APPROVED r3 | ARC |
| ARC | developer (solo) | T3–T5, T20–T21 | Start bundle approved; contract SHA with the `packages/shared` gate green; records committed | BE, FE; after T20: plan 1a |
| BE | developer (solo) | T6–T13, T22 | `be` tasks in the ledger; affected tests and API type check green; security evidence; track merged into the branch | ARC (records) |
| FE | developer (solo) | T14–T19, T23–T24 | `fe` tasks in the ledger; logic and UI tests and web type check green; security evidence; track merged | ARC (records) |
| QA | developer (solo) | in plan 1a | One QA report for the branch, after plan 1a | User (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/item/README.md`, `docs/modules/item/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-27 (done) | – |
| T2 | docs | SA | hand-off | – | none (hand-off) | – | Ledger row `self-review SA`: every BR has an AC, every AC has a negative or boundary case, every screen element names its source (DESIGN review r1–r3) | T1 |
| T3 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_item_module/migration.sql`, `apps/api/prisma/seed-data/rbac.ts`, `packages/shared/src/item/` (`item.schema.ts`, `item.schema.test.ts`, `category/category.schema.ts`, `import/import.schema.ts`, their tests), `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts` | `backend-database`, `backend-module`, `backend-auth`, `import-pipeline`, `export-csv` | D01, D11, D13, H01, H07, S01 | One contract-lock commit (L111), two phases (`orchestrator` O4, see N1). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` with a new `src/test/migration/item-module.test.ts` (CHECK by type AC2, SKU unique AC4, grant AC17; fails first). `cd packages/shared && bun test src/item` (fails first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T4 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint has a consumer; every BR and AC maps to a Verification | T2 |
| T5 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded; fork SHA for `be` and `fe` (plan approved in the start bundle before T3) | T3, T4 |
| T6 | be | BE | module scaffold | `item/category/category.{schema,service}.ts` (lookup and find-or-create), `apps/api/src/test/item/category/category.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, D09, D13 | `bun run --cwd apps/api test:serial src/test/item/category/category.service.test.ts` (fails first): search, `take` bound, parallel find-or-create of one name gives one row; `bun run --cwd apps/api typecheck` | T5 |
| T22 | be | BE | endpoint | `apps/api/src/modules/application/item/item.route.ts`, `item/category/category.{controller,route}.ts`, `apps/api/src/modules/application/app.routes.ts`, `scripts/check-security-quality.ts` (allowlist entry, N2), `apps/api/src/test/item/category/category.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, T02, H05 | `bun run --cwd apps/api test:serial src/test/item/category/category.routes.test.ts` (401 and 200-without-permission fail first); `bun run check:security -- --base <fork sha> --head HEAD` passes BSEC001; `bun run --cwd apps/api typecheck` | T6 |
| T7 | be | BE | service | `apps/api/src/modules/application/item/shared/item.shared.ts` (type-parameterized service: list, get, create, update), `item/category` find-or-create reuse, `apps/api/src/test/item/item.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D03, D05, D09, D12, D13, C05 | `bun run --cwd apps/api test:serial src/test/item/item.service.test.ts` (fails first): AC1, AC2, AC3, AC4, AC5 (Clean Trash path in T9), AC7, AC8, AC9, AC19, AC20a; AB1 parallel same SKU; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | endpoint | `item/fg/fg.{schema,controller,route}.ts`, `item/rm/rm.{schema,controller,route}.ts`, mount in `item/item.route.ts`, `apps/api/src/test/item/{fg,rm}/routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S05, H05, T02 | `bun run --cwd apps/api test:serial src/test/item/fg/ src/test/item/rm/` (fail first): 401 (AC16); 403 for a key of the other type, AC15 and AB3 (`item:rm:write` calling the FG update with an FG id); 404 for an id of the other type on a route the user may call (an RM id on the FG route with `item:fg:*`); AC20 activity log; AB2; `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | endpoint | `item/shared/item-trash.shared.ts`, `item/shared/item-status.shared.ts`, routes `DELETE /:id`, `PATCH /:id/restore`, `DELETE /trash`, `PATCH /status` in `item/{fg,rm}/*.route.ts`, tests `apps/api/src/test/item/item-trash.test.ts`, `item-status.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D11, D12, D14, S02, S06, T07 | `bun run --cwd apps/api test:serial src/test/item/item-trash.test.ts src/test/item/item-status.test.ts` (fails first): AC5, AC8, AC10; wrong state 409; bulk status lock (D14, N3) with a held-lock race test; body limit 512 KiB; `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | endpoint | `item/shared/item-report.shared.ts`, `POST /report/csv` in `item/{fg,rm}/*.route.ts`, `apps/api/src/test/item/item-report.test.ts` | `export-csv`, `backend-endpoint`, `backend-testing` | S18, S06, D05, D09, C05, T01 | `bun run --cwd apps/api test:serial src/test/item/item-report.test.ts` (fails first): AC14 export half, AB4 formula escaping, 50,000 cap 413, SELECTED scope; `bun run --cwd apps/api typecheck` | T8 |
| T11 | be | BE | jobs, endpoint | `item/import/import.{schema,service,controller,route}.ts`, `item/import/queue/item-import.{queue,worker}.ts`, `item/import/bulk/bulk.upsert.ts`, `apps/api/src/config/queue.ts` (`ITEM_IMPORT`), `apps/api/src/worker.ts`, tests `apps/api/src/test/item/import/` | `import-pipeline`, `backend-jobs`, `backend-database`, `backend-endpoint`, `backend-testing` | J01, J03, J04, D09, D14, S06, S11, S02 | `bun run --cwd apps/api test:serial src/test/item/import/` (fails first): AC12, AC13, AC14 import half, AB5 (a second execute while running and after completion answers 202 with the same job id; one effect), expired preview 404, 5 MiB and 10,000-row 413 (S06), batch query count fixed (N4); `bun run --cwd apps/api typecheck` | T7 |
| T12 | be | BE | jobs | `item/retention/item-retention.{service,queue,worker}.ts`, `apps/api/src/config/queue.ts` (`ITEM_RETENTION`), `apps/api/src/worker.ts`, `apps/api/src/test/item/retention/` | `backend-jobs`, `backend-database`, `backend-testing` | D11, J01, J03, D14 | `bun run --cwd apps/api test:serial src/test/item/retention/` (fails first): AC11 (90 days to archive, 365 days delete), SKU free after archive (BR2), held-lock race of restore against retention in both orders (D14, flow.md → Jobs); `bun run --cwd apps/api typecheck` | T11 |
| T13 | be | BE | self-review, hand-off | – | `backend-security-review` | – | `bun run --cwd apps/api typecheck`; all `src/test/item/` green; full API suite `bun run --cwd apps/api test` green with no change outside `item` (AC21, BR18); security evidence file `docs/reviews/2026-11-27-item-foundation-be-security.md`; ledger row `self-review BE`; track merged into the branch with `git merge --no-ff` | T22, T9, T10, T11, T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/item/{fg,rm}/` (`*.service.ts`, `*.queries.ts`, `use.*.ts` for list, get, create, update, Trash, restore, Clean Trash, bulk status, report), `apps/web/src/features/item/category/`, `apps/web/src/test/item/` | `frontend-api-client`, `export-csv`, `frontend-testing` | FA02, FT02, FT03, FT09, FD02, FQ01, FQ07 | `bun run --cwd apps/web test:logic src/test/item` (fails first, exact call lists); `bun run --cwd apps/web typecheck` | T5 |
| T15 | fe | FE | route, auth | `apps/web/src/app/(application)/item/fg/index.tsx`, `item/rm/index.tsx`, `apps/web/src/components/layout/sidebar.config.ts` (two entries, N5), `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/routeTree.gen.ts` | `frontend-route`, `frontend-auth` | FS01, FQ04 | `bun run --cwd apps/web test:logic src/test/rbac/permission-scopes.test.ts`; UI test AC18 sidebar entry per key; `bun run --cwd apps/web gate` | T14 |
| T16 | fe | FE | ui | `apps/web/src/features/item/components/` (list with type parameter: tabs, search, filters, table, selection bar, bulk status dialog, confirm dialogs, empty states, export actions), `apps/web/src/test/item/ui/` | `frontend-design`, `frontend-ui`, `export-csv`, `frontend-testing` | FU01, FU03, FU04, FU06, DS-F, DS-W05, FS01 | `bun run --cwd apps/web test:ui src/test/item/ui/` (AC1 and AC9 rendered rows, AC8 bulk status, AC10 Trash and restore, AC19 paging, empty states); `bun run --cwd apps/web typecheck`; `visual: /item/fg` and `/item/rm` | T15 |
| T17 | fe | FE | form | `apps/web/src/features/item/rm/components/rm-item-form-dialog.tsx`, `item/rm/rm-item-form.schema.ts`, `apps/web/src/test/item/rm/` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FF03, FU04 | `bun run --cwd apps/web test:logic src/test/item/rm` (converter) and `test:ui` (AC4, AC6, AC7 field errors; AC20a 409 `STALE_VERSION` message); `bun run --cwd apps/web typecheck`; `visual: RM dialog` | T16 |
| T18 | fe | FE | api-client | `apps/web/src/features/item/import/` (`import.service.ts`, `import.queries.ts`, `use.import.ts`), `apps/web/src/test/item/import/` | `import-pipeline`, `frontend-api-client`, `frontend-testing` | FA02, FT02, FT03, FD05, FQ07 | `bun run --cwd apps/web test:logic src/test/item/import` (fails first, exact call lists; status polling stops at `completed` and `failed`); `bun run --cwd apps/web typecheck` | T14 |
| T23 | fe | FE | route | `apps/web/src/app/(application)/item/{fg,rm}/import/index.tsx`, Import action in the list toolbar, `apps/web/src/routeTree.gen.ts` | `import-pipeline`, `frontend-route`, `frontend-auth` | FS01, FQ04 | `bun run --cwd apps/web gate` | T18, T16 |
| T24 | fe | FE | ui | `apps/web/src/features/item/import/components/`, `apps/web/src/test/item/ui/import.test.tsx` | `import-pipeline`, `frontend-ui`, `frontend-testing` | FU01, FU04, FS08 | `bun run --cwd apps/web test:ui src/test/item/ui/import.test.tsx` (preview results AC12, AC13; progress counts); `bun run --cwd apps/web typecheck`; `visual: /item/fg/import`, `/item/rm/import` | T23 |
| T19 | fe | FE | self-review, hand-off | – | `frontend-security-review` | – | `bun run --cwd apps/web gate`; `test:ui`; `bun run check:parity` (strict after merge); every `ui.md` Elements row and permission matrix line checked against the components (L230), except the FG Builder rows (plan 1a); security evidence `docs/reviews/2026-11-27-item-foundation-fe-security.md`; ledger row `self-review FE`; track merged | T17, T24 |
| T20 | docs | ARC | docs | `docs/modules/item/` (status `implemented` for plan 1 items), `docs/modules/table-reports.md` (item datasets), `docs/product-context.md` (terms item, SKU, item type; README C12), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | links resolve; `bun run --cwd apps/api postman:validate`; `bun scripts/check-parity.ts --strict` | T13, T19 |
| T21 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next: plan 1a (FG Builder) on the same branch | T20 |

Notes:
- N1 (T3, migration): phase A edits `schema.prisma` only. The main session writes the SQL with `migrate dev --create-only` or, non-interactive, `migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` (L085). Phase B hand-adds to the SQL: CHECK `items_type_fields_check` and `items_min_stock_check` ([data.md](../modules/item/data.md)); the partial index `WHERE deleted_at IS NULL`; GIN trigram indexes on `name` and `sku`; the grant `UPDATE "roles" SET permissions = array_append(...) WHERE '<old key>' = ANY(permissions) AND NOT '<new key>' = ANY(permissions)` for each of the six pairs (BR15, AC17). The SQL must contain no `DROP`. `seed-data/rbac.ts` gets the six keys on the roles that hold the old keys.
- N2 (T6, S01): owner decision for the global lookup read, recorded here as `rules/security.md` → S01 requires: the user accepted README A3 at Ready on 2026-11-27. T6 adds `apps/api/src/modules/application/item/category/category.route.ts` to `GLOBAL_LOOKUP_READ_ROUTES` in `scripts/check-security-quality.ts`. Only its `GET /` is exempt. `scripts/` is reviewed by the CODE branch reviewer (another model family).
- N3 (T9, D14): bulk status locks the item rows in id order inside one transaction, then updates in one statement; a missing or trashed id refuses the batch (409 with the SKUs). Edit uses the `version` conditional write (D12).
- N4 (T11, D09): the worker runs per batch of 500 rows, one transaction per batch, with the query sequence of [flow.md → Import](../modules/item/flow.md#import). The test asserts the query count per batch does not grow with the row count.
- N5 (T15): the two sidebar entries "Finish Goods" (`item:fg:read`) and "Raw Material" (`item:rm:read`) go right after "Daftar Produk" and "Daftar RM" (`sidebar.config.ts:103-115`). The FG list has no Tambah and no Edit action in this plan; plan 1a adds them with the builder, so no throwaway FG dialog exists.
- N7 (contract gap found by T14, after the lock): the state action response bodies and the per-type report column keys were missing in `packages/shared/src/item/` ([api.md → Response bodies](../modules/item/api.md#response-bodies-of-the-state-actions)). Solo mode: the `be` track owns `packages/shared/` after the lock. T9 adds the response schemas, T10 the per-type report keys, each with its shared test; both additive. T16 switches the FE services from `void` to these types.
- N6 (QA): one QA report for the branch, written in plan 1a, covers AC1–AC21a.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` (Main executor) | `feature/items-fg-rm` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/prisma/seed-data/rbac.ts`, `apps/api/src/test/migration/item-module.test.ts`, `apps/api/src/test/setup.ts` (cleanup of the new tables, L144), `packages/shared/src/item/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts` | `apps/web/`, `apps/api/src/modules/` |
| be | `claude:sonnet` | `feature/items-fg-rm-be` | `apps/api/src/modules/application/item/`, `apps/api/src/modules/application/app.routes.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`, `apps/api/src/test/item/`, `scripts/check-security-quality.ts`, `docs/reviews/2026-11-27-item-foundation-be-security.md` | `apps/web/`, `packages/` |
| fe | `claude:haiku` | `feature/items-fg-rm-fe` | `apps/web/src/features/item/`, `apps/web/src/app/(application)/item/`, `apps/web/src/test/item/`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/test/layout/sidebar.permissions.test.ts` (added 2026-11-27, L055 miss), `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/routeTree.gen.ts`, `docs/reviews/2026-11-27-item-foundation-fe-security.md` | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `feature/items-fg-rm`, after the tracks merge | `docs/modules/item/`, `docs/modules/table-reports.md`, `docs/product-context.md`, `docs/prd/README.md`, Postman collection, the plan ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-27)
- Transport: `orca`
- Orchestrator: this session (`claude:opus`, Claude Code 2.1.325)
- Doc author: this session (`claude:opus`)
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor (contract; solo: also `be`): `claude:sonnet` (user, 2026-11-27)
- Parallel executors: `be = claude:sonnet; fe = claude:haiku` (user, 2026-11-27; the orchestrator reruns the FE gate and reads the test files, `roster.md` §2)
- Code reviewer: `codex:gpt-6-luna`, effort `medium`
- Review cap: 5 per stage (Full)
- Finish: stop before push
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: `SA=developer; ARC=developer; BE=developer; FE=developer; QA=developer`
- QA report: `docs/qa/2026-11-27-item.md`, written in plan 1a for the whole branch (N6)
- Contract SHA: `3a2dd7c7d`
- Fork SHA (track worktrees start here): `3a2dd7c7d`
- Base commit: `ec7621431`
- Environment per track (owner, dev database, test database, Redis, command scope):
  - contract: feature worktree; `flamboyan_item_contract` / `flamboyan_item_contract_test`; Redis 6380 index 14 (`.env`), 12 (`.env.test`); migration and `packages/shared` commands
  - be: `../items-fg-rm-be`; `flamboyan_item_be` / `flamboyan_item_be_test`; Redis 6380 index 15 (`.env`), 13 (`.env.test`); `test:serial src/test/item/`, one full `bun run --cwd apps/api test` in T13
  - fe: `../items-fg-rm-fe`; no database, no Redis; Vitest only
  - Redis 6379 indexes 0–15 all hold keys (checked 2026-11-27, L105), so every slot is on the test Redis 6380

## GitHub

- Milestone: #41
- Issues: contract #488, be #489, fe #490, docs #492
- Branch cleanup: ask after merge (repo `delete_branch_on_merge` is off; `hapus branch?` after the merge)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | 71519ed88 → b57c71b6d | – | pass | Ready 2026-11-27; every BR has an AC (BR1–BR19, AC1–AC21a); DESIGN review r1–r3 |
| review-DESIGN | r1 | codex:gpt-6-luna (high) | 72d5b84e4 | Orca worker `ctx_b5c034397a9c` | REVISE, 7 medium open | `docs/reviews/2026-11-27-item-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6-luna (high) | 8be66abeb | Orca worker `ctx_b36bcfea5102` | REVISE, 2 medium open | same file, Round 2 |
| review-DESIGN | r3 | codex:gpt-6-luna (high) | 81b606a51 | Orca worker `ctx_b3a713ef5b1d` | APPROVED, 0 open | same file, Round 3 |
| self-review ARC | – | claude:opus | b57c71b6d → plan commit | feature-plan checklist | pass | Owner, REQUIRED SKILL, Rules, Verification per task; groups end with self-review and hand-off; AC1–AC21 mapped (AC21a in plan 1a); no two tracks share a path (plan 1a writes `features/item/components/` after this plan merges); S01 owner decision in N2 |
| review-PLAN | r1 | codex:gpt-6-luna (high) | 088206e95 | Orca worker `ctx_1f94b37bb027` | REVISE, 4 medium open | `docs/reviews/2026-11-27-item-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna (high) | 1b314d4a7 | Orca worker `ctx_e85800fba76e` | APPROVED, 0 open | same file, Round 2 |
| start-bundle | – | user | 9f12d6014 | AskUserQuestion | approved | Module docs, plan 1, plan 1a approved; mode 1 (2026-11-27) |
| smoke | – | claude:sonnet (Orca 1.4.277, Claude 2.1.325) | ec7621431 | Orca worker `ctx_0b3b6b2a4e93`, worker probe | pass | file, `bun --version` 1.4.5, `git status`, `pg_isready`, `redis-cli ping` exit 0; two commits; tree clean; `worker_done` received |
| smoke | – | claude:haiku (Orca 1.4.277, Claude 2.1.325) | ec7621431 | Orca worker `ctx_8232abca9e1b`, worker probe | pass | same checks pass; ran one extra read-only command (`team:whoami`) not in the spec |
| contract phase A | T3 | claude:sonnet | 0f6018f6b → uncommitted | Orca worker `ctx_d24c7b7b5631`; `bunx prisma validate` exit 0 | checkpoint | `schema.prisma` +85 lines; partial and GIN indexes declared in the schema (accepted: avoids DROP proposals later) |
| contract SQL | T3 | claude:opus (orchestrator) | uncommitted | `migrate diff --from-config-datasource --to-schema` into `20261127120000_item_module` | exit 0 | 113 lines; 3 unintended `DROP INDEX` (hand-written partial uniques of earlier migrations) for phase B to remove; ownership row adds `apps/api/src/test/setup.ts` |
| contract | T3 | claude:sonnet | 8f31d2a46 → 3a2dd7c7d | Orca follow-up `ctx_d4b4aabc13f5`; migrate deploy dev+test; `test:migration`; shared gate; api gate; web typecheck; check:parity; turbo typecheck (heap 8192, L067) | succeeded | 3 unintended DROP INDEX removed (orchestrator recheck: 0 DROP); RED shown for shared tests and AC17; CHECK RED not shown (L214 forbids hand constraint edits), CHECK refusals tested GREEN; worker also wrote `permission-dependencies.ts`, `permission-levels.ts` (tsc requires a row per key; accepted); seed unchanged (no seed role holds an inventory key); orchestrator rerun `bun test src/item` 27 pass. List response = `PaginatedResponse<ResponseItemDTO>` (`packages/shared/src/types.ts:1`) |
| fan-out | – | claude:opus (orchestrator) | 3a2dd7c7d | `git worktree add` `../items-fg-rm-be`, `../items-fg-rm-fe`; `bun install --frozen-lockfile`; be DBs migrated; `prisma generate`; `bun run build` (rpc.d.ts) in both | exit 0 | Environment per track above |
| launch | T6, T22 | claude:sonnet | 3a2dd7c7d | Orca worker `ctx_900f19c8b397` in `../items-fg-rm-be` | running | first launch attempt refused by Orca (`--model` empty, script error), nothing started |
| launch | T14 | claude:haiku | 3a2dd7c7d | Orca worker `ctx_fe90db45a150` in `../items-fg-rm-fe` | running | – |
| be | T6 | claude:sonnet | 3a2dd7c7d → 730037304 | Orca `ctx_900f19c8b397`; `test:serial category.service` RED 1 → GREEN 0 | succeeded | 5 tests incl. 8 parallel find-or-create → 1 row; worker did not read backend-database SKILL.md in full (gap, T7 spec requires it) |
| be | T22 | claude:sonnet | 730037304 → 4c197be0f | `test:serial category.routes` RED → GREEN; api gate 0; check:parity 0; BSEC001 0 findings (evidence file is T13) | succeeded | orchestrator rerun `test:serial src/test/item/category/` 10 pass; test content checked (401, 200 without permission, search+take, 422, no write route); issue #489 has no T22 checkbox (task added after issue creation) |
| launch | T7 | claude:sonnet | 4c197be0f | Orca worker `ctx_3f999dda7929` | running | – |
| fe | T14 | claude:haiku | 3a2dd7c7d → 370a76827 | Orca `ctx_fe90db45a150`; `test:logic src/test/item` RED 1 → GREEN 0 (43); web typecheck 0; check:parity 0 | succeeded | orchestrator rerun 43 pass; tests assert exact `apiFetch` call lists (no placeholder); gate red only in `src/test/rbac/permission-scopes.test.ts` (new `item:*` keys need scopes, T15); 2 contract gaps → N7; reference files of the skills not read |
| be | T7 | claude:sonnet | 4c197be0f → 7baa37498 | Orca `ctx_3f999dda7929`; `test:serial item.service.test.ts` RED 1 → GREEN 0 (20); api gate 0; check:parity 0 | succeeded | orchestrator rerun `src/test/item/` 30 pass; AB1 and parallel same-version update use `Promise.allSettled`; unit and size follow get-or-create as `fg.service.ts:264,272`, `rm.service.ts:152` (accepted per spec) |
| launch | T8 | claude:sonnet | 7baa37498 | Orca worker `ctx_1c03535a5292` | running | – |
| fe | T15 | claude:haiku | 370a76827 → uncommitted | Orca `ctx_066e4d5ff532`; permission-scopes test 0; AC18 UI test RED 1 → GREEN 0; web build 0; web gate 1 | failed (stopped correctly) | 2 failures in `src/test/layout/sidebar.permissions.test.ts`, outside its paths: Data master exact list, and duplicate title "Raw Material" (Issuance child). Plan miss (L055): the test had no owner. User: keep the titles; test finds the Issuance link by URL. Continuation sent |
| fe | T15 | claude:haiku | 370a76827 → 2316d6c3c | Orca continuation `ctx_aab965ddc568`; web gate 0 (4060 tests); check:parity 0; AC18 RED → GREEN | succeeded | orchestrator rerun sidebar + scopes 87 pass, AC18 2 pass; sidebar test diff checked: Issuance RM by URL, still `toHaveLength(1)` |
| order | – | claude:opus (orchestrator) | – | – | – | fe runs T18 before T16: T16 needs the N7 response types that be T9/T10 add |
| launch | T18 | claude:haiku | 2316d6c3c | Orca worker `ctx_a735ef2f3c6f` | running | – |
| be | T8 | claude:sonnet | 7baa37498 → fb4359e2b | Orca `ctx_1c03535a5292`; routes RED 28 fail → GREEN 34; api gate 0; check:parity 0 | succeeded | orchestrator rerun `src/test/item/` 64 pass (401 all routes, 403 AC15/AB3, 404 other type, 422 AB2, 409 SKU_TAKEN/STALE_VERSION, AC20 log). Deviations: one `sed -i` (spec forbids; harmless rename); PUT reads the item before the guarded write for the log's old values (low: the log can show stale old values under a concurrent edit; for CODE review) |
| launch | T9 | claude:sonnet | fb4359e2b | Orca worker `ctx_f376474fae7a` (adds N7 shared schemas) | running | – |
| fe | T18 | claude:haiku | 2316d6c3c → d1462f16e | Orca `ctx_a735ef2f3c6f`; logic 22 pass; web gate 0; check:parity 0 | succeeded | orchestrator rerun 22 pass; tests cover multipart upload, schema rejection, polling stop at completed/failed and recovery after 500, invalidation per type. Note: the 202 execute body has no shared schema; the client reads none (low) |
| hold | – | claude:opus (orchestrator) | – | – | – | fe waits for be T9 (N7 types); then the orchestrator merges `feature/items-fg-rm-be` into the fe worktree and launches T16 |
| be | T9 | claude:sonnet | fb4359e2b → 1065be9a8 | Orca `ctx_f376474fae7a`; trash RED 17 fail → GREEN; status RED → GREEN; shared RED → GREEN; api gate, shared gate, check:parity 0 | succeeded | orchestrator rerun `src/test/item/` 111 pass; held-lock race and opposite-order no-deadlock tests present; N7 response schemas added |
| forward | – | claude:opus (orchestrator) | d1462f16e → 1206d24bb | `git merge --no-ff feature/items-fg-rm-be` in the fe worktree; `prisma generate`; `bun run build` | exit 0 | fe gets the N7 schemas |
| launch | T10 | claude:sonnet | 1065be9a8 | Orca worker `ctx_c768f14a4c54` | running | adds the per-type report keys (N7) |
| launch | T16 | claude:haiku | 1206d24bb | Orca worker `ctx_0a5ab82d523d` | running | – |
| be | T10 | claude:sonnet | 1065be9a8 → ddb1b4699 | Orca `ctx_c768f14a4c54`; shared RED → GREEN 21; report RED 24 fail → GREEN 26; api gate, shared gate 0; `src/test/item/` 137 pass; check:parity 0 | succeeded, fix sent | checked against export-csv: 409 for a stale SELECTED id is the skill rule (spec said exclude: our error); cap must be 400 not 413 (api.md error, fixed 7c86fddc2); plain `'` prefix does not round-trip (BR11) → reversible marker. Fix dispatch sent; S15 rate limit left to the security checkpoint |
| be fix | T10 | claude:sonnet | ddb1b4699 → eab58d83e | Orca `ctx_6367a45204ef`; shared import RED → 11 pass; report RED → 28 pass; gates 0; `src/test/item/` 139 pass | succeeded | orchestrator rerun report 28 pass; round trip `=SUM(A1)`, `@cat`, `-note` unchanged; cap 400 with the standard message |
| launch | T11 | claude:sonnet | eab58d83e | Orca worker `ctx_e92ed50b228b` | running | – |

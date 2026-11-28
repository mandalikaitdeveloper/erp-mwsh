# Plan: `zPaginated` list envelope

Date: 2026-11-29 · Branch: `refactor/zpaginated-list` (flow §2.0) · Tier: Full · Job: refactor
Modules: `-` (contract hygiene across `packages/shared`; consumers in `apps/api` and `apps/web`)
Issue: #537 (milestone #46) · ADR: [0022](../architecture/0022-zpaginated-list-envelope.md) · Lesson: L348

## Change brief

`PaginatedResponse<T, Q>` is a type only, so `packages/shared` holds 35 hand-written runtime list
schemas that drift. This job adds one helper, `zPaginated(item, query?)`, moves every internal list
schema onto it, renames the nine names that break H01, deletes four local paging helpers, and adds a
gate (R014) so a new hand-written envelope fails. The design is ADR 0022.

Tier: Full. The `@erp/shared` contract is used by both apps, and the rename has a `be` and an `fe`
track. The wire stays the same, except that four inventory lists now reject a page below 1 or a
negative total in a response (the API never sends one; AC5).

Non-goals (ADR 0022 §3): the integration envelopes, the `rows`/`data` reports, a `query` echo for
the six lists without one, and new list schemas for the ~24 item types that have none.

Module docs: none. No endpoint, screen, permission, or data changes. The ADR holds the design.

Base: `refactor/schema-baselines` (#550, PR open). The PR text says: merge #550 first.

## Discovery

Codebase findings (`docs/conventions/discovery.md` §2), 2026-11-29:

| # | Finding | Source |
|---|---|---|
| F1 | 35 list schemas. The groups overlap: 22 are exact `{items,total,page,take,query}`; the other 13 have extra fields, no `query`, or both (10 with extra fields, 6 without `query`); 3 are strict. Objects with a nested `items` that are not paged (for example `ResponseRmAnchorGroupSchema` at `forecast/rm/anchor-group.schema.ts:120`, `ResponsePurchaseTrackingDetailSchema` at `purchase/tracking/tracking.schema.ts:416`, shipment `items` at `:294`) are not lists. | inventory table below; plan review r1 P2 |
| F2 | No generic list helper in `packages/shared/src/lib/`; `boundary.ts` covers the query side only. | `lib/boundary.ts:101` |
| F3 | Four local helpers build the envelope: `prodevListShape` (7 uses), `recipePaginationFields` (2), `pageInfo` (2), `PagingSchema` (3). | `prodev/prodev.fields.ts:45`, `forecast/recipe/recipe.schema.ts:154`, `item/issuance/issuance.schema.ts:133`, `purchase/tracking/tracking.schema.ts:240` |
| F4 | Nine names break H01 (`ResponseList<F>`): RM buffer, 7 prodev lists, RM note history. Consumers: 16 `apps/api/src` files (6 schema re-exports, 3 services, 7 tests), 2 `apps/web/src` services (`forecast/rm/note/rm-note.service.ts`, `prodev/option.service.ts`), 5 shared schema tests. Historical records also name them (`docs/reviews/2026-11-11-rm-notes-*`, `docs/superpowers/**`, `apps/api/docs/superpowers/**`); they stay unchanged (AGENTS.md → Writing standard). | `git grep -ln "ResponseList[A-Z]\|ResponseRmNoteListHistory"` at `d6f0a0c56` |
| F5 | The web parses most lists at runtime (`parse`, `safeParse`, `parseQCResponse`, `parseRbacResponse`, `readResponse`). The API services use the list DTOs as types only, except outlet view, safety stock, and upload. | inventory, consumer columns |
| F6 | Integration: 4 page envelopes (strict, no `query`, `items.max`, `superRefine`) and 2 cursor envelopes. | `integration/{forecast-group,catalog/fg,outlet,warehouse}/*.schema.ts`, `integration/catalog/catalog.schema.ts:80` |
| F7 | `rows`/`data` reports: `outlet/view/view.schema.ts:43`, `outlet/safety-stock/safety-stock.schema.ts:157,180`. | files |

Inventory (contract task per row; "exact" = `zPaginated(item, query)` with no extension):

| Folder | file:line → export | Target |
|---|---|---|
| activity-log | `activity-log/activity-log.schema.ts:39` ResponseActivityLogList | `.extend({ total_capped })` |
| forecast | `forecast/forecast.schema.ts:158` ResponseForecastList | `.extend({ period_finalized })` |
| forecast | `forecast/sales-analytics/sales-analytics.schema.ts:156` ResponseSalesAnalyticsList | `.extend({ periods }).strict()` |
| forecast | `forecast/recipe/recipe.schema.ts:160,162` ResponseFGRecipeList, ResponseFGRecipeMaterialList | exact ×2; delete `recipePaginationFields` |
| forecast | `forecast/rm/note.schema.ts:58` ResponseRmNoteListHistory → **ResponseRmNoteHistoryList** | exact, rename |
| forecast | `forecast/rm/buffer.schema.ts:78` ResponseListRmForecastBuffer → **ResponseRmForecastBufferList** | exact, rename |
| forecast | `forecast/rm/rm-forecast.schema.ts:187` ResponseForecastRmList | `.extend({ period_finalized })` |
| inventory | `inventory/fg/stock/stock.schema.ts:68,106`, `inventory/rm/stock/stock.schema.ts:67,103` (4 lists) | exact ×4 (bare `.int()` → `min`, AC5) |
| item | `item/issuance/issuance.schema.ts:135,166` ResponseItemIssuance, ResponseItemIssuanceRekap | `zPaginated(item).strict()`; rekap `.extend({ year, month }).strict()`; delete `pageInfo` |
| outlet | `outlet/stock/stock.schema.ts:71` ResponseOutletStockDetail | `zPaginated(item).extend({ outlet, period_month, summary, take: max(100) })` |
| outlet | `outlet/upload/upload.schema.ts:125` ResponseOutletUploadDetail → `invalid` | `invalid: zPaginated(item, query)`; the parent `superRefine` stays |
| prodev | `prodev/projection.schema.ts:131`, `prodev/recommendation.schema.ts:68`, `prodev/options.schema.ts:52,70,86,105,133` (7, all `ResponseListProdev…`) → **`ResponseProdev…List`** | exact ×7, rename; delete `prodevListShape` |
| purchase | `purchase/tracking/tracking.schema.ts:325,345` ShipmentList, ChangeList | `zPaginated(item)` ×2 |
| purchase | `purchase/tracking/tracking.schema.ts:383` ResponsePurchaseTrackingList | exact; delete `PagingSchema` when unused |
| qc | `qc/issue/issue.schema.ts:221`, `qc/handover/handover.schema.ts:196`, `qc/incoming/incoming.schema.ts:375` | exact ×3 |
| rbac | `rbac/role/role.schema.ts:52`, `rbac/division/division.schema.ts:51`, `rbac/account/account.schema.ts:34` | `zPaginated(item, Query…FieldsSchema.partial())` ×3 |
| warehouse | `warehouse/transfer/transfer.schema.ts:320` ResponseStockTransferList | `.extend({ group_counts })` |
| warehouse | `warehouse/stock-opname/stock-opname.schema.ts:202` ResponseStockOpnameList | `.extend({ view_counts })` |
| warehouse | `warehouse/stock/stock.schema.ts:56` ResponseWarehouseStock | `zPaginated(item).extend({ warehouse, item_type, period_month, totals, take: max(100) })` |

Rules (BR) and examples (AC):

| BR | Rule | AC |
|---|---|---|
| BR1 | A paged list response schema in `packages/shared/src` is `zPaginated(...)` or a derivation of it (`.extend`, `.strict`). | AC1: R014 reports 0 errors, and its baseline holds only the 4 integration page envelopes after T7. AC2: a planted hand-written `z.object({ items: z.array(X), total: z.number(), page: z.number() })` fails R014 (L348). |
| BR2 | `zPaginated` gives `total` int ≥ 0, `page` and `take` int ≥ 1, items as an array of the item schema, and `query` only when given. | AC3: unit tests for both overloads: valid parse, `page: 0` fails, `total: -1` fails, `take: 0` fails, unknown key is stripped (not strict), `query` absent in the one-argument form. |
| BR3 | `z.infer` of `zPaginated(item, query)` fits `PaginatedResponse<z.infer<item>, z.infer<query>>`. | AC4: a type test (`expectTypeOf` or an assignment that `tsc` checks) in `paginated.test.ts`. |
| BR4 | The wire does not change for a valid response. | AC5: every existing schema test and every web and API test that parses a list passes unchanged; the inventory lists still parse a page-1 response. |
| BR5 | Each list keeps one named pair `Response<F>ListSchema` + DTO; no `ResponseList<F>` name remains. | AC6: `git grep -n "ResponseList[A-Z]\|ResponseRmNoteListHistory" -- packages apps/api/src apps/web/src` returns 0 hits after T12. AC7: `apps/api` and `apps/web` typecheck. |
| BR6 | The integration envelopes and the `rows`/`data` reports keep their shape. | AC8: their files have no diff; the R014 baseline names the 4 integration page envelopes with a reason; a stale entry fails. |
| BR7 | No local paging helper remains. | AC9: `git grep -n "prodevListShape\|recipePaginationFields\|PagingSchema\|const pageInfo" -- packages` returns 0 hits. AC10: H01 says "required" and names `zPaginated`. |

Decisions taken without a stop (user: "kerjakan semuanya sampai bersih", autonomous run approved 2026-11-29):

- N1: one `zPaginated` with two overloads, not two helpers. Reason: the issue names one helper; the
  one-argument form covers six lists without a wire change (ADR §1).
- N2: rename with temporary aliases. T6 adds the new names and keeps the old names as aliases, so
  every commit typechecks (contract lock, flow §6.2 step 4). T12 deletes the aliases after the `be`
  and `fe` tracks move.
- N3: `be` and `fe` run one after the other in the main checkout, not in parallel worktrees. Each
  track is a rename of a few files; one writer per tree (flow §6.3), and the API tests need the main
  checkout's test database.
- N5: the gate comes first (plan review r1 P1). T4 adds R014 with a baseline of every current hand-written envelope. Each migration task removes its rows from the baseline in the same commit; a stale row fails, so the gate proves each migration (the #550 pattern).
- N4: one PR for #537 (user choice). The stacked base is #550; the PR says merge #550 first.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1 | Discovery above; Ready passed (autonomous approval) | ARC (Mikael), same session |
| ARC | Mikael | T2–T7, T12–T13 | Start bundle; contract commits with the shared gate, parity, and both app typechecks green; alias removal; records | BE, FE; then QA |
| BE | Mikael | T8–T9 | `be` rename commit, affected API tests and typecheck green, security self-review | ARC |
| FE | Mikael | T10–T11 | `fe` rename commit, affected web tests and typecheck green, security self-review | ARC |
| QA | Mikael | T14–T15 | CODE reviews `APPROVED`, QA report PASS | User (end stop) |

Boundary questions (`docs/team.md` → Position boundary): one holder holds every position; the user
chose an autonomous run, so this session continues at each boundary and records it in the ledger.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan → Discovery; ADR 0022 | `feature-discovery` | – | BR/AC rows; Ready recorded in the ledger | – |
| T2 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle | T1 |
| T3 | contract | ARC | helper | `packages/shared/src/lib/paginated.ts`, `packages/shared/src/lib/paginated.test.ts`, `packages/shared/src/index.ts` or the package `exports` (only if `lib/boundary` is exported the same way) | `backend-dev-flow`, `backend-testing` | H01 | `bun test packages/shared/src/lib/paginated.test.ts` fails first (missing module), then passes (AC3, AC4); `bun run --cwd packages/shared gate` | T2 |
| T4 | contract | ARC | gate | `packages/shared/scripts/conventions/r014-list-envelope.ts`, `r014-baseline.ts`, `r014-list-envelope.test.ts`, `conventions/index.ts` | `backend-testing` | H01, L348 | Test fails first (planted envelope, planted local helper, stale baseline row, request body with an `items` array passes); then `bun test packages/shared/scripts/conventions`; the baseline lists all 35 envelopes and the 4 local helpers plus the 4 integration page envelopes; shared gate exit 0; one real plant in a shared schema file → `bun run --cwd packages/shared check:conventions` exits 1, revert | T3 |
| T5 | contract | ARC | shared contract | activity-log, forecast (`forecast.schema.ts`, sales-analytics, recipe, `rm/note`, `rm/buffer`, `rm/rm-forecast`), inventory (4 lists), and their R014 baseline rows | `backend-dev-flow`, `backend-testing` | H01, H06 | Remove the rows first → gate exits 1 (proof); migrate → `bun test packages/shared/src/{activity-log,forecast,inventory}`; shared gate exit 0; renamed exports keep old-name aliases (N2) | T4 |
| T6 | contract | ARC | shared contract | item issuance, outlet (stock, upload), prodev (3 files + `prodev.fields.ts`), purchase tracking, and their baseline rows | `backend-dev-flow`, `backend-testing` | H01, H06 | Same as T5 for `packages/shared/src/{item,outlet,prodev,purchase}`; aliases kept | T5 |
| T7 | contract | ARC | shared contract | qc ×3, rbac ×3, warehouse ×3, and their baseline rows | `backend-dev-flow`, `backend-testing` | H01, H06 | Same as T5 for `packages/shared/src/{qc,rbac,warehouse}`; baseline = 4 integration rows (AC1, AC8); `bun run --cwd apps/api build`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (contract lock, flow §6.2 step 4); `bun scripts/check-parity.ts --strict`. Hand-off: contract SHA to BE and FE | T6 |
| T8 | be | BE | rename | the 16 `apps/api/src` files of F4 (6 schema re-exports, 3 services, 7 tests) and any other `apps/api/src` hit of the AC6 grep | `backend-endpoint`, `backend-testing` | H01, H06 | `git grep -n "ResponseList[A-Z]\|ResponseRmNoteListHistory" -- apps/api` = 0; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api test src/test/prodev src/test/forecast/rm` (the touched suites) | T7 |
| T9 | be | BE | self-review | `docs/reviews/2026-11-29-zpaginated-list-be-security.md` | `backend-security-review` | – | Security evidence file; ledger row `self-review BE` | T8 |
| T10 | fe | FE | rename | `apps/web/src/features/forecast/rm/note/rm-note.service.ts`, `apps/web/src/features/prodev/option.service.ts`, and any other `apps/web/src` hit of the AC6 grep (tests included) | `frontend-api-client`, `frontend-testing` | FA02 | `git grep -n "ResponseList[A-Z]\|ResponseRmNoteListHistory" -- apps/web` = 0; `bun run --cwd apps/web typecheck`; `bun run --cwd apps/web test:logic` for the touched features | T7 (after T8, N3) |
| T11 | fe | FE | self-review | `docs/reviews/2026-11-29-zpaginated-list-fe-security.md` | `frontend-security-review` | – | Security evidence file; ledger row `self-review FE` | T10 |
| T12 | contract | ARC | alias removal | the shared files of T5–T6 with aliases and their shared schema tests (5 files of F4) | `backend-dev-flow` | H01 | AC6, AC9 greps = 0; shared gate; API build; both app typechecks | T9, T11 |
| T13 | docs | ARC | records | `.agents/skills/backend-dev-flow/references/rules/api.md` (H01 list rule), `.agents/skills/backend-dev-flow/references/rules.md` (R014 row, H01 row), twins by grep (L350): `docs/conventions/check-conventions.md` (R014 row, shared gate line), `.agents/skills/backend-code-review/SKILL.md` (H01 row), `.agents/skills/frontend-api-client/SKILL.md` (list line), `docs/architecture/0022-…` → Accepted, `docs/architecture/README.md` | `module-documentation` | – | AC10; `git grep -n "not built" .agents/skills/backend-dev-flow` = 0 | T12 |
| T14 | qa | QA | review | `docs/reviews/2026-11-29-zpaginated-list-code-*.md`, `docs/qa/2026-11-29-zpaginated-list.md` | `backend-code-review`, `frontend-code-review` | – | CODE review per track `APPROVED` (codex gpt-6-luna medium, slices ≤5 files); QA report: BB per AC (gate and test runs), WB per BR with `path:line` | T13 |
| T15 | qa | QA | hand-off | – | none (hand-off) | – | `branch-finish`: full verify on the final commit, push, PR → `staging` (merge #550 first) | T14 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet-5-5 (Orca worker, ARC) | `refactor/zpaginated-list`, main checkout | `packages/shared/src/`, `packages/shared/scripts/conventions/` | `apps/`, `.agents/`, `docs/` |
| be | opencode:deepseek high (Orca TUI worker, BE) | same, after T7 | `apps/api/src/` | `packages/`, `apps/web/`, `docs/` except its security file |
| fe | claude:haiku high (Orca worker, FE) | same, after T9 | `apps/web/src/` | `packages/`, `apps/api/`, `docs/` except its security file |
| docs, qa | this session (claude:opus-5-5) | same | this plan, ADR 0022, `.agents/skills/` rule text (T13), `docs/reviews/`, `docs/qa/` | `apps/`, `packages/` |

## Execution Context

- Plan approved: user, 2026-11-29 — autonomous run to PR push (Ready and start bundle approved up front)
- Execution mode: 1 (Full execution)
- Transport: orca (worker-start from this session)
- Orchestrator: this session (claude:opus-5-5)
- Doc author: claude:opus-5-5
- Doc reviewer: codex:gpt-6-luna medium (DESIGN on ADR 0022, PLAN on this plan; slices ≤5 files)
- Main executor (contract): claude:sonnet-5-5 (user choice)
- Parallel executors: `be = opencode:deepseek high; fe = claude:haiku high` (user choice 2026-11-29)
- Per-position fields: `SA executor = claude:opus-5-5; Contract executor = claude:sonnet-5-5; be run shape = sequential, main checkout; fe run shape = sequential, main checkout; Code reviewer (branch) = codex:gpt-6-luna medium; QA final reviewer = codex:gpt-6-luna medium`
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5 (Full)
- Finish: push + PR → `staging` (autonomous run)
- GitHub tracking: yes (issue #537, milestone #46)
- Team mode: team (`docs/team.md` at `origin/staging`)
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-11-29-zpaginated-list.md`
- Contract SHA: `e5c0292ce` (T7; aliases removed in `e75b97141`)
- Fork SHA: n/a (be and fe ran in sequence in the main checkout, N3)
- Base commit: `a224f7f69` (merge of `refactor/schema-baselines` `dc0940d17`, PR #553)
- Environment per track: main checkout `.env` and `.env.test` (`flamboyan_test`); no other agent uses them during this run

## GitHub

- Milestone: #46 `schema-contract-followups`
- Issues: #537
- Branch cleanup: auto-delete off; ask after merge

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | T1 | claude:opus-5-5 | `0664d7dc4` → docs commit | inventory (Explore subagent, 35 rows), greps of the renamed names | 0 | Every BR has an AC; AC2, AC3 are negative cases. Ready: autonomous approval |
| doc review | – | codex:gpt-6-luna medium | `d6f0a0c56` | DESIGN r1 (D), PLAN r1 (P, R) | APPROVED / REVISE / REVISE | `docs/reviews/2026-11-29-zpaginated-list-design-plan-r1.md` |
| doc review | – | codex:gpt-6-luna medium | `d2a8acb8e` | PLAN r2 (delta) | APPROVED | `docs/reviews/2026-11-29-zpaginated-list-plan-r2.md` |
| self-review ARC | T2 | claude:opus-5-5 | `d2a8acb8e` | plan checklist | – | Every task has an owner, skill, and a Verification that fails first; contract lock keeps both apps typechecking (N2); no file has two writers (N3); no endpoint without a consumer (no endpoint changes) |
| start bundle | – | user | `a224f7f69` | autonomous approval 2026-11-29 | – | mode 1; executors: contract sonnet, be opencode deepseek high, fe haiku high |
| build | T3 | claude:sonnet-5-5 (Orca `ctx_74b40810c1ae`) | `95d9cdbd7` → `a67939dcf` | `paginated.test.ts` fails first (missing module), then passes; shared gate | 0 | AC3, AC4 |
| build | T4 | claude:sonnet-5-5 | `a67939dcf` → `60254063f` | R014 tests fail first; conventions tests; shared gate; real plant → `check:conventions` exit 1, reverted | 0 | baseline 43 rows (35 lists, 4 helpers, 4 integration). Deviation: `z.object(helper(...))` also flagged, so the 7 prodev lists have their own rows |
| build | T5 | claude:sonnet-5-5 | `60254063f` → `ebb6d8d5d` | rows removed → gate exit 1; migrate; shared tests; shared gate | 0 | activity-log, forecast ×7, inventory ×4; aliases kept |
| build | T6 | claude:sonnet-5-5 | `ebb6d8d5d` → `0cb6d21e5` | same pattern | 0 | item ×2, outlet ×2, prodev ×7, purchase ×3; 4 local helpers deleted |
| build | T7 | claude:sonnet-5-5 | `0cb6d21e5` → `e5c0292ce` | same pattern; API build; turbo typecheck api+web; parity; `test:scripts` | 0 | baseline = 4 integration rows. T7 amended once before any push (fixture names for the AC9 grep). Contract lock |
| build | T8 | opencode:9inf/deepseek-v4.1-flash-1017 (Orca `ctx_581a72ab498b`; effort flag not supported by Orca for OpenCode) | `e5c0292ce` → `fc857d4d6` | AC6 grep (apps/api); API typecheck; API conventions; `apps/api test src/test/prodev src/test/forecast/rm` | 0 | 16 files, names only (checked by the orchestrator with a rename-normalized diff); 946 pass |
| self-review BE | T9 | opencode:deepseek | `fc857d4d6` → `c60793c4a` | security evidence | PASS | `docs/reviews/2026-11-29-zpaginated-list-be-security.md` |
| build | T10 | claude:haiku (Orca `ctx_6d74ea0b1fa8`; Orca refused effort `high` for haiku, default effort) | `c60793c4a` → `d3ace22dd` | AC6 grep (apps/web); web typecheck; `test:logic src/test/prodev src/test/forecast` | 0 | 2 services, type names only (read by the orchestrator); 956 pass |
| self-review FE | T11 | claude:haiku | `d3ace22dd` → `9904b3e79` | security evidence | PASS | `docs/reviews/2026-11-29-zpaginated-list-fe-security.md` |
| build | T12 | claude:sonnet-5-5 (Orca `ctx_e78ac670b913`, follow-up) | `9904b3e79` → `e75b97141` | AC6 and AC9 greps; shared gate (2227 pass); API build; turbo typecheck api+web | 0 | 18 alias lines removed |
| records | T13 | claude:opus-5-5 | `e75b97141` → records commit | twin grep (L350): `not built`, `ResponseList<F>`, `PaginatedResponse`, H01 rows | 0 | H01 list rule required; R014 rows; code-review H01 row; FE api-client list line; ADR 0022 Accepted |
| code review | T14 | codex:gpt-6-luna medium | `eeb11cfcb` | CODE r1, 14 slices (contract C1–C8, be B1–B3, be+fe F1, docs D1–D2) | 12 APPROVED, C1 and F1 REVISE | `docs/reviews/2026-11-29-zpaginated-list-code-r1.md`: C1-1 (medium) and C1-2 (low) accepted; F1-1 rejected with the scoped AC6 grep (exit 1). Lesson: no new lesson (L348 class) |
| fix | T4 | claude:sonnet-5-5 (Orca `ctx_dffe5c739541`) | `49acfda14`… → `b9d75979d` | 8 new R014 tests (5 fail first); conventions tests 44 pass; shared gate 2235 pass; real plant of an imported helper → 2 hits, reverted | 0 | C1-1, C1-2 fixed |
| code review | T14 | codex:gpt-6-luna medium | `b04eb1500` | CODE r2 (delta) | APPROVED | `docs/reviews/2026-11-29-zpaginated-list-code-r2.md` |
| verify | T15 | claude:opus-5-5 | `eeb11cfcb` | full run: `check:bun`, API gate, shared gate, API build, web gate, web `test:ui`, API test, parity, `test:scripts`, `check:security` | 1 (`test:ui`) | `test:ui` failed 4 tests in `sidebar.item-menu.test.tsx` (`No QueryClient set`); the same 4 fail on `origin/staging` `f77ac85ba` (probe worktree). Every other step 0: API 8899 pass, web logic 4404 pass, shared 2227 pass |
| fix | T10b | claude:haiku (Orca `ctx_f9ad0b57cd3a`) | `b04eb1500` → `02221c3e0` | the file fails 4/4, add the `useMyTasksCount` mock (as `menu-search.test.tsx:31`), passes 4/4; `test:ui` 3350 pass | 0 | pre-existing break from the #551 back-merge; lesson L352 (`16a3ffd48`) with a guard line in `branch-finish` §2 |
| code review | T14 | codex:gpt-6-luna medium | `16a3ffd48`, `a2d7d88c7` | CODE r3 (delta), r4 (R3-1 fix only) | APPROVED, APPROVED | `docs/reviews/2026-11-29-zpaginated-list-code-r3.md`; R3-1 (low, L352 index date) fixed in `a2d7d88c7` |
| verify | T15 | claude:opus-5-5 | `16a3ffd48` (+ index date, records) | rerun of the affected steps: `check:bun`, shared gate, web `test:ui`, `test:scripts`, parity, `check:security`; `check:arch` without env files (L065); `check-protected-branch`, `check:positions`, `check-commit-msg`, `check:plan-gate`, `check:golden`, `lessons check` | 0 | shared 2235 pass; UI 3350 pass; scripts 322 pass; `security-quality: PASS (96 changed files, 2 security scope(s))`; arch 76 pass. API test, API gate, web gate: the `eeb11cfcb` run stands (later commits change no `apps/api` file and only one web test file, which `test:ui` covers). `test:migration` n/a (no migration) |
| self-review QA | T14 | claude:opus-5-5 | `7d7f10f06` | QA report | PASS | `docs/qa/2026-11-29-zpaginated-list.md`: BB1–BB12, WB1–WB9, Q1–Q4 fixed |
| hand-off | T15 | claude:opus-5-5 | finish commit | push + PR → `staging` (after #553) | – | Positions SA → ARC → BE → FE → ARC → QA in one session (autonomous run, boundaries recorded). Lessons: L352 |

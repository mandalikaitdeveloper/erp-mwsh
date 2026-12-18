# Plan: Item S12a — migration script and release gate tool

Date: 2026-12-17 · Branch: `feature/item-s12-release` (flow §2.0) · Tier: Full
Modules: [item release](../modules/item/release/README.md) ([data](../modules/item/release/data.md), [flow](../modules/item/release/flow.md)), [ADR 0031](../architecture/0031-item-release-migration.md)

## Change brief

S12a builds the two tools of the release; it changes no product behavior. (1) `item:migrate`: a Bun script that moves
production FG and RM data to items in one transaction, with a dry run, a mapping file, blockers, and control totals
(README BR1–BR13, data.md §1–§4, flow.md §2). (2) `item:gate`: a tool that exports data and results per SKU from side A
(`main` build) and side B (`staging` build after the script) and reports each GAP (BR20, BR21, flow.md §4).

- No Prisma schema change and no `@erp/shared` change: the script writes existing item tables and the `item_id` columns
  of ADR 0029. Inspected models: `Item`, `ItemCategory`, `ItemSupplier`, `ProductionRecipe`, `ProductionRecipeLine`,
  `ItemIssuance`, the 24 dual-key tables (data.md §2). No contract lock (flow §6.2 step 1).
- No endpoint, screen, or permission key. The tools are CLI scripts in `apps/api/scripts/`.
- Non-goals (other sub-slices, user Q7 and 2026-12-17 plan choice): code removal, key removal, seeds, docs terms (S12b);
  runbook, production clone rehearsal, gate run on production data (S12c); contract migration (S12d).
- Codebase findings: README → Codebase findings; design review r1–r2 APPROVED at `cbb06f6c0`.

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA. `FE` is `n/a`: S12a has no web change.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready 2026-12-17 (`3e89b3eeb`); SA hand-off note with self-review | ARC (Mikael) |
| ARC | Mikael | T4–T5, T16–T17 | Start bundle approved, `self-review ARC` row, approved plan commit = hand-off SHA (no contract tasks). Records: module docs and PRD row | BE (Mikael); after T16: QA (Mikael) |
| BE | Mikael | T6–T15 | `be` and `be-gate` tasks in the ledger, affected tests and API type check green, security checklist self-review, both tracks merged into `feature/item-s12-release` | ARC (Mikael) for records |
| FE | n/a | – | – | – |
| QA | Mikael | T18–T21 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/item/release/README.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-17 (`3e89b3eeb`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off `3e89b3eeb`, next ARC (Mikael); SA issue #997 closed | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist, `references/plan-checks.md` greps, every BR1–BR13, BR20, BR21 and AC1–AC23, AC30, AC31, AC34 maps to a task Verification | T3 |
| T5 | docs | ARC | hand-off | `docs/plans/2026-12-17-item-s12a-migration-script.md`, `docs/prd/README.md` | none (hand-off) | – | Approval commit `docs(plan): item S12a approved` is the hand-off SHA (no contract lock); next BE (Mikael). ARC stops until T15 | T4 |
| T6 | be | BE | script core | `apps/api/scripts/item-migration/{index,args,preconditions,identity-map,mapping-file,blockers,report}.ts`, `apps/api/package.json` (script `item:migrate`), `apps/api/src/test/scripts/item-migration/{preconditions,identity-map,mapping-file,blockers}.test.ts`, `apps/api/src/test/scripts/item-migration/legacy-fixture.ts` (shared fixture builder for T6–T10, N6) | `backend-database`, `backend-testing` | D09, D14, A08 | Tests fail first, then pass: `bun run --cwd apps/api test src/test/scripts/item-migration/` covering AC4–AC7, AC9, AC20, AC21, AB3, the identity map of AC1–AC3, and one refusal test per precondition kind of data.md §4 (each item-world table, open legacy transfer, open LEGACY opname, open legacy condition document, negative balance) (see N1, N2); `bun run --cwd apps/api typecheck` | T5 |
| T7 | be | BE | script stages 1–2 | `apps/api/scripts/item-migration/{apply,stage-items,stage-suppliers-recipes,control-totals}.ts`, `apps/api/src/test/scripts/item-migration/{apply-items,apply-suppliers-recipes}.test.ts` | `backend-database`, `backend-testing` | D09, D13, D14, S02 | Tests fail first, then pass: `bun run --cwd apps/api test src/test/scripts/item-migration/` covering AC1, AC2, AC3 (items part), AC8, AC10–AC13, AC34, AC23 (item counts); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | script stages 3–4 | `apps/api/scripts/item-migration/{stage-item-keys,stage-issuance}.ts`, `apps/api/src/test/scripts/item-migration/{apply-item-keys,apply-issuance}.test.ts` | `backend-database`, `backend-testing` | D09, D13 | Tests fail first, then pass: AC17, AC18, AC19 (collision found by the dry run), AC35, a dry-run blocker for an FG without category, unit, or size and an RM without category or unit (BR3 via Q18; T7 report: apply stops but the dry run misses it), one row per ADR 0029 table gets `item_id` and keeps its old key (N3); `bun run --cwd apps/api test src/test/scripts/item-migration/`; `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | script stage 5 | `apps/api/scripts/item-migration/stage-stock.ts`, `apps/api/src/test/scripts/item-migration/apply-stock.test.ts` | `backend-database`, `backend-testing` | D09, D14, S02, S12 | Tests fail first, then pass: AC3 (stock), AC14, AC15, AC16, AC22 (one integration test of the whole apply: a spy makes the stock stage throw; afterwards no item, supplier, recipe, issuance, item stock row, or `item_id` value exists, N6), AC23 (stock control totals), AB1 (a second `--apply` refuses and `item_stock_balances` and `item_stock_movements` stay unchanged), AB2, AB5; lock order of N4; one activity log row per run; `bun run --cwd apps/api test src/test/scripts/item-migration/`; `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | dev rehearsal | `/tmp/item-s12-release/rehearsal/` (not committed); `apps/api/scripts/item-migration/` fixes only if the rehearsal finds a defect | `backend-database` | D09 | On a local clone of the `main`-schema database `flamboyan` with every `staging` migration applied (`flamboyan_s12`): dry run lists the dev blockers (8 SKU collisions, 2 RM without barcode, 2 RM without a preferred supplier); with a mapping file, `--apply` exits 0; report shows 762 items and equal control totals; second `--apply` refuses (AB1). Output saved in the ledger | T9 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-12-17-item-s12a-be-security.md`; ledger row `self-review BE` | T10 |
| T12 | be-gate | BE | gate export | `apps/api/scripts/item-gate/{index,args,allow-list,export-data,export-results,api-client}.ts`, `apps/api/package.json` (script `item:gate`), `apps/api/src/test/scripts/item-gate/{allow-list,export-data,export-results}.test.ts` | `backend-database`, `backend-testing` | D09, S12 | Tests fail first, then pass: AB6 (a non-allow-listed database or API host is refused; the SQL export runs in one `READ ONLY` transaction and a write inside it fails, N5); side A and side B data exports of one fixture give the same rows per SKU for each data group of BR20 (master, stock per location and condition, issuance per month, recipe lines, suppliers, open PO lines, Work Orders); result export starts the FG and RM runs, polls them, and reads `GET /forecast` and `GET /forecast/rm` pages through a fake fetch (N5); `bun run --cwd apps/api test src/test/scripts/item-gate/`; `bun run --cwd apps/api typecheck` | T6 |
| T13 | be-gate | BE | gate compare | `apps/api/scripts/item-gate/{compare,intended,gap-report}.ts`, `apps/api/src/test/scripts/item-gate/compare.test.ts` | `backend-testing` | – | Tests fail first, then pass: AC30, AC31; one equal case and one GAP case per BR20 data group and per result kind (FG Forecast, BOM need, RM Recommendation); an intended difference row removes its GAP; the report is Markdown with one row per GAP; `bun run --cwd apps/api test src/test/scripts/item-gate/`; `bun run --cwd apps/api typecheck` | T12 |
| T14 | be-gate | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-12-17-item-s12a-be-gate-security.md`; ledger row `self-review BE` (be-gate) | T13 |
| T15 | be | BE | hand-off | – | none (hand-off) | – | Both tracks merged into `feature/item-s12-release` with `git merge --no-ff`; CODE track reviews `APPROVED`; next ARC (Mikael) for records. BE stops | T11, T14 |
| T16 | docs | ARC | docs | `docs/modules/item/release/` (S12a parts `implemented`), `docs/modules/item/slices-todo.md` (S12 items 1, 2 status), `docs/prd/README.md` (row `qa`, `Next: QA`) | `module-documentation` | – | Links resolve; statuses set; committed before the CODE branch review | T15 |
| T17 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit, next QA (Mikael). ARC stops | T16 |
| T18 | qa | QA | black box | `docs/qa/2026-12-17-item-s12a.md` → Black box | `backend-testing` | – | One BB case per AC1–AC23, AC30, AC31, AC34 on the T10 clone `flamboyan_s12` (script) and two local gate clones (gate); AC24–AC29, AC32, AC33 are S12b, S12d: `n/a in S12a`; every row PASS | T17 |
| T19 | qa | QA | white box | `docs/qa/2026-12-17-item-s12a.md` → White box, Security review | `backend-security-review`, `backend-code-review` | – | One WB row per BR1–BR13, BR20, BR21 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T17 |
| T20 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T18, T19 |
| T21 | qa | QA | hand-off | `docs/qa/2026-12-17-item-s12a.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push + draft PR to `staging`), end stop to the user | T20 |

Notes:
- N1: The script lives in `apps/api/scripts/item-migration/`, like `scripts/backfill-paired-rm.ts:7` (imports
  `src/config/prisma`). Pure parts (args, mapping file, identity map, blockers) take plain data and are unit-tested
  without a database; database parts take a `Prisma.TransactionClient`. The CSV reader reuses the ADR 0024 primitives
  and `startsWithSpreadsheetFormula` (`packages/shared/src/lib/spreadsheet-formula.ts`); SKU values go through
  `ItemSkuSchema` (`packages/shared/src/item/item.schema.ts:36`). No new parser.
- N2: Every blocker kind of README BR3 and data.md §3–§4 has one test with a fixture that triggers it and one that does
  not. The dry run prints all blockers grouped by kind and exits 1; it opens a `READ ONLY` transaction.
- N3: The ADR 0029 list for T8 is the 24 models of README → Codebase findings, minus the LEGACY lines of
  `stock_opname_items` and `stock_transfer_items`, which stay untouched (Q21, AC35). The test seeds one legacy row per table
  through the fixtures of its slice test (for example `src/test/fixtures/`), runs the stage, and checks `item_id`,
  `item_type`, the cleared old key (Q22, CHECK `*_owner_check`), and the old id → item map in the report. The update per table is one `UPDATE … FROM` the temporary map table (D09).
- N4: Stock: read the cutover month of `fg_stocks` and `rm_stocks` (`period_month` = month of the transaction time in
  Asia/Jakarta). Lock once, in the ledger order (`lib/item-stock-ledger.ts:8-10`): `lockItemStockWarehouse` per
  Warehouse id ascending (`:220`), `lockItemStockOutlets` (`:237`), `lockItemStockItems` (`:256`). Then
  `postItemStockEntries` (`:304`) in chunks of 500 with reason "Migrasi saldo" and one posting group. The control total
  compares the source sum per location and condition with `item_stock_balances`.
- N5: The gate API client takes `fetch` as a parameter, so the tests pass a fake. The tool reads the base URL and the
  token file from its arguments; it never prints the token. Side A rows join side B rows by SKU through the identity
  map rules of data.md §1 (paired RM → FG SKU) and the mapping file.
  The SQL export opens its own connection and one transaction that starts with `SET TRANSACTION READ ONLY`; every data
  query runs in it. The forecast runs never use that connection: they go only through the HTTP API of the clone build
  with the token of the clone's system account.
- N6: T6 adds `legacy-fixture.ts`, a builder that inserts FG, RM (paired and unpaired), categories, suppliers,
  recipes, stock rows, issuance rows, and one row per ADR 0029 table into the test database. T7–T10 reuse it. The
  rollback proof of AC22 is one test in T9 that runs the whole apply with a `spyOn` that makes the stock stage throw.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | claude:sonnet (Orca worker) | `feature/item-s12-release-be` (worktree from the Fork SHA) | `apps/api/scripts/item-migration/`, `apps/api/src/test/scripts/item-migration/`, `apps/api/package.json` (only the `item:migrate` line), `docs/reviews/2026-12-17-item-s12a-be-security.md` | `apps/api/src/modules/`, `apps/api/prisma/`, `packages/`, `apps/web/`, `apps/api/scripts/item-gate/` |
| be-gate | claude:sonnet (Orca worker) | `feature/item-s12-release-be-gate` (worktree from the T6 commit) | `apps/api/scripts/item-gate/`, `apps/api/src/test/scripts/item-gate/`, `apps/api/package.json` (only the `item:gate` line), `docs/reviews/2026-12-17-item-s12a-be-gate-security.md` | `apps/api/src/modules/`, `apps/api/prisma/`, `packages/`, `apps/web/`, `apps/api/scripts/item-migration/` |
| docs | ARC (orchestrator session) | `feature/item-s12-release`, after both tracks merge | `docs/modules/item/`, `docs/prd/README.md`, this plan's ledger | `apps/`, `packages/` |
| qa | QA (Mikael) | `feature/item-s12-release`, after the records commit | `docs/qa/2026-12-17-item-s12a.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

`apps/api/package.json` gets one line from each `be` track; the merge of T15 resolves the two adjacent lines. A
conflict there is expected and is the only allowed one.

## Execution Context

- Execution mode: `1` (Full execution; user start bundle 2026-12-17)
- Transport: `orca` (roster 2026-12-17)
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, effort medium, `codex exec -s read-only`, parallel slices
- Main executor: `n/a` (no contract track)
- Parallel executors: `be = claude:sonnet (Orca worker); be-gate = claude:sonnet (Orca worker)` (user start bundle 2026-12-17)
- Per-position fields: `SA executor = claude:claude-opus-5-5; Contract executor = n/a; be run shape = pipeline, two parallel be tracks (be-gate forks from the T6 commit); fe run shape = n/a; Code reviewer (branch) = codex:gpt-6-luna medium; QA final reviewer = codex:gpt-6-luna medium`
- Code reviewer: `codex:gpt-6-luna`, effort medium, `codex exec -s read-only`, slices of at most 140 diff lines (L513)
- Review cap: 5 (Full)
- Finish: push + draft PR to `staging` + CI check
- GitHub tracking: yes
- Team mode: team (`docs/team.md` at `origin/staging`)
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=n/a; QA=Mikael`
- QA report: `docs/qa/2026-12-17-item-s12a.md` (black box AC1–AC23, AC30, AC31, AC34; white box BR1–BR13, BR20, BR21)
- Contract SHA: `n/a`
- Fork SHA: `PENDING`
- Base commit: `PENDING`
- Environment per track: `PENDING` (planned: be `flamboyan_s12` / `flamboyan_s12_test`; be-gate `flamboyan_s12_gate` / `flamboyan_s12_gate_test`; test Redis on port 6382 with distinct indexes per track; QA gate clones `flamboyan_s12_gate_a`, `flamboyan_s12_gate_b`)

## GitHub

- Milestone: #85
- Phase issues: SA #997 (closed), ARC #998, BE #999, FE #1000 (closed, `n/a`), QA #1001
- Issues: be #1002, be-gate #1003
- Branch cleanup: ask after merge (`POLICY.md`: auto-delete off)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `3e89b3eeb` | SA hand-off note | pass | README → SA hand-off note: every BR has an AC; rejecting rules have negative ACs; no screen |
| review-DESIGN | r1 | codex:gpt-6-luna medium | `b02223f92` | 3 slices | REVISE, 1 high + 5 medium | `docs/reviews/2026-12-17-item-s12-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6-luna medium | `cbb06f6c0` | delta | APPROVED, 0 open | `docs/reviews/2026-12-17-item-s12-design-r2.md` |
| self-review ARC | T4 | claude:claude-opus-5-5 | `5e4125e1b` → plan commit | plan checklist; plan-checks greps (no shared constant, constraint list, enum, route, or permission change; `apps/api/package.json` is the only shared file, one line per track) | pass | BR1–BR13, BR20, BR21 and AC1–AC23, AC30, AC31, AC34 each map to T6–T10, T12–T13; AC24–AC29, AC32, AC33 belong to S12b/S12d |
| review-PLAN | r1 | codex:gpt-6-luna medium | `eddced742` | 2 slices | REVISE, 1 high (rejected with evidence) + 4 medium | `docs/reviews/2026-12-17-item-s12a-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna medium | `de40e0ceb` | delta | APPROVED, 0 open | `docs/reviews/2026-12-17-item-s12a-plan-r2.md` |
| task | T6 | claude:sonnet (Orca) | `08477a87e` → `503f9e60d` | `bun run --cwd apps/api test src/test/scripts/item-migration/` (worker; rerun by orchestrator); `typecheck:heap`; `check:conventions` | 0; 0; 0 | RED 6 fail (missing modules) → GREEN 87 pass; orchestrator rerun 87 pass, 0 fail; worker used one python edit on `mapping-file.ts` (spec breach, output re-read, noted); worker findings: RM stock CHECK nonnegative (AC16 example), legacy condition documents have only final statuses, `*_identity_check` ties `item_id` to `stock_domain = ITEM` (open decision) |
| launch | T7, T12 | claude:sonnet (Orca) | `503f9e60d` | dispatch `ctx_e9618c95faff` (be), `ctx_fcf004cce6ca` (be-gate, worktree from `503f9e60d`) | – | specs `/tmp/item-s12-release/specs/t7.md`, `t12.md` |
| task | T7 | claude:sonnet (Orca) | `503f9e60d` → `ac51758f4` | item-migration tests; `typecheck:heap`; `check:conventions` | 0; 0; 0 | RED missing `apply.js` → GREEN 115 pass; orchestrator rerun 115 pass, 0 fail; gap: dry run misses FG/RM without category, unit, size (moved to T8) |
| task | T12 | claude:sonnet (Orca) | `503f9e60d` → `c162be4a5` | item-gate tests; `typecheck:heap` | 0; 0 | RED missing modules → GREEN 27 pass; orchestrator rerun 27 pass, 0 fail; worker did not read the full SKILL.md files and used one `sed -i` (spec breaches, noted); finding: `*_owner_check` forbids keeping the old key (Q22) |
| task | T13 | claude:sonnet (Orca) | `c162be4a5` → `097b9a5a7` | item-gate tests; `typecheck:heap` | 0; 0 | RED missing `compare.js` → GREEN 68 pass; orchestrator rerun 68 pass, 0 fail; worker read only part of `backend-testing` SKILL.md (spec breach, noted); F-T13-1: ID1 and ID6 ship with empty SKU lists (fix dispatched with T14) |
| launch | T13-fix, T14 | claude:sonnet (Orca) | `097b9a5a7` | dispatch `ctx_f573c5fae61d` | – | spec `/tmp/item-s12-release/specs/t14.md` |
| task | T13-fix | claude:sonnet (Orca) | `097b9a5a7` → `042ddf785` | item-gate tests; `typecheck:heap` | 0; 0 | break-and-restore RED 5 fail → GREEN 72 pass; F-T13-1 closed (paired FG SKUs from side A) |
| self-review BE (be-gate) | T14 | claude:sonnet (Orca) | `503f9e60d` → `9f81499df` | `backend-security-review` (full SKILL.md, gate-protocol, owasp) | pass | `docs/reviews/2026-12-17-item-s12a-be-gate-security.md`: no red; 3 yellow S21 (API port, DB host, redirect) accepted → continuation |
| continuation | be-gate | claude:sonnet (Orca) | `9f81499df` → `05a0b0752`, `43b7c5526` | item-gate tests; `typecheck:heap`; `check:conventions` | 0; 0; 0 | RED 7 fail → GREEN 80 pass; orchestrator rerun 80 pass, 0 fail; S21 findings (API port 3101/3102, local DB host, `redirect: "error"`) fixed; evidence `Status: PASS`, Re-review at `05a0b0752`; track settled |
| review-CODE be-gate | r1 | codex:gpt-6-luna medium, then high | `43b7c5526` | 3 slices, chunks ≤140 lines; attempt 1 (medium) BLOCKED unread, attempt 2 (high) | REVISE, 2 medium open | `docs/reviews/2026-12-17-item-s12a-code-be-gate-r1.md` |
| task | T8 | claude:sonnet (Orca) | `2a11da5cf` → `d94b67d8d` | item-migration tests; `typecheck:heap`; `check:conventions` | 0; 0; 0 | RED 16+2 fail → GREEN 134 pass; orchestrator rerun 134 pass, 0 fail; 22 tables swap keys (Q22), blockers KEY_COLLISION and ITEM_INCOMPLETE added, report `item_map`; PO line unit = item unit, ratio 1/1 (data.md); AC19 reworded (no real collision possible from legacy data); worker did not re-read SKILL.md files (noted) |
| task | T9 | claude:sonnet (Orca) | `b4995a20a` → `e3f5c0b84` | item-migration tests; `typecheck:heap` | 0; 0 | RED missing `stage-stock.js` → GREEN 146 pass; orchestrator rerun 146 pass, 0 fail; no idempotency keys on entries (BR12 and the advisory lock guard a second run); open edge: fractional qty on an FG item and a disallowed condition at an outlet throw in the ledger without a dry-run blocker (to T10); one `sed` and one piped test run (L110 slips, noted) |
| fix | be-gate r1 | claude:sonnet (Orca) | `43b7c5526` → `d7aceee32`, `3f28946d4` | item-gate tests; `typecheck:heap`; `check:conventions` | 0; 0; 0 | c1-F1 side binding, c1-F2 request timeout; orchestrator rerun 86 pass, 0 fail; duplicate mapping rows already refused (`mapping-file.ts:58-63`); one heredoc append of tests (L110 slip, noted) |
| review-CODE be-gate | r2 | codex:gpt-6-luna high | `3f28946d4` | delta | APPROVED, 0 open | `docs/reviews/2026-12-17-item-s12a-code-be-gate-r2.md` |
| task | T10 | claude:sonnet (Orca) | `49485dbd6` → `c9610c2d9` | dry run, mapping, `--apply` on `flamboyan_s12`, second `--apply`; item-migration tests; `typecheck:heap` | 0 (apply), 1 (second apply, AB1); 0; 0 | Dry run 12 blockers (8 SKU collision, 2 no barcode, 2 no preferred); first apply rolled back on 4 supplier rows with `lead_time` 0 → LEAD_TIME mapping kind + 5 blockers added (tests RED 6 → GREEN 158); second apply: 762 items (374 FG, 388 RM), every control total OK, about 1 s; orchestrator rerun 158 pass, 0 fail; output `/tmp/item-s12-release/rehearsal/` |
| self-review BE (be) | T11 | claude:sonnet (Orca) | `57b93e122` → `d83b7a5d1` | `backend-security-review` (full); item-migration tests; `typecheck:heap` | 0; 0 | `docs/reviews/2026-12-17-item-s12a-be-security.md`: no red; 5 yellow, 3 green; all accepted (4 in part: host line only, no `--confirm-host`; 7 as is) → continuation |
| continuation | be | claude:sonnet (Orca) | `d83b7a5d1` → `25b703659`, `04467e1f1` | item-migration tests; `typecheck:heap`; `check:conventions` | 0; 0; 0 | RED missing exports → GREEN 171 pass (13 hardening tests; lock tests mutation-checked); orchestrator rerun 171 pass, 0 fail; evidence `Status: PASS`; track settled |
| review-CODE be | r1 | codex:gpt-6-luna high | `04467e1f1` | 5 slices, chunks ≤140 lines | REVISE, 6 medium + 1 low accepted, 1 low rejected | `docs/reviews/2026-12-17-item-s12a-code-be-r1.md` |
| fix | be r1 | claude:sonnet (Orca) | `04467e1f1` → `66c64b444` | item-migration tests; `typecheck:heap`; `check:conventions` | 0; 0; 0 | 6 medium + 1 low fixed; orchestrator rerun 184 pass, 0 fail |
| review-CODE be | r2 | codex:gpt-6-luna high | `66c64b444` | delta | REVISE, 1 low only (= APPROVED); low fixed by dispatch | `docs/reviews/2026-12-17-item-s12a-code-be-r2.md` |
| fix | be r2 low | claude:sonnet (Orca) | `66c64b444` → `1f9742aa6` | item-migration tests; `typecheck:heap`; `check:conventions` | 0; 0; 0 | category name measured with the JS trim rule; orchestrator rerun 185 pass, 0 fail; one `sed` rename (L110 slip, noted) |
| merge | T15 | orchestrator | `c74b57999` (be-gate), `0781ad023` (be) | `git merge --no-ff` | 0 | both tracks in `feature/item-s12-release`; no conflict (`apps/api/package.json` holds `item:migrate` and `item:gate`) |
| records | T16 | orchestrator (ARC) | – | module docs S12a `implemented`, `slices-todo.md` S12 status, PRD row `qa` / `Next: QA`, lesson L574 | – | this commit |
| verify baseline | O7 | orchestrator | `b52fb78b5` | `check:bun`; `apps/api gate` (NODE_OPTIONS 8192); `apps/api test` (parallel, full); `check-parity --strict`; `check:security` (base `2e12429b6`) | 0; 0; 0; 0; 0 | arch 126 pass + tsc; 13654 pass, 0 fail, 865 files; parity 0 error; security-quality PASS (73 files) |
| review-CODE branch | r1 | codex:gpt-6-luna high | `0e8060e30` | 8 slices, chunks ≤140 lines | REVISE, 1 high (g2-F1 ID1 too broad), 7 slices APPROVED | `docs/reviews/2026-12-17-item-s12a-code-branch-r1.md` |
| fix | branch r1 | claude:sonnet (Orca) | `cba2ef412` → `6557d025e`, `00686d751` | item-gate tests; `typecheck:heap`; `check:conventions` | 0; 0; 0 | ID1 limited to flagged paired FG `recommendation_quantity`; RED 5 → GREEN 89; orchestrator rerun 89 pass; merged `af416c631` |
| review-CODE branch | r2 | codex:gpt-6-luna high | `af416c631` | delta | REVISE, 1 high outside delta (ID6-BOM too broad) | `docs/reviews/2026-12-17-item-s12a-code-branch-r2.md` |
| fix | branch r2 | claude:sonnet (Orca) | `449de472f` → `20e23b734`, `07b68530a` | item-gate tests; `typecheck:heap`; `check:conventions` | 0; 0; 0 | ID6-BOM value-based (self-line contribution); 94 pass; orchestrator rerun 94 pass; merged `be9aa67fc`; one piped RED run (L110 slip, noted) |
| review-CODE branch | r3 | codex:gpt-6-luna high | `be9aa67fc` | delta | REVISE, 1 medium (rounding rule differs) | `docs/reviews/2026-12-17-item-s12a-code-branch-r3.md` |
| fix | branch r3 | claude:sonnet (Orca) | `abd47a391` → `c9383e011`, `3089f3506` | item-gate tests; `typecheck:heap`; `check:conventions` | 0; 0; 0 | one rounding rule (`normalizeValue`); 95 pass; orchestrator rerun 95 pass; merged `ba974caf8` |
| review-CODE branch | r4 | codex:gpt-6-luna high | `ba974caf8` | delta | APPROVED, 0 open | `docs/reviews/2026-12-17-item-s12a-code-branch-r4.md` |
| hand-off | T17 | orchestrator (ARC) | `ba974caf8` | records done (T16), CODE branch APPROVED | – | next QA (Mikael) |
| QA black box | T18 (run 1) | claude:sonnet (subagent, QA harness) | `cdf279a46` | harness `.design-board/qa/item-s12a/` (run.ts, run-gate.ts, run-e2e.ts) on `flamboyan_s12`, scratch copies, `gate_a` (origin/main build, port 3101) and `gate_b` (branch build, port 3102) | – | 42 of 43 PASS; BB40 FAIL (gate RM run 409 in FG forecast mode); findings Q1 high, Q2 high (mapping join), Q3 medium (ID7), Q4 low (label), Q5 to S12c (204 result GAPs in the dev e2e run) |
| fix | QA Q4 | claude:sonnet (Orca) | `bcbb3b201` → `c7ac0c459` | item-migration tests; `typecheck:heap`; `check:conventions` | 0; 0; 0 | stable label for an RM without a barcode; orchestrator rerun 190 pass; worker used perl and sed (L110 slip, repeated; noted) |
| fix | QA Q1–Q3 | claude:sonnet (Orca) | `431e08607` → `0bf4f50fe`, `ac404c9e0`; `fb2d41c64`, `71b7eaaad` | item-gate tests; `typecheck:heap`; `check:conventions` | 0; 0; 0 | FG-mode RM run skip and error codes, mapping join by source type and id (incl. NULL and blank barcodes), ID7; 118 pass |
| review-CODE branch | r5 | codex:gpt-6-luna high | `62c4221bc` | 3 slices | REVISE, 2 medium + 1 low | `docs/reviews/2026-12-17-item-s12a-code-branch-r5.md` |
| fix | branch r5 | claude:sonnet (Orca) | `18ddb089c`, `43d29bbb9`; `70fc85039` | item-gate and item-migration tests; `typecheck:heap` | 0; 0 | RM result join by slug → id, ID7 for paired RM, console run state, SKU_MISSING label; 127 and 190 pass; merged `8158e8626` |
| review-CODE branch | r6 | codex:gpt-6-luna high | `8158e8626` | delta | APPROVED, 0 open | `docs/reviews/2026-12-17-item-s12a-code-branch-r6.md` |
| QA black box | T18 (runs 2, 3) | claude:sonnet (subagent, QA harness) | `62c4221bc`, `8158e8626` | harness reruns; gate end to end in production and RM Issuance modes | – | run 2: 43/43 PASS; run 3: BB25, BB40, BB41, BB43 PASS; dev gate GAPs (171 production mode) are S12c input |
| QA white box | T19 | claude:claude-opus-5-5 (QA) | `8158e8626` | WB1–WB15 per BR, exact test titles checked by script | – | `docs/qa/2026-12-17-item-s12a.md` |
| self-review QA | T20 | claude:claude-opus-5-5 (QA) | `8158e8626` | `docs/qa/README.md` checklist | pass | every S12a AC has a BB case, every S12a BR a WB row, every finding a status; QA final review next |
| review-QA final | r1 | codex:gpt-6-luna high | `b7158849b` | QA report, ledger, reviews | APPROVED, 2 low (fixed) | `docs/reviews/2026-12-17-item-s12a-qa-final-r1.md` |
| review-QA final | r2 | codex:gpt-6-luna high | delta after r1 | delta | 1 low only (= APPROVED); link fixed and checked | `docs/reviews/2026-12-17-item-s12a-qa-final-r2.md` |
| hand-off | T21 | QA (Mikael) | this commit | QA sign-off in `docs/qa/2026-12-17-item-s12a.md`; next `branch-finish` | – | end stop to the user |
| lessons close-out | – | orchestrator | – | `lessons.ts check` | 0 | New: L574 (design read target CHECKs: Q21, Q22, lead time). Repeats, no new lesson: L110 (worker edits with sed, perl, python, heredoc; piped test runs; skipped SKILL.md reads), L557 (Codex CODE slice at medium effort read chunks in one command and stopped), L513 (chunked diffs). Every accepted review finding is fixed in the ledger rows above. Lessons: L574 |
| verify final | branch-finish §2 | orchestrator | `478cd8a24` | `check:bun`; `apps/api gate`; `apps/api test` (parallel, full); `check-parity --strict`; `check:security`; `apps/api build`; `apps/web typecheck`; arch tests without env files (L065) | 0 each | arch 126 pass + tsc; 13700 pass, 0 fail, 865 files; parity 0 error; security-quality PASS (84 files); arch without env 126 pass. Later commit `fa1c6a880` changes only the ledger and lesson text |
| CI | PR #1004 | GitHub Actions | `bdda4dbd4` | SOP Gate after ready for review | sop-gate failure (billing annotation: job not started); backend-integration failure | changes, workflow, positions, SECURITY QUALITY, backend-migration success; backend-integration `test:serial` 4 fail in item-migration tests: absolute category counts broken by legacy categories that earlier files leave (L573 repeat); fix dispatch `ctx_7940591472f7` |
| fix | CI test:serial | claude:sonnet (Orca) | `034fabc77` → `89866a8e7` | stray-category repro (4 fail → 0); full `test:serial` | 0 (folder); 1 fail outside the folder | category counts relative to the legacy names present (tests only); full serial 13699 pass, 1 timeout in `purchase/po/candidates/candidates.service.test.ts` under host load; orchestrator rerun of that file alone 27 pass, 0 fail; item-migration 190 pass |
| CI | PR #1004 | GitHub Actions | `6e3aa4dc3` | SOP Gate | ci-ok failure only through sop-gate (billing annotation: job not started) | changes, workflow, positions, SECURITY QUALITY, backend-integration (test:serial), backend-migration success; frontend-ui skipped (path filter) |
| review-CODE | CI fix | codex:gpt-6-luna high | `6e3aa4dc3` | delta bdda4dbd4..6e3aa4dc3 (tests) | APPROVED, 0 open | `docs/reviews/2026-12-18-item-s12a-ci-fix-r1.md` |

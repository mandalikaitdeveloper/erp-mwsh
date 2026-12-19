# Plan: Item S12c-2 — production clone rehearsal and final release gate

Date: 2026-12-19 · Branch: `feature/item-s12c2-rehearsal` (flow §2.0) · Tier: Full
Modules: [item release](../modules/item/release/README.md) ([data](../modules/item/release/data.md), [flow](../modules/item/release/flow.md), [runbook](../modules/item/release/runbook.md), [gap analysis](../modules/item/release/gap-analysis.md)), [ADR 0031](../architecture/0031-item-release-migration.md)

## Change brief

`staging` holds S12a (#1004), S12c-1 (#1012), and S12b (#1013) at `0af75e63a`. The release gate ended with 0 GAP on
development clones in both forecast modes ([gap-analysis.md §1](../modules/item/release/gap-analysis.md#1-result)).
The runbook (§2 step 1) requires the same run on a fresh production clone before release 1. BR21 applies again there.

S12c-2 does five things:
1. Take one read-only dump of each production database (the user types the SSH password). The server holds three
   deployments, `mandalika`, `flamboyan`, and `performance`, all on the same `main` build (N13).
2. Restore it into the two gate clones: side A keeps the production schema (`origin/main` build); side B gets every
   `staging` migration and then `item:migrate --apply` with the production mapping file.
3. Write the production mapping file with the user (runbook §5) from the dry-run blocker list.
4. Run `item:gate` in production mode and in RM Issuance mode (runbook §6). The user decides each GAP (BR21).
5. Record the result: GAP report, control totals, timing on production size, and the QA report (black box AC1–AC35
   on the production clone). Then the user decides release 1.

Non-goals: the production deploy and the cutover (the user's step, ASSUMPTION A4); S12d (BR17, after release 1 is
stable); the deferred follow-ups of the S12 brief. No product code is planned. A defect that the gate finds goes to the
user at a decision stop (T14) and gets its own task with a Plan stop, or its own branch.

No Prisma schema change, no `@erp/shared` change, no endpoint, no screen. No contract lock. Inspected: the S12 README
BR1–BR21 and AC1–AC35, runbook §1–§8, `apps/api/scripts/item-migration/args.ts` (`--apply` needs `--confirm-db`),
`apps/api/scripts/item-gate/allow-list.ts` (only `flamboyan_s12_gate_a`, `flamboyan_s12_gate_b` on localhost).

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA. `FE` is `n/a`.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready 2026-12-17 (`3e89b3eeb`, S12 README BR13, BR20, BR21) | ARC (Mikael) |
| ARC | Mikael | T4–T5, T13, T14, T18–T19 | Start bundle approved, `self-review ARC` row; decision records; records: rehearsal result, runbook, statuses | BE (Mikael); after T19: QA (Mikael) |
| BE | Mikael | T6–T12, T15–T17, T24–T32 | Dump, clones, builds, mapping file, script apply, gate in both modes, security self-review | ARC (Mikael) |
| FE | n/a | – | – | – |
| QA | Mikael | T20–T23 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop, release 1 decision) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/item/release/README.md` | `feature-discovery` | – | Ready 2026-12-17 (`3e89b3eeb`); BR13, BR20, BR21 and README "QA scope" cover S12c-2 | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` (copied from the S12 SA hand-off note) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off `3e89b3eeb`, next ARC | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist; every runbook §6 step and every AC of the QA scope maps to a task | T3 |
| T5 | docs | ARC | hand-off | `docs/plans/2026-12-19-item-s12c2-rehearsal.md`, `docs/prd/README.md` (S12 row: S12c-2 plan link; status stays `qa`) | none (hand-off) | – | Approval commit `docs(plan): item S12c-2 approved` is the hand-off SHA; next BE | T4 |
| T6 | be | BE | production dump | `/tmp/item-s12c2/prod/` (mode 0700; not committed) | `backend-database` | D09 | Production access stop answered yes (N1); the user opens the SSH master and types the password; one `pg_dump --format=custom` in a read-only session (N2); `pg_restore --list` reads the file; file mode 0600 and its SHA-256 recorded; the command log shows no write statement on production; the last applied migration name of production is recorded | T5 |
| T7 | be | BE | clones | `/tmp/item-s12c2/<deployment>/` (logs, row counts) | `backend-database` | D09 | `flamboyan_s12_gate_a` and `flamboyan_s12_gate_b` restored from the T6 dump (N3); `prisma migrate status` of the `origin/main` checkout on clone A says up to date (production schema = `main`), or the difference is listed and goes to T13; row counts of every table equal on both clones | T6 |
| T8 | be | BE | side A build | detached worktree of `origin/main` under `/tmp/item-s12c2/side-a/` (N4) | `backend-dev-flow` | – | API on port 3101 with its worker against clone A answers `GET /health` 200; log shows the worker connected; Redis on 6382 index 13 (N4); dummy S3 settings (L058) | T7 |
| T9 | be | BE | migrations and dry run | `/tmp/item-s12c2/<deployment>/b/` (logs, dry-run report) | `backend-database` | D09 | Target check before each command (N12): host `localhost` or `127.0.0.1` and database `flamboyan_s12_gate_b`, else stop; `prisma migrate deploy` of this branch on clone B (timed, N5); `migrate status` up to date; `bun run --cwd apps/api item:migrate` dry run (timed) writes nothing (row count of `items` 0 after the run); the blocker list is saved with one row per blocker and its code from data.md §4 | T7 |
| T10 | be | BE | mapping file | `/tmp/item-s12c2/<deployment>/mapping.csv` (mode 0600; not committed, runbook §5) | `backend-database` | – | One row per blocker that the mapping file resolves, from the user's T13 answers; the dry run with `--mapping` lists 0 blockers; a row for a source without a blocker is refused (the script check), so no extra row exists | T13 |
| T11 | be | BE | script apply and side B build | `/tmp/item-s12c2/<deployment>/b/` (apply report, control totals) | `backend-database` | D09 | Target check of N12 passes first; `item:migrate --apply --confirm-db flamboyan_s12_gate_b --mapping <file> --report <file>` (timed) exits 0; source and target control totals equal per stage (BR13); a second apply refuses with "Tabel item sudah berisi" (BR12); API on port 3102 with its worker on clone B answers `GET /health` 200 (Redis 6382 index 14) | T10 |
| T12 | be | BE | release gate | `/tmp/item-s12c2/<deployment>/gate/` (exports, reports) | `backend-testing` | – | Runbook §6 steps 4–8: token file for a system account on the clones only (mode 0600, N6); export and compare in production mode, then in RM Issuance mode (method `MODEL` and `fg_forecast_active` false together), with `--mapping`; saved settings restored on both clones and checked; every row of the "Intended differences applied" table of rule `ID1` read and explained by FG stock (N7); the "Corrected lines (Q30)" table read; the GAP count of each mode recorded | T11 |
| T13 | docs | ARC | decision stop | `docs/modules/item/release/README.md` (Clarifications) | none (decision stop) | – | Blocker round through AskUserQuestion after T9: one answer per blocker (mapping row value, or a fix in the old system with the rehearsal choice of N8), and one answer per T7 schema difference. Each answer is a Q row in the README Clarifications, committed before T10 | T7, T9 |
| T14 | docs | ARC | decision stop | `docs/modules/item/release/README.md` (Clarifications), the slice doc of each new intended difference | none (decision stop) | – | GAP round through AskUserQuestion after T12: one answer per GAP class (fix as a new task with its own Plan stop, or an intended difference with the rule the user names, BR21). Each answer is a Q row in the README Clarifications, committed before T15. Skipped when T12 finds 0 GAP in both modes | T12 |
| T24 | be | BE | gate rules (T14 decisions) | `apps/api/scripts/item-gate/export-results.ts`, `apps/api/scripts/item-gate/intended-relations.ts`, `apps/api/scripts/item-gate/intended-s12.json`, `apps/api/scripts/item-gate/intended-slices.json`, `apps/api/scripts/item-gate/intended.ts`, `apps/api/src/test/scripts/item-gate/`, `docs/modules/forecast/rm-items/README.md` (Intended differences rows), `docs/modules/item/release/data.md` §8 | `backend-testing` | – | Q35, Q37 (N14): tests fail first, then pass, one removed case and one kept case per rule: P (BR26a), R (ID5 own stock), S (own issuance outside ACTIVE and FAVOURITE), ID3 (category case merge), X1 with the MODEL M1 read (new export fields); the completeness test of `intended-slices.test.ts` passes with the new doc rows; `bun run --cwd apps/api test src/test/scripts/item-gate/`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api check:conventions` | T14 |
| T25 | be | BE | script: carried balance (Q38) | `apps/api/scripts/item-migration/stage-stock.ts`, `apps/api/scripts/item-migration/snapshot-quantities.ts`, the stock control total, `apps/api/src/test/scripts/item-migration/` | `backend-database`, `backend-testing` | D09, D13 | N15: tests fail first, then pass: a key with a November balance and no December row gets an IN movement of the November balance; a newer row (also 0) wins over an older one; the blockers (negative, fractional, condition) read the same carried balance; the source and target control totals use it; `bun run --cwd apps/api test src/test/scripts/item-migration/`; `bun run --cwd apps/api typecheck:heap` | T24 |
| T26 | be | BE | gate: carried balance on side A | `apps/api/scripts/item-gate/export-data.ts` (side A stock read), `apps/api/src/test/scripts/item-gate/export-data.test.ts` | `backend-testing` | D09 | N15: side A exports the same carried balance per key as T25 posts, so a carried key is equal on both sides and a missing one is a GAP; test fails first; item-gate tests; `typecheck:heap` | T25 |
| T28 | be | BE | script: skip Trash balances (Q40) | `apps/api/scripts/item-migration/` (stage-stock, snapshot-quantities, snapshot, report), `apps/api/scripts/item-gate/export-data.ts` (side A stock), their tests | `backend-database`, `backend-testing` | D09 | Tests fail first: a carried balance of an FG or RM in Trash is not posted; the dry run and the JSON report list each skipped key with SKU, location, condition, quantity; control totals: source = posted + skipped; side A gate export leaves out the stock of an item in Trash; item-migration and item-gate tests; `typecheck:heap` | T25, T26 |
| T29 | be | BE | gate rule C (Q41) | `apps/api/scripts/item-gate/intended-relations.ts`, `apps/api/scripts/item-gate/intended-slices.json`, `docs/modules/forecast/rm-items/README.md` (row ID11), `apps/api/src/test/scripts/item-gate/intended-slices.test.ts` | `backend-testing` | – | Tests fail first: an RM row whose stock B equals the exported item stock and is above stock A, with equal total and safety, and each recommendation = max(0, total + safety - stock - open PO - Di QC), leaves the report; a B value that the stock does not explain stays; completeness test passes; item-gate tests; `typecheck:heap` | T26 |
| T30 | be | BE | script: mapping kinds PAIR, UNIT, OTHERS (Q42) | `apps/api/scripts/item-migration/` (mapping-file, blockers, identity-map, stage-items and the stages that read the pair), their tests | `backend-database`, `backend-testing` | D09, D13 | N16: tests fail first: a `PAIR` row merges the RM into the FG item with the same SKU exactly as a legacy pair (stock, issuance, supplier, recipe, PO and other ADR 0029 keys; self line dropped) and resolves the `SKU_COLLISION` blocker; a `PAIR` with two units is refused unless a `UNIT` row of each side gives one unit; an `OTHERS` row sets the Others flag of a paired FG item; each row resolves exactly one open condition, an extra row is refused with its line; the legacy rows are not written (the script reads them only); control totals hold; item-migration tests; `typecheck:heap` | T29 |
| T31 | be | BE | gate: mapped pairs | `apps/api/scripts/item-gate/` (mapping, export side A pair list), its tests | `backend-testing` | – | N16: the gate joins a `PAIR`-mapped RM of side A to its side B FG item as a legacy pair (paired list, SKU rename), so the rehearsal compares like-for-like; tests fail first; item-gate tests; `typecheck:heap` | T30 |
| T32 | be | BE | rehearsal with the mapping kinds | `/tmp/item-s12c2/<deployment>/` | `backend-testing` | – | Clone B from the raw production dump (no data step), mapping file with the new rows; clone A with the data steps simulated through the `main` endpoints (clone only); apply, totals, gate in both modes on the three deployments: 0 GAP or a new class to the user; production untouched | T30, T31 |
| T27 | be | BE | rerun after T25–T26 | `/tmp/item-s12c2/<deployment>/` | `backend-testing` | – | Fresh clone B from each production dump with the rehearsal data steps, apply, gate both modes on the three deployments; control totals equal; 0 GAP, or each new class goes to the user (BR21) as in T14 | T25, T26, T28, T29 |
| T15 | be | BE | rerun | `/tmp/item-s12c2/<deployment>/gate/` | `backend-testing` | – | Only when T14 added a fix or a rule: the fix task is done with its own Verification, then T11 (fresh clone B when the script changed) and T12 run again; 0 GAP in both modes, or only GAP rows that the user accepted | T14, T24 |
| T16 | be | BE | self-review | – | `backend-security-review` | – | Ledger row `self-review BE`: no production write (command log), no secret printed (L372, L488, L498), dump and token files mode 0600 under `/tmp/item-s12c2/`, gate refusals intact; with a T15 code fix also `docs/reviews/2026-12-19-item-s12c2-be-security.md` with `Status: PASS` | T12, T15 |
| T17 | be | BE | hand-off | – | none (hand-off) | – | Rehearsal results under `/tmp/item-s12c2/`; next ARC | T16 |
| T18 | docs | ARC | docs | `docs/modules/item/release/rehearsal.md` (new, N9), `docs/modules/item/release/runbook.md` (§2 step 1 result, timing, §7 notes from the rehearsal), `docs/modules/item/release/README.md` (status), `docs/modules/item/release/gap-analysis.md` (link), `docs/modules/item/slices-todo.md` (S12 status), `docs/prd/README.md` (S12 row: S12c-2 records, `Next: QA`) | `module-documentation` | – | Links resolve; `rehearsal.md` holds the GAP counts, control totals, timings, blocker counts, mapping row counts per kind, and no personal data or secret (N9); `bun run check:workflow`; committed before the CODE branch review | T17 |
| T19 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T18 |
| T20 | qa | QA | black box | `docs/qa/2026-12-19-item-s12c2.md` → Black box | `backend-testing` | – | One BB case per AC1–AC35 on each production clone, from the evidence of N13 (N10); AC28, AC29 `n/a` (S12d not built); every other row PASS with its query or screen evidence | T19 |
| T21 | qa | QA | white box | `docs/qa/2026-12-19-item-s12c2.md` → White box, Security review | `backend-security-review`, `backend-code-review` | – | One WB row per BR1–BR21 with `path:line` on `staging` head and its test; BR17 `n/a` (S12d); the T16 self-review checked; CODE branch review `APPROVED` | T19 |
| T22 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review `APPROVED` | T20, T21 |
| T23 | qa | QA | hand-off | `docs/qa/2026-12-19-item-s12c2.md` → Sign-off | none (hand-off) | – | QA sign-off; `branch-finish` (push + draft PR to `staging`); end stop: the user decides release 1; cleanup choice for the clones, the dump, Redis 6382, and the side A worktree (N11) | T22 |

Notes:
- N1: Production access stop. Before T6 the session asks the user through AskUserQuestion. The session starts
  nothing on production before a yes. The user opens the master connection in a terminal and types the password:
  `ssh -M -S /tmp/erp-prod.sock -o ControlPersist=4h -p 26382 ubuntu@43.156.45.236`. The session reuses the socket.
  It never stores or prints the password. It reads server files only to find the database connection, and it never
  prints a line of an env file (L498).
- N2: The dump runs on the server and streams to the local file through the socket. It uses
  `PGOPTIONS='-c default_transaction_read_only=on'` and `pg_dump --format=custom --no-owner --no-acl`. No other
  command on production writes. The session runs no `psql` statement other than `SELECT` there. The dump holds
  production personal data: it stays under `/tmp/item-s12c2/prod/` with mode 0600 and is deleted at T23 after the
  user's choice.
- N3: Restore with `pg_restore --no-owner --no-acl --dbname <clone>` into a new empty database. Before `createdb`, the
  session checks that no database with that name exists; if one exists, it stops and asks (S12c-1 removed them). The
  clones run on the local Postgres only.
- N4: Side A: `git worktree add --detach /tmp/item-s12c2/side-a origin/main`, `bun install`, env files copied with
  `cp` and `chmod 600`, never printed. Redis: a new instance on port 6382 without persistence; side A index 13, side B
  index 14. Before the start, `redis-cli -p 6382 ping` must fail (no other instance) and every `REDIS_DB` of the
  local `apps/api/.env*` files is checked for port 6382. Servers start with `nohup` from this session's shell.
- N5: Timing. The session records the wall time of `migrate deploy`, the dry run, and `--apply` on clone B. Each
  becomes a line in runbook §7 so the user can size the window. The machine (local Mac) is named next to the numbers.
- N6: Token: a system account on the clones only, created on each clone with the same path as S12c-1. The file is mode
  0600 under `/tmp/item-s12c2/<deployment>/gate/`. It is never printed and never written to a report.
- N7: Rule `ID1` has no value relation (runbook §6 step 7). For each row it removes, the session compares the
  difference with the FG stock of that item (side A export `paired_fg_stock`). A row that FG stock does not explain
  goes to T14 as a GAP candidate.
- N8: A blocker that only the old system can fix (`SUPPLIER_DUPLICATE`, `STOCK_LOCATION_UNKNOWN`, issuance collision,
  fractional or invalid quantities, negative balance, open legacy documents). Production is never written by this
  session. T13 offers two choices:
  1. The user fixes it in production. Then the chain runs again from a new dump in this order: T6, T7 on new clones
     (the session drops only its own two clones after the user's yes), T8 restart on clone A, T9, then T13 again for
     the blocker list of the new dump, then T10, T11, T12. Earlier T13 answers do not carry over: each blocker of the
     new dry run gets its own answer. The old dump is deleted after the new one reads with `pg_restore --list`.
  2. The rehearsal applies the same fix with one SQL file on both clones, before T9 (side A and side B, so the gate
     compares equal data). After the file runs, a check query per fixed table returns equal row counts and equal
     sums of the changed columns on both clones, and the dry run no longer lists the blocker. The runbook lists the
     fix as a step before the window. The SQL file is kept under `/tmp/item-s12c2/` and its content is quoted in the
     T13 Q row.
- N9: `rehearsal.md` holds counts, codes, and timings. It holds no customer, supplier, or person name, no price, and
  no connection value. SKUs appear only where a GAP or a Q30 line needs them (the same level as gap-analysis.md).
- N10: Black box on the production clone. An AC whose example data is absent in production uses the closest real case
  (same rule) and names it; when no real case exists, the case cites the script or tool test and says "no production
  case". AC20 and AC22: AC20 is the second apply of T11; AC22 runs on clone B before T11 with a forced failure only
  when the script offers a safe hook; otherwise it cites the script test (S12a). AC24–AC27 run on this branch (arch,
  migration, seed tests); AC25 and AC26 also read the real production roles on clone B after `migrate deploy`.
- N11: Cleanup at T23 removes only what this session created: both clones, the dump, the token file, the mapping copy,
  the Redis 6382 instance, and the side A worktree. Each needs the user's yes. The mapping file goes to the deploy
  owner's storage first (runbook §5).
- N13: Three deployments (user 2026-12-19, Q33). T6 dumps all three in one production session. T7–T15 run once per
  deployment, in the order `mandalika`, `flamboyan`, `performance`. Each run reuses the clone names
  `flamboyan_s12_gate_a` and `flamboyan_s12_gate_b` (the gate allow list); before the next deployment, the session saves
  the results under `/tmp/item-s12c2/<deployment>/` and drops only its own two clones. Each deployment has its own
  mapping file, its own T13 and T14 rounds, and its own section in `rehearsal.md`. Every artefact of T7–T15 goes to `/tmp/item-s12c2/<deployment>/`.
  T8 keeps one side A worktree (`/tmp/item-s12c2/side-a`) for all three deployments: per deployment the session stops the
  side A API and worker before the clone drop and starts them again on the new clone A, with logs under
  `/tmp/item-s12c2/<deployment>/logs/`. The side B API and worker restart the same way.
  Black box evidence that needs a live clone is collected inside each deployment cycle, after T12 (or T15) and before
  the clones are dropped: the session runs the clone cases of N10 and saves their output under
  `/tmp/item-s12c2/<deployment>/bb/`. T20 later writes the QA report from these files and runs only the cases that need
  no clone (AC24–AC27 tests on this branch). The user may decide release 1 per deployment.
- N14: T24 rules (decisions Q35, Q37; investigation records in the ledger). P: a component of a flagged FG item (side B
  `plan_purchase`): side B need = Σ lines of the allocation of the gross forecast against the item stock left after the
  FG Forecast allocation plus the open PO (`recipe-bom.item.shared.ts:240`), side A as X1; the recommendation follows. R:
  a paired FG without `count_fg_stock_in_rm_planning`: total and safety equal, recommendation per side = max(0, total +
  safety − stock − open PO) from the exported fields. S: a paired FG outside ACTIVE and FAVOURITE: B safety − A safety =
  the item issuance in the safety window / W (W exported from the settings). ID3: side A and side B category equal after
  trim and case fold. X1-MODEL: the export adds `model_used`, `is_actionable`, `safety_stock_ratio`, `add_ss_ratio` per FG
  month from the API after the run (not the READ ONLY snapshot, which runs before the FG run); the X1 rebuild uses the M1
  read on a non-PERCENTAGE M1 row in FG Forecast mode, else the gross forecast. Every rule refuses a case it cannot rebuild
  exactly. After T24, T15 restores the saved clone dumps (`/tmp/item-s12c2/<deployment>/clone-{a,b}.dump`) and runs T12 again
  for `mandalika` and `performance`; `flamboyan` reruns compare on its saved exports.
- N15: Q38 changes BR9. The carried balance of a key = the row of the latest `period_month` up to the cutover month (a zero
  row of a newer month wins). The stage, the blockers of `snapshot-quantities.ts`, and the stock control totals read the
  same set. The gate side A stock export reads it too, so both sides compare the same balance. The planning of side A
  (`main`) may still read the cutover month only; a difference of the RM planning that this causes is a new class for the
  user (BR21), not hidden by a rule without a decision.
- N16: Q42. The data steps of the rehearsal (Q34 pairs, Q36 units and pairs, Q37 Others) become mapping rows; production stays
  untouched until the cutover, where the script applies them in its single transaction. Side A of the gate still needs the
  equivalent state: the rehearsal applies the same steps on clone A only through the `main` endpoints (as in T7–T12); clone
  B takes the raw dump and the mapping file. A `PAIR` row behaves as `raw_materials.paired_fg_id` does in the script today
  (identity map, D4); the script never writes the legacy tables.
- N12: `item:migrate` checks only the database name against `--confirm-db` (`apps/api/scripts/item-migration/args.ts:62`),
  not the host. Before T9, T11, and every rerun, the session parses the `DATABASE_URL` it passes with a URL parser and
  prints only host, port, and database name (L372). The run stops unless the host is `localhost` or `127.0.0.1` and the
  database is `flamboyan_s12_gate_b`. The URL is passed with `env DATABASE_URL=…` on the command, never from an env file
  that points elsewhere.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | Mikael (this session, inline) | `feature/item-s12c2-rehearsal`; side A under `/tmp/item-s12c2/side-a` (detached `origin/main`, never committed) | `/tmp/item-s12c2/`, the two clones `flamboyan_s12_gate_a`, `flamboyan_s12_gate_b`, Redis 6382 indexes 13 and 14; with a T15 fix: the paths of that task's own Plan stop | production (read-only dump only), `apps/`, `packages/` without a T15 Plan stop, `docs/modules/` |
| docs | ARC (this session) | `feature/item-s12c2-rehearsal` | `docs/modules/item/`, the slice doc of a T13 intended difference, `docs/prd/README.md`, this plan's ledger | `apps/`, `packages/` |
| qa | QA (this session) | `feature/item-s12c2-rehearsal`, after the records commit | `docs/qa/2026-12-19-item-s12c2.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (user start bundle 2026-12-19)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, effort high, `codex exec -s read-only`, parallel slices
- Main executor: `n/a` (no contract track)
- Per-position fields: `SA executor = claude:claude-opus-5-5; Contract executor = n/a; be executor = claude:claude-opus-5-5 (this session, user 2026-12-19 run shape Inline); fe executor = n/a; Code reviewer (branch) = codex:gpt-6-luna high; QA final reviewer = codex:gpt-6-luna high`
- Code reviewer: `codex:gpt-6-luna`, effort high, slices of at most 140 diff lines
- Review cap: 3 (user 2026-12-19)
- Finish: push + draft PR to `staging` + CI check
- GitHub tracking: yes
- Team mode: team
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=n/a; QA=Mikael`
- QA report: `docs/qa/2026-12-19-item-s12c2.md` (black box AC1–AC35 on the production clone; white box BR1–BR21)
- Contract SHA: `n/a`
- Fork SHA: `n/a` (inline, one branch)
- Base commit: `0af75e63a` (`origin/staging`, checked at approval)
- Environment per track: `PENDING` (planned: clones of N3, side A of N4, Redis 6382 indexes 13 and 14)

## GitHub

- Milestone: #88
- Issues: be #1014, QA #1015
- Branch cleanup: ask after merge (`POLICY.md`: auto-delete off)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `3e89b3eeb` | S12 SA hand-off note | pass | README → SA hand-off note |
| self-review ARC | T4 | claude:claude-opus-5-5 | plan commit | plan checklist; plan-checks greps (no code path, no hit) | pass | every runbook §6 step maps to T7–T12; every AC1–AC35 maps to T20 (AC28, AC29 n/a, S12d); BR13, BR20, BR21 map to T11, T12, T14, T15 |
| review-PLAN | r1 | codex:gpt-6-luna high | `463ad531e` | 1 slice | REVISE, 1 high + 1 medium accepted | `docs/reviews/2026-12-19-item-s12c2-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna high | `c1b6de0ef` | delta | REVISE, 1 medium (rerun order) accepted | `docs/reviews/2026-12-19-item-s12c2-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6-luna high | `dba8215f4` | delta | APPROVED, 0 open | `docs/reviews/2026-12-19-item-s12c2-plan-r3.md` |
| approval | T5 | user | `a30bf1d6b` | start bundle | – | plan approved, mode 1 (2026-12-19); milestone #88, issues #1014, #1015 |
| decision | T6 | user | `ab7467a0b` | deployment scope (Q33) | – | all three deployments, in the order mandalika, flamboyan, performance (N13) |
| task | T6 | claude:claude-opus-5-5 | – | read-only `pg_dump --format=custom` per database through the SSH master; master closed after | 0 | 3 dumps, mode 0600: mandalika 2.38 MB (1430 entries), flamboyan 0.79 MB (1425), performance 0.94 MB (1425); production: Postgres 18.6, build `210467dea`, last migration `20261214130000_tracking_production_batches` on all three |
| review-PLAN | r4–r6 | codex:gpt-6-luna high | `675c2d1e3` → `e9ef4d6da` | amendment Q33 | r4 REVISE 2 medium, r5 REVISE 1 medium, r6 APPROVED | `docs/reviews/2026-12-19-item-s12c2-plan-r{4,5}.md`; r6 record in the next commit |
| task | T7–T12 mandalika | claude:claude-opus-5-5 | `e9ef4d6da` | clones, side A (`origin/main` `3a20e5205`), migrate deploy (36, 0.96 s), dry run (17 blockers), Q34 pairs (main endpoint, both clones), mapping 9 rows, apply (1.42 s, 57/57 totals OK), second apply refused, gate both modes | – | production mode 74 GAP, RM Issuance 3 GAP → Q35 intended (rules in T15) |
| incident | T8 | claude:claude-opus-5-5 | – | worker side A on clone A | – | `rm-sheet-sync` read the real Google Sheet (clone holds production sheet ids, dev env holds Google credentials); 8 jobs failed on the header check, nothing written. Fix: every clone process runs with empty `GOOGLE_*` and supplier sync off. Lesson to write |
| task | T7–T12 flamboyan | claude:claude-opus-5-5 | – | same chain; 0 blockers; header-only mapping; apply (0.46 s, 71/71 OK) | 0 | 0 GAP in both modes (production setting MODEL, FG Forecast off) |
| task | T7–T12 performance | claude:claude-opus-5-5 | – | 8 SKU collisions → Q36 pairs (unit PCS for 3, same SQL on both clones), apply (0.50 s, 53/53 OK) | – | production mode 35 GAP, RM Issuance 14 GAP; classes under investigation |
| approval | T24 | user | `2ec183257` | Plan stop T24 | – | approved 2026-12-19, executor this session; mandalika Others pairs (73) stay, runbook notes a planner check of `safety_percentage` |
| task | T24 | claude:claude-opus-5-5 | `28ac740b4` → `97b5201cf` | item-gate tests; `typecheck:heap`; conventions | 0 | RED 10 fail → GREEN 215 pass; rules P, R, S, ID3, X1 with the MODEL M1 read; ID4 cover in the recommendation path; R accepts X3 totals; export holds M1 inputs and the build settings. Investigations (subagents, read only): S safety formula on both builds; X1-MODEL M1 read `recipe-bom.shared.ts:57-66` (B), `:83-92` (A) |
| task | T15 | claude:claude-opus-5-5 | `97b5201cf` | clone dumps restored (mandalika, flamboyan), performance live; fresh export both modes per deployment | 0 | **0 GAP in all 6 runs**; ID1 removed 0 rows in every report; Q30 table only on mandalika (63 lines; one strange old value KTP-PEL 0.001724, known since S12c-1); settings restored on every clone |
| self-review BE | T16 | claude:claude-opus-5-5 | `97b5201cf` | backend-security-review checklist | pass | `docs/reviews/2026-12-19-item-s12c2-be-security.md` Status PASS (2 low notes kept) |
| task | T18 | claude:claude-opus-5-5 | `08f52be74` | links; check:workflow; completeness test | 0 | `rehearsal.md` new; runbook §2 (step 1a data steps Q34, Q36, Q37; one mapping file per deployment; Q30 note), §6 (L575, settings), §7 (rehearsal Rollout note, mandalika Others note); README, gap-analysis, slices-todo, PRD row (Next: QA) |
| review-CODE be | r1 | codex:gpt-6-luna high | `97b5201cf` | 6 slices | REVISE: 4 medium + 1 low; 4 accepted, 1 rejected with reason | `docs/reviews/2026-12-19-item-s12c2-code-be-r1.md`; fix `5cb8b1120`; gate rerun 0 GAP × 6 |
| review-CODE be | r2 | codex:gpt-6-luna high | `5cb8b1120` | delta, 2 slices | APPROVED | `docs/reviews/2026-12-19-item-s12c2-code-be-r2.md` |
| hand-off | T17 | claude:claude-opus-5-5 | `5cb8b1120` | – | – | BE track done on the branch (inline); CODE track review APPROVED; next ARC records (T18 done in `98291ea6d`) |
| hand-off | T19 | claude:claude-opus-5-5 | – | – | – | records committed; next QA |
| approval | T25–T27 | user | `b08126402` | Plan stop T25–T27 | – | approved 2026-12-19; executor T25, T26: claude:sonnet (subagent of this session); T27: this session |
| task | T25, T26 | claude:sonnet (subagent) | `21b4df086` → `d7449b807`, `838d071b9` | item-migration and item-gate tests; `typecheck:heap`; conventions | 0 | RED 8 of 9 new + 1 gate → GREEN 439 pass; `carried-stock.ts` (DISTINCT ON latest month ≤ cutover) used by the stage, blockers, totals, and the gate side A export; rerun by this session: 439 pass |
| task | T27 (run 1) | claude:claude-opus-5-5 | `838d071b9` | t27.sh per deployment | 3 | flamboyan 0/0; mandalika FG mode 0, RM Issuance 38 GAP (all = carried stock, Q41); performance apply exit 3 `Item tidak ditemukan` (carried stock of 2 FG in Trash, Q40); rollback, nothing written |
| approval | T28, T29 | user | – | Q40, Q41 answers name the tasks | – | approved 2026-12-19; executor claude:sonnet (subagent) |
| task | T28, T29 | claude:sonnet (subagent) | `a10f5bf86` → `769aa88ad`, `d9d1631fd` | item-migration and item-gate tests; `typecheck:heap`; conventions | 0 | RED 8 + 4 → GREEN 452 pass; Trash balances skipped and listed (`stock_skipped_trash_rows`, `_qty` totals); side A gate export skips them; rule C `carried_stock_recommendation` and rm-items ID11; rerun by this session: 452 pass |
| task | T27 (run 2) | claude:claude-opus-5-5 | `d9d1631fd` → fix `d49eeda31` | t27.sh per deployment; compare | 0 | totals 59/59, 73/73, 56/56; performance lists 2 Trash keys (25,000); mandalika RM Issuance 2 GAP left (FO-FEE, FO-ONL) at a .xx5 rounding boundary → R, S, C compare within TOLERANCE (RED boundary test → GREEN 225); **0 GAP in all 6 runs**; ID1 removed 0 |
| task | T18 (update) | claude:claude-opus-5-5 | `d49eeda31` | links; check:workflow | 0 | rehearsal.md, runbook (Q39 role rename, Q40 Trash list, carried stock note), data.md BR9 rows |
| review-CODE be | r3 | codex:gpt-6-luna high | `d49eeda31` | 7 slices (T25–T29) | REVISE: 3 high, 4 medium, 6 low; all accepted | `docs/reviews/2026-12-19-item-s12c2-code-be-r3.md`; fix `3bcc4800d` (claude:sonnet) |
| task | T27 (run 3) | claude:claude-opus-5-5 | `3bcc4800d` | t27.sh per deployment | 0 | totals 61/61, 75/75, 58/58 incl. stock key hashes; 0 GAP in all 6 runs; rule C (ID11) removes 38 (mandalika) and 8 (performance) RM Issuance rows; ID1 0 |
| self-review BE | T16 (re-review) | claude:claude-opus-5-5 | `3bcc4800d` | backend-security-review on the new SQL | pass | evidence updated, Status PASS (`cd0b70f4d`) |
| review-CODE be | r4 | codex:gpt-6-luna high | `3bcc4800d` | delta, 4 slices | REVISE: 1 medium (rule C factor tolerance) accepted | `docs/reviews/2026-12-19-item-s12c2-code-be-r4.md`; fix `6b14a8aac` (2 RED tests → 465 pass; recompare 0 GAP × 6) |
| review-CODE be | r5 | codex:gpt-6-luna high | `6b14a8aac` | delta | APPROVED | `docs/reviews/2026-12-19-item-s12c2-code-be-r5.md` |
| task | T20, T21 | claude:claude-opus-5-5 (+ read-only evidence subagent) | `6b14a8aac` | black box on the three clones; white box BR1–BR21 | – | `docs/qa/2026-12-19-item-s12c2.md`: 69 PASS, 0 FAIL, 30 n/a (cited tests, S12d); WB 20 PASS, 1 n/a (BR17); Q1 high fixed (Q38–Q41), Q2 accepted, Q3, Q4 low; Result PENDING (user black box sign-off). Evidence `.design-board/qa/item-s12c2/` |
| verify | branch-finish | claude:claude-opus-5-5 | `0cd85ca1a` | check:bun; API gate (conventions, arch, typecheck); full API suite; check:security; parity strict; commit-msg; plan-gate; golden; lessons; workflow; positions | 1 | gate exit 0; suite 12130 pass, 1 fail (`item-opname.start.test.ts` held-lock race, module untouched by this branch; the file passes 23/23 three times alone: flaky under parallel load, no lesson); security PASS (47 files); parity 0 error; other checks ok. No migration, no contract, no web change |
| review-QA | final r1 | codex:gpt-6-luna high | `f8f0ba883` | – | REVISE: F1 accepted (no PENDING in team mode), F2 self-review row accepted, WB17 rejected with reason | `docs/reviews/2026-12-19-item-s12c2-qa-final-r1.md` |
| approval | T30–T32 | user | `b7b0e53ec` | Plan stop T30–T32 | – | approved 2026-12-19; executor T30, T31 claude:sonnet (subagent), T32 this session; the QA sign-off of the earlier state is superseded: QA rechecks the affected rows and asks the sign-off again |
| task | T30, T31 | claude:sonnet (subagent) | `def49fca8` → `d27644780`, `9057ff225` | item-migration and item-gate tests; `typecheck:heap`; conventions | 0 | RED 15/25 + 4/5 → GREEN 495 pass; PAIR, UNIT, OTHERS through a transaction-local overlay (`pairedFgSql`), legacy rows never written (test asserts `paired_fg_id`, unit, `is_others`, `updated_at` unchanged); gate unions mapped pairs; data.md §3 |
| task | T32 | claude:claude-opus-5-5 | `9057ff225` | t32.sh per deployment: clone B raw dump + mapping v2 (mandalika 17 rows, performance 29 rows); clone A steps simulated locally | 0 | totals 61/61, 75/75, 58/58; clone B legacy unchanged after apply (paired 77 / 12, Others FG as dumped); **0 GAP in all 6 runs**; production untouched |
| review-CODE be | r6 | codex:gpt-6-luna high | `9057ff225` | 9 slices (T30, T31) | REVISE: UNIT effective units accepted (fix `324ad93dd`); duplicate rows, uuid cast, side A export rejected with reasons | `docs/reviews/2026-12-19-item-s12c2-code-be-r6.md`; T32 performance rerun 0 GAP |
| review-CODE be | r7 | codex:gpt-6-luna high | `324ad93dd` | delta | APPROVED | `/tmp/item-s12c2/review/code7.out` (record in `docs/reviews/2026-12-19-item-s12c2-code-be-r7.md`) |
| self-review BE | T16 (re-review 2) | claude:claude-opus-5-5 | `324ad93dd` | backend-security-review on T30, T31 | pass | evidence updated, Status PASS |
| verify | branch-finish (2) | claude:claude-opus-5-5 | `fbfdbe853` | API gate; full API suite | 0 | gate exit 0; suite 12166 pass, 0 fail |
| task | T20, T21 (update) | claude:claude-opus-5-5 | `fbfdbe853` | QA report regenerated for the T32 state | – | 71 PASS, 0 FAIL, 30 n/a; Q5 (production data steps) fixed by Q42; WB2 covers PAIR rows; Result PENDING until the QA holder's sign-off |
| review-QA | final r2 | codex:gpt-6-luna high | `cbbe2d9dc` | – | APPROVED | `docs/reviews/2026-12-19-item-s12c2-qa-final-r2.md` |
| self-review QA | T22 | claude:claude-opus-5-5 | `cbbe2d9dc` | docs/qa/README.md checklist | pass | every AC1–AC35 has a BB row (n/a with a cited test where no production case), every BR1–BR21 a WB row (BR17 n/a, S12d), every finding has a status, QA final review APPROVED, sign-off by the QA holder 2026-12-19 |
| hand-off | T23 | claude:claude-opus-5-5 | – | branch-finish: push + draft PR to `staging` | – | end stop: the user; production untouched, PR targets `staging` only |

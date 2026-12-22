# Plan: back-merge main (QC Incoming #1027, QC special test #1037) into staging, on items

Date: 2026-12-22 · Branch: `feature/qc-back-merge-incoming-special` (flow §2.0) · Tier: Full (5 migrations, shared contract, port from the RM model to items, cross-module notification) · Job: feature
Modules (from main): [qc/incoming-item](../modules/qc/incoming-item/README.md), [qc/receive-quantity-difference](../modules/qc/receive-quantity-difference/README.md), [qc/special-test](../modules/qc/special-test/README.md), [qc/final-decision](../modules/qc/final-decision/README.md) BR54–BR62, [notification](../modules/notification/README.md)

## Discovery

### Problem and impact

- Problem: `origin/main` `63743280d` holds PR #1027 (QC Incoming: item names in the list, receive with a quantity difference, batch per box line, internal batch number) and PR #1037 (QC special test, Uji Khusus). `staging` `50e233fcc` does not. Main builds them on the RM model (`rm_id`, `raw_materials`) and on the old `sj_` names. Staging QC runs on items (#1030) and on the S12f names (`delivery_note`, `pic`).
- Who: QC staff, purchasing staff who get the difference notification, and every developer who merges into `staging` next. The next release PR (`staging` → `main`) needs `staging` to contain `main`.
- Outcome: `staging` has the #1027 and #1037 behavior on items and on the S12f names, and keeps every staging-only behavior.
- Success signal: no conflict marker; the #1027 and #1037 tests pass on `staging` after the port; the AC58 `rg` of S12f finds nothing; the frozen-table arch test passes; every gate of the backend and frontend Definition of done is green.
- Non-goals: no new behavior beyond #1027 and #1037; no change to `main`; no production deploy (the user owns it); #1029 (closed, not merged) stays out.
- Affected modules: qc (incoming, internal, issue, penyerahan, sampling-standard), notification (`me/notification`), purchase (reject follow-up, coverage utils), shared (qc incoming and issue schemas, enums), web (qc incoming, issue, penyerahan, sampling standard, prints), docs, lessons.

### Codebase findings (checked 2026-12-22; merge base `ed062d6ff`, the #995 merge)

- Main since the base: 362 commits (no merges), 376 files, +32518/−1495. Production code: `apps/api/src/modules` 30 files (+1421/−307).
- Trial merge (`git merge-tree --write-tree HEAD origin/main`): 62 paths, 59 content and 3 modify/delete. API 28 (17 module, 11 test), web 21, shared 4, docs 9. List: `/tmp/qc-back-merge-1027/conflicts.txt`. `schema.prisma` merges without a conflict.
- modify/delete: staging deleted `apps/api/src/test/qc/incoming/incoming.receive.test.ts` (#1030 moved it) and the folded lessons `L464`, `L485`; main edited them.
- Migrations from main: `20261221120000_qc_receive_notification_type`, `20261221120100_qc_receive_notification`, `20261221120200_qc_internal_batch`, `20261221152204_qc_special_test_event`, `20261221152205_qc_special_test`. The first three sort before the staging newest `20261221150100_item_s12f_english_names`.
- The 5 main migration files apply without an error, in order, on a database at the `staging` head (`flamboyan_qcbm`, 2026-12-22). They name no `rm_id`, `raw_materials`, `sj_`, or `pj_`.
- The 5 migrations redefine `qc_lots_quality_status_check`, `notifications_source_check`, `qc_sampling_standard_events_states_check`, and `qc_sampling_standards_state_guard`. The `staging` versions before them equal the `main` versions before them (staging `20261221090300`, `20261221090100`, `20261210090100`), so main's new versions drop no staging rule.
- Precedent: the #995 back-merge renamed the 12 main migrations after the staging newest, because production had not applied them (`docs/plans/2026-12-21-back-merge-qc-final-decision.md` BR8, Q1; L138).
- RM model in main's added lines: 33. Production code has 1 (`qc/incoming/internal/incoming-read.shared.ts`); the other 32 are tests (`prisma.rawMaterial`, `rm_id` fixtures), 4 of them migration tests.
- Old names in main's added lines: 120 lines with `sj_`, `SURAT_JALAN`, or `matches_sj`; 0 with `pj_`. Web: `sj_number` 48, `sj_date` 37, `sj_files` 21, `sj_qty` 10, `.rm` 10 (item unit and name reads). Staging keeps the part name `sj_files` (`packages/shared/src/qc/incoming/incoming.schema.ts:346`) and the error code `QC_SJ_REQUIRED`. Staging renamed them in `20261221100200_qc_delivery_note_names` (#995 port BR15). The AC58 `rg` (`docs/modules/item/release/README.md:368`) searches `sj_number` and `SURAT_JALAN` in `apps/api/src`, `apps/web/src`, `packages/shared/src`, and `schema.prisma`.
- The internal batch number value `SJ-<YYMM>-<IMP|LCL>-NNN` (main `incoming-internal-batch.shared.ts:38-40`, final-decision BR58) is a business value, not a name. The AC58 `rg` does not match it.
- Stock posting: main posts a Goods Issue and the destructive special-test units through `lib/stock-ledger.ts` (`postStockEntries`, main `qc/internal/goods-issue.shared.ts:3`, `:220`). Staging deleted that file; staging QC posts on the item ledger (`lib/item-stock-ledger.ts` through `qc/internal/direct-stock.shared.ts`, #995 port BR2).
- Notification recipients of `QC_RECEIVE_DIFFERENCE`: `purchase:tracking:read` and the read key of the PO category (main `qcDifferenceRecipients`). Staging has the same category keys (`qc/internal/qc.shared.ts:71-79`, `purchaseCategoryOf`).
- Lessons: main adds `L598`–`L607`. Staging already uses `L598`–`L623`. The #995 port renumbered main ids in the same case (L616).
- No new permission key (`packages/shared/src/rbac/permissions.ts` has no diff on main).

### Weak points of the request (challenge)

1. **[Certain] Migration names (L138).** The first three main migrations sort before the S12f migrations. A rename is safe only when production has not applied them. Production runs `main`, and #1027 and #1037 merged there on 2026-12-22. → Q1 (answered: not deployed; rename).
2. **[Certain] Two stock ledgers.** Main's destructive special-test units post on `stock_movements`. On staging that path does not exist; the port must post them on the item ledger, as the #995 port did for every QC posting.
3. **[Likely] Size.** 62 conflict paths and 32 test lines on the RM model. The conflicts sit in one module (qc incoming), so one inline track is cheaper than a split. No weak point in the business rules: main wins, as in the #995 port (BR9 there) and the user decision of 2026-12-22.

### Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | Main wins for #1027 and #1037. Their behavior, contract, screens, and migration SQL stay as on `63743280d`. Staging adapts them only for BR2–BR4 and for what staging-only checks demand. | User 2026-12-22 (port with the S12f names); #995 port BR9 |
| BR2 | Every stock posting of #1027 and #1037 (receive, Goods Issue, destructive special-test units) posts on the item ledger (`item_stocks`, item stock movements), never on `stock_movements`. | #995 port BR2 |
| BR3 | Every read and write of #1027 and #1037 uses items (`item_id`, `items.name`), never `raw_materials` or `rm_id`. | Item master fresh start; S12f BR34 |
| BR4 | Code and contract of #1027 and #1037 use the names of the #995 port BR15 list: `sj_number`, `sj_date`, `sj_document_required`, `sj_qty`, `matches_sj`, and `SURAT_JALAN` become `delivery_note_number`, `delivery_note_date`, `delivery_note_document_required`, `delivery_note_qty`, `matches_delivery_note`, and `DELIVERY_NOTE`. Names outside that list stay as staging has them: the multipart part `sj_files` (`QC_INCOMING_RECEIVE_SJ_FILES_FIELD`), the error code `QC_SJ_REQUIRED`, and local `SJ_*` constants. UI text stays Indonesian ("Surat Jalan", "SJ"). The internal batch value prefix `SJ-` stays. | User 2026-12-22; S12f BR36, AC58; #995 port BR15 |
| BR5 | The SQL of the 5 main migrations stays unchanged. Their folders get new names `20261222090000` to `20261222090400`, one minute apart, in their original order, after the S12f migrations. Production has not applied them. | User 2026-12-22 (Q1); L138 |
| BR6 | Main lessons `L598`–`L607` get the next free ids `L624`–`L633`, and every citation follows. The folded lessons `L464` and `L485` stay deleted. | L616; #995 port |
| BR7 | Staging-only behavior stays: the item ledger, the S12f history tables and names, the S4-2 QC item flow, and the #1036 serial test isolation. | Branch model (flow §2.0.1) |

### Acceptance criteria

| ID | BR | Example | Test |
|---|---|---|---|
| AC1 | BR1 | Given the merged branch, when the ported main tests of `qc/incoming` (receive difference, internal batch, special test, item names), `qc/sampling-standard`, `qc/issue`, and `me/notification` run, then each passes with its main assertion unchanged except for item fixtures (BR3) and names (BR4). | API suite |
| AC2 | BR2 | Given a lot of item X with 10 HOLD in Gudang QC, when a quality check saves a destructive special test that destroys 3 units, then X has 7 HOLD in Gudang QC in `item_stocks`, one item stock movement of −3 exists, and `stock_movements` has no new row. | API test |
| AC3 | BR2 | Given the same lot with 2 HOLD left, when the check tries to destroy 3 units, then the request fails, and no lot, issue, or item stock row changes. | API test |
| AC4 | BR3 | Given an Incoming with four items, when the QC Incoming list loads, then the row shows the first three item names from `items` and the popover shows all four. | API test, `test:ui` |
| AC5 | BR3 | Given the items-only rule of S12f, when the arch test `frozen-legacy-tables` runs, then it finds no new reader of a frozen table. | Arch test |
| AC6 | BR4 | Given the merged branch, when the AC58 `rg` runs, then it finds no file. | `rg` in verify |
| AC7 | BR4 | Given a receive with a quantity difference, when it saves with `delivery_note_number`, `delivery_note_date`, and an `sj_files` part, then it answers 201 and creates the `QC_RECEIVE_DIFFERENCE` notification. | API test |
| AC8 | BR5 | Given an empty `_test` database, when `prisma migrate deploy` runs, then every migration applies, and `migrate status` says the schema is up to date. The 5 renamed migration files are equal byte for byte to their `63743280d` originals. Given a database at the `staging` base `50e233fcc` (S12f applied), when `migrate deploy` runs, then it applies exactly these 5, in order, and `migrate status` says up to date. | `test:migration`, `cmp`, T2 |
| AC9 | BR6 | Given the merged branch, when `lessons.ts check` runs, then it passes, and no lesson id exists twice. | `lessons.ts check` |
| AC10 | BR7 | Given the merged branch, when the full API suite, `test:ui`, and `test:migration` run, then each passes, the S12f history tests included. | verify |

### Abuse cases

| ID | Case | Expected |
|---|---|---|
| AB1 | An account with `purchase:tracking:read` but without the PO category read key. | It gets no `QC_RECEIVE_DIFFERENCE` notification, and a mark-read of that row answers 404 (main AB4). |
| AB2 | A client replays the same receive (same idempotency key). | No second notification and no second stock movement (main receive-quantity-difference). |
| AB3 | A user saves destructive units above the lot HOLD. | Refused before any write (AC3). |

### Coverage

| Category | Status | Source / question |
|---|---|---|
| C1 Problem and outcome | Clear | User 2026-12-22 |
| C2 Actors, permissions, scope | Clear | No new key; main keys (`qc:incoming:receive`, PO category keys) |
| C3 Scope and non-goals | Clear | Problem and impact; #1029 out |
| C4 Rules and examples | Clear | BR1–BR7, AC1–AC10 |
| C5 Data, lifecycle, delete strategy | Clear | Main migrations unchanged (BR5); no delete path added |
| C6 States and transitions | Clear | Main module docs (BR1) |
| C7 UX flow and list mode | Clear | Main screens win (BR1); no new list screen |
| C8 Edge, failure, and abuse cases | Clear | AB1–AB3; main race tests |
| C9 Integrations and background work | N/A | No queue, sheet, or integration change |
| C10 Non-functional, privacy, compliance | Clear | Stock invariant on the item ledger (BR2) |
| C11 Impact on modules and the contract | Clear | Codebase findings |
| C12 Terminology | Clear | S12f names (BR4); main terms "Uji Khusus" in its module docs |
| C13 Completion signal | Clear | AC1–AC10 |
| Migration names | Clear | Q1 (user 2026-12-22) |

### Clarifications

### Session 2026-12-22

- Q: When does the back-merge start? → A: after S12f and #1036 are on `staging`, with the S12f names (user 2026-12-22).
- Q: Run shape? → A: inline, in a new worktree, not in the main checkout; reviewer `codex:gpt-6-luna` medium; finish push + ready PR; no GitHub tracking (user 2026-12-22).
- Q1: Are the 5 #1027/#1037 migrations applied in production? → A: not deployed; rename to `20261222090000`–`20261222090400` in the original order (BR5).

### Ready

Ready: 2026-12-22, Mikael (user). Next: ARC (no new screen; design delta and plan in this file).

## Design

Session scope: `module` (qc, with the notification and purchase hunks that main's #1027 and #1037 touch). No open design choice: BR1 (main wins) and the #995 port answer each one, so no question batch.

### Approach

One merge commit of `origin/main` `63743280d`, then port commits on top. Every conflict takes the staging file and applies main's hunk of `git diff ed062d6ff 63743280d -- <file>` onto it, because staging already holds main at `ed062d6ff` ported to items and to the BR15 names. A hunk that names the RM model or an old name gets the staging equivalent in the same resolution (BR3, BR4). One inline track; the conflicts sit in one module, so a contract fork buys nothing.

### Conflict resolution per layer (62 paths, `/tmp/qc-back-merge-1027/conflicts.txt`)

| Layer | Paths | Rule |
|---|---|---|
| `apps/api/src/modules` | 17 | Staging file + main hunk. RM reads become item reads (`item_id`, `items.name`, the item unit). Stock writes keep the staging item ledger calls (`postQcLotStock`, `lockItemStockWarehouse`, BR2). |
| `apps/api/src/test` | 11 + `incoming.receive.test.ts` (modify/delete) | Staging file + main cases. Main's `prisma.rawMaterial` and `rm_id` fixtures become the staging item fixtures (`qc.fixture.ts`, `incoming.coverage.fixture.ts`). The deleted `incoming.receive.test.ts` stays deleted; its new main cases move to the staging file that holds the receive tests (`incoming.receive.*.test.ts`). |
| `packages/shared/src` | 4 | Staging file + main hunk with the BR4 names. |
| `apps/web/src` | 21 | Staging file + main hunk. `.rm.name` and `.rm.uom` become the staging item fields (`item.name`, `item.unit.name`); BR4 names. |
| Docs | 9 | `docs/lessons/README.md`: both rows sets, main ids renumbered (BR6). `L464`, `L485`: stay deleted. `docs/prd/README.md`, `docs/DESIGN.md`, `docs/modules/qc/final-decision/{data,flow}.md`, `docs/testing/agent-transport-probes.md`: both sides kept. Postman: staging collection + main's new and changed requests with BR4 names. |

Files that merge without a conflict still get the BR3 and BR4 port: every file of `git diff --name-only ed062d6ff 63743280d` that the merge brings in is in scope of the `rg` checks of AC5 and AC6.

### Migrations (BR5)

| Main name | New name |
|---|---|
| `20261221120000_qc_receive_notification_type` | `20261222090000_qc_receive_notification_type` |
| `20261221120100_qc_receive_notification` | `20261222090100_qc_receive_notification` |
| `20261221120200_qc_internal_batch` | `20261222090200_qc_internal_batch` |
| `20261221152204_qc_special_test_event` | `20261222090300_qc_special_test_event` |
| `20261221152205_qc_special_test` | `20261222090400_qc_special_test` |

Order after T2 (`ls apps/api/prisma/migrations | sort`, the last 8 folders): `20261221100200_qc_delivery_note_names`, `20261221150000_item_s12f_history`, `20261221150100_item_s12f_english_names`, `20261222090000_qc_receive_notification_type`, `20261222090100_qc_receive_notification`, `20261222090200_qc_internal_batch`, `20261222090300_qc_special_test_event`, `20261222090400_qc_special_test`. The main names `20261221120000`–`20261221152205` no longer exist in the folder. `printf '%s\n' 20261222090000 20261221150100 20261221152205 | sort` prints `20261221150100`, `20261221152205`, `20261222090000`: every new name sorts after S12f. The SQL files are byte-equal to main. `schema.prisma` merges clean; the port checks that main's new models and fields name no RM relation. Main's migration tests (`qc-internal-batch`, `qc-special-test`, `notifications`) move to item fixtures and to the new folder names. A database that applied the main names (a local copy of `main`) is not supported: recreate it (same as #995 port BR8).

### Stock posting (BR2)

Main's special-test change to `qc/internal/goods-issue.shared.ts` touches lot columns only (`special_sample_qty`, the `specialTestHold` guard). Staging posts the same Goods Issue on the item ledger through `postQcLotStock` (`goods-issue.shared.ts:3-5`). The merged function keeps the staging posting and adds main's lot change and guard, so the destroyed units of a destructive special test post on `item_stocks` (AC2, AC3).

### Contract and permissions

No new permission key. Main's new endpoints (internal batch suggestion, special default standard, special-test reads) keep main's `requirePerm` and PO category checks. Wire field names follow BR4; responses are additive for staging clients.

### SOP decisions

| Choice | Rule |
|---|---|
| Main SQL unchanged, folders renamed after the staging newest | L138, D13 |
| Stock posting stays on the item ledger | #995 port BR2, D09 |
| No new frozen-table reader | S12f BR34 (`frozen-legacy-tables.arch.test.ts`) |
| Each changed endpoint keeps its 401/403 tests from main | T07 |
| Lesson ids renumbered at the merge | L616, L118 |

## Change brief

- Merge `origin/main` `63743280d` (#1027, #1037) into this branch. Main's QC behavior wins (BR1). Every stock posting stays on the item ledger (BR2); every read and write uses items (BR3); code and contract use the #995 port BR15 names (BR4).
- Rename the 5 main migrations to `20261222090000`–`20261222090400`; the SQL stays byte-equal (BR5). Renumber main lessons `L598`–`L607` to `L624`–`L633` (BR6).
- Design: `## Design` above. Module docs come from main with the merge: `docs/modules/qc/{incoming-item,receive-quantity-difference,special-test}/`, `docs/modules/qc/final-decision/` BR54–BR62, `docs/modules/notification/`. T14 ports their RM and old names.
- Non-goals: no behavior beyond #1027 and #1037, no change to `main`, no deploy, #1029 out.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | – (discovery done) | Ready stop passed (`e125d804c`) | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T0–T4, T14–T15 | Start bundle approved; merge commit; contract SHA; records | BE, FE (Mikael Aditya N); after T15: QA |
| BE | Mikael Aditya N | T5–T10 | `be` rows in the ledger, API suite and typecheck green, security evidence, CODE track review APPROVED | ARC (records) |
| FE | Mikael Aditya N | T11–T13 | `fe` rows in the ledger, web gate and `test:ui` green, security evidence, CODE track review APPROVED | ARC (records) |
| QA | Mikael Aditya N | T16–T19 | CODE branch review APPROVED, QA report PASS, sign-off | User (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T0 | docs | ARC | docs | this plan (Execution Context: approval, mode, base commit) | `feature-plan` | – | Commit `docs(plan): back-merge QC Incoming and special test approved` exists before T1; `bun scripts/base-branch.ts --fetch --require` exits 0; `git merge-base --is-ancestor origin/staging HEAD` exits 0 (when not, merge `origin/staging` first and record it, L487); the dev database `flamboyan_qcbm` is at the base head: `migrate status` up to date | T3 |
| T1 | contract | ARC | merge | merge commit of `63743280d`: the 62 paths of Design → Conflict resolution per layer; the T1 rows of N2 (main's plans, QA reports, review records, `docs/product-context.md`, `docs/DESIGN.md`, `docs/testing/agent-transport-probes.md`) as main has them, with renumbered lesson citations; `docs/lessons/L598`–`L607` renamed to `L624`–`L633` with their index rows and every citation (BR6); `L464`, `L485` stay deleted | `backend-dev-flow`, `frontend-dev-flow`, `lessons-learned` | A08 | `git diff --name-only --diff-filter=U` prints nothing; `rg -n -e '^<<<<<<< ' -e '^>>>>>>> ' apps packages docs` finds nothing (positive control: the same `rg` on `/tmp/qc-back-merge-1027/marker.txt`, a file with one `<<<<<<< x` line, prints it); the N2 map leaves 0 paths of `git diff --name-only ed062d6ff 63743280d` without a task; `rg -n -e 'L59[89]' -e 'L60[0-7]' <the main files of N2>` shows only renumbered ids (positive control: `rg -c L624 docs/lessons/README.md`); `bun .agents/skills/lessons-learned/scripts/lessons.ts check` ok (AC9); the resolution rule per path in the ledger. Typecheck may stay red until T5 and T11; T2 records the caller list | T0 |
| T2 | contract | ARC | migration, shared contract | `apps/api/prisma/migrations/20261222090000`–`20261222090400` (5 renamed folders, N1), `apps/api/prisma/schema.prisma` (main models checked: no RM relation, BR4 names), `packages/shared/src/qc/**`, `packages/shared/src/enums.ts`, `packages/shared/src/me/**` (main's notification schema), their `.schema.test.ts` | `backend-database`, `backend-endpoint` | D01, D13, H01, H06 | `cmp` of each renamed `migration.sql` with `git show 63743280d:<old path>` (AC8); from `apps/api`: `env DATABASE_URL=<dev> bunx prisma migrate deploy` on the dev database at the base head (T0) applies exactly the 5 new folders in order (AC8), `migrate status` up to date, the last 6 folder names that `ls -1 apps/api/prisma/migrations` prints before `migration_lock.toml` are exactly `20261221150100_item_s12f_english_names` and the 5 new folders in N1 order, `find apps/api/prisma/migrations -maxdepth 1 -name '20261221120?00_*' -o -maxdepth 1 -name '2026122115220?_*'` prints nothing (positive control: `git ls-tree --name-only 63743280d apps/api/prisma/migrations/` lists the 5 old names), `bunx prisma generate`, the same deploy on the test URL; `bun run --cwd packages/shared gate`; `rg -n -e sj_number -e sj_date -e sj_qty -e sj_document_required -e matches_sj -e SURAT_JALAN packages/shared/src apps/api/prisma/schema.prisma` finds nothing (positive control: `rg -c delivery_note_number packages/shared/src`); `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` caller list (file, errors, owner task) in the ledger (L566) | T1 |
| T3 | contract | ARC | self-review | – | `feature-plan` | – | Ledger rows `self-review SA` and `self-review ARC` (plan checklist, plan-checks greps) before the start bundle | – |
| T4 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA (the T2 commit) and the T2 caller list in the ledger; next BE and FE (Mikael Aditya N). ARC stops | T2 |
| T5 | be | BE | service, endpoint | `apps/api/src/modules/application/qc/**`, `apps/api/src/modules/application/me/notification/**`, `apps/api/src/modules/application/purchase/internal/{reject-followup.shared,purchase.coverage.utils}.ts`, `purchase/po/reject-followup/**`, `apps/api/src/lib/notification.ts` (main hunks on items, BR2–BR4; the list is `git diff --name-only ed062d6ff 63743280d -- apps/api/src/modules apps/api/src/lib`); tests `apps/api/src/test/qc/internal/goods-issue.special-test.test.ts` (new, AC2, AC3) | `backend-endpoint`, `backend-database`, `backend-testing` | A01, A08, D03, D09, S11, T07 | AC2 and AC3 fail first, then green: `bun run --cwd apps/api test src/test/qc/internal/goods-issue.special-test.test.ts`; held-lock test: two saves of destructive units on one lot, the second sees the first's HOLD (T07, L381); `rg -n -e rm_id -e rawMaterial -e raw_materials apps/api/src/modules/application/qc` finds nothing new against `staging` (positive control: `rg -c item_id apps/api/src/modules/application/qc/incoming`); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` errors only in test files (T6, T7) | T4 |
| T6 | be | BE | tests | main's test changes under `apps/api/src/test/` outside `migration/` (`git diff --name-only ed062d6ff 63743280d -- apps/api/src/test`: `qc/**`, `me/notification/**`, `lib/notification.test.ts`, `fixtures/statements.ts`, `purchase/po/{po.reject-followup.test,reject-followup.fixture}.ts`, `purchase/po/payment/payment.notification.test.ts`, `setup.ts`, `setup.reset.test.ts`), ported to item fixtures (`qc.fixture.ts`, `incoming.coverage.fixture.ts`) and BR4 names; main's new cases of the deleted `incoming.receive.test.ts` go to `incoming.receive-item.test.ts` | `backend-testing` | T07, T08, T09 | Every main test file of `git diff --name-only ed062d6ff 63743280d -- apps/api/src/test` outside `src/test/migration/` is ported or mapped in the ledger (AC1); `bun run --cwd apps/api test src/test/qc/ src/test/me/ src/test/lib/notification.test.ts src/test/purchase/po/ src/test/setup.reset.test.ts`; AC4 API case (first three item names) and AC7 (receive with `delivery_note_*` and `sj_files`, 201, one `QC_RECEIVE_DIFFERENCE`) and AB1, AB2 green; typecheck has no error under `src/test/` | T5 |
| T7 | be | BE | tests | `apps/api/src/test/migration/{qc-internal-batch,qc-special-test,notifications,shipment-arrival}.migration.test.ts` (new folder names, item fixtures) | `backend-database`, `backend-testing` | D13 | `bun run --cwd apps/api test:migration` green (AC8), alone, after the API suite (L620); typecheck clean | T6 |
| T8 | be | BE | tests | `apps/api/src/test/arch/**` only when a main file adds a frozen-table read (AC5); BR4 names in `apps/api/scripts/**` | `backend-testing` | A08 | `bun run --cwd apps/api test src/test/arch/` (AC5); the AC58 `rg` of `docs/modules/item/release/README.md:368` finds nothing (AC6; positive control: the same `rg` on `origin/main` finds files) | T7 |
| T9 | be | BE | self-review | – | `backend-security-review` | – | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd apps/api test` (AC10); security evidence `docs/reviews/2026-12-22-back-merge-qc-incoming-special-test-be-security.md`; ledger row `self-review BE` | T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | CODE track review (codex:gpt-6-luna medium, parallel slices) APPROVED; next ARC. BE stops | T9 |
| T11 | fe | FE | ui, api-client | the 21 web conflict paths and every main web change of `git diff --name-only ed062d6ff 63743280d -- apps/web/src` (qc features, `components/ui/dialog/dialog.confirm.tsx`, `lib/utils/{index,print-report}.ts`, me notification, layout topbar, purchase reject follow-ups): `.rm.name` and `.rm.uom` → item fields, BR4 names; their tests under `apps/web/src/test/{qc,me,layout,lib,purchase/po}/**` | `frontend-dev-flow`, `frontend-api-client`, `frontend-testing` | FA02, F002, FT02, DS-N01 | Ported main tests fail first on the old names, then green: `bun run --cwd apps/web test:logic src/test/qc`, `bun run --cwd apps/web test:ui src/test/qc src/test/me src/test/layout src/test/purchase/po` and `test:logic src/test/lib` (AC4 popover case); `rg -n -e sj_number -e sj_date -e sj_qty -e matches_sj -e SURAT_JALAN apps/web/src` finds nothing (positive control: `rg -c delivery_note_number apps/web/src`); `rg -n -e '\.rm\.' apps/web/src/features/qc` finds nothing (positive control: `rg -c 'item\.' apps/web/src/features/qc/incoming`); `bun run --cwd apps/api build` then `bun run --cwd apps/web typecheck` | T4 |
| T12 | fe | FE | self-review | – | `frontend-security-review` | – | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun run --cwd apps/web build`; security evidence `docs/reviews/2026-12-22-back-merge-qc-incoming-special-test-fe-security.md`; ledger row `self-review FE`; visual: QC Incoming list (item names popover), Terima Fisik with a difference, Cek Kualitas with a special test, at 1440×900 | T11 |
| T13 | fe | FE | hand-off | – | none (hand-off) | – | CODE track review APPROVED; next ARC. FE stops | T12 |
| T14 | docs | ARC | docs | `docs/modules/qc/{incoming-item,receive-quantity-difference,special-test,final-decision}/*.md`, `docs/modules/notification/*.md` (RM and BR4 names), `docs/prd/README.md` (rows `qa`, `Next: QA`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (BR4 names) | `module-documentation` | – | `rg -n -e sj_number -e sj_date -e sj_qty -e matches_sj -e RawMaterial docs/modules/qc/incoming-item docs/modules/qc/receive-quantity-difference docs/modules/qc/special-test` finds nothing (positive control: `rg -c delivery_note docs/modules/qc/final-decision`); `bun run --cwd apps/api postman:validate`; `bun scripts/check-parity.ts --strict`; committed before the CODE branch review | T10, T13 |
| T15 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; rollout note (migrate deploy, new names; a database with the main names is recreated) in the PR draft; next QA. ARC stops | T14 |
| T16 | qa | QA | black box | `docs/qa/2026-12-22-back-merge-qc-incoming-special-test.md` → Black box | `backend-testing`, `frontend-testing` | – | One BB row per AC1–AC10 and AB1–AB3 with its test or command and result; every row PASS | T15 |
| T17 | qa | QA | white box | same file → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR7 with `path:line` and its test; security evidence PASS; CODE branch review APPROVED | T15 |
| T18 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review (codex:gpt-6-luna medium) APPROVED | T16, T17 |
| T19 | qa | QA | hand-off | same file → Sign-off | none (hand-off) | – | QA sign-off; `branch-finish`; push by SHA, PR to `staging`, ready for review; CI not checked (billing, user rule); end stop to the user | T18 |

- N2: path map of `git diff --name-only ed062d6ff 63743280d` (376 paths, counted 2026-12-22): `apps/api/prisma/` 6 and `packages/shared/` 18 → T2; `apps/api/src/` outside `test/` 31 → T5; `apps/api/src/test/` outside `migration/` 44 → T6; `apps/api/src/test/migration/` 4 → T7; `apps/web/` 118 → T11; `docs/modules/`, `docs/prd/`, `apps/api/docs/` 32 → T14; `docs/lessons/` 13 and the other docs (plans 6, QA reports 4, review records 97, `docs/product-context.md`, `docs/DESIGN.md`, `docs/testing/agent-transport-probes.md`) → T1. Main changes nothing under `apps/api/scripts/`.
- N1: the 5 folders keep main's order and their SQL. Present: `apps/api/prisma/migrations/20261221150100_item_s12f_english_names/` is the staging newest. Change (T2): `git mv` each main folder that T1 brings in to its Design → Migrations name.

## Ownership

| Track | May write | Owner |
|---|---|---|
| contract | everything in T1 (merge commit only); then `apps/api/prisma/**`, `packages/shared/src/**` | ARC |
| be | `apps/api/src/**`, `apps/api/scripts/**` | BE |
| fe | `apps/web/**` | FE |
| docs | `docs/modules/**`, `docs/prd/README.md`, `apps/api/docs/postman/**`, the plan ledger | ARC |
| qa | `docs/qa/2026-12-22-back-merge-qc-incoming-special-test.md`, `docs/reviews/*qa*` | QA |

## Execution Context

- Plan approved: user 2026-12-22 (start bundle: "Setuju, Full execution"; DESIGN+PLAN r6 APPROVED)
- Execution mode: 1 (Full execution)
- Transport: inline
- Orchestrator: none
- Doc author: claude:opus-5-5 (this session; SA and ARC)
- Doc reviewer: codex:gpt-6-luna, effort medium (user 2026-12-22)
- Contract executor (ARC): claude:opus-5-5 (this session, inline)
- be executor (BE): claude:opus-5-5 (this session, inline)
- fe executor (FE): claude:opus-5-5 (this session, inline)
- Code reviewer: codex:gpt-6-luna, effort medium, parallel slices
- Review cap: none, loop until APPROVED
- Finish: push + PR ready for review (user 2026-12-22); CI not checked (billing, user rule)
- GitHub tracking: no
- Team mode: team
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N
- QA report: docs/qa/2026-12-22-back-merge-qc-incoming-special-test.md (AC1–AC10, AB1–AB3, BR1–BR7)
- Base commit: 50e233fcc (origin/staging, checked 2026-12-22 with `bun scripts/base-branch.ts --fetch --require`)
- Contract SHA: PENDING (T2)
- Environment: worktree `~/orca/workspaces/ERP-FLAMBOYAN/qc-back-merge-incoming`; dev database `flamboyan_qcbm` (Redis 6383 DB 12); test database `flamboyan_qcbm_test` (Redis 6383 DB 11; parallel workers on 6380); API port 3110

## Ledger

| Step | Task | Agent | Commit | Command | Exit | Result |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5-5 (inline) | `e125d804c` | `feature-discovery` Definition of Ready | 0 | Every category Clear or N/A; BR1–BR7 each with an AC; Q1 answered; 0 ASSUMPTION. Pass |
| review DESIGN+PLAN | – | codex:gpt-6-luna medium | `d0c2501b4b` | `codex exec -s read-only`, r1 two slices, r2 two slices, r3, r4 | 0 | r1 REVISE (6 accepted, 1 rejected: timestamp order), r2 REVISE (2 rejected with proof), r3 REVISE (1 accepted), r4 APPROVED ([r1](../reviews/2026-12-22-back-merge-qc-incoming-special-test-design-plan-r1.md), [r2](../reviews/2026-12-22-back-merge-qc-incoming-special-test-design-plan-r2.md), [r3](../reviews/2026-12-22-back-merge-qc-incoming-special-test-design-plan-r3.md), [r4](../reviews/2026-12-22-back-merge-qc-incoming-special-test-design-plan-r4.md)); no lesson (reviewer misread string order; the plan now lists the order) |
| self-review ARC | T3 | claude:opus-5-5 (inline) | `d0c2501b4b` | `feature-plan` checklist, plan-checks greps | 0 | Every task has Owner, skill, rules, Verification; groups in hand-off order with self-review and hand-off rows; QA group complete; N2 maps all 376 main paths; contract task holds no `apps/api/src` path; BR1–BR7 and AC1–AC10 each map to a task. Pass |
| review DESIGN+PLAN r5–r6 | – | codex:gpt-6-luna medium | `fbce8f504c` | delta after the board found a pipe in the T2 cell (L159) | 0 | r5 REVISE (1 rejected with a probe), r6 APPROVED ([r5](../reviews/2026-12-22-back-merge-qc-incoming-special-test-design-plan-r5.md), [r6](../reviews/2026-12-22-back-merge-qc-incoming-special-test-design-plan-r6.md)); no lesson (L159 holds) |
| T0 | T0 | claude:opus-5-5 (inline) | (this commit) | `bun scripts/base-branch.ts --fetch --require`; `git merge-base --is-ancestor origin/staging HEAD`; `migrate deploy` + `migrate status` on `flamboyan_qcbm` and `flamboyan_qcbm_test` | 0 | Base `50e233fcc` in HEAD; both databases up to date at the base head |
| T1 | T1 | claude:opus-5-5 (inline) + 3 general-purpose subagents (file edits only) | `a1ff0ebb2` + (this commit) | `git merge --no-ff --no-commit 63743280d`; `git diff --name-only --diff-filter=U`; marker `rg` (positive control `/tmp/qc-back-merge-1027/marker.txt`); `lessons.ts check`; `postman:validate`; old-id `rg` on the 122 main-added docs (positive control `rg -c L624 docs/lessons/README.md`) | 0 | 62 conflict paths resolved. Rules: docs keep both sides (DESIGN DS-L07, PRD row insert, final-decision data/flow, transport probes); lessons: main L598–L607 → L624–L633 (`git mv`, index rows, citations), L464 and L485 stay deleted; code: staging structure (items, `postQcLotStock`, lib re-exports, `delivery_note_*`) with main's new behavior ported per block; Postman: merged by request name (staging requests + main's new requests and responses, BR4 names). Notes: main's `decision-defect.shared.ts` change moved to `apps/api/src/lib/qc-decision-defect.ts`; `setup.ts` and `qc.fixture.ts` TRUNCATE add `qc_issue_releases` (staging FK); main's `incoming.receive.test.ts` delta (119 lines) goes to `incoming.receive-item.test.ts` in T6; leftover `.rm`, `sj_*`, `LockedLot` lines listed for T2, T5, T6, T11 in `/tmp/qc-back-merge-1027/t1-notes.txt`. Fix: the special test records (plan, design r2, lessons delta r1/r2) cite L631–L633 by meaning, and the index ID migration section maps both renumberings; lesson L634 |
| T2 | T2 | claude:opus-5-5 (inline) | (this commit) | `git mv` 5 folders + `cmp` with `git show 63743280d:<old>`; `migrate deploy` + `migrate status` on `flamboyan_qcbm` and `flamboyan_qcbm_test`; `prisma validate`; `prisma generate`; old-name `find` (positive control `git ls-tree 63743280d` lists 5); BR4 `rg` on `packages/shared/src` and `schema.prisma` (positive control 5 files with `delivery_note_number`); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web --continue` | 0; 0; 0; 0; 0; 0; 1 (no match); 0 (3227 pass); 0; 2 (caller list) | 5 SQL files byte-equal; deploy applied exactly the 5 new folders in N1 order after `20261221150100_item_s12f_english_names`. `migrate diff` shows only 5 old raw partial indexes (pre-existing on staging, not this change). Ported in T2: `schema.prisma:3666` comment, `incoming.schema.ts:727` comment, `incoming.schema.test.ts:427` (`delivery_note_qty`), `penyerahan.schema.test.ts:166` (main's BR60 case on `itemFields`). Caller list (file: errors → owner): api src `incoming.supplier-batch.service.ts` 3, `incoming-decision-posting.shared.ts` 1, `incoming.receive.service.ts` 1, `incoming.decision.service.ts` 1, `me/notification/notification.service.ts` 1 → T5; api tests `qc/incoming/incoming.service.test.ts` 39, `incoming.routes.test.ts` 19, `me/notification/notification.routes.test.ts` 10, `incoming.receive-notification.test.ts` 5, `issue.service.test.ts` 4, `incoming.internal-batch.test.ts` 4, `issue.routes.test.ts` 3, `incoming.special-test-followup.test.ts` 3, `incoming.special-test.routes.test.ts` 2, `incoming.special-test-issue.test.ts` 2, `incoming.internal-batch-suggestion.routes.test.ts` 2, `incoming.special-test.test.ts` 1, `incoming.special-test.race.test.ts` 1, `incoming.final-decision.test.ts` 1 → T6; web `receive-stored-sj.ts` 19, `receive-form.ts` 9, `incoming-receive-dialog.test.tsx` 6, `receive-documents.tsx` 4, `incoming-receive-dialog.tsx` 4, `use.incoming-decision-form.ts` 2, `incoming-forms.ts` 1, `issue-detail.test.tsx` 1, `receive-stored-sj.test.tsx` 1 → T11 (web ran against a failed api build; T11 reruns after T5). no lesson |
| T4 | T4 | claude:opus-5-5 (inline) | `5dc31e364` | hand-off ARC → BE, FE (Mikael Aditya N, one holder; mode 1, no stop) | – | Contract SHA `5dc31e364`; the caller list is in the T2 row |
| T5 | T5 | claude:opus-5-5 (inline) | (this commit) | `bun run --cwd apps/api typecheck` (source files); `bun run --cwd apps/api check:conventions`; `bun run --cwd apps/api test src/test/qc/internal/goods-issue.special-test.test.ts`; RM `rg` against `50e233fcc` (positive control `rg -c item_id apps/api/src/modules/application/qc/incoming`: 8 files); main-added-line check of the 31 module files (`/tmp/qc-back-merge-1027/missing.py`) | 0 (source; 96 errors only under `src/test/`, T6); 0 (1 old warn R007 in item-forecast); 1 then 0 (3 pass); 0 new RM lines | Ported: `LockedLot` → `LockedItemLot` (same include, decision, supplier-batch, decision-posting); `incoming.receive.service.ts` `referenceOf` reads `delivery_note_qty`; `notification.service.ts` reads `po_item?.item`; `loadPoItemNames` reads `items.name` through `purchase_order_items.item_id` (was `raw_materials`, the only production RM read; same name as the detail); the PO category read keys of the QC quantity notifications live in `quantity-difference-notification.shared.ts` (no import of the Purchase feature, S1, ADR 0030; same keys as main's `PURCHASE_ORDER_PERMISSIONS[category].read`). Main's `classifyOverReceipt` change landed in `lib/purchase-coverage/coverage.utils.ts` by rename. Every other missing main line is an intended port (RM, `assertFgWholeQuantities` → `assertItemUnitQuantities` with the defect quantities, defect select in `lib/qc-decision-defect.ts`). New test: AC2 (13 destroyed units: HOLD 1.000 → 987 in `item_stock_balances`, one HOLD movement 1.000 → 987, no `stock_movements` row), AC3/AB3 (ledger HOLD 2: 400 `STOCK_INSUFFICIENT`, nothing changes), held-lock (a HOLD posting of the item holds the balance row; the check waits, then sees 10 and is refused). The AC numbers use n 13 of the lot plan, not 3. RED: the first run failed on the test's own sign (the ledger stores a positive qty); the merged code already posted on the item ledger, so no code-first RED. no lesson |
| T11 | T11 | claude:opus-5-5 (inline) + 1 general-purpose subagent (test fixtures) | (this commit) | `bun run --cwd apps/api build`; `bun run --cwd apps/web typecheck`; `test:ui -- --maxWorkers=2 src/test/qc src/test/me src/test/layout src/test/purchase/po`; `test:logic src/test/qc src/test/lib src/test/me`; BR4 `rg` on `apps/web/src` (positive control 33 files with `delivery_note_number`); `.rm.` `rg` on `apps/web/src/features/qc` (positive control 36 files with `item.`) | 0; 2 then 0; 1 (62 fail) then 0 (2300 pass); 0 (1438 pass); 1 (no match); 1 (no match) | BR4 names in 7 web files (`receive-stored-sj.ts`, `receive-form.ts`, `incoming-forms.ts`, 4 tests); `.rm.name`/`.rm.uom` → `item.name`/`unit.name` (`incoming-receive-dialog.tsx:270`, `use.incoming-decision-form.ts:221,429`); RM fixtures → `wireItemFields` (receive dialog, stored SJ, issue detail, PO reject follow-ups). The item fieldset keeps staging's `QCItemIdentity` legend (BR7, staging AC35): main's tests name the full legend (`ITEM_GROUP` map), assertions unchanged. Fixtures add the required `item_unit_qty`. Main's removal of `notes` from the receive request stays (main plan `2026-12-21-remove-physical-receipt-notes.md`; the contract keeps `notes` optional). Typecheck errors of the T2 caller list closed. no lesson |
| T12 security / self-review FE | T12 | claude:opus-5-5 (inline) | (this commit) | `frontend-security-review` on `git diff 50e233fcc..HEAD -- apps/web/src` (62 production files; added-line `rg` for storage, redirects, raw HTML, env, `fetch`, `console`; print builders vs `escapeHtml`; key per route); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web build`; `test:ui` full | 0 findings; 1 (FA05 3, F002 stale 1) then 0 (600 files, 6785 pass); 0; 1 fail (`incoming-final-dialog.test.tsx` AC35, passes alone 28/28, load flake while the BE agent ran, L606) | Evidence `docs/reviews/2026-12-22-back-merge-qc-incoming-special-test-fe-security.md` (Status: PASS). Fixed: FA05 aliases in `receive-documents.tsx`, `receive-form.ts`, `special-test-card.tsx`; F002 baseline drops `useIssueReverse` (main replaced it with `useIssueReverseCommand`), `f002.test.ts` expects 26. The full `test:ui` reruns at branch-finish. Visual check runs with QA (T16). no lesson |
| T6 | T6 | claude:opus-5-5 (inline) + 1 general-purpose subagent (test port, owned `flamboyan_qcbm_test` during the run) | (this commit) | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`; `bun run --cwd apps/api test src/test/qc/ src/test/me/ src/test/lib/notification.test.ts src/test/purchase/po/ src/test/setup.reset.test.ts`; `bun run --cwd apps/api test src/test/qc/incoming/incoming.receive-item.test.ts`; added-line `rg` for `.skip`, `.only`, `.todo` | 0 (baseline 96 errors); 0 (3192 pass, 0 fail, 188 files; baseline 3043 pass, 75 fail, 4 files not loaded); 0 (14 pass); 1 (no match) | AC1 mapping per main test file in `/tmp/qc-back-merge-1027/t6-scratch/` and summarized here: 24 main test files already ported by T1 keep main's case count; T6 ported `notification.routes` (35 → 36), `incoming.internal-batch` (16), `internal-batch-suggestion.routes` (15), `receive-notification` (5), `incoming.routes` (28 → 30), `sampling-plan` (48 → 47), `incoming.service` (26 → 16), `final-decision` (29 → 23), the five special-test files (22, 11, 20, 14, 4), `issue.routes` (4 → 5), `issue.service` (24 → 26), `penyerahan.receive` (16); main's `incoming.receive.test.ts` delta (AC75, AC76, AC77, BR1 reference, the changed "without a shipment" case) went into `incoming.receive-item.test.ts`. Dropped-case audit on titles (`ed062d6ff`, `63743280d`, `50e233fcc`, worktree): every case main added is present; each missing case was deleted on staging before this merge and main did not change it. Changed meaning: AC24 expects 422 `QC_ITEM_UNIT_QTY_INVALID` (staging has no `QC_FG_QTY_NOT_WHOLE`) with no receipt and no item movement; AC2/N5 list name = `items.name`, same as the detail (empty-name case mapped, `items.name` is required, BR3); `allocatedOnly` unlinks the shipment (`unlinkFromShipment`) because staging makes an Incoming only through a shipment; AC84 ships under an earlier system date; BR60 decides the lot after the batch write (guard I15); the special-test files read the item ledger and assert no `stock_movements` row (BR2). Fixtures: `seedFixtureWarehouse`, `seedItemQcContext` `base`, `unlinkFromShipment`, `cleanupItemAndPlanIncoming`; the receive-item cleanup truncates the box-line tables (the `qc_inspection_lines_frozen` guard refuses a row delete). No production bug. The subagent edited three files with a script before it used the Edit tool (brief rule 4); the diff was reviewed here. no lesson |
| T7 | T7 | claude:opus-5-5 (inline) | (this commit) | `bun run --cwd apps/api test:migration` alone, after the full API suite; the three timed-out files alone (`NODE_ENV=test bun test --serial ./src/test/migration/<file>`); API typecheck | 1 (1248 pass, 3 hook timeouts of 5 s in `qc-penyerahan-to-handovers`, `qc-audit-event-type-main-values`, `qc-delivery-note-names`), each file alone 0 (20, 6, 9 pass), rerun 0 (1248 pass, 0 fail, 19 s); 0 | AC8. `qc-internal-batch`, `qc-special-test`, `notifications` migration tests use `delivery_note_*`, `item_id` + `item_type` `RM` (the owner CHECK `num_nonnulls(rm_id, item_id) = 1` holds), and the `20261222090x00` folder names. `shipment-arrival` has no diff against staging. The three timeouts are staging S12f replay tests, not files of this change: their `afterAll` drops a replay database under the 5 s default hook timeout; the first cold run timed out, the rerun passed (flake, no change). no lesson |
| T8 | T8 | claude:opus-5-5 (inline) | – (no file change) | AC58 `rg` of `docs/modules/item/release/README.md:368` on the worktree; the same names on `origin/main` (positive control); BR4 `rg` on `apps/api/scripts` and `scripts`; `bun run --cwd apps/api check:arch` | 1 (no match); 98 files; no match; 0 (128 pass) | AC5, AC6. No main file adds a frozen-table read in source; the arch test caught four test files, fixed in T9 |
| T9 security / self-review BE | T9 | claude:opus-5-5 (inline) | (this commit) | `backend-security-review` on `git diff 50e233fcc..HEAD -- apps/api/src packages/shared/src` (41 production files; routes, raw SQL, keys, idempotency); `bun run --cwd apps/api test` (full, 4 workers); `ARCH_ONLY=1 bun test src/test/arch/frozen-legacy-tables.arch.test.ts`; the four fixed files; API typecheck; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | 0 findings; 1 (12959 pass, 1 fail: arch AC24 `frozen-legacy-tables`); 0 (6 pass); 0 (69 pass); 0; 0 (conventions 0 errors, 1 old R007 warn; arch 128 pass; typecheck 0) | Evidence `docs/reviews/2026-12-22-back-merge-qc-incoming-special-test-be-security.md` (Status: PASS; main's accepted lows BE-SEC-01 and BE-SEC-02 carry over). Fix: the BR2 checks of `incoming.routes`, `incoming.special-test-followup`, `incoming.special-test-issue`, and `goods-issue.special-test` read the legacy ledger through `fixtures/legacy-rows.ts` (`legacyStockMovement`, new `LEGACY_STOCK_MOVEMENTS_TABLE`). The full suite reruns at branch-finish. Lesson L635 |
| T14 | T14 | claude:opus-5-5 (inline) | (this commit) | T14 `rg` (`sj_number`, `sj_date`, `sj_qty`, `matches_sj`, `RawMaterial` on incoming-item, receive-quantity-difference, special-test); positive control `rg -c delivery_note docs/modules/qc/final-decision`; RM `rg` on `docs/modules/notification` and the three QC folders; `bun run --cwd apps/api postman:validate`; `bun scripts/check-parity.ts --strict` | 1 (no match); 3 files; no match; 0; 0 (0 error, 0 warn) | incoming-item: ERD `Item ||--o{ PurchaseOrderItem`, the list name rule = `items.name` as the detail, AC2 "renamed item", plan link; BR4 names in receive-quantity-difference `ui.md`, `data.md` and final-decision `api.md`, `ui.md`; final-decision `flow.md` `lockItemLots` at `qc.shared.ts:331`; PRD rows 155, 158, 159, 161 link this plan (status stays `qa`, `Next: QA`). Postman BR4 names came with T1. Order note: T14 is committed before the CODE review, so one CODE run (T10 be slices, T13 fe slice, merge and docs slices) covers the tracks and the records on one head (single holder, flow §7). no lesson |
| T10 + T13 CODE review | T10, T13 | codex:gpt-6-luna medium (reviewer), claude:opus-5-5 (author) | `0b205633c` (S6-F2 fix) + this record | 7 slices r1 on `447af1e60`; then rounds 2 to 5 on `0b205633c0` (sub-slices, chunk files) | r1: 1 APPROVED, 2 REVISE, 4 BLOCKED; final: every slice APPROVED | Records `docs/reviews/2026-12-22-back-merge-qc-incoming-special-test-code-r1.md` and `-code-final.md`. Accepted: S6-F2 (`lockItemLots` citation in final-decision README). Rejected with evidence, confirmed by the reviewer: S2-F1, S3-F1, S6-F1, S3b-F1, S3c-F1. BLOCKED rounds came from cut-off reads (existing L101, L513; applied late). The track reviews and the whole-branch CODE review are one run: single holder, T14 committed before it (flow §7). no new lesson |
| verify fix T7 | T7 | claude:opus-5-5 (inline) | (this commit) | branch-finish verify on `e2f5f76b6`: `bun run --cwd apps/api test:migration` after the parallel API suite; the 3 replay files alone before and after the fix | 1 (1248 pass, 3 fail); 0 (35 pass); 0 (35 pass) | The 3 QC replay files (staging files, not changed before) failed in `afterAll` at the 5 s Bun default: `DROP DATABASE ... WITH (FORCE)` ran slow right after the parallel suite. Their `beforeAll` has 120 s. Fix: `afterAll(..., 120_000)` in the 3 files. Lesson L637. Live QA found L636 (no `users` profile row on a `resetDatabase` seed gives 401 on `GET /api/app/me`; QA harness only, no code change) |

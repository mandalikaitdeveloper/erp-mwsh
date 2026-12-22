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
| AC8 | BR5 | Given an empty `_test` database, when `prisma migrate deploy` runs, then every migration applies, and `migrate status` says the schema is up to date. The 5 renamed migration files are equal byte for byte to their `63743280d` originals. | `test:migration`, `cmp` |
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

The SQL files are byte-equal to main. `schema.prisma` merges clean; the port checks that main's new models and fields name no RM relation. Main's migration tests (`qc-internal-batch`, `qc-special-test`, `notifications`) move to item fixtures and to the new folder names. A database that applied the main names (a local copy of `main`) is not supported: recreate it (same as #995 port BR8).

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

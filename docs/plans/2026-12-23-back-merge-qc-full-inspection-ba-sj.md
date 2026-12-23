# Plan: back-merge main (QC full inspection #1077, BA texts and inspection form #1078, internal SJ number #1079) into staging

Date: 2026-12-23 · Branch: `feature/qc-back-merge-full-inspection-ba-sj` (flow §2.0) · Tier: Full (3 migrations, one of them on renamed columns; shared contract; new endpoints) · Job: feature
Modules (from main): [qc/full-inspection](../modules/qc/full-inspection/README.md), [qc/form-templates](../modules/qc/form-templates/README.md), [qc/final-decision](../modules/qc/final-decision/README.md), [qc/special-test](../modules/qc/special-test/README.md)

## Discovery

### Problem and impact

- Problem: `origin/main` `e113537ce` holds three kujangga PRs that `staging` `ee020374b` does not hold:
  - #1077 (`8037fb5a6`): Sortir 100% and Hitung 100% (full inspection). Cek ulang issues stay counted.
  - #1078 (`c7995607e`): Berita Acara texts of a Hold and the inspection form print.
  - #1079 (`e113537ce`, `hotfix/`): an automatic internal SJ number for goods without a Surat Jalan.
- Main builds them on the old `sj_` names. Staging QC runs on items and on the S12f names (`delivery_note_*`, #995 port BR15).
- Who: QC staff, purchasing staff who read the shipment, and every developer who merges into `staging` next. The release PR (`staging` → `main`) needs `staging` to contain `main`.
- Outcome: `staging` has the three changes on items and on the S12f names, and keeps every staging-only behavior.
- Success signal: no conflict marker; the main tests pass on `staging` after the port; the AC58 `rg` finds nothing; `migrate deploy` passes on an empty database and on a database at the `staging` base; every gate of the backend and frontend Definition of done is green.
- Non-goals: no new behavior beyond the three PRs; no change to `main`; no deploy (the user owns it). The release reconciliation of the #1027/#1037 migrations that staging renamed (local branch `docs/release-qc-migration-rename`) is out of scope.
- Affected modules: qc (incoming, internal, issue, penyerahan, attachment), purchase (tracking shipment), shared (qc incoming, issue, purchase tracking schemas), web (qc incoming, issue, penyerahan, purchase tracking, prints), docs, lessons.

### Codebase findings (checked 2026-12-23; merge base `0369fc96a`, the #1069 merge)

- Main since the base: 259 commits (no merges). `git diff --stat` over the three-dot range: 385 files, +34710/−2071. Production code (`apps/api/src/modules`, `packages/shared/src`, `apps/web/src`): 227 files, +17721/−1922.
- Trial merge (`git merge-tree --write-tree origin/staging origin/main`): 72 conflict paths. API 29, web 36, shared 3, docs 4 (`docs/lessons/README.md`, `docs/modules/qc/final-decision/data.md`, `docs/prd/README.md`, `docs/testing/agent-transport-probes.md`). `schema.prisma` and the Postman collection conflict too. List: `/tmp/qc-back-merge-1077-1079/conflicts.txt`.
- Migrations from main, already applied in production (user, 2026-12-23):
  - `20261222090500_qc_full_inspection` (309 lines): it adds `qc_counts.full_count`, `qc_decisions.checked_qty`, `qc_decisions.recheck_reason`, and the table `qc_full_inspections` with guards. It names no `sj_`, `rm_id`, or `raw_materials`.
  - `20261222160000_qc_hold_actions` (111 lines): it adds the table `qc_hold_actions` with guards. It names no old name.
  - `20261222230000_qc_internal_sj` (53 lines): it adds `qc_incomings.sj_number_internal`, the CHECK `qc_incomings_internal_sj_check`, the function `qc_incomings_sj_guard()`, and its trigger. The CHECK, the function body, and the trigger read `sj_number` and `sj_date`.
- Probe 2026-12-23 on `flamboyan_qcbm3_probe` (a copy of a database at the `staging` head): the first two files apply without an error. The third fails: `column "sj_number" does not exist`. Staging renamed the column in `20261221100200_qc_delivery_note_names`, which sorts before it.
- Probe 2026-12-23: a byte change to an applied migration file does not stop `prisma migrate deploy` ("No pending migrations to apply", exit 0), and `migrate status` says "up to date". Prisma 7 does not compare the checksum of an applied migration in these two commands.
- Release path in production: the database ran `20261222230000_qc_internal_sj` with the old names. At release, `20261221100200_qc_delivery_note_names` renames `sj_number` and `sj_date`. Postgres moves the CHECK and the trigger column list with the rename (they store column numbers). The plpgsql body of `qc_incomings_sj_guard()` is text: it still reads `NEW."sj_number"` and fails at the next update. The names `sj_number_internal`, `qc_incomings_internal_sj_check`, and `qc_incomings_sj_guard` also stay, and the AC58 catalog check (1) refuses any name with `sj_`.
- Precedent for a state-aware migration: `20261221100200_qc_delivery_note_names` renames a constraint only `IF EXISTS` (5 `DO $$` blocks), then runs `ALTER FUNCTION … RENAME` and `CREATE OR REPLACE FUNCTION` with the new body.
- Stored first results (S11): staging replays an answer stored with `sj_*` keys through `LEGACY_KEYS` (`qc/incoming/internal/incoming-stored-result.shared.ts`). Production stores answers of #1079 with the new key `sj_number_internal`; the map does not name it yet.
- Old names in main's added lines (`apps`, `packages`): 531 lines with `sj_`, `SURAT_JALAN`, or `matches_sj`. New wire fields: `sj_number_internal` (purchase tracking shipment, QC incoming) and `sj_number_absent` (receive request). Both contain `sj_number`, so the AC58 `rg` matches them.
- RM model in main's added lines: 13. 7 are API tests (`incoming.full-inspection*`, `incoming.hold-action.fixture.ts`, `incoming.internal-sj.receive.test.ts`, `qc-full-inspection.migration.test.ts`). 5 are web production files (`full-inspection-move-card.tsx`, `lot-documents-menu.tsx`, `incoming-ba-state.ts`, `incoming-count-forms.ts`, `use.incoming-decision-form.ts`). API production code has none.
- Stock posting: main's added lines name no `postStockEntries` or `stock-ledger` (0 lines). Staging QC posts on the item ledger.
- New routes in main (`incoming.route.ts`): `POST /:slug/full-inspections` (`qc.incomingRelease`), `PATCH /:slug/decisions/:decisionSlug/hold-action` (`qc.incomingDecide`), `PATCH /:slug/counts/:countSlug/hold-action` (`qc.incomingCount`). No new permission key: `packages/shared/src/rbac/` has no diff. No new queue.
- Module docs from main: new `docs/modules/qc/full-inspection/` and `docs/modules/qc/form-templates/`. Main also changes `qc/final-decision/*` and `qc/special-test/README.md`, and it adds four plans and one QA report.
- Lessons: main adds `L610`–`L616`. Staging already uses `L610`–`L647`. The free ids are `L648`–`L654`.

### Weak points of the request (challenge)

1. **[Certain] The internal SJ migration cannot apply in staging order.** Main's SQL reads columns that staging renamed. Production already ran it, so the folder name stays (user, 2026-12-23). The staging copy needs the S12f names, and a new migration must repair production at release. → BR5, BR6.
2. **[Certain] Production keeps a broken trigger after release without a repair.** The `qc_incomings_sj_guard()` body still reads `sj_number` after the rename. The next update of an internal SJ field would fail. → BR6.
3. **[Likely] Size.** 72 conflict paths, 531 old-name lines. The conflicts sit in one module (qc incoming), as in the #1027/#1037 port. One inline track stays cheaper than a contract fork. No weak point in the business rules: main wins (#1049 BR1, user 2026-12-22).

### Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | Main wins for #1077, #1078, and #1079. Their behavior, contract shape, screens, and prints stay as on `e113537ce`. Staging adapts them only for BR2–BR6 and for what staging-only checks demand. | User 2026-12-22; #1049 BR1 |
| BR2 | Every read and write of the three PRs uses items (`item_id`, `items.name`, the item unit), never `raw_materials` or `rm_id`. Every stock posting stays on the item ledger. | Item master fresh start; #1049 BR2, BR3 |
| BR3 | Code and contract use the #995 port BR15 names. `sj_number`, `sj_date`, `sj_document_required`, `sj_qty`, `matches_sj`, and `SURAT_JALAN` become `delivery_note_number`, `delivery_note_date`, `delivery_note_document_required`, `delivery_note_qty`, `matches_delivery_note`, and `DELIVERY_NOTE`. Names that contain one of them follow: `sj_number_internal` → `delivery_note_number_internal`, `sj_number_absent` → `delivery_note_number_absent`. Names outside the list stay: the part `sj_files`, the error codes `QC_SJ_*`, local `SJ_*` constants, the value prefix `SJ-`, and the Indonesian UI text ("Surat Jalan", "SJ"). A first result that production stored with an old key (S11) replays under the new name: `LEGACY_KEYS` of `incoming-stored-result.shared.ts` gains `sj_number_internal` → `delivery_note_number_internal`. | #1049 BR4; S12f BR36, AC58; data.md §10 exception (S11) |
| BR4 | `20261222090500_qc_full_inspection` and `20261222160000_qc_hold_actions` keep their main folder names and stay byte-equal to main. | User 2026-12-23 (deployed); L138 |
| BR5 | `20261222230000_qc_internal_sj` keeps its main folder name. Its staging SQL creates the BR3 names on the renamed columns: column `delivery_note_number_internal`, CHECK `qc_incomings_internal_delivery_note_check`, function and trigger `qc_incomings_delivery_note_guard`. The rules of the CHECK and the guard stay as main has them. | User 2026-12-23; probe (Prisma 7 ignores the checksum of an applied file) |
| BR6 | A new migration after the staging newest repairs a database that ran main's `20261222230000_qc_internal_sj` (production). When the old names exist, it renames the column, the CHECK, the function, and the trigger to the BR5 names. It always replaces the function body with the BR5 body. On a database that ran the BR5 file, it changes nothing in effect. | `20261221100200` precedent; L138 |
| BR7 | Main lessons `L610`–`L616` get the ids `L648`–`L654`, and every citation follows. | L616; #1049 BR6 |
| BR8 | Staging-only behavior stays: the item ledger, the S12f history tables and names, the #1049 port (renamed migrations `20261222090000`–`090400`), the four CI shards, and the serial test isolation. | Branch model (flow §2.0.1) |

### Acceptance criteria

| ID | BR | Example | Test |
|---|---|---|---|
| AC1 | BR1 | Given the merged branch, when the main tests of `qc/incoming` (full inspection, hold actions, internal SJ, supplier batch), `qc/issue`, `qc/penyerahan`, and `purchase/tracking` run, then each passes with its main assertion unchanged except for item fixtures (BR2) and names (BR3). | API suite |
| AC2 | BR1 | Given the merged branch, when the main web tests of the full inspection card, the BA section, the inspection form print, and the receive dialog run, then each passes. | `test:ui`, web gate |
| AC3 | BR2 | Given the items-only rule of S12f, when the arch test `frozen-legacy-tables` runs, then it finds no new reader of a frozen table, and `rg -n -e rawMaterial -e rm_id -e raw_materials` on the files that the merge adds or changes under `apps/*/src` (tests included, `src/test/migration/` excluded) finds nothing new. | Arch test, `rg` |
| AC4 | BR3 | Given the merged branch, when the AC58 `rg` of `docs/modules/item/release/README.md` runs verbatim, with its three exclusions (`apps/api/src/test/migration/**`, `incoming-stored-result.shared.ts`, and its test), then it finds no file. The `sj_number_internal` key of `LEGACY_KEYS` (BR3, AC11) sits in an excluded file. | `rg` in verify |
| AC5 | BR3, BR5 | Given a received QC Incoming without a Surat Jalan, when it saves with `delivery_note_number_absent: true`, then `delivery_note_number` equals its `internal_batch_number`, `delivery_note_number_internal` is true, and the purchase tracking shipment shows `delivery_note_number_internal: true`. | API test (main BR65–BR67 cases) |
| AC6 | BR4, BR5 | Given an empty `_test` database, when `prisma migrate deploy` runs, then every migration applies, and `migrate status` says up to date. `20261222090500` and `20261222160000` are byte-equal to `e113537ce`. Given a database at the `staging` base `ee020374b`, when `migrate deploy` runs, then it applies exactly the 4 new folders, in order. | `test:migration`, `cmp` |
| AC7 | BR6 | Given a database at the `staging` base with the production state of the internal SJ objects (column `sj_number_internal`, CHECK `qc_incomings_internal_sj_check` on the renamed columns, function `qc_incomings_sj_guard()` with main's body, its trigger), when the repair migration runs, then the catalog has the BR5 names and no name with `sj_` on `qc_incomings`, and the guard refuses a second replacement of an internal SJ number. | migration test |
| AC8 | BR6 | Given a database that ran the BR5 file, when the repair migration runs, then it exits without an error, and the catalog and the guard behavior are unchanged. | migration test |
| AC9 | BR7 | Given the merged branch, when `lessons.ts check` runs, then it passes, and no lesson id exists twice. | `lessons.ts check` |
| AC11 | BR3 | Given a receive answer that production stored under main with `sj_number: "SJ-2612-IMP-005"` and `sj_number_internal: true`, when the same idempotency key replays after the release, then the answer shows `delivery_note_number: "SJ-2612-IMP-005"` and `delivery_note_number_internal: true`. | API test (`incoming-stored-result.shared.test.ts`) |
| AC10 | BR8 | Given the merged branch, when the full API suite, `test:ui`, and `test:migration` run, then each passes, the S12f and #1049 tests included. | verify |

### Abuse cases

| ID | Case | Expected |
|---|---|---|
| AB1 | A client sends `delivery_note_number_absent: true` with a `delivery_note_number` or a `delivery_note_date`. | 400 at that field (main AB32, BR3 names). |
| AB2 | A user replaces an internal SJ number a second time. | The guard refuses it (main BR65 guard, BR5 names). |
| AB3 | A user without `qc:incoming:decide` changes the hold texts of a decision. | 403 (main tests). |

### Coverage

| Category | Status | Source / question |
|---|---|---|
| C1 Problem and outcome | Clear | User 2026-12-23 |
| C2 Actors, permissions, scope | Clear | No new key; main keys |
| C3 Scope and non-goals | Clear | Problem and impact |
| C4 Rules and examples | Clear | BR1–BR8, AC1–AC11 |
| C5 Data, lifecycle, delete strategy | Clear | BR4–BR6; no delete path added |
| C6 States and transitions | Clear | Main module docs (BR1) |
| C7 UX flow and list mode | Clear | Main screens win (BR1); no new list screen |
| C8 Edge, failure, and abuse cases | Clear | AB1–AB3; main tests |
| C9 Integrations and background work | N/A | No queue, sheet, or integration change |
| C10 Non-functional, privacy, compliance | Clear | Production repair (BR6) |
| C11 Impact on modules and the contract | Clear | Codebase findings |
| C12 Terminology | Clear | S12f names (BR3) |
| C13 Completion signal | Clear | AC1–AC11 |
| Migration names | Clear | Q1 (user 2026-12-23) |

### Clarifications

### Session 2026-12-23

- Q1: Are the #1077–#1079 migrations applied in production? → A: yes; keep the main folder names (BR4, BR5, BR6).
- Q: Run shape? → A: one Orca worker `claude:claude-sonnet-5-5` builds; reviewer `codex:gpt-6-luna` medium, parallel slices, cap 5; no GitHub tracking (user 2026-12-23).

### Ready

Ready: 2026-12-23, Mikael (user, Ready stop after `23fd6e5c9`). Next: ARC (no new screen; design delta and plan in this file).

## Design

Session scope: `module` (qc, with the purchase tracking hunks of #1079). No open design choice: BR1 (main wins), the #1049 port, and Q1 answer each one, so no question batch.

### Approach

One merge commit of `origin/main` `e113537ce`, then port commits on top. Every conflict takes the staging file and applies main's hunk of `git diff 0369fc96a e113537ce -- <file>` onto it. Staging already holds main at `0369fc96a` ported to items and to the BR3 names. A hunk that names the RM model or an old name gets the staging equivalent in the same resolution (BR2, BR3). One inline track: the conflicts sit in one module, so a contract fork buys nothing.

### Conflict resolution per layer (72 paths, `/tmp/qc-back-merge-1077-1079/conflicts.txt`)

| Layer | Paths | Rule |
|---|---|---|
| `apps/api/prisma/schema.prisma` | 1 | Staging file + main's new models and fields. `sj_number_internal` → `delivery_note_number_internal` (BR3). No RM relation. |
| `apps/api/src/modules` | 17 | Staging file + main hunk. RM reads become item reads. Stock writes keep the staging item ledger calls. The constraint name `qc_incomings_sj_guard` in error mapping becomes `qc_incomings_delivery_note_guard` (BR5). |
| `apps/api/src/test` | 10 | Staging file + main cases, on the staging item fixtures (`qc.fixture.ts`, `incoming.fixture.ts`) and BR3 names. |
| `packages/shared/src` | 3 | Staging file + main hunk with BR3 names. |
| `apps/web/src` | 36 | Staging file + main hunk. `.rm` reads become the staging item fields (`item.name`, the item unit); BR3 names. |
| Docs and Postman | 5 | `docs/lessons/README.md`: both row sets, main ids renumbered (BR7). `docs/modules/qc/final-decision/data.md`, `docs/prd/README.md`, `docs/testing/agent-transport-probes.md`: both sides kept. Postman: staging collection + main's new and changed requests with BR3 names. |

Files that merge without a conflict still get the BR2 and BR3 port: every file of `git diff --name-only 0369fc96a e113537ce` is in scope of the `rg` checks of AC3 and AC4.

### Migrations (BR4–BR6)

| Folder | Source | Staging content |
|---|---|---|
| `20261222090500_qc_full_inspection` | main | byte-equal to `e113537ce` (BR4) |
| `20261222160000_qc_hold_actions` | main | byte-equal to `e113537ce` (BR4) |
| `20261222230000_qc_internal_sj` | main name | main's SQL with BR5 names: `delivery_note_number`, `delivery_note_date`, `delivery_note_number_internal`, `qc_incomings_internal_delivery_note_check`, `qc_incomings_delivery_note_guard` (function, trigger, and the `CONSTRAINT` value of its `RAISE`). Same rules, same messages apart from the names. A header comment says why the file differs from main |
| `20261223100000_qc_internal_delivery_note_repair` | new | BR6, below |

The repair migration (BR6), one transaction:

1. In a `DO $$` block, each step runs only when its old object exists (catalog read, as `20261221100200`):
   - `ALTER TABLE "qc_incomings" RENAME COLUMN "sj_number_internal" TO "delivery_note_number_internal"`;
   - `RENAME CONSTRAINT "qc_incomings_internal_sj_check" TO "qc_incomings_internal_delivery_note_check"`;
   - `ALTER TRIGGER "qc_incomings_sj_guard" ON "qc_incomings" RENAME TO "qc_incomings_delivery_note_guard"`;
   - `ALTER FUNCTION "qc_incomings_sj_guard"() RENAME TO "qc_incomings_delivery_note_guard"`.
2. `CREATE OR REPLACE FUNCTION "qc_incomings_delivery_note_guard"()` with the BR5 body, unconditionally.

Postgres keeps the CHECK expression and the trigger column list (`UPDATE OF`, `WHEN`) by column number, so the renames of `20261221100200` and of step 1 carry them. Only the plpgsql body is text; step 2 replaces it.

Order after T2 (the last 6 folders before `migration_lock.toml`): `20261222130000_item_special_test_required`, `20261222130100_qc_category_scope_keys`, `20261222160000_qc_hold_actions`, `20261222230000_qc_internal_sj`, `20261223090000_qc_no_destructive_test` (main #1085, Addendum), `20261223100000_qc_internal_delivery_note_repair`. `20261222090500_qc_full_inspection` sorts between `20261222090400_qc_special_test` and `20261222130000`. On a fresh database it runs before the two staging folders of 2026-12-22 13:00; it touches only `qc_counts`, `qc_decisions`, and its own table, so the order is safe (the probe of Codebase findings applied it after them; AC6 proves the fresh order).

Release path (production, for the PR text and the release runbook): the database already ran the three main folders. At release, `migrate deploy` applies the pending staging folders in name order, `20261221100200_qc_delivery_note_names` first among them, and `20261223100000` last. The reconciliation of the #1049 renamed folders (`20261222090000`–`090400`) is the work of `docs/release-qc-migration-rename`, not of this branch.

### Contract and permissions

No new permission key. Main's three new routes keep main's `requirePerm` and their 401/403 tests. Wire field names follow BR3 (`delivery_note_number_internal`, `delivery_note_number_absent`); the responses are additive for staging clients.

### SOP decisions

| Choice | Rule |
|---|---|
| Main folder names kept; two files byte-equal | L138, user Q1 |
| Internal SJ file edited in staging, repaired by a state-aware migration | D13; `20261221100200` precedent |
| Stock posting stays on the item ledger | #1049 BR2, D09 |
| No new frozen-table reader | S12f BR34 (`frozen-legacy-tables.arch.test.ts`) |
| Each changed endpoint keeps its 401/403 tests from main | T07 |
| Lesson ids renumbered at the merge | L616, L118 |

## Change brief

- Merge `origin/main` `e113537ce` (#1077, #1078, #1079) into this branch. Main's QC behavior wins (BR1). Every read, write, and stock posting uses items (BR2). Code and contract use the BR3 names.
- Keep the main migration folders. Two stay byte-equal (BR4). `20261222230000_qc_internal_sj` gets the BR5 names. The new `20261223100000_qc_internal_delivery_note_repair` repairs production at release (BR6). Renumber main lessons `L610`–`L616` to `L648`–`L654` (BR7).
- Design: `## Design` above. Module docs come from main with the merge: `docs/modules/qc/{full-inspection,form-templates}/`, `docs/modules/qc/final-decision/`, `docs/modules/qc/special-test/README.md`. T14 ports their old names.
- Non-goals: no behavior beyond the three PRs, no change to `main`, no deploy, no reconciliation of the #1049 folders.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | – (discovery done) | Ready stop passed (`23fd6e5c9`) | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T0–T4, T14–T15 | Start bundle approved; merge commit; contract SHA; records | BE, FE (Mikael Aditya N); after T15: QA |
| BE | Mikael Aditya N | T5–T10 | `be` rows in the ledger, API suite and typecheck green, security evidence, CODE track review APPROVED | ARC (records) |
| FE | Mikael Aditya N | T11–T13 | `fe` rows in the ledger, web gate and `test:ui` green, security evidence, CODE track review APPROVED | ARC (records) |
| QA | Mikael Aditya N | T16–T19 | CODE branch review APPROVED, QA report PASS, sign-off | User (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T0 | docs | ARC | docs | this plan (Execution Context: approval, mode, base commit) | `feature-plan` | – | Commit `docs(plan): back-merge QC full inspection, BA texts, internal SJ approved` exists before T1; `bun scripts/base-branch.ts --fetch --require` exits 0; `git merge-base --is-ancestor origin/staging HEAD` exits 0 (when not, merge `origin/staging` first and record it, L487); the dev database `flamboyan_qcbm3` is at the base head: `migrate status` up to date | T3 |
| T1 | contract | ARC | merge | merge commit of `e113537ce`: the 72 paths of Design → Conflict resolution per layer; the T1 rows of N2 as main has them, with renumbered lesson citations; `docs/lessons/L610`–`L616` renamed to `L648`–`L654` with their index rows and every citation (BR7) | `backend-dev-flow`, `frontend-dev-flow`, `lessons-learned` | A08 | `git diff --name-only --diff-filter=U` prints nothing; `rg -n -e '^<<<<<<< ' -e '^>>>>>>> ' apps packages docs` finds nothing (positive control: the same `rg` on `/tmp/qc-back-merge-1077-1079/marker.txt`, a file with one `<<<<<<< x` line, prints it); `rg -n -e 'L61[0-6]' <the main files of N2>` shows only renumbered ids or staging ids that the line already had (positive control: `rg -c L648 docs/lessons/README.md`); `bun .agents/skills/lessons-learned/scripts/lessons.ts check` ok (AC9); the resolution rule per path in the ledger. Typecheck may stay red until T5 and T11; T2 records the caller list | T0 |
| T2 | contract | ARC | migration, shared contract | `apps/api/prisma/migrations/20261222230000_qc_internal_sj/migration.sql` (BR5), `apps/api/prisma/migrations/20261223100000_qc_internal_delivery_note_repair/migration.sql` (new, BR6), `apps/api/prisma/schema.prisma` (BR3 names, no RM relation), `packages/shared/src/qc/**`, `packages/shared/src/purchase/tracking/**`, `packages/shared/src/enums.ts`, their `.schema.test.ts` | `backend-database`, `backend-endpoint` | D01, D13, H01, H06 | `cmp` of `20261222090500` and `20261222160000` with `git show e113537ce:<path>` (AC6); from `apps/api`: `env DATABASE_URL=<dev> bunx prisma migrate deploy` on the dev database at the base head applies exactly the 4 folders of Design → Migrations in order (AC6), `migrate status` up to date, the same deploy on an empty database `flamboyan_qcbm3_empty` (AC6, drop it after), `bunx prisma generate`, the same deploy on the test URL; `bun run --cwd packages/shared gate`; `rg -n -e sj_number -e sj_date -e sj_qty -e sj_document_required -e matches_sj -e SURAT_JALAN packages/shared/src apps/api/prisma/schema.prisma` finds nothing (positive control: `rg -c delivery_note_number packages/shared/src`); `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` caller list (file, errors, owner task) in the ledger (L566) | T1 |
| T3 | contract | ARC | self-review | – | `feature-plan` | – | Ledger rows `self-review SA` and `self-review ARC` (plan checklist, plan-checks greps) before the start bundle | – |
| T4 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA (the T2 commit) and the T2 caller list in the ledger; next BE and FE (Mikael Aditya N). ARC stops | T2 |
| T5 | be | BE | service, endpoint | `apps/api/src/modules/application/qc/**`, `apps/api/src/modules/application/purchase/tracking/**` (main hunks on items, BR2, BR3; the list is `git diff --name-only 0369fc96a e113537ce -- apps/api/src/modules apps/api/src/lib`); `qc/incoming/internal/incoming-stored-result.shared.ts` (`LEGACY_KEYS`, AC11); `apps/api/src/app.ts` and `apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts` (main hunks) | `backend-endpoint`, `backend-database`, `backend-testing` | A01, A08, D03, D09, S11, T07 | `rg -n -e rm_id -e rawMaterial -e raw_materials` on the T5 files finds no line that `origin/staging` does not have (AC3); `rg -n qc_incomings_sj_guard apps/api/src` finds nothing (positive control: `rg -c qc_incomings_delivery_note_guard apps/api/src`); `bun run --cwd apps/api typecheck` exit 0 for `src/modules`; `bun run --cwd apps/api check:conventions` exit 0 | T4 |
| T6 | be | BE | tests | main's test changes under `apps/api/src/test/` outside `migration/` (46 paths of N2), on the staging item fixtures and BR3 names | `backend-testing` | T07, T08, T09 | Every main test file of N2 under `apps/api/src/test/` outside `migration/` is ported or mapped in the ledger (AC1); `bun run --cwd apps/api test src/test/qc/ src/test/purchase/tracking/` green; AC5 (internal SJ receive), AC11 (`incoming-stored-result.shared.test.ts`, fails first without the new key), and AB1–AB3 cases present and green | T5 |
| T7 | be | BE | tests | `apps/api/src/test/migration/{qc-full-inspection,qc-hold-actions,qc-internal-sj}.migration.test.ts` (item fixtures, BR5 names); a new `qc-internal-delivery-note-repair.migration.test.ts` (AC7, AC8) | `backend-database`, `backend-testing` | D13 | AC7 and AC8 fail first (no repair folder), then green; `bun run --cwd apps/api test:migration` green (AC6–AC8), alone, after the API suite (L620); typecheck clean | T6 |
| T8 | be | BE | tests | `apps/api/src/test/arch/**` only when a main file adds a frozen-table read (AC3) | `backend-testing` | A08 | `bun run --cwd apps/api test src/test/arch/` (AC3); the AC58 `rg` of `docs/modules/item/release/README.md` AC58, run verbatim with its three exclusions, finds nothing (AC4; positive control: the same `rg` on `origin/main` finds files) | T7 |
| T9 | be | BE | self-review | – | `backend-security-review` | – | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd apps/api test` (AC10); security evidence `docs/reviews/2026-12-23-back-merge-qc-full-inspection-ba-sj-be-security.md`; ledger row `self-review BE` | T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | CODE track review (codex:gpt-6-luna medium, parallel slices) APPROVED; next ARC. BE stops | T9 |
| T11 | fe | FE | ui, api-client | the 36 web conflict paths and every main web change of N2 (174 paths, also `components/providers/notification.tsx`, `components/ui/form/date-picker.tsx`, `lib/utils/print-report.ts` and their tests): `.rm` reads → item fields, BR3 names; their tests under `apps/web/src/test/**` | `frontend-dev-flow`, `frontend-api-client`, `frontend-testing` | FA02, F002, FT02, DS-N01 | `bun run --cwd apps/web test:logic src/test/qc src/test/purchase` and `test:ui src/test/qc src/test/purchase` green (AC2); `rg -n -e sj_number -e sj_date -e sj_qty -e matches_sj -e SURAT_JALAN apps/web/src` finds nothing (positive control: `rg -c delivery_note_number apps/web/src/features/qc`); `rg -n -e '\.rm\b' -e '\.rm\?' apps/web/src/features/qc` finds no line that `origin/staging` does not have | T4 |
| T12 | fe | FE | self-review | – | `frontend-security-review` | – | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun run --cwd apps/web build`; security evidence `docs/reviews/2026-12-23-back-merge-qc-full-inspection-ba-sj-fe-security.md`; ledger row `self-review FE` | T11 |
| T13 | fe | FE | hand-off | – | none (hand-off) | – | CODE track review APPROVED; next ARC. FE stops | T12 |
| T14 | docs | ARC | docs | `docs/modules/qc/{full-inspection,form-templates,final-decision}/*.md`, `docs/modules/qc/special-test/README.md` (BR3 names, BR5 object names), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (BR3 names) | `module-documentation` | – | `rg -n -e sj_number -e sj_date -e sj_qty -e matches_sj -e RawMaterial docs/modules/qc/full-inspection docs/modules/qc/form-templates` finds nothing (positive control: `rg -c delivery_note docs/modules/qc/final-decision`); `bun run --cwd apps/api postman:validate`; `bun scripts/check-parity.ts --strict`; committed before the CODE branch review | T10, T13 |
| T15 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; rollout note in the PR draft (Design → Migrations → Release path); next QA. ARC stops | T14 |
| T16 | qa | QA | black box | `docs/qa/2026-12-23-back-merge-qc-full-inspection-ba-sj.md` → Black box | `backend-testing`, `frontend-testing` | – | One BB row per AC1–AC11 and AB1–AB3 with its test or command and result; every row PASS | T15 |
| T17 | qa | QA | white box | same file → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR8 with `path:line` and its test; security evidence PASS; CODE branch review APPROVED | T15 |
| T18 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA` | T16, T17 |
| T19 | qa | QA | hand-off | same file → Sign-off | none (hand-off) | – | QA sign-off; `branch-finish`; finish as the user chooses at the end stop | T18 |

- N2: path map of `git diff --name-only 0369fc96a e113537ce` (385 paths, counted 2026-12-23, `/tmp/qc-back-merge-1077-1079/main-paths.txt`): `apps/api/prisma/` 4 and `packages/shared/` 23 → T2; `apps/api/src/` outside `test/` 31 → T5; `apps/api/src/test/` outside `migration/` 46 → T6; `apps/api/src/test/migration/` 3 → T7; `apps/web/` 174 → T11; `docs/modules/`, `docs/prd/` 18 and `apps/api/docs/` 1 → T14; `docs/lessons/` 8 and the other docs (plans 4, QA report 1, review records 70, `docs/product-context.md`, `docs/testing/agent-transport-probes.md`) → T1.
- N1: T1 and T2 run in one worker session; the T1 merge commit may keep a red typecheck, and T2 records the callers.

## Addendum 2026-12-23: main #1085 (QC without a destructive special test)

After the start bundle, main moved from `e113537ce` to `6ce6ff1311`: #1085 `hotfix/qc-no-destructive-test`. The user decided on 2026-12-23 that #1085 joins this branch ("Ikut di branch ini"). This addendum adds its rules, cases, and tasks. Every other section stays valid. Where AC6 says "the 4 new folders", read "the 5 new folders".

### Codebase findings (#1085, checked 2026-12-23)

- `git log e113537ce..6ce6ff1311`: 62 commits; `git diff --name-only`: 132 paths, +4001/−2500. Code: 43 files under `apps/api/src/modules`, `apps/web/src/features`, `packages/shared/src`, +297/−634.
- `git merge-tree --write-tree HEAD 6ce6ff1311` (HEAD `3eabe49fdb`): 25 conflict paths (`/tmp/qc-back-merge-1077-1079/conflicts-1085.txt`). API modules 6 (`incoming.decision.service.ts`, `incoming.full-inspection.service.ts`, `internal/incoming-decision-{posting,rules,view}.shared.ts`, `qc/internal/goods-issue.shared.ts`); API tests 9 (special-test, final decision, `qc/issue`, `qc.fixture.ts`, `setup.ts`); web 6 (`incoming-decision-history.tsx`, `incoming-lot-quantities.tsx`, `special-test-card.tsx`, `incoming-decision-forms.ts`, `ba-hold-print.ts`, `quality-report-print.ts`); shared 2 (`incoming.schema.ts`, `issue.schema.test.ts`); docs 2 (`docs/modules/qc/special-test/api.md`, `docs/prd/README.md`).
- Migration `20261223090000_qc_no_destructive_test` (80 lines, own `BEGIN`/`COMMIT`): a guard that refuses destructive data, then drops 9 triggers, 8 functions, 5 constraints, 1 index, and the columns `qc_decision_special_tests.destructive`, `qc_issues.special_test_id`, `qc_lots.special_sample_qty`. It restores the `qc_lots_quality_status_check` text of the lot-quality migration. Probe: applied to a copy of `flamboyan_qcbm3` at `3eabe49fdb`, exit 0; the CHECK afterwards equals the text of staging `20261221090300_qc_lot_quality`. Staging holds the dropped objects in `20261222090400_qc_special_test` (the #1049 name of main `20261221152205_qc_special_test`).
- Its folder name sorts after the repair folder of BR6 only by the text after the timestamp; both used `20261223090000`.
- Added lines of #1085 under `apps` and `packages` hold no `sj_` name. Its migration test inserts `qc_lots` rows with `rm_id` and names main folders `20261221152205` and `20261222230000`. #1085 adds no lesson.

### Business rules (addendum)

| ID | Rule | Source |
|---|---|---|
| BR9 | Main wins for #1085 (BR1 applies). Staging adapts it for BR2, BR3, and BR8 only. After the merge, no module, shared, or web QC file reads or writes `special_sample_qty`, `special_test_id` of `qc_issues`, or the `destructive` field of a special test, also in staging-only code paths. | User 2026-12-23 |
| BR10 | `20261223090000_qc_no_destructive_test` keeps its main folder name and stays byte-equal to `6ce6ff1311`. | BR4 rule; L138 |
| BR11 | The BR6 repair folder becomes `20261223100000_qc_internal_delivery_note_repair`, so it sorts after the #1085 folder. No database outside this worktree ran it, so the rename is free. | Addendum finding |

### Acceptance criteria (addendum)

| ID | BR | Example | Test |
|---|---|---|---|
| AC12 | BR10, BR11 | Given the merged branch, `cmp` of `20261223090000_qc_no_destructive_test` with `git show 6ce6ff1311:<path>` exits 0. Given an empty `_test` database, `migrate deploy` applies every folder, the #1085 folder before the repair folder, and `migrate status` says up to date. Given a database at the `staging` base `ee020374b`, `migrate deploy` applies exactly the 5 new folders, in order. | `cmp`, `test:migration` |
| AC13 | BR9, BR10 | Given the ported `qc-no-destructive-test.migration.test.ts` on the staging folder names (`20261222090400_qc_special_test`) and item fixtures, when it runs, then AB15 (destructive data refuses, nothing changes) and AC54 (the migration commits, the kept objects still refuse) pass. | `test:migration` |
| AC14 | BR9 | Given the merged branch, every test title that #1085 adds (`git diff e113537ce 6ce6ff1311` of the test files) exists in the branch, or the ledger maps it to its renamed title. `rg -n -e special_sample_qty -e special_test_id -e '\bdestructive\b' apps/api/src/modules packages/shared/src apps/web/src/features/qc apps/api/prisma/schema.prisma` finds no line that `6ce6ff1311` does not have, apart from `variant="destructive"` (positive control: the same `rg` on `3eabe49fdb` finds lines). | title check, `rg` |

### Tasks (addendum)

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T20 | contract | ARC | merge, migration, contract | merge commit of `6ce6ff1311` (the 25 paths above; the #1085 docs, plan, QA report, and review records as main has them); `git mv` of the repair folder to `20261223100000_qc_internal_delivery_note_repair` (BR11) and every reference to the old name in code, tests, and docs outside the ledger; `apps/api/prisma/schema.prisma`; `packages/shared/src/qc/**` | `backend-database`, `backend-endpoint` | D01, D13, H06 | `git diff --name-only --diff-filter=U` prints nothing; conflict-marker `rg` as T1; `cmp` of the BR4 and BR10 folders; `rg -n 20261223090000_qc_internal_delivery_note_repair apps docs/modules docs/plans/2026-12-23-back-merge-qc-full-inspection-ba-sj.md` finds only ledger rows; `prisma validate`; `migrate deploy` on the dev database (applies the #1085 folder and the renamed repair folder) and on the test database; `migrate deploy` on an empty `flamboyan_qcbm3_empty` (AC12, drop it after); `bunx prisma generate`; `bun run --cwd packages/shared gate`; `bun run check:parity`; contract SHA in the ledger | T14 |
| T21 | be | BE | service, tests | the 6 API module conflicts and the 9 API test conflicts; the #1085 module files that the merge takes without a conflict (for example `qc/incoming/internal/incoming-count-posting.shared.ts`): check each against `git diff e113537ce 6ce6ff1311 -- apps/api/src/modules` and the item model (BR2); every staging-only path of BR9 (`purchase/internal/reject-followup.shared.ts`, `purchase/po/reject-followup/reject-followup.service.ts`, `qc/incoming/internal/incoming-decision-correction.shared.ts`, `qc/internal/recheck-issue.shared.ts`, `qc/issue/issue.service.ts`, as the AC14 `rg` shows); every other #1085 test under `apps/api/src/test/` outside `migration/`, on item fixtures | `backend-endpoint`, `backend-testing` | A01, D03, D09, S11, T07 | AC14 `rg` and title check; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api check:conventions`; `bun run --cwd apps/api test src/test/qc/ src/test/purchase/` green | T20 |
| T22 | be | BE | tests | `apps/api/src/test/migration/qc-no-destructive-test.migration.test.ts` (staging folder names, item fixtures); the repair migration test and the names catalog test on the BR11 folder | `backend-database`, `backend-testing` | D13 | AC12, AC13: `bun run --cwd apps/api test:migration` green, alone, after the API suite (L620) | T21 |
| T23 | fe | FE | ui, api-client, tests | the 6 web conflicts and every other #1085 web change with its tests; `packages/shared/src/qc/issue/issue.schema.test.ts` | `frontend-dev-flow`, `frontend-testing` | FA02, FT02 | AC14 `rg` on `apps/web/src/features/qc`; `bun run --cwd apps/web test:logic src/test/qc src/test/purchase`; `test:ui src/test/qc src/test/purchase` green | T20 |
| T24 | docs | ARC | docs | `docs/modules/qc/special-test/*.md`, `docs/modules/qc/{full-inspection,final-decision,lot-inspection}/*.md`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md` as main has them with the BR3 names | `module-documentation` | – | old-name `rg` of T14 on `docs/modules/qc/special-test` finds nothing; `postman:validate`; `bun scripts/check-parity.ts --strict` | T21, T23 |
| T25 | be, fe | BE, FE | verify | – | `backend-verify`, `frontend-verify` | – | api gate, full API suite (AC10), `test:migration`, shared gate, web gate, `test:ui`, web build, `check:security` (update both security evidence files for #1085), `lessons.ts check`, AC4 `rg`; ledger rows per task | T22, T24 |

Order: T20 → T21, T23 (one worker, in order) → T22 → T24 → T25 → the CODE review of the whole branch (T10, T13) → T15 → QA (T16–T19 also cover AC12–AC14 and BR9–BR11).

## Ownership

| Track | May write | Owner |
|---|---|---|
| contract | everything in T1 (merge commit only); then `apps/api/prisma/**`, `packages/shared/src/**` | ARC |
| be | `apps/api/src/**` | BE |
| fe | `apps/web/**` | FE |
| docs | `docs/modules/**`, `docs/prd/README.md`, `apps/api/docs/postman/**`, the plan ledger | ARC |
| qa | `docs/qa/2026-12-23-back-merge-qc-full-inspection-ba-sj.md`, `docs/reviews/*qa*` | QA |

## Execution Context

- Plan approved: user 2026-12-23 (start bundle: "1 = Full execution"; DESIGN+PLAN r2 APPROVED); Addendum #1085: user 2026-12-23 ("Ikut di branch ini")
- Execution mode: 1 (Full execution)
- Transport: inline, in an Orca worker session of the Main executor (orca `worker-start`, L277)
- Orchestrator: claude:claude-opus-5-5 (this session: dispatch, review loops, finish)
- Doc author: claude:claude-opus-5-5 (this session; SA and ARC)
- Doc reviewer: codex:gpt-6-luna, effort medium
- Main executor (contract, be, fe, docs, qa tasks): claude:claude-sonnet-5-5 (user 2026-12-23)
- Code reviewer: codex:gpt-6-luna, effort medium, parallel slices
- Review cap: 5
- Finish: asked at the end stop (user 2026-12-23)
- GitHub tracking: no
- Team mode: team
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N
- QA report: docs/qa/2026-12-23-back-merge-qc-full-inspection-ba-sj.md (AC1–AC14, AB1–AB3, BR1–BR11)
- Base commit: ee020374b (origin/staging, checked 2026-12-23)
- Contract SHA: `b79bd2a97c` (T2)
- Environment: worktree `/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-qc-bm-1077-1079`; dev database `flamboyan_qcbm3` (Redis 6383 DB 15); test database `flamboyan_qcbm3_test` (Redis 6383 DB 14; parallel workers on 6380); API port 3013

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before its hand-off.

| Step | Task | Agent | Commit | Command | Exit | Result |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 (inline) | `23fd6e5c9` | `feature-discovery` Definition of Ready | 0 | Every category Clear or N/A; BR1–BR8 each with an AC; Q1 answered; 0 ASSUMPTION. Pass |
| self-review ARC | T3 | claude:claude-opus-5-5 (inline) | (plan commit) | `feature-plan` checklist, plan-checks greps | 0 | Every task has Owner, skill, rules, Verification; groups in hand-off order with self-review and hand-off rows; QA group complete; N2 maps all 385 main paths; the contract task holds no `apps/api/src` path; BR1–BR8 and AC1–AC11 each map to a task. Greps: the renamed fields `sj_number_internal`, `sj_number_absent` and the guard name reach 56 main files, all under T2, T5, T6, T7, T11, or T14; `LEGACY_KEYS` (S11) got AC11; no test outside `src/test/migration/` lists `qc_incomings` constraint names. Pass |
| review DESIGN+PLAN | – | codex:gpt-6-luna medium | `284a357a78` → `4614ecc88d` | `.agents/prompt-review.md` stage DESIGN+PLAN; r1 two Orca slices, r2 one delta slice | 0 | r1 REVISE (S1 F1 partly accepted: AC4 wording; S2 both findings withdrawn; author added 6 explicit main paths to T2, T5, T11), r2 REVISE then APPROVED after the evidence (F1 quoted a command that the plan does not hold) ([r1](../reviews/2026-12-23-back-merge-qc-full-inspection-ba-sj-design-plan-r1.md), [r2](../reviews/2026-12-23-back-merge-qc-full-inspection-ba-sj-design-plan-r2.md)); no lesson (a reviewer misquote, no rule gap) |
| task | T0 | claude:claude-opus-5-5 (inline) | `1226591eee` → (this commit) | `bun scripts/base-branch.ts --fetch --require`; `git merge-base --is-ancestor origin/staging HEAD`; `prisma migrate status` on `flamboyan_qcbm3` | 0 | base `origin/staging` `ee020374b` is an ancestor; dev database up to date; approval and mode recorded |
| task | T1 | claude:claude-sonnet-5-5 | `72bf2dd38b` | `git merge origin/main` (`e113537cee`); `lessons.ts check` | 0 | 72 conflicts. API modules: the staging file plus the main hunk. Web: aliased imports. Postman: semantic JSON merge. Names of 47 main files renamed by BR3. Lessons L610–L616 → L648–L654 (README rows and citations updated). `schema.prisma` and `incoming.schema` BR3 edits are in this merge commit, not in T2. lessons: ok (654) |
| task | T2 | claude:claude-sonnet-5-5 | `b79bd2a97c` | `prisma validate`; `cmp` of the BR4 migrations; `migrate deploy` (dev, empty, test) | 0 | Migration `20261222230000_qc_internal_sj` with the BR3/BR5 names; repair migration `20261223090000_qc_internal_delivery_note_repair`. Callers of the contract: the QC incoming modules, their tests, and the web QC features, all handled in T5, T6, T11. Web typecheck at T2 not recorded |
| task | T4 | claude:claude-sonnet-5-5 | `b79bd2a97c` | – | – | Contract SHA `b79bd2a97c` |
| task | T5 | claude:claude-sonnet-5-5 | `c3cb38713d` | AC11 test red then green | 0 | `assertQcCategory`, `lockItemLots*`, `LockedItemLot`; `LEGACY_KEYS` gains `sj_number_internal` |
| task | T6 | claude:claude-sonnet-5-5 | `bbf5e681e5`, `e6865678a6` | per-file serial runs; scoped `bun run test`; API `tsc` | 0 | Main tests ported to item fixtures (`shipToQc`, `cleanupItemAndPlanIncoming`, item stock ledger, `qc.category*Read`, `planInput` with 4 arguments). Deviations: `hold-action-answers` create/update cases removed (services gone); BR20 test reduced (handover gone); M1 rewritten as an item lot without paired FG; FG whole-unit code is `QC_ITEM_UNIT_QTY_INVALID`; `arrivalWithoutSj` makes a legacy arrival (link cut, `kinds: []` with triggers off); `special-test` ledger test has a reason and no defect at Re. `e6865678a6` restores the s3Lib spies of the hold action race test (convention test) |
| task | T7 | claude:claude-sonnet-5-5 | `77df8b72f4`, `464a046757`, `3299c3b92b` | `NODE_ENV=test bun test --serial` per file; `bun run --cwd apps/api test:migration` | 0 | Three main migration tests renamed; repair test red then green (7 pass, AC7 AC8); repair migration uses `current_schema()` (change after T2); names catalog test lists the internal number objects. Full `test:migration`: 1378 pass, 0 fail. A first run failed once on a 120 s hook of `qc-penyerahan-to-handovers` right after the parallel API suite; the file passes alone and in the second full run |
| task | T8 | claude:claude-sonnet-5-5 | – | `bun run --cwd apps/api gate`; AC58 `rg` | 0, 1 | gate: conventions, arch 128 pass, tsc. AC58 `rg` finds nothing (exit 1; positive control 120 files on `e113537cee`) |
| task | T9 | claude:claude-sonnet-5-5 | `df1b0e5c52` | `bun run --cwd apps/api test` | 0 | Full API suite: 13473 tests, 1 fail (the s3 spy convention, fixed in `e6865678a6`, file re-run 15 pass). The BE security evidence file went in `df1b0e5c52` |
| self-review BE | T5–T9 | claude:claude-sonnet-5-5 | `df1b0e5c52` | backend-security-review checklist | 0 | Evidence `docs/reviews/2026-12-23-back-merge-qc-full-inspection-ba-sj-be-security.md`, Status PASS |
| task | T11 | claude:claude-sonnet-5-5 | `df1b0e5c52`, `58df9e70c2`, `d7d7c25702` | web `tsc`; `bun run --cwd apps/web gate`; `test:ui`; `build` | 0 | `.rm.*` reads → `item.item.*`/`item.unit.name`; FA05 aliases; QC read key (`qcCategoryRead`) in the hold action, the move card, and the batch dialog upload; web tests grant `qc:category:*:read`; `openDecision` awaited in the staging special-test test; `RECEIVE_GRANTS` gets the QC key. gate: 7155 tests; `test:ui`: 6499 pass (one flaky run of `hold-action-dialog` under load, 3/3 pass alone) |
| task | T12 | claude:claude-sonnet-5-5 | `e1cfa6a09d` | `check:security` | 0 | FE security evidence `docs/reviews/2026-12-23-back-merge-qc-full-inspection-ba-sj-fe-security.md`, Status PASS |
| self-review FE | T11–T12 | claude:claude-sonnet-5-5 | `e1cfa6a09d` | frontend-security-review checklist | 0 | No finding; the three Purchase-key reads were ported to the QC key |
| task | T14 | claude:claude-sonnet-5-5 | `192fda8ba7` | `rg` of old names in the QC docs; `postman:validate`; `check-parity --strict` | 0 | Final decision and form template docs use the BR3/BR5 names; `arrival-document` docs left (staging history) |
| self-review ARC | T14 | claude:claude-sonnet-5-5 | `192fda8ba7` | module-documentation checklist | 0 | Docs match the code names; parity strict 0 error; postman valid |
| lesson map | – | claude:claude-sonnet-5-5 | `72bf2dd38b` | – | – | Main L610–L616 → staging L648–L654 |
| verify | final | claude:claude-sonnet-5-5 | `e1cfa6a09d` | api gate; shared gate; web gate; `lessons.ts check`; `check:security` | 0 | api gate 0; shared 3380 pass; web gate 0; lessons ok (654); security-quality PASS. `git diff --check` flags two lines carried from main (migration EOF blank line, review r3 trailing space): kept byte-equal to main |
| review DESIGN+PLAN | Addendum | codex:gpt-6-luna medium | `5d8ae09470` → `a650165d55` | `.agents/prompt-review.md` stage DESIGN+PLAN, one delta slice | 0 | r3 REVISE (F1: T21 named no #1085 module file without a conflict; partly accepted, T21 Files extended), then APPROVED ([r3](../reviews/2026-12-23-back-merge-qc-full-inspection-ba-sj-design-plan-r3.md)); no lesson (text coverage, no rule gap) |
| task | T20 | claude:claude-sonnet-5-5 | `ea7a9aeae0` | `git merge 6ce6ff1311` (`origin/main` checked equal); `git mv` repair folder; `cmp` of the BR4 and BR10 folders with `git show 6ce6ff1311:<path>`; `prisma validate`; `migrate deploy` on dev, test, and an empty `flamboyan_qcbm3_empty` (dropped after); `prisma generate`; shared gate; `check-parity` | 0 | Contract SHA of the addendum: `ea7a9aeae0`. 25 conflicts, all manual (main deletes what staging adapted): the staging file plus the main hunk, items only, BR3 names. Repair folder is `20261223100000_qc_internal_delivery_note_repair` (BR11); the comment in `20261222230000_qc_internal_sj` names it. The old row of `_prisma_migrations` was deleted on the two scratch DBs only, then `migrate deploy` applied the #1085 folder and the renamed repair. `cmp` of 3 folders ok. Empty DB: #1085 folder before the repair, status up to date. Shared gate 3380 pass. Not run: the AC12 deploy on a database at the staging base `ee020374b` (no dump of that base here) |
| task | T21 | claude:claude-sonnet-5-5 | `02722d2dde`, `5a40db9820` | AC14 `rg` (`git grep -P` on `3eabe49fdb`, HEAD, `6ce6ff1311`); title check `/tmp/qc-back-merge-1077-1079/titles.py`; API typecheck; `check:conventions`; scoped `bun run test src/test/qc/ src/test/purchase/` | 0 | AC14 `rg`: control `3eabe49fdb` 224 lines; HEAD 90 lines; `6ce6ff1311` 90 lines; `comm` of the line sets: the only HEAD-only line is a Tailwind class `text-destructive` on `line.unit.name` (item name), no field. Title check: 159 titles added by #1085, 0 missing. Typecheck 0 error; conventions 0 error. Scoped run 3941 pass, 0 fail. Removed: `qc/internal/goods-issue.special-test.test.ts` (3 tests, staging-only, tested the item-ledger posting of the destructive test that #1085 removes, BR9); the two `special-test N3 ... specialTestHold` tests of `issue.service.test.ts` (the option is gone in main). Changed: `stockMovement.count()` → `itemStockMovement.count()` in 2 tests (arch AC24 refuses the legacy table); `lockLots` → `lockItemLots`; `lotState` by slug in `final-decision` AC30 |
| task | T23 | claude:claude-sonnet-5-5 | `acd192d7bc` | web `tsc`; `check:conventions`; `test:logic src/test/qc src/test/purchase`; `test:ui src/test/qc src/test/purchase` | 0 | 0 error; logic 2665 pass (158 files); ui 3278 pass (156 files). `qcQty` import kept in `incoming-lot-quantities.tsx`. `shared/issue.schema.test.ts`: staging S4-2c test block kept beside main's new block |
| task | T22 | claude:claude-sonnet-5-5 | `3b06b4b346` | `bun test --serial` of the file; `test:migration` | 0 | `qc-no-destructive-test.migration.test.ts`: 41 pass (40 before, plus the BR11 sort case); `item_id`/`item_type` replace `rm_id`; comments name the staging folder. Folder lookup is by suffix, so the repair and names catalog tests needed no change. Full `test:migration` (alone, after the API suite, L620): first run 1419 pass and 2 hook timeouts (120 s) in `qc-penyerahan-to-handovers` and `qc-audit-event-type-main-values` (replay database creation right after the parallel suite; both pass alone); second run 1419 pass, 0 fail, exit 0 |
| task | T24 | claude:claude-sonnet-5-5 | (merge `ea7a9aeae0`) | old-name `rg` on `docs/modules/qc/special-test`, `full-inspection`, `form-templates`; `postman:validate`; `check-parity --strict` | 0 | #1085 docs came in as main has them; no old name found. `lot-inspection/data.md:73` keeps `matches_sj` (staging text about an old migration, left unchanged). postman valid; parity 0 error |
| self-review ARC | T20, T24 | claude:claude-sonnet-5-5 | `ea7a9aeae0` | contract and docs checklist | 0 | BR10 folder byte-equal to main; BR11 folder sorts after it; docs match code names |
| self-review BE | T21, T22 | claude:claude-sonnet-5-5 | (this commit) | backend-security-review checklist | 0 | Evidence `…-be-security.md` has an addendum for #1085, Status PASS |
| self-review FE | T23 | claude:claude-sonnet-5-5 | (this commit) | frontend-security-review checklist | 0 | Evidence `…-fe-security.md` has an addendum for #1085, Status PASS |
| verify | T25 | claude:claude-sonnet-5-5 | HEAD of this commit | api gate; full API suite; `test:migration`; shared gate; web gate; `test:ui`; web build; `check:security`; `lessons.ts check`; AC58 `rg` | 0 | api gate 0 (arch 128 pass); full API suite `api-full3.log` 13442 pass, 0 fail (a first run `api-full2.log` is invalid: the disk was full and Postgres was down); `test:migration` 1419 pass; shared 3380 pass; web gate 7144 pass; `test:ui` 6497 pass; build 0; `check:security` PASS twice; lessons ok (654); AC58 `rg` exit 1 (none); parity strict 0 error; `git diff --check` flags the same two lines carried from main |
| task | AC12 | claude:claude-opus-5-5 (inline) | `ec1f7385d9` | `migrate deploy` of the `ee020374bb` migrations into a new `flamboyan_qcbm3_base`, then `migrate deploy` and `migrate status` of the branch | 0 | Applied exactly `20261222090500`, `20261222160000`, `20261222230000`, `20261223090000_qc_no_destructive_test`, `20261223100000_qc_internal_delivery_note_repair`, in order; up to date; catalog has `delivery_note_number_internal`, `qc_incomings_internal_delivery_note_check`, `qc_incomings_delivery_note_guard` |
| review CODE | T10, T13 | codex:gpt-6-luna medium | `ec1f7385d9` | `.agents/prompt-review.md` stage CODE, slices S1 (backend), S2 (tests), S3 (frontend) | 0 | APPROVED in r1, no finding; S1 coverage extended to all 23 API and shared conflict files; S2 judged the six builder deviations valid ([r1](../reviews/2026-12-23-back-merge-qc-full-inspection-ba-sj-code-r1.md)) |
| task | T15 | claude:claude-opus-5-5 (inline) | (this commit) | – | – | Records current (plan, reviews r1–r3 and CODE r1, security evidence); rollout note in the PR draft `/tmp/qc-back-merge-1077-1079/pr-body.md` (Design → Migrations → Release path, with the #1085 folder and the BR11 repair folder). ARC stops |
| task | T16 | claude:claude-opus-5-5 (inline), live browser on claude-haiku | (this commit) | BB per AC1–AC14 and AB1–AB3; live QA on `flamboyan_qcbm3_qa_test` (API 3113, web 3123) | 0 | 17 BB rows and 4 live rows PASS; the print preview not captured (system print dialog held the Orca runtime; print tests cover it) ([QA report](../qa/2026-12-23-back-merge-qc-full-inspection-ba-sj.md)) |
| task | T17 | claude:claude-opus-5-5 (inline) | (this commit) | WB per BR1–BR11; AC58 (1) catalog query on `flamboyan_qcbm3_base` and `flamboyan_qcbm3_qa_test`; `check:security` | 0 | 11 WB rows PASS; catalog has no `sj_` name and no function body reads `sj_number`; security PASS; CODE r1 APPROVED |
| self-review QA | T16–T18 | claude:claude-opus-5-5 (inline) | (this commit) | QA checklist (`docs/qa/README.md`) | 0 | Every AC, AB, and BR has a row with evidence; runs name their commit; no secret in the report. Pass |
| task | T19 | claude:claude-opus-5-5 (inline) | (this commit) | QA sign-off; `branch-finish` checks (`check:bun`, `check-parity --strict`, `check:security`, plan-gate, workflow, golden, positions, commit-msg, lessons) | 0 | QA PASS, signed off; finish waits for the user at the end stop |

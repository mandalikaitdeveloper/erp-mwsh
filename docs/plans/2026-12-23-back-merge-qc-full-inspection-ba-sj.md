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
| BR3 | Code and contract use the #995 port BR15 names. `sj_number`, `sj_date`, `sj_document_required`, `sj_qty`, `matches_sj`, and `SURAT_JALAN` become `delivery_note_number`, `delivery_note_date`, `delivery_note_document_required`, `delivery_note_qty`, `matches_delivery_note`, and `DELIVERY_NOTE`. Names that contain one of them follow: `sj_number_internal` → `delivery_note_number_internal`, `sj_number_absent` → `delivery_note_number_absent`. Names outside the list stay: the part `sj_files`, the error codes `QC_SJ_*`, local `SJ_*` constants, the value prefix `SJ-`, and the Indonesian UI text ("Surat Jalan", "SJ"). | #1049 BR4; S12f BR36, AC58 |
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
| AC4 | BR3 | Given the merged branch, when the AC58 `rg` runs, then it finds no file. | `rg` in verify |
| AC5 | BR3, BR5 | Given a received QC Incoming without a Surat Jalan, when it saves with `delivery_note_number_absent: true`, then `delivery_note_number` equals its `internal_batch_number`, `delivery_note_number_internal` is true, and the purchase tracking shipment shows `delivery_note_number_internal: true`. | API test (main BR65–BR67 cases) |
| AC6 | BR4, BR5 | Given an empty `_test` database, when `prisma migrate deploy` runs, then every migration applies, and `migrate status` says up to date. `20261222090500` and `20261222160000` are byte-equal to `e113537ce`. Given a database at the `staging` base `ee020374b`, when `migrate deploy` runs, then it applies exactly the 4 new folders, in order. | `test:migration`, `cmp` |
| AC7 | BR6 | Given a database at the `staging` base with the production state of the internal SJ objects (column `sj_number_internal`, CHECK `qc_incomings_internal_sj_check` on the renamed columns, function `qc_incomings_sj_guard()` with main's body, its trigger), when the repair migration runs, then the catalog has the BR5 names and no name with `sj_` on `qc_incomings`, and the guard refuses a second replacement of an internal SJ number. | migration test |
| AC8 | BR6 | Given a database that ran the BR5 file, when the repair migration runs, then it exits without an error, and the catalog and the guard behavior are unchanged. | migration test |
| AC9 | BR7 | Given the merged branch, when `lessons.ts check` runs, then it passes, and no lesson id exists twice. | `lessons.ts check` |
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
| C4 Rules and examples | Clear | BR1–BR8, AC1–AC10 |
| C5 Data, lifecycle, delete strategy | Clear | BR4–BR6; no delete path added |
| C6 States and transitions | Clear | Main module docs (BR1) |
| C7 UX flow and list mode | Clear | Main screens win (BR1); no new list screen |
| C8 Edge, failure, and abuse cases | Clear | AB1–AB3; main tests |
| C9 Integrations and background work | N/A | No queue, sheet, or integration change |
| C10 Non-functional, privacy, compliance | Clear | Production repair (BR6) |
| C11 Impact on modules and the contract | Clear | Codebase findings |
| C12 Terminology | Clear | S12f names (BR3) |
| C13 Completion signal | Clear | AC1–AC10 |
| Migration names | Clear | Q1 (user 2026-12-23) |

### Clarifications

### Session 2026-12-23

- Q1: Are the #1077–#1079 migrations applied in production? → A: yes; keep the main folder names (BR4, BR5, BR6).
- Q: Run shape? → A: one Orca worker `claude:claude-sonnet-5-5` builds; reviewer `codex:gpt-6-luna` medium, parallel slices, cap 5; no GitHub tracking (user 2026-12-23).

### Ready

Ready: PENDING (user).

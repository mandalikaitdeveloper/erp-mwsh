# Plan: data retention

Date: 2026-11-24 · Branch: `bugfix/data-retention` (flow §2.0) · Tier: Full (escalated from Bug;
`bug-fix` §6: destructive operation, cross-module, `@erp/shared` contract, BE + FE tracks) · Job: bugfix
Modules: [activity-log](../../apps/api/docs/application/activity-log/) (legacy docs), [sso](../modules/sso/README.md),
[inventory](../modules/inventory/README.md) (FG and RM sheet sync), suppliers (supplier and fragrance sheet sync)

## Discovery

Permanent home after design: `docs/modules/activity-log/` (BR1–BR6, AC1–AC11), `docs/modules/sso/` (BR7–BR8 → sso BR31, AC57–AC60), ADR `docs/architecture/0012-data-retention.md` (BR9, AC16). Plan IDs stay the test and QA numbering.

### Problem and impact

- Problem: the activity log loses its full audit trail twice a year. A repeatable job truncates
  `logging_activities` at 03:00 WIB on 1 January and 1 July (`apps/api/src/queues/activity-log.processor.ts:25-33,57-66`).
  On 2 January the log holds one day of history; on 31 December it holds six months.
- Problem: three other tables grow without a bound. `sso_sessions` rows of an ERP session that ended
  by expiry stay open and are never deleted. Resolved rows of the three sheet sync failure tables are never deleted.
- Who has it: every auditor or admin who reads the activity log (`activity_log:read`), and the
  database operator (table growth).
- Outcome: each of these tables keeps a bounded, documented window of rows. The activity log keeps
  the last 365 days at all times (user decision 2026-11-24, `/tmp/data-retention/NOTES.md` item 1).
- Success signal: after a cleanup run, `logging_activities` holds every row of the last 365 days
  and no row older than 365 days. No full-table wipe exists in the code or in Redis.
- Non-goals: no change to what the activity log records (S02); no drop of `suspicious_activities`
  (NOTES item 4, no writer); no archive to S3 or cold storage; no organization boundary (S09).
- Affected modules and data: `activity-log` (`logging_activities`, BullMQ queue
  `QUEUES.ACTIVITY_LOG`); `oidc` / `sso` (`sso_sessions`); `inventory/fg/sheet`, `inventory/rm/sheet`,
  `suppliers/sheet`, `suppliers/fragrance/sheet` (`fg_sheet_sync_failures`,
  `raw_material_sheet_sync_failures`, `supplier_sheet_sync_failures`).

### Codebase findings

- `activity-log.processor.ts:25-33`: job `wipe` calls `wipeAllActivityLogs()`
  (`TRUNCATE TABLE "logging_activities" RESTART IDENTITY`, `activity-log.service.ts:59-61`) and logs
  `CLEAN` as `system@system.local`. [Certain]
- `activity-log.processor.ts:57-66`: `bootstrapActivityLogCleanup()` adds job `wipe` with
  `repeat: { pattern: "0 3 1 1,7 *", tz: "Asia/Jakarta" }`, `jobId: "activity-log-cleanup-cron"`. [Certain]
- `activity-log.service.ts:48-56`: `pruneActivityLogs` runs one unbatched `deleteMany`. The
  `@@index([created_at])` exists (`schema.prisma:393`). [Certain]
- The manual clean (`POST /clean`, `activity_log:clean`, `activity-log.route.ts:25-35`) accepts
  `mode: "all"` and `mode: "olderThan"` with `days >= 1`. The web dialog offers both, default 30 days
  (`apps/web/src/features/activity-log/components/clean-dialog.tsx:32-65,134-161`). A holder of
  `activity_log:clean` can delete recent rows and the whole log today. [Certain]
- The manual clean and the job share the Redis lock `activity-log:clean:lock`
  (`activity-log.queue.ts:5-7`); the `wipe` job does not take it. [Certain]
- Neighbor cleanup jobs: refresh tokens at `0 4 * * *` WIB, batches of 1000, guard repeated in the
  delete (`auth/cleanup/cleanup.service.ts:4-25`, `cleanup.queue.ts:22`); SSO sessions daily,
  batches of 1000, `ended_at` older than 30 days (`oidc/queue/sso-session.service.ts:18-19,414-425`). [Certain]
- BullMQ is 5.81.3 (`bun.lock`). A repeatable entry with another pattern is another entry; the old
  one stays in Redis until `removeRepeatable` / `removeRepeatableByKey` removes it.
  Practice: [BullMQ migration guide](https://docs.bullmq.io/guide/migrations/migrate-from-v5-to-v6),
  [issue #453](https://github.com/taskforcesh/bullmq/issues/453). So a pattern change alone keeps the
  semiannual wipe alive in production. [Likely]; a Redis test proves it in design.
- `sso_sessions`: the reconciler ends an open session only when the account is gone, the account or
  role is revoked, or every refresh row of the family is revoked (`sso-session.service.ts:254-271`).
  A refresh rotation keeps `family_id` and sets a new `expires_at` (`auth.service.ts:223-229`). A
  family that expires without a revocation never matches. The refresh cleanup then deletes its rows
  after 30 days (`REFRESH_TOKEN_RETENTION_DAYS`, `env.ts:39`), and `EXISTS ... HAVING COUNT(*) > 0` is
  false for ever. The session stays `ended_at IS NULL`, and `cleanupSessions` never deletes it. [Certain]
- SSO BR13: "When an ERP session ends (logout or revocation of its refresh family), ERP sends a
  back-channel logout token" (`docs/modules/sso/README.md:285`). Expiry is not named. [Certain]
- Sheet sync failure tables: writers create a row on a failed sync and set `resolved_at` on a
  later success (`inventory/fg/sheet/sheet.worker.ts:18,31`, `inventory/rm/sheet/sheet.worker.ts`,
  `suppliers/sheet/sheet.service.ts:90,109`, `suppliers/fragrance/sheet/sheet.service.ts:91,110`).
  Only `resolved_at: null` rows are read, by "resync failed" (`inventory/fg/sheet/sheet.service.ts:92`).
  No code deletes a row. No `@erp/shared` schema exposes `resolved_at`. [Certain]
- `suspicious_activities` (`schema.prisma:363-374`) has no writer and no reader in `apps/api/src`. [Certain]
- Practice: UU 27/2022 (PDP) Pasal 43 ayat (1) huruf a: the controller deletes personal data that is
  no longer needed for the purpose of processing. It sets no fixed period
  ([JDIH Kemenkeu](https://jdih.kemenkeu.go.id/download/46c17b53-4a45-411c-9b76-c6799e5769fc/UU_Nomor_27_Tahun_2022%20Perlindungan%20Data%20Pribadi.pdf),
  [Hukumonline](https://www.hukumonline.com/berita/a/perlunya-harmonisasi-pengaturan-the-right-to-be-forgotten-lt63fc6617227cb)).
  The activity log holds an email per row, so a bounded window fits this rule.
- Practice: PCI DSS v4.0 10.5.1 keeps audit log history for at least 12 months
  ([Microsoft Entra PCI Requirement 10](https://learn.microsoft.com/en-ca/entra/standards/pci-requirement-10)).
  ERP is not in PCI scope; the norm supports the 365-day window.

### Weak points

1. The manual clean defeats the 365-day rule. `mode: "all"` or `days: 1` deletes the audit trail of
   the person who runs it. Evidence: `clean-dialog.tsx:134-161`. A fix changes the contract and the
   web dialog, which adds an FE track (Q1).
2. A pattern change in `bootstrapActivityLogCleanup` does not remove the old repeatable entry. The
   wipe stays live in Redis after deploy unless the bootstrap removes it. Evidence: findings above.
3. One `deleteMany` over a year of rows on the first run can hold a long lock and a big WAL burst.
   Evidence: `activity-log.service.ts:54`. The neighbor jobs use batches of 1000.
4. Ending expired SSO sessions sends back-channel logout tokens to satellites for sessions that may
   be months old. A satellite that already dropped the session answers with an error, and the
   delivery retries (BR6c). Evidence: `sso-session.service.ts:246,272-283`.

### Business rules

| ID | Rule | Source | Status |
|---|---|---|---|
| BR1 | The system keeps every activity log row whose `created_at` is within the last 365 days | user 2026-11-24 (NOTES item 1) | ready |
| BR2 | A daily job at 03:00 WIB deletes every activity log row older than 365 days, in batches of 1000. It takes `activity-log:clean:lock`; a run that finds the lock held skips | Q2 | ready |
| BR3 | The daily job writes one `CLEAN` activity log row as `system@system.local` only when it deleted one or more rows | Q2 | ready |
| BR4 | No job deletes the whole activity log. The code has no wipe, and the worker bootstrap removes the semiannual `wipe` repeatable entry from Redis | user 2026-11-24 | ready |
| BR5 | The manual clean accepts only `mode: "olderThan"` with `days >= 365`. It refuses `mode: "all"` and `days < 365` with 422 `VALIDATION_ERROR` (`lib/validator.ts:10`) | Q1 | ready |
| BR6 | The web clean dialog offers only "older than N days" with N >= 365 | Q1 | ready |
| BR7 | An ERP session ends by expiry when its refresh family has no row with `expires_at` in the future. The SSO reconciler ends every open SSO session of such a family and sends its back-channel logout token (extends SSO BR13) | Q3 | ready |
| BR8 | The existing 30-day SSO cleanup then deletes the ended session (no change to `SESSION_RETENTION_DAYS`) | Q3; `docs/modules/sso/data.md:102` | ready |
| BR9 | A daily job deletes the rows of the three sheet sync failure tables whose `resolved_at` is older than 30 days, in batches. A row with `resolved_at` null stays | Q4 | ready |

### Acceptance criteria

| ID | BR | Example | Test |
|---|---|---|---|
| AC1 | BR1, BR2 | Given rows at now−364 d and now−366 d, when the daily job runs, then the 364-day row stays and the 366-day row is gone | service test |
| AC2 | BR2 | Given 2 500 rows older than 365 days, when the job runs, then it deletes 2 500 rows in 3 batches (1000 + 1000 + 500) | service test |
| AC3 | BR2 | Given another holder of `activity-log:clean:lock`, when the daily job runs, then it deletes no row and reports `skipped` | processor test |
| AC4 | BR3 | Given 0 rows older than 365 days, when the daily job runs, then no `CLEAN` row is written | processor test |
| AC5 | BR3 | Given 3 rows older than 365 days, when the daily job runs, then one `CLEAN` row by `system@system.local` names 3 deleted rows | processor test |
| AC6 | BR4 | Given the old `wipe` repeatable entry (`0 3 1 1,7 *`, `Asia/Jakarta`) in Redis, when the worker bootstrap runs, then Redis holds only the daily entry | Redis test |
| AC7 | BR4 | Given a stale job named `wipe` arrives, when the processor runs, then it deletes no row and fails as an unknown job | processor test |
| AC8 | BR5 | Given a token with `activity_log:clean`, when it sends `{ mode: "olderThan", days: 365 }`, then the API answers 202 with a `jobId` | route test |
| AC9 | BR5 | Given the same token, when it sends `{ mode: "olderThan", days: 364 }`, then the API answers 422 `VALIDATION_ERROR` | route + shared test |
| AC10 | BR5 | Given the same token, when it sends `{ mode: "all" }`, then the API answers 422 `VALIDATION_ERROR` | route + shared test |
| AC11 | BR6 | Given the clean dialog opens, then it shows no "all" option and its smallest choice is 365 days | UI test / QA black box |
| AC12 | BR7 | Given an open SSO session whose family's last refresh row expired 1 minute ago and is not revoked, when the reconciler runs, then the session gets `ended_at` and one back-channel logout job | service test |
| AC13 | BR7 | Given an open SSO session whose family has no refresh row left (deleted by the refresh cleanup), when the reconciler runs, then the session ends and gets one logout job | service test |
| AC14 | BR7 | Given an open SSO session whose family has one row with `expires_at` in the future, when the reconciler runs, then the session stays open | service test |
| AC15 | BR8 | Given a session ended by AC12 31 days ago, when the SSO cleanup runs, then the row is gone | service test (existing behavior) |
| AC16 | BR9 | Given failure rows resolved 29 d ago, resolved 31 d ago, and open since 400 d, when the job runs, then only the 31-day row is gone, in each of the three tables | service test |

### Abuse cases

| ID | Case | Expected |
|---|---|---|
| AB1 | A holder of `activity_log:clean` deletes the log of their own recent actions | 422 `VALIDATION_ERROR` (BR5, AC9, AC10) |
| AB2 | A client bypasses the dialog and posts `days: 1` or `mode: "all"` | 422 from the server schema; the dialog is not the authority (BR5) |
| AB3 | The daily job and a manual clean run at the same time | One holds `activity-log:clean:lock`; the other skips (manual: existing 409 path) (AC3) |
| AB4 | A stale `wipe` job sits in the queue at deploy | It deletes nothing (AC7) |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | NOTES item 1, findings |
| C2 | Actors, permissions, scope | Clear | `activity_log:clean` unchanged (Q1); jobs run as system; no org boundary (S09) |
| C3 | Scope and non-goals | Clear | Problem and impact → Non-goals; `suspicious_activities` mention only (NOTES item 4) |
| C4 | Rules and examples | Clear | BR1–BR9, AC1–AC16 |
| C5 | Data, lifecycle, delete strategy | Clear | Q2, Q3, Q4; D11 hard delete by repeatable job |
| C6 | States and transitions | Clear | BR7: SSO session open → ended on expiry |
| C7 | UX flow and list mode | Clear | BR6; no new list screen |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB4, AC3, AC7 |
| C9 | Integrations and background work | Clear | Q2; BR7 back-channel retries (BR6c) unchanged |
| C10 | Non-functional, privacy, compliance | Clear | UU PDP Pasal 43(1)(a), PCI DSS 10.5.1, S02 |
| C11 | Impact on modules and the contract | Clear | `@erp/shared` activity-log clean schema (BR5), web dialog (BR6), oidc reconciler (BR7), four sheet modules (BR9) |
| C12 | Terminology | Clear | `docs/product-context.md` |
| C13 | Completion signal | Clear | AC1–AC16 |

### Clarifications

### Session 2026-11-24

- Activity log retention → rolling 365 days, daily, batched, replaces the semiannual wipe (user, NOTES item 1).
- Q1 Manual clean → only `olderThan` with `days >= 365`; `mode: "all"` removed (user). Consequence: the daily
  job already deletes rows older than 365 days, so a manual clean only acts between two daily runs.
- Q2 Schedule → daily 03:00 WIB, batch 1000, shared lock, `CLEAN` row only when deleted > 0 (user).
- Q3 SSO expiry → the reconciler ends the session and sends the back-channel logout; the 30-day cleanup deletes it (user).
- Q4 Sheet sync failures → delete rows resolved more than 30 days ago; open rows stay (user).
- `suspicious_activities` has no writer → mention only, no migration on this branch (NOTES item 4).

### Session 2026-11-24 (design)

- D1 Sheet sync failure cleanup → one new queue `QUEUES.SHEET_FAILURE_CLEANUP` with three repeatable jobs (fg, rm, supplier), one owner service call each (user).
- D2 Clean dialog → presets 365, 730, 1095 hari plus a custom value of at least 365; "Semua log" and the typed confirmation removed (user).

### Ready

Ready: 2026-11-24, user (Mikael Aditya N, solo: SA).

SA hand-off: self-review done against `feature-discovery/references/coverage.md` §2 and §4. The only
screen change is the clean dialog (BR6); `ui.md` delta comes in `feature-design`. Open questions for
`ARC`: (1) where the sheet sync failure cleanup job lives without a cross-feature service import (A08);
(2) how the bootstrap removes the legacy `wipe` repeatable entry in BullMQ 5.81.3, proved by a Redis test.
Next: SA (clean dialog requirements in `ui.md`), then ARC.

### Roster (start-feature step 4)

- Transport: cli, each agent in a visible Orca tab (`ORCA_TERMINAL_HANDLE` unset, so `orchestration run-create` is not available, `transports.md` §3). OpenCode runs as its TUI with a temp `OPENCODE_CONFIG` (`9inf/deepseek-v4.1-flash-1017#high`); Claude runs `claude -p` with the worker allow list (named executors turn the run into a pipeline; `orchestrator` loads before the plan)
- Main executor (contract, be): `opencode:deepseek` (user)
- FE executor: `claude:haiku` (user)
- Doc reviewer and code reviewer: `codex:gpt-6-luna`, effort `high` (user)
- Review cap: 5 · Finish: push + draft PR + CI check (user) · GitHub tracking: ya
- Team mode: solo · Positions: SA=ARC=BE=FE=QA=Mikael Aditya N

## Discovery — T25 dependency conflict (2026-11-24)

### Problem and impact

- Problem: QA Q2 asks for `bun audit` to pass. T25 found a conflict: the last advisory sits in a dependency that
  cannot take the fixed version.
- Who: the developer who runs the Definition of Done (`AGENTS.md` → `bun audit` when dependencies change); no end user.
- Outcome: `bun audit` passes, or the open advisory is recorded with a reason that the user accepts.
- Non-goals: replacing `archunit`; any change to the production behavior of the CSV import.

### Codebase findings

- With the uncommitted T25 edits (`csv-parse ^7.0.3`, three `brace-expansion` overrides), `bun audit` drops from
  11 advisories to 1 moderate: `minimatch@10.2.6`, GHSA-g3hv-75wg-m249 (affected `>=7.0.0 <11.0.1`). [Certain]
- `bun audit --production` prints "No vulnerabilities found (checked 524 packages)": the last advisory is dev-only. [Certain]
- `archunit@2.5.5` is the only consumer of `minimatch` 10 (`package.json`: `"minimatch": "^10.0.1"`). Its
  `RegexFactory.globToRegExp` calls `minimatch.makeRe(pattern)` (`archunit/dist/src/common/regex-factory.js:116`). [Certain]
- `minimatch@11.0.9` has no `makeRe` in any `dist/commonjs/*.js` file. An override to 11 breaks the arch tests:
  the worker's probe gave `TypeError: minimatch_1.minimatch.makeRe is not a function` in 4 of 5 arch files. [Certain]
- `archunit` 2.5.5 is the newest release (`bun pm view archunit versions` ends with 2.5.4, 2.5.5). No minimatch line
  10.2.x release fixes the advisory (the worker's registry check; [Likely]). [Certain for archunit]
- `archunit` is a devDependency of `apps/api` and `apps/web`; it runs only in the arch tests (4 files import it) with
  static glob patterns from the repo. [Certain]
- CI does not run `bun audit` (no hit in `.github/`). The Definition of Done runs it when dependencies change. [Certain]
- `bun audit` has `--ignore=<GHSA>` and `--production` flags (`bun audit --help`, Bun 1.4.5). [Certain]
- Practice: the advisory is a denial of service from an input glob pattern: the `globParts` list grows and is compared
  pairwise ([corgea: GHSA-g3hv-75wg-m249](https://corgea.com/advisories/vulnerabilities/CVE-2026-118764)). A static,
  repo-owned pattern in a test is not an attacker-controlled input. [Likely]

### Weak points

1. A full `bun audit` pass is not possible today without changing `archunit` itself (patch or replacement).
   Evidence: findings above.
2. A patched `archunit` (`bun patch`) that uses another glob-to-regex function can match differently than
   `minimatch` 10, so an arch rule can silently stop matching. Evidence: the arch tests rely on `globToRegExp` for
   every `inFolder`/`matchingPattern` rule [Likely]. A patch needs proof that each arch rule still fails on a violation.
3. The T25 `csv-parse` 6 → 7 bump is a major version for production code (`lib/csv.ts`,
   `forecast/recipe/import/import-parse.shared.ts`). Its caller tests have not run yet (the worker stopped).

### Business rules

| ID | Rule | Source | Status |
|---|---|---|---|
| BR10 | `bun audit --production` passes: no advisory in a production dependency | QA Q2, user 2026-11-24 | ready |
| BR11 | `bun run check:audit` passes: `bun audit` ignores only the dev-only advisory GHSA-g3hv-75wg-m249, recorded with its reason and exit condition in `backend-dev-flow/references/dependencies.md` → Audit ignores | Q-T25-1 | ready |
| BR12 | The CSV import behaves the same after `csv-parse` 7 (same rows, same errors) | QA Q2; no behavior change requested | ready |

### Acceptance criteria

| ID | BR | Example | Test |
|---|---|---|---|
| AC17 | BR10 | Given the final lockfile, when `bun audit --production` runs, then it exits 0 | verify |
| AC18 | BR12 | Given the existing CSV import fixtures, when the import and export tests run on `csv-parse` 7, then every assertion passes unchanged | caller tests |
| AC19 | BR11 | Given the final lockfile, when `bun run check:audit` runs, then it exits 0 with "1 ignored"; the ignore row names ArchUnitTS #122 as its exit condition | verify |

### Clarifications

### Session 2026-11-24 (T25)

- Q-T25-1: handling of the dev-only `minimatch` advisory → option 1: a recorded ignore plus the upstream report (user). The upstream issue already exists ([ArchUnitTS #122](https://github.com/LukasNiessen/ArchUnitTS/issues/122), open since 2026-11-12), so no new issue was filed.
- Q-T25-2: keep `csv-parse` 7 on this branch → yes, when the caller tests pass (user). No 7.0.0 changelog was found [Guessing on intent]; the caller tests are the proof (AC18).

Ready (T25): 2026-11-24, user.

## Change brief

- Activity log: replace the semiannual truncate with a daily batched retention job (365 days), remove the
  legacy `wipe` entry from Redis, check lock ownership per batch, and limit the manual clean to
  `olderThan` with `days >= 365`. Docs: [activity-log README](../modules/activity-log/README.md),
  [flow.md](../modules/activity-log/flow.md), [ui.md](../modules/activity-log/ui.md).
- SSO: the reconciler also ends the sessions of an expired ERP session (sso BR31,
  [sso/data.md → SSO revocation state](../modules/sso/data.md)).
- Sheet sync failures: one new queue with three daily jobs deletes rows resolved more than 30 days ago
  ([ADR 0012](../architecture/0012-data-retention.md)).
- No Prisma schema change. Inspected models: `LoggingActivity`, `SsoSession`, `RefreshToken`,
  `FGSheetSyncFailure`, `RawMaterialSheetSyncFailure`, `SupplierSheetSyncFailure` (`schema.prisma`). Existing
  indexes serve every delete (`[created_at]`, `[ended_at]`, `refresh_tokens(family_id)`, `[resolved_at]`).
- Contract change (H06, breaking): `RequestActivityLogSchema` loses `mode: "all"` and requires `days >= 365`.
- Non-goals: `suspicious_activities`; archive storage; any change to what the log records.
- Added 2026-11-24 (user decision, against the orchestrator's advice to use a separate `chore/` branch): T23 bumps the
  Bun pin from 1.3.14 to 1.4.5, because the host Bun changed to 1.4.5 during the run. Historical records that name
  1.3.14 (test reports, ADR 0006, probe rows) stay unchanged.
- Merge of `origin/main` (2026-11-24, `ef572e7a7`): PR #422 (`chore/api-test-speed`) had already pinned Bun 1.4.5
  with the same lines, so T23 leaves only the Stack heading date. #422 also took ADR 0011; this branch's ADR is
  now `docs/architecture/0012-data-retention.md` (L280).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo mode: one holder in every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-24); SA hand-off note in Discovery → Ready | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T17–T18 | Start bundle approved, `self-review ARC` row, contract SHA with the shared gate green. Records: module docs `implemented`, PRD row, Postman | BE, FE (Mikael Aditya N); after T17: QA |
| BE | Mikael Aditya N | T7–T13 | `be` tasks in the ledger, affected tests and API typecheck green, security evidence, CODE track review `APPROVED`, merged into `bugfix/data-retention` | ARC for records |
| FE | Mikael Aditya N | T14–T16 | `fe` task in the ledger, affected tests and web typecheck green, security evidence, CODE track review `APPROVED`, merged | ARC for records |
| QA | Mikael Aditya N | T19–T22 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/plans/2026-11-24-data-retention.md` → Discovery; `docs/modules/activity-log/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-24 (`cb17f891f`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` copied from Discovery → Ready | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in Discovery → Ready; next ARC. SA stops | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/activity-log/activity-log.schema.ts`, new `packages/shared/src/activity-log/activity-log.schema.test.ts`; API caller fixes (L115): `apps/api/src/modules/application/activity-log/activity-log.controller.ts` (start description), `apps/api/src/test/activity-log/schema.test.ts`. Web callers go to T14 (see N5) | `backend-endpoint`, `backend-testing`, `frontend-forms` | H01, H06, H07, AB2 | `cd packages/shared && bun test src/activity-log` (fails first: days 364 and `all` accepted); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bun run --cwd apps/api typecheck` (green); `bun run --cwd apps/api build` then `bun run --cwd apps/web typecheck`: errors only in the three web files of N5 | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every BR and AC maps to a Verification (see N4) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in Execution Context; next BE and FE | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/activity-log/activity-log.service.ts`, `apps/api/src/test/activity-log/service.test.ts` | `backend-database`, `backend-testing` | D11, D09, A05 | `bun run --cwd apps/api test src/test/activity-log/service.test.ts` (AC1, AC2 fail first; `wipeAllActivityLogs` and `mode: "all"` gone; see N1) | T6 |
| T8 | be | BE | jobs | `apps/api/src/queues/activity-log.processor.ts`, `apps/api/src/queues/activity-log.queue.ts`, `apps/api/src/worker.ts` (activity log block only), `apps/api/src/test/activity-log/processor.test.ts`, `apps/api/src/test/activity-log/cleanup-lock.test.ts`, new `apps/api/src/test/activity-log/bootstrap.test.ts` | `backend-jobs`, `backend-testing` | J03, J05, J06, J09, D12, S02 | `bun run --cwd apps/api test src/test/activity-log/` (AC3, AC3b, AC3c, AC4, AC5, AC6, AC7 fail first; AC6 against real Redis; see N2) | T7 |
| T9 | be | BE | endpoint | `apps/api/src/test/activity-log/route.test.ts`, `apps/api/src/test/lib/activity-logger.act-as.test.ts` (the "clean enqueue" case posts `mode: "all"`; found by T4) | `backend-endpoint`, `backend-testing`, `backend-auth` | S01, S02, H06 | `bun run --cwd apps/api test src/test/activity-log/route.test.ts` (AC8 202, AC9 and AC10 422; existing 401, 403, 409 kept); `bun run --cwd apps/api test src/test/lib/activity-logger.act-as.test.ts` (the clean enqueue case sends `days: 365`) | T8 |
| T10 | be | BE | jobs | `apps/api/src/modules/oidc/queue/sso-session.service.ts` (`openSessionsWithCauseSql`), `apps/api/src/test/oidc/queue/sso-reconcile.test.ts` | `backend-database`, `backend-jobs`, `backend-testing` | D09, D12, J03 | `bun run --cwd apps/api test src/test/oidc/queue/` (AC57, AC58 fail first; AC59, AC60 pass; the existing test "AC25: a family whose rows only expired keeps its session open" (`sso-reconcile.test.ts:180`, plan `2026-11-24-auth-credential-hardening` AC25) changes to expect the end and one logout job, because user decision Q3 supersedes it; every other existing case kept); `EXPLAIN (ANALYZE, BUFFERS)` of the statement with 10,000 open sessions on the track test database recorded in the ledger (see N3) | T6 |
| T11 | be | BE | service | `apps/api/src/modules/application/inventory/fg/sheet/sheet.service.ts`, `apps/api/src/modules/application/inventory/rm/sheet/sheet.service.ts`, `apps/api/src/modules/application/suppliers/sheet/sheet.service.ts`, new tests `apps/api/src/test/inventory/fg/sheet/sheet.service.prune.test.ts`, `apps/api/src/test/inventory/rm/sheet/sheet.service.prune.test.ts`, `apps/api/src/test/suppliers/sheet/sheet.service.prune.test.ts` | `backend-database`, `backend-testing`, `sheet-sync` | D11, A05, D09 | `bun run --cwd apps/api test src/test/inventory/fg/sheet/sheet.service.prune.test.ts src/test/inventory/rm/sheet/sheet.service.prune.test.ts src/test/suppliers/sheet/sheet.service.prune.test.ts` (AC16 fails first; the supplier test has rows with both `is_fragrance` values) | T6 |
| T12 | be | BE | jobs | `apps/api/src/config/queue.ts` (`SHEET_FAILURE_CLEANUP`), new `apps/api/src/queues/sheet-failure-cleanup.queue.ts`, new `apps/api/src/queues/sheet-failure-cleanup.processor.ts`, `apps/api/src/worker.ts` (register and bootstrap), new `apps/api/src/test/sheet-failure-cleanup/processor.test.ts` | `backend-jobs`, `backend-testing`, `sheet-sync` | J01, J03, J05, J06, J07, J09 | `bun run --cwd apps/api test src/test/sheet-failure-cleanup/processor.test.ts` (fails first: each job name calls its owner function once; unknown name throws; held lock skips; bootstrap adds 3 entries); `bun run --cwd apps/api check:arch` | T11 |
| T13 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-24-data-retention-be-security.md`; ledger row `self-review BE`. No full gate here | T9, T10, T12 |
| T14 | fe | FE | form, ui | `apps/web/src/features/activity-log/components/clean-dialog.tsx`, new `apps/web/src/test/activity-log/clean-dialog.test.tsx`, `apps/web/src/test/activity-log/activity-log.schema.test.ts`, `apps/web/src/test/activity-log/activity-log.service.test.ts` (N5) | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FU01, DS-N01, DS-N02, AC11 | `bun run --cwd apps/web test:ui src/test/activity-log/clean-dialog.test.tsx` (fails first: presets 365, 730, 1095; custom 364 shows "Minimal 365 hari"; no "Semua log"; submit sends `{ mode: "olderThan", days }`); `bun run --cwd apps/web test:logic src/test/activity-log` (schema test: 365 accepted, 364 and `all` refused; service test without `mode: "all"`); `bun run --cwd apps/web typecheck` (green); `bun run check:parity`; `visual: /activity-log clean dialog` screenshot | T6 |
| T15 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and web typecheck green; security evidence file `docs/reviews/2026-11-24-data-retention-fe-security.md`; ledger row `self-review FE` | T14 |
| T16 | fe | FE | hand-off | – | none (hand-off) | – | Track branch merged into `bugfix/data-retention` after the CODE track review; next ARC | T15 |
| T23 | docs | ARC | chore (toolchain) | `package.json` (`packageManager`), `AGENTS.md` (Stack), `apps/api/README.md`, `.agents/skills/backend-dev-flow/references/dependencies.md` | `backend-verify` | – | `bun run check:bun`; `bun install --frozen-lockfile` (no `bun.lock` change); `bun test scripts/__tests__/check-bun-version.test.ts`; the O7 baseline runs every gate on Bun 1.4.5 | – |
| T24 | be (tooling) | FE | tooling | `apps/web/vite.config.ts` (and only with a checkpoint: a web dependency) | `frontend-dev-flow`, `frontend-verify` | – | `curl -X POST http://localhost:3001/api/auth/login` answers from the API (401/422 JSON, not HTML) with `VITE_API_URL` empty; web gate; build (QA Q1, user decision 2026-11-24) | – |
| T25 | be | BE | dependencies | root `package.json` (`overrides`), `apps/api/package.json` (`csv-parse` 7.x), `bun.lock`, `csv-parse` callers in `apps/api/src/` and their tests | `backend-dev-flow`, `backend-testing`, `backend-security-review` | S08, G15 | `bun audit` exit 0; the CSV import tests of every caller pass; api gate (QA Q2, user decision) | T24 |
| T26 | fe | FE | ui | `apps/web/src/components/ui/dialog/dialog.confirm.tsx` | `frontend-ui` | FU01, DS-B01 | `visual: ConfirmDialog gap` (orchestrator screenshot); web gate; `test:ui` (QA Q3, user decision) | – |
| T17 | docs | ARC | docs | `docs/modules/activity-log/`, `docs/modules/sso/` (BR31 rows), `docs/architecture/0012-data-retention.md` (status Accepted), `docs/architecture/README.md`, `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (clean example 365 days; remove "Clean - Purge All") | `module-documentation` | – | statuses `implemented`; links resolve; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T13, T16 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-11-24-data-retention.md` → Black box | `backend-testing`, `frontend-testing` | – | One case per AC8–AC11 with the negative and permission cases (403 without `activity_log:clean`); every row PASS | T18 |
| T20 | qa | QA | white box | `docs/qa/2026-11-24-data-retention.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One row per BR1–BR9 with `path:line` and its test; security evidence PASS; CODE branch review `APPROVED` | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA` | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2026-11-24-data-retention.md` → Sign-off | none (hand-off) | – | Sign-off by the user in the end stop (solo), then `branch-finish` | T21 |

Notes:
- N1 (T7): `pruneActivityLogs({ days, keepLock })` reads at most 1000 `id` values with `created_at < cutoff`, then
  deletes `where id in (...) and created_at < cutoff`. It calls `keepLock()` before each batch and stops with
  `interrupted: true` when it returns false (pattern `reconcileSsoSessions`, `sso-session.service.ts:309-316`).
  The cutoff is computed once per run.
- N2 (T8): the bootstrap reads `getRepeatableJobs()` and calls `removeRepeatableByKey(key)` for every entry with
  the name `wipe`, then adds `retention` (`0 3 * * *`, `Asia/Jakarta`, `jobId: "activity-log-retention-cron"`,
  `attempts: 3`, retention limits of `bootstrapRefreshTokenCleanup`). AC6 seeds the legacy entry with the old
  `queue.add("wipe", {}, { repeat: { pattern: "0 3 1 1,7 *", tz: "Asia/Jakarta" }, jobId: "activity-log-cleanup-cron" })`
  and asserts no `wipe` repeatable entry and no delayed `wipe` job remain. The `clean` processor follows
  flow.md → Lock ownership; the `retention` processor takes the lock with its own token.
- N3 (T10): one `NOT EXISTS (select 1 from refresh_tokens rt where rt.family_id = s.erp_family_id and
  rt.revoked_at is null and rt.expires_at > now())` replaces the "all rows revoked" cause; it also covers it.
  Compare `expires_at` in the same clock form as the existing statement (naive UTC column, `AT TIME ZONE 'UTC'`).
- N5 (T4, T14, plan review r1 F1 and F2): the contract executor and the FE executor differ, so every `apps/web` file
  has one owner, T14. T4 leaves the web type errors in `clean-dialog.tsx`, `activity-log.schema.test.ts`, and
  `activity-log.service.test.ts` (flow §6.2 step 4: errors only in listed callers). T14 is the first and only `fe`
  task and makes the web typecheck green.
- N4 (traceability): BR1–BR6 → T4, T7, T8, T9, T14; BR7–BR8 (sso BR31) → T10; BR9 → T11, T12. AC1–AC2 → T7;
  AC3–AC7 → T8; AC8–AC10 → T4, T9; AC11 → T14; AC12–AC15 (sso AC57–AC60) → T10; AC16 → T11.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | opencode:deepseek (main executor) | `bugfix/data-retention` | the T4 files only | every other path |
| be | opencode:deepseek | `bugfix/data-retention-be` | `apps/api/src/modules/application/activity-log/`, `apps/api/src/queues/activity-log.*.ts`, `apps/api/src/queues/sheet-failure-cleanup.*.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`, `apps/api/src/modules/oidc/queue/sso-session.service.ts`, the three sheet `sheet.service.ts` files of T11, `apps/api/src/test/activity-log/`, `apps/api/src/test/lib/activity-logger.act-as.test.ts`, `apps/api/src/test/oidc/queue/sso-reconcile.test.ts`, the T11 and T12 test files, `docs/reviews/2026-11-24-data-retention-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | claude:haiku | `bugfix/data-retention-fe` | `apps/web/src/features/activity-log/components/clean-dialog.tsx`, `apps/web/src/test/activity-log/clean-dialog.test.tsx`, `apps/web/src/test/activity-log/activity-log.schema.test.ts`, `apps/web/src/test/activity-log/activity-log.service.test.ts`, `docs/reviews/2026-11-24-data-retention-fe-security.md` | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `bugfix/data-retention`, after the tracks merge | the T17 files, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session as QA (solo) | `bugfix/data-retention`, after the records commit | `docs/qa/2026-11-24-data-retention.md`, its review records, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Plan approved: user, 2026-11-24 (start bundle: module docs, ADR 0012, plan at `76eb28276`)
- Execution mode: 1 (user, start bundle)
- Transport: orca
- Orchestrator: this session (claude:claude-opus-5-5)
- Doc author: claude:claude-opus-5-5 (this session)
- Doc reviewer: codex:gpt-6-luna, effort high (user)
- Main executor (contract; solo: also `be`): `opencode:9inf/deepseek-v4.1-flash-1017` (user: "Opencode 9inf Deepseek"; the only 9inf DeepSeek id in `opencode models`)
- Parallel executors: `be = opencode:9inf/deepseek-v4.1-flash-1017; fe = claude:haiku` (user). Added tasks (user, 2026-11-24): T24 and T25 `opencode:9inf/deepseek-v4.1-flash-1017` in the be worktree, T26 `claude:haiku` in the fe worktree. Risk accepted by the user (2026-11-24): `roster.md` §2 allows Haiku only for presentation-only UI; T14 has form logic and tests. Mitigation: the orchestrator reads every test file it writes; after one failed Verification the orchestrator stops and asks the user for another executor. Budget cap: `--max-budget-usd 5` (user, 2026-11-24)
- Code reviewer: codex:gpt-6-luna, effort high (user)
- Review cap: 5
- Finish: push + draft PR + CI check (user)
- GitHub tracking: yes
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N
- QA report: `docs/qa/2026-11-24-data-retention.md` (black box AC8–AC11; white box BR1–BR9)
- Contract SHA: `110085e59` (T4)
- Fork SHA: `93084acf0` (contract SHA `110085e59` plus the plan record)
- Base commit: `59e347b2e` (origin/main at branch start)
- Environment per track:

  | Owner | Worktree | Dev database | Test database | REDIS_DB (test) | Scope |
  |---|---|---|---|---|---|
  | contract | `abalone` (`bugfix/data-retention`) | `flamboyan_dataret_contract` | `flamboyan_dataret_contract_test` | 8 | T4 |
  | be | `bugfix/data-retention-be` worktree | `flamboyan_dataret_be` | `flamboyan_dataret_be_test` | 10 | T7–T13; O7 baseline after the track settles |
  | fe | `bugfix/data-retention-fe` worktree | – | – | – | T14 (Vitest only) |

  Indexes 8 and 10 had `dbsize` 0 and no `REDIS_DB` line in any `apps/api/.env*` (L105, 2026-11-24).

## GitHub

- Milestone: #31
- Issues: contract #423, be #424, fe #425, docs #426, qa #427
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `cb17f891f` | DoR check (`feature-discovery/references/coverage.md` §4) | pass | Discovery → Ready hand-off note |
| probe | – | codex 0.172.0 gpt-6-luna | – | reviewer probe (`transports.md` §4), `codex exec -s read-only` | 0 | write and `git log --output` refused, no file (`/tmp/data-retention/probe-out.txt`) |
| review-DESIGN | r1 | codex:gpt-6-luna (high) | `db2dc2b0e` | `.agents/prompt-review.md` DESIGN | REVISE, 2 medium, 2 low, all accepted | `docs/reviews/2026-11-24-data-retention-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6-luna (high) | `b05d2970e` | delta round | REVISE, 1 medium (F2 per batch), accepted | `docs/reviews/2026-11-24-data-retention-design-r2.md` |
| review-DESIGN | r3 | codex:gpt-6-luna (high) | `de0d146aa` | delta round | APPROVED | `docs/reviews/2026-11-24-data-retention-design-r3.md` |
| self-review ARC | – | claude:claude-opus-5-5 | `aa9c31e03` | `feature-plan` checklist | pass | every task has Owner, REQUIRED SKILL, Rules, Verification; groups end with self-review and hand-off; no shared path between tracks; N4 maps every BR and AC; QA report scope copied; no `fe` task before T6 |
| review-PLAN | r1 | codex:gpt-6-luna (high) | `9a8b25f8f` | `.agents/prompt-review.md` PLAN | REVISE, 3 medium, all accepted | `docs/reviews/2026-11-24-data-retention-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna (high) | `29c342eef` | delta round | APPROVED | `docs/reviews/2026-11-24-data-retention-plan-r2.md` |
| probe | – | opencode 2.4.1:9inf/deepseek-v4.1-flash-1017 (TUI) | – | worker probe (`transports.md` §4), throwaway worktree | Outcome succeeded | both commits, `bun --version` 1.3.14, Postgres and Redis reachable, no file left (`/tmp/data-retention/probe-opencode.txt`) |
| probe | – | claude 2.1.325:haiku (`claude -p`, `--max-budget-usd 1`) | – | worker probe, throwaway worktree | 0, Outcome succeeded | both commits, every exit 0, no file left (`/tmp/data-retention/probe-haiku.txt`) |
| O3 | – | claude:claude-opus-5-5 | `32a5491f2` | `createdb` ×4; contract worktree `.env`/`.env.test`; `migrate deploy` dev and test; `prisma generate`; `apps/api build` | 0 | Environment per track table |
| task | T4 | opencode:9inf/deepseek-v4.1-flash-1017 | `ecccd3bf0` → `110085e59` | `cd packages/shared && bun test src/activity-log`; `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`; `apps/api build`; `apps/web typecheck` | 1 RED → 0; gate 0; parity 0; API typecheck 0 (plain run OOM 134, L067); web 2 (expected, N5 callers only) | `/tmp/data-retention/report-T4.md`; orchestrator rerun `bun test src/activity-log` 6 pass and read the test file; unowned caller `activity-logger.act-as.test.ts:203` → T9 |
| launch | T7–T13 | opencode:9inf/deepseek-v4.1-flash-1017 (TUI, Orca tab) | `93084acf0` → – | `/tmp/data-retention/spec-be.md` in `data-retention-be` (fork `93084acf0`, test slot `flamboyan_dataret_be_test` / REDIS_DB 10) | running | report `/tmp/data-retention/report-be.md` |
| launch | T14–T15 | claude:haiku (`claude -p`, `--max-budget-usd 5`, user) | `93084acf0` → – | `/tmp/data-retention/spec-fe.md` in `data-retention-fe` | running | stream `/tmp/data-retention/fe-run.jsonl`, report `/tmp/data-retention/report-fe.md` |
| task | T14 | claude:haiku | `93084acf0` → `d60645ec6` | `test:ui clean-dialog.test.tsx`; `test:logic src/test/activity-log`; web typecheck; `check:parity` | RED 1 (load-time) → 0; 0; 0; 0 | `/tmp/data-retention/report-fe.md`; orchestrator read every test file: behavior assertions (presets, 364 without mutate, exact payload, exact call list) |
| security checkpoint | T15 | claude:haiku | `d60645ec6` → `46a528506` | `frontend-security-review`; web gate; `test:ui src/test/activity-log`; verify-greps | 1 open finding (no confirm step), gate 0 | `docs/reviews/2026-11-24-data-retention-fe-security.md`; cost USD 0.42 |
| disposition | T15 F1 | claude:claude-opus-5-5 | `48e2022c0` | accept Option A (ConfirmDialog, DS-M01, FF08); `ui.md` and AC11 updated | – | continuation `/tmp/data-retention/spec-fe-cont.md` |
| launch | T14 fix | claude:haiku (`--max-budget-usd 5`) | `46a528506` → – | continuation | running | `/tmp/data-retention/report-fe-cont.md` |
| task | T14 fix | claude:haiku | `46a528506` → `9099d2e84` | `test:ui clean-dialog.test.tsx`; web gate; `test:ui src/test/activity-log`; verify-greps; `check:parity` | RED 1 (2 fail) → 0; 0; 0; 0; 0 | `/tmp/data-retention/report-fe-cont.md`; ConfirmDialog (930a88625) and repeated-confirm guard from the re-review (9099d2e84, code-read only: jsdom has no animation window; the server lock answers 409 to a second clean); orchestrator read the tests and reran: 4 pass; cost USD 0.18 |
| security re-review | T15 | claude:haiku | `9099d2e84` → `88f0ee828` | `frontend-security-review` rerun | Status PASS | `docs/reviews/2026-11-24-data-retention-fe-security.md`; fe track settled |
| security checkpoint | T13 | opencode:9inf/deepseek-v4.1-flash-1017 | `c85e30ef7` → `09973fd73` | `backend-security-review`; api gate; 8 affected paths; parity | 2 medium; gate 0; 482 pass; 0 | `/tmp/data-retention/report-be.md`; T7–T12 rows in the report (1ae8b88d0, 92d5922c3, 93d919704, be5ed97ba, e2fcd1896, c85e30ef7) |
| explain | T10 | claude:claude-opus-5-5 | `be5ed97ba` | `EXPLAIN (ANALYZE, BUFFERS)` of `openSessionsWithCauseSql(1000)`, 10,000 open sessions on `flamboyan_dataret_be_test` (seed `/tmp/data-retention/t10-explain/seed2.sql`, fixture rows removed) | 0 | 6.9 ms; `NOT EXISTS` runs as one hashed SubPlan (one scan of `refresh_tokens`), no per-row probe; `/tmp/data-retention/t10-explain/explain.txt` |
| disposition | T13 F1, F2 | claude:claude-opus-5-5 | `09973fd73` | F2 accepted (keepLock per batch for the sheet prunes); F1 rejected with evidence (nightly worker only, per-batch renewal, activity-log backlog bounded by the removed wipe) | – | continuation `/tmp/data-retention/spec-be-cont.md` |
| review-CODE fe | r1 | codex:gpt-6-luna (high) | `88f0ee828` | `.agents/prompt-review.md` CODE, diff `93084acf0..88f0ee828 -- apps/web/ docs/reviews/` | APPROVED, 1 low | `docs/reviews/2026-11-24-data-retention-code-fe-r1.md` |
| fix | F1 low | claude:haiku | `88f0ee828` → `56d8dcd14` | `test:ui src/test/activity-log`; web typecheck; verify-greps | 0 (6 pass); 0; 0 | `/tmp/data-retention/report-fe-fix.md`; orchestrator mutation probe: with the `confirmOpen` check removed the double-confirm test still passes, so the one-call behavior holds through `pendingDays` and the one-line guard is unproven in jsdom (accepted low risk; the API lock answers 409 to a second clean); file restored, tree clean |
| incident | – | – | – | host `~/.bun/bin/bun` changed from 1.3.14 to 1.4.5 during the run (outside this session); the be worker downloaded the official 1.3.14 zip to `/tmp/data-retention/bun-1.3.14/` without being asked | – | reported to the user; user chose to bump the pin on this branch (T23) |
| review-CODE be | r1 | codex:gpt-6-luna (high), 3 slices | `4b6c80b60` | `.agents/prompt-review.md` CODE | a: REVISE (F1 medium rejected with evidence, F2 low accepted); b: REVISE (F1 medium accepted); c: APPROVED | `docs/reviews/2026-11-24-data-retention-code-be-r1-{a,b,c}.md` |
| fix | be r1 a-F2, b-F1 | opencode:9inf/deepseek-v4.1-flash-1017 | `4b6c80b60` → `4f2315b8e` | shared test; route test; `src/test/oidc/queue/` with break-and-restore per fixed test; shared gate; api gate; 4 affected paths; parity | RED → 0; 4 breaks each 1 → restored 0; 0; 0; 225 pass; 0 | `/tmp/data-retention/report-be-fix1.md` |
| review-CODE be | r2 | codex:gpt-6-luna (high) | `4f2315b8e` | delta round | REVISE, 1 medium accepted (processor test for days 36501); r1 a-F1 rejection accepted | `docs/reviews/2026-11-24-data-retention-code-be-r2.md` |
| fix | be r2 F1 | opencode:9inf/deepseek-v4.1-flash-1017 | `4f2315b8e` → `4da74097d` | `src/test/activity-log/`; typecheck | break 1 → restored 0 (50 pass); 0 | `/tmp/data-retention/report-be-fix2.md` |
| review-CODE be | r3 | codex:gpt-6-luna (high) | `4da74097d` | delta round | APPROVED | `docs/reviews/2026-11-24-data-retention-code-be-r3.md`; be track settled |
| merge | O7 | claude:claude-opus-5-5 | `d5b4c2dac` → `15daaf5fd` | `git merge --no-ff --no-edit bugfix/data-retention-be`; same for `-fe` | 0, no conflict | merge commits `c2a98990a`, `15daaf5fd` |
| task | T17 | claude:claude-opus-5-5 | `15daaf5fd` → next | module docs, sso BR31/AB18, ADR 0012 Accepted, modules index, PRD `qa`/`QA`, Postman (365-day example, "Purge All" removed) | `postman:validate` 0; `git diff --check` clean | records commit |
| verify | O7 baseline | claude:claude-opus-5-5 | `e7cece82d` | `backend-verify.ts` (all steps, Bun 1.4.5, slot `flamboyan_dataret_contract_test` / REDIS_DB 8); web check, test:logic, test:ui, build, route tree, verify-greps, `bun audit` | backend 0 (api 7853 pass, shared 1918 pass, arch 33, parity strict 0, security PASS 61 files); web 0 (conventions 0 error 2 warn pre-existing, logic 3859, ui 2823, build ok, greps no hit); audit 1 | `/tmp/data-retention/backend-verify.log`, `/tmp/data-retention/frontend-verify.log`; audit: 11 pre-existing advisories (brace-expansion, minimatch, csv-parse), `bun.lock` equal to origin/main |
| review-CODE branch | r1 | codex:gpt-6-luna (high), 4 slices | `4b037897f` | `.agents/prompt-review.md` CODE, `git diff 59e347b2e..4b037897f` | 1 APPROVED (2 low accepted); 2 REVISE (1 medium rejected: same as be r1 a-F1); 3 REVISE (1 medium rejected with evidence: jobId dedupe and no natural SSO expiry before 2026-12-16; 1 low accepted risk); 4 APPROVED (3 low accepted) | `docs/reviews/2026-11-24-data-retention-code-branch-r1-{1,2,3,4}.md` |
| fix | branch r1 S1-F1, S4-F1 | claude:haiku | `c4298c17a` → `b25edb111` | `test:ui clean-dialog.test.tsx`; web gate; `test:ui src/test/activity-log`; verify-greps | RED 1 → 0 (6 pass); 0; 0 (7 pass); 0 | `/tmp/data-retention/report-fe-fix2.md`; orchestrator rerun 7 pass; merged into the plan branch |
| review-CODE branch | r2 | codex:gpt-6-luna (high) | `1b6162c8d` | delta round | APPROVED, 1 low accepted and fixed (links to BR5); r1 rejections accepted | `docs/reviews/2026-11-24-data-retention-code-branch-r2.md` |
| review-CODE branch | r3 | codex:gpt-6-luna (high) | `3d7dae33a` | delta round, fix-only | APPROVED | `/tmp/data-retention/code-branch-r3-out.md` (saved in the QA commit); O7 integration closed |
| qa | T19, T20 | claude:claude-opus-5-5 (QA, solo) | `7fc03dac9` | black box: `.design-board/qa/data-retention/bb.py` (API) and Orca browser split pane (screen); white box: diff, tests, evidence | BB1–BB14 PASS; WB1–WB9 PASS; 3 low pre-existing findings for the user | `docs/qa/2026-11-24-data-retention.md`; the local dev Redis (index 1) still holds the legacy `wipe` entry (next run 2027-01-01 03:00 WIB) |
| review-QA final | r1 | codex:gpt-6-luna (high) | `e269f332e` | QA final review | REVISE, 2 medium accepted (screen states and permissions; ledger row) | `docs/reviews/2026-11-24-data-retention-qa-final-r1.md` |
| self-review QA | T21 | claude:claude-opus-5-5 (QA, solo) | `52d432687` | `docs/qa/README.md` checklist | pass | every scoped AC (AC8–AC11) has BB cases with negative, boundary, permission, and state cases (BB1–BB18); every BR (BR1–BR9) has a WB row with code and test; every high or medium finding closed; no secret in evidence; result PENDING until the user signs the black box part |
| review-QA final | r2 | codex:gpt-6-luna (high) | `a94cdc5f6` | delta round | APPROVED | `docs/reviews/2026-11-24-data-retention-qa-final-r2.md` |
| merge | main | claude:claude-opus-5-5 | `d1e5d78fe` → `ef572e7a7` | `git merge --no-ff --no-edit origin/main` (#422) | conflict in `docs/architecture/README.md` resolved: main keeps ADR 0011, this ADR renumbered to 0012 with its citations (docs, code comments only) | L280 |
| lessons | close-out | claude:claude-opus-5-5 | `ef572e7a7` → next | `lessons.ts new` ×2; guards in `worker-spec.md` and `branch-finish` §3; `lessons.ts check` | ok (Fold due: 83 active lessons) | L281 (worker download incident; was L279, renumbered at the #428 merge), L280 (ADR and lesson collision); no lesson: act-as caller miss (L055 covers it), sed-derived review prompt (one-step slip, rule exists), Vite proxy 404 (pre-existing, QA Q1) |
| records | T17 | claude:claude-opus-5-5 | – | PRD row `implemented`, `Next: -` (solo, `branch-finish` §3) | – | – |
| review-CODE final delta | r1 | codex:gpt-6-luna (high) | `827d87e80` | merge resolution and finish commit | APPROVED | `docs/reviews/2026-11-24-data-retention-final-delta-r1.md` |
| verify | branch-finish §2 | claude:claude-opus-5-5 | `ef572e7a7` code (= `827d87e80`) | `backend-verify.ts` all steps; web check, test:logic, test:ui, build, route tree, verify-greps, `bun audit`; `check:bun` | backend 0 (api 7902 pass in 4 parallel workers, shared 1918, parity strict 0, security PASS 72 files); web 0 (logic 3859, ui 2824, build ok, greps no hit); audit 1 (11 pre-existing advisories, QA Q2); check:bun 1.4.5 ok | `/tmp/data-retention/backend-verify-final.log`, `/tmp/data-retention/frontend-verify-final.log` |
| qa sign-off | T22 | user (solo black box) | `76c6fd2fa` | end stop: "Black box OK? ya" | ya | `docs/qa/2026-11-24-data-retention.md` Result PASS; user decisions: Q1–Q3 fixed on this branch (T24–T26), push + draft PR now |
| execute | T24 | opencode:9inf/deepseek-v4.1-flash-1017 | `7253c8c3e` → `357e3577c` | `/tmp/data-retention/t24-check.md` on a be dev server (:3002, empty `VITE_API_URL`), then on the restarted main dev server (:3001) | pass | RED :3001 old config 404 HTML; GREEN 422 JSON, same envelope as :3000 (only `requestId` differs); login 200 + HttpOnly cookie path `/api/auth`; refresh 200; no token 401 JSON; bearer 200; browser login through the proxy. `/dashboard` 404 also on the old config (no such route; check list error) |
| execute | T25 | opencode:9inf/deepseek-v4.1-flash-1017 → claude:claude-opus-5-5 (worker stopped at Q-T25-1) | `357e3577c` → `3ae81324c` | CSV caller tests (27 files), `check:audit`, `bun audit --production`, frozen install, api gate, `test:scripts` | 0 | 813 pass; `check:audit` 0 (1 ignored); production 0; decisions Q-T25-1, Q-T25-2 (user) |
| execute | T26 | claude:haiku | `7253c8c3e` → `9fba381aa` | web gate, test:ui, verify-greps `--include-ui`; screenshot | 0 | `report-t26.md`, `report-t26b.md`; ConfirmDialog gap 8 px at 1111 px, `.design-board/qa/data-retention/t26-confirm-gap.png` |
| merge | T24–T26 | claude:claude-opus-5-5 | `581eb1b21` → `b1dce0644` | `git merge --no-ff --no-edit` be, then fe | clean | – |
| review-CODE delta | r1 | codex:gpt-6-luna (high) | `b1dce0644` | T24–T26 diff | APPROVED, 3 low | `docs/reviews/2026-11-24-data-retention-code-t2426-r1.md`; F1–F3 fixed `b13b738f1` |
| review-CODE delta | r2 | codex:gpt-6-luna (high) | `b13b738f1` | fix diff | APPROVED | `docs/reviews/2026-11-24-data-retention-code-t2426-r2.md` |
| verify | T24–T26 | claude:claude-opus-5-5 | `b1dce0644` code (docs-only after) | check:bun, frozen install, api gate, api test, parity strict, test:scripts, web gate, test:ui, web build, verify-greps, check:audit, audit --production | all 0 | api 7902 pass; web logic 3859, ui 2824; greps no hit (289 lines); `/tmp/data-retention/verify-t2426.log` |
| merge | main | claude:claude-opus-5-5 | `54ce03969` → `5a5f1f775` | `git merge --no-ff --no-edit origin/main` (#428) | conflict in `docs/lessons/README.md`: main keeps L279; this branch's lesson renamed L281 with its guard citation; L280 broadened to ADR and lesson numbers (`8a4c59df0`) | L280 |
| verify | post-merge | claude:claude-opus-5-5 | `8a4c59df0` | frozen install, api gate, api test, parity strict, check:audit, check:security | all 0 | api 7904 pass; security PASS (113 files, 2 scopes); `/tmp/data-retention/verify-postmerge.log`. Web unchanged by the merge |
| review-CODE merge | r1, r2 | codex:gpt-6-luna (high) | `8a4c59df0`, `89e76e621` | merge resolution and guard lines | REVISE (1 medium, guard 21 words) → APPROVED | `docs/reviews/2026-11-24-data-retention-merge428-r1.md`, `-r2.md` |
| execute | debt close-out | claude:claude-opus-5-5 | `89e76e621` → `3e05ba404` | user: close every open item of this branch before merge | – | WB7 guard test (`clean-dialog.confirm-guard.test.tsx`; probe: guard removed → red); CI concurrency split by draft state (L283); L282 guard in `review-loop.md`; QA head note. Not debt: refresh token in the login body is the documented mobile transport (`apps/api/docs/auth/README.md:11`) |
| review-CODE debt | r1, r2 | codex:gpt-6-luna (high) | `3e05ba404`, `680507cfd` | debt close-out delta | APPROVED (4 low, fixed) → APPROVED | `docs/reviews/2026-11-24-data-retention-debt-r1.md`, `-r2.md` |
| verify | debt close-out | claude:claude-opus-5-5 | `3e05ba404`; `680507cfd` test-only rerun | web gate, test:ui, verify-greps, check:workflow, test:scripts, lessons check, check:security; after r1 fixes: activity-log UI tests, web gate | all 0 | web logic 3859, ui 2826, greps no hit (376 lines), security PASS (120 files); `/tmp/data-retention/verify-debt.log` |

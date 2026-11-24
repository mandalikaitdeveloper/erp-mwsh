# Plan: data retention

Date: 2026-11-24 · Branch: `bugfix/data-retention` (flow §2.0) · Tier: Full (escalated from Bug;
`bug-fix` §6: destructive operation, cross-module, `@erp/shared` contract, BE + FE tracks) · Job: bugfix
Modules: [activity-log](../../apps/api/docs/application/activity-log/) (legacy docs), [sso](../modules/sso/README.md),
[inventory](../modules/inventory/README.md) (FG and RM sheet sync), suppliers (supplier and fragrance sheet sync)

## Discovery

Permanent home after design: `docs/modules/activity-log/` (BR1–BR6, AC1–AC11), `docs/modules/sso/` (BR7–BR8 → sso BR31, AC57–AC60), ADR `docs/architecture/0011-data-retention.md` (BR9, AC16). Plan IDs stay the test and QA numbering.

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

- Transport: orca (named executors turn the run into a pipeline; `orchestrator` loads before the plan)
- Main executor (contract, be): `opencode:deepseek` (user)
- FE executor: `claude:haiku` (user)
- Doc reviewer and code reviewer: `codex:gpt-6-luna`, effort `high` (user)
- Review cap: 5 · Finish: push + draft PR + CI check (user) · GitHub tracking: ya
- Team mode: solo · Positions: SA=ARC=BE=FE=QA=Mikael Aditya N

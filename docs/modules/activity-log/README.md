# Activity log

Status: implemented; retention change implemented ([2026-11-24-data-retention](../../plans/2026-11-24-data-retention.md), branch `bugfix/data-retention`, Full)
Owner modules: backend `apps/api/src/modules/application/activity-log/` and `apps/api/src/queues/activity-log.*.ts`,
contract `packages/shared/src/activity-log/`, frontend `apps/web/src/features/activity-log/`
Base path: `/api/app/activity-logs`
Decision record: [`0012-data-retention`](../../architecture/0012-data-retention.md)
Design: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md)
Plans: [2026-11-24-data-retention](../../plans/2026-11-24-data-retention.md)
Legacy docs (history): `apps/api/docs/application/activity-log/`

## Purpose

The activity log is the audit trail of ERP. `src/lib/activity-logger.ts` appends one row per
mutation (S02). Admins read and filter it. This change keeps a rolling window of 365 days: a daily
job deletes older rows, and no job or user can delete newer rows.

## Problem and impact

The plan holds the discovery record: [plan → Discovery](../../plans/2026-11-24-data-retention.md#discovery)
(problem, findings with sources, weak points, coverage). In short: a semiannual job truncates the
whole table, and the manual clean can delete any row. Both break the audit trail.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Holder of the read key | Read and filter the log | `activity_log:read` | all rows | implemented |
| Holder of the clean key | Start a manual clean of rows older than N days (N >= 365) and read its status | `activity_log:clean` | all rows | implemented |
| Worker (system) | Delete rows older than 365 days daily | – (`system@system.local`) | all rows | implemented |

## Scope

In scope:
- The daily retention job, the removal of the semiannual wipe, and the manual clean limit.

Out of scope:
- What the log records (S02 is unchanged).
- Archive to S3 or cold storage (no requirement; UU PDP Pasal 43(1)(a) favors deletion).
- `suspicious_activities` (no writer; plan NOTES item 4).

## Business rules

Plan IDs are kept, so the plan, the tests, and the QA report use one numbering.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The system keeps every activity log row whose `created_at` is within the last 365 days | user 2026-11-24 | job + shared schema | implemented |
| BR2 | A daily job at 03:00 WIB deletes every activity log row older than 365 days, in batches of 1000. It takes `activity-log:clean:lock`; a run that finds the lock held skips | Q2 | job + service | implemented |
| BR3 | The daily job writes one `CLEAN` row as `system@system.local` only when it deleted one or more rows | Q2 | job | implemented |
| BR4 | No job deletes the whole activity log. The code has no wipe, and the worker bootstrap removes the semiannual `wipe` repeatable entry from Redis | user 2026-11-24 | job bootstrap + processor | implemented |
| BR5 | The manual clean accepts only `mode: "olderThan"` with `days >= 365`; it refuses `mode: "all"`, `days < 365`, and `days > 36500` with 422 `VALIDATION_ERROR` (the maximum keeps the cutoff a valid date; CODE review be r1 a-F2) | Q1 | shared schema | implemented |
| BR6 | The clean dialog offers only "older than N days": presets 365, 730, 1095 and a custom value of at least 365 | Q1, D2 | form | implemented |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR2 | Given rows at now−364 d and now−366 d, when the daily job runs, then the 364-day row stays and the 366-day row is gone | - | service test |
| AC2 | BR2 | Given 2 500 rows older than 365 days, when the job runs, then it deletes 2 500 rows in 3 batches (1000 + 1000 + 500) | - | service test |
| AC3 | BR2 | Given another holder of `activity-log:clean:lock`, when the daily job runs, then it deletes no row and reports `skipped` | - | processor test |
| AC3b | BR2 | Given a queued manual `clean` job whose controller lock expired and another token holds the lock, when the job starts, then it deletes no row and reports `skipped`; with an empty lock, it takes the lock and runs | - | processor test |
| AC3c | BR2 | Given a run that deleted one batch, when its lock is taken by another token before the next batch, then the run stops, reports `interrupted` with the rows deleted so far, and deletes no further batch | - | processor test |
| AC4 | BR3 | Given 0 rows older than 365 days, when the daily job runs, then no `CLEAN` row is written | - | processor test |
| AC5 | BR3 | Given 3 rows older than 365 days, when the daily job runs, then one `CLEAN` row by `system@system.local` names 3 deleted rows | - | processor test |
| AC6 | BR4 | Given the old `wipe` repeatable entry (`0 3 1 1,7 *`, `Asia/Jakarta`) and its delayed job in Redis, when the worker bootstrap runs, then Redis holds only the daily entry and no delayed `wipe` job | - | Redis test |
| AC7 | BR4 | Given a stale job named `wipe` arrives, when the processor runs, then it deletes no row and fails as an unknown job | - | processor test |
| AC8 | BR5 | Given a token with `activity_log:clean`, when it sends `{ mode: "olderThan", days: 365 }`, then the API answers 202 with a `jobId` | `/activity-log` clean dialog | route test |
| AC9 | BR5 | Given the same token, when it sends `{ mode: "olderThan", days: 364 }`, then the API answers 422 `VALIDATION_ERROR` | - | route + shared test |
| AC10 | BR5 | Given the same token, when it sends `{ mode: "all" }`, then the API answers 422 `VALIDATION_ERROR` | - | route + shared test |
| AC11 | BR6 | Given the clean dialog opens, then it shows no "Semua log" option, presets 365, 730, and 1095 hari, and a custom value below 365 shows "Minimal 365 hari"; "Bersihkan" opens a ConfirmDialog "Hapus log lebih lama dari N hari?", and only its confirm sends the request | `/activity-log` clean dialog | UI test + QA black box |

QA scope: report needed: black box AC8–AC11, white box BR1–BR6.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Erase own trail | A holder of `activity_log:clean` cleans rows of the last days | 422 `VALIDATION_ERROR`; no row deleted | BR5 | AC9 | implemented |
| AB2 | Bypass the dialog | A client posts `{ mode: "all" }` or `days: 1` directly | 422 from the `@erp/shared` schema on the server | BR5 | AC10 | implemented |
| AB3 | Parallel cleans | The daily job and a manual clean run at the same time | One holds the lock; the job skips, the manual clean answers 409 `CONFLICT` | BR2 | AC3 | implemented |
| AB4 | Stale wipe | A delayed `wipe` job is still in the queue at deploy | It deletes nothing | BR4 | AC6, AC7 | implemented |

No model of this module belongs to a scope, so the AB4 cross-scope row of the template does not apply (S09).

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Hard delete of rows older than 365 days by a daily repeatable job, batches of 1000 | Rolling window (user); neighbors use the same batch (`auth/cleanup/cleanup.service.ts:4`) |
| J09 | Repeatable job with a fixed `jobId` and `tz: "Asia/Jakarta"`; the bootstrap removes the legacy `wipe` entry by name | A new pattern is a new entry; the old one stays in Redis (ADR 0012) |
| H06 | Breaking change of `RequestActivityLogSchema`: `mode: "all"` and `days < 365` are refused | Business rule BR5; the web app ships in the same release and is the only client |

## Coverage

See [plan → Discovery → Coverage](../../plans/2026-11-24-data-retention.md#coverage): every category is Clear.

## Clarifications

See [plan → Discovery → Clarifications](../../plans/2026-11-24-data-retention.md#clarifications).
Design session 2026-11-24: D2 → presets 365, 730, 1095 hari and a custom value of at least 365 (user).

## Ready

Ready: 2026-11-24, user (plan → Discovery → Ready).

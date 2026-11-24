Scope: apps/api (activity-log retention, SSO reconcile expiry cause, sheet failure cleanup; diff 93084acf0..HEAD)
Skill: backend-security-review
Findings: 2 medium — S22/D11 run-length of the prune loops is unbounded (activity-log and the three sheet tables); S22 the sheet cleanup lock is never renewed, so a run longer than 600 s may overlap the next one. No high finding.
Remediation: finding 2 fixed in `c6a979c7e` — the three prunes take a `keepLock` gate checked before every batch (a false answer or a throw stops with `interrupted: true`) and the processor passes a compare-and-pexpire renewal of its own token; tests cover the lost lock (500 rows left) and the throwing gate. Finding 1 rejected by the orchestrator, no code change: "Rejected: the loops run only in the nightly worker, never on a request path. After finding 2 every batch renews the lock, so an overlong run keeps ownership and stops when it loses it. The activity-log table holds no row older than 365 days before 2027-07-01 because the removed semiannual wipe truncated it; afterwards each run deletes one day of rows. Sheet failure rows are written once per final sync failure."
Re-review: reran backend-security-review on `git diff 93084acf0..HEAD` at `c6a979c7e`; re-read the three routes and their guards, every new query for bound/index/tagged-template form, both job payloads, and both lock lifecycles (take, renew per batch, compare-and-delete release); rechecked S01, S05, S10–S15, S18, S20–S26, D02, D04, D05, D09–D14, J04, J06, C04 and the AB3/AB4 abuse tests. Finding 2 closed by its tests; finding 1 accepted as a recorded risk. No finding open.
Status: PASS

## Security Review — data retention (BE track)

Reviewed at commit `c85e30ef7` (base `93084acf0`), branch `bugfix/data-retention-be`.
Re-reviewed at `c6a979c7e`; the dispositions below are from that second pass.

Routes reviewed: 3, all in `apps/api/src/modules/application/activity-log/activity-log.route.ts`; the
route file itself did not change, and no new route was added.

| Route | Guard | Tests in this diff |
|---|---|---|
| `GET /api/app/activity-logs` | `requirePerm("activity_log:read")` | 401, 403, 200, 422 (`route.test.ts`) |
| `POST /api/app/activity-logs/clean` | `requirePerm("activity_log:clean")` + `validate("json", RequestActivityLogSchema)` | 202 AC8, 422 AC9, 422 AC10, 409, 401, 403 |
| `GET /api/app/activity-logs/clean/:jobId` | `requirePerm("activity_log:clean")` + `validate("param", …)` | 404, 200 |

### 🔴 Must fix

None.

### 🟡 Should fix

1. **`apps/api/src/modules/application/activity-log/activity-log.service.ts:80-101` and the three
   `sheet.service.ts` prune functions — the run has no total cap (S22, D11). — REJECTED, accepted risk.**
   Risk: each statement is bounded (1000 ids, index `logging_activities(created_at)` /
   `<table>(resolved_at)`), but the loop repeats until no old row remains. The first run after a
   long backlog can hold the job, the lock, and the database I/O for a long time. It is a nightly
   worker, not a request path, so no client waits; the exposure is worker time and DB load.
   Disposition: rejected by the orchestrator; no code change. The loops run only in the nightly
   worker, never on a request path. After finding 2 every batch renews the lock, so an overlong run
   keeps ownership and stops when it loses it. The activity-log table holds no row older than 365
   days before 2027-07-01 because the removed semiannual wipe truncated it; afterwards each run
   deletes one day of rows. Sheet failure rows are written once per final sync failure.

2. **`apps/api/src/queues/sheet-failure-cleanup.processor.ts` — the lock was taken once and never
   renewed (S22). — FIXED in `c6a979c7e`.**
   Risk then: `SET NX EX 600` was released in `finally`, but a run longer than 600 s lost the lock
   while it still deleted; a stalled-job requeue of the same table could then run beside it. The
   delete is idempotent, so the effect was duplicated work, not a wrong row.
   Fix: `pruneFGSheetFailures`, `pruneRMSheetFailures`, and `pruneSupplierSheetFailures` now take an
   optional `keepLock` gate checked before every batch, exactly like `pruneActivityLogs`; a `false`
   answer or a throw returns `{ deleted, batches, interrupted: true }` before the next batch. The
   processor passes `refreshSheetFailureLock`, a compare-and-pexpire of its own token (the
   `refreshCleanLock` pattern), and releases with compare-and-delete. Tests: 1 000 rows deleted, 500
   left, `interrupted: true` when the renewal is no longer ours; a throwing gate deletes nothing.

### Coverage (owasp.md)

- Integrity class — idempotency: n/a. No request path posts stock, money, or a document; the two
  cron jobs only delete rows, and a repeated run deletes nothing more (the cutoff and the
  `ended_at IS NULL` guard hold).
- Integrity class — race conditions: found, no issue. The activity-log lock is Lua compare-and-set;
  `claimCleanLock` renews before it takes an empty lock, so another owner's lock is never replaced.
  The worker `completed`/`failed` release uses compare-and-delete, so it cannot release a later
  owner's lock. The processor releases in `finally` on every path. The sheet failure processor takes
  its table lock with `SET NX`, renews it before every batch with a compare-and-pexpire, stops with
  `interrupted: true` when the renewal says the lock is gone, and releases with compare-and-delete.
  SSO end stays a single conditional `UPDATE … WHERE ended_at IS NULL RETURNING sid`, unchanged.
- Integrity class — N+1: not found. `pruneActivityLogs` and the three prunes issue two statements per
  batch over ids, not one statement per row. `openSessionsWithCauseSql` is one statement with a
  correlated `NOT EXISTS` on the `refresh_tokens(family_id)` index. No `await` inside a loop over
  returned rows.
- API1 BOLA: not found. No route in scope reads a row by an id that a caller owns; the clean status
  route is gated by `activity_log:clean` and returns a delete count only.
- API2 Broken authentication: not found. No token, session, or password path changed.
- API3 BOPLA: not found. The response DTOs (`{ jobId }`, `{ jobId, status, deleted }`) carry no
  email, token, or internal flag; the new activity-log rows carry a count and a day window only.
- API4 Unrestricted resource consumption: 🟡 1 rejected as an accepted risk. The route caps are
  unchanged and enforced by `RequestActivityLogSchema` (`days` ≥ 365, `mode` literal); the nightly
  job loops are not capped per run but hold no request and keep their lock only while they own it.
- API5 BFLA: not found. The three routes keep `requirePerm` first; no new route and no key changed.
- API6 Unrestricted access to sensitive business flows: not found. The manual clean keeps its own
  key and the 365-day floor, so the trail of the last year cannot be erased (AB1, AB2 tests).
- API7 SSRF: n/a. No outbound HTTP in this diff.
- API8 Security misconfiguration: not found. One new queue name, no new env key, no secret, no CORS
  or header change.
- API9 Inventory management: found, no issue. `SHEET_FAILURE_CLEANUP` is registered in
  `src/worker.ts` and the bootstrap; no route, debug, or documentation endpoint was added.
- API10 Unsafe consumption of third-party APIs: n/a. No third-party call in this diff.
- A01 Broken access control: not found (S01, S05).
- A02 Cryptographic failures: n/a. No crypto change.
- A03 Injection: not found. No `$queryRawUnsafe`/`$executeRawUnsafe`; `openSessionsWithCauseSql` is a
  tagged template with one bound `LIMIT`; Redis keys are constants plus a validated job name.
- A04 Insecure design: 🟡 1 rejected, 🟡 2 fixed in `c6a979c7e` (per-batch lock renewal). No
  open design finding.
- A05 Security misconfiguration: not found.
- A06 Vulnerable components: n/a. No dependency added; `bun audit` unchanged.
- A07 Identification and authentication failures: not found.
- A08 Software and data integrity failures: not found. Each job name maps to one owner service
  (J06); an unknown name throws before any delete (AC7 test).
- A09 Logging and monitoring failures: found, no issue. The retention run writes one `CLEAN` row by
  `system@system.local` only when it deleted rows; the manual clean keeps the actor identity from
  the job payload. No secret reaches a log line.
- A10 SSRF: n/a.

### Abuse-case walk

| Endpoint / job | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| `POST /activity-logs/clean` | ok — `mode` and `days` come from the shared schema, the actor from `c.get("user")` (S10) | ok — 409 when the lock is held; the queued job skips when another token owns it (AC3b) | ok — `requirePerm("activity_log:clean")`, 403 test | n/a — no per-owner row | ok — `days` < 365 is 422 (AC9); `mode: "all"` is 422 (AC10) | n/a | n/a |
| `retention` job | ok — job data is `{}` and unread | ok — job-token lock, `skipped` when held (AC3) | n/a — no client | n/a | ok — cutoff fixed at 365 days per run | n/a | n/a |
| `fg`/`rm`/`supplier` cleanup job | ok — job data is `{}` and unread; the name must be one of three | ok — lock per table, renewed with compare-and-pexpire before every batch, release with compare-and-delete, `interrupted` when lost | n/a | n/a | ok — only `resolved_at` rows past 30 days, open rows stay (AC16) | n/a | n/a |
| SSO reconciler SQL | ok — no client input in the statement | ok — `UPDATE … WHERE ended_at IS NULL` claims once | n/a | n/a | ok — bounded batches (`RECONCILE_MAX_BATCHES × RECONCILE_BATCH`) | n/a | n/a |

### ✅ Checked, no issue

- Authorization: 3 routes, each with `requirePerm` first (S01); 401 and 403 tests present for the two
  clean routes, and the 403 token is `is_system: false`. The list route keeps its read key.
- Input: the clean body goes through the shared `RequestActivityLogSchema` (`mode` literal,
  `days` min 365) in `validate("json", …)`; the param goes through `ParamActivityLogSchema`. No
  `c.req.json()` in a controller, no `z.coerce`.
- SQL: no unsafe raw query; the one new/changed statement is a `Prisma.sql` template with a bound
  `LIMIT`. Every filter of every new query has an index (`logging_activities(created_at)`,
  `fg_sheet_sync_failures(resolved_at)`, `raw_material_sheet_sync_failures(resolved_at)`,
  `supplier_sheet_sync_failures(resolved_at)`, `refresh_tokens(family_id)`, `sso_sessions(ended_at)`).
- Data exposure: no new response field; the activity-log `CLEAN` description holds a count and the
  window only. No secret in a job payload: the clean job keeps `actorEmail`/`actAsActorEmail`, which
  the checklist allows, and the two cleanup jobs carry `{}`.
- Error leakage: the unknown-job throw carries `job.name` (a queue value) and reaches the worker
  log, not a response.
- Configuration: one queue name; no env key, no CORS, no header, no dependency change.
- Jobs: the clean payload is parsed by `CleanJobPayloadSchema` (zod) before any delete (BSEC005). The
  two cleanup jobs never read `job.data`, so there is no value to validate. Locks are released in
  `finally`. The bootstrap is idempotent by fixed job id (J09), and a second bootstrap was tested.
- Locks: `claimCleanLock` treats a renewal as ownership proof and a throw as "not ours"; the lock
  token is the BullMQ job id, never a client value. The sheet cleanup uses the same shape: `SET NX`
  to take, a compare-and-pexpire of the token before every batch to keep, and a compare-and-delete to
  release. A renewal that fails or throws ends the run before the next batch.
- Organization scope: no tenant or organization boundary is added (S09).

### Out of scope

The `@erp/shared` request schema and the web clean dialog were changed by the contract track, not by
this diff. Their tests (`apps/web` typecheck, AC11 UI) belong to that track.

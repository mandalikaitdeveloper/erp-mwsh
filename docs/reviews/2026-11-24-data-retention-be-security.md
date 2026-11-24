Scope: apps/api (activity-log retention, SSO reconcile expiry cause, sheet failure cleanup; diff 93084acf0..HEAD)
Skill: backend-security-review
Findings: 2 medium — S22/D11 run-length of the prune loops is unbounded (activity-log and the three sheet tables); S22 the sheet cleanup lock is never renewed, so a run longer than 600 s may overlap the next one. No high finding.
Remediation: none applied — this task records the review only; the proposed fixes are in the report below and belong to a follow-up change.
Re-review: read the full diff 93084acf0..HEAD against S01, S05, S10–S15, S18, S20–S26, D02, D04, D05, D09–D14, J04, J06, C04; listed the three activity-log routes and their guards; checked every new query for bound, index, and tagged-template form; checked both new job payloads and both lock lifecycles; confirmed the 401/403/409/422 tests exist for the touched route and the abuse cases AB3/AB4 have tests.
Status: PASS

## Security Review — data retention (BE track)

Reviewed at commit `c85e30ef7` (base `93084acf0`), branch `bugfix/data-retention-be`.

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
   `sheet.service.ts` prune functions — the run has no total cap (S22, D11).**
   Risk: each statement is bounded (1000 ids, index `logging_activities(created_at)` /
   `<table>(resolved_at)`), but the loop repeats until no old row remains. The first run after a
   long backlog can hold the job, the lock, and the database I/O for a long time. It is a nightly
   worker, not a request path, so no client waits; the exposure is worker time and DB load.
   Fix: stop after a fixed number of batches per run (for example 50) and let the next night
   continue, or keep the current loop and record the accepted backlog in ADR 0011.

2. **`apps/api/src/queues/sheet-failure-cleanup.processor.ts:41-52` — the lock is taken once and
   never renewed (S22).**
   Risk: `SET NX EX 600` is released in `finally`, but a run longer than 600 s loses the lock while
   it still deletes; a stalled-job requeue of the same table could then run beside it. The delete
   is idempotent, so the effect is duplicated work, not a wrong row. The activity log path avoids
   this with a `keepLock` renewal before each batch.
   Fix: move the batch loop behind a `keepLock` gate, as activity-log does, or renew the lock key
   before each batch in the processor.

### Coverage (owasp.md)

- Integrity class — idempotency: n/a. No request path posts stock, money, or a document; the two
  cron jobs only delete rows, and a repeated run deletes nothing more (the cutoff and the
  `ended_at IS NULL` guard hold).
- Integrity class — race conditions: found, no issue. The activity-log lock is Lua compare-and-set;
  `claimCleanLock` renews before it takes an empty lock, so another owner's lock is never replaced.
  The worker `completed`/`failed` release uses compare-and-delete, so it cannot release a later
  owner's lock. The processor releases in `finally` on every path. SSO end stays a single
  conditional `UPDATE … WHERE ended_at IS NULL RETURNING sid`, unchanged.
- Integrity class — N+1: not found. `pruneActivityLogs` and the three prunes issue two statements per
  batch over ids, not one statement per row. `openSessionsWithCauseSql` is one statement with a
  correlated `NOT EXISTS` on the `refresh_tokens(family_id)` index. No `await` inside a loop over
  returned rows.
- API1 BOLA: not found. No route in scope reads a row by an id that a caller owns; the clean status
  route is gated by `activity_log:clean` and returns a delete count only.
- API2 Broken authentication: not found. No token, session, or password path changed.
- API3 BOPLA: not found. The response DTOs (`{ jobId }`, `{ jobId, status, deleted }`) carry no
  email, token, or internal flag; the new activity-log rows carry a count and a day window only.
- API4 Unrestricted resource consumption: found (🟡 1). The route caps are unchanged and enforced by
  `RequestActivityLogSchema` (`days` ≥ 365, `mode` literal); the job loops are unbounded per run.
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
- A04 Insecure design: found (🟡 1, 🟡 2), both bounded-blast-radius issues in cron work.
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
| `fg`/`rm`/`supplier` cleanup job | ok — job data is `{}` and unread; the name must be one of three | ok — lock per table, compare-and-delete release | n/a | n/a | ok — only `resolved_at` rows past 30 days, open rows stay (AC16) | n/a | n/a |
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
  token is the BullMQ job id, never a client value.
- Organization scope: no tenant or organization boundary is added (S09).

### Out of scope

The `@erp/shared` request schema and the web clean dialog were changed by the contract track, not by
this diff. Their tests (`apps/web` typecheck, AC11 UI) belong to that track.

# Security review: refresh token retention (track be)

Date: 2026-11-16 · Branch: `feature/refresh-token-retention-be` · Reviewed: `git diff 65d3ccc55..750b4645e`
Plan: [2026-11-16-refresh-token-retention](../plans/2026-11-16-refresh-token-retention.md), task T9
Module docs: [auth README](../modules/auth/README.md) (BR1–BR8, AC1–AC14, AB1–AB3)

Scope: apps/api (modules/auth/cleanup, config/env.ts, config/queue.ts, worker.ts, modules/auth/auth.service.ts comment, tests under src/test/auth)
Skill: backend-security-review
Findings: no 🔴 finding. Three 🟡 findings: F1 (lock TTL has no renewal), F2 (a skipped run has no retry), F3 (no automated test of the `worker.ts` wiring). Details below.
Remediation: none needed: F1 and F2 rejected with evidence, F3 closed by the orchestrator smoke run
Re-review: track checks on HEAD `e6f7928a7` all pass. `bun run --cwd apps/api gate`: 0 error, 1 warn (R007 outside this diff), arch 23 pass, 0 fail, `tsc` exit 0. `bun --cwd apps/api test --serial --timeout 60000 src/test/auth/`: 88 pass, 0 fail. `bun run check:parity`: 0 error, 0 warn. `bun run check:security` stays with the orchestrator (O7).
Status: PASS

`Status: PASS` follows the skill rule "PASS only when no 🔴 finding remains". The orchestrator gave a disposition for each 🟡 finding (see "Disposition:" under each finding).

## Routes reviewed

0. The change adds no endpoint, no route registration, no permission key, and no `@erp/shared` change. `git diff` shows no `*.route.ts` or `*.controller.ts` file. The existing `POST /api/auth/refresh` and `POST /api/auth/logout` are unchanged; only a comment changed in `auth.service.ts`.

## Business rule coverage (checklist 0)

| Rule | Test |
|---|---|
| BR1 | AC1–AC3 in `refresh-token-cleanup.service.test.ts` |
| BR2 | AC5 (service), AC6 and BR2 revoked-token case (route) |
| BR3 | `refresh-token-retention.env.test.ts` (AC7, AC8) |
| BR4 | AC9 in `refresh-token-cleanup.queue.test.ts` (schedule only; see F3) |
| BR5 | AC10, AC11, AB3 in `refresh-token-cleanup.worker.test.ts` |
| BR6 | AC12 (3 batches, 2,500 rows) |
| BR7 | AC13 (one log entry, no `logging_activities` row) |
| BR8 | AC14 (auth and OIDC suites: 231 pass, 0 fail) and the route tests |
| AB1, AB2, AB3 | `refresh-token-cleanup.route.test.ts`, `refresh-token-cleanup.worker.test.ts` |

Every rule has at least one test. No gap.

## 🔴 Must fix

None.

## 🟡 Should fix

1. **F1: `cleanup.queue.ts:7` and `:32`: the Redis lock has a 900 s TTL and no renewal (J01, C05).**
   Risk: when one run lasts more than 900 s, the lock key expires and a second worker can start a second run at the same time. The two runs then delete the same rows. The `expires_at` guard on the delete keeps the result correct (each row is deleted once, `count` is exact per statement), so the risk is wasted work, not data loss or a wrong delete. At about 50–100 ms per batch, a first run over 1 million rows needs about 1,000 batches, so about 50–100 s [Likely]. The run stays far under 900 s.
   Proposed fix: none needed now. If a deployment runs very large backlogs, extend the lock with `PEXPIRE` after each batch, or raise the TTL.
   Proposed disposition: accept. The copy of the stock attachment purge pattern uses the same TTL.
   Disposition: rejected as a fix need. Evidence: the delete repeats the `expires_at` guard (`apps/api/src/modules/auth/cleanup/cleanup.service.ts`, the `deleteMany` where clause), so a second run after a lock expiry repeats work and never deletes a row outside BR1. The first-run estimate is far under 900 s [Likely]. Recorded as an accepted low risk.

2. **F2: `cleanup.worker.ts:19-28`: a run that cannot take the lock returns `skipped: true` and the job counts as complete, so BullMQ does not retry it (J05).**
   Risk: when a crashed run leaves the lock for up to 900 s at 04:00, the daily run does nothing and the rows wait one more day. The next run uses the cutoff, not a delta, so it deletes everything that is eligible. No data stays past one extra day.
   Proposed fix: none. Throwing on a skipped run would make BullMQ retry within the lock TTL and log a false failure (the retry delay is 60 s, 120 s, 240 s).
   Proposed disposition: accept. The behavior is BR5 as written ("deletes nothing and ends as skipped").
   Disposition: rejected. Evidence: BR5 in `docs/modules/auth/README.md` says a run that cannot take the lock "deletes nothing and ends as skipped". The next daily run deletes every eligible row.

3. **F3: `worker.ts:102-108`: the registration and the bootstrap lines have no automated test (T11, BR4).**
   Risk: a later edit could remove `attachWorkerLogging(QUEUES.REFRESH_TOKEN_CLEANUP, ...)` or `bootstrapRefreshTokenCleanup()`. No test fails. The schedule would then stop and the table would grow again with no error.
   `worker.ts` is a process entry point: importing it starts every worker, so a unit test cannot import it. AC9 tests the queue function, not the call from `worker.ts`.
   Proposed fix: the orchestrator or the QA position runs `bun run --cwd apps/api worker` once in the test slot, watches the line `Registered worker for queue: ...refresh-token-cleanup` and one repeatable job in Redis, then stops the process (`backend-jobs` step 9). This worker did not run it: the slot rules allow no long-running process, and `.env` points to the development database.
   Proposed disposition: accept with the manual smoke run recorded in the ledger.
   Disposition: accepted, closed by an orchestrator smoke run on 2026-11-16 in the track dev slot (`flamboyan_rtr_be`, `REDIS_DB` 7). `bun src/worker.ts` logged "Registered worker for queue: refresh-token-cleanup". Redis held one repeatable job `bull:refresh-token-cleanup:repeat:9fdda22e737d6a4574f0face17c38a1f` with the next run 2026-11-16T21:00:00Z (2026-11-17 04:00 WIB). Log: `/tmp/refresh-token-retention/worker-smoke.log`.

## Coverage (owasp.md)

- Idempotency: n/a: the job posts no stock, money, or document. The job itself is idempotent (J03): a second run over the same rows deletes 0 rows, and a repeated delete of a deleted row is a no-op. Checked in `cleanup.service.ts` and by AC12.
- Race conditions: not found: checked the select-then-delete in `cleanup.service.ts:17-27`. The delete repeats the `expires_at` guard, so a row that changed after the select stays. `expires_at` never moves forward, so a row cannot leave the eligible set and make the loop spin. Two parallel runs are blocked by the lock (AB3); if the lock expires (F1) the guard keeps the result correct.
- N+1: not found: the loop makes one `findMany` and one `deleteMany` per batch of at most 1,000 rows, never one query per row (D09, C05). The number of batches is bounded by rows ÷ 1,000. Hand review only (ERP has no statement-count helper, T09).
- A01 Access control / API1 / API5 / API7: not found: no endpoint and no user-supplied URL. The job runs only in the worker process and no user can start it. The job reads and deletes only `refresh_tokens`, so no cross-feature call (A02). Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found: the new env variable is validated by `positiveInt` in `env.ts` (a value of `0`, `-5`, `abc`, or `1.5` stops the process, tests AC8). `.env.example` holds the placeholder `30` only. CORS, body limits, and `secureHeaders` are unchanged. CI needs no new `env:` entry because the variable has a default.
- A03 Supply chain: n/a: no dependency change, so `bun audit` did not run.
- A04 Cryptography: n/a: no secret, key, token format, or password code changed.
- A05 Injection: not found: no raw SQL. Prisma `findMany` and `deleteMany` with bound values only. No user text reaches a log message or a header.
- A06 Insecure design / API6: found, accepted by design: the cleanup is a hard delete, so the IP and user agent of a login disappear for good 30 days after the token expires (user Q1; UU 27/2022 Art. 9(h)). The abuse-case rows AB1–AB3 have tests. A stolen token that expired and was deleted gets 401 "not recognized" with no new token (AB1). A stolen rotated token inside the retention window still triggers reuse detection and revokes the family (AB2, AC6).
- A07 Authentication / API2: not found: refresh rotation, reuse detection, logout, and the login limiter are unchanged (BR8). The route tests send real tokens to `POST /api/auth/refresh` after a run. The code path of `auth.service.ts` did not change; the diff touches one comment.
- A08 Data integrity: found, accepted by design: BR7 says each run writes the worker log only and no activity log entry (user Q7). So the deletion of personal data has no `logging_activities` row. The count stays in the worker log and in BullMQ job history (7 days complete, 30 days failed, S02 does not apply because the actor is the system, not a request). No foreign key points to `refresh_tokens` (`replaced_by_id` is a plain column, `SsoSession.erp_family_id` has none), so the delete breaks no row. `refresh_tokens` is not a domain history table (S13, S17).
- A09 Logging and alerting: not found: `cleanup.worker.ts:28` logs the message and the metadata `{ deleted, batches, skipped }`. It logs no token, jti, IP, or user agent. User values are not in the message string (S26). A failed job reaches `attachWorkerLogging` (`worker.ts` `failed` handler). Alerting on a failed job has no rule today; report only what exists.
- A10 Exceptional conditions: not found: an error in the delete releases the lock in `finally` (AC11) and BullMQ retries 3 times with exponential backoff (J05). One edge: when the release call itself fails after a successful delete, the error hides the result and BullMQ retries. The retry is safe (idempotent).
- API3 Object properties: n/a: no request or response schema.
- API4 Resource consumption: not found: at most 1,000 ids per statement (BR6). The index `refresh_tokens(expires_at)` serves the select. The run holds one worker slot (`concurrency: 1`). See F1 for the lock TTL.
- API9 Inventory: n/a: no route, so no OpenAPI or Postman change (plan T10: no Postman change).
- API10 Third-party APIs: n/a: the job calls no third-party API.

## ✅ Checked, no issue

- Authorization: 0 routes added. No `requirePerm` or 401/403 test applies. The job has no entry point for a user.
- Job input (J04, J06, BSEC005): `CleanupJobPayloadSchema = z.strictObject({})` parses `job.data` before the lock and before any delete (`cleanup.worker.ts:10`). The test "J06" shows a payload with data throws and takes no lock. The payload type of the processor is `unknown` on purpose.
- Locks (J01–J03): `SET ... EX 900 NX` with a per-run token (`<job id>:<uuid>`); release by a Lua script that deletes the key only when it still holds this run's token; release in `finally`. AC10 checks the other run's token stays. AC11 checks release after an error.
- Schedule (J09, BR4): fixed `jobId` `refresh-token-cleanup-cron`, pattern `0 4 * * *`, `tz: Asia/Jakarta`, bootstrap is idempotent (AC9).
- Queue name (J07): `QUEUES.REFRESH_TOKEN_CLEANUP` in `config/queue.ts`; the queue file imports no ioredis directly (it uses `config/redis`, like the purge neighbor).
- BR2 and BR8: the select filters on `expires_at` only. A mutation test (the filter widened to `revoked_at not null`) made 2 route tests fail; the code was restored (`git diff` empty for the service file).
- Data: no Prisma schema or migration change. No `@erp/shared` change.

## Abuse-case walk

The job adds no mutating endpoint. The walk applies to the existing refresh endpoint through AB1–AB3:

| Case | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| Cleanup job (no endpoint) | n/a (empty payload, strict) | ok (idempotent; AB3 parallel) | n/a (no entry point) | n/a | n/a | n/a | n/a |
| AB1 replay of a deleted token | ok (401, no token) | ok | n/a | n/a | n/a | n/a | n/a |
| AB2 replay of a rotated token | ok (401, family revoked) | ok | n/a | n/a | n/a | n/a | n/a |

## Checks run in this launch

- `bun --cwd apps/api test --serial` on `src/test/auth/ src/test/oidc/`: 231 pass, 0 fail.
- `bun run --cwd apps/api check:arch`: 23 pass, 0 fail.
- `bun run --cwd apps/api typecheck:heap`: exit 0.
- `bun run --cwd apps/api check:conventions`: 0 error, 1 warn (R007 in `forecast/settings/settings.service.ts:171`, not in this diff).
- `bun run check:security` did not run here. The orchestrator runs it (O7).

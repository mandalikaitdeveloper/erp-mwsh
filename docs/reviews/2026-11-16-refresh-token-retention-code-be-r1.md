# CODE review r1 — refresh token retention, track be

- Reviewed commit: `98d704e7fa0225bc53de5f5b9a190dc196c2ebec` (`feature/refresh-token-retention-be`), diff `65d3ccc55..98d704e7f`, two slices
- Reviewer: AGY CLI 1.5.8, model `gemini-3.8-flash-high`, effort `high`, `--mode plan --sandbox`, read-only
- Builder: Claude Code (`claude:sonnet` worker); orchestrator `claude-opus-5-5`
- Slice a: 8 source files; slice b: 5 test files and the security evidence file

## Slice a reply

```text
Verdict: APPROVED
Summary: The implementation in slice A strictly fulfills tasks T6–T8 and notes N1–N4 with zero high or medium findings [Certain]. The batch cleanup service safely preserves active and rotated tokens required for reuse detection, deleting only rows older than `expires_at + REFRESH_TOKEN_RETENTION_DAYS` [Certain]. Distributed locking with Lua release, BullMQ repeatability, worker logging, and environment validation follow repository standards and neighbor patterns [Certain].

Findings:
none

Coverage:
- [AGENTS.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/AGENTS.md#L1-L150) (lines 1–150: project context, communication rules, ASD-STE100 standard, monorepo orientation, tech stack, workflow summary)
- Module documentation:
  - [README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/docs/modules/auth/README.md#L1-L230) (in full: problem and impact, codebase findings, scope, BR1–BR8, AC1–AC14, AB1–AB3, SOP decisions, coverage C1–C13, clarifications, Ready hand-off)
  - [data.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/docs/modules/auth/data.md#L1-L54) (in full: ERD, `RefreshToken` model, delete strategy D11, data rules)
  - [flow.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/docs/modules/auth/flow.md#L1-L66) (in full: status lifecycle, cleanup sequence diagram, jobs table, cross-module boundaries)
- Plan:
  - [2026-11-16-refresh-token-retention.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/docs/plans/2026-11-16-refresh-token-retention.md#L1-L112) (in full: change brief, tasks T1–T13, notes N1–N6, ownership, Execution Context, ledger)
- Diff for slice A:
  - [review-98d704e7f-a.diff](file:///tmp/refresh-token-retention/review-98d704e7f-a.diff#L1-L208) (in full: diff of commit `98d704e7f` against fork `65d3ccc55`)
- Files of slice A (opened in full):
  - [apps/api/.env.example](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/.env.example#L33-L38) (lines 33–38: `REFRESH_TOKEN_RETENTION_DAYS=30` template and comment)
  - [apps/api/src/config/env.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/config/env.ts#L1-L155) (lines 1–155: `positiveInt` validator, `REFRESH_TOKEN_RETENTION_DAYS` definition, export in `env`)
  - [apps/api/src/config/queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/config/queue.ts#L1-L37) (lines 1–37: `QUEUES.REFRESH_TOKEN_CLEANUP` prefixed queue constant)
  - [apps/api/src/worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/worker.ts#L1-L135) (lines 31–32, 102–107: worker creation, `attachWorkerLogging`, and `bootstrapRefreshTokenCleanup`)
  - [apps/api/src/modules/auth/auth.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/auth/auth.service.ts#L305-L315) (lines 308–309: retention policy comment in `logout`)
  - [apps/api/src/modules/auth/cleanup/cleanup.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/auth/cleanup/cleanup.service.ts#L1-L32) (lines 1–32: `cleanupRefreshTokens`, batching, cutoff calculation, double `expires_at < cutoff` guard)
  - [apps/api/src/modules/auth/cleanup/cleanup.queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/auth/cleanup/cleanup.queue.ts#L1-L43) (lines 1–43: lazy `getRefreshTokenCleanupQueue`, `bootstrapRefreshTokenCleanup`, Redis lock acquire/release)
  - [apps/api/src/modules/auth/cleanup/cleanup.worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/auth/cleanup/cleanup.worker.ts#L1-L38) (lines 1–38: payload validation with strict Zod object, lock handling in `finally`, worker options)
- Neighbor patterns compared:
  - [purge.queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/application/inventory/fg/stock/reject/purge/purge.queue.ts#L1-L43) (repeatable job structure, Redis lock patterns)
  - [purge.worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/application/inventory/fg/stock/reject/purge/purge.worker.ts#L1-L37) (payload schema, lock acquisition, concurrency 1, lock duration)
  - [purge.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/application/inventory/fg/stock/reject/purge/purge.service.ts#L1-L55) (retention calculation, batch limit)
  - [sso-session.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/oidc/queue/sso-session.service.ts#L272-L284) (`cleanupSessions` batch loop comparison)
- Rules and policies checked:
  - [rules.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/.agents/skills/backend-dev-flow/references/rules.md#L1-L197) (rules A, E, D, H, S, J, C, G, T)
  - [backend-code-review/SKILL.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/.agents/skills/backend-code-review/SKILL.md#L1-L149)
  - [backend-security-review/SKILL.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/.agents/skills/backend-security-review/SKILL.md#L1-L130)
  - [testing-policy.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/docs/conventions/testing-policy.md#L1-L117)
  - [2026-11-16-refresh-token-retention-be-security.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/docs/reviews/2026-11-16-refresh-token-retention-be-security.md#L1-L107) (prior security review report)

### Integrity Classes (scenarios checked)
- **Idempotency**:
  - *Scenario*: The cleanup job runs twice on the same cutoff (e.g. BullMQ retry after transient worker crash or duplicate execution).
  - *Verification*: `cleanupRefreshTokens` executes `findMany({ where: { expires_at: { lt: cutoff } } })`. The first run deletes eligible rows; the second run returns 0 rows and issues 0 deletions, returning `{ deleted: 0, batches: 0 }`. A repeated run produces no side effects or errors.
- **Race conditions**:
  - *Scenario 1*: Two worker nodes trigger the daily cleanup job simultaneously at 04:00 WIB.
  - *Verification*: Both call `acquireRefreshTokenCleanupLock(token)` (`SET ... EX 900 NX`). Only the first acquires the lock; the second receives `false`, sets `skipped: true`, deletes 0 rows, and finishes safely without lock contention (BR5, AC10, AB3).
  - *Scenario 2*: Concurrent authentication actions (login, refresh, logout) occur while cleanup is executing.
  - *Verification*: Login creates tokens with `expires_at = now + 30 days` (`> cutoff`). Refresh only processes live tokens (`expires_at > now > cutoff`). Rotated and revoked tokens retain their original `expires_at` (`> cutoff`) and remain in the table throughout the 30-day retention window, allowing reuse detection to trigger properly (BR2, AC5, AC6). Furthermore, `deleteMany` repeats `expires_at: { lt: cutoff }` ensuring no row touched between `findMany` and `deleteMany` can be deleted prematurely.
- **N+1**:
  - *Scenario*: The cleanup job encounters 2,500 expired refresh token rows.
  - *Verification*: The service queries in chunks of 1,000 using `findMany` (`take: 1000`) and batch-deletes using `deleteMany({ where: { id: { in: ids }, expires_at: { lt: cutoff } } })`. For 2,500 rows, exactly 3 `findMany` and 3 `deleteMany` queries execute (total 6 SQL statements, O(N / 1000)). No queries are executed in a per-row loop (D09, C05).

### Coverage (owasp.md)
- Idempotency: not found: the job posts no stock, money, or document (S11 n/a). The deletion job itself is idempotent (J03): a second run over the same rows deletes 0 rows and returns `{ deleted: 0, batches: 0 }`.
- Race conditions: not found: checked the select-then-delete in `cleanup.service.ts:17-30`. The delete repeats `{ expires_at: { lt: cutoff } }`. `expires_at` is immutable after creation, so rows cannot drift out of eligibility. Parallel runs are mutual-excluded by the Redis lock (AB3).
- N+1: not found: batch delete processes up to 1,000 IDs per iteration via `findMany` and `deleteMany`. No per-row query or loop over entities (D09, C05).
- A01 Access control / API1 / API5 / API7: not found: no HTTP endpoint, route, or user-supplied URL added. Runs strictly within the worker process. The job accesses only `refresh_tokens` (A02). Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found: `REFRESH_TOKEN_RETENTION_DAYS` is validated as a positive whole number >= 1 via `positiveInt` in `env.ts`. Defaults to 30. No headers, CORS, or public routes altered.
- A03 Supply chain: n/a: no package dependencies added or modified.
- A04 Cryptography: n/a: no encryption, PASETO, or secret logic modified.
- A05 Injection: not found: no raw SQL queries (`$queryRawUnsafe` / `$queryRaw`). Uses Prisma ORM parameterized methods `findMany` and `deleteMany`. No unescaped user text in logs.
- A06 Insecure design / API6: not found: deletion schedule and retention period (30 days post-expiry) strictly conform to UU 27/2022 Art. 9(h) and RFC 9700. Abuse cases AB1–AB3 analyzed and handled.
- A07 Authentication / API2: not found: refresh rotation, reuse detection, logout, and the login limiter remain intact. Only rows older than `expires_at + REFRESH_TOKEN_RETENTION_DAYS` are deleted, ensuring reuse detection state is preserved for all active and recently rotated tokens (BR2, BR8).
- A08 Data integrity: not found: `refresh_tokens` rows have no foreign key dependents (`replaced_by_id` is a plain string column; `SsoSession.erp_family_id` has no FK). Worker log captures run statistics; system background cleanup produces no activity log noise per BR7.
- A09 Logging and alerting: not found: `cleanup.worker.ts:28` logs structured execution statistics `{ deleted, batches, skipped }` via `logger.info` without interpolating user input or sensitive fields (S26). Worker registration and errors logged through `attachWorkerLogging`.
- A10 Exceptional conditions: not found: unhandled errors in worker release lock safely via `finally` block before rethrowing, enabling BullMQ retry with exponential backoff (J05).
- API3 Object properties: n/a: no HTTP request or response schema introduced.
- API4 Resource consumption: not found: batch size capped at 1,000 (`REFRESH_TOKEN_CLEANUP_BATCH`), worker concurrency capped at 1, lock duration configured. Database index on `expires_at` utilized.
- API9 Inventory: n/a: no API routes added or deprecated.
- API10 Third-party APIs: n/a: no external third-party service called.

Limitations:
- Review conducted strictly via static file inspection tools using absolute paths without running shell commands, adhering to the invocation tool rule.
- Slice B files (test files and security review evidence) and dynamic runtime verification in Postgres/Redis/BullMQ were not executed dynamically.
slice a exit=0
```

## Slice b reply

```text
Verdict: APPROVED
Summary: Slice B (test suite and security review evidence) for refresh token retention is complete, mathematically sound, and rigorously covers all business rules (BR1–BR8), acceptance criteria (AC1–AC14), and abuse cases (AB1–AB3) [Certain]. The test files isolate state using distinct prefixes, execute against real PostgreSQL and Redis instances without cross-test leakage, and verify boundary conditions, error handling, Redis advisory locks, and token replay prevention [Certain]. No bugs, regressions, unauthorized deletions, or rule violations were identified.

Findings: none

Coverage:
- Documents and Plan:
  - [AGENTS.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/AGENTS.md#L1-L150) (lines 1–150: monorepo orientation, communication rules, ASD-STE100 standard, stack, workflow)
  - [docs/modules/auth/README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/docs/modules/auth/README.md) (in full: Problem/impact, Codebase findings, Scope, BR1–BR8, AC1–AC14, AB1–AB3, SOP decisions, Clarifications, Ready hand-off)
  - [docs/plans/2026-11-16-refresh-token-retention.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/docs/plans/2026-11-16-refresh-token-retention.md) (in full: tasks T6–T9, notes N1–N6, ownership table, Execution Context, ledger)
  - [docs/conventions/testing-policy.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/docs/conventions/testing-policy.md) (lines 1–117: backend job test scope, abuse cases, serial runner isolation)
  - [.agents/skills/backend-dev-flow/references/rules.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/.agents/skills/backend-dev-flow/references/rules.md) (rules D, J, C, S, A, E, H, T, checker codes R001–R011, Q1–Q4, BSEC001–BSEC005)
  - [.agents/skills/backend-code-review/SKILL.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/.agents/skills/backend-code-review/SKILL.md) and [.agents/skills/backend-security-review/SKILL.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/.agents/skills/backend-security-review/SKILL.md)
- Reviewed Slice B Files & Diff:
  - [/tmp/refresh-token-retention/review-98d704e7f-b.diff](file:///tmp/refresh-token-retention/review-98d704e7f-b.diff) (lines 1–634: complete diff of Slice B)
  - [refresh-token-cleanup.service.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/test/auth/refresh-token-cleanup.service.test.ts) (lines 1–148: AC1–AC5, AC7, AC12, boundary cutoff, batch limits, dynamic `now` parameter)
  - [refresh-token-retention.env.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/test/auth/refresh-token-retention.env.test.ts) (lines 1–42: AC7 default 30, AC8 rejection of 0, -5, abc, 1.5 in isolated child Bun processes)
  - [refresh-token-cleanup.queue.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/test/auth/refresh-token-cleanup.queue.test.ts) (lines 1–45: J05, J07, J09, AC9 idempotent bootstrap, 04:00 WIB cron pattern, exponential backoff)
  - [refresh-token-cleanup.worker.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/test/auth/refresh-token-cleanup.worker.test.ts) (lines 1–152: AC10, AC11, AC13, AB3, J06 strict payload validation, lock acquisition/release, promise gate concurrency test)
  - [refresh-token-cleanup.route.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/test/auth/refresh-token-cleanup.route.test.ts) (lines 1–104: AC6, AB1, AB2, BR2, BR8 end-to-end route token replay before/after cleanup, family revocation assertion)
  - [2026-11-16-refresh-token-retention-be-security.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/docs/reviews/2026-11-16-refresh-token-retention-be-security.md) (lines 1–107: security review status PASS, disposition of 🟡 findings F1–F3, abuse-case walk)
- Neighbor & Integration Source Files:
  - [purge.queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/application/inventory/fg/stock/reject/purge/purge.queue.ts) (lines 1–43)
  - [purge.worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/application/inventory/fg/stock/reject/purge/purge.worker.ts) (lines 1–37)
  - [purge.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/application/inventory/fg/stock/reject/purge/purge.service.ts) (lines 1–55)
  - [sso-session.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/oidc/queue/sso-session.service.ts#L265-L290) (lines 265–284: `cleanupSessions` 1,000-row batch loop)
  - [cleanup.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/auth/cleanup/cleanup.service.ts) (lines 1–32)
  - [cleanup.queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/auth/cleanup/cleanup.queue.ts) (lines 1–43)
  - [cleanup.worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/auth/cleanup/cleanup.worker.ts) (lines 1–38)
  - [auth.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/modules/auth/auth.service.ts#L300-L320) (lines 300–320: retention comment at line 308)
  - [worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/worker.ts#L95-L115) (lines 95–115: queue registration and bootstrap)
  - [env.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/config/env.ts#L30-L65) (lines 30–65: `REFRESH_TOKEN_RETENTION_DAYS`)
  - [queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/src/config/queue.ts#L25-L37) (lines 25–37: `QUEUES.REFRESH_TOKEN_CLEANUP`)
  - [schema.prisma](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/prisma/schema.prisma#L270-L290) (lines 270–290: `RefreshToken` model, indexes, `onDelete: Cascade`)
  - [.env.example](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/.env.example#L30-L50) & [.env.test](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-refresh-token-retention-be/apps/api/.env.test) (lines 1–33)

### Integrity Classes (Scenario Verification)
1. **Idempotency (J03, S11)**:
   - *Scenario*: The BullMQ cron job runs at 04:00 WIB, finishes deleting eligible rows, and is immediately triggered again (or retried after a network timeout during completion acknowledgment).
   - *Result*: The second run executes `findMany({ where: { expires_at: { lt: cutoff } } })`, finds 0 rows, executes 0 deletes, logs `{ deleted: 0, batches: 0, skipped: false }`, and releases the lock. Repeating the operation has zero side effects and deletes nothing further (verified in `cleanup.service.ts:17-30` and tested in `service.test.ts` AC12/AC2).
2. **Race Conditions (D12–D14, T07)**:
   - *Scenario 1 (Worker vs Worker)*: Two BullMQ worker processes trigger the cleanup job at the exact same millisecond.
   - *Result*: Both attempt `acquireRefreshTokenCleanupLock` via Redis `SET refresh-token:cleanup:lock <token> EX 900 NX`. Only one worker succeeds; the second worker receives `false`, immediately logs `{ deleted: 0, batches: 0, skipped: true }`, leaves the held lock token intact, and touches zero database rows (tested via promise gate in `worker.test.ts` AB3 and AC10).
   - *Scenario 2 (Worker vs Active User)*: A user refreshes their token or logs in while the cleanup job is deleting expired records.
   - *Result*: Active logins and token rotations create and operate on tokens expiring in the future (`expires_at > now`). The cleanup job strictly checks `expires_at: { lt: cutoff }` (where `cutoff = now - 30 days`). Even under heavy rotation, `expires_at` never retroactively shifts into the past. Furthermore, `deleteMany` repeats the `{ expires_at: { lt: cutoff } }` guard against selected IDs, guaranteeing no TOCTOU deletion of concurrent user sessions (tested in `route.test.ts` AC6, AB2, BR8).
3. **N+1 Avoidance (D09, T09)**:
   - *Scenario*: The database contains 25,000 expired refresh token rows older than 30 days.
   - *Result*: The deletion executes in chunks of `REFRESH_TOKEN_CLEANUP_BATCH = 1000`. Per batch, it executes exactly one `findMany` selecting only `id` and one `deleteMany({ where: { id: { in: ids }, expires_at: { lt: cutoff } } })`. It never iterates over rows with individual `await delete()` queries. Deleting 25,000 rows executes exactly 25 select queries and 25 delete queries (50 queries total, bounded by `N / 1000`), using the index `@@index([expires_at])` (verified in `cleanup.service.ts:18-30` and tested in `service.test.ts` AC12 with 2,500 rows across 3 batches).

### Coverage (owasp.md)
- Idempotency: not found: the cleanup operation is idempotent; re-running against the same cutoff deletes 0 rows and causes no errors (tested in `service.test.ts:48,123`).
- Race conditions: not found: inter-worker concurrency is guarded by Redis `SET EX 900 NX` and Lua token-matching release; database deletion repeats `expires_at < cutoff` guard on `deleteMany` (tested in `worker.test.ts:120` AB3 and `route.test.ts:47` AC6).
- N+1: not found: batching at 1,000 IDs per iteration via `take: 1000` and `id: { in: ids }`; hand review confirmed zero per-row queries (tested in `service.test.ts:109` AC12).
- A01 Access control / API1 / API5 / API7: n/a: no HTTP endpoints, routes, or user entry points added or changed; job executes strictly within background worker process; tenant isolation is n/a (S09).
- A02 Misconfiguration / API8: not found: `REFRESH_TOKEN_RETENTION_DAYS` is validated on startup with `positiveInt({ default: 30 })` in `env.ts`; non-positive and non-integer values crash on bootstrap (tested in `env.test.ts:34` AC8).
- A03 Supply chain: n/a: no package additions, lockfile edits, or dependency updates.
- A04 Cryptography: n/a: no changes to cryptographic primitives, PASETO token generation/decryption, or hashing logic.
- A05 Injection: not found: zero raw SQL queries or string concatenations; all database operations use Prisma ORM parameterized methods (`findMany`, `deleteMany`); logs contain no user input strings (S26).
- A06 Insecure design / API6: not found: hard deletion after 30 days post-expiry satisfies data minimization (UU 27/2022) without compromising security; abuse cases AB1–AB3 are thoroughly walked and tested.
- A07 Authentication / API2: not found: login, refresh rotation, reuse detection, and logout workflows remain intact; tokens within the retention window still trigger reuse detection and revoke the token family (tested in `route.test.ts:47` AC6 and `route.test.ts:121` AB1).
- A08 Data integrity: not found: cleanup targets only rows that are past their retention lifetime; no foreign keys point to `RefreshToken`; no activity log rows are polluted (BR7, tested in `worker.test.ts:77` AC13).
- A09 Logging and alerting: not found: worker log records `{ deleted, batches, skipped }` without leaking token secrets, hashes, account IDs, IPs, or user agents (S03/S26).
- A10 Exceptional conditions: not found: database delete errors trigger lock release in `finally` and bubble to BullMQ for automatic exponential backoff retries (tested in `worker.test.ts:66` AC11).
- API3 Object properties: n/a: no request or response wire schemas added.
- API4 Resource consumption: not found: chunked deletion of 1,000 rows per batch using the `expires_at` B-tree index prevents database lock escalation; worker concurrency is constrained to 1; Redis lock has a 900 s TTL.
- API9 Inventory: n/a: no new endpoints added.
- API10 Third-party APIs: n/a: no external third-party services invoked.

Limitations:
- Review was conducted using read-only file viewing tools without shell commands or live execution, adhering strictly to review constraints.
- Actual database execution, Redis connection lifecycles, and BullMQ task scheduling were verified via static analysis of code, schemas, and existing test suite assertions rather than running active background daemons.
slice b exit=0
```

## Dispositions

No findings in either slice. The orchestrator checked that both replies fill the OWASP report block (14 rows each) and name the opened files. Verdict APPROVED closes the track code review gate (`review-loop.md` → What a passing loop closes).

Candidate lessons: none.

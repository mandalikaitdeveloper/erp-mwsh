# Security Review — auth credential hardening, track be (T7–T12)

Plan: `docs/plans/2026-11-24-auth-credential-hardening.md`, track `be`.
Branch: `bugfix/auth-credential-hardening-be`. Reviewed commits: `8fc6f85fa` (T7) → `1faa29905` (T12).

Scope: apps/api (lib/logger.ts, app.ts, lib/account-session-lock.ts, lib/auth-revocation.ts (deleted),
lib/sso-access.ts (new), lib/rbac/locks.ts, middleware/auth.ts, middleware/active.ts,
modules/application/me/me.service.ts, modules/application/me/sso/sso.service.ts,
modules/application/user/user.service.ts, modules/application/rbac/account/account.service.ts,
modules/application/rbac/role/role.service.ts, modules/auth/auth.service.ts,
modules/oidc/logout/logout.service.ts, modules/oidc/token/token.service.ts,
modules/oidc/token/token.controller.ts, modules/oidc/queue/sso-session.service.ts,
modules/oidc/queue/sso-reconcile.worker.ts (new), queues/sso-session.queue.ts, config/queue.ts, worker.ts)

Skill: backend-security-review

Routes reviewed: 0 changed files under `*.route.ts`. The routes that call the changed code were read
instead: `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`,
`POST /api/oidc/token`, `GET /api/oidc/authorize`, `POST /api/oidc/logout`,
`PATCH /api/app/me/password`, `POST /api/app/users/:id/reset-password`,
`PATCH /api/app/users/:id/role`, `PATCH /api/app/users/:id/status`,
`PATCH /api/app/rbac/accounts/:id/role`, `PATCH /api/app/rbac/roles/:id/permissions`,
`GET /api/app/me/sso/apps`, `POST /api/app/me/sso/authorize`.

Findings: none at 🔴. Two 🟡 observations, both accepted and FIXED in `45a3d715f`
(`fix(auth): security checkpoint fixes S1 S2`):
1. `apps/api/src/modules/oidc/queue/sso-reconcile.worker.ts:9` — the Redis run lock `sso:reconcile:lock`
   expired after 120 s while the run never renewed it. A run that lasted longer than 120 s (10 batches of
   1,000 sessions plus the enqueue chunks, on a slow Redis) lost the lock, and a second run could start
   beside it. The work is idempotent (the `ended_at IS NULL` guard, the `sid` job id) and each process
   keeps `concurrency: 1`, so a second run cost duplicate queries, not a wrong state (J07, S22).
2. `apps/api/src/middleware/auth.ts:97` — `iat` reached the statement as `${issuedAt ?? null}::timestamptz`.
   A claim that was not a timestamp made Postgres raise 22007, which `errorHandler` rendered as 500
   instead of 401. Only this issuer mints a token (PASETO v3.local), and it writes `iat` from a `Date`,
   so the path needed a forged token that already passed the MAC (A10, E01).

Remediation: 45a3d715f, test-first, RED recorded before each fix
(`/tmp/auth-credential-hardening/s1-red.log`, `s2-red.log`; missing exports), GREEN after
(`s1-green.log` 17 pass, `s2-green.log` 4 pass):
1. **S1 — renewal, not a longer TTL** (under 20 lines, so the renewal option of the plan). The worker now
   exports `SSO_RECONCILE_LOCK_TTL_SECONDS`, `SSO_RECONCILE_LOCK_RENEW_MS` (TTL / 2) and
   `renewSsoReconcileLock(token)`, a Lua compare-and-set on this run's token (`pexpire`, only when the value
   matches). `processSsoReconcileJob` arms `setInterval` at half the TTL, clears it in the inner `finally`,
   and releases the lock after the clear, so the timer never fires on a released lock. A failed renewal is
   swallowed: the run still holds the lock unless the TTL ran out, and the next run is idempotent.
   Two tests: the renewal restores the TTL of this run's token from 1 s to the full TTL and refuses another
   run's token (compare-and-set); and a real run arms the interval with `SSO_RECONCILE_LOCK_RENEW_MS`
   (`<` the TTL) and clears it, with the lock gone afterwards.
2. **S2 — parse in TypeScript before the statement.** `middleware/auth.ts` now exports
   `parseIssuedAt(iat)`: `undefined` → `null` (the BR4 "no iat" meaning, issued at the epoch), a value that
   `Date.parse` cannot read → `UnauthorizedError("Invalid or expired access token")`, and a valid value →
   the same instant as an ISO string, which is the only thing the statement receives.
   `V3.encrypt` always rewrites `iat` from its own clock (`/tmp/auth-credential-hardening/iat-probe.ts`
   shows a supplied `iat: "not-a-date"` comes back as a real time), so a token with a bad `iat` cannot be
   minted through `encryptAccess` or `V3.encrypt`; the helper carries the 401 evidence, and a route test on
   `/me` behind `authenticate` proves the happy path still answers 200 with the token this issuer writes.
   The 22007 the guard prevents was reproduced against the test database
   (`/tmp/auth-credential-hardening/iat-sql-probe2.ts`): `originalCode: "22007"`,
   `invalid input syntax for type timestamp with time zone: "not-a-date"`.

Re-review: `bun run check:security -- --base 4e96687572f8bd873c463d290d4a493fe2db9ca2 --head HEAD`
printed `security-quality: PASS (50 changed files, 1 security scope(s))` before these fixes; per the fix
spec the orchestrator runs that scan after `45a3d715f` and records it. After the fixes:
`NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` exit 0,
`bun run --cwd apps/api check:conventions` `0 error, 0 warn`, and
`bun run --cwd apps/api test src/test/auth/ src/test/oidc/ src/test/me/ src/test/user/ src/test/rbac/ src/test/middleware/ src/test/lib/logger.test.ts`
exit 0 with `1069 pass, 0 fail, 61 files`. Manual re-check after the T12 amend: no
`$queryRawUnsafe`/`$executeRawUnsafe` in the touched production files, `Prisma.join` produces
parameter placeholders (`WHERE sid IN ($1,$2)`), and every new statement binds its values.

Code review r1 follow-up (`436a16f5a`, `fix(sso): code review r1 fixes for the reconciler`): three
findings of slice C are fixed test-first, RED recorded in
`/tmp/auth-credential-hardening/f1f2f3-red-2.log` (7 fail, 17 pass) and GREEN in
`/tmp/auth-credential-hardening/f1f2f3-green-3.log` (26 pass, 0 fail).
1. **F1 (medium) — the bounded run is now tested.** `reconcileSsoSessions` takes an optional
   `batchSize` (production calls it with no options and keeps `RECONCILE_BATCH`). The test inserts
   `RECONCILE_MAX_BATCHES + 1` qualifying rows in one tagged `INSERT ... generate_series` statement,
   lowers only the batch size to 1, and proves the first run ends exactly `RECONCILE_MAX_BATCHES`
   (10) with 1 row still open, and the second run ends the last row. A second assertion pins the
   production bound at `RECONCILE_BATCH` 1,000 and `RECONCILE_MAX_BATCHES` 10.
2. **F2 (low) — a run stops when it loses the lock.** The renewal timer is gone; the pass calls the
   worker's `renewSsoReconcileLock` before every batch (`keepLock`), so the TTL is refreshed at each
   batch boundary and the ownership check happens at the same moment. A false answer or a throw stops
   the pass before the next batch and skips the redelivery phase. The release is now
   `releaseSsoReconcileLock`, a compare-and-delete, and a test proves it leaves another run's lock in
   place. Tests: gate false at the start (0 ended), gate false after the second batch (2 ended, 3
   open, the next run finishes), gate throwing (0 ended), a renewal that answers false in the worker
   (0 ended), and the release compare-and-delete.
3. **F3 (low) — the run writes one info line.** `processSsoReconcileJob` logs
   `SSO session reconcile ended` with `{ ended, redelivered }`, and a skipped run logs
   `SSO session reconcile skipped: another run holds the lock`, which matches
   `docs/modules/sso/flow.md` ("ended n (worker log)"). The two claims below that mentioned
   `attachWorkerLogging` and a renewal timer now state this behavior.

Code review r2 follow-up (`6f8ed68be`): F4 (low) — the redelivery phase takes the same keep-lock gate before its statement and before every enqueue chunk, and a failing gate stops that phase and reports only the work already done, so a run that lost the lock queues nothing for the next holder. RED `/tmp/auth-credential-hardening/f4-red.log` (2 fail, 26 pass), GREEN `/tmp/auth-credential-hardening/f4-green.log` (28 pass).

Status: PASS

## What was checked

### Authorization (S01, S05, S20)
- No route file changed, so no `requirePerm` gate moved. The audit and business changes sit below the
  route: `authenticate`, `requireActive`, the services, and the workers.
- `authenticate` still reads the actor from the verified PASETO claims only (`claims.act.sub` for an
  act-as token, else `claims.sub`); no identity, status, or role comes from a path, header, or body (S10).
- `requireActive` uses the status that `authenticate` read in the same request, and falls back to its own
  read for an act-as target. Any status other than `ACTIVE` is 403 (unchanged behavior).
- The code exchange keeps its client authentication (integration secret hash) and adds the access check
  inside the session transaction, so the check and the insert cannot be separated by a Jabatan save.

### SQL (D04, D05, D09, BSEC003)
- Every new statement is a tagged template or `Prisma.sql`. `Prisma.join(sids)` is the only list
  expansion and it binds values (`$1,$2`), verified with a probe on the test database.
- `take` on the two reconciler statements is the module constant `RECONCILE_BATCH`; no caller value
  reaches it. `make_interval(secs => …)` takes the constant `REDELIVERY_DELAY_MS / 1_000`.
- No `await` in a loop over rows. The reconciler loops over at most 10 bounded batches, and each
  enqueue loop iterates `ENQUEUE_CHUNK`-sized slices with `Promise.all`.

### Input, data exposure, configuration (H02–H04, E04, S03, S04, S06, S07)
- No new HTTP body, query, or param; the shared schemas are unchanged by this track.
- New responses: none. The refusal path answers the existing OAuth error shape with fixed text
  (`invalid_grant`, `"The account has no access to this application"`); no Prisma text, path, or stack.
- New log sites: `SSO ditolak: ${client.code}, alasan no_access, ip ${ip}`. `client.code` is
  `INTEGRATION_CLIENT_CODE_REGEX` (`^[a-z0-9_]+$`, max 40) and `ip` is the socket address, so no
  control character reaches the activity row (L139, S26). The request log drops the body of
  `/api/auth/*`, `/api/oidc/*`, `PATCH /api/app/me/password`, and
  `POST /api/app/users/:id/reset-password`; `c.req.path` carries no query string, so a trailing
  `?…` cannot dodge the pattern. The OIDC query scrubber for `id_token_hint` is unchanged.
- The logger redaction widened from a prefix regex to a word match (`_`, `-`, and camel case split).
  Checked for a regression: `api_key`, `refreshToken`, `hashed_password`, `secretHash` still redact;
  `author` stays visible as AC5 requires. No new environment variable, no CORS or header change, no
  dependency.

### Jobs and integrations (J04, J06, C04, BSEC005)
- `processSsoReconcileJob` parses `job.data` with `SsoReconcilePayloadSchema` (`z.strictObject({})`)
  before any work. The repeatable payload carries no data.
- The run lock is `SET NX` with a per-run token and a TTL, renewed before every batch by a
  compare-and-set on that token while the run works (`45a3d715f`, mechanism changed by the code
  review r1 follow-up `436a16f5a`), and released in `finally` through a compare-and-delete script. A
  run cannot release or extend another run's lock, and a renewal that answers false or throws stops
  the pass before its next batch.
- The outbound back-channel logout keeps its host allowlist, private-address block, 5 s timeout, and
  `UnrecoverableError` on a permanent refusal; it still runs outside any transaction.
- The queue handle factory now replaces a closing or closed singleton, so a shutdown hook or a test
  teardown cannot leave a caller with a dead socket.

### Fraud and integrity (S10–S19, D12–D14, L167, L168)
- Every revocation time is now written by the database inside the revoking transaction, under the
  account lock, and read back as epoch milliseconds. A client cannot set it, and no clock skew between
  the app and Postgres can order a token after its own revocation.
- The token `iat` is `GREATEST(clock_timestamp(), sessions_revoked_at + 1 ms)` read under the same
  lock, so a login or refresh that commits after a revocation always issues a later token (L168).
- Lock order holds everywhere: `lockAccountSessions` first, then `RBAC_GRANT`
  (`UPDATE roles … sso_revoked_at` takes the exclusive lock first; the exchange takes the shared one
  second).
- The end of an SSO session is one conditional `UPDATE … WHERE ended_at IS NULL RETURNING sid`, so a
  parallel end cannot double-count or double-deliver (AB9); the `sid` job id makes the delivery
  idempotent.
- No posted record, money, or stock path is touched. No idempotency key is required: no new POST
  creates a business effect that a retry would duplicate.

### Coverage (owasp.md)
- Idempotency: not found — checked every changed write. The reconciler and `endSessions` are idempotent
  by the `ended_at IS NULL` guard and the `sid` job id; no new money, stock, or document POST exists,
  so no `idempotency_key` applies (S11).
- Race conditions: not found — checked with the T10 lock-order tests (`rbac` exclusive then account,
  `RBAC_GRANT` shared then account), the T12 AC13 parallel-run test, and the T8/T9 revocation-ordering
  tests (`auth.revocation-time.test.ts`, `auth.access-revocation.test.ts`).
- N+1: not found — checked every new query. The reconciler runs ≤10 statements plus one redelivery
  statement per run; the enqueue loops are bounded chunks; `endSatelliteSessionsOfRole` reads the
  accounts once.
- A01 Access control / API1 / API5 / API7: not found — no route changed, so no gate moved; the access
  rule moved into `lib/sso-access.ts` and is called by the authorize step, the app list, and the
  exchange from one place. No user-supplied URL; the outbound logout keeps its allowlist (S21). Tenant
  isolation: n/a (S09).
- A02 Misconfiguration / API8: not found — no new body limit needed (no new body), CORS and
  `secureHeaders` untouched, no debug or documentation route added, public routes stay `/health` and
  `modules/auth/`.
- A03 Supply chain: not found — no dependency added; `bun audit` not required for this diff.
- A04 Cryptography: not found — PASETO v3.local and argon2id unchanged; integration secrets stay
  hashed; no new secret in code, test, or fixture.
- A05 Injection: not found — the only new SQL is tagged templates and `Prisma.join`, proven to bind;
  the new activity text uses a slug and a socket address, so no control character reaches a log.
- A06 Insecure design / API6: not found — the access rule is re-checked at the moment of the exchange,
  not only at the authorize step (AB3), and the refusal is one activity row. Rate limits on login,
  refresh, token, authorize, and logout are unchanged.
- A07 Authentication / API2: not found — revocation now reads Postgres only, so no Redis failure keeps
  a revoked token alive; the family check is stronger than the removed Redis entry (an all-expired
  family now ends the access token too). Login and refresh keep their rate limits and their equal
  response for an unknown account.
- A08 Data integrity: not found — every revocation site writes its time in the same transaction as the
  revocation, so the state and its time cannot disagree. Gap carried from the ADR: no outbox, so a job
  after a commit can be lost (J02); BR6b and BR6c are the compensating control, and T12 implements it.
- A09 Logging and alerting: not found — credential bodies now leave the request log entirely (BR1), the
  key redaction is broader (BR2), and the reconciler writes one info line per run with its `ended` and
  `redelivered` counts, plus a skip line when another run holds the lock (`436a16f5a`).
  Alerting on 5xx and auth failures still has no rule; unchanged by this diff.
- A10 Exceptional conditions: not found — every service error is an `AppError` subclass or an
  `OAuthError`; the refusal row is written by the controller, not the service (R002). `parseIssuedAt`
  now turns a claim Postgres cannot read into 401 (`45a3d715f`). A database outage still fails closed
  with a 500 where a Redis outage used to give 503; the token is still refused.
- API3 Object properties: not found — no response DTO changed; `me/sso` keeps `ResponseSsoAppDTO` with
  `code`, `name`, `sso_launch_url` only.
- API4 Resource consumption: not found — the reconciler is bounded at 10 × 1,000 ends and 1,000
  redeliveries per run, chunked at `ENQUEUE_CHUNK` Redis calls; it runs in the worker, not on a request
  path, so the 60 s Hono timeout is unaffected. Gap: no database `statement_timeout` (S22) — the cause
  statement has a `LIMIT` and `ORDER BY s.created_at, s.sid`; measured below.
- API9 Inventory: not found — no integration route added; `docs/integration/openapi.v1.json` unchanged.
- API10 Third-party APIs: not found — the only third-party call is the existing back-channel logout;
  no new response is consumed.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /api/auth/login | ok — id and password from the schema only (S10) | ok — one refresh row per login, `iat` from the locked read | n/a — public | n/a | n/a | n/a | n/a |
| POST /api/auth/refresh | ok — `jti` and `fid` from the signed token | ok — rotation under the account lock, reuse detection revokes the family | ok — a revoked or expired family is 401 | n/a | n/a | n/a | n/a |
| POST /api/oidc/token | ok — client secret from Basic auth, code from the body | ok — the code is consumed (`used` key) before the exchange | ok — refused with `invalid_grant` and one `no_access` row (BR8) | ok — the family must belong to the code subject | n/a | n/a | n/a |
| PATCH /api/app/me/password | ok — the old password is verified, the new one hashed | ok — a second call fails the old-password check | ok — owner only (`me`) | n/a | n/a | n/a | n/a |
| POST /api/app/users/:id/reset-password | ok — `user:update` from the route, actor from the token | ok — the second call re-revokes under the lock | ok — 403 without `user:update` (existing test) | ok — `recheckManageableLocked` | n/a | n/a | n/a |
| PATCH /api/app/rbac/roles/:id/permissions | ok — keys validated against the catalog | ok — `GREATEST(sso_revoked_at, clock_timestamp())` is monotonic | ok — 403 without the key (existing test) | n/a | n/a | n/a | n/a |

## Query plan of the reconciler cause statement

Test database, 10,000 open sessions (2/3 of the accounts revoked, one family in ten all-revoked),
`EXPLAIN (ANALYZE, BUFFERS)` of `openSessionsWithCauseSql(1000)`:

```
Limit  (cost=17932.84..17935.34 rows=1000 width=24) (actual time=24.830..24.878 rows=1000.00 loops=1)
  Buffers: shared hit=27810
  ->  Sort  (cost=17932.84..17946.65 rows=5521 width=24) (actual time=24.829..24.847 rows=1000.00 loops=1)
        Sort Key: s.created_at, s.sid
        Sort Method: top-N heapsort  Memory: 189kB
        Buffers: shared hit=27810
        ->  Hash Left Join  (cost=24.86..17630.13 rows=5521 width=24) (actual time=0.089..23.854 rows=10000.00 loops=1)
              Hash Cond: (a.role_id = r.id)
              Filter: ((a.id IS NULL) OR ((a.sessions_revoked_at IS NOT NULL) AND (s.created_at <= (a.sessions_revoked_at AT TIME ZONE 'UTC'::text))) OR ((r.sso_revoked_at IS NOT NULL) AND (s.created_at <= (r.sso_revoked_at AT TIME ZONE 'UTC'::text))) OR EXISTS(SubPlan 1))
              Buffers: shared hit=27810
              ->  Hash Left Join  (cost=22.75..939.52 rows=10000 width=139) (actual time=0.084..1.553 rows=10000.00 loops=1)
                    Hash Cond: ((s.subject)::text = a.id)
                    Buffers: shared hit=808
                    ->  Seq Scan on sso_sessions s  (cost=0.00..890.00 rows=10000 width=94) ...
```

The scan reads 27,810 shared buffers in 25 ms for 10,000 open rows, and the `LIMIT 1000` stops the
sort early (top-N heapsort, 189 kB). The table is small today; `sso_sessions(ended_at)` is the index
that serves the `ended_at IS NULL` predicate once the ended rows dominate the table.

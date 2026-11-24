# Auth credential hardening — plan

Branch: `bugfix/auth-credential-hardening` · Tier: Full (escalated from Bug: migration, auth, cross-module) ·
Base: `origin/main` 4e9668757 · Mode: solo

## Discovery

### Problem and impact

A security review of `main` 4e966875 (Authentication, Authorization, SSO, API Integrations) found three defects.

| # | Severity | Problem |
|---|---|---|
| F1 | High | The request log can hold passwords and refresh tokens. A log reader can then sign in or refresh a session. |
| F2 | Medium | After a password change, password reset, role change, or suspend, an old access token can stay valid until it expires. The same failure can leave the SSO sessions of the account open. |
| F3 | Medium | An SSO code can be exchanged after the account lost the access key of that app. The ERP then creates an SSO session and signs an ID token. |

- **Who has it:** every account holder (F1, F2), the administrators who reset passwords or suspend accounts (F2),
  and the satellite apps that trust the ERP ID token (F3).
- **Outcome:** no credential value reaches the log. A revocation is durable in the database from its commit. A code exchange applies the access rule of its own moment.
- **Success signal:** the acceptance criteria below pass as automated tests. The QA black-box cases pass on the branch.
- **Non-goals:**
  - Scrubbing historical log files on the server. This is an operation task for the user (Rollout note).
  - A change to the access token format or its TTL.
  - A change to the integration API key flow. The review found no defect there.
- **Affected modules and data:** `lib/logger.ts`, `middleware/request.logger.ts`, `app.ts`, `middleware/auth.ts`,
  `middleware/active.ts`, `lib/auth-revocation.ts`, `me`, `user`, `rbac/account`, `rbac/role`, `auth`, `oidc/token`,
  `oidc/queue`, `me/sso`. Data: `accounts` (new revocation time), `sso_sessions`.

### Codebase findings

F1 — request log

- `apps/api/src/lib/logger.ts:6`: `SENSITIVE_KEY` is anchored with `^`. `current_password`, `new_password`, and
  `refreshToken` do not match, so their values are logged as is.
- `apps/api/src/middleware/request.logger.ts:31-49`: a 4xx response logs at `warn` and a 5xx response at `error`.
  The default `LOG_LEVEL` is `info` (`config/env.ts:22-25`), so refused requests are logged by default. With a
  refused JSON body, the logger re-reads the raw body (≤ 64 KB), so a request that fails validation is logged too.
- `apps/api/src/app.ts:74`: `omitBody` covers only `/api/app/purchase/tracking`. No credential path is omitted.
- Credential fields in the contract: `packages/shared/src/auth/auth.schema.ts:10` (`refreshToken`),
  `packages/shared/src/me/me.schema.ts:12-13` (`current_password`, `new_password`).
- `/api/oidc/token` takes a form body. The logger logs only a JSON body, so its `client_secret` and
  `code_verifier` do not reach the log today.

F2 — revocation after commit

- Revocation call sites (L167), each one after `prisma.$transaction`:
  `me.service.ts:77-79` (password change), `user.service.ts:232-233` (role change), `:266-267` (suspend),
  `:295-296` (password reset), `rbac/account/account.service.ts:85-87` (role assignment),
  `rbac/role/role.service.ts:46` (role edit, SSO end only). Family sites: `auth.service.ts:240,258,320,346`
  (reuse detection, logout) and `oidc/logout/logout.service.ts:100`.
- `lib/auth-revocation.ts:29-35`: the Redis write throws `ServiceUnavailableError` (503
  `SESSION_REVOKE_FAILED`) after the database commit. L210 depends on the client retrying the request. A
  process crash between the commit and the write leaves no retry.
- `queues/sso-session.queue.ts:50-55`: `enqueueEndSsoSessions` never throws. When Redis is down, the end job
  is lost and the satellite session ends only at its own expiry. This gap exists without a crash too.
- `middleware/auth.ts:79-89`: `authenticate` asks only Redis (`isAccessRevoked`). The database has no
  revocation time.
- `middleware/active.ts:10-13`: `requireActive` already reads the `accounts` row on every `/api/app` request.
- Routes that take an access token: `/api/app/*` (`app.routes.ts:21-22`, with `requireActive`) and
  `GET /api/auth/me` (`auth.route.ts:23`, `authenticate` only).
- Act-as: `requireActive` reads the target account. The Redis check uses the actor
  (`middleware/auth.ts:83`), so a durable check must use the actor too.
- `ACCESS_TOKEN_TTL_SEC` default 900 (`config/env.ts:35`). Act-as tokens last up to `ACT_AS_SESSION_MAX_MS`.
- `oidc/queue/sso-session.service.ts:211-232`: `endSessions` for an account ends the sessions with
  `created_at <= revokedAt`.

F3 — SSO code exchange

- `me/sso/sso.service.ts:84`: `authorize` checks `mayOpen` (`:27-28`, `is_system` or the client's
  `sso_access_permission` in the role keys) before it issues the code.
- `oidc/token/token.service.ts:170-183` (`createSessionOfLiveFamily`): under the account lock, it checks the
  family and `status`, not `mayOpen`. `authenticateClient` (`:81-86`) checks the client status and `sso_enabled`.
- `role.service.ts:46`: a role edit queues the end job with `revokedAt`. A session created after that
  `revokedAt` is kept (`sso-session.service.ts:214-215`). An exchange after the role edit commit therefore
  keeps its access for the ID token lifetime.
- `src/test/oidc/role-edit-exchange.race.test.ts` covers the catalog keys in `app_permissions`, not the
  access key.
- `mayOpen` lives in `me/sso/sso.service.ts`. The `oidc` module cannot import it (no cross-feature service
  import). A shared helper belongs in `src/lib/` (A08).

Practice:

- Practice: keep passwords, session identifiers, and access tokens out of logs. — OWASP Logging Cheat Sheet,
  <https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html>; OWASP ASVS 4.0.3 V7.1.1 and V7.2.1,
  <https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/en/0x15-V7-Error-Logging.md>; CWE-532.
- Practice: after a password change, including a reset, end the other active sessions across the application and
  federated login. — OWASP ASVS 4.0.3 V3.3.3,
  <https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/en/0x12-V3-Session-management.md>.
- Practice: a database write and a message to another system cannot share one transaction. Store the intent in
  the same local transaction and let a relay deliver it later (at least once). — AWS Prescriptive Guidance,
  "Transactional outbox pattern",
  <https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html>.
  The user chose a reconciler that reads the stored revocation time (the "polling publisher" variant without a
  separate table).
- Practice: the token endpoint answers `invalid_grant` when the grant is invalid, expired, or revoked. —
  RFC 6749 §5.2, <https://www.rfc-editor.org/rfc/rfc6749#section-5.2>. Token endpoint checks: RFC 9700,
  <https://www.rfc-editor.org/rfc/rfc9700>.
- Practice: decide access per session with the policy of that moment, not at an earlier step. — NIST SP 800-207
  §2.1 tenets 3 and 4, <https://csrc.nist.gov/pubs/sp/800/207/final>.

### Weak points of the request

1. The audit proposes a session version claim. A version claim changes the token format and needs a transition
   for live tokens. A revocation time on `accounts` gives the same guarantee with the existing `iat` claim
   (user Q2).
2. `GET /api/auth/me` has no `requireActive`. A check placed only in `requireActive` leaves that route open.
   Evidence: `auth.route.ts:23`.
3. The family revocations (logout, reuse detection, OIDC logout) have the same Redis-after-commit gap. The audit
   names only the account path. Evidence: `auth.service.ts:240-259`, `logout.service.ts:100` (question Q5).
4. A role edit has the same lost-end-job gap for SSO sessions (`role.service.ts:46`), and live access tokens keep
   the old `perms` claim until they expire (question Q6).
5. Once the database holds the revocation, the 503 after commit is wrong. The password is already changed, and a
   retry of the change answers "current password is incorrect" (question Q7).

### Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | The request log never holds the request body of a credential endpoint. This holds for an accepted, refused, invalid, or unauthenticated request. Credential endpoints: `/api/auth/*`, `PUT/PATCH /api/app/me/password`, `POST /api/app/users/:id/reset-password`, and `/api/oidc/*`. | Audit F1; user Q1; OWASP Logging CS |
| BR2 | A log value is replaced by `[REDACTED]` when one word of its key is `password`, `token`, `secret`, `key`, `auth`, `authorization`, `cookie`, `credential`, `hash`, `customer`, or `verifier`, in any case. The key is split into words at `_`, `-`, and a lower-to-upper case change. | User Q1; `logger.ts:6`; design 2026-11-24 (a substring match also hid `author`) |
| BR3 | A password change, password reset, role change, role assignment, and suspend write the revocation time of the account in the same database transaction as their own write. The time comes from the Postgres clock (`clock_timestamp()`), read under the account lock (L168). | User Q2; ASVS V3.3.3; DESIGN r1 F1, F2 |
| BR4 | Every route that takes an ERP access token answers 401 to a token whose `iat` is at or before the revocation time of its account. For an act-as token, the account is the actor. | User Q2; audit F2 |
| BR4b | Login and refresh take `iat` from the Postgres clock under the account lock. The value is at least 1 ms after the account's revocation time, so a token issued after a revocation is never refused, also in the same millisecond or with API host clock skew. | DESIGN r1 F1; L168 |
| BR4a | Every route that takes an ERP access token with a `fid` claim answers 401 when that family has no refresh row with `revoked_at` null and `expires_at` in the future. The rule covers logout, reuse detection, and OIDC logout. | User Q5; ASVS V3.3.1; same family rule as `sso.service.ts:76-80` |
| BR5 | The database is the only authority for access token revocation. No Redis entry is written or read for it, so a Redis failure neither ends nor keeps a token. Act-as sessions stay in Redis (ADR 0007). | User D1 (design 2026-11-24); replaces the round-1 "Redis stays the fast path" |
| BR5a | After the commit, a failed end-job enqueue does not fail the request. The request answers its normal success, and the failure writes one `error` log entry. | User Q7, D1 |
| BR6 | An open SSO session ends within one reconciler run when one of these holds: the revocation time of its account is at or after the session's `created_at`; or its account no longer exists; or its ERP family has at least one refresh row and no row with `revoked_at` null. This holds when the end job was never queued. A family that only expired keeps its sessions. | User Q3, D3; ASVS V3.3.3; outbox practice |
| BR6a | A role edit that ends SSO sessions (`role.service.ts:46`) writes the SSO revocation time of the role in the same transaction. The reconciler ends each open SSO session of an account of that role with `created_at` at or before that time. The edit does not revoke ERP access tokens. | User Q6 |
| BR6b | The reconciler runs every minute. One run at a time: a run that cannot take its Redis lock ends as skipped, and the lock is released in `finally`. One run handles at most 10 batches of 1,000 sessions; the next run continues. | User Q8; ADR 0003; J01–J03; DESIGN r1 F6 |
| BR6c | An ended SSO session with `logout_status` `PENDING`, `ended_at` more than 10 minutes ago, and no delivery attempt in the last 10 minutes gets its back-channel logout job again through `enqueueBackchannelLogout` (job id `sid-<sid>`, `sso-session.queue.ts:72-75`). | DESIGN r1 F3 follow-up: the delivery enqueue after `endSessions` (`sso-session.service.ts:228-230`) has the same lost-job gap |
| BR6d | The guarantees of BR6 and BR6a cover revocations committed after the deploy. A role edit before the deploy whose end job was lost is not recovered; the Rollout note says so. | DESIGN r1 F4 |
| BR7 | A code exchange creates an SSO session only when the account may open the app at the exchange: `is_system`, or the client's `sso_access_permission` in the role keys. The check runs in the session transaction, under the account lock, and a role edit cannot commit between the check and the session insert. | User Q4; NIST SP 800-207 |
| BR8 | A refused exchange (BR7) answers `invalid_grant` and writes one activity log row with the reason `no_access`. | User Q4; RFC 6749 §5.2; `sso.service.ts:30-32` (BR8 of `sso`) |
| BR9 | Login, refresh, logout, reuse detection, act-as, SSO authorize, and the existing tests give the same results as before. | `apps/api/src/test/auth/`, `test/oidc/`, `test/me/` |

### Acceptance criteria

| ID | BR | Given / When / Then |
|---|---|---|
| AC1 | BR1 | Given `LOG_LEVEL=info`. When `PUT /api/app/me/password` fails with 401 (wrong `current_password`). Then the `warn` log entry has no `body` field. |
| AC2 | BR1 | Given a malformed JSON body to `POST /api/auth/refresh` with `{"refreshToken":"x"}`, which fails validation. When the request ends 4xx. Then the log entry has no `body` field. |
| AC3 | BR1 | Given `POST /api/app/users/:id/reset-password` with a valid body. When it answers 200 and `LOG_LEVEL=http`. Then the log entry has no `body` field. |
| AC4 | BR2 | Given a log call with `{ current_password: "a", new_password: "b", refreshToken: "c", client_secret: "d", nested: { accessToken: "e" } }`. Then every value is `[REDACTED]`. |
| AC5 | BR2 (negative) | Given a log call with `{ status: 401, path: "/x", method: "PUT", author: "Ani", monkey: 1 }`. Then every value stays as is. |
| AC6 | BR3, BR4 | Given an account with a live access token A. When the account changes its password while Redis is down. Then a request with A to `/api/app/me` answers 401. |
| AC7 | BR4 | Given an account with access token A and an admin reset of its password. When the reset commits. Then `GET /api/auth/me` with A answers 401. |
| AC8 | BR4 (negative) | Given a revocation at T. When the account logs in after T and gets token B. Then a request with B answers 200. |
| AC9 | BR4 | Given an actor in act-as with token X. When the actor's password is reset. Then a request with X answers 401. |
| AC10 | BR3 | Given a password reset whose transaction rolls back. Then the revocation time of the account does not change. |
| AC11 | BR6 | Given an account with an open SSO session S (`created_at` before T) and a revocation at T with no end job queued. When the reconciler runs. Then S has `ended_at` set and one back-channel logout job is queued. |
| AC12 | BR6 (negative) | Given an SSO session created after the revocation time. When the reconciler runs. Then the session stays open. |
| AC13 | BR6 | Given two reconciler runs at the same time. Then each session ends once and gets one logout job. |
| AC14 | BR7, BR8 | Given an issued code for app P. When the role loses P's access key and the edit commits, then the app exchanges the code. Then the answer is 400 `invalid_grant`, no `sso_sessions` row exists, and one `no_access` activity row exists. |
| AC15 | BR7 (negative) | Given an `is_system` account whose role has no access key of P. When the app exchanges its code. Then the answer is 200 with an ID token. |
| AC16 | BR7 | Given an exchange that holds the account lock and `RBAC_GRANT` shared. When a Jabatan edit that removes the access key waits for `RBAC_GRANT`. Then the exchange commits first and the reconciler or the end job ends its session (created_at <= `roles.sso_revoked_at`). Given the edit holds `RBAC_GRANT` first instead, the exchange waits and is refused (`invalid_grant`). |
| AC18 | BR4a | Given a session with access token A (with `fid`). When the user logs out. Then a request with A answers 401, with no Redis read. |
| AC19 | BR4a (negative) | Given a refresh that rotates the family row. When the client uses the new access token of the same family. Then the request answers 200. |
| AC20 | BR5, BR5a | Given Redis is down. When the account changes its password. Then the answer is 200, one `error` log entry exists for the end-job enqueue, and the old access token answers 401. |
| AC23 | BR5 | Given Redis is down. When a request with a valid, not revoked access token reaches `/api/app/me`. Then the answer is 200, not 503. |
| AC24 | BR6 | Given an open SSO session S of family F, and a logout that revoked F while the end queue was down. When the reconciler runs. Then S ends and one back-channel logout job is queued. |
| AC25 | BR6 (negative) | Given an open SSO session whose family rows only expired (no `revoked_at`). When the reconciler runs. Then the session stays open. |
| AC21 | BR6a | Given an account of role R with an open SSO session S, and a role edit of R that removes an app key while the end queue is down. When the reconciler runs. Then S ends, and the account's ERP access token still answers 200. |
| AC22 | BR6b | Given a run that holds the reconciler lock. When a second run starts. Then the second run ends as skipped and ends no session. |
| AC26 | BR4b | Given a revocation at T read from the Postgres clock. When a login, and separately a refresh, runs under the account lock in the same millisecond. Then each issued `iat` is at least T + 1 ms, and each access token answers 200. |
| AC27 | BR6 | Given a suspended account with an open SSO session whose end job was lost. When the account is hard-deleted and the reconciler runs. Then the session ends. |
| AC28 | BR6c | Given an ended session with `PENDING` status and no delivery job, ended 11 minutes ago. When the reconciler runs. Then one back-channel logout job with id `sid-<sid>` exists, and a second run adds none. |
| AC29 | BR6c (negative) | Given an ended session with `PENDING` status, ended 2 minutes ago. When the reconciler runs. Then no job is added. |
| AC30 | BR3, BR6a (D13) | Given `accounts.sessions_revoked_at` = T2, and separately `roles.sso_revoked_at` = T2. When an `UPDATE` sets each to T1 < T2, or to null. Then each stored value stays T2 (database triggers). |
| AC17 | BR9 | The existing suites `test/auth`, `test/oidc`, `test/me`, `test/user`, `test/rbac`, and `test/middleware` pass. |

### Abuse cases

| ID | Misuse | Expected result |
|---|---|---|
| AB1 | A log reader collects a refresh token from a refused `/api/auth/refresh` request and replays it. | The body is not in the log (BR1). |
| AB2 | An attacker with a stolen access token blocks Redis or crashes the API after the victim changes the password. | The database time ends the token (BR4, BR5). |
| AB3 | A user starts an SSO login, then an admin removes the app access. The user's browser completes the redirect within 60 seconds. | The exchange is refused (BR7). |
| AB4 | A satellite app replays a code after the refusal. | The code is consumed; the answer stays `invalid_grant` (existing BR4 of `sso`). |
| AB5 | The SSO end queue is down during a suspend, so the satellite session stays open. | The reconciler ends it (BR6). |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Audit F1–F3; this section |
| C2 | Actors, permissions, scope | Clear | No new permission key; existing `requirePerm` on the user and role routes |
| C3 | Scope and non-goals | Clear | User Q5 (family revocation in scope), Q6 (role edit in scope) |
| C4 | Rules and examples | Clear | BR1–BR9, AC1–AC17 |
| C5 | Data, lifecycle, delete strategy | Clear | One nullable column on `accounts`; never deleted; it only grows (`auth-revocation.ts:17-26` SET_MAX rule) |
| C6 | States and transitions | N/A | No status change; `sso_sessions` keeps its states |
| C7 | UX flow and list mode | Clear | No screen change; user Q7 keeps the success answer after a Redis failure (BR5a) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB5; AC6, AC7, AC13, AC16 |
| C9 | Integrations and background work | Clear | User Q8: every minute, one run at a time (BR6b); existing indexes `sso_sessions(ended_at)`, `(subject, ended_at)` (`schema.prisma:2711-2712`) |
| C10 | Non-functional, privacy, compliance | Clear | ASSUMPTION A1 (historical logs); BR4/BR4a cost: one indexed read per request, merged with the `accounts` read of `requireActive` |
| C11 | Impact on modules and the contract | Clear | No `@erp/shared` change; one migration; call sites listed above |
| C12 | Terminology | Clear | Revocation time, SSO session, act-as: existing terms in `docs/modules/auth`, `docs/modules/sso` |
| C13 | Completion signal | Clear | AC1–AC17 as automated tests; AB1, AB3 as QA black-box cases |

### Clarifications

#### Session 2026-11-24

- Q1 F1 approach? → Both: unanchored key redaction and no body for credential endpoints.
- Q2 F2 database marker? → A revocation time column on `accounts`, written in the same transaction and checked on each request. Redis stays the fast path.
- Q3 F2 SSO end on a lost job? → A reconciler job ends the open sessions with `created_at` at or before the revocation time. No outbox table.
- Q4 F3? → Move `mayOpen` to `src/lib/` and call it in the exchange transaction. Refuse with `invalid_grant` and an audit row.
- Q5 Family revocations (logout, reuse detection, OIDC logout) in scope? → Yes: a durable family check in the database (BR4a).
- Q6 Role edit with a lost SSO end job? → Store the SSO revocation time on the role in the same transaction; the reconciler covers it; no ERP token revocation (BR6a).
- Q7 Response when the Redis write fails after the commit? → Success, plus an `error` log entry (BR5a).
- Q8 Reconciler interval? → Every minute. The user asked about the server load. Answer: one indexed query on the open SSO sessions per minute, under a Redis lock. The design must keep the run to one bounded query and record its cost (BR6b).
- D1 (design) Redis revocation entries once the database check exists? → Remove them; the database is the only authority (BR5 rewritten, BR5a narrowed, AC23 added).
- D3 (design) Reconciler for a revoked family whose end job was lost? → Yes, same query (BR6 widened, AC24, AC25 added).
- DESIGN review r1 (codex gpt-6-luna, `docs/reviews/2026-11-24-auth-credential-hardening-design-r1.md`) → BR3 clock source, BR4b, BR6 account-missing cause, BR6b batch cap, BR6c redelivery, BR6d deploy bound, D13 trigger.
- ASSUMPTION A1: historical logs → a runbook in the Rollout note (log search, password change, session revocation). The user runs it on the server. Default applies unless the user changes it.

### Ready

Ready: 2026-11-24, user

SA hand-off (solo): self-review done against `feature-discovery/references/coverage.md` §2 and §4. No screen change,
so no `ui.md` requirements. Open items for `ARC`: the column names and the migration for the revocation times
(account and role), one merged `accounts` + family read for BR4/BR4a, the reconciler query and its `EXPLAIN` cost
(BR6b), and the `src/lib/` home of `mayOpen`. Next: ARC.

## Change brief

This change fixes three findings of the security review of `main` 4e966875 (Discovery above):

- **F1:** credential request bodies stay out of the request log. The redaction matches sensitive words of a key
  (BR1, BR2).
- **F2:** Postgres becomes the only authority for access-token revocation.
  - `accounts.sessions_revoked_at` and the live refresh family are checked in `authenticate`.
  - `iat` and every revocation time come from the Postgres clock.
  - The Redis revocation entries are removed (BR3–BR5a, ADR 0010).
- **F2:** a one-minute reconciler ends the SSO sessions that a lost end job left open. It covers a revoked
  account, a deleted account, a Jabatan SSO revocation time, and a revoked family. It also queues a lost
  back-channel logout again (BR6–BR6d).
- **F3:** the code exchange checks `mayOpenApp` under the account lock and `RBAC_GRANT` shared (BR7, BR8).

Design:

- `docs/architecture/0010-durable-session-revocation.md`;
- `docs/modules/auth/data.md`, `docs/modules/auth/flow.md` (sections "change 2026-11-24");
- `docs/modules/sso/data.md` → SSO revocation state;
- `docs/modules/sso/flow.md` → SSO session reconciler, Access check at the code exchange.

Non-goals:

- historical log scrubbing (Rollout note, A1);
- the token format and TTL;
- the integration API key flow;
- any `@erp/shared` or `apps/web` change.

The Postman collection does not change: no request or response shape changes.

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA. FE is `n/a` (backend only). Solo mode: every position is held
by Mikael Aditya N. The executor runs only `contract` and `be` tasks; the orchestrator session runs the
self-review, hand-off, records, and QA rows.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (eac79e697); SA hand-off note in `### Ready` | ARC |
| ARC | Mikael Aditya N | T4–T6, T15–T16 | Start bundle approved, `self-review ARC`, migration commit (T4). Records: module docs `implemented`, ADR 0010 `Accepted`, Rollout note | BE; after T16: QA |
| BE | Mikael Aditya N | T7–T14 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track branch merged into `bugfix/auth-credential-hardening` | ARC for records |
| FE | n/a | – | – | – |
| QA | Mikael Aditya N | T17–T20 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/plans/2026-11-24-auth-credential-hardening.md` → Discovery | `feature-discovery` | – | Ready stop recorded (eac79e697) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off note in `### Ready`, next ARC. SA stops | T2 |
| T4 | contract | ARC | migration | `apps/api/prisma/schema.prisma` (`Account.sessions_revoked_at`, `Role.sso_revoked_at`), `apps/api/prisma/migrations/<ts>_session_revocation_time/migration.sql`, `apps/api/src/test/migration/session-revocation-time.migration.test.ts` | `backend-database`, `backend-testing` | D01, D13, D14 | Two phases (`orchestrator` O4, see N5). The migration test fails first (column and trigger absent), then from `apps/api`: `env DATABASE_URL=<be dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<be test db> bunx prisma migrate deploy`; `bun run test:migration`. AC30 | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every BR and AC mapped | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Migration commit SHA recorded as `Contract SHA`; next BE | T4, T5 |
| T7 | be | BE | logging | `apps/api/src/lib/logger.ts`, `apps/api/src/app.ts` (`omitBody` list), `apps/api/src/test/lib/logger.test.ts`, `apps/api/src/test/middleware/request.logger.credentials.test.ts` (new) | `backend-security-review`, `backend-testing` | S03, S26 | `bun run --cwd apps/api test src/test/lib/logger.test.ts src/test/middleware/` (new cases fail first). AC1–AC5 | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/me/me.service.ts`, `apps/api/src/modules/application/user/user.service.ts`, `apps/api/src/modules/application/rbac/account/account.service.ts`, `apps/api/src/modules/auth/auth.service.ts` (login and refresh `iat`), `apps/api/src/lib/account-session-lock.ts` (one helper that stamps and returns the time, see N3), `apps/api/src/test/auth/auth.revocation-time.test.ts` (new) | `backend-database`, `backend-auth`, `backend-testing` | D14, S25, L167, L168 | `bun run --cwd apps/api test src/test/auth/auth.revocation-time.test.ts` (fails first): each of the 5 account sites stamps in its transaction (AC10 rollback case); AC26 for login and for refresh | T6 |
| T9 | be | BE | auth | `apps/api/src/middleware/auth.ts`, `apps/api/src/middleware/active.ts`, removal of `apps/api/src/lib/auth-revocation.ts` and every caller (N6), `apps/api/src/test/auth/auth.access-revocation.test.ts`, `apps/api/src/test/middleware/auth.act-as.test.ts`, `apps/api/src/test/me/act-as/act-as.service.test.ts`, `apps/api/src/test/oidc/revocation-call-sites.test.ts` | `backend-auth`, `backend-testing` | S01, S25, D14, L167 | `bun run --cwd apps/api test src/test/auth/ src/test/middleware/ src/test/me/ src/test/user/ src/test/rbac/ src/test/oidc/` (new cases fail first). AC6–AC9, AC18–AC20, AC23 | T8 |
| T10 | be | BE | auth | `apps/api/src/lib/sso-access.ts` (new, `mayOpenApp`), `apps/api/src/lib/rbac/locks.ts` (shared lock helper), `apps/api/src/modules/application/me/sso/sso.service.ts`, `apps/api/src/modules/oidc/token/token.service.ts`, `apps/api/src/modules/oidc/token/token.controller.ts`, `apps/api/src/test/oidc/token.test.ts`, `apps/api/src/test/oidc/role-edit-exchange.race.test.ts` | `backend-auth`, `backend-database`, `backend-testing` | A08, D14, S02, L168 | `bun run --cwd apps/api test src/test/oidc/token.test.ts src/test/oidc/role-edit-exchange.race.test.ts src/test/me/sso/` (new cases fail first). AC14, AC15; AC16 both lock orders with a test transaction that holds `RBAC_GRANT` (see N2) | T6 |
| T11 | be | BE | service | `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/test/rbac/role.service.test.ts` | `backend-database`, `backend-testing` | D14, J01 | `bun run --cwd apps/api test src/test/rbac/role.service.test.ts` (fails first): a satellite or access key change stamps `roles.sso_revoked_at` in the save transaction; another key change does not | T10 |
| T12 | be | BE | jobs | `apps/api/src/config/queue.ts` (`SSO_SESSION_RECONCILE`), `apps/api/src/queues/sso-session.queue.ts` (repeatable registration), `apps/api/src/modules/oidc/queue/sso-session.service.ts` (reconcile and redelivery, see N4), `apps/api/src/modules/oidc/queue/sso-reconcile.worker.ts` (new), `apps/api/src/worker.ts`, `apps/api/src/test/oidc/queue/sso-reconcile.test.ts` (new) | `backend-jobs`, `backend-database`, `backend-testing` | J01–J03, J06, J07, J09, C05, D09 | `bun run --cwd apps/api test src/test/oidc/queue/` (fails first). AC11–AC13, AC21, AC22, AC24, AC25, AC27–AC29. The `EXPLAIN (ANALYZE, BUFFERS)` with 10,000 open sessions goes in the task report | T9, T11 |
| T13 | be | BE | self-review | – | `backend-security-review` | – | AC17 (BR9): `bun run --cwd apps/api test src/test/auth/ src/test/oidc/ src/test/me/ src/test/user/ src/test/rbac/ src/test/middleware/` and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-24-auth-credential-hardening-security.md`; ledger row `self-review BE` | T7, T12 |
| T14 | be | BE | hand-off | – | none (hand-off) | – | Track branch `bugfix/auth-credential-hardening-be` merged with `--no-ff` after the CODE track review `APPROVED`; next ARC | T13 |
| T15 | docs | ARC | docs | `docs/modules/auth/`, `docs/modules/sso/`, `docs/architecture/0010-durable-session-revocation.md`, `docs/architecture/README.md`, this plan → `## Rollout` | `module-documentation` | – | Every "change 2026-11-24" item `implemented`; ADR 0010 `Accepted`; Rollout note with the A1 runbook and the BR6d bound; links resolve; committed before the CODE branch review | T14 |
| T16 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit, next QA | T15 |
| T17 | qa | QA | black box | `docs/qa/2026-11-24-auth-credential-hardening.md` → Black box | `backend-testing` | – | One BB case per AC1–AC30 via the API (`curl`) or its automated test; AB1–AB5 as misuse cases; every row PASS | T16 |
| T18 | qa | QA | white box | `docs/qa/2026-11-24-auth-credential-hardening.md` → White box, Security review | `backend-security-review`, `backend-code-review` | – | One WB row per BR with `path:line` and its test; security evidence PASS; CODE branch review `APPROVED` | T16 |
| T19 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T17, T18 |
| T20 | qa | QA | hand-off | `docs/qa/2026-11-24-auth-credential-hardening.md` → Sign-off | none (hand-off) | – | Sign-off (solo: the user signs black box at the end stop), then `branch-finish`; end stop | T19 |

T7 and T10 depend only on the migration and can run before T8 and T9. The single `be` worker runs them in the
order T7, T8, T9, T10, T11, T12.

Notes:

- **N1: the `authenticate` read** is one tagged `$queryRaw` statement in `middleware/auth.ts`. It reads three
  values:
  - `sessions_revoked_at` and `status` of the token account (the actor for act-as);
  - `EXISTS (refresh_tokens WHERE family_id = fid AND account_id = <same account> AND revoked_at IS NULL AND expires_at > now())`,
    when `fid` is present.

  `authenticate` refuses with 401 when there is no row, when `iat <= sessions_revoked_at`, or when the family is
  not live. It then sets `c.var.authAccount = { id, status }`. `requireActive` reuses the status when
  `authAccount.id === user.id`. Otherwise (act-as), it reads the target as today.
- **N2: lock order in the exchange:** `lockAccountSessions(tx, subject)`, then
  `pg_advisory_xact_lock_shared(RBAC_GRANT)`, then the family, the account, and the access checks. The Jabatan save
  keeps its exclusive `RBAC_GRANT` and reads `clock_timestamp()` after it.
- **N3: times.**
  - Each revocation site, after `lockAccountSessions`, runs one
    `UPDATE accounts SET sessions_revoked_at = GREATEST(sessions_revoked_at, clock_timestamp()) WHERE id = $1 RETURNING sessions_revoked_at`.
  - Login and refresh, after the lock, read `GREATEST(clock_timestamp(), sessions_revoked_at + interval '1 millisecond')`
    and pass it as `issuedAt` to `encryptAccess`.
  - One helper in `lib/account-session-lock.ts` serves the revocation sites. It runs only inside a transaction
    that holds the lock.
- **N4: reconciler.** The cause statement and the redelivery statement are in `docs/modules/sso/data.md` → SSO
  revocation state.
  - The end step reuses the `updateMany` and enqueue code of `endSessions` through one private function, not a
    copy.
  - The lock key is `sso:reconcile:lock`, with a TTL of 120 s.
  - The repeatable `jobId` is `sso-session-reconcile-cron`, pattern `* * * * *`.
  - The redelivery calls `enqueueBackchannelLogout`.
- **N5: migration SQL.** It holds two `ADD COLUMN ... TIMESTAMPTZ(3)` statements with no default, and one plpgsql
  function per table with a `BEFORE UPDATE OF <column>` trigger. The function sets `NEW.<col> := GREATEST(OLD.<col>, NEW.<col>)`.
  `GREATEST` ignores nulls, so a non-null value never goes back to null.
  - Phase A: the worker edits `schema.prisma`.
  - The orchestrator writes the SQL with `prisma migrate diff`. Claude Code is non-interactive (O4, L085).
  - The worker appends the trigger SQL by hand. Phase B applies it.
- **N6: removal of `lib/auth-revocation.ts` (L167).**
  - Callers: `me.service.ts:77`, `user.service.ts:232,266,295`, `account.service.ts:85`,
    `auth.service.ts:240,258,320,346`, `logout.service.ts:100`, `middleware/auth.ts:5`.
  - Tests: `auth.access-revocation.test.ts`, `me/act-as/act-as.service.test.ts`.
  - The logout repair branch (`auth.service.ts:305-321`) loses its Redis rewrite and keeps its database
    behavior.
  - `revocation-call-sites.test.ts` keeps checking `enqueueEndSsoSessions`.
  - Every enqueue after a commit already swallows its error (`sso-session.queue.ts:50-55`). BR5a needs only the
    removal of the 503 path.

## Rollout

The user owns the deploy. These are constraints, not deploy steps.

1. **Migration.** `20261124092525_session_revocation_time` adds two nullable columns and two triggers. It preserves
   the data, has no backfill, and needs only `prisma migrate deploy`.
2. **API and worker together.** Deploy every API instance and the worker in one release.
   - The new API no longer writes the Redis revocation keys.
   - An old API instance that still runs reads only Redis. It would accept a token that a new instance revoked,
     until it is replaced.
   - The old `auth:revoked:*` keys expire by their own TTL. They need no cleanup.
3. **First reconciler runs.** Expect the first runs to end the open SSO sessions of revoked families and deleted
   accounts whose end job was lost before the deploy.
   - The runs are capped at 10 × 1,000 sessions per minute.
   - Each ended session queues one back-channel logout. A satellite answers an unknown `sid` without harm.
4. **Not recovered (BR6d).** A Jabatan edit made before the deploy, whose end job was lost, has no stored time.
   Its satellite sessions end at their own expiry.
5. **Historical logs (A1, finding F1).** Run this runbook on the server once after the deploy:
   1. Search the API log files from before the deploy for credential keys in request bodies, for example:
      `grep -lE '"(current_password|new_password|refreshToken|password)":"[^[]' <log files>`.
      A value that starts with `[` is already `[REDACTED]`.
   2. For each match, note the account (the request path and the request id lead to it). Do not copy the value
      anywhere.
   3. For a leaked password: an administrator resets the password of that account
      (`POST /api/app/users/:id/reset-password`). The reset revokes every session of the account (BR3).
   4. For a leaked refresh token: the same reset ends its family. A refresh token older than
      `REFRESH_TOKEN_TTL_SEC` has already expired.
   5. Delete or rotate the log files that held the values, under the log retention of the deployment.
6. **Follow-up outside this branch (user decision 2026-11-24).** Data retention: the activity log wipe every six
   months becomes a rolling 365-day retention. The never-ended SSO session rows and the sheet sync failure tables
   also need retention. Branch `bugfix/data-retention`, notes in `/tmp/data-retention/NOTES.md`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | opencode:9inf/deepseek-v4.1-flash-1017#high (phase A and B); orchestrator writes the generated SQL only | `bugfix/auth-credential-hardening-be` worktree (no frontend track, so no separate lock worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_session_revocation_time/`, `apps/api/src/test/migration/session-revocation-time.migration.test.ts` | `apps/web/`, `packages/`, `docs/` |
| be | opencode:9inf/deepseek-v4.1-flash-1017#high | `../ERP-FLAMBOYAN-auth-hardening-be`, branch `bugfix/auth-credential-hardening-be` | Every `apps/api/src/` path in T7–T12 (`config/queue.ts` and `worker.ts` included: §6.3 backend wiring) | `apps/web/`, `packages/`, `docs/`, `apps/api/prisma/` after T4 |
| docs | orchestrator (this session) | `bugfix/auth-credential-hardening`, after the merge | `docs/modules/auth/`, `docs/modules/sso/`, `docs/architecture/`, the plan, `docs/reviews/` | `apps/`, `packages/` |
| qa | orchestrator session as QA holder (solo) | `bugfix/auth-credential-hardening`, after the records commit | `docs/qa/2026-11-24-auth-credential-hardening.md`, its review records, the ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-24)
- Transport: `cli`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Main executor (contract + be, solo): `opencode:9inf/deepseek-v4.1-flash-1017#high` (user, start bundle 2026-11-24; OpenCode 2.4.1, `opencode run --auto`)
- Parallel executors: `be = same as Main executor; fe = none`
- Code reviewer: `codex:gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Review cap: `3` per stage
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-24-auth-credential-hardening.md` (endpoint behavior changes: 401 on revoked tokens, 200 instead of 503 after a commit, `invalid_grant` at the exchange)
- Contract SHA: `b56078d04` (T4 migration commit on `bugfix/auth-credential-hardening-be`)
- Environment per track: `be` (and `contract`) = worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-auth-hardening-be`, branch `bugfix/auth-credential-hardening-be`; dev DB `flamboyan_authhard_be`, test DB `flamboyan_authhard_be_test`; `REDIS_DB` 7 (`.env`) and 8 (`.env.test`), both `dbsize` 0 and unused by any other `.env`; no API or Vite port (no browser QA)
- Base commit: `5b3c2fa54`
- Fork SHA: `5b3c2fa54`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | eac79e697 | coverage.md §2 and §4 | 0 | SA hand-off note in `### Ready` |
| DESIGN r1 | – | codex:gpt-6-luna high | 3ffdc4ffe | `codex exec -s read-only` | 0 | REVISE, 6 findings accepted; `docs/reviews/2026-11-24-auth-credential-hardening-design-r1.md` |
| DESIGN r2 | – | codex:gpt-6-luna high | 3fb3d09a6 | `codex exec -s read-only` | 0 | REVISE, 1 finding accepted; `...-design-r2.md` |
| DESIGN r3 | – | codex:gpt-6-luna high | bf0e3aac7 | `codex exec -s read-only` | 0 | APPROVED; `...-design-r3.md` |
| smoke | – | opencode 2.4.1:9inf/deepseek-v4.1-flash-1017#high | e273d16b9 (throwaway branch) | worker probe (`transports.md` §4) | 0 | pass in 16 s: two commits, `bun --version` 1.3.14, `pg_isready` and `redis-cli ping` OK, no file left |
| self-review ARC | – | claude:claude-opus-5-5 | (plan commit) | feature-plan checklist | 0 | Every task has Owner, REQUIRED SKILL, Rules, Verification; AC1–AC30 and BR1–BR9 (with a–d) map to T4, T7–T13; no two tracks share a path; FE n/a; Execution mode and Main executor PENDING for the start bundle |
| PLAN r1 | – | codex:gpt-6-luna high | 58420fb99 | `codex exec -s read-only` | 0 | REVISE, 3 findings accepted; `docs/reviews/2026-11-24-auth-credential-hardening-plan-r1.md` |
| PLAN r2 | – | codex:gpt-6-luna high | bc39dacdf | `codex exec -s read-only` | 0 | APPROVED; `...-plan-r2.md` |
| start bundle | – | user | 8be4b51db | AskUserQuestion | – | Docs and plan approved; mode 1; Main executor opencode:9inf/deepseek-v4.1-flash-1017#high |
| baseline | – | claude:claude-opus-5-5 | 5b3c2fa54 (be worktree) | `bun run --cwd apps/api test src/test/auth/ src/test/oidc/ src/test/me/ src/test/user/ src/test/rbac/ src/test/middleware/ src/test/lib/logger.test.ts` | 0 | 1025 pass, 0 fail, 57 files; env `flamboyan_authhard_be{,_test}`, REDIS_DB 7 / 8 |
| contract | T4 phase A | opencode:9inf/deepseek-v4.1-flash-1017#high | b0bc41e7f → (uncommitted) | `bunx prisma validate` | 0 | schema.prisma: 2 nullable `Timestamptz(3)` columns; `/tmp/auth-credential-hardening/workers/t4a.out` |
| contract | T4 SQL | claude:claude-opus-5-5 | – | `bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` | 0 | Generated 2 ADD COLUMN + 3 unintended DROP INDEX (hand-written partial indexes) |
| contract | T4 phase B | opencode:9inf/deepseek-v4.1-flash-1017#high | b0bc41e7f → b56078d04 | RED new migration test (8 fail, 42703); migrate deploy dev and test; migrate status; prisma generate; `bun run test:migration` | 1 → 0 | 3 DROP INDEX removed; 2 monotonic triggers; 350 pass, 3 skip (pre-existing); orchestrator recheck: checksum 9e3925c1… equals `_prisma_migrations`, rerun 350 pass; no lesson |
| be | T7 | opencode:9inf/deepseek-v4.1-flash-1017#high | 9147135f7 → 8fc6f85fa | `bun run --cwd apps/api test src/test/middleware/ src/test/lib/logger.test.ts` | 0 | 236 pass; RED 8 fail (worker log t7-red.log); no lesson |
| be | T8 | opencode:9inf/deepseek-v4.1-flash-1017#high | 8fc6f85fa → 807c167fb | `bun run --cwd apps/api test src/test/auth/auth.revocation-time.test.ts` | 0 | 8 pass; RED missing export; no lesson |
| relaunch | T9 | claude:claude-opus-5-5 | 807c167fb | stopped `opencode run` mid-T9 on user request; relaunched as OpenCode TUI in an Orca tab | – | First TUI launch failed: `--prompt` used the disabled agent `build` (`AgentNotFoundError`); relaunch without `--prompt` worked. Machine-specific, recorded in agent memory, no repo lesson |
| be | T9 | opencode:9inf/deepseek-v4.1-flash-1017#high | 807c167fb → 7e0fc0f43 | `bun run --cwd apps/api test src/test/auth/ src/test/middleware/ src/test/me/` | 0 | 72 pass; RED 7 fail; `auth.access-revocation.test.ts` rewritten to the database behavior; no lesson |
| be | T10 | opencode:9inf/deepseek-v4.1-flash-1017#high | 7e0fc0f43 → 1be3b04d4 | `bun run --cwd apps/api test src/test/oidc/token.test.ts src/test/oidc/role-edit-exchange.race.test.ts src/test/me/sso/` | 0 | 75 pass; RED 3 fail; no lesson |
| be | T11 | opencode:9inf/deepseek-v4.1-flash-1017#high | 1be3b04d4 → 748c373a4 | `bun run --cwd apps/api test src/test/rbac/role.service.test.ts` | 0 | 21 pass; RED 2 fail; no lesson |
| be | T12 | opencode:9inf/deepseek-v4.1-flash-1017#high | 748c373a4 → bdeaf1a52 | `bun run --cwd apps/api test src/test/oidc/queue/` | 0 | 129 pass; RED module missing; EXPLAIN 24.9 ms with 10,000 open sessions; commit amended for `tz` (J09) before the evidence, then rebased (unpushed branch) |
| security | be | opencode:9inf/deepseek-v4.1-flash-1017#high | bdeaf1a52 → 6450e72ff | backend-security-review; `bun run check:security -- --base 4e9668757 --head HEAD` (worker ran it; the spec reserves it for the orchestrator) | 0 | PASS; 2 🟡 (lock TTL, iat cast → 500) accepted for the continuation; `docs/reviews/2026-11-24-auth-credential-hardening-be-security.md` |
| recheck | T7–T12 | claude:claude-opus-5-5 | 6450e72ff | `bun run --cwd apps/api test src/test/auth/ src/test/oidc/ src/test/me/ src/test/user/ src/test/rbac/ src/test/middleware/ src/test/lib/logger.test.ts`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | 0 | 1063 pass, 0 fail, 60 files; tsc 0; transcript: no reviewer launch, no piped gate; one rebase-internal `checkout` in the reflog |
| security fix | be S1, S2 | opencode:9inf/deepseek-v4.1-flash-1017#high | 6450e72ff → 591e4e4aa | `bun run --cwd apps/api test src/test/oidc/queue/sso-reconcile.test.ts src/test/middleware/auth.issued-at.test.ts`; broad suites; typecheck; check:conventions | 0 | S1 lock renewal, S2 `iat` parse → 401; RED both; 1069 pass; evidence Status PASS |
| security scan | be | claude:claude-opus-5-5 | 591e4e4aa | `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` | 0 | `security-quality: PASS (51 changed files, 1 security scope(s))`; orchestrator rerun of the two fix files 21 pass |
| CODE r1 | be (3 slices) | codex:gpt-6-luna high | 591e4e4aa | `codex exec -s read-only`, slices A, B, C in parallel | 0 | A APPROVED, B APPROVED, C REVISE (F1 medium batch-cap test, F2 low lost lock, F3 low result log), all accepted; `docs/reviews/2026-11-24-auth-credential-hardening-code-be-r1-{A,B,C}.md` |
| CODE r1 fix | be | opencode:9inf/deepseek-v4.1-flash-1017#high | 591e4e4aa → 22af670be | `bun run --cwd apps/api test src/test/oidc/queue/sso-reconcile.test.ts`; broad suites; typecheck; check:conventions | 0 | RED 7 fail; 1078 pass; orchestrator recheck: oidc/queue 140 pass, check:security PASS |
| CODE r2 | be slice C | codex:gpt-6-luna high | 22af670be | `codex exec -s read-only` (delta) | 0 | APPROVED, F4 low accepted; `...-code-be-r2-C.md` |
| CODE r2 fix | be | opencode:9inf/deepseek-v4.1-flash-1017#high | 22af670be → 79be31091 | `bun run --cwd apps/api test src/test/oidc/`; typecheck; check:conventions | 0 | RED first; orchestrator recheck 293 pass, check:security PASS |
| CODE r3 | be slice C | codex:gpt-6-luna high | 79be31091 | `codex exec -s read-only` (delta) | 0 | APPROVED, no finding; `...-code-be-r3-C.md` |
| merge | be | claude:claude-opus-5-5 | 79be31091 → 139d7ea7b | `git merge --no-ff --no-edit bugfix/auth-credential-hardening-be` | 0 | no conflict |
| docs | T15 | claude:claude-opus-5-5 | 139d7ea7b → (this commit) | records | – | module docs items `implemented`; ADR 0010 Accepted; Rollout note with the A1 runbook and the BR6d bound; no Postman change (no request or response shape changed) |
| verify baseline | – | claude:claude-opus-5-5 | 797cfa274 | `/tmp/auth-credential-hardening/bin/verify.sh` (check:bun, api gate, api test, test:migration, check-parity --strict, check:security) | 0 | all exit 0; 7555 pass; migration 350 pass 3 skip; parity 0 error; security PASS (56 files) |
| QA | T17–T19 | claude:claude-opus-5-5 | 797cfa274 | `/tmp/auth-credential-hardening/bin/bb.sh` against API :3107 (worktree dev DB) | 0 | BB1–BB6 live PASS (first run had a script defect, Q1); BB7–BB17 automated; WB1–WB13 PASS; `docs/qa/2026-11-24-auth-credential-hardening.md` |
| self-review QA | – | claude:claude-opus-5-5 | 797cfa274 | docs/qa/README.md checklist | – | every AC has a BB row, every BR a WB row, no open high or medium, no secret in evidence; black box sign-off pending (user) |
| QA final r1 | – | codex:gpt-6-luna high | c627b82ae | `codex exec -s read-only` | 0 | REVISE, F1 medium (evidence bound to 797cfa274) accepted; `...-qa-final-r1.md` |
| QA final r2 | – | codex:gpt-6-luna high | 3a0041619 | `codex exec -s read-only` (delta) | 0 | APPROVED; `...-qa-final-r2.md` |
| merge main | – | claude:claude-opus-5-5 | 43f31dd8f → bb8807e09 | `git merge --no-edit origin/main` (206 commits, PR #417–#419) | 0 | no conflict; overlap only `apps/api/prisma/schema.prisma`; our migration sorts after main's newest (L138) |
| verify final | – | claude:claude-opus-5-5 | bb8807e09 | `/tmp/auth-credential-hardening/bin/verify2.sh` (check:bun, api gate, api test, test:migration, check-parity --strict, check:security) | 0 | all exit 0; 7811 pass; migration 395 pass 3 skip; parity 0 error; security PASS (59 files) |
| lessons | – | claude:claude-opus-5-5 | bb8807e09 | `lessons.ts new` | 0 | L276 durable revocation and one clock (DESIGN r1 F1/F2, audit F2). Other accepted findings: no lesson (one-off test gaps and a QA evidence binding) |
| end stop | – | user | cfccb0acd | AskUserQuestion | – | black box signed (ya); push + draft PR approved in this session |

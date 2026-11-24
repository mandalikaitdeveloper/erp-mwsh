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
| AC16 | BR7 | Given an exchange that holds the account lock and a role edit that waits for it. Then either the ID token was issued before the edit, and the end job ends that session, or the exchange is refused. |
| AC18 | BR4a | Given a session with access token A (with `fid`). When the user logs out. Then a request with A answers 401, with no Redis read. |
| AC19 | BR4a (negative) | Given a refresh that rotates the family row. When the client uses the new access token of the same family. Then the request answers 200. |
| AC20 | BR5, BR5a | Given Redis is down. When the account changes its password. Then the answer is 200, one `error` log entry exists for the end-job enqueue, and the old access token answers 401. |
| AC23 | BR5 | Given Redis is down. When a request with a valid, not revoked access token reaches `/api/app/me`. Then the answer is 200, not 503. |
| AC24 | BR6 | Given an open SSO session S of family F, and a logout that revoked F while the end queue was down. When the reconciler runs. Then S ends and one back-channel logout job is queued. |
| AC25 | BR6 (negative) | Given an open SSO session whose family rows only expired (no `revoked_at`). When the reconciler runs. Then the session stays open. |
| AC21 | BR6a | Given an account of role R with an open SSO session S, and a role edit of R that removes an app key while the end queue is down. When the reconciler runs. Then S ends, and the account's ERP access token still answers 200. |
| AC22 | BR6b | Given a run that holds the reconciler lock. When a second run starts. Then the second run ends as skipped and ends no session. |
| AC26 | BR4b | Given a revocation at T read from the Postgres clock. When a login runs under the account lock in the same millisecond. Then its `iat` is at least T + 1 ms, and its token answers 200. |
| AC27 | BR6 | Given a suspended account with an open SSO session whose end job was lost. When the account is hard-deleted and the reconciler runs. Then the session ends. |
| AC28 | BR6c | Given an ended session with `PENDING` status and no delivery job, ended 11 minutes ago. When the reconciler runs. Then one back-channel logout job with id `sid-<sid>` exists, and a second run adds none. |
| AC29 | BR6c (negative) | Given an ended session with `PENDING` status, ended 2 minutes ago. When the reconciler runs. Then no job is added. |
| AC30 | BR3 (D13) | Given `sessions_revoked_at` = T2. When an `UPDATE` sets it to T1 < T2. Then the stored value stays T2 (database trigger). |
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

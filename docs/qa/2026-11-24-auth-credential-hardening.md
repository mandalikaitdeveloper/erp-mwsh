# QA: auth credential hardening

Date: 2026-11-24 · Branch: `bugfix/auth-credential-hardening` · Plan: [2026-11-24-auth-credential-hardening](../plans/2026-11-24-auth-credential-hardening.md)
Modules: [auth](../modules/auth/README.md), [sso](../modules/sso/README.md) · ADR: [0010](../architecture/0010-durable-session-revocation.md)
Head commit: `bb8807e09` (merge of `origin/main` 4f17ec4c6; full verify rerun there: 7,811 pass, 0 fail, `/tmp/auth-credential-hardening/verify2.log`). The black box ran on `797cfa274`; the merge changed no file of this branch except `schema.prisma` (main's models), so the black box result holds · Team mode: solo · QA holder: Mikael Aditya N (agent session claude:claude-opus-5-5)
Result: PASS · Sign-off: Mikael Aditya N, 2026-11-24

## Environment

- API: `http://localhost:3107` started from the `be` worktree (`PORT=3107 LOG_LEVEL=http bun src/server.ts`) · Web: not used (no screen change)
- Database: `flamboyan_authhard_be` (worktree development database, seeded with `SEED_TARGET_DB`); `REDIS_DB` 7. Never the production database.
- Accounts per role: a seeded system account (admin, for the reset), `staff-purchasing@flamboyan.local` (subject). No password is recorded here.
- Tools: `curl` through `/tmp/auth-credential-hardening/bin/bb.sh` (output `/tmp/auth-credential-hardening/bb.out`); `bun test` for the cases that need a race, a lock, a queue, or Redis down.

## Black box

BB1–BB6 ran live against the API. BB7–BB16 are HTTP-level or worker-level cases that need a controlled race, a held lock, a
stopped queue, or Redis down; they ran as automated tests in the final verify (`bun run --cwd apps/api test`, 7,555 pass, 0 fail).
No case in this change has a screen, so no loading, error, or empty UI state applies.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | negative | `PATCH /api/app/me/password` with a wrong `current_password` (marker value) | 401; the marker is not in the request log | 401; marker count 0 | PASS | `bb.out` BB1 |
| BB2 | AC2 | negative | `POST /api/auth/refresh` with `{"refreshToken":"<marker>"}` | 4xx; the marker is not in the log | 4xx; marker count 0 | PASS | `bb.out` BB2 |
| BB3 | AC7 | main | Staff token A works on `/api/auth/me`; admin `POST /api/app/users/:id/reset-password`; A on `/api/auth/me` and `/api/app/me` | 200 → 200 → 401, 401; new password not in the log | 200 → 200 → 401, 401; count 0 | PASS | `bb.out` BB3a–BB3e |
| BB4 | AC8 | boundary | Login with the new password right after the revocation; `/api/app/me` | 200 | 200 | PASS | `bb.out` BB4 |
| BB5 | AC18 | main | Login (token B), `POST /api/auth/logout`, B on `/api/app/me` | 200 → 401 | 200 → 401 | PASS | `bb.out` BB5a, BB5b |
| BB6 | AC20 | main | Own password change with token C; C on `/api/app/me`; password values in the log | 200 → 401; count 0 | 200 → 401; 0 | PASS | `bb.out` BB6a–BB6c |
| BB7 | AC3–AC5 | main, negative | Reset body at `LOG_LEVEL=http`; key redaction; `author`, `monkey` stay | no body; `[REDACTED]`; values kept | as expected | PASS | `src/test/middleware/request.logger.credentials.test.ts` (5), `src/test/lib/logger.test.ts` (7) |
| BB8 | AC6, AC23 | failure | Redis down: password change, then the old token; a valid token while Redis is down | 401; 200 (not 503) | as expected | PASS | `src/test/auth/auth.access-revocation.test.ts` (19) |
| BB9 | AC9 | permission | Act-as token after the actor's reset | 401 | 401 | PASS | `src/test/auth/auth.access-revocation.test.ts`, `src/test/middleware/auth.act-as.test.ts` |
| BB10 | AC10, AC26 | boundary | Rolled-back reset; login and refresh in the revocation millisecond | time unchanged; `iat` ≥ T + 1 ms, 200 | as expected | PASS | `src/test/auth/auth.revocation-time.test.ts` (8) |
| BB11 | AC19 | negative | Refresh rotation, then the new token | 200 | 200 | PASS | `src/test/auth/auth.access-revocation.test.ts` |
| BB12 | AC14, AC15 | negative, permission | Exchange after the access key was removed; `is_system` without the key | 400 `invalid_grant`, no session, one `no_access` row; 200 | as expected | PASS | `src/test/oidc/token.test.ts` (38) |
| BB13 | AC16 | race | Exchange holds the locks while a Jabatan edit waits, and the reverse order | session ended by the end job or reconciler; or refused | as expected | PASS | `src/test/oidc/role-edit-exchange.race.test.ts` (6) |
| BB14 | AC11–AC13, AC21, AC22, AC24, AC25, AC27 | main, negative, race | Reconciler with lost end jobs: revoked account, Jabatan revocation time, revoked family, deleted account; expired family; parallel runs; held lock | ended once, one logout job each; expired family kept; second run skipped | as expected | PASS | `src/test/oidc/queue/sso-reconcile.test.ts` (28) |
| BB15 | AC28, AC29 | boundary | Ended `PENDING` session 11 min old with no job; 2 min old | one job `sid-<sid>`, no second job; none | as expected | PASS | `src/test/oidc/queue/sso-reconcile.test.ts` |
| BB16 | AC30 | boundary | Lower or null update of each revocation time | value kept (triggers) | as expected | PASS | `src/test/migration/session-revocation-time.migration.test.ts` (8) |
| BB17 | AC17 | regression | Existing auth, oidc, me, user, rbac, middleware suites | pass | 1,078 pass in the affected set; 7,555 pass in the full suite | PASS | `/tmp/auth-credential-hardening/verify.log` |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/app.ts:84` | `omitBody` for `/api/auth/*`, `/api/oidc/*`, me password, reset-password; accepted and refused | `request.logger.credentials.test.ts` | PASS | |
| WB2 | BR2 | `apps/api/src/lib/logger.ts:11` | key split into words; match and no match | `logger.test.ts` | PASS | |
| WB3 | BR3, BR4b | `apps/api/src/lib/account-session-lock.ts:28`, `:47` | stamp under the lock; `iat` = max(clock, revoked + 1 ms) | `auth.revocation-time.test.ts` | PASS | Postgres clock only |
| WB4 | BR4, BR4a | `apps/api/src/middleware/auth.ts:110` | one statement: revoked time, status, live family; each refusal side | `auth.access-revocation.test.ts`, `auth.family-claim.test.ts` | PASS | actor for act-as |
| WB5 | BR4 (E01) | `apps/api/src/middleware/auth.ts:90` | malformed `iat` → 401, not 500 | `auth.issued-at.test.ts` | PASS | security S2 |
| WB6 | BR5, BR5a | `apps/api/src/lib/auth-revocation.ts` (deleted) | no Redis read or write for revocation; enqueue failure keeps 200 | `auth.access-revocation.test.ts` | PASS | |
| WB7 | BR6, BR6b–BR6d | `apps/api/src/modules/oidc/queue/sso-session.service.ts:308`, `:274` | four causes, 10-batch cap, redelivery, lock gate before each phase | `sso-reconcile.test.ts` | PASS | EXPLAIN 24.9 ms for 10,000 open sessions |
| WB8 | BR6b | `apps/api/src/modules/oidc/queue/sso-reconcile.worker.ts:10`, `apps/api/src/queues/sso-session.queue.ts:32` | `SET NX` lock with renewal, `finally` release; fixed `jobId`, every minute | `sso-reconcile.test.ts` | PASS | |
| WB9 | BR6a | `apps/api/src/modules/application/rbac/role/role.service.ts:224` | stamp only for a satellite or access key change | `role.service.test.ts` | PASS | |
| WB10 | BR7 | `apps/api/src/modules/oidc/token/token.service.ts:209`, `apps/api/src/lib/sso-access.ts:5`, `apps/api/src/lib/rbac/locks.ts:16` | account lock → `RBAC_GRANT` shared → `mayOpenApp` | `token.test.ts`, `role-edit-exchange.race.test.ts` | PASS | |
| WB11 | BR8 | `apps/api/src/modules/oidc/token/token.controller.ts:52` | refusal writes one `LOGIN` row with `no_access` | `token.test.ts` | PASS | |
| WB12 | BR3, D13 | `apps/api/prisma/migrations/20261124092525_session_revocation_time/migration.sql` | two monotonic triggers | `session-revocation-time.migration.test.ts` | PASS | data-preserving |
| WB13 | BR9 | whole branch | regression | full suite 7,555 pass | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-24-auth-credential-hardening-be-security.md` | 0 | PASS (`check:security` PASS, 59 changed files, at `bb8807e09`) |

CODE review (another model family): `codex:gpt-6-luna` high. Slices A and B APPROVED in round 1
(`docs/reviews/2026-11-24-auth-credential-hardening-code-be-r1-A.md`, `-r1-B.md`); slice C APPROVED in round 3
(`-code-be-r3-C.md`). Records commit `797cfa274` changes only docs.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | – | BB3 first run | The black box script sent the user id to `reset-password`, which takes the account id (404). Script defect, not product | QA | fixed in the script; rerun PASS |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (agent session), 2026-11-24. Black box sign-off (solo mode): Mikael Aditya N, 2026-11-24 (end stop).

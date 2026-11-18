# Act-as Backend Security Review

Scope: apps/api act-as (diff `fa6926c7b..HEAD`, tasks T7–T13: `lib/rbac/act-as-*`, `middleware/auth.ts`, `middleware/act-as.ts`, `lib/paseto.ts`, `lib/activity-logger.ts`, three job payloads, `user/act-as-grant`, `user` list flags, `me/act-as`, and the `forbidActAs` route guards)
Skill: backend-security-review
Findings: No 🔴 finding. Three 🟡 findings (F1 BR12 gap in five forecast reset paths; F2 resume writes an entry that `flow.md` says it does not; F3 grant routes trust the `is_system` token claim) and four ℹ️ notes (F4 ownership notes, F5 no per-actor limit on start, F6 double `authenticate` on rbac routes, F7 BR6 amplification by design). Details below, each with a proposed fix.
Remediation: continuation launch, dispositions of the orchestrator (2026-11-17):
- F1 fixed in `0f402555a`. The review named five paths; the code has seven (FG: delete period, reset by FG, bulk reset, others bulk reset; RM: delete period, reset by RM, bulk reset). All seven now pass `auditIdentityOf(user)` from the controller through the service to the reset shared function. Tests: `activity-logger.act-as.test.ts` → "forecast reset paths (BR12)", one case per path (7); each case expects two entries (service and controller), both with the actor's email and the `[act-as <target>]` prefix, and none naming the target. RED before the fix (7 fail), GREEN after (22 pass).
- F2 accepted, option (a): the resume entry stays. No code change. The orchestrator updates `flow.md` and `api.md`.
- F3 fixed in `f9bc305ec`. `setGrant` and `revokeGrant` take the caller `{ id, email }` and read it in the transaction (active, system Position); otherwise 403 `FORBIDDEN`. Tests: `act-as-grant.service.test.ts` → "the caller is re-read in the database (F3, S05, S14)" (not system, suspended, unknown caller; set, revoke, no change) and `act-as-grant.route.test.ts` → "a demoted system account keeps its token but loses the right (F3)" (PUT and DELETE, 403, no change). RED before (4 fail), GREEN after (26 pass).
- F4 accepted: the shared fixture file stays.
- F5 accepted risk (low): the global limiter covers it.
- F6 out of scope (`rbac.route.ts` is outside this plan).
- F7 by design (BR6, Q10).
Re-review: from the repo root and `apps/api` in this launch: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error, 1 old warn; arch 23 pass; typecheck 0); `bun test --serial` of every T7–T13 test file plus `src/test/user` and `src/test/forecast`: 1783 pass, 0 fail (104 files); `bun run check:parity` exit 0 (0 error, 0 warn). Scan: see the line `Scan:` at the end of this file.
Status: PASS

`Status: PASS` follows the skill rule: no 🔴 finding remained, and the two accepted 🟡 findings (F1, F3) are fixed and tested. The body below is the first review (checkpoint launch); its F1 and F3 text describes the state before the fixes.

## Security Review — act-as (backend)

Routes reviewed: 21 new or changed.
- New, `me/act-as`: `GET /api/app/me/act-as`, `GET …/targets`, `POST …/session`, `POST …/session/resume`, `DELETE …/session`.
- New, `users/:id/act-as-grant`: `GET`, `PUT`, `DELETE`.
- Changed, list: `GET /api/app/users` (flags).
- Changed, guarded by `forbidActAs` (26 routes): PO `submit`, `approve`, `request-correction`; candidate work-order `approve` and `approve-bulk` for the three categories (6); QC handover `POST /`, `submit`, `approve-qc`, `approve-rm`, `reject`, `receive`; `PATCH /me`, `POST` and `DELETE /me/photo`, `PATCH /me/password`, four address writes, two signature writes, `POST /me/sso/authorize`.
- The middleware `authenticate` changed for every route under `/api/app`, `/api/app/rbac` (a second `authenticate`), and `GET /api/auth/me`.

### 🔴 Must fix

None.

### 🟡 Should fix

1. **F1 — Five forecast reset paths write an entry that names the target, not the actor (BR12, S02).**
   Where: `forecast/forecast.controller.ts` (`deleteByPeriodHandler`, the reset-by-FG handler, `bulkResetHandler`, `othersBulkResetHandler`), `forecast/forecast.service.ts:188-216`, `forecast/rm/rm-forecast.controller.ts:156-167`, `forecast/rm/rm-forecast.service.ts:178`.
   Cause: each controller passes `(c.get("user") as RequestUser).email` (a bare string) through the service into `logActivityForTransaction(tx, actorEmail, …)` of the reset shared files. In act-as that string is the target's email. The controller then calls `logActivity(c, …)`, which names the actor. So one reset writes two entries: one with the actor and the `[act-as …]` prefix, and one with the target's email and no prefix.
   Risk: the audit trail shows the target as the author of a delete. This is the misattribution that BR12 and R1 exist to prevent. The actor is still named in the controller entry of the same request.
   State after T9: the reset shared functions already take an `AuditActor` (a string or an identity), so the fix is small.
   Fix: in the four FG and one RM controller handlers and the matching service functions, pass `auditIdentityOf(user)` instead of the bare email. These files are not in the Files of T9. A continuation task needs them in its Files.
   Test to add: one case per reset path, in `activity-logger.act-as.test.ts` (plan T9: "one case per queued path" covers the queue paths only).

2. **F2 — `POST /me/act-as/session/resume` writes an activity entry; `flow.md` says it writes none.**
   Where: `me/act-as/act-as.controller.ts` (`resumeSessionHandler`), `docs/modules/act-as/flow.md` (transition table, "active → active (resume)").
   Cause: convention R002 (`apps/api/scripts/conventions/r002-log-activity.ts`) is an error for every handler under POST, PUT, PATCH, and DELETE that does not call `logActivity` or `logActivityFor`. The exempt list is in `scripts/`, which this launch must not change.
   Risk: low. A reload adds one `LOGIN` entry "Lanjut act-as sebagai …", which also records that a new act-as token was issued. It makes a reload visible in the log, and it adds one row per reload.
   Fix, either: (a) keep the entry and change `flow.md` and `api.md` (docs owner); or (b) add `resumeSessionHandler` to `R002_EXEMPT` with the reason "issues a token for an existing session; the start entry holds the audit" and remove the entry (scripts owner, another-family review per AGENTS.md).

3. **F3 — The grant routes trust the `is_system` token claim, with no database re-check of the caller (S05, S14).**
   Where: `middleware/system.ts` (unchanged, reused), `user/act-as-grant/act-as-grant.service.ts` (`setGrant`, `revokeGrant`).
   Cause: `requireSystem` reads `is_system` from the access token. The service does not read the caller's Position. `role-assignment.ts:38-46` shows the repository's own rule: "the actor's access comes from the DB in the same transaction".
   Risk: low to medium. A system account that is demoted or suspended keeps grant rights until its access token expires (`ACCESS_TOKEN_TTL_SEC`). A grant is a standing right (R2), so one stale call has a long effect.
   Fix: pass the caller id to `setGrant` and `revokeGrant`; inside the transaction read the caller with `readActAsActor(callerId)` (active and `isSystem`), and answer 403 `FORBIDDEN` when it is not. Test: demote the caller in the database, keep its token, expect 403 and no change.

### ℹ️ Notes (no fix needed)

- **F4 — Notes on the ownership and the Files of this launch.**
   (a) `apps/api/src/test/me/act-as/act-as.fixtures.ts` is a new shared fixture file. It is not in the Files of T13. The service test and the route test both need the same data set (README → Acceptance criteria example), so one file avoids a copy.
   (b) `me/sso/sso.service.ts` (a T9 file) is unchanged on purpose. Its only logger call, `logRefusal`, runs inside `authorize`, which `forbidActAs` refuses before the handler (BR8). It cannot run under act-as. If the guard is ever removed, the call needs an identity.
   (c) T10 changed `receipt.service.ts` only for the logger identity. The receipt routes are not in BR7 (no decision, no signature slot).
   Fix: none needed; recorded for the review of ownership.
- **F5 — No per-account limit on `POST /me/act-as/session` (S15).** The global limiter (`app.ts`, 100 requests per 15 seconds in production) covers it. A grantee can still write many start and end entries inside that limit. Low impact: only accounts with a grant or a system Position reach the route. Option: a small per-actor counter with `countWithinWindow` (as SSO authorize does).
- **F6 — Two Redis reads and two eligibility checks per request on `/api/app/rbac/*` under act-as.** `rbacRoute.use("*", authenticate)` runs a second time after `appRoutes.use(authenticate)`. Behavior is correct (the compare-and-delete writes one end entry). The cost is one extra check per request on those routes only. Fix, if wanted: drop the second `authenticate` in `rbac.route.ts` (outside this plan).
- **F7 — BR6 amplification is by design.** The act-as session holds the target's keys, which can include keys that the actor lacks. This is the accepted model of BR6 and Q10; it is not a defect. QA should keep it in the white box rows.

### D09 query-shape review (T7, T8, T12, T13)

Measured with a spy on `pg.Client.prototype.query` (driver statements; one Prisma query can use more than one statement). Probe test run on 2026-11-17 against `flamboyan_act_as_be_test`. The probe file was a scratch copy of `src/test`, removed after the run. The same equality checks are tests in the repository.

| Task | Case | Statements | Reading |
|---|---|---|---|
| T7 | `eligibleTargetIds`, 1 id | 6 | Fixed set: actor with grant, Division tree, one `findMany` for the batch |
| T7 | `eligibleTargetIds`, 6 ids | 6 | Same number. Test: `act-as-scope.test.ts` → "query shape (D09)" |
| T8 | `authenticate`, act-as token | 8 | One Redis `GET`; actor read (1–2), eligibility (1), target role (1). Test: `auth.act-as.test.ts` → "D09" (≤ 12 and doubles for two requests) |
| T8 | `authenticate`, normal token | 0 | No Redis, no database. Test: "a normal token (no regression)" |
| T12 | user list, `take=1`, grantee | 12 | Base list (items and count) plus one batch |
| T12 | user list, `take=50`, grantee and system | 12 | Same number for a grantee, a system caller, and 50 rows. Test: `user.act-as-flags.test.ts` → "D09" |
| T13 | `listTargets`, `take=1` and `take=50` | 11 | One paged query with the eligibility filter in `where`, one count, one actor read. Test: `act-as.service.test.ts` → "D09" |

No `await` runs inside a loop over rows in any new code. The only loop with `await` is `for (const line of lines) await logActivity(...)` in the grant controller; it runs over at most a few log lines (the set is chunked at about 150 characters per line, 100 Divisions at most), not over database rows.
One input to watch (info): `readActAsActor` reads the whole `divisions` table (`id`, `parent_id`) for a grantee on each act-as request and each list call. It is bounded by the number of Divisions and matches `approval-hierarchy.ts`.

### Coverage (owasp.md)

- Idempotency: n/a for stock, money, and documents (no new document or ledger write). Checked: `PUT` grant replaces a set (same input, same state); `DELETE` grant answers 404 on a repeat; `DELETE /session` answers 200 `ended: false` on a repeat and writes no second entry (test: two parallel ends write one entry). `POST /session` has no idempotency key by design: parallel starts end with one session (test).
- Race conditions: found and tested. Grant `PUT`: row lock on the grantee account plus share lock on the Divisions, id order (test: held lock makes the save wait; two parallel saves end with one set). Session start, end, and replace: Redis Lua `SET`/compare-and-delete on `sid` (tests: parallel starts, parallel ends, an end after `expires_at` and before the TTL).
- N+1: not found. See the D09 table.
- A01 Access control / API1 / API5 / API7: grant routes `requirePerm` then `requireSystem` (401, 403 with `is_system: false` tokens that hold `user:update` and `system:role:manage`: AB2). `me/act-as` routes: `requireActAsCapability` reads the database on `targets`, `session`, and `resume`; `GET /` and `DELETE /session` are authenticated-only and touch only the caller's own session. Scope S05 comes from the grant and the Division tree in the database on every call (BR10). IDOR: a target outside BR4 or BR5 answers 403 (AB1); unknown id 404. F3 is the open point.
- A02 Misconfiguration / API8: no new environment variable, CORS, or header change.
- A03 Supply chain: no dependency added or changed; `bun audit` not run (no dependency change).
- A04 Cryptography: the act-as token is PASETO v3.local through the existing `encryptAccess`; a tampered token fails to decrypt (test AB11). The token carries no secret. The session `sid` is 16 random bytes (`randomBytes`).
- A05 Injection: raw SQL uses tagged templates only (`FOR UPDATE`, `FOR SHARE` with `ANY(${…}::text[])`). Search uses Prisma `contains` (bound). Activity descriptions carry Division names and emails from the database, with control characters replaced (L139).
- A06 Insecure design / API6: BR7 and BR8 block the approval and signature paths and the self-service writes; a test lists every guarded route by method and path and checks that every write under `/me` is guarded or on an explicit list (L181). Open: F7 (by design).
- A07 Authentication / API2: an act-as token is checked against Redis and Postgres on every request (BR10); it ends at `expires_at` (token `exp` and session); it is never refreshed (resume keeps the same `expires_at`); a Redis failure fails closed (401 `ACT_AS_ENDED`, tested). F3 covers the caller check on the grant routes.
- A08 Data integrity: grant rows hard deleted and replaced in one transaction; the primary key `(account_id, division_id)` stops duplicates; the database check for a system grantee is in the service (the database cannot express it, `data.md`).
- A09 Logging and alerting: found. F1 (reset paths name the target) and F2 (resume entry). Start and end entries name the actor; the grant set is logged before and after in numbered lines; the clean job, the two forecast run jobs, and receipt reversal use the audit identity (tests).
- A10 Exceptional conditions: Redis failure in `authenticate` answers 401; a Redis failure on the start path answers 500 (the service throws); an end after a failed check swallows its own error and still answers 401.
- API3 Object properties: every response is a shared DTO, parsed by the shared schema in the tests. The only token in a response is the act-as access token in the start and resume responses (H04 exception, README → SOP decisions).
- API4 Resource consumption: `take` 1–100 on `targets`; `division_ids` 1–100; the global limiter and the 60-second timeout stay. See F5.
- API9 Inventory: new routes are under `/api/app`; no new public route; no OpenAPI change needed (not an integration route).
- API10 Third-party APIs: n/a (no outbound call).

### ✅ Checked, no issue

- Authorization: 3 grant routes and 3 listing or start routes have 401 and 403 tests; 2 routes under `me/act-as` (`GET /`, `DELETE /session`) are self-service with 401 and own-session tests; the 26 guarded routes each have a 403 `ACT_AS_BLOCKED` test, a normal-token test, and the structural list test.
- Order of guards (N4): `forbidActAs` runs after the permission check and before `validate` (tests: a target without the key gets 403 `FORBIDDEN` first; an empty body still gets 403 `ACT_AS_BLOCKED`, not 422).
- SQL and N+1: see D09.
- Input: every body goes through `validate`; the shared schema bounds every array and string (`division_ids`, `search`, `take`).
- Data exposure: the activity descriptions hold emails and Division names only; the session store holds ids and times only.
- Jobs: the three payload schemas parse `actAsActorEmail` as an optional email; `actorEmail` stays the business identity (RM run worker, N3).

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT `/users/:id/act-as-grant` | ok: actor from the token (S10); `granted_by` is server-set | ok: replace is idempotent; parallel saves end with one set | ok: 403 for `user:update` and `system:role:manage` (AB2); F3 open | ok: unknown account 404; system grantee 409 | n/a | n/a | n/a |
| DELETE `/users/:id/act-as-grant` | ok | ok: second call 404 | ok: 403 | ok: 404 | n/a | n/a | n/a |
| POST `/me/act-as/session` | ok: the actor is the token account; `act-as` token refused (AB8) | ok: parallel starts end with one session | ok: 403 `ACT_AS_NOT_ELIGIBLE` without a grant | ok: Rina, Tono, system target, suspended target all 403 (AB1, AB9) | n/a | n/a | n/a |
| POST `/me/act-as/session/resume` | ok: same `sid` and `expires_at`, no extension (AB7) | ok: new token each call, one session | ok: 403 | ok: re-checks BR4 and ends the session when it fails | n/a | n/a | n/a |
| DELETE `/me/act-as/session` | ok | ok: one end entry for parallel calls; `ended: false` after the TTL | ok: needs only a token; acts on the caller's own key | ok: key is `act-as:session:<token account or actor>` | n/a | n/a | n/a |
| GET `/me/act-as/targets` | ok | n/a | ok: 403 without capability | ok: only BR4 and BR5 rows (AB10) | ok: `take` ≤ 100 | n/a | n/a |

Scan: `bun run check:security -- --base fa6926c7b --head HEAD`. First launch: `security-quality: PASS (51 changed files, 1 security scope(s))`. Continuation launch, final run (exit 0): `security-quality: PASS (55 changed files, 1 security scope(s))`. An earlier run in this launch failed only on the format of the `Remediation:` line (fixed in the next commit). This line was edited after the final scan; the orchestrator runs the scan again in O7.

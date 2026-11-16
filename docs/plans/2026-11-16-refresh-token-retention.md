# Plan: refresh token retention

Date: 2026-11-16 · Branch: `feature/refresh-token-retention` (flow §2.0) · Tier: Full
Modules: [auth](../modules/auth/README.md)

## Change brief

ERP never deletes `refresh_tokens` rows, so the table grows by about 3,000 rows a day per 100
active users and keeps each login's IP and user agent with no end date
([README → Problem and impact](../modules/auth/README.md#problem-and-impact)). This change adds one
daily BullMQ job in the auth module. The job hard-deletes each row 30 days after its
`expires_at` (BR1–BR3), in batches of 1,000 (BR6), under a Redis lock (BR5), at 04:00 WIB (BR4),
and writes the count to the worker log (BR7). The lifecycle and the job are in
[flow.md](../modules/auth/flow.md), and the delete strategy is in
[data.md](../modules/auth/data.md#delete-strategy-d11).

Tier Full: a hard delete is a destructive data operation (user, Session 2026-11-16). The plan has
one track (`be`), no frontend track, and no contract lock: no Prisma schema change (inspected
model `RefreshToken`, `schema.prisma:271-288`, index `expires_at` exists) and no `@erp/shared`
change.

Non-goals: no change to the token TTL, rotation, or reuse detection; no early delete of revoked
rows; no endpoint or screen; issue #340 (login limiter TTL) is its own branch.

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA (`docs/team.md` → Hand-offs). Solo mode: the
one developer holds every position. FE is `n/a`.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-16); SA hand-off note in the README `## Ready` | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T5, T10–T11 | Start bundle approved, `self-review ARC` row, approved plan commit as the hand-off SHA. Records: module docs `implemented`, PRD row | BE (Mikael Aditya N); after T10: QA (Mikael Aditya N) |
| BE | Mikael Aditya N | T6–T9 | `be` tasks in the ledger, affected tests and API type check green, security evidence file, track CODE review `APPROVED`, track branch merged into `feature/refresh-token-retention` | ARC (Mikael Aditya N) for records |
| QA | Mikael Aditya N | T12–T13 | QA report `n/a` recorded, whole-branch CODE review `APPROVED`, no open high or medium finding | User (end stop) |

The full gate (`backend-verify`) runs once on the final commit in `branch-finish` §2. It is not a
task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/auth/README.md` (BR1–BR8, AC1–AC14, AB1–AB3) | `feature-discovery`, `module-documentation` | – | Ready stop recorded, commit `034fc6162` (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off note in README `## Ready`, commit `034fc6162`; next ARC. SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: the plan checklist passes; every BR and AC maps to a Verification below | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | The approved plan commit is the hand-off SHA (no contract lock); next BE. ARC stops until T9 | T4 |
| T6 | be | BE | service | `apps/api/src/config/env.ts`, `apps/api/.env.example`, `apps/api/src/modules/auth/cleanup/cleanup.service.ts`, `apps/api/src/test/auth/refresh-token-cleanup.service.test.ts`, `apps/api/src/test/auth/refresh-token-retention.env.test.ts` | `backend-database`, `backend-testing` | D11, D09, C05, A04, T01 | From `apps/api`: `NODE_ENV=test bun test --serial src/test/auth/refresh-token-cleanup.service.test.ts src/test/auth/refresh-token-retention.env.test.ts` fails first, then passes (AC1–AC5, AC7, AC8, AC12; see N1, N3, N5) | T5 |
| T7 | be | BE | jobs | `apps/api/src/config/queue.ts`, `apps/api/src/modules/auth/cleanup/cleanup.queue.ts`, `apps/api/src/modules/auth/cleanup/cleanup.worker.ts`, `apps/api/src/worker.ts`, `apps/api/src/test/auth/refresh-token-cleanup.queue.test.ts`, `apps/api/src/test/auth/refresh-token-cleanup.worker.test.ts` | `backend-jobs`, `backend-testing` | J01, J03, J05, J06, J07, J09, C05, A02, T07, T11 | From `apps/api`: `NODE_ENV=test bun test --serial src/test/auth/refresh-token-cleanup.queue.test.ts src/test/auth/refresh-token-cleanup.worker.test.ts` fails first, then passes (AC9, AC10, AC11, AC13, AB3; see N2, N4, N6); `bun run --cwd apps/api check:arch` | T6 |
| T8 | be | BE | tests | `apps/api/src/test/auth/refresh-token-cleanup.route.test.ts`, `apps/api/src/modules/auth/auth.service.ts` (the comment at line 308 only) | `backend-testing`, `backend-auth` | S03, T11 | From `apps/api`: `NODE_ENV=test bun test --serial src/test/auth/refresh-token-cleanup.route.test.ts` (AC6, AB1, AB2), then `NODE_ENV=test bun test --serial src/test/auth/ src/test/oidc/` green (AC14, BR8); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | self-review | `docs/reviews/2026-11-16-refresh-token-retention-be-security.md` | `backend-security-review` | – | Security evidence file with the OWASP coverage block; affected tests and API type check green; ledger row `self-review BE`. Then the orchestrator runs the track CODE review loop (O6) and merges `feature/refresh-token-retention-be` into the branch (O7). No full gate here | T8 |
| T10 | docs | ARC | docs | `docs/modules/auth/README.md`, `docs/modules/auth/data.md`, `docs/modules/auth/flow.md`, `docs/modules/README.md`, `docs/prd/README.md` | `module-documentation` | – | Items `planned` become `implemented`; PRD row `implemented` (solo); links resolve; no Postman change (no endpoint). Committed before the whole-branch CODE review | T9 |
| T11 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T10 |
| T12 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: `QA report: n/a` recorded with its reason; whole-branch CODE review `APPROVED`; every AC maps to a passing test in the ledger | T11 |
| T13 | qa | QA | hand-off | – | none (hand-off) | – | `branch-finish` (stop before push), end stop to the user. QA stops | T12 |

Notes (decisions a skill template cannot show):
- N1: The service takes the run time as a parameter (`now`, default `new Date()`), like `cleanupSessions(now)` (`sso-session.service.ts:273`). It computes the cutoff once. Each batch selects at most 1,000 ids with `expires_at` before the cutoff, then deletes those ids with the same `expires_at` guard again (`sso-session.service.ts:276-282`). The loop ends on a batch smaller than 1,000. The comparison is strict, so a row at the cutoff stays (AC3).
- N2: The files stay in the auth module (`modules/auth/cleanup/`), like the stock attachment purge (`inventory/fg/stock/reject/purge/purge.queue.ts`). No other module enqueues this job, so nothing goes in `src/queues/`. Job id `refresh-token-cleanup-cron`, lock key `refresh-token:cleanup:lock`, lock TTL 900 s, pattern `0 4 * * *`, `tz: Asia/Jakarta`, 3 attempts with exponential backoff (copy `purge.queue.ts:20-30`).
- N3: `env.ts` validates when it is imported, so AC8 starts a child `bun` process that imports `src/config/env.ts` with `REFRESH_TOKEN_RETENTION_DAYS` set to `0`, `-5`, and `abc`, and expects a non-zero exit for each. Use `positiveInt({ default: 30 })` (`env.ts:4-8`, `env.ts:55`).
- N4: BR7: `attachWorkerLogging` logs only errors and failed jobs (`worker.ts:38-53`). The processor writes one `logger.info` entry with `deleted` and `skipped`. AC13 spies on `logger.info` and counts `logging_activities` rows before and after.
- N5: Each test creates its rows with a unique `family_id` prefix and deletes only its own rows, so a parallel suite file and the reset in `src/test/setup.ts` do not interfere.
- N6: AB3 holds the lock with a fixed token first, then runs the processor: it returns `skipped: true` and the key still holds the first token (`sso-session.queue.test.ts` shows the pattern).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | `claude:sonnet` (worker, `cli`) | `../ERP-FLAMBOYAN-refresh-token-retention-be` / `feature/refresh-token-retention-be` | `apps/api/src/modules/auth/`, `apps/api/src/test/auth/`, `apps/api/src/config/env.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`, `apps/api/.env.example` (§6.3 backend wiring, one owner), `docs/reviews/2026-11-16-refresh-token-retention-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/modules/application/`, `apps/api/src/modules/oidc/`, `apps/api/src/lib/`, `apps/api/src/middleware/`, `docs/modules/`, `docs/prd/`, `docs/plans/` |
| docs | orchestrator (this session, `claude:claude-opus-5-5`) | `feature/refresh-token-retention`, after the `be` merge | `docs/modules/auth/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/reviews/`, the plan's ledger | `apps/`, `packages/` |
| qa | orchestrator (this session) | `feature/refresh-token-retention`, after the records commit | the plan's ledger, `docs/reviews/` | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1 = Full execution` (user, start bundle 2026-11-16)
- Transport: `cli`
- Approved by: user, start bundle 2026-11-16 (docs and plan as one set; unattended `git worktree`, `git merge`, `createdb`, and `prisma migrate deploy` on the `rtr` databases approved for this session; no `git push`)
- Orchestrator: this session, `claude:claude-opus-5-5`
- Doc author: `claude:claude-opus-5-5` (this session)
- Doc reviewer: `agy:gemini-3.8-flash-high`, effort `high`
- Main executor (the only track, `be`): `claude:sonnet` (user, Session 2026-11-16); Claude `--max-budget-usd`: `5` per launch (user, start bundle)
- Parallel executors: `be = main executor; fe = none` (no frontend track)
- Code reviewer: `agy:gemini-3.8-flash-high`, effort `high`
- Review cap: 5 (Full)
- Finish: stop before push
- GitHub tracking: yes (milestone 23 and issue #341 exist)
- Team mode: solo
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N`
- QA report: `n/a — solo mode, and the change adds no endpoint, screen, or form` (`docs/qa/README.md:12`)
- Contract SHA: `n/a` (no contract lock: no schema, no `@erp/shared` change, no frontend track)
- Fork SHA (track worktrees start here): `65d3ccc55`
- Base commit: `55864d165` (`origin/main` at branch start)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `be` worker in `../ERP-FLAMBOYAN-refresh-token-retention-be`: dev `flamboyan_rtr_be` (`REDIS_DB` 7), test `flamboyan_rtr_be_test` (`REDIS_DB` 6, `dbsize` 0 before use); no API or Vite port. The orchestrator reuses the test slot in O7 only after the track settles

## GitHub

Filled by `github-tracking` after the approval.

- Milestone: 23 (`auth-hardening`, exists)
- Issues: #341 (`track:be`, exists; the track checklist T6–T8, G1–G2 was appended to its body on 2026-11-16)
- Branch cleanup: `PENDING`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `034fc6162` | coverage.md §2 and §4 checklists | pass; AC6 corrected before Ready | README `## Ready` hand-off note |
| launch | probe | agy:gemini-3.8-flash-high | `bd8c9f749` | reviewer write probe, AGY 1.5.8, `--mode plan --sandbox`, scratch worktree | pass: `write_file` and `command` auto-denied, no file left | `docs/reviews/2026-11-16-refresh-token-retention-design-r1.md` header |
| self-review ARC | – | claude:claude-opus-5-5 | `ea622cfdd` → plan commit | `feature-plan` checklist | pass: every BR1–BR8 and AC1–AC14 maps to T6–T8; rule IDs exist in `rules.md`; no pipe in task cells (L159) | this plan |
| review-DESIGN | r1 | agy:gemini-3.8-flash-high (high) | `bd8c9f749` | `.agents/prompt-review.md` stage DESIGN | APPROVED, `bd8c9f749`, 0 high/medium | `docs/reviews/2026-11-16-refresh-token-retention-design-r1.md` |
| review-PLAN | r1 | agy:gemini-3.8-flash-high (high) | `9ab622c74` | `.agents/prompt-review.md` stage PLAN | APPROVED, `9ab622c74`, 0 high/medium | `docs/reviews/2026-11-16-refresh-token-retention-plan-r1.md` |
| launch | probe | claude:sonnet | `65d3ccc55` | worker probe, Claude CLI 2.1.311, `cli`, scratch worktree, budget USD 1 | pass: both commits, `pg_isready` and `redis-cli ping` ok, no file left | `/tmp/refresh-token-retention/worker-probe-out.txt` |
| verify | baseline | claude:claude-opus-5-5 | `65d3ccc55` | `NODE_ENV=test bun test --serial src/test/auth/` and `src/test/oidc/` in the `be` worktree | 0: 58 pass, 143 pass | session output |
| launch | T6–T9 | claude:sonnet | `65d3ccc55` → `e6f7928a7` | `/tmp/refresh-token-retention/run-be.sh`, mode 1, `--max-budget-usd 5`, PID 1640 | 0, `Outcome: checkpoint` at T9 | `/tmp/refresh-token-retention/be-out.txt` |
| task | T6 | claude:sonnet | `65d3ccc55` → `40dfb8733` | service and env tests | RED 1 → GREEN 0, 16 pass | AC1–AC5, AC7, AC8, AC12 |
| task | T7 | claude:sonnet | `40dfb8733` → `23cb0874a` | queue and worker tests, `check:arch`, `typecheck:heap` | RED 1 → GREEN 0, 10 pass; arch 23 pass | AC9–AC11, AC13, AB3 |
| task | T8 | claude:sonnet | `23cb0874a` → `750b4645e` | route test; `src/test/auth/` and `src/test/oidc/`; mutation of the service filter | 0, 4 pass; 231 pass; mutation → 2 fail, restored | AC6, AB1, AB2, AC14, BR8 |
| security | T9 | claude:sonnet | `750b4645e` → `e6f7928a7` | `backend-security-review` | checkpoint; 0 🔴, 3 🟡 (F1 rejected, F2 rejected, F3 accepted) | `docs/reviews/2026-11-16-refresh-token-retention-be-security.md` |
| verify | T6–T8 recheck | claude:claude-opus-5-5 | `e6f7928a7` | `NODE_ENV=test bun test --serial src/test/auth/ src/test/oidc/`; `typecheck:heap` | 0: 231 pass; tsc 0 | session output; tests read: assertions on status, message, row counts, lock token, log entry |
| verify | F3 smoke | claude:claude-opus-5-5 | `e6f7928a7` | `bun src/worker.ts` in the track dev slot (`flamboyan_rtr_be`, `REDIS_DB` 7), stopped after 8 s; Redis 7 flushed after | registered; one repeatable job, next run 2026-11-17 04:00 WIB | `/tmp/refresh-token-retention/worker-smoke.log` |
| launch | T9 continuation | claude:sonnet | `e6f7928a7` → `98d704e7f` | `/tmp/refresh-token-retention/run-be-cont.sh`, `--max-budget-usd 5` | 0, `Outcome: succeeded` | `/tmp/refresh-token-retention/be-cont-out.txt` |
| self-review BE | – | claude:sonnet | `98d704e7f` | `backend-security-review` checklist; `apps/api gate`; `src/test/auth/`; `check:parity` | 0: gate 0 error (1 old warn outside the diff), arch 23 pass; 88 pass; parity 0 error | `docs/reviews/2026-11-16-refresh-token-retention-be-security.md` (`Status: PASS`, dispositions F1–F3) |
| review-CODE be | r1 | agy:gemini-3.8-flash-high (high) | `98d704e7f` | `.agents/prompt-review.md` stage CODE, slices a (8 source files) and b (5 tests, evidence) in parallel | APPROVED, `98d704e7f`, 0 high/medium | `docs/reviews/2026-11-16-refresh-token-retention-code-be-r1.md` |
| cleanup | O7 merge | claude:claude-opus-5-5 | `2313e6aed` → `557ddbcd5` | `git merge --no-ff --no-edit feature/refresh-token-retention-be` | 0, no conflict | merge commit |
| task | T10 | claude:claude-opus-5-5 | `557ddbcd5` → records commit | module docs, `docs/modules/README.md`, PRD row to `implemented`; test file names in the AC table | links resolve; `git diff --check` clean | this commit |
| verify | O7 baseline | claude:claude-opus-5-5 | `242805a11` | `backend-verify.ts` (all default steps; `be` slot reused after the track settled) | 0: conventions 0 error (1 old warn R007 outside the diff), arch, typecheck, shared, 5701 pass 0 fail, parity strict 0 error, web typecheck, `check:security` PASS (23 files, 1 scope) | `/tmp/refresh-token-retention/verify-o7.log`; the evidence `Re-review:` line defers the scan to this row |
| review-CODE branch | r1 | agy:gemini-3.8-flash-high (high) | `242805a11` | `.agents/prompt-review.md` stage CODE, slices a, b, c in parallel | APPROVED, `242805a11`, 0 high/medium; 1 low accepted as a risk | `docs/reviews/2026-11-16-refresh-token-retention-code-branch-r1.md` |
| self-review QA | – | claude:claude-opus-5-5 | `242805a11` | `docs/qa/README.md` checklist (solo, no endpoint, screen, or form) | pass: `QA report: n/a` with its reason; CODE branch APPROVED; AC1–AC14 map to passing tests in T6–T8 | this ledger |
| verify | branch-finish §2 | claude:claude-opus-5-5 | `8e890c3cf` | `check:security` (merge base `55864d165`); `check-parity --strict`; `check:bun`; arch without env files (L065); `test:migration` | 0: PASS 24 files; 0 error; pin ok; 23 pass; 258 tests 0 fail, 3 old skips in `purchase-index-plans.test.ts` | session output |
| cleanup | lessons | claude:claude-opus-5-5 | `8e890c3cf` → lessons commit | `lessons.ts new` ×2, `lessons.ts check` | ok: L170 (wrong neighbor claim in a question), L171 (env test child cwd); no lesson: QA scope line (one-step slip), DESIGN r1 F1 (citation typo), branch r1 F1 (low, accepted risk), worker `spyOn(deleteMany)` retry (cause not proven) | `docs/lessons/L170-cite-read-neighbor-behavior.md`, `docs/lessons/L171-env-test-child-cwd.md` |
| review-CODE branch | r2 | agy:gemini-3.8-flash-high (high) | `1caca5df4` | `.agents/prompt-review.md` stage CODE, delta `242805a11..1caca5df4` (lessons, ledger, r1 record) | APPROVED, `1caca5df4`, 0 high/medium | `docs/reviews/2026-11-16-refresh-token-retention-code-branch-r2.md` |

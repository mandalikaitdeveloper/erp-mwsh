---
name: bug-fix
description: 'Bug tier — finds the root cause before any fix, in apps/api (Bun, Hono, Prisma, BullMQ), packages/shared, or apps/web (TanStack Start): capture the symptom, reproduce it with a failing test at the lowest layer, trace the code path, test one hypothesis at a time, make the smallest fix at the cause, and verify. Escalates to Standard or Full when the fix needs a migration, a permission, a contract change, or crosses modules. Use for "bug", "tidak jalan", "kenapa 500", "test merah", "data salah", "regresi", a failing CI job, or when a Verification fails during feature-execute.'
---

# Bug Fix

No fix before the cause is known. A guess that makes the symptom go away usually moves the bug.

## 1. Branch

On `main`: run `start-feature` steps 0–3. They create `bugfix/<short-name>`, or `hotfix/<short-name>`
from `main` for a production emergency, before the first commit. Inside `feature-execute`, stay on the
plan's branch and run §2–§6 only. Skip §7–§8: the task's `Verification` and the track gates cover
the fix, and the ledger row holds the root cause (flow §8).

## 2. Capture

Write down, before you read code:

- The exact symptom: error text, status code, error `code` (for example `VALIDATION_ERROR`),
  wrong value, screenshot path.
- How to trigger it: request, input, user and permission keys, data state.
- Expected result, and where that expectation comes from (module docs, test, user).
- When it started, if known: a commit, a deploy, a dependency change, a migration.

## 3. Reproduce with a failing test

Pick the lowest layer that shows the bug:

| Symptom in | Test |
|---|---|
| Query, constraint, transaction, Prisma error | Service test with a real Postgres in `apps/api/src/test/<module>/` (`backend-testing`) |
| Status code, auth, permission, validation, response shape | Route test with `app.request(...)` in `apps/api/src/test/<module>/` |
| Wire schema, enum, boundary helper | `bun test` next to the schema in `packages/shared/src/<module>/` |
| Queue job, import, sheet sync | Worker or processor test in `apps/api/src/test/<module>/` with the job payload |
| Service, query options, hook, form logic | Vitest logic test in `apps/web/src/test/<module>/` (`frontend-testing`) |
| Rendering or interaction only | Written repro (steps + screenshot); a component test (`test:ui`) only for a behavior risk |

Run it and keep the failing output. The failure must match the symptom. If you cannot
reproduce it, stop and report what you tried. Do not fix an unreproduced bug.

Run backend tests through the package script: `bun run --cwd apps/api test <path>`. It sets
`NODE_ENV=test` and loads `apps/api/.env.test`. The guard in
`apps/api/src/test/test-environment.ts` refuses a database without `_test` in its name and a
`REDIS_DB` equal to the development value. That refusal is an environment problem, not the bug.

## 4. Trace the cause

Before the first hypothesis, run `bun .agents/skills/lessons-learned/scripts/lessons.ts find <error words>`. A hit is the first
hypothesis.

1. Follow the code path from the entry (route, controller, service, worker, query hook) to the
   failing point. Use CodeGraph first (`docs/conventions/discovery.md` §1): `codegraph_explore`
   through MCP, or `codegraph explore`, `codegraph callers`, and `codegraph impact` from the CLI
   when `.codegraph/` exists.
2. Gather evidence instead of reading harder:

   | Area | Evidence |
   |---|---|
   | API | `LOG_LEVEL=debug` (winston, `src/lib/logger.ts`); `bun run --cwd apps/api test <path>` output; the `AppError` subclass and its `code` (`src/lib/errors.ts`); the `errorHandler` mapping (`src/middleware/error.handler.ts`); Prisma code mapping in `src/lib/prisma-errors.ts` (P2002, P2003, P2025) |
   | SQL | The Prisma call in the service. The repo client has no query log. For a probe, create a client with `log: ["query"]` in `/tmp/<topic>/`, or use `EXPLAIN (ANALYZE, BUFFERS)` in `psql` for a slow query. Constraint names in the error |
   | Prisma client | "Unknown field" or a type error after a schema change → run `bunx prisma generate` in `apps/api` |
   | Queue | The worker log of `bun run --cwd apps/api worker` (job id, `failed` events in `src/worker.ts`); the queue names in `src/config/queue.ts`; `job.data` against the worker payload schema |
   | TanStack Start | `ApiClientError` from `apiFetch` (`apps/web/src/lib/api.ts`); TanStack Query and Router devtools; the network tab; the server log of the SSR request |
   | Regression | `git log -S '<symbol>'`, `git bisect` with the failing test |

3. Write one hypothesis: "X happens because Y, shown by Z." Test it with one change or one
   probe (probe files go to `/tmp/<topic>/`, never under `apps/`; flow §8.1). Record the
   result. Then the next hypothesis.

**Service or code?** For a failure with Postgres, Redis, or BullMQ, separate the environment
from the application before you edit code:

1. Read the full error. Find the service and the effective target. Never print secrets.
2. Probe the service from the normal shell: `pg_isready`, `redis-cli -n <db> ping`.
3. If a sandbox cannot reach a service that the host can reach, run the same test command on
   the host. That is an environment finding, not an application bug.
4. Keep the sandbox probe, the host probe, and the test exit code as separate evidence.

## 5. Fix

- Fix the cause, at the layer where it lives. Do not add a guard in a later layer to hide it.
- Keep the change inside one module where possible. Follow the layer skill for that file.
- The failing test passes. The neighbor tests still pass.
- Add a test for each sibling case the cause can also break, when it is cheap.

## 6. Escalate

Ask which business rule is correct before changing either screen when their values disagree (L149).

Stop and change the tier when the fix needs:
a Prisma migration, an `@erp/shared` contract change, a new permission key, an auth change,
cross-module behavior, a destructive data change, or a business rule decision. Then follow
`docs/ai-development-flow.md` §2.0 rule 4: `start-feature` step 4, `feature-design` (Full only),
then `feature-plan`, on the same branch.

## 7. Review

Run the touched track's verify checks first, skipping its security scan on the first run because
the evidence file does not exist yet. Backend: run
`bun .agents/skills/backend-verify/scripts/backend-verify.ts --skip security`. Frontend:
run the verification steps except step 7. The reviewer sees a fix that passes the checks. Both
review gates apply, in this order:

1. **Security.** Run `backend-security-review` or `frontend-security-review` on the diff of the
   touched track. Write the findings and their dispositions under `Security:` in the bug report.
   No finding is a valid result; say what was checked. A fix that changes production source
   under `apps/api/src/` or `apps/web/src/` also needs the security evidence file that
   `bun run check:security` reads (`feature-execute` §4 step 1 gives the path and the
   required lines). Commit source and evidence before scanning (L158). Fetch `origin/main`,
   then run `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD`.
   Record its output in the evidence file and, in a `bug-fix` job (bugfix or hotfix), the bug report's `Security:` line.
   Commit the evidence update and rerun the scan. If the rerun prints the same PASS line, stop.
   If it fails or prints a different line, fix the cause, commit, and repeat from the scan.
   Do not edit the evidence for an identical PASS line.
   If no source or test file changed after the first verify run, combine its results with this
   scan output. If a security fix changed source or tests, rerun the verification steps affected
   by those files. Report reused and fresh results separately (bounded verification).
2. **CODE.** The builder never closes it on its own fix. Send the diff to the reviewer named in
   the `start-feature` step 0 line (another model family) with `.agents/prompt-review.md`,
   stage CODE, launched read-only with the reviewer row of
   `orchestrator/references/transports.md`, `Plan: -`, and the bug report (§8 format, written
   now) as `Bug report`. OpenCode is never valid. When the reviewer row has no `pass` for the
   installed CLI version, run its reviewer probe (`transports.md` §4) first; a `partial` or
   `fail` row is not valid.
   Save each round in `docs/reviews/<date>-<topic>-code-branch-r<n>.md` with the dispositions.
   - `bugfix`: the normal loop (`orchestrator/references/review-loop.md`), review cap 5.
   - `hotfix`: the same loop, review cap 2. If round 2 is not `APPROVED`, stop and report to the
     user. The user decides: ship with the open findings listed in the PR (readiness at most
     "Ready for PR"), or continue the loop on the same `hotfix/` branch with review cap 5.
     Write the decision in the bug report. Never close the gate on a
     commit the reviewer did not see.
   - Reviewer `none` (the user said so): write `Review: none (user decision)` in the report.

## 8. Report

Run the `lessons-learned` close-out before the report. The report ends with its `Lessons:` line.
With the first §7 verify, any reruns after security fixes, and the final security output in hand, report:

```markdown
Bug: <symptom>
Root cause: <one or two sentences> — evidence: <path:line, log, test>
Fix: <what changed> (<commit>)
Test: <test name> — failed before, passes after (outputs attached)
Verification: <first verify report, reruns after security fixes, and final security scan output; note unavailable steps>
Security: <findings and dispositions, or "none — checked: <what>">
Review: <docs/reviews/... file and verdict, or "none (user decision)">
Related risks: <sibling cases not covered, if any>
Lessons: <L0NN[, L0NN] | none — <reason: a one-step slip, a product decision>>
```

## Stop rules

| Situation | Action |
|---|---|
| Cannot reproduce | Stop; report the attempts and ask for data or steps |
| Three hypotheses failed | Stop; report the evidence; question the design with the user |
| Fix needs a Standard or Full trigger | Stop; change the tier |
| Baseline already fails for another reason | Stop; report it as a separate problem |
| Test guard refuses the database or `REDIS_DB` | Stop; fix `apps/api/.env.test`; never weaken the guard |

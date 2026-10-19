---
name: orchestrator
description: Runs a Standard or Full tier change end to end with several agents — detects Orca or plain CLI, asks the roster every run, drives design → plan → contract lock → parallel BE/FE worktrees → cross-agent review loops → integration → finish, and reports an evidence ledger. Use when the user says "jalankan pipeline", "orchestrator", "koordinator", "jalankan dari awal sampai PR", "pakai beberapa agent", "paralel BE FE", when .agents/prompt-pipeline.md is used, or when a plan's Execution Context names the transport `cli` or `orca`. Not for Fast tier work, chore or docs jobs, or a bugfix or hotfix that stays on the Bug tier.
---

# Orchestrator

The orchestrator is the session the user opened. It decides who does each step and how each
agent is launched. `docs/ai-development-flow.md` stays the authority for phases, tiers, and
parallel rules. The layer skills stay the authority for code.

Do not use it for the Fast tier, or when one agent can finish the change alone and the user
did not ask for multiple agents.

Job types (`docs/ai-development-flow.md` §2.0):
- `feature` (Standard, Full) and any job escalated to Standard or Full: the phases of its tier.
  A Standard tier skips O1 and O4; a Full tier runs all of them.
- `bugfix` and `hotfix` on the Bug tier (not escalated): never use the orchestrator. Run
  `bug-fix`; its §7 sends the fix to the other-family reviewer. A bug that escalates gets a
  plan (`feature-plan`) and then follows its new tier here.
- `refactor` on the Fast tier, `chore`, and `docs`: never use the orchestrator.

## References

| File | Read when |
|---|---|
| `references/roster.md` | Phase 0: detection, the roster question, model families |
| `references/transports.md` | Before any launch: exact commands for `orca` and `cli`, smoke tests |
| `references/review-loop.md` | Every DESIGN, PLAN, and CODE review |
| `references/worker-spec.md` | Before each worker launch: the spec template |

## Phases

```
SESSION 1 — with the user
  O0  start-feature (step 0 job type); detect transport and agents; ask the roster (one message)
  O1  feature-design (Full) → DESIGN review loop → user approves docs
  O2  feature-plan → PLAN review loop → user approves plan, chooses mode
  O3  readiness: smoke test for every roster row not yet verified; test slots

UNATTENDED — mode 1 (mode 2 stops before each launch)
  O4  contract lock: main executor in the feature worktree → contract SHA
  O5  fan-out: one worktree per track from the fork SHA; launch tracks in parallel
  O6  per track: security checkpoint → continuation → CODE review loop
  O7  integration: merge tracks into <branch>; backend-verify + frontend-verify;
      check:security + check:parity --strict; whole-branch CODE review loop
  O8  finish as the roster says: stop before push, or push + draft PR + CI check

SESSION 2 — with the user
  O9  report (format below); the user decides merge, revise, or close
```


## Phase notes

**O0 — roster.** Follow `references/roster.md`. Ask every role in one message with the detected
options. Record the answers in the plan's `Execution Context` when the plan exists; until then,
keep them in the session and write them in O2. An empty field stops the pipeline.

**O1, O2 — documents.** The doc author writes, the doc reviewer reviews (cap from the roster).
After the user approves the docs, the orchestrator sets the PRD rows to `designed`; after the
plan approval, to `planned`, and with `GitHub tracking: yes` it runs `github-tracking` → Plan
approved (milestone, one issue per track) and records the numbers in the plan.
If the doc author is not the orchestrator, launch it with the worker spec in docs mode. The
user approves once per document set. Ask the execution mode only after the plan approval:
`Execution mode? 1 = Full execution, 2 = Step-by-step.`

**O3 — readiness.** Every roster row needs a passing smoke test in `references/transports.md`
for the same agent, transport, model, and CLI version. Run the missing probes now. A failed
probe stops here; offer a verified alternative. Never add a broader permission flag without
the user's explicit approval recorded in the plan.

Also in O3, while the user is present:
1. Create one Postgres test database per `be` track from `Environment per track`
   (`createdb flamboyan_<name>_<track>_test`; it asks). The name must contain `_test`: the
   guard in `apps/api/src/test/test-environment.ts` refuses other names. Workers cannot run
   `createdb`. An `fe` track that runs only Vitest needs no database and no Redis index.
2. Assign one test slot (one database and one `REDIS_DB` index) per owner. Write the table of
   slots in `Environment per track`: owner, database, `REDIS_DB`, command scope. Never give one
   slot to two runners at the same time. The orchestrator reuses the `be` slot in O7 only after
   that track settles.
3. Tell the user which commands of the unattended phase are on the `ask` list of
   `.claude/settings.json`, or on no list (they prompt by default): `git worktree add` and
   `remove`, `git merge`, `bunx prisma migrate deploy`, `git push`, and `gh.ts pr create`. The
   `branch-finish` checks (`bun scripts/check-*.ts`, `bun run check:*`) are allowed. The user
   approves them for this session now, or answers each prompt when it appears. A pending prompt
   is not a pipeline failure.

**O4 — contract lock.** Only on Full with a frontend track. The main executor runs the
`contract` tasks in the feature worktree and commits (`feature-plan` rule 2: Prisma migration,
`@erp/shared` schemas and permission keys, `*.route.ts` with stub handlers and its registration,
`AppType` compiles in `apps/web`). Record the contract SHA in the plan. The `*.route.ts` in that
commit also keeps `bun scripts/check-parity.ts --strict` green in the `fe` worktree: the
frontend feature folder has a matching backend module from the start. Never add a parity
allowlist entry to get a track green.

**O5 — fan-out.** Before the first launch the orchestrator sets the PRD rows to `in progress`.
`<branch>` is the plan's branch, with its job-type prefix (for example
`feature/stock-transfer` or `refactor/split-po-service`). Create one worktree per track from
the **fork SHA**: the contract SHA when O4 ran, otherwise the plan branch HEAD at fan-out. Record
it in the plan as `Fork SHA`. Tracks: `<branch>-be`, `<branch>-fe` (and `<branch>-be-<module>`
for a second backend module). Each worker gets its own test slot (`docs/ai-development-flow.md`
§6.4). `apps/api/.env` and `apps/api/.env.test` are gitignored, so a new worktree has neither:
copy both from the main checkout into each `be` worktree. In its `.env.test`, set
`DATABASE_URL` to the track test database and `REDIS_DB` to the track index. The API reads
Redis from `REDIS_HOST`, `REDIS_PORT`, and `REDIS_DB` (`apps/api/src/config/env.ts`); it has
no `REDIS_URL`. An exported variable wins over the `.env` files, and the Prisma CLI reads only
`.env`, so also set the values on each command: `env DATABASE_URL=<track db> REDIS_DB=<n>
<command>` for the migrate run and the worker launch (`references/transports.md` §1). Run
`cd apps/api && env DATABASE_URL=<track db> bunx prisma migrate deploy` in each `be` worktree.
Launch the tracks in parallel.

**O6 — tracks.** Each track runs its tasks up to its security checkpoint (after its last task;
`feature-plan` rule 6), writes the security evidence file, and ends with `Outcome: checkpoint`.
Disposition each finding (accept or reject with evidence), then dispatch the continuation:
accepted fixes and the final track checks. The worker never runs the code review gate on its
own code; the CODE review loop below is that gate (flow §7). A track is settled at
`Outcome: succeeded`. Then run its CODE review loop. With `GitHub tracking: yes`, the
orchestrator ticks each task of the report (`issue tick`) when it writes the ledger rows;
workers never call GitHub.

Check the content of the test files in each report, not only the pass count. A test that only
checks `typeof` or that mocks the unit under test is a finding (ERP pipeline, 2026-10-19).

**O7 — integration.** Merge each settled track branch into `<branch>` with
`git merge --no-ff`. A merge conflict means the ownership failed: stop and report. Run
`backend-verify` and `frontend-verify` in full in the feature worktree, then
`bun run check:security` and `bun scripts/check-parity.ts --strict`. Run the plan's `docs`
tasks on `<branch>` (the orchestrator is their owner) and commit them: the status edits must be
in the approved commit (flow §7). Then run the whole-branch CODE review loop on
`git diff <base>..HEAD`.

**O8 — finish.** Run the finish the roster chose (`branch-finish` §5). Without
"push + draft PR", stop with the branch ready and report.

## Rules

- The orchestrator never edits worker code. It sends a fix dispatch to the owner. An
  orchestrator edit would have no independent reviewer.
- A reviewer is always launched read-only from the orchestrator shell (`references/transports.md`),
  whatever the worker transport.
- A reviewer's model family differs from the author's model family (`references/roster.md`).
- Every launch and every review round adds one row to the plan's `## Ledger`
  (`docs/ai-development-flow.md` §7). Only the orchestrator writes it.
- A worker report is a claim. Check its commit exists and rerun one `Verification` before you
  accept `succeeded`.
- An empty wait or a silent process is not a failure. Inspect the worker before you retry,
  launch a duplicate, or take over its work.
- Before you stop a runner, stop its child processes and confirm that they exited.
- Never infer a model or a transport from the last run.

## Stop rules

Stop and report in the session-2 format when:

- a roster field is empty, or a reviewer shares the author's model family;
- a roster row has no passing smoke test;
- `docs/ai-development-flow.md` §5 stops apply: material ambiguity, failed baseline, destructive
  action, missing authority, open decision from `AGENTS.md`, external blocker;
- a review returns `BLOCKED`, or high or medium findings stay open after the review cap;
- a reviewer gives no verdict, an empty reply, or a non-zero exit twice for one round
  (`references/review-loop.md`); report the raw output path;
- a worker reports `failed` (no automatic retry);
- a worker times out and inspection shows it waits on a permission prompt;
- a merge conflict happens in O7;
- contract drift happens after the frontend track already paused once for the same contract.

## Session-2 report

```markdown
## Pipeline report — <topic>
- Branch / PR: <branch> / <PR url or "not pushed">
- Tier / mode / transport: <Standard|Full> / <1|2> / <orca|cli>
- Roster: doc author <a:m>, doc reviewer <a:m>, main <a:m>, parallel <track a:m, ...>, code reviewer <a:m>
- Contract SHA: <sha or "n/a">; Fork SHA: <sha>; HEAD: <sha>

### Ledger
<copy of the plan's ledger; review rows included>

### Open findings (need your decision)
- ...

### Accepted risks (low only)
- ...

Decision needed: merge / revise / close
```

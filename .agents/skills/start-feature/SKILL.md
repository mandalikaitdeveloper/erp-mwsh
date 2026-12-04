---
name: start-feature
description: Use when starting any job in this repo — new feature, bug fix, hotfix, refactor, chore, or docs — or any design session, brainstorming, or planning work, or when unsure of the end-to-end development workflow or the order of steps. Detects the job type, its branch prefix, and its entry skill, then asks the run shape and the roster. MUST be invoked before brainstorming or before module docs or a plan are written. Triggers on "mulai fitur", "rancang ulang", "brainstorm", "desain baru", "buat modul baru", "kita akan bangun", "workflow development", "alur development", "mulai dari mana".
---

# Start Feature — Branch First

**Iron law:** No design and no code before an active branch with the prefix of its job type
(`docs/ai-development-flow.md` §2.0): `feature/`, `bugfix/`, `hotfix/`, `refactor/`, `chore/`,
or `docs/`.

Module docs or a plan committed on `main` or `staging` get tangled with the PR later. Create the
branch first, then design. Branch model (flow §2.0.1): every job branch starts from `staging`,
except `hotfix/`, which starts from `main`. `bun scripts/base-branch.ts --branch <name>` prints the base.

## Flowchart

```dot
digraph start_feature {
    "Step 0: detect job type" [shape=box];
    "Branch has a §2.0 prefix?" [shape=diamond];
    "Another agent in this checkout?" [shape=diamond];
    "Create a worktree" [shape=box];
    "Update base, create branch" [shape=box];
    "Job?" [shape=diamond];
    "Step 4: run shape + roster" [shape=box];
    "feature-discovery, Ready stop" [shape=box];
    "Design (Full) or plan (Standard)" [shape=box];
    "bug-fix" [shape=box];
    "Plan mini, Plan stop, edit, verify" [shape=box];

    "Step 0: detect job type" -> "Branch has a §2.0 prefix?";
    "Branch has a §2.0 prefix?" -> "Job?" [label="yes"];
    "Branch has a §2.0 prefix?" -> "Another agent in this checkout?" [label="no"];
    "Another agent in this checkout?" -> "Create a worktree" [label="yes"];
    "Another agent in this checkout?" -> "Update base, create branch" [label="no"];
    "Create a worktree" -> "Job?";
    "Update base, create branch" -> "Job?";
    "Job?" -> "Step 4: run shape + roster" [label="any job on Standard or Full"];
    "Job?" -> "bug-fix" [label="bugfix, hotfix (production bug)"];
    "Job?" -> "Plan mini, Plan stop, edit, verify" [label="Fast feature, Fast refactor, chore, docs"];
    "Step 4: run shape + roster" -> "feature-discovery, Ready stop";
    "feature-discovery, Ready stop" -> "Design (Full) or plan (Standard)";
}
```

## Required steps

**Step 0 — Detect the job type** with the table in `docs/ai-development-flow.md` §2.0. The
current branch prefix wins. State one line and let the user correct it:

```
Job: <type> · Branch: <prefix>/<short-name> · Entry: <skill> · Reviewer: <agent:model | none> · Team: <solo | team (SA=<holder>; ARC=<holder>; BE=<holder>; FE=<holder>; QA=<holder>)>
You: <git email> → <positions | solo | belum terdaftar>
```

Before the line, run `bun run team:whoami` (`docs/team.md` → Position guard). It reads the mode
and the holders at the PR base of the branch, never from the working tree. In team mode:

- `user.email belum diatur` → ask the user to set it. Edit nothing.
- `posisi belum terdaftar` → ask the position question of `docs/team.md` → Position guard
  (multi-select SA/ARC/BE/FE/QA, plus the holder name and the GitHub login). Write the
  registration request for `ARC` with that wording. Do not commit the rows yourself. Stay
  read-only until the rows are on the base branch.
- `<ref> tidak terjangkau` or `tidak bisa dibaca` → say so. Stay read-only.
- Check only the phase the user asks for now, not every task of the job. Example: an `SA`
  holder may create the branch and run `feature-discovery`. The Full feature can have `BE`
  and `FE` tasks later. The holder stops at its hand-off.
- The requested phase or task belongs to a position this email does not hold → refuse with
  the wording of `docs/team.md` → Position guard. Do not create the branch.
- A holder of several positions gets the boundary question at the end of each phase on Standard
  and Full. Fast and Bug ask the plan mini author and the holder choice at the Plan stop. Both
  rules are in `docs/team.md` → Position boundary.

`Team` comes from the `Mode:` line and the Positions table of `docs/team.md` at the PR base. In `team` mode
the line names the holder of each position; `-` in `docs/team.md` shows as `PENDING` until
step 4 fills it. `ARC` owns the contract lock (`docs/team.md` → Team mode). This session acts
only for the positions of its holder (`docs/team.md` → Position boundary).

Then route:
- `bugfix`, and `hotfix` for a production bug → steps 1–3 here (branch), then `bug-fix`. Skip
  step 4; ask the reviewer in the step 0 line.
- `hotfix` for an urgent change (flow §2.0.2, only when the user marks it) → steps 1–3 with base
  `main`, then the route of its own job type below. Say `Job: hotfix (urgent <job type>)`.
- `chore`, `docs` → steps 1–3, then the plan mini (`feature-plan` → Plan mini) and its Plan
  stop (flow §5), then edit. Skip step 4. A `docs` job that touches `.agents/`,
  the agent docs, the flow, `docs/team.md`, `POLICY.md`, `.claude/`, `.gemini/`, or `scripts/`,
  and a `chore` job that touches `.claude/`, `.gemini/`, `scripts/`, or `.github/workflows/`,
  name a reviewer of another model family in the step 0 line (flow §2.0). Ask the user for its
  CLI, model, and effort before launch (`.agents/prompt-review.md` rule 9). Propose effort
  `high`: this is a DESIGN review (rule 7, L012). Then run
  `.agents/prompt-review.md`, stage DESIGN, on the final commit before the PR.
- `refactor` → steps 1–3. Fast: the plan mini and its Plan stop, then edit. Standard or Full:
  step 4, then the phases of the tier.
- `feature` → steps 1–4 (step 4 on Standard or Full).
- Any job that escalates to Standard or Full runs step 4 before its next edit.

The escalation triggers that move a change off the Fast tier are in
`docs/ai-development-flow.md` §2: a Prisma schema or migration change, a `@erp/shared`
contract change, RBAC, auth, or security, transactions or data integrity, cross-module
behavior, a destructive operation, a materially ambiguous business rule, or a bug with an
unknown root cause.

**Step 1 — Check the active branch and the working tree.** The repo has no Git hooks
(`docs/ai-development-flow.md` §8.2), so this step is the only check before the first commit.
Commit with plain `git commit`; never pass `-c core.hooksPath` (L019).

```bash
git symbolic-ref --short HEAD
git status --short
```

**Step 2A — Already on a branch with a §2.0 prefix:** go to step 4 (or the entry of step 0).
Do not create a new branch.

**Step 2B — On `main`, `staging`, or another branch:** stop and create the branch first.
`<base>` is `staging`, or `main` for a `hotfix/` branch (flow §2.0.1).

- If another agent session works in this checkout, do not switch its branch. Create a separate
  worktree (`docs/ai-development-flow.md` §6.1 and §6.4), then run the worktree setup below:

  ```bash
  git fetch origin <base>
  git worktree add ../ERP-FLAMBOYAN-<short-name> -b <prefix>/<short-name> origin/<base>
  ```

- Otherwise, update `<base>` and branch from it:

  ```bash
  git switch <base>
  git pull origin <base>
  git switch -c <prefix>/<short-name>    # prefix from step 0
  ```

- If `git status` shows uncommitted changes that are not yours, stop and ask the user.

Orca creates its own worktrees under `~/orca/workspaces/ERP-FLAMBOYAN/` with branches named
`<user>/<name>`. That name has no §2.0 prefix. For a job branch, create the worktree with
`git worktree add` as above, or rename the Orca branch before the first commit:
`git branch -m <prefix>/<short-name>`. Then run the worktree setup below. A rename does not
make the worktree ready.

**Worktree setup.** Run it in every new worktree: one from `git worktree add` and one from Orca.
A `docs` job that runs no build and no tests skips it. A new worktree has no `apps/api/.env`,
no `apps/api/.env.test`, and no `apps/api/dist/` (all gitignored).

1. Run `bun run check:bun` first; an older Bun cannot read `bun.lock` (L344).
   Then run `bun install` when `node_modules/` is missing. Orca worktrees already have it.
2. Before the first backend test or migration, copy `apps/api/.env` and
   `apps/api/.env.test` from the main checkout. Then:
   1. Point `.env` `DATABASE_URL` at a development database for this worktree, for example
      `flamboyan_<short-name>` (`createdb` asks). Never leave it on your own development
      database: the Prisma CLI reads only `.env` (`apps/api/prisma.config.ts:3`).
   2. Point `.env.test` `DATABASE_URL` at a `_test` database for this worktree, and set its own
      `REDIS_DB`. The two `DATABASE_URL` values must differ:
      `apps/api/src/test/test-environment.ts:18-24` refuses equal targets.
   3. Migrate both worktree databases from `apps/api`: `env DATABASE_URL=<dev url> bunx prisma migrate deploy`,
      then the same with the test URL. Do not use `bun run test:setup` here: it always targets
      `flamboyan_test`, the main checkout's test database (L091).
3. Run `bunx prisma generate` in `apps/api` before the first type check. It needs no `.env`.
   Without it, `tsc` reports `TS2305` on `@prisma/client`.
4. Run `bun run --cwd apps/api build` before the first web typecheck, and again after an API
   route change. `bun run --cwd apps/web gate` skips the Turbo `^build` step; without
   `apps/api/dist/rpc.d.ts` it reports false errors in `apps/api/src/` (L024).

Steps and reasons: `orchestrator` O5 "Worktree environment", flow §6.4,
`orchestrator/references/transports.md` → "Web typecheck needs the API declarations".

**Step 3 — Confirm the branch to the user:**

```
Active branch: <prefix>/<short-name>
Worktree: <path>
Next: <entry skill from step 0>
```

**Step 4 — Ask the run shape and the roster (every job on Standard or Full).** Do this before any
design or plan. Never pick the run shape silently.

Team mode on Standard and Full: ask only item 5 (`Positions`) and item 6 (`GitHub tracking`) now.
Each holder asks the rest of the roster (items 2–4) at the start of its phase. The holder records
it in the plan's `Execution Context` (`docs/team.md` → Position boundary → Roster per position).
Those fields stay `PENDING` until then. When one holder holds every position the job needs, ask the
whole roster now, as the items below say. Each holder chooses the run shape of its own phase.
The cross-track `orchestrator` (item 3) runs only when one holder holds every track of the job.

1. Detect the agents (`orchestrator/references/roster.md` §1):

   ```bash
   for c in claude codex agy opencode; do command -v "$c" >/dev/null && "$c" --version; done
   ```

   Also detect the transport (`roster.md` §1 → Transport proposal). In an Orca session, every
   worker and reviewer launch uses Orca `worker-start`, also on an inline run (L274, L277).

2. Ask in ONE message, as choices with the recommended option first (L052). In Claude Code, use
   `AskUserQuestion`; other CLIs number the options:

   ```text
   Run shape for <topic>? Detected CLIs: <list with versions>
   1 = Pipeline (orchestrator): several agents, parallel BE and FE tracks in worktrees,
       cross-agent review loops. Needs two or more model families.
   2 = Inline: this session builds every track. Another model family still reviews.
   ```

   Propose `1` when two or more model families are available and the change has a backend and
   a frontend track, or more than one backend module.

3. Pipeline → load `orchestrator` now. Its O0 asks the full roster: orchestrator, transport,
   doc author, doc reviewer, BE executor, FE executor (and other parallel executors), code
   reviewer, review cap, and finish. In `team` mode it also asks the position holders (item 5).
4. Inline → ask the short roster in the same message as step 2: doc reviewer, code reviewer
   (`agent:model` + effort), review cap, finish (`stop before push` | `push + draft PR + CI
   check`, `roster.md` §2), and the executor per track (`this session` or `agent:model`, with
   the Claude `--max-budget-usd` cap and the AGY flag approval when named; L038). A named
   executor turns the run into a pipeline: load `orchestrator` before the plan. Each reviewer's model family must differ from
   this session's (`roster.md` §4). Never OpenCode as a reviewer.

   **Executor rule** (flow §5 → Executor rule): ask one executor question per track (`Main executor`,
   `be`, `fe`), each as a choice. Solo: one `Main executor` may run the contract and `be` tracks.
   Team: ask the contract executor (`ARC`) and the `be` executor (`BE`) as two questions, also
   when one holder holds both. Never pre-fill an answer or mark a default as chosen. Silence,
   "ok", or "lanjut" leaves the field `PENDING`. Any `PENDING` executor blocks execution.
5. Team mode only: ask the holder of every position the job needs, in the same message
   (`docs/team.md` → Positions). Offer the holder from `docs/team.md` as the first option and
   `n/a` for a position the job does not need (for example `FE=n/a` on a backend-only change).
   A needed position without a holder stays `PENDING` and blocks design. Record the line
   `Positions: SA=<holder>; ARC=<holder>; BE=<holder>; FE=<holder>; QA=<holder>`. Then state which
   positions this session holds; it acts only for those (`docs/team.md` → Position boundary).
6. GitHub tracking, in the same message for inline runs (a pipeline asks it as roster item 9):

   ```text
   Perlu buat issue dan milestone di GitHub, lalu update otomatis saat task selesai? ya / tidak
   ```

   `ya` → `github-tracking` creates the milestone and the phase issues now. Each issue gets
   the assignee from item 5. Then it runs at the moments its table lists. `tidak` → nothing on
   GitHub beyond the PR. Record the answer as `GitHub tracking` in the plan's `Execution
   Context`.
7. Keep the answers in the session. `feature-plan` writes them into `## Execution Context`.
   Inline records `Transport: inline`, `Orchestrator: none`, `Doc author: <this session's
   agent:model>`, `Team mode` from `docs/team.md`, `Positions` (solo: this developer in every
   position; team: the answers to item 5), and the answers to item 4. Team mode on Standard and
   Full records only the answers it asked; the fields of other holders stay `PENDING`. Copy each track executor
   only as the user chose it; a track without an explicit answer stays `PENDING` (Executor
   rule). `Base commit` and `Environment per track` stay `PENDING`; `feature-execute` §2 fills
   them.

Then go to the next phase of the tier in `docs/ai-development-flow.md` §3. Standard and Full:
`feature-discovery`, which ends at the Ready stop; then `feature-design` (Full: the module docs
folder; Standard: the delta in the touched files); then `feature-plan`; then the doc review
(Standard: one combined DESIGN+PLAN review); then the start bundle. In `team` mode `SA` runs
discovery and writes the README and the `ui.md` requirements (Screen flow, Elements); `ARC`
writes `api.md`, `data.md`, `flow.md`, the ADRs, and the plan. At the end of each phase, a holder
of the next position gets the boundary question (`docs/team.md` → Position boundary).

Plan gate (flow §5): until the plan is approved, change only planning paths: `docs/plans/`,
`docs/modules/`, `docs/architecture/` (ADR drafts), `docs/reviews/`, `docs/lessons/`, the `docs/prd/README.md`
row, `.design-board/`, and `/tmp/<topic>/`. Every other path waits, on every tier.

## After the branch

The branch is phase 0. `docs/ai-development-flow.md` §3 lists the next phases and their
skills.

Step 0 routes every job type. A Fast `feature` skips step 4 and writes a plan mini
(`feature-plan` → Plan mini). After the Plan stop, edit on the branch, then run
`backend-verify` / `frontend-verify`, and the Fast security check when production source
changed (`docs/ai-development-flow.md` §2.1).

The layer order and the skill per layer are not repeated here. They live in
`backend-dev-flow` and `frontend-dev-flow`. Backend and frontend tracks run in parallel only
after the contract lock (flow §6.2), never before it.

## Naming rules

| Job | Prefix | Example | Commit type |
|---|---|---|---|
| New feature | `feature/` | `feature/inventory-fg` | `feat` |
| Bug that is not urgent | `bugfix/` | `bugfix/sheet-sync-retry` | `fix` |
| Production emergency | `hotfix/` | `hotfix/auth-token-null` | `fix` |
| Urgent change (the user marks it, flow §2.0.2) | `hotfix/` | `hotfix/warehouse-detail-layout` | type of its own job |
| Same behavior, new structure | `refactor/` | `refactor/split-po-service` | `refactor`, `perf` |
| Dependency, toolchain, CI | `chore/` | `chore/bump-prisma-7-9` | `build`, `ci`, `chore` |
| Docs, skills, agent config | `docs/` | `docs/roster-gate` | `docs` |

- Use lowercase kebab-case with 2–4 words.
- Do not use personal names or dates.

## Rationalizations — all wrong

| Excuse | Reality |
|---|---|
| "It is only design, no code yet" | The module docs and plan commits land on the branch. On `main` they pollute the PR. |
| "I will switch the branch after the design" | The commits are already on `main`. A branch switch does not move them. |
| "Only one file changes" | One file on `main` bypasses the workflow. Create the branch. |
| "The feature is small" | No exception by size. Branches cost nothing. |
| "I will switch the branch in the shared checkout" | Another agent loses its working state. Use a worktree. |
| "One agent is enough; I skip the roster" | The user decides the run shape. A builder never reviews its own code. |

## Red flags — stop

These mean you are about to design on `main`:
- "OK, let us start..."
- "First, we design..."
- You start the design without a branch check.

**Check the branch. Always.**

## Cross-references

- `docs/ai-development-flow.md` — tiers, phases, parallel rules
- `feature-design` — design phase (Full tier)
- `feature-plan` — plan phase (Standard and Full tier)
- `feature-context-load` — context primer before the first code task of a track
- `bug-fix` — entry for `bugfix/` and `hotfix/` jobs
- `backend-dev-flow` / `frontend-dev-flow` — layer order and skills per layer
- `scripts/check-protected-branch.ts` — branch-name check that `branch-finish` §1 runs

# AI Development Flow

This file is the authority for the lifecycle of every change that an AI agent makes in this
repo: tier choice, phases, execution mode, parallel work, reviews, and evidence. `AGENTS.md`
keeps the short form and the coding rules. If the two disagree on the lifecycle, this file
wins. Fix `AGENTS.md` in the same change.

This flow does not use the `superpowers` plugin. Each phase has one project skill (§4). The
layer skills (`backend-*`, `frontend-*`) carry the SOP. The process skills only route, gate,
and record. Do not load a `superpowers:*` skill as a replacement.

The block below is the routing contract. `bun run check:workflow` (`scripts/check-workflow.ts`)
compares it line by line and checks that each named skill exists. Change it only together with
that script.

<!-- workflow-contract:start -->
Phases: start-feature -> feature-design -> feature-plan -> feature-context-load -> feature-execute -> branch-finish
Bug: bug-fix
BE entry: feature-context-load -> backend-dev-flow
FE entry: feature-context-load -> frontend-dev-flow
Gates: backend-security-review, backend-code-review, frontend-security-review, frontend-code-review
Verify: backend-verify, frontend-verify
Modes: 1 = Full execution, 2 = Step-by-step
<!-- workflow-contract:end -->

## 1. Principles

1. **Ceremony scales with risk.** Three tiers plus a Bug tier (§2), not one heavy path for every change.
2. **Layer skills own the "how".** Every task names its `REQUIRED SKILL` and rule IDs. A process
   step never replaces a layer skill.
3. **Discover before asking.** Read the real code and known practice first
   (`docs/conventions/discovery.md`). Ask only what the findings cannot answer.
4. **Batch the questions.** Ask the open questions in one message, each with a recommended
   default. Do not ask one question per message. Each question is a choice of 2–4 options with
   the recommended option first. Use the CLI choice tool when it exists (Claude Code
   `AskUserQuestion`); otherwise number the options (L052).
5. **Approve once.** The user approves the module docs, then the whole plan. Not section by
   section.
6. **Plans hold decisions, not code.** A task names files, skill, verification, and owner. The
   code comes from the layer skill templates.
7. **Review at the gates.** Security review runs once per track. On the **Standard** tier, the
   CODE review runs **once for the whole branch** at the end, with a cap of 2 rounds; there is no
   DESIGN review and no CODE review per track. Full tier keeps the per-track CODE reviews. No
   second reviewer per task.
8. **Verify in two steps.** Affected tests while you work. The full gate (`backend-verify`,
   `frontend-verify`) once, when the code is stable. The `orchestrator` adds one integration
   baseline before the CODE review (O7). The final verify is `branch-finish` §2.
9. **Parallel only with disjoint ownership.** When a frontend track exists, parallel work starts
   only after the contract lock (§6).

## 2. Choose the job type, then the tier

### 2.0 Job type

`docs/team.md` sets the team mode (`solo` | `split`). `start-feature` step 0 states it with
the job type. Split mode changes the roster, the worktrees, and the PR shape
(`docs/team.md` → Split mode); it does not change the phases below.

The job type decides the branch prefix, the entry skill, and which phases to skip. This table is
the single source; other files point here. `start-feature` step 0 detects it.

| Job | Detect when the request or the repo shows | Branch | Entry | Tier | Skips | Code reviewer default |
|---|---|---|---|---|---|---|
| `feature` | New module, endpoint, screen, field, filter, or flow ("tambah", "bikin fitur", "kita butuh") | `feature/` | `start-feature` → `feature-design` (Full) or `feature-plan` (Standard) | Fast, Standard, or Full | Design on Standard; everything on Fast | Roster (`start-feature` step 4) |
| `bugfix` | Wrong behavior, an error, a failing test or CI job ("bug", "gagal", "kenapa 500", "data salah") | `bugfix/` | `bug-fix` | Bug | Design, plan, roster | Other model family, asked in the step 0 line |
| `hotfix` | Production is broken now and cannot wait ("urgent", "prod down", "stok tidak bisa disimpan") | `hotfix/`, always from `main` | `bug-fix`, smallest fix only | Bug | Design, plan, roster, refactors | Other model family, review cap 2 (`bug-fix` §7) |
| `refactor` | Same behavior, new structure or speed ("rapikan", "refactor", "pecah file", "lambat") | `refactor/` | The layer skill; the existing tests pass before and after | Fast; Standard when it touches the contract or more than one module; Full when it crosses modules with a contract change | Design below Full | Roster (`start-feature` step 4) on Standard and Full |
| `chore` | Dependency, toolchain, config, CI, or script change | `chore/` | `backend-verify` / `frontend-verify`, plus `bun audit` | Fast | Design, plan, roster | `none` unless the user asks |
| `docs` | Docs, skills, or agent config only | `docs/` | Edit directly | Fast | Build, tests, roster | Other model family when the change touches `.agents/`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `docs/ai-development-flow.md`, `docs/team.md`, `POLICY.md`, `.claude/`, `.gemini/`, or `scripts/` (these steer every later job); `none` otherwise |

Detection rules:

1. The current branch prefix wins. On `bugfix/x`, the job is `bugfix`; do not ask again.
2. Otherwise classify the request with the table. If two jobs fit, ask with both as options.
3. State one line before any edit, and let the user correct it:
   `Job: bugfix · Branch: bugfix/po-total-rounding · Entry: bug-fix · Reviewer: codex:<model>`.
4. The tier, not the job, decides the roster: every job on Standard or Full runs
   `start-feature` step 4. Escalation: a `bugfix` or `refactor` that hits a Standard or Full
   trigger changes its tier, not its branch. Before the next edit, run `start-feature` step 4
   (roster), then `feature-design` (Full only), then `feature-plan`.
5. Check: `branch-finish` §1 runs `bun scripts/check-protected-branch.ts --branch <name>`. It
   refuses `main`, a branch without a prefix from this table, and a name that is not
   kebab-case. The repo uses no Git hooks (§8.2).
6. A `chore` job that touches `.claude/`, `.gemini/`, `scripts/`, or `.github/workflows/` gets a
   reviewer from another model family, as a `docs` job does. These files enforce the workflow.

### Tier

State the tier in one line before you edit a file. The user can override it. If a change fits
two tiers, choose the higher one and say why.

| Tier | Use when | Artifacts | Mode question | Gates |
|---|---|---|---|---|
| **Fast** | Small, reversible change in one module or feature folder, with none of the triggers in `AGENTS.md` → Fast path | None | No | Fast security check when production source changes (§2.1); `backend-verify` / `frontend-verify` |
| **Standard** | One track (backend only or frontend only) and one module. Allowed triggers: Prisma migration, new endpoint, new route, form, or action, new permission key, a transaction or data-integrity change inside the module | Plan with a short design note; module docs updated by the last task | Yes | Security review of the track, one whole-branch CODE review (cap 2), then verify |
| **Full** | Both tracks, a new module, a new or changed `@erp/shared` contract used by both apps, cross-module behavior, a destructive data operation, an unclear business rule, a breaking contract change, or an open decision from `AGENTS.md` | Module docs + plan | Yes | Contract lock, then security and code review per track, then verify |
| **Bug** | Unexpected behavior | Failing test or written repro | No | Escalate to Standard or Full when the fix hits their triggers |

Documentation-only and skill-only changes use the Fast tier and run no build or test.

The dev-flow skills say "Fast path" for the Fast tier and "Standard/Full path" for every tier
above it. "Full execution" is an execution mode (§5), not a tier.

### 2.1 Fast tier finish

A Fast change has no plan and no ledger. Commit it on the branch of its job type (§2.0) with the verify output in the commit body or the PR. `branch-finish` skips its
ledger and gate checks for a Fast change.

A Fast change that edits production source under `apps/api/src/` or `apps/web/src/` still needs
the security evidence file that CI checks (§7, `bun run check:security`). The **Fast security
check** produces it:

1. Run the checklist of `backend-security-review` or `frontend-security-review` on the diff of
   the touched track only, with the coverage block.
2. Write the evidence file (§7 format) with the findings and their dispositions.
3. No finding, or only low findings with a disposition: continue without a stop.
4. A high or medium finding: stop and report it to the user, as the full gate does. A finding
   that needs a Standard trigger (permission, contract, migration) changes the tier (§2.0 rule 4).

The Fast tier has no code review gate.

### 2.3 Platform bootstrap

This flow has no §2.2. Other documents cite §2.3, so the number stays.

Not applicable. The ERP platform existed before this flow: `apps/api`, `apps/web`,
`packages/shared`, the root workspace, and CI (`.github/workflows/sop-gate.yml`) are in place.
The first plan under this flow starts at phase 0 (§3). The earlier plans, specs, and reviews
stay in `docs/superpowers/` as read-only history.

## 3. Phases and skills

| # | Phase | Skill | Status | Output | Exit |
|---|---|---|---|---|---|
| 0 | Branch | `start-feature` | ready | Branch or worktree | Branch active |
| 1 | Design (Full) | `feature-design` + `module-documentation` | ready | `docs/modules/<module>/` | User approves the docs |
| 2 | Plan (Standard, Full) | `feature-plan` | ready | `docs/plans/YYYY-MM-DD-<topic>.md` | User approves the plan and chooses the mode |
| 3 | Context | `feature-context-load` | ready | Context message per track | Contract found |
| 4 | Contract lock (Full with a frontend track) | `backend-dev-flow` → layer skills | ready | Contract commit SHA | Prisma migration applied when the schema changes (else the inspected model is recorded, §6.2 step 1), `@erp/shared` gate and the API and web type checks pass |
| 5 | Build | `feature-execute` → `backend-dev-flow` / `frontend-dev-flow` | ready | One commit per task | Each task's `Verification` passes |
| 6 | Gates | `backend-security-review`, `backend-code-review`, `frontend-security-review`, `frontend-code-review` | ready | Findings with dispositions | User go-ahead (pipeline: §5) |
| 7 | Verify | `backend-verify` / `frontend-verify` | ready | Verification report | All steps green |
| 8 | Finish | `branch-finish` | ready | Commit, PR | User decides push and PR |
| — | Bug | `bug-fix` | ready | Failing test → fix | Test passes, verify green |
| — | Multi-agent run | `orchestrator` | ready | Pipeline report | User decides merge |
| — | GitHub tracking (optional, asked in phase 0) | `github-tracking` | ready | Milestone, one issue per track, ticks per task | Issues and milestone closed at finish |

Documents:

| Path | Lifetime | Owner skill |
|---|---|---|
| `docs/prd/README.md` | Permanent; the product-level feature list with status | `feature-design` |
| `docs/team.md` | Permanent; the team mode line | the user |
| `docs/modules/<module>/` | Permanent; updated by every change to the module | `module-documentation` |
| `docs/plans/YYYY-MM-DD-<topic>.md` | One per change | `feature-plan` |
| `docs/reviews/YYYY-MM-DD-<topic>-<stage>-r<n>.md` | One per review round | `orchestrator`, `.agents/prompt-review.md` |
| `docs/reviews/YYYY-MM-DD-<topic>-<track>-security.md` | One per security gate; CI reads it (§7) | `backend-security-review`, `frontend-security-review` |

The first plan creates `docs/plans/`, and the first review creates `docs/reviews/`. Legacy
module docs stay in `docs/App/<module>/` and `apps/api/docs/application/<module>/`
(`docs/modules/README.md`). Legacy plans, specs, and reviews stay in `docs/superpowers/`.

Prompt templates: `.agents/prompt-brainstorming.md` (phases 1–2),
`.agents/prompt-execution.md` (phases 3–7), `.agents/prompt-review.md` (cross-agent review),
`.agents/prompt-pipeline.md` (multi-CLI run).

## 4. Phase skills

Every phase now has a project skill. Load it; it holds the steps and the checks.

| Phase | Skill | Core rule |
|---|---|---|
| Discovery | (step 1 of `feature-design` and `feature-plan`) | `docs/conventions/discovery.md`: CodeGraph, sourced research, memory as a hint; `## Codebase findings` with a recommendation |
| Design | `feature-design` | One question batch (at most 5 per module, with defaults), module docs in one pass, one approval |
| Plan | `feature-plan` | Task table with `REQUIRED SKILL`, rule IDs, `Verification`; ownership per track; no code |
| Visual check | `design-board` | One local HTML page: option cards per question, rendered module docs and wireframes, plan task graph; the user answers in the terminal |
| Execute | `feature-execute` | Gate → baseline → per task: skill, RED, GREEN, `Verification`, commit, ledger → security gate per track; code review gate per track (Full) or once per branch (Standard) |
| Bug | `bug-fix` | Reproduce with a failing test, one hypothesis at a time, fix the cause, stop after three failures |
| Finish | `branch-finish` | Fresh full verify, docs current, honest readiness level, push and PR only on the user's go-ahead |
| Multi-agent | `orchestrator` | Roster every run, verified transports, worktree per track, review loops, report |

## 5. Execution mode

This section owns the execution mode. Other files quote the question and point here. The
literal question: `Execution mode? 1 = Full execution, 2 = Step-by-step.`

- Ask once, after the plan is approved. Never infer the mode from the CLI, the executor, an
  earlier session, or silence. Record it in the plan.
- The run shape and the roster are asked earlier, in `start-feature` step 4. If a roster field
  in the plan is still `PENDING`, ask it together with the mode.
- **1 = Full execution:** before each task, write `Invoking <skill> for <T#> <layer>.` Then
  continue without waiting.
- **2 = Step-by-step:** write the same line, then wait for the user's go-ahead before each task.
  One task is one layer (`feature-plan`), so "each task" and "each layer" are the same stop.
  Under the `orchestrator`, mode 2 launches one task per worker.
- The four review gates stop in both modes.
- Both modes still stop for: material ambiguity, a failed baseline, a destructive action,
  missing authority, an open decision from `AGENTS.md`, or an external blocker.
- Subagents inherit the mode. They do not ask again and do not approve themselves.
- Under the `orchestrator`, review results replace the user's go-ahead at the security and
  code review gates only, as defined in `orchestrator/references/review-loop.md`. The user still
  approves the module docs, the plan, and the mode.

## 6. Parallel work

### 6.1 Where parallel work is allowed

| Case | Rule |
|---|---|
| Two features at the same time | One branch and one worktree per feature (`start-feature`). Never two agents in one checkout on different branches |
| One feature, both tracks | Backend ‖ frontend after the contract lock (§6.2), each track in its own worktree and branch (`<branch>-be`, `<branch>-fe`, from the plan's branch), merged back by the orchestrator. In team mode `split` the two developers own the two tracks and review each other's track PR (`docs/team.md`) |
| Two backend modules in one feature | Parallel only when they share no file from §6.3 |
| Review | A reviewer runs read-only and can run beside any writer |

### 6.2 Contract lock

The frontend track types against the `@erp/shared` schemas and DTOs, and calls the API with
`apiFetch` (`apps/web/src/lib/api.ts`), the standard transport. A new endpoint is not in
`AppType` until the `be` track registers its route, so the typed Hono client
(`apps/web/src/lib/api-client.ts`, `hc<AppType>` from `@erp/api/client`) can call it only after
that route merges. The frontend track starts only after the contract exists. The frontend
does not need a running API or a finished backend service to start.

1. One backend owner changes `apps/api/prisma/schema.prisma`, creates the migration in
   `apps/api/prisma/migrations/`, and applies it to the owner's own database
   (`backend-database`). Run `bunx prisma generate` from `apps/api`. If the schema already covers
   the need, record the inspected model and the reason. Do not create an empty migration.
   A pipeline worker cannot run `bunx prisma migrate dev`. Its migration task has two phases:
   the worker edits the schema, the main session runs `migrate dev --create-only`, and the
   worker reviews the SQL and commits (`orchestrator` O4).
2. The same owner writes the wire contract in `packages/shared/src/<module>/` (Zod schemas, DTO
   types, enums in `packages/shared/src/enums.ts`) and its tests. New permission keys go into
   `packages/shared/src/rbac/permissions.ts`. The lock writes nothing under `apps/api/src/`:
   the `be` track adds the backend re-export of the shared schemas after the lock. The backend
   never declares its own wire schema.
3. Do not register a placeholder route. A route registered in
   `apps/api/src/modules/application/app.routes.ts` must have a real handler, `validate(...)`,
   and `requirePerm(...)`. The route types reach the web app through `apps/api/src/rpc.ts`
   when the route is registered.
4. Run, from the repo root: `bun run --cwd packages/shared gate`, `bun run check:parity`, and
   `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`.
5. Commit. The commit SHA is the contract SHA. Record it in the plan.

After the lock, a contract change goes through the backend owner only. The owner changes the
shared schema or the migration and records a new contract SHA. The frontend track pauses until
it rebases on the new SHA and its type check passes again.

### 6.3 Files with one writer

These files are shared across modules or features. One owner writes them at a time. The plan
names the owner.

| Area | Files |
|---|---|
| JS workspace | root `package.json`, `bun.lock`, `turbo.json`, `tsconfig.base.json`, `apps/api/package.json`, `apps/web/package.json`, `packages/shared/package.json` |
| Backend wiring | `apps/api/src/app.ts`, `apps/api/src/modules/application/app.routes.ts`, `apps/api/src/modules/integration/integration.routes.ts`, `apps/api/src/worker.ts`, `apps/api/src/config/` (`env.ts`, `queue.ts` → `QUEUES`), `apps/api/src/middleware/`, `apps/api/src/lib/`, `apps/api/.env.example` |
| Backend data | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/` (contract lock owner), `apps/api/prisma/seed-data/rbac.ts` (permission seed), `apps/api/src/test/setup.ts` (`resetDatabase()` delete order) |
| Contract | `packages/shared/src/index.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts` (permission registry), `packages/shared/src/<module>/` of the module in the plan, `apps/api/src/rpc.ts` |
| Gates | `scripts/parity/allowlist.ts` (BE ↔ FE module parity), `apps/api/scripts/check-conventions.ts`, `apps/web/scripts/check-conventions.ts`, `packages/shared/scripts/` |
| Frontend wiring | `apps/web/src/router.tsx`, `apps/web/src/app/__root.tsx`, `apps/web/src/app/(application)/route.tsx`, `apps/web/src/lib/`, `apps/web/src/styles.css`, `apps/web/src/components/ui/`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/shared/permissions.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts` (permission editor scopes), `apps/web/vite.config.ts`, `apps/web/src/routeTree.gen.ts` (generated) |
| Agent docs | `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.agents/` |
| Product status | `docs/prd/README.md` (the inline session or the orchestrator only) |

Within one feature, the backend module folder (`apps/api/src/modules/application/<module>/`)
and the frontend feature folder (`apps/web/src/features/<module>/` and
`apps/web/src/app/(application)/<module>/`) each have one owner.

### 6.4 Environment isolation

The API reads `apps/api/.env`. Under `NODE_ENV=test`, `bun test` also loads `apps/api/.env.test`
(gitignored) on top of it. `src/config/env.ts` validates both.

| Resource | Rule |
|---|---|
| Postgres | One development database (`.env`) and one test database (`.env.test`) per worktree, and the two `DATABASE_URL` values differ. A track worktree never points `.env` at the developer's own development database (`orchestrator` O5). Migrations run only against these databases. The test database name must contain `_test`: `assertCurrentTestEnvironment()` (`apps/api/src/test/test-environment.ts`) refuses any other name and the development database. The main checkout tests use `flamboyan_test`; a track worktree uses its own, for example `flamboyan_test_be`. Before any data step, name the target database (dev, test, or production) and confirm it (L023) |
| Prisma CLI | `prisma.config.ts` loads only `.env`, not `.env.test`. Pass the test `DATABASE_URL` inline to every Prisma CLI command for a test database. `bun run test:setup` always migrates `flamboyan_test`; a track worktree runs `DATABASE_URL=<its test url> bunx prisma migrate deploy` from `apps/api` instead |
| Redis | One database index per worktree in `REDIS_DB` (`REDIS_HOST`, `REDIS_PORT` stay the same). The test guard refuses a test `REDIS_DB` equal to the development `REDIS_DB` in `apps/api/.env`, because `flushRedis()` clears it. The main checkout uses its `.env` value for development and 2 for tests; track worktrees use 3 and up, one each. Under `NODE_ENV=test`, BullMQ queue names get the `test-` prefix (`src/config/queue.ts`) |
| One runner per pair | One test runner at a time per Postgres database and Redis index pair. `src/test/setup.ts` resets both before and after the run. Record the owner and the command in the plan ledger before the run starts. Stop the runner and its child processes before you start a new one |
| Ports | API `PORT` in `apps/api/.env` (default 3000). Web `vite dev --port 3001` (`apps/web/package.json`). The Vite proxy in `apps/web/vite.config.ts` always targets `http://localhost:3000`, so only one worktree at a time can do a browser check through the proxy |
| Heavy gates | Run memory-heavy gates (full `bun run test`, `bunx turbo run gate`, `typecheck`) one at a time on one machine. Continue edits or read-only reviews while a gate runs |

### 6.5 Dispatch prompt

Every subagent or worker prompt contains:

1. Plan path, task numbers, and track.
2. `REQUIRED SKILL` and rule IDs per task, copied from the plan.
3. Files it may write and files it must not write.
4. Base commit, contract SHA, and execution mode.
5. Its development database, test database, and Redis index (§6.4).
6. The `Verification` command per task.
7. Report format: changed files, commands with exit codes, RED → GREEN evidence, commit SHAs,
   ledger rows for the coordinator to copy (§7), active process IDs, and
   `Outcome: succeeded | failed | checkpoint`.

The coordinator never edits a worker's files. It sends a fix back to the owner. An empty tool
reply does not mean that a worker failed: check its status before you launch it again.

## 7. Reviews and evidence

- The gates run once per track. They show findings and wait for the user. Under the
  `orchestrator`, a passing review loop replaces the user's go-ahead (§5).
- **Standard tier:** one CODE review of `git diff <base>..HEAD` after the tracks merge, cap 2
  rounds **in total**: round 2 checks the fixes. No fix-only round after the cap; open high or
  medium findings after round 2 go to the user. Full keeps the cap of 5 and the fix-only round. No DESIGN review (the
  plan's design note is reviewed with the PLAN) and no CODE review per track. A change of a
  plan addendum is reviewed once, together with its plan section (cap 2).
- The code review gate (per track on Full, once per branch on Standard) **is** the CODE review by another model family
  (`.agents/prompt-review.md`). The reviewer applies the `backend-code-review` and
  `frontend-code-review` checklists. The builder never runs the code review gate on its own
  code. The security gates (`*-security-review`) run in the building session before it.
- The security gate writes its record to
  `docs/reviews/YYYY-MM-DD-<topic>-<track>-security.md`. The CI job
  `SECURITY QUALITY` (`bun run check:security`) fails a change to production source under
  `apps/api/src/` or `apps/web/src/` when no such file names `backend-security-review` or
  `frontend-security-review` for the changed scope.
- That CODE review is mandatory for every job with a code reviewer in §2.0: Standard, Full,
  and Bug. A Bug fix skips it only when its bug report records `Review: none (user decision)`.
- A `docs` job with a reviewer (§2.0: skills, agent docs, agent settings, the flow,
  `docs/team.md`, `POLICY.md`, `scripts/`) runs one review at the DESIGN stage on `git diff <base>..<head>`, scripts
  included, with no module docs and no plan. `.agents/prompt-review.md` → Workflow docs.
- DESIGN and PLAN reviews are mandatory under the `orchestrator`. Inline, they run when the
  roster names a doc reviewer; `none` is a valid answer.
- Each finding gets a disposition: accepted (fixed) or rejected (evidence-based reason). Follow
  the "Author response contract" in `.agents/prompt-review.md`.
- Status edits (`docs/modules/<module>/` items to `implemented`, `docs/prd/README.md` rows) land
  before the last CODE review round, so the reviewer sees them. After the approved commit,
  only review records in `docs/reviews/` and new ledger rows may follow (`POLICY.md` → Manual
  merge rule, item 3).
- Keep one ledger at the end of the plan. Every task, launch, and review round adds one row:

  | Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
  |---|---|---|---|---|---|---|

  `Stage` is `task`, `launch`, `security`, `review-<STAGE>-r<n>`, `verify`, or `cleanup`. A review row puts
  the verdict and open high/medium count in `Exit`, and the review file in `Evidence`.
- Only the plan's owner writes the ledger: the agent that runs `feature-execute` inline, or the
  orchestrator. A worker or subagent reports its rows in its final report. The owner copies
  them in.

- Commit messages use Conventional Commits: `<type>(<scope>): <summary>`. Types: `feat`, `fix`,
  `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`
  (`branch-finish` §1 runs `bun scripts/check-commit-msg.ts --range origin/main..HEAD`). The scope is the module or the area
  (`api`, `web`, `shared`, `workflow`). A plan task adds its ID: `feat(purchase): T4 add cancel service`.
- A claim needs fresh output from this session. A subagent report is not proof; check its
  commit and rerun its `Verification` when in doubt.

## 8. Failures

| Failure | Response |
|---|---|
| Baseline fails before your change | Stop. Show the output. Do not attribute it to the change |
| Test fails during a task | `bug-fix` §1–§6 (root cause, failing test, fix). Inside `feature-execute`, skip `bug-fix` §7–§8: the task's `Verification` and the track gates cover the fix. Record the root cause in the ledger row. Do not stack guesses |
| Contract drift after the lock | Pause the frontend track. Backend owner changes the shared contract. New contract SHA |
| Two writers touched one file | Stop one writer. Compare both diffs. Merge in sequence |
| Toolchain or service missing | Report the step that cannot run. The work is not done |
| Test target is not the authorized database or Redis index | Stop before any write or migration. Fix the environment first |
| Three failed fixes for one problem | Stop and question the design with the user |

Every failure in this table, every accepted finding of another model's review, and every user
correction ends in a lesson (`lessons-learned`), written in the commit of its fix (L032). A lesson
is one rule in `docs/lessons/`, moved into the skill, rule, or check where the next agent meets it.
`branch-finish` §3 checks that each incident of the branch has one. Every execution ends with the
`Lessons:` close-out line. Past 15 active lessons, a separate `docs/` branch folds the rules into
their owner skills (`lessons-learned` → Fold). Lessons are repo files, so every agent and model
family reads them.

## 8.1 Scratch files and probes

Never create a probe, a fixture for a script test, or a temporary file under `apps/`,
`packages/`, `docs/`, or `.agents/`. Permanent test fixtures (for example
`apps/api/src/test/fixtures/`) follow the project test layout and are not scratch. Put
scratch in `/tmp/<topic>/` or `.design-board/`, and point the tool at it. Never run a recursive delete, a `git reset --hard`, a `git clean -f`, or
a whole-tree `git restore` on a product path. This rule applies to every CLI, also where no
permission rule refuses the command. A cleanup that needs a product-path delete is a sign the
probe was in the wrong place. Verify the target before any delete.

- Edit multi-line or quoted text with a Python script that asserts one exact match; never `sed` (L008).
- Wait for a file or a process with one background `until` loop; never chain `sleep` calls (L011).
- A script that imports a service closes Redis and Prisma before exit; run it with a time limit (L043).

## 8.2 No hooks

The repo uses no Git hooks (lefthook, pre-commit, pre-push, commit-msg) and no agent hooks
(Claude Code `PreToolUse` or similar). Hooks created loops that never stopped and blocked
ordinary work. The user removed them on 2026-10-19 (`lefthook.yml` and the `lefthook install`
step). Do not add, install, or require a hook. Each check runs as an explicit step:

| Check | Where it runs |
|---|---|
| Branch name and job-type prefix | `branch-finish` §1: `bun scripts/check-protected-branch.ts --branch <name>` |
| Conventional Commits | `branch-finish` §1: `bun scripts/check-commit-msg.ts --range origin/main..HEAD` |
| Local Bun matches the `packageManager` pin | `branch-finish` §2: `bun run check:bun` (`scripts/check-bun-version.ts`); `backend-verify` step 1 also runs it |
| Conventions, architecture tests, types, tests, parity, workflow, security scan | `backend-verify`, `frontend-verify`, and CI (`docs/testing/ci.md`) |

## 9. Anti-patterns

- Module docs or a plan for a Fast-tier change.
- One question per message during design.
- Full code in the plan.
- A frontend task before the contract SHA exists.
- A local frontend wire schema that copies an `@erp/shared` schema.
- Two agents in one checkout on different branches.
- Two test runners on one Postgres database and Redis index pair.
- A coordinator that edits worker code.
- "Done" without fresh verification output.
- Loading a `superpowers:*` skill instead of the project skill or §4.
